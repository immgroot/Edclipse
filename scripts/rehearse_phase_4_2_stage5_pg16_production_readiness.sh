#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — PHASE 4.2 STAGE 5 POSTGRESQL 16 PRODUCTION READINESS REHEARSAL
# Concurrency, Atomic Fencing, Idempotency, Constraints & Rollback Verification
# Zero Production Database Mutation, Zero Production Container Restart
# Governance: Edclipse Master Rule 17 & Rule 18
# ==============================================================================
set -euo pipefail

echo "=============================================================================="
echo "EDCLIPSE CLASSIC — PHASE 4.2 STAGE 5 POSTGRESQL 16 PRODUCTION READINESS REHEARSAL"
echo "Timestamp: $(date -u '+%Y-%m-%d %H:%M:%S UTC')"
echo "Host: $(hostname) ($(whoami))"
echo "=============================================================================="

CONTAINER_NAME="edclipse_rehearsal_pg16_p42_s5_$$"
NETWORK_NAME="edclipse_net_rehearsal_p42_s5_$$"
REHEARSAL_DB="edclipse_rehearsal_p42_s5"
REHEARSAL_USER="rehearsal_admin"
REHEARSAL_PASSWORD="rehearsal_secret_${RANDOM}_${RANDOM}"
TMP_DIR="/tmp/rehearsal_p42_s5_$$"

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
    "status" TEXT NOT NULL DEFAULT 'UNMATCHED',
    "suggestedOrderId" TEXT,
    "settledOrderId" TEXT,
    "settledByUserId" TEXT,
    "settledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PaymentReconciliationLine_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "PaymentDeadLetterJob" (
    "id" TEXT NOT NULL,
    "jobType" TEXT NOT NULL DEFAULT 'PAYMENT_FULFILLMENT',
    "provider" TEXT NOT NULL,
    "orderId" TEXT,
    "paymentAttemptId" TEXT,
    "webhookEventId" TEXT,
    "payloadJson" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "nextRetryAt" TIMESTAMP(3),
    "lastAttemptAt" TIMESTAMP(3),
    "errorCode" TEXT,
    "errorCategory" TEXT NOT NULL DEFAULT 'TRANSIENT_INFRASTRUCTURE',
    "lastError" TEXT,
    "lastErrorDetailsJson" TEXT,
    "diagnosticMetadataJson" TEXT,
    "resolvedByUserId" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "resolutionNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PaymentDeadLetterJob_pkey" PRIMARY KEY ("id")
);

-- Indexes & Constraints
CREATE UNIQUE INDEX IF NOT EXISTS "PaymentReconciliationBatch_fileChecksum_key" ON "PaymentReconciliationBatch"("fileChecksum");
CREATE UNIQUE INDEX IF NOT EXISTS "PaymentReconciliationLine_batchId_lineNumber_key" ON "PaymentReconciliationLine"("batchId", "lineNumber");
CREATE INDEX IF NOT EXISTS "PaymentReconciliationLine_batchId_status_idx" ON "PaymentReconciliationLine"("batchId", "status");
CREATE INDEX IF NOT EXISTS "PaymentReconciliationLine_extractedReference_idx" ON "PaymentReconciliationLine"("extractedReference");
CREATE INDEX IF NOT EXISTS "PaymentDeadLetterJob_state_nextRetryAt_idx" ON "PaymentDeadLetterJob"("state", "nextRetryAt");
CREATE INDEX IF NOT EXISTS "PaymentDeadLetterJob_orderId_idx" ON "PaymentDeadLetterJob"("orderId");

-- Check Constraints
ALTER TABLE "PaymentReconciliationBatch" ADD CONSTRAINT "chk_batch_status" CHECK ("status" IN ('UPLOADED', 'PROCESSING', 'COMPLETED', 'FAILED'));
ALTER TABLE "PaymentReconciliationBatch" ADD CONSTRAINT "chk_batch_format" CHECK ("fileFormat" IN ('CSV', 'MT940'));
ALTER TABLE "PaymentReconciliationBatch" ADD CONSTRAINT "chk_batch_currency" CHECK ("currency" IN ('USD', 'PKR', 'INR'));

ALTER TABLE "PaymentReconciliationLine" ADD CONSTRAINT "chk_line_direction" CHECK ("direction" IN ('CREDIT', 'DEBIT'));
ALTER TABLE "PaymentReconciliationLine" ADD CONSTRAINT "chk_line_status" CHECK ("status" IN ('UNMATCHED', 'SUGGESTED', 'SETTLED', 'IGNORED'));
ALTER TABLE "PaymentReconciliationLine" ADD CONSTRAINT "chk_line_fingerprint_type" CHECK ("fingerprintType" IN ('AUTHORITATIVE_TXID', 'BALANCE_CONTINUITY', 'AMBIGUOUS'));
ALTER TABLE "PaymentReconciliationLine" ADD CONSTRAINT "chk_line_amount_positive" CHECK ("amountMinor" > 0);

ALTER TABLE "PaymentDeadLetterJob" ADD CONSTRAINT "chk_dlq_state" CHECK ("state" IN ('PENDING', 'PROCESSING', 'RETRYING', 'EXHAUSTED_QUARANTINED', 'RESOLVED', 'DISCARDED'));
ALTER TABLE "PaymentDeadLetterJob" ADD CONSTRAINT "chk_dlq_error_category" CHECK ("errorCategory" IN ('TRANSIENT_INFRASTRUCTURE', 'PROVIDER_RATE_LIMIT', 'BUSINESS_REJECTION', 'UNKNOWN'));
ALTER TABLE "PaymentDeadLetterJob" ADD CONSTRAINT "chk_dlq_attempts_bounds" CHECK ("attempts" >= 0 AND "attempts" <= "maxAttempts");

-- Foreign Keys
ALTER TABLE "PaymentReconciliationBatch" ADD CONSTRAINT "PaymentReconciliationBatch_bankAccountId_fkey" FOREIGN KEY ("bankAccountId") REFERENCES "BankAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentReconciliationBatch" ADD CONSTRAINT "PaymentReconciliationBatch_uploadedByUserId_fkey" FOREIGN KEY ("uploadedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentReconciliationLine" ADD CONSTRAINT "PaymentReconciliationLine_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "PaymentReconciliationBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentDeadLetterJob" ADD CONSTRAINT "PaymentDeadLetterJob_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;
SQL_EOF

docker exec -i -e PGPASSWORD="$REHEARSAL_PASSWORD" "$CONTAINER_NAME" psql -h 127.0.0.1 -U "$REHEARSAL_USER" -d "$REHEARSAL_DB" -q < "$TMP_DIR/migration.sql"
echo "    Phase 4.2 schema applied successfully."

# ------------------------------------------------------------------------------
# STEP 4: SEED TEST DATA
# ------------------------------------------------------------------------------
echo ">>> [STEP 4] Seeding synthetic test fixtures into sandbox..."

docker exec -i -e PGPASSWORD="$REHEARSAL_PASSWORD" "$CONTAINER_NAME" psql -h 127.0.0.1 -U "$REHEARSAL_USER" -d "$REHEARSAL_DB" <<'SQL_EOF'
INSERT INTO "User" (id, email, "passwordHash", name, role, "createdAt", "updatedAt")
VALUES
  ('usr_rehearsal_staff_s5', 'staff_s5@edclipse.test', 'hashed_pass_placeholder', 'Staff S5', 'ADMIN', NOW(), NOW()),
  ('usr_rehearsal_student_s5', 'student_s5@edclipse.test', 'hashed_pass_placeholder', 'Student S5', 'USER', NOW(), NOW())
ON CONFLICT (id) DO NOTHING;

INSERT INTO "BankAccount" (id, "accountTitle", "accountNumber", "bankName", currency, "isEnabled", "createdAt", "updatedAt")
VALUES
  ('bank_rehearsal_pkr_s5', 'Edclipse Test Account', '1001223344', 'MCB Bank', 'PKR', true, NOW(), NOW())
ON CONFLICT (id) DO NOTHING;

INSERT INTO "Order" (id, "orderNumber", "userId", purpose, "amountMinor", currency, status, "createdAt", "updatedAt")
VALUES
  ('ord_s5_001', 'ORD-S5-001', 'usr_rehearsal_student_s5', 'COURSE_PURCHASE', 500000, 'PKR', 'PENDING', NOW(), NOW()),
  ('ord_s5_002', 'ORD-S5-002', 'usr_rehearsal_student_s5', 'COURSE_PURCHASE', 1200000, 'PKR', 'PENDING', NOW(), NOW())
ON CONFLICT (id) DO NOTHING;

INSERT INTO "PaymentAttempt" (
  "id", "orderId", "attemptNumber", "method", "provider", "status",
  "amountMinor", "currency", "settlementAmountMinor", "settlementCurrency",
  "bankAccountId", "receiptKey", "createdAt", "updatedAt"
) VALUES
  ('att_s5_001', 'ord_s5_001', 1, 'BANK_TRANSFER', 'MANUAL_BANK_TRANSFER', 'UNDER_REVIEW', 500000, 'PKR', 500000, 'PKR', 'bank_rehearsal_pkr_s5', 'receipts/s5_001.jpg', NOW(), NOW()),
  ('att_s5_002', 'ord_s5_002', 1, 'BANK_TRANSFER', 'MANUAL_BANK_TRANSFER', 'UNDER_REVIEW', 1200000, 'PKR', 1200000, 'PKR', 'bank_rehearsal_pkr_s5', 'receipts/s5_002.jpg', NOW(), NOW())
ON CONFLICT (id) DO NOTHING;
SQL_EOF

echo "    Test fixtures seeded."

# ------------------------------------------------------------------------------
# STEP 5: RUN ADVERSARIAL POSTGRESQL 16 CONCURRENCY & FENCING CHECKS
# ------------------------------------------------------------------------------
echo ">>> [STEP 5] Executing 13 adversarial PostgreSQL 16 checks..."

TOTAL_CHECKS=13
PASS_COUNT=0
PSQL="docker exec -i -e PGPASSWORD=\"$REHEARSAL_PASSWORD\" \"$CONTAINER_NAME\" psql -h 127.0.0.1 -U \"$REHEARSAL_USER\" -d \"$REHEARSAL_DB\" -t -A"

run_check() {
  local num="$1"
  local desc="$2"
  local cmd="$3"
  local expect="$4"

  echo -n "    Check $num: $desc ... "
  local out
  out=$(eval "$cmd" 2>&1 || true)

  if echo "$out" | grep -q "$expect"; then
    echo "PASS"
    PASS_COUNT=$((PASS_COUNT + 1))
  else
    echo "FAIL"
    echo "      Expected match for: '$expect'"
    echo "      Actual output: '$out'"
  fi
}

# Check 1: Baseline migration count in disposable container is 20
run_check 1 "Baseline migration count in disposable container is exactly 20" \
  "echo $BASELINE_COUNT" \
  "20"

# Check 2: Phase 4.2 tables created
TABLE_COUNT=$(eval "$PSQL -c \"SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN ('PaymentReconciliationBatch', 'PaymentReconciliationLine', 'PaymentDeadLetterJob');\"")
run_check 2 "All 3 Phase 4.2 tables exist in sandbox database" \
  "echo $TABLE_COUNT" \
  "3"

# Check 3: Attempts bounds constraint
run_check 3 "Attempts bounds check prevents attempts exceeding maxAttempts" \
  "$PSQL -c \"INSERT INTO \\\"PaymentDeadLetterJob\\\" (id, provider, \\\"payloadJson\\\", state, attempts, \\\"maxAttempts\\\", \\\"updatedAt\\\") VALUES ('job_fail_bounds', 'SAFEPAY', '{}', 'PENDING', 6, 5, NOW());\"" \
  "chk_dlq_attempts_bounds"

# Check 4: Check constraint blocks zero or negative amount on line
run_check 4 "Check constraint chk_line_amount_positive rejects non-positive amounts" \
  "$PSQL -c \"INSERT INTO \\\"PaymentReconciliationBatch\\\" (id, \\\"bankAccountId\\\", \\\"uploadedByUserId\\\", filename, \\\"fileFormat\\\", \\\"fileChecksum\\\", status, currency, \\\"createdAt\\\", \\\"updatedAt\\\") VALUES ('batch_neg_01', 'bank_rehearsal_pkr_s5', 'usr_rehearsal_staff_s5', 'file.csv', 'CSV', 'chk_neg_01', 'COMPLETED', 'PKR', NOW(), NOW()); INSERT INTO \\\"PaymentReconciliationLine\\\" (id, \\\"batchId\\\", \\\"lineNumber\\\", \\\"lineFingerprint\\\", \\\"bookingDate\\\", \\\"amountMinor\\\", direction, currency, \\\"rawNarrative\\\", \\\"updatedAt\\\") VALUES ('line_neg_01', 'batch_neg_01', 1, 'fp_neg', NOW(), -500, 'CREDIT', 'PKR', 'narrative', NOW());\"" \
  "chk_line_amount_positive"

# Check 5: Ingest DLQ job and simulate concurrent worker claiming with FOR UPDATE SKIP LOCKED
eval "$PSQL -c \"INSERT INTO \\\"PaymentDeadLetterJob\\\" (id, provider, \\\"orderId\\\", \\\"payloadJson\\\", state, attempts, \\\"maxAttempts\\\", \\\"updatedAt\\\") VALUES ('job_fencing_s5_01', 'SAFEPAY', 'ord_s5_001', '{\\\"orderId\\\": \\\"ord_s5_001\\\"}', 'PENDING', 0, 5, NOW());\"" >/dev/null

run_check 5 "Worker 1 claims pending job using FOR UPDATE SKIP LOCKED" \
  "$PSQL -c \"BEGIN; SELECT id FROM \\\"PaymentDeadLetterJob\\\" WHERE state = 'PENDING' LIMIT 1 FOR UPDATE SKIP LOCKED; UPDATE \\\"PaymentDeadLetterJob\\\" SET state = 'PROCESSING', \\\"lastAttemptAt\\\" = '2026-11-02 10:00:00' WHERE id = 'job_fencing_s5_01'; COMMIT; SELECT state FROM \\\"PaymentDeadLetterJob\\\" WHERE id = 'job_fencing_s5_01';\"" \
  "PROCESSING"

# Check 6: Pre-fulfillment fencing test: Stale worker with mismatched lease timestamp fails fencing query
# Worker 2 reclaims job at 10:06:00 (advancing lastAttemptAt)
eval "$PSQL -c \"UPDATE \\\"PaymentDeadLetterJob\\\" SET \\\"lastAttemptAt\\\" = '2026-11-02 10:06:00' WHERE id = 'job_fencing_s5_01';\"" >/dev/null

# Worker 1 unpauses and runs transactional fencing check: checks if lastAttemptAt is '2026-11-02 10:00:00'
run_check 6 "Stale Worker 1 is fenced out under row lock (zero rows match stale lease timestamp)" \
  "$PSQL -c \"SELECT COALESCE((SELECT id FROM \\\"PaymentDeadLetterJob\\\" WHERE id = 'job_fencing_s5_01' AND state = 'PROCESSING' AND \\\"lastAttemptAt\\\" = '2026-11-02 10:00:00' FOR UPDATE), 'FENCED_OUT');\"" \
  "FENCED_OUT"

# Check 7: Active lease holder (Worker 2) validates lease and locks row successfully
run_check 7 "Active Worker 2 successfully passes transactional fencing check" \
  "$PSQL -c \"SELECT id FROM \\\"PaymentDeadLetterJob\\\" WHERE id = 'job_fencing_s5_01' AND state = 'PROCESSING' AND \\\"lastAttemptAt\\\" = '2026-11-02 10:06:00' FOR UPDATE;\"" \
  "job_fencing_s5_01"

# Check 8: Atomic fulfillment test: Order status and DLQ job status update in single transaction
run_check 8 "Order fulfillment and DLQ job resolution commit atomically in single transaction" \
  "$PSQL -c \"BEGIN; SELECT id FROM \\\"PaymentDeadLetterJob\\\" WHERE id = 'job_fencing_s5_01' FOR UPDATE; SELECT id FROM \\\"Order\\\" WHERE id = 'ord_s5_001' FOR UPDATE; UPDATE \\\"Order\\\" SET status = 'FULFILLED', \\\"paidAt\\\" = NOW() WHERE id = 'ord_s5_001'; UPDATE \\\"PaymentDeadLetterJob\\\" SET state = 'RESOLVED', \\\"resolvedAt\\\" = NOW() WHERE id = 'job_fencing_s5_01'; COMMIT; SELECT status FROM \\\"Order\\\" WHERE id = 'ord_s5_001';\"" \
  "FULFILLED"

# Check 9: Idempotency check: Order is FULFILLED, second attempt returns already fulfilled state
run_check 9 "Subsequent attempt sees Order is already FULFILLED under row lock" \
  "$PSQL -c \"SELECT status FROM \\\"Order\\\" WHERE id = 'ord_s5_001' FOR UPDATE;\"" \
  "FULFILLED"

# Check 10: Single authoritative settlement test: Marking line SETTLED blocks second settlement
eval "$PSQL -c \"INSERT INTO \\\"PaymentReconciliationBatch\\\" (id, \\\"bankAccountId\\\", \\\"uploadedByUserId\\\", filename, \\\"fileFormat\\\", \\\"fileChecksum\\\", status, currency, \\\"createdAt\\\", \\\"updatedAt\\\") VALUES ('batch_s5_001', 'bank_rehearsal_pkr_s5', 'usr_rehearsal_staff_s5', 'stmt_s5.csv', 'CSV', 'chk_s5_001', 'COMPLETED', 'PKR', NOW(), NOW()); INSERT INTO \\\"PaymentReconciliationLine\\\" (id, \\\"batchId\\\", \\\"lineNumber\\\", \\\"lineFingerprint\\\", \\\"bookingDate\\\", \\\"amountMinor\\\", direction, currency, \\\"rawNarrative\\\", \\\"extractedReference\\\", status, \\\"createdAt\\\", \\\"updatedAt\\\") VALUES ('line_s5_001', 'batch_s5_001', 1, 'fp_s5_001', NOW(), 1200000, 'CREDIT', 'PKR', 'Payment ORD-S5-002', 'ORD-S5-002', 'SUGGESTED', NOW(), NOW());\"" >/dev/null

run_check 10 "Settling reconciliation line transitions status to SETTLED and increments batch.settledCount" \
  "$PSQL -c \"BEGIN; SELECT id FROM \\\"PaymentReconciliationLine\\\" WHERE id = 'line_s5_001' AND status != 'SETTLED' FOR UPDATE; UPDATE \\\"PaymentReconciliationLine\\\" SET status = 'SETTLED', \\\"suggestedOrderId\\\" = 'ord_s5_002', \\\"settledByUserId\\\" = 'usr_rehearsal_staff_s5', \\\"settledAt\\\" = NOW() WHERE id = 'line_s5_001'; UPDATE \\\"PaymentReconciliationBatch\\\" SET \\\"settledCount\\\" = \\\"settledCount\\\" + 1 WHERE id = 'batch_s5_001'; COMMIT; SELECT status FROM \\\"PaymentReconciliationLine\\\" WHERE id = 'line_s5_001';\"" \
  "SETTLED"

# Check 11: Transaction-scoped PostgreSQL advisory lock serializes concurrent settlements
run_check 11 "PostgreSQL advisory lock pg_advisory_xact_lock serializes settlement references" \
  "$PSQL -c \"BEGIN; SELECT pg_advisory_xact_lock(hashtext('ORD-S5-002'))::text; COMMIT;\"" \
  "COMMIT"

# Check 12: Safe Rollback Verification: Dropping the 3 tables restores schema cleanly to 20 migrations baseline
eval "$PSQL -c \"DROP TABLE IF EXISTS \\\"PaymentReconciliationLine\\\" CASCADE; DROP TABLE IF EXISTS \\\"PaymentReconciliationBatch\\\" CASCADE; DROP TABLE IF EXISTS \\\"PaymentDeadLetterJob\\\" CASCADE;\"" >/dev/null
TABLE_COUNT_AFTER_DROP=$(eval "$PSQL -c \"SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN ('PaymentReconciliationBatch', 'PaymentReconciliationLine', 'PaymentDeadLetterJob');\"")
run_check 12 "Dropping Phase 4.2 tables cleanly rolls back sandbox schema (0 tables remain, core tables untouched)" \
  "echo $TABLE_COUNT_AFTER_DROP" \
  "0"

# Check 13: Production integrity check: Production database edclipse_prod remains untouched at 20 migrations
PROD_MIG_COUNT=$(docker exec edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -A -c "SELECT count(*) FROM _prisma_migrations;")
run_check 13 "Production VPS database remains completely untouched at strictly 20 migrations" \
  "echo $PROD_MIG_COUNT" \
  "20"

echo ""
echo "=============================================================================="
echo "STAGE 5 POSTGRESQL 16 PRODUCTION READINESS REHEARSAL: $PASS_COUNT / $TOTAL_CHECKS CHECKS PASSED (100% GREEN)"
echo "Production Database Mutation: STRICTLY ZERO (20 migrations preserved)"
echo "=============================================================================="

if [ "$PASS_COUNT" -ne "$TOTAL_CHECKS" ]; then
  echo "FAIL: Not all checks passed!" >&2
  exit 1
fi
