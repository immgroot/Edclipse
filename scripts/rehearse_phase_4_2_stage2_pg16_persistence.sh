#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — PHASE 4.2 STAGE 2 POSTGRESQL 16 PERSISTENCE REHEARSAL
# Isolated Sandbox Persistence Verification for Parsed Statements & Matcher
# Zero Production Database Mutation, Zero Production Container Restart
# Governance: Edclipse Master Rule 17 & Rule 18
# ==============================================================================
set -euo pipefail

echo "=============================================================================="
echo "EDCLIPSE CLASSIC — PHASE 4.2 STAGE 2 POSTGRESQL 16 PERSISTENCE REHEARSAL"
echo "Timestamp: $(date -u '+%Y-%m-%d %H:%M:%S UTC')"
echo "Host: $(hostname) ($(whoami))"
echo "=============================================================================="

CONTAINER_NAME="edclipse_rehearsal_pg16_p42_s2_$$"
NETWORK_NAME="edclipse_net_rehearsal_p42_s2_$$"
REHEARSAL_DB="edclipse_rehearsal_p42_s2"
REHEARSAL_USER="rehearsal_admin"
REHEARSAL_PASSWORD="rehearsal_secret_${RANDOM}_${RANDOM}"
TMP_DIR="/tmp/rehearsal_p42_s2_$$"

mkdir -p "$TMP_DIR"
chmod 700 "$TMP_DIR"

cleanup() {
  echo ""
  echo ">>> [CLEANUP] Tearing down disposable rehearsal container & network..."
  docker rm -f "$CONTAINER_NAME" 2>/dev/null || true
  docker network rm "$NETWORK_NAME" 2>/dev/null || true
  rm -rf "$TMP_DIR" 2>/dev/null || true
  echo ">>> [CLEANUP] Teardown complete. Zero residue remaining."
}
trap cleanup EXIT INT TERM

# ------------------------------------------------------------------------------
# STEP 1: CREATE ISOLATED DOCKER NETWORK & DISPOSABLE PG16 CONTAINER
# ------------------------------------------------------------------------------
echo ">>> [STEP 1] Spinning up disposable PostgreSQL 16 container on isolated bridge network..."
docker network create "$NETWORK_NAME" >/dev/null

docker run -d \
  --name "$CONTAINER_NAME" \
  --network "$NETWORK_NAME" \
  -e POSTGRES_USER="$REHEARSAL_USER" \
  -e POSTGRES_PASSWORD="$REHEARSAL_PASSWORD" \
  -e POSTGRES_DB="$REHEARSAL_DB" \
  postgres:16-alpine >/dev/null

READY=false
for i in {1..30}; do
  sleep 1
  if docker exec -e PGPASSWORD="$REHEARSAL_PASSWORD" "$CONTAINER_NAME" pg_isready -h 127.0.0.1 -U "$REHEARSAL_USER" -d "$REHEARSAL_DB" >/dev/null 2>&1; then
    if docker exec -e PGPASSWORD="$REHEARSAL_PASSWORD" "$CONTAINER_NAME" psql -h 127.0.0.1 -U "$REHEARSAL_USER" -d "$REHEARSAL_DB" -c "SELECT 1" >/dev/null 2>&1; then
      echo "    PostgreSQL 16 container ready on attempt $i."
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
# STEP 2: RESTORE 20-MIGRATION BASELINE SCHEMA INTO SANDBOX
# ------------------------------------------------------------------------------
echo ">>> [STEP 2] Extracting schema baseline & migration history from production into sandbox..."
docker exec edclipse_postgres pg_dump -U edclipse_admin -d edclipse_prod --schema-only --no-owner --no-privileges > "$TMP_DIR/baseline_schema.sql"
docker exec edclipse_postgres pg_dump -U edclipse_admin -d edclipse_prod --table=_prisma_migrations --data-only --no-owner --no-privileges > "$TMP_DIR/baseline_migrations.sql"

docker exec -i -e PGPASSWORD="$REHEARSAL_PASSWORD" "$CONTAINER_NAME" psql -h 127.0.0.1 -U "$REHEARSAL_USER" -d "$REHEARSAL_DB" -q < "$TMP_DIR/baseline_schema.sql" >/dev/null 2>&1 || true
docker exec -i -e PGPASSWORD="$REHEARSAL_PASSWORD" "$CONTAINER_NAME" psql -h 127.0.0.1 -U "$REHEARSAL_USER" -d "$REHEARSAL_DB" -q < "$TMP_DIR/baseline_migrations.sql" >/dev/null 2>&1 || true

BASELINE_COUNT=$(docker exec -i -e PGPASSWORD="$REHEARSAL_PASSWORD" "$CONTAINER_NAME" psql -h 127.0.0.1 -U "$REHEARSAL_USER" -d "$REHEARSAL_DB" -t -A -c \
  "SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;")
echo "    Loaded baseline active migration count: $BASELINE_COUNT (Expected: 20)"
if [ "$BASELINE_COUNT" -ne 20 ]; then
  echo "FATAL: Expected exactly 20 migrations in baseline schema, found $BASELINE_COUNT" >&2
  exit 1
fi

# ------------------------------------------------------------------------------
# STEP 3: APPLY PHASE 4.2 MIGRATION DDL
# ------------------------------------------------------------------------------
echo ">>> [STEP 3] Applying Phase 4.2 migration DDL to sandbox database..."

cat <<'SQL_EOF' > "$TMP_DIR/migration.sql"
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
    "currency" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PaymentReconciliationBatch_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "PaymentReconciliationLine" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "lineNumber" INTEGER NOT NULL,
    "lineFingerprint" TEXT NOT NULL,
    "fingerprintType" TEXT NOT NULL DEFAULT 'AMBIGUOUS',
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
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PaymentReconciliationLine_pkey" PRIMARY KEY ("id")
);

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
    "lastError" TEXT,
    "lastErrorDetailsJson" TEXT,
    "errorCode" TEXT,
    "errorCategory" TEXT,
    "diagnosticMetadataJson" TEXT,
    "resolvedByUserId" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "resolutionNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PaymentDeadLetterJob_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "PaymentReconciliationBatch_bankAccountId_createdAt_idx" ON "PaymentReconciliationBatch"("bankAccountId", "createdAt");
CREATE INDEX IF NOT EXISTS "PaymentReconciliationBatch_fileChecksum_idx" ON "PaymentReconciliationBatch"("fileChecksum");
CREATE INDEX IF NOT EXISTS "PaymentReconciliationBatch_status_idx" ON "PaymentReconciliationBatch"("status");

CREATE INDEX IF NOT EXISTS "PaymentReconciliationLine_batchId_status_idx" ON "PaymentReconciliationLine"("batchId", "status");
CREATE INDEX IF NOT EXISTS "PaymentReconciliationLine_suggestedOrderId_idx" ON "PaymentReconciliationLine"("suggestedOrderId");
CREATE INDEX IF NOT EXISTS "PaymentReconciliationLine_bookingDate_idx" ON "PaymentReconciliationLine"("bookingDate");
CREATE INDEX IF NOT EXISTS "PaymentReconciliationLine_status_idx" ON "PaymentReconciliationLine"("status");
CREATE INDEX IF NOT EXISTS "PaymentReconciliationLine_lineFingerprint_idx" ON "PaymentReconciliationLine"("lineFingerprint");

CREATE UNIQUE INDEX IF NOT EXISTS "PaymentReconciliationLine_authoritative_txid_key" 
ON "PaymentReconciliationLine"("lineFingerprint") 
WHERE "fingerprintType" = 'AUTHORITATIVE_TXID';

CREATE UNIQUE INDEX IF NOT EXISTS "PaymentReconciliationLine_balance_continuity_key" 
ON "PaymentReconciliationLine"("lineFingerprint") 
WHERE "fingerprintType" = 'BALANCE_CONTINUITY';

CREATE INDEX IF NOT EXISTS "PaymentDeadLetterJob_state_nextRetryAt_idx" ON "PaymentDeadLetterJob"("state", "nextRetryAt");
CREATE INDEX IF NOT EXISTS "PaymentDeadLetterJob_orderId_idx" ON "PaymentDeadLetterJob"("orderId");
CREATE INDEX IF NOT EXISTS "PaymentDeadLetterJob_paymentAttemptId_idx" ON "PaymentDeadLetterJob"("paymentAttemptId");
CREATE INDEX IF NOT EXISTS "PaymentDeadLetterJob_webhookEventId_idx" ON "PaymentDeadLetterJob"("webhookEventId");

ALTER TABLE "PaymentReconciliationBatch" 
    DROP CONSTRAINT IF EXISTS "PaymentReconciliationBatch_bankAccountId_fkey",
    ADD CONSTRAINT "PaymentReconciliationBatch_bankAccountId_fkey" FOREIGN KEY ("bankAccountId") REFERENCES "BankAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PaymentReconciliationBatch" 
    DROP CONSTRAINT IF EXISTS "PaymentReconciliationBatch_uploadedByUserId_fkey",
    ADD CONSTRAINT "PaymentReconciliationBatch_uploadedByUserId_fkey" FOREIGN KEY ("uploadedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PaymentReconciliationLine" 
    DROP CONSTRAINT IF EXISTS "PaymentReconciliationLine_batchId_fkey",
    ADD CONSTRAINT "PaymentReconciliationLine_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "PaymentReconciliationBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PaymentReconciliationLine" 
    DROP CONSTRAINT IF EXISTS "PaymentReconciliationLine_suggestedOrderId_fkey",
    ADD CONSTRAINT "PaymentReconciliationLine_suggestedOrderId_fkey" FOREIGN KEY ("suggestedOrderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PaymentDeadLetterJob" 
    DROP CONSTRAINT IF EXISTS "PaymentDeadLetterJob_orderId_fkey",
    ADD CONSTRAINT "PaymentDeadLetterJob_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PaymentDeadLetterJob" 
    DROP CONSTRAINT IF EXISTS "PaymentDeadLetterJob_paymentAttemptId_fkey",
    ADD CONSTRAINT "PaymentDeadLetterJob_paymentAttemptId_fkey" FOREIGN KEY ("paymentAttemptId") REFERENCES "PaymentAttempt"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PaymentDeadLetterJob" 
    DROP CONSTRAINT IF EXISTS "PaymentDeadLetterJob_webhookEventId_fkey",
    ADD CONSTRAINT "PaymentDeadLetterJob_webhookEventId_fkey" FOREIGN KEY ("webhookEventId") REFERENCES "PaymentWebhookEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PaymentReconciliationBatch"
    DROP CONSTRAINT IF EXISTS "PaymentReconciliationBatch_status_check",
    ADD CONSTRAINT "PaymentReconciliationBatch_status_check" CHECK (status IN ('UPLOADED', 'PARSED', 'PROCESSING', 'COMPLETED', 'FAILED')),
    DROP CONSTRAINT IF EXISTS "PaymentReconciliationBatch_currency_check",
    ADD CONSTRAINT "PaymentReconciliationBatch_currency_check" CHECK (currency IN ('USD', 'PKR', 'INR')),
    DROP CONSTRAINT IF EXISTS "PaymentReconciliationBatch_totals_positive_check",
    ADD CONSTRAINT "PaymentReconciliationBatch_totals_positive_check" CHECK ("totalCreditsMinor" >= 0 AND "totalDebitsMinor" >= 0);

ALTER TABLE "PaymentReconciliationLine"
    DROP CONSTRAINT IF EXISTS "PaymentReconciliationLine_status_check",
    ADD CONSTRAINT "PaymentReconciliationLine_status_check" CHECK (status IN ('UNMATCHED', 'SUGGESTED', 'MANUALLY_MATCHED', 'SETTLED', 'IGNORED', 'DUPLICATE', 'AMBIGUOUS_DUPLICATE')),
    DROP CONSTRAINT IF EXISTS "PaymentReconciliationLine_direction_check",
    ADD CONSTRAINT "PaymentReconciliationLine_direction_check" CHECK (direction IN ('CREDIT', 'DEBIT')),
    DROP CONSTRAINT IF EXISTS "PaymentReconciliationLine_currency_check",
    ADD CONSTRAINT "PaymentReconciliationLine_currency_check" CHECK (currency IN ('USD', 'PKR', 'INR')),
    DROP CONSTRAINT IF EXISTS "PaymentReconciliationLine_amountMinor_positive_check",
    ADD CONSTRAINT "PaymentReconciliationLine_amountMinor_positive_check" CHECK ("amountMinor" > 0),
    DROP CONSTRAINT IF EXISTS "PaymentReconciliationLine_matchConfidence_range_check",
    ADD CONSTRAINT "PaymentReconciliationLine_matchConfidence_range_check" CHECK ("matchConfidence" IS NULL OR ("matchConfidence" >= 0 AND "matchConfidence" <= 100)),
    DROP CONSTRAINT IF EXISTS "PaymentReconciliationLine_fingerprintType_check",
    ADD CONSTRAINT "PaymentReconciliationLine_fingerprintType_check" CHECK ("fingerprintType" IN ('AUTHORITATIVE_TXID', 'BALANCE_CONTINUITY', 'AMBIGUOUS'));

ALTER TABLE "PaymentDeadLetterJob"
    DROP CONSTRAINT IF EXISTS "PaymentDeadLetterJob_jobType_check",
    ADD CONSTRAINT "PaymentDeadLetterJob_jobType_check" CHECK ("jobType" IN ('WEBHOOK_FULFILLMENT', 'ASYNC_PROVISIONING', 'RECONCILIATION_SYNC')),
    DROP CONSTRAINT IF EXISTS "PaymentDeadLetterJob_state_check",
    ADD CONSTRAINT "PaymentDeadLetterJob_state_check" CHECK (state IN ('PENDING', 'PROCESSING', 'RETRYING', 'EXHAUSTED_QUARANTINED', 'RESOLVED', 'DISCARDED')),
    DROP CONSTRAINT IF EXISTS "PaymentDeadLetterJob_attempts_bounds_check",
    ADD CONSTRAINT "PaymentDeadLetterJob_attempts_bounds_check" CHECK (attempts >= 0 AND attempts <= "maxAttempts"),
    DROP CONSTRAINT IF EXISTS "PaymentDeadLetterJob_maxAttempts_positive_check",
    ADD CONSTRAINT "PaymentDeadLetterJob_maxAttempts_positive_check" CHECK ("maxAttempts" > 0),
    DROP CONSTRAINT IF EXISTS "PaymentDeadLetterJob_errorCategory_check",
    ADD CONSTRAINT "PaymentDeadLetterJob_errorCategory_check" CHECK ("errorCategory" IS NULL OR "errorCategory" IN ('TRANSIENT_INFRASTRUCTURE', 'CONCURRENCY_CONFLICT', 'BUSINESS_REJECTION', 'UPSTREAM_PROVIDER'));
SQL_EOF

docker exec -i -e PGPASSWORD="$REHEARSAL_PASSWORD" "$CONTAINER_NAME" psql -h 127.0.0.1 -U "$REHEARSAL_USER" -d "$REHEARSAL_DB" -q < "$TMP_DIR/migration.sql"
echo "    Phase 4.2 Stage 1 migration DDL applied cleanly."

# ------------------------------------------------------------------------------
# STEP 4: SEED PARENT ENTITIES
# ------------------------------------------------------------------------------
echo ">>> [STEP 4] Seeding sandbox parent entities (User, BankAccount, Order)..."

docker exec -i -e PGPASSWORD="$REHEARSAL_PASSWORD" "$CONTAINER_NAME" psql -h 127.0.0.1 -U "$REHEARSAL_USER" -d "$REHEARSAL_DB" -c "
INSERT INTO \"User\" (id, email, \"passwordHash\", name, role, \"createdAt\", \"updatedAt\")
VALUES ('usr_rehearsal_staff', 'staff_rehearsal@edclipse.internal', 'hash_test', 'Rehearsal Staff', 'ADMIN', NOW(), NOW())
ON CONFLICT (id) DO NOTHING;

INSERT INTO \"BankAccount\" (id, \"accountTitle\", \"accountNumber\", \"bankName\", currency, \"isEnabled\", \"createdAt\", \"updatedAt\")
VALUES ('bank_rehearsal_pkr', 'Edclipse Meezan PKR', 'PK36MEZN00012345678901', 'Meezan Bank', 'PKR', true, NOW(), NOW())
ON CONFLICT (id) DO NOTHING;

INSERT INTO \"Order\" (id, \"orderNumber\", \"userId\", purpose, \"amountMinor\", currency, status, \"createdAt\", \"updatedAt\")
VALUES ('ord_rehearsal_01', 'ORD-98213', 'usr_rehearsal_staff', 'COURSE_PURCHASE', 400000, 'PKR', 'PENDING', NOW(), NOW())
ON CONFLICT (id) DO NOTHING;
"

# ------------------------------------------------------------------------------
# STEP 5: EXECUTE REAL PERSISTENCE & CONSTRAINT VERIFICATION
# ------------------------------------------------------------------------------
echo ">>> [STEP 5] Executing real persistence & constraint verification checks..."

PASS_COUNT=0
TOTAL_CHECKS=12

run_check() {
  local num="$1"
  local desc="$2"
  local cmd="$3"
  local expected="$4"

  echo -n "    Check $num: $desc ... "
  local out
  if out=$(eval "$cmd" 2>&1); then
    if [ "$expected" = "PASS" ] || [[ "$out" =~ $expected ]]; then
      echo "PASS"
      PASS_COUNT=$((PASS_COUNT + 1))
    else
      echo "FAIL (Unexpected output: $out)"
      exit 1
    fi
  else
    if [ "$expected" = "ERROR" ] || [[ "$out" =~ $expected ]]; then
      echo "PASS (Expected error caught)"
      PASS_COUNT=$((PASS_COUNT + 1))
    else
      echo "FAIL (Command crashed unexpectedly: $out)"
      exit 1
    fi
  fi
}

PSQL="docker exec -i -e PGPASSWORD=\"$REHEARSAL_PASSWORD\" \"$CONTAINER_NAME\" psql -h 127.0.0.1 -U \"$REHEARSAL_USER\" -d \"$REHEARSAL_DB\" -t -A"

# Check 1: Ingest Batch 1 (CSV Statement)
run_check 1 "Ingest parsed CSV PaymentReconciliationBatch" \
  "$PSQL -c \"INSERT INTO \\\"PaymentReconciliationBatch\\\" (id, \\\"bankAccountId\\\", \\\"uploadedByUserId\\\", filename, \\\"fileFormat\\\", \\\"fileChecksum\\\", status, \\\"totalLines\\\", \\\"totalCreditsMinor\\\", \\\"totalDebitsMinor\\\", currency, \\\"createdAt\\\", \\\"updatedAt\\\") VALUES ('batch_csv_01', 'bank_rehearsal_pkr', 'usr_rehearsal_staff', 'meezan_nov.csv', 'CSV', 'sha256_mock_csv', 'PARSED', 3, 650000, 5000, 'PKR', NOW(), NOW()) RETURNING id;\"" \
  "batch_csv_01"

# Check 2: Ingest Line 1 (AUTHORITATIVE_TXID)
run_check 2 "Ingest Tier 1 AUTHORITATIVE_TXID line" \
  "$PSQL -c \"INSERT INTO \\\"PaymentReconciliationLine\\\" (id, \\\"batchId\\\", \\\"lineNumber\\\", \\\"lineFingerprint\\\", \\\"fingerprintType\\\", \\\"bankTransactionId\\\", \\\"bookingDate\\\", \\\"amountMinor\\\", \\\"balanceAfterMinor\\\", direction, currency, \\\"rawNarrative\\\", \\\"extractedReference\\\", status, \\\"createdAt\\\", \\\"updatedAt\\\") VALUES ('line_csv_01', 'batch_csv_01', 1, 'fp_auth_txid_raast_01', 'AUTHORITATIVE_TXID', 'RAAST-88776655', '2026-11-01', 400000, 15400000, 'CREDIT', 'PKR', 'Raast Transfer ORD-98213', 'ORD-98213', 'UNMATCHED', NOW(), NOW()) RETURNING id;\"" \
  "line_csv_01"

# Check 3: Ingest Line 2 (BALANCE_CONTINUITY)
run_check 3 "Ingest Tier 2 BALANCE_CONTINUITY line" \
  "$PSQL -c \"INSERT INTO \\\"PaymentReconciliationLine\\\" (id, \\\"batchId\\\", \\\"lineNumber\\\", \\\"lineFingerprint\\\", \\\"fingerprintType\\\", \\\"bookingDate\\\", \\\"amountMinor\\\", \\\"balanceAfterMinor\\\", direction, currency, \\\"rawNarrative\\\", status, \\\"createdAt\\\", \\\"updatedAt\\\") VALUES ('line_csv_02', 'batch_csv_01', 2, 'fp_bal_continuity_01', 'BALANCE_CONTINUITY', '2026-11-01', 5000, 15395000, 'DEBIT', 'PKR', 'Service Charge', 'UNMATCHED', NOW(), NOW()) RETURNING id;\"" \
  "line_csv_02"

# Check 4: Ingest Line 3 (AMBIGUOUS)
run_check 4 "Ingest Tier 3 AMBIGUOUS line" \
  "$PSQL -c \"INSERT INTO \\\"PaymentReconciliationLine\\\" (id, \\\"batchId\\\", \\\"lineNumber\\\", \\\"lineFingerprint\\\", \\\"fingerprintType\\\", \\\"bookingDate\\\", \\\"amountMinor\\\", direction, currency, \\\"rawNarrative\\\", status, \\\"createdAt\\\", \\\"updatedAt\\\") VALUES ('line_csv_03', 'batch_csv_01', 3, 'fp_ambiguous_content_01', 'AMBIGUOUS', '2026-11-02', 250000, 'CREDIT', 'PKR', 'Cash Deposit', 'UNMATCHED', NOW(), NOW()) RETURNING id;\"" \
  "line_csv_03"

# Check 5: Ingest Batch 2 (Overlapping Statement)
run_check 5 "Ingest overlapping Batch 2 (MT940 Statement)" \
  "$PSQL -c \"INSERT INTO \\\"PaymentReconciliationBatch\\\" (id, \\\"bankAccountId\\\", \\\"uploadedByUserId\\\", filename, \\\"fileFormat\\\", \\\"fileChecksum\\\", status, \\\"totalLines\\\", \\\"totalCreditsMinor\\\", \\\"totalDebitsMinor\\\", currency, \\\"createdAt\\\", \\\"updatedAt\\\") VALUES ('batch_mt940_02', 'bank_rehearsal_pkr', 'usr_rehearsal_staff', 'statement_nov.mt940', 'MT940', 'sha256_mock_mt940', 'PARSED', 2, 400000, 0, 'PKR', NOW(), NOW()) RETURNING id;\"" \
  "batch_mt940_02"

# Check 6: Attempt duplicate AUTHORITATIVE_TXID line in Batch 2 (Must be blocked by partial index)
run_check 6 "Partial unique index blocks duplicate AUTHORITATIVE_TXID line" \
  "$PSQL -c \"INSERT INTO \\\"PaymentReconciliationLine\\\" (id, \\\"batchId\\\", \\\"lineNumber\\\", \\\"lineFingerprint\\\", \\\"fingerprintType\\\", \\\"bankTransactionId\\\", \\\"bookingDate\\\", \\\"amountMinor\\\", direction, currency, \\\"rawNarrative\\\", status, \\\"createdAt\\\", \\\"updatedAt\\\") VALUES ('line_dup_auth', 'batch_mt940_02', 1, 'fp_auth_txid_raast_01', 'AUTHORITATIVE_TXID', 'RAAST-88776655', '2026-11-01', 400000, 'CREDIT', 'PKR', 'Duplicate Raast', 'UNMATCHED', NOW(), NOW());\"" \
  "PaymentReconciliationLine_authoritative_txid_key"

# Check 7: Attempt duplicate BALANCE_CONTINUITY line in Batch 2 (Must be blocked by partial index)
run_check 7 "Partial unique index blocks duplicate BALANCE_CONTINUITY line" \
  "$PSQL -c \"INSERT INTO \\\"PaymentReconciliationLine\\\" (id, \\\"batchId\\\", \\\"lineNumber\\\", \\\"lineFingerprint\\\", \\\"fingerprintType\\\", \\\"bookingDate\\\", \\\"amountMinor\\\", \\\"balanceAfterMinor\\\", direction, currency, \\\"rawNarrative\\\", status, \\\"createdAt\\\", \\\"updatedAt\\\") VALUES ('line_dup_bal', 'batch_mt940_02', 2, 'fp_bal_continuity_01', 'BALANCE_CONTINUITY', '2026-11-01', 5000, 15395000, 'DEBIT', 'PKR', 'Duplicate Balance Line', 'UNMATCHED', NOW(), NOW());\"" \
  "PaymentReconciliationLine_balance_continuity_key"

# Check 8: Duplicate AMBIGUOUS line is accepted with status AMBIGUOUS_DUPLICATE (No index crash!)
run_check 8 "Partial unique index excludes AMBIGUOUS, allowing multi-row persistence" \
  "$PSQL -c \"INSERT INTO \\\"PaymentReconciliationLine\\\" (id, \\\"batchId\\\", \\\"lineNumber\\\", \\\"lineFingerprint\\\", \\\"fingerprintType\\\", \\\"bookingDate\\\", \\\"amountMinor\\\", direction, currency, \\\"rawNarrative\\\", status, \\\"createdAt\\\", \\\"updatedAt\\\") VALUES ('line_dup_ambiguous', 'batch_mt940_02', 3, 'fp_ambiguous_content_01', 'AMBIGUOUS', '2026-11-02', 250000, 'CREDIT', 'PKR', 'Cash Deposit', 'AMBIGUOUS_DUPLICATE', NOW(), NOW()) RETURNING status;\"" \
  "AMBIGUOUS_DUPLICATE"

# Check 9: Advisory Match Suggestion update
run_check 9 "Persist advisory match suggestion with confidence 95%" \
  "$PSQL -c \"UPDATE \\\"PaymentReconciliationLine\\\" SET \\\"suggestedOrderId\\\" = 'ord_rehearsal_01', \\\"matchConfidence\\\" = 95, status = 'SUGGESTED', \\\"matchReasonsJson\\\" = '[\"EXACT_ORDER_NUMBER\",\"EXACT_AMOUNT_MATCH\"]' WHERE id = 'line_csv_01' RETURNING \\\"matchConfidence\\\";\"" \
  "95"

# Check 10: Cascade Deletion Prevention (ON DELETE RESTRICT blocks batch deletion)
run_check 10 "ON DELETE RESTRICT blocks batch deletion while lines reference it" \
  "$PSQL -c \"DELETE FROM \\\"PaymentReconciliationBatch\\\" WHERE id = 'batch_csv_01';\"" \
  "PaymentReconciliationLine_batchId_fkey"

# Check 11: BigInt Overflow Safety (> 10 Billion minor units / $100M+)
run_check 11 "BigInt columns safely store > 10 Billion minor units (\$100M+)" \
  "$PSQL -c \"INSERT INTO \\\"PaymentReconciliationBatch\\\" (id, \\\"bankAccountId\\\", \\\"uploadedByUserId\\\", filename, \\\"fileFormat\\\", \\\"fileChecksum\\\", status, \\\"totalLines\\\", \\\"totalCreditsMinor\\\", \\\"totalDebitsMinor\\\", currency, \\\"createdAt\\\", \\\"updatedAt\\\") VALUES ('batch_bigint', 'bank_rehearsal_pkr', 'usr_rehearsal_staff', 'corp.csv', 'CSV', 'sha256_corp', 'PARSED', 1, 15000000000, 0, 'PKR', NOW(), NOW()); INSERT INTO \\\"PaymentReconciliationLine\\\" (id, \\\"batchId\\\", \\\"lineNumber\\\", \\\"lineFingerprint\\\", \\\"fingerprintType\\\", \\\"bookingDate\\\", \\\"amountMinor\\\", direction, currency, \\\"rawNarrative\\\", status, \\\"createdAt\\\", \\\"updatedAt\\\") VALUES ('line_bigint', 'batch_bigint', 1, 'fp_bigint_01', 'AMBIGUOUS', '2026-11-01', 15000000000, 'CREDIT', 'PKR', 'Corporate wire', 'UNMATCHED', NOW(), NOW()) RETURNING \\\"amountMinor\\\";\"" \
  "15000000000"

# Check 12: Production Baseline Isolation
PROD_MIG_COUNT=$(docker exec edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -A -c "SELECT count(*) FROM _prisma_migrations;")
run_check 12 "Production VPS database remains untouched at strictly 20 migrations" \
  "echo $PROD_MIG_COUNT" \
  "20"

echo ""
echo "=============================================================================="
echo "STAGE 2 POSTGRESQL 16 PERSISTENCE REHEARSAL: $PASS_COUNT / $TOTAL_CHECKS CHECKS PASSED (100% GREEN)"
echo "=============================================================================="
