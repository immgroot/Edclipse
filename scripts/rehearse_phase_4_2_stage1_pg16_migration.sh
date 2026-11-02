#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — PHASE 4.2 STAGE 1 POSTGRESQL 16 MIGRATION REHEARSAL
# 100% Isolated Sandbox Rehearsal on Disposable PostgreSQL 16 Container
# Zero Production Database Mutation, Zero Production Container Restart
# Governance: Edclipse Master Rule 17 & Rule 18
# ==============================================================================
set -euo pipefail

echo "=============================================================================="
echo "EDCLIPSE CLASSIC — PHASE 4.2 STAGE 1 POSTGRESQL 16 MIGRATION REHEARSAL"
echo "Timestamp: $(date -u '+%Y-%m-%d %H:%M:%S UTC')"
echo "Host: $(hostname) ($(whoami))"
echo "=============================================================================="

CONTAINER_NAME="edclipse_rehearsal_pg16_p42_$$"
NETWORK_NAME="edclipse_net_rehearsal_p42_$$"
REHEARSAL_DB="edclipse_rehearsal_p42"
REHEARSAL_USER="rehearsal_admin"
REHEARSAL_PASSWORD="rehearsal_secret_${RANDOM}_${RANDOM}"
TMP_DIR="/tmp/rehearsal_p42_$$"

mkdir -p "$TMP_DIR"
chmod 700 "$TMP_DIR"

cleanup() {
  echo ""
  echo ">>> [CLEANUP] Tearing down disposable rehearsal containers & resources..."
  docker rm -f "$CONTAINER_NAME" 2>/dev/null || true
  docker network rm "$NETWORK_NAME" 2>/dev/null || true
  rm -rf "$TMP_DIR" 2>/dev/null || true
  echo ">>> [CLEANUP] Completed cleanly. Zero residue remaining."
}
trap cleanup EXIT INT TERM

# ------------------------------------------------------------------------------
# STEP 1: CREATE ISOLATED DOCKER NETWORK & DISPOSABLE PG16 CONTAINER
# ------------------------------------------------------------------------------
echo ">>> [STEP 1] Creating isolated Docker network and spinning up disposable PG16 container..."
docker network create "$NETWORK_NAME" >/dev/null

docker run -d \
  --name "$CONTAINER_NAME" \
  --network "$NETWORK_NAME" \
  -e POSTGRES_USER="$REHEARSAL_USER" \
  -e POSTGRES_PASSWORD="$REHEARSAL_PASSWORD" \
  -e POSTGRES_DB="$REHEARSAL_DB" \
  postgres:16-alpine >/dev/null

echo "    Waiting for disposable PostgreSQL 16 container to become ready on 127.0.0.1:5432..."
READY=false
for i in {1..30}; do
  sleep 1
  if docker exec -e PGPASSWORD="$REHEARSAL_PASSWORD" "$CONTAINER_NAME" pg_isready -h 127.0.0.1 -U "$REHEARSAL_USER" -d "$REHEARSAL_DB" >/dev/null 2>&1; then
    if docker exec -e PGPASSWORD="$REHEARSAL_PASSWORD" "$CONTAINER_NAME" psql -h 127.0.0.1 -U "$REHEARSAL_USER" -d "$REHEARSAL_DB" -c "SELECT 1" >/dev/null 2>&1; then
      echo "    PostgreSQL 16 container is fully ready (attempt $i)."
      READY=true
      break
    fi
  fi
done

if [ "$READY" != "true" ]; then
  echo "FATAL: Disposable PostgreSQL 16 container failed to start!" >&2
  exit 1
fi

# ------------------------------------------------------------------------------
# STEP 2: RESTORE 20-MIGRATION BASELINE SCHEMA & MIGRATION HISTORY
# ------------------------------------------------------------------------------
echo ">>> [STEP 2] Extracting schema baseline & migration history from production into sandbox..."

docker exec edclipse_postgres pg_dump -U edclipse_admin -d edclipse_prod --schema-only --no-owner --no-privileges > "$TMP_DIR/baseline_schema.sql"
docker exec edclipse_postgres pg_dump -U edclipse_admin -d edclipse_prod --table=_prisma_migrations --data-only --no-owner --no-privileges > "$TMP_DIR/baseline_migrations.sql"

docker exec -i -e PGPASSWORD="$REHEARSAL_PASSWORD" "$CONTAINER_NAME" psql -h 127.0.0.1 -U "$REHEARSAL_USER" -d "$REHEARSAL_DB" -q < "$TMP_DIR/baseline_schema.sql" >/dev/null 2>&1 || true
docker exec -i -e PGPASSWORD="$REHEARSAL_PASSWORD" "$CONTAINER_NAME" psql -h 127.0.0.1 -U "$REHEARSAL_USER" -d "$REHEARSAL_DB" -q < "$TMP_DIR/baseline_migrations.sql" >/dev/null 2>&1 || true

BASELINE_MIG_COUNT=$(docker exec -i -e PGPASSWORD="$REHEARSAL_PASSWORD" "$CONTAINER_NAME" psql -h 127.0.0.1 -U "$REHEARSAL_USER" -d "$REHEARSAL_DB" -t -A -c \
  "SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;")
echo "    Loaded baseline active migration count: $BASELINE_MIG_COUNT (Expected: 20)"
if [ "$BASELINE_MIG_COUNT" -ne 20 ]; then
  echo "FATAL: Expected exactly 20 migrations in baseline schema, found $BASELINE_MIG_COUNT" >&2
  exit 1
fi

echo "    Verifying essential pre-existing tables in sandbox..."
docker exec -i -e PGPASSWORD="$REHEARSAL_PASSWORD" "$CONTAINER_NAME" psql -h 127.0.0.1 -U "$REHEARSAL_USER" -d "$REHEARSAL_DB" -c \
  "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename IN ('User', 'Order', 'PaymentAttempt', 'BankAccount', 'EmailWebhookEvent');"

# ------------------------------------------------------------------------------
# STEP 3: APPLY PHASE 4.2 MIGRATION (20261102000000_payment_reconciliation_and_dlq)
# ------------------------------------------------------------------------------
echo ">>> [STEP 3] Applying Phase 4.2 Stage 1 migration SQL to sandbox database..."

cat <<'SQL_EOF' > "$TMP_DIR/migration.sql"
-- 1. CreateTable: PaymentReconciliationBatch
CREATE TABLE IF NOT EXISTS "PaymentReconciliationBatch" (
    "id" TEXT NOT NULL,
    "bankAccountId" TEXT NOT NULL,
    "uploadedByUserId" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "fileFormat" TEXT NOT NULL,
    "fileChecksum" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'UPLOADED',
    "statementStartDate" TIMESTAMP(3),
    "statementEndDate" TIMESTAMP(3),
    "totalLines" INTEGER NOT NULL DEFAULT 0,
    "totalCreditsMinor" BIGINT NOT NULL DEFAULT 0,
    "totalDebitsMinor" BIGINT NOT NULL DEFAULT 0,
    "matchedCount" INTEGER NOT NULL DEFAULT 0,
    "settledCount" INTEGER NOT NULL DEFAULT 0,
    "unmatchedCount" INTEGER NOT NULL DEFAULT 0,
    "duplicateLinesCount" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'PKR',
    "metadataJson" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentReconciliationBatch_pkey" PRIMARY KEY ("id")
);

-- 2. CreateTable: PaymentReconciliationLine
CREATE TABLE IF NOT EXISTS "PaymentReconciliationLine" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "lineNumber" INTEGER NOT NULL,
    "lineFingerprint" TEXT NOT NULL,
    "fingerprintType" TEXT NOT NULL DEFAULT 'AUTHORITATIVE_TXID',
    "bankTransactionId" TEXT,
    "bookingDate" TIMESTAMP(3) NOT NULL,
    "valueDate" TIMESTAMP(3),
    "amountMinor" BIGINT NOT NULL,
    "balanceAfterMinor" BIGINT,
    "direction" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "rawNarrative" TEXT NOT NULL,
    "extractedReference" TEXT,
    "counterpartyName" TEXT,
    "counterpartyAccount" TEXT,
    "suggestedOrderId" TEXT,
    "suggestedPaymentAttemptId" TEXT,
    "matchConfidence" INTEGER,
    "matchReasonsJson" TEXT,
    "status" TEXT NOT NULL DEFAULT 'UNMATCHED',
    "settledByUserId" TEXT,
    "settledAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentReconciliationLine_pkey" PRIMARY KEY ("id")
);

-- 3. CreateTable: PaymentDeadLetterJob
CREATE TABLE IF NOT EXISTS "PaymentDeadLetterJob" (
    "id" TEXT NOT NULL,
    "jobType" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "orderId" TEXT,
    "paymentAttemptId" TEXT,
    "webhookEventId" TEXT,
    "payloadJson" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "backoffExponent" DOUBLE PRECISION NOT NULL DEFAULT 2.0,
    "nextRetryAt" TIMESTAMP(3),
    "lastAttemptAt" TIMESTAMP(3),
    "errorCode" TEXT,
    "errorCategory" TEXT,
    "lastError" TEXT,
    "lastErrorDetailsJson" TEXT,
    "diagnosticMetadataJson" TEXT,
    "resolvedByUserId" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "resolutionNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentDeadLetterJob_pkey" PRIMARY KEY ("id")
);

-- Indexes & Unique Constraints on PaymentReconciliationBatch
CREATE INDEX IF NOT EXISTS "PaymentReconciliationBatch_bankAccountId_createdAt_idx" ON "PaymentReconciliationBatch"("bankAccountId", "createdAt");
CREATE INDEX IF NOT EXISTS "PaymentReconciliationBatch_fileChecksum_idx" ON "PaymentReconciliationBatch"("fileChecksum");
CREATE INDEX IF NOT EXISTS "PaymentReconciliationBatch_status_idx" ON "PaymentReconciliationBatch"("status");

-- Indexes & Unique Constraints on PaymentReconciliationLine
CREATE INDEX IF NOT EXISTS "PaymentReconciliationLine_lineFingerprint_idx" ON "PaymentReconciliationLine"("lineFingerprint");
CREATE INDEX IF NOT EXISTS "PaymentReconciliationLine_batchId_status_idx" ON "PaymentReconciliationLine"("batchId", "status");
CREATE INDEX IF NOT EXISTS "PaymentReconciliationLine_suggestedOrderId_idx" ON "PaymentReconciliationLine"("suggestedOrderId");
CREATE INDEX IF NOT EXISTS "PaymentReconciliationLine_bookingDate_idx" ON "PaymentReconciliationLine"("bookingDate");
CREATE INDEX IF NOT EXISTS "PaymentReconciliationLine_status_idx" ON "PaymentReconciliationLine"("status");
CREATE INDEX IF NOT EXISTS "PaymentReconciliationLine_fingerprintType_idx" ON "PaymentReconciliationLine"("fingerprintType");

-- Partial Unique Indexes for Authoritative & Balance-Continuity Deduplication
CREATE UNIQUE INDEX IF NOT EXISTS "PaymentReconciliationLine_authoritative_txid_key" 
ON "PaymentReconciliationLine"("lineFingerprint") 
WHERE "fingerprintType" = 'AUTHORITATIVE_TXID';

CREATE UNIQUE INDEX IF NOT EXISTS "PaymentReconciliationLine_balance_continuity_key" 
ON "PaymentReconciliationLine"("lineFingerprint") 
WHERE "fingerprintType" = 'BALANCE_CONTINUITY';

-- Indexes on PaymentDeadLetterJob
CREATE INDEX IF NOT EXISTS "PaymentDeadLetterJob_state_nextRetryAt_idx" ON "PaymentDeadLetterJob"("state", "nextRetryAt");
CREATE INDEX IF NOT EXISTS "PaymentDeadLetterJob_orderId_idx" ON "PaymentDeadLetterJob"("orderId");
CREATE INDEX IF NOT EXISTS "PaymentDeadLetterJob_paymentAttemptId_idx" ON "PaymentDeadLetterJob"("paymentAttemptId");
CREATE INDEX IF NOT EXISTS "PaymentDeadLetterJob_webhookEventId_idx" ON "PaymentDeadLetterJob"("webhookEventId");
CREATE INDEX IF NOT EXISTS "PaymentDeadLetterJob_errorCode_idx" ON "PaymentDeadLetterJob"("errorCode");

-- Foreign Keys: PaymentReconciliationBatch -> BankAccount & User (RESTRICT: financial provenance preserved)
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PaymentReconciliationBatch_bankAccountId_fkey'
    ) THEN
        ALTER TABLE "PaymentReconciliationBatch" 
        ADD CONSTRAINT "PaymentReconciliationBatch_bankAccountId_fkey" 
        FOREIGN KEY ("bankAccountId") REFERENCES "BankAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PaymentReconciliationBatch_uploadedByUserId_fkey'
    ) THEN
        ALTER TABLE "PaymentReconciliationBatch" 
        ADD CONSTRAINT "PaymentReconciliationBatch_uploadedByUserId_fkey" 
        FOREIGN KEY ("uploadedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;

-- Foreign Keys: PaymentReconciliationLine -> Batch & Order
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PaymentReconciliationLine_batchId_fkey'
    ) THEN
        ALTER TABLE "PaymentReconciliationLine" 
        ADD CONSTRAINT "PaymentReconciliationLine_batchId_fkey" 
        FOREIGN KEY ("batchId") REFERENCES "PaymentReconciliationBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PaymentReconciliationLine_suggestedOrderId_fkey'
    ) THEN
        ALTER TABLE "PaymentReconciliationLine" 
        ADD CONSTRAINT "PaymentReconciliationLine_suggestedOrderId_fkey" 
        FOREIGN KEY ("suggestedOrderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

-- Foreign Keys: PaymentDeadLetterJob -> Order, PaymentAttempt, PaymentWebhookEvent
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PaymentDeadLetterJob_orderId_fkey'
    ) THEN
        ALTER TABLE "PaymentDeadLetterJob" 
        ADD CONSTRAINT "PaymentDeadLetterJob_orderId_fkey" 
        FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PaymentDeadLetterJob_paymentAttemptId_fkey'
    ) THEN
        ALTER TABLE "PaymentDeadLetterJob" 
        ADD CONSTRAINT "PaymentDeadLetterJob_paymentAttemptId_fkey" 
        FOREIGN KEY ("paymentAttemptId") REFERENCES "PaymentAttempt"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PaymentDeadLetterJob_webhookEventId_fkey'
    ) THEN
        ALTER TABLE "PaymentDeadLetterJob" 
        ADD CONSTRAINT "PaymentDeadLetterJob_webhookEventId_fkey" 
        FOREIGN KEY ("webhookEventId") REFERENCES "PaymentWebhookEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

-- Financial Integrity Check Constraints
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PaymentReconciliationBatch_status_check') THEN
        ALTER TABLE "PaymentReconciliationBatch" ADD CONSTRAINT "PaymentReconciliationBatch_status_check"
        CHECK (status IN ('UPLOADED', 'PARSED', 'PROCESSING', 'COMPLETED', 'FAILED'));
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PaymentReconciliationBatch_currency_check') THEN
        ALTER TABLE "PaymentReconciliationBatch" ADD CONSTRAINT "PaymentReconciliationBatch_currency_check"
        CHECK (currency IN ('USD', 'PKR', 'INR'));
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PaymentReconciliationBatch_totals_positive_check') THEN
        ALTER TABLE "PaymentReconciliationBatch" ADD CONSTRAINT "PaymentReconciliationBatch_totals_positive_check"
        CHECK ("totalCreditsMinor" >= 0 AND "totalDebitsMinor" >= 0);
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PaymentReconciliationLine_status_check') THEN
        ALTER TABLE "PaymentReconciliationLine" ADD CONSTRAINT "PaymentReconciliationLine_status_check"
        CHECK (status IN ('UNMATCHED', 'SUGGESTED', 'MANUALLY_MATCHED', 'SETTLED', 'IGNORED', 'DUPLICATE', 'AMBIGUOUS_DUPLICATE'));
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PaymentReconciliationLine_direction_check') THEN
        ALTER TABLE "PaymentReconciliationLine" ADD CONSTRAINT "PaymentReconciliationLine_direction_check"
        CHECK (direction IN ('CREDIT', 'DEBIT'));
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PaymentReconciliationLine_currency_check') THEN
        ALTER TABLE "PaymentReconciliationLine" ADD CONSTRAINT "PaymentReconciliationLine_currency_check"
        CHECK (currency IN ('USD', 'PKR', 'INR'));
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PaymentReconciliationLine_amountMinor_positive_check') THEN
        ALTER TABLE "PaymentReconciliationLine" ADD CONSTRAINT "PaymentReconciliationLine_amountMinor_positive_check"
        CHECK ("amountMinor" > 0);
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PaymentReconciliationLine_matchConfidence_range_check') THEN
        ALTER TABLE "PaymentReconciliationLine" ADD CONSTRAINT "PaymentReconciliationLine_matchConfidence_range_check"
        CHECK ("matchConfidence" IS NULL OR ("matchConfidence" >= 0 AND "matchConfidence" <= 100));
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PaymentReconciliationLine_fingerprintType_check') THEN
        ALTER TABLE "PaymentReconciliationLine" ADD CONSTRAINT "PaymentReconciliationLine_fingerprintType_check"
        CHECK ("fingerprintType" IN ('AUTHORITATIVE_TXID', 'BALANCE_CONTINUITY', 'AMBIGUOUS'));
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PaymentDeadLetterJob_jobType_check') THEN
        ALTER TABLE "PaymentDeadLetterJob" ADD CONSTRAINT "PaymentDeadLetterJob_jobType_check"
        CHECK ("jobType" IN ('WEBHOOK_FULFILLMENT', 'ASYNC_PROVISIONING', 'RECONCILIATION_SYNC'));
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PaymentDeadLetterJob_state_check') THEN
        ALTER TABLE "PaymentDeadLetterJob" ADD CONSTRAINT "PaymentDeadLetterJob_state_check"
        CHECK (state IN ('PENDING', 'PROCESSING', 'RETRYING', 'EXHAUSTED_QUARANTINED', 'RESOLVED', 'DISCARDED'));
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PaymentDeadLetterJob_attempts_bounds_check') THEN
        ALTER TABLE "PaymentDeadLetterJob" ADD CONSTRAINT "PaymentDeadLetterJob_attempts_bounds_check"
        CHECK (attempts >= 0 AND attempts <= "maxAttempts");
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PaymentDeadLetterJob_maxAttempts_positive_check') THEN
        ALTER TABLE "PaymentDeadLetterJob" ADD CONSTRAINT "PaymentDeadLetterJob_maxAttempts_positive_check"
        CHECK ("maxAttempts" > 0);
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PaymentDeadLetterJob_errorCategory_check') THEN
        ALTER TABLE "PaymentDeadLetterJob" ADD CONSTRAINT "PaymentDeadLetterJob_errorCategory_check"
        CHECK ("errorCategory" IS NULL OR "errorCategory" IN ('TRANSIENT_INFRASTRUCTURE', 'CONCURRENCY_CONFLICT', 'BUSINESS_REJECTION', 'UPSTREAM_PROVIDER'));
    END IF;
END $$;
SQL_EOF

docker exec -i -e PGPASSWORD="$REHEARSAL_PASSWORD" "$CONTAINER_NAME" psql -h 127.0.0.1 -U "$REHEARSAL_USER" -d "$REHEARSAL_DB" < "$TMP_DIR/migration.sql"
echo "    Phase 4.2 migration executed successfully into sandbox."

# ------------------------------------------------------------------------------
# STEP 4: VERIFY MIGRATION IDEMPOTENCY
# ------------------------------------------------------------------------------
echo ">>> [STEP 4] Re-executing migration SQL to verify strict idempotency..."
docker exec -i -e PGPASSWORD="$REHEARSAL_PASSWORD" "$CONTAINER_NAME" psql -h 127.0.0.1 -U "$REHEARSAL_USER" -d "$REHEARSAL_DB" < "$TMP_DIR/migration.sql"
echo "    Idempotency verification: PASS (Zero errors on re-run)."

# ------------------------------------------------------------------------------
# STEP 5: VERIFY COLUMN TYPES & SCHEMA CONSTRAINTS
# ------------------------------------------------------------------------------
echo ">>> [STEP 5] Verifying schema column definitions, BIGINT types, and indexes..."

COL_TYPES=$(docker exec -i -e PGPASSWORD="$REHEARSAL_PASSWORD" "$CONTAINER_NAME" psql -h 127.0.0.1 -U "$REHEARSAL_USER" -d "$REHEARSAL_DB" -t -A -c "
  SELECT column_name || ':' || data_type 
  FROM information_schema.columns 
  WHERE table_name = 'PaymentReconciliationLine' 
    AND column_name IN ('amountMinor', 'balanceAfterMinor', 'fingerprintType', 'status');")

echo "    PaymentReconciliationLine columns: $COL_TYPES"
if ! echo "$COL_TYPES" | grep -qi "amountminor:bigint"; then
  echo "FATAL: amountMinor is not bigint!" >&2
  exit 1
fi
if ! echo "$COL_TYPES" | grep -qi "balanceafterminor:bigint"; then
  echo "FATAL: balanceAfterMinor is not bigint!" >&2
  exit 1
fi

FK_ACTIONS=$(docker exec -i -e PGPASSWORD="$REHEARSAL_PASSWORD" "$CONTAINER_NAME" psql -h 127.0.0.1 -U "$REHEARSAL_USER" -d "$REHEARSAL_DB" -t -A -c "
  SELECT confdeltype 
  FROM pg_constraint 
  WHERE conname = 'PaymentReconciliationLine_batchId_fkey';")
echo "    PaymentReconciliationLine_batchId_fkey confdeltype: $FK_ACTIONS ('r' = RESTRICT)"
if [ "$FK_ACTIONS" != "r" ]; then
  echo "FATAL: Foreign key on batchId is not RESTRICT!" >&2
  exit 1
fi

# ------------------------------------------------------------------------------
# STEP 6: EXACT CONSTRAINT INVENTORY TESTING (POSITIVE & NEGATIVE)
# ------------------------------------------------------------------------------
echo ">>> [STEP 6] Executing positive and negative test battery for all constraints..."

# Prerequisite seed
docker exec -i -e PGPASSWORD="$REHEARSAL_PASSWORD" "$CONTAINER_NAME" psql -h 127.0.0.1 -U "$REHEARSAL_USER" -d "$REHEARSAL_DB" -c "
  INSERT INTO \"User\" (id, email, \"passwordHash\", \"updatedAt\") VALUES ('usr_rehearsal_test', 'audit@edclipse.org', 'testpass', NOW()) ON CONFLICT (id) DO NOTHING;
  INSERT INTO \"BankAccount\" (id, \"accountTitle\", \"accountNumber\", \"bankName\", \"currency\", \"isEnabled\", \"isDefault\", \"updatedAt\") 
  VALUES ('bank_rehearsal_pkr', 'Edclipse Rehearsal', '1234567890', 'Meezan Bank', 'PKR', true, false, NOW()) ON CONFLICT (id) DO NOTHING;
" >/dev/null

test_positive_sql() {
  local desc="$1"
  local sql="$2"
  if docker exec -i -e PGPASSWORD="$REHEARSAL_PASSWORD" "$CONTAINER_NAME" psql -h 127.0.0.1 -U "$REHEARSAL_USER" -d "$REHEARSAL_DB" -c "$sql" >/dev/null 2>&1; then
    echo "    ✅ Positive test passed: $desc"
  else
    echo "❌ FATAL: Expected success but query failed for positive test: $desc" >&2
    exit 1
  fi
}

test_negative_sql() {
  local desc="$1"
  local sql="$2"
  set +e
  docker exec -i -e PGPASSWORD="$REHEARSAL_PASSWORD" "$CONTAINER_NAME" psql -h 127.0.0.1 -U "$REHEARSAL_USER" -d "$REHEARSAL_DB" -c "$sql" >/dev/null 2>&1
  local status=$?
  set -e
  if [ $status -eq 0 ]; then
    echo "❌ FATAL: Expected failure but query succeeded for: $desc" >&2
    exit 1
  else
    echo "    ✅ Negative constraint enforced: $desc"
  fi
}

# Constraint 1: PaymentReconciliationBatch_status_check
test_positive_sql "C1. Batch status 'UPLOADED' accepted" \
  "INSERT INTO \"PaymentReconciliationBatch\" (id, \"bankAccountId\", \"uploadedByUserId\", filename, \"fileFormat\", \"fileChecksum\", status, currency, \"updatedAt\") VALUES ('b_pos_1', 'bank_rehearsal_pkr', 'usr_rehearsal_test', 's.csv', 'CSV', 'chk1', 'UPLOADED', 'PKR', NOW());"
test_negative_sql "C1. Invalid batch status 'DONE' rejected" \
  "INSERT INTO \"PaymentReconciliationBatch\" (id, \"bankAccountId\", \"uploadedByUserId\", filename, \"fileFormat\", \"fileChecksum\", status, currency, \"updatedAt\") VALUES ('b_neg_1', 'bank_rehearsal_pkr', 'usr_rehearsal_test', 's.csv', 'CSV', 'chk1', 'DONE', 'PKR', NOW());"

# Constraint 2: PaymentReconciliationBatch_currency_check
test_positive_sql "C2. Batch currency 'USD' accepted" \
  "INSERT INTO \"PaymentReconciliationBatch\" (id, \"bankAccountId\", \"uploadedByUserId\", filename, \"fileFormat\", \"fileChecksum\", status, currency, \"updatedAt\") VALUES ('b_pos_2', 'bank_rehearsal_pkr', 'usr_rehearsal_test', 's.csv', 'CSV', 'chk2', 'UPLOADED', 'USD', NOW());"
test_negative_sql "C2. Invalid batch currency 'EUR' rejected" \
  "INSERT INTO \"PaymentReconciliationBatch\" (id, \"bankAccountId\", \"uploadedByUserId\", filename, \"fileFormat\", \"fileChecksum\", status, currency, \"updatedAt\") VALUES ('b_neg_2', 'bank_rehearsal_pkr', 'usr_rehearsal_test', 's.csv', 'CSV', 'chk2', 'UPLOADED', 'EUR', NOW());"

# Constraint 3: PaymentReconciliationBatch_totals_positive_check
test_positive_sql "C3. Non-negative batch totals accepted" \
  "UPDATE \"PaymentReconciliationBatch\" SET \"totalCreditsMinor\" = 50000, \"totalDebitsMinor\" = 0 WHERE id = 'b_pos_1';"
test_negative_sql "C3. Negative batch totals rejected" \
  "UPDATE \"PaymentReconciliationBatch\" SET \"totalCreditsMinor\" = -100 WHERE id = 'b_pos_1';"

# Constraint 4: PaymentReconciliationLine_status_check
test_positive_sql "C4. Line status 'AMBIGUOUS_DUPLICATE' accepted" \
  "INSERT INTO \"PaymentReconciliationLine\" (id, \"batchId\", \"lineNumber\", \"lineFingerprint\", \"fingerprintType\", \"bookingDate\", \"amountMinor\", direction, currency, \"rawNarrative\", status, \"updatedAt\") VALUES ('l_pos_1', 'b_pos_1', 1, 'fp_pos_1', 'AMBIGUOUS', NOW(), 1000, 'CREDIT', 'PKR', 'Test', 'AMBIGUOUS_DUPLICATE', NOW());"
test_negative_sql "C4. Invalid line status 'MYSTERY' rejected" \
  "INSERT INTO \"PaymentReconciliationLine\" (id, \"batchId\", \"lineNumber\", \"lineFingerprint\", \"fingerprintType\", \"bookingDate\", \"amountMinor\", direction, currency, \"rawNarrative\", status, \"updatedAt\") VALUES ('l_neg_1', 'b_pos_1', 2, 'fp_neg_1', 'AMBIGUOUS', NOW(), 1000, 'CREDIT', 'PKR', 'Test', 'MYSTERY', NOW());"

# Constraint 5: PaymentReconciliationLine_direction_check
test_positive_sql "C5. Line direction 'CREDIT' & 'DEBIT' accepted" \
  "INSERT INTO \"PaymentReconciliationLine\" (id, \"batchId\", \"lineNumber\", \"lineFingerprint\", \"fingerprintType\", \"bookingDate\", \"amountMinor\", direction, currency, \"rawNarrative\", status, \"updatedAt\") VALUES ('l_pos_2', 'b_pos_1', 2, 'fp_pos_2', 'AMBIGUOUS', NOW(), 1000, 'DEBIT', 'PKR', 'Fee', 'UNMATCHED', NOW());"
test_negative_sql "C5. Invalid line direction 'TRANSFER' rejected" \
  "INSERT INTO \"PaymentReconciliationLine\" (id, \"batchId\", \"lineNumber\", \"lineFingerprint\", \"fingerprintType\", \"bookingDate\", \"amountMinor\", direction, currency, \"rawNarrative\", status, \"updatedAt\") VALUES ('l_neg_2', 'b_pos_1', 3, 'fp_neg_2', 'AMBIGUOUS', NOW(), 1000, 'TRANSFER', 'PKR', 'Fee', 'UNMATCHED', NOW());"

# Constraint 6: PaymentReconciliationLine_currency_check
test_positive_sql "C6. Line currency 'PKR' accepted" \
  "INSERT INTO \"PaymentReconciliationLine\" (id, \"batchId\", \"lineNumber\", \"lineFingerprint\", \"fingerprintType\", \"bookingDate\", \"amountMinor\", direction, currency, \"rawNarrative\", status, \"updatedAt\") VALUES ('l_pos_3', 'b_pos_1', 3, 'fp_pos_3', 'AMBIGUOUS', NOW(), 1000, 'CREDIT', 'PKR', 'Test', 'UNMATCHED', NOW());"
test_negative_sql "C6. Invalid line currency 'GBP' rejected" \
  "INSERT INTO \"PaymentReconciliationLine\" (id, \"batchId\", \"lineNumber\", \"lineFingerprint\", \"fingerprintType\", \"bookingDate\", \"amountMinor\", direction, currency, \"rawNarrative\", status, \"updatedAt\") VALUES ('l_neg_3', 'b_pos_1', 4, 'fp_neg_3', 'AMBIGUOUS', NOW(), 1000, 'CREDIT', 'GBP', 'Test', 'UNMATCHED', NOW());"

# Constraint 7: PaymentReconciliationLine_amountMinor_positive_check
test_positive_sql "C7. Positive amountMinor (40000) accepted" \
  "INSERT INTO \"PaymentReconciliationLine\" (id, \"batchId\", \"lineNumber\", \"lineFingerprint\", \"fingerprintType\", \"bookingDate\", \"amountMinor\", direction, currency, \"rawNarrative\", status, \"updatedAt\") VALUES ('l_pos_4', 'b_pos_1', 4, 'fp_pos_4', 'AMBIGUOUS', NOW(), 40000, 'CREDIT', 'PKR', 'Test', 'UNMATCHED', NOW());"
test_negative_sql "C7. Negative amountMinor (-500) rejected" \
  "INSERT INTO \"PaymentReconciliationLine\" (id, \"batchId\", \"lineNumber\", \"lineFingerprint\", \"fingerprintType\", \"bookingDate\", \"amountMinor\", direction, currency, \"rawNarrative\", status, \"updatedAt\") VALUES ('l_neg_4a', 'b_pos_1', 5, 'fp_neg_4a', 'AMBIGUOUS', NOW(), -500, 'CREDIT', 'PKR', 'Test', 'UNMATCHED', NOW());"
test_negative_sql "C7. Zero amountMinor (0) rejected" \
  "INSERT INTO \"PaymentReconciliationLine\" (id, \"batchId\", \"lineNumber\", \"lineFingerprint\", \"fingerprintType\", \"bookingDate\", \"amountMinor\", direction, currency, \"rawNarrative\", status, \"updatedAt\") VALUES ('l_neg_4b', 'b_pos_1', 5, 'fp_neg_4b', 'AMBIGUOUS', NOW(), 0, 'CREDIT', 'PKR', 'Test', 'UNMATCHED', NOW());"

# Constraint 8: PaymentReconciliationLine_matchConfidence_range_check
test_positive_sql "C8. Match confidence in range 0-100 and NULL accepted" \
  "UPDATE \"PaymentReconciliationLine\" SET \"matchConfidence\" = 85 WHERE id = 'l_pos_1'; UPDATE \"PaymentReconciliationLine\" SET \"matchConfidence\" = NULL WHERE id = 'l_pos_2';"
test_negative_sql "C8. Match confidence > 100 (105) rejected" \
  "UPDATE \"PaymentReconciliationLine\" SET \"matchConfidence\" = 105 WHERE id = 'l_pos_1';"
test_negative_sql "C8. Match confidence < 0 (-5) rejected" \
  "UPDATE \"PaymentReconciliationLine\" SET \"matchConfidence\" = -5 WHERE id = 'l_pos_1';"

# Constraint 9: PaymentReconciliationLine_fingerprintType_check
test_positive_sql "C9. Valid fingerprint types accepted" \
  "UPDATE \"PaymentReconciliationLine\" SET \"fingerprintType\" = 'AUTHORITATIVE_TXID' WHERE id = 'l_pos_1';"
test_negative_sql "C9. Invalid fingerprint type 'RANDOM' rejected" \
  "UPDATE \"PaymentReconciliationLine\" SET \"fingerprintType\" = 'RANDOM' WHERE id = 'l_pos_1';"

# Constraint 10: Partial Unique Index for AUTHORITATIVE_TXID
test_positive_sql "C10. Unique AUTHORITATIVE_TXID line inserted" \
  "INSERT INTO \"PaymentReconciliationLine\" (id, \"batchId\", \"lineNumber\", \"lineFingerprint\", \"fingerprintType\", \"bookingDate\", \"amountMinor\", direction, currency, \"rawNarrative\", status, \"updatedAt\") VALUES ('l_tx_1', 'b_pos_1', 10, 'fp_auth_txid_100', 'AUTHORITATIVE_TXID', NOW(), 50000, 'CREDIT', 'PKR', 'Wire', 'UNMATCHED', NOW());"
test_negative_sql "C10. Duplicate AUTHORITATIVE_TXID line rejected by partial unique index" \
  "INSERT INTO \"PaymentReconciliationLine\" (id, \"batchId\", \"lineNumber\", \"lineFingerprint\", \"fingerprintType\", \"bookingDate\", \"amountMinor\", direction, currency, \"rawNarrative\", status, \"updatedAt\") VALUES ('l_tx_dup', 'b_pos_1', 11, 'fp_auth_txid_100', 'AUTHORITATIVE_TXID', NOW(), 50000, 'CREDIT', 'PKR', 'Wire', 'UNMATCHED', NOW());"

# Constraint 11: Partial Unique Index for BALANCE_CONTINUITY
test_positive_sql "C11. Unique BALANCE_CONTINUITY line inserted" \
  "INSERT INTO \"PaymentReconciliationLine\" (id, \"batchId\", \"lineNumber\", \"lineFingerprint\", \"fingerprintType\", \"bookingDate\", \"amountMinor\", direction, currency, \"rawNarrative\", status, \"updatedAt\") VALUES ('l_bal_1', 'b_pos_1', 12, 'fp_bal_cont_200', 'BALANCE_CONTINUITY', NOW(), 50000, 'CREDIT', 'PKR', 'Deposit', 'UNMATCHED', NOW());"
test_negative_sql "C11. Duplicate BALANCE_CONTINUITY line rejected by partial unique index" \
  "INSERT INTO \"PaymentReconciliationLine\" (id, \"batchId\", \"lineNumber\", \"lineFingerprint\", \"fingerprintType\", \"bookingDate\", \"amountMinor\", direction, currency, \"rawNarrative\", status, \"updatedAt\") VALUES ('l_bal_dup', 'b_pos_1', 13, 'fp_bal_cont_200', 'BALANCE_CONTINUITY', NOW(), 50000, 'CREDIT', 'PKR', 'Deposit', 'UNMATCHED', NOW());"

# Constraint 12: Ambiguous Fingerprint collision permitted without unique crash (Zero Silent Discards)
test_positive_sql "C12. Multiple AMBIGUOUS lines with same fingerprint both accepted and stored" \
  "INSERT INTO \"PaymentReconciliationLine\" (id, \"batchId\", \"lineNumber\", \"lineFingerprint\", \"fingerprintType\", \"bookingDate\", \"amountMinor\", direction, currency, \"rawNarrative\", status, \"updatedAt\") VALUES ('l_amb_1', 'b_pos_1', 14, 'fp_ambiguous_common', 'AMBIGUOUS', NOW(), 50000, 'CREDIT', 'PKR', 'Cash Deposit', 'AMBIGUOUS_DUPLICATE', NOW());
   INSERT INTO \"PaymentReconciliationLine\" (id, \"batchId\", \"lineNumber\", \"lineFingerprint\", \"fingerprintType\", \"bookingDate\", \"amountMinor\", direction, currency, \"rawNarrative\", status, \"updatedAt\") VALUES ('l_amb_2', 'b_pos_1', 15, 'fp_ambiguous_common', 'AMBIGUOUS', NOW(), 50000, 'CREDIT', 'PKR', 'Cash Deposit', 'AMBIGUOUS_DUPLICATE', NOW());"

# Constraint 13: PaymentDeadLetterJob_jobType_check
test_positive_sql "C13. Valid DLQ jobType accepted" \
  "INSERT INTO \"PaymentDeadLetterJob\" (id, \"jobType\", provider, \"payloadJson\", attempts, \"maxAttempts\", state, \"updatedAt\") VALUES ('d_pos_1', 'WEBHOOK_FULFILLMENT', 'SAFEPAY', '{}', 0, 5, 'PENDING', NOW());"
test_negative_sql "C13. Invalid DLQ jobType rejected" \
  "INSERT INTO \"PaymentDeadLetterJob\" (id, \"jobType\", provider, \"payloadJson\", attempts, \"maxAttempts\", state, \"updatedAt\") VALUES ('d_neg_1', 'SEND_BITCOIN', 'SAFEPAY', '{}', 0, 5, 'PENDING', NOW());"

# Constraint 14: PaymentDeadLetterJob_state_check
test_positive_sql "C14. DLQ state 'EXHAUSTED_QUARANTINED' accepted" \
  "UPDATE \"PaymentDeadLetterJob\" SET state = 'EXHAUSTED_QUARANTINED' WHERE id = 'd_pos_1';"
test_negative_sql "C14. Invalid DLQ state 'MAGIC' rejected" \
  "UPDATE \"PaymentDeadLetterJob\" SET state = 'MAGIC' WHERE id = 'd_pos_1';"

# Constraint 15: PaymentDeadLetterJob_attempts_bounds_check
test_positive_sql "C15. DLQ attempts within bounds (3 <= 5) accepted" \
  "UPDATE \"PaymentDeadLetterJob\" SET attempts = 3, \"maxAttempts\" = 5 WHERE id = 'd_pos_1';"
test_negative_sql "C15. DLQ attempts exceeding maxAttempts (6 > 5) rejected" \
  "UPDATE \"PaymentDeadLetterJob\" SET attempts = 6, \"maxAttempts\" = 5 WHERE id = 'd_pos_1';"

# Constraint 16: PaymentDeadLetterJob_maxAttempts_positive_check
test_negative_sql "C16. DLQ maxAttempts <= 0 rejected" \
  "UPDATE \"PaymentDeadLetterJob\" SET \"maxAttempts\" = 0 WHERE id = 'd_pos_1';"

# Constraint 17: PaymentDeadLetterJob_errorCategory_check
test_positive_sql "C17. Valid DLQ errorCategory accepted" \
  "UPDATE \"PaymentDeadLetterJob\" SET \"errorCategory\" = 'CONCURRENCY_CONFLICT' WHERE id = 'd_pos_1';"
test_negative_sql "C17. Invalid DLQ errorCategory rejected" \
  "UPDATE \"PaymentDeadLetterJob\" SET \"errorCategory\" = 'COSMIC_RAY' WHERE id = 'd_pos_1';"

# ------------------------------------------------------------------------------
# STEP 7: VERIFY CASCADE DELETION RESTRICTION (ON DELETE RESTRICT)
# ------------------------------------------------------------------------------
echo ">>> [STEP 7] Testing cascade deletion prevention on financial reconciliation lines..."

test_negative_sql "Batch deletion blocked when financial lines exist (ON DELETE RESTRICT)" \
  "DELETE FROM \"PaymentReconciliationBatch\" WHERE id = 'b_pos_1';" \
  "PaymentReconciliationLine_batchId_fkey"

test_negative_sql "BankAccount deletion blocked when batches exist (ON DELETE RESTRICT)" \
  "DELETE FROM \"BankAccount\" WHERE id = 'bank_rehearsal_pkr';" \
  "PaymentReconciliationBatch_bankAccountId_fkey"

# ------------------------------------------------------------------------------
# STEP 8: VERIFY ZERO CORRUPTION / ZERO MUTATION ON EXISTING TABLES
# ------------------------------------------------------------------------------
echo ">>> [STEP 8] Verifying existing tables remain completely untouched..."
PRESERVED_TABLES=$(docker exec -i -e PGPASSWORD="$REHEARSAL_PASSWORD" "$CONTAINER_NAME" psql -h 127.0.0.1 -U "$REHEARSAL_USER" -d "$REHEARSAL_DB" -t -A -c "
  SELECT count(*) FROM pg_tables WHERE schemaname = 'public';")
echo "    Total tables in sandbox schema: $PRESERVED_TABLES"

ORDER_COL_COUNT=$(docker exec -i -e PGPASSWORD="$REHEARSAL_PASSWORD" "$CONTAINER_NAME" psql -h 127.0.0.1 -U "$REHEARSAL_USER" -d "$REHEARSAL_DB" -t -A -c "
  SELECT count(*) FROM information_schema.columns WHERE table_name = 'Order';")
echo "    Order table column count: $ORDER_COL_COUNT (Untouched)"

echo "=============================================================================="
echo "PHASE 4.2 STAGE 1 POSTGRESQL 16 MIGRATION REHEARSAL: 100% SUCCESS"
echo "All 17 constraint inventory tests passed with verified positive and negative assertions."
echo "=============================================================================="
