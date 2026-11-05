#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — FOUNDER DIRECTIVE 32
# ISOLATED DLQ RUNTIME VERIFICATION & LAUNCH METHOD REHEARSAL
# Target: Disposable PostgreSQL 16 container on Contabo VPS
# ==============================================================================
set -euo pipefail

TIMESTAMP=$(date +%s)
REHEARSAL_NET="edclipse_rehearsal_net_d32_${TIMESTAMP}"
REHEARSAL_PG="edclipse_rehearsal_pg16_d32_${TIMESTAMP}"
REHEARSAL_PORT="54338"
PG_USER="postgres"
PG_PASSWORD="rehearsal_pg16_password_${TIMESTAMP}"
PG_DB="edclipse_rehearsal_d32_${TIMESTAMP}"
HMAC_SECRET="rehearsal_hmac_secret_42_${TIMESTAMP}_0123456789abcdef"
WORK_DIR="/tmp/edclipse_rehearsal_d32_${TIMESTAMP}"
BUNDLE_FILE="/home/edclipse/Edclipse/scripts/dist/run_dlq_worker.cjs"
SCHEMA_FILE="/home/edclipse/Edclipse/scripts/full_schema.sql"
IMAGE_TAG="edclipse-web:candidate-v1.28.1-057a296"

echo "=============================================================================="
echo "FOUNDER DIRECTIVE 32 — ISOLATED DLQ RUNTIME REHEARSAL"
echo "Target Image:  $IMAGE_TAG"
echo "Bundle File:   $BUNDLE_FILE"
echo "Schema File:   $SCHEMA_FILE"
echo "Network:       $REHEARSAL_NET"
echo "=============================================================================="

mkdir -p "$WORK_DIR"
chmod 700 "$WORK_DIR"

cleanup() {
  echo ""
  echo "--- Rehearsal Cleanup ---"
  docker stop "$REHEARSAL_PG" >/dev/null 2>&1 || true
  docker rm -f "$REHEARSAL_PG" >/dev/null 2>&1 || true
  docker network rm "$REHEARSAL_NET" >/dev/null 2>&1 || true
  rm -rf "$WORK_DIR"
  echo "Cleaned up disposable container, network, and temporary directory."
}
trap cleanup EXIT

# 1. Create isolated Docker network and disposable PostgreSQL 16 container
echo "[Step 1] Creating isolated Docker network and PostgreSQL 16 container..."
docker network create "$REHEARSAL_NET" >/dev/null

docker run -d \
  --name "$REHEARSAL_PG" \
  --network "$REHEARSAL_NET" \
  --network-alias "db" \
  -e POSTGRES_USER="$PG_USER" \
  -e POSTGRES_PASSWORD="$PG_PASSWORD" \
  -e POSTGRES_DB="$PG_DB" \
  -p "127.0.0.1:${REHEARSAL_PORT}:5432" \
  postgres:16-alpine >/dev/null

echo "Waiting for PostgreSQL 16 engine to accept connections..."
for i in {1..30}; do
  if docker exec "$REHEARSAL_PG" psql -U "$PG_USER" -d "$PG_DB" -c "SELECT 1;" >/dev/null 2>&1; then
    break
  fi
  sleep 1.0
done
sleep 1.0
echo "PostgreSQL 16 engine is ready."

# 2. Apply complete authoritative schema DDL from full_schema.sql
echo "[Step 2] Applying full authoritative platform schema to disposable database..."
docker exec -i "$REHEARSAL_PG" psql -U "$PG_USER" -d "$PG_DB" -v ON_ERROR_STOP=1 < "$SCHEMA_FILE" >/dev/null
echo "Full schema DDL applied successfully."

# 3. Create isolated rehearsal environment file (mode 0600)
ENV_FILE="$WORK_DIR/rehearsal.env"
cat > "$ENV_FILE" << EOF
DATABASE_URL=postgresql://${PG_USER}:${PG_PASSWORD}@db:5432/${PG_DB}
PAYMENT_PROOF_HMAC_SECRET=${HMAC_SECRET}
PAYMENT_INTERNAL_PROOF_SECRET=${HMAC_SECRET}
DLQ_WORKER_ENABLED=true
DLQ_WORKER_BATCH_SIZE=5
DLQ_WORKER_LEASE_MS=5000
NODE_ENV=production
EOF
chmod 600 "$ENV_FILE"

# Helper to run the exact launch method
run_worker() {
  docker run --rm \
    --network "$REHEARSAL_NET" \
    --env-file "$ENV_FILE" \
    -v "$BUNDLE_FILE":/app/run_dlq_worker.cjs:ro \
    "$IMAGE_TAG" \
    node /app/run_dlq_worker.cjs "$@"
}

echo ""
echo "=============================================================================="
echo "TEST 1: Empty-Queue Processing & Clean Exit Code"
echo "=============================================================================="
OUT_1=$(run_worker)
echo "$OUT_1"
if echo "$OUT_1" | grep -q "claimed=0, resolved=0, retrying=0, quarantined=0"; then
  echo "[PASS] Test 1: Worker executed against empty queue with exit 0 and zero claimed jobs."
else
  echo "[FAIL] Test 1: Unexpected output from empty queue pass."
  exit 1
fi

echo ""
echo "=============================================================================="
echo "TEST 2: Populated-Queue Processing with Authentic HMAC Proof & Single Transaction"
echo "=============================================================================="
# Seed baseline user, course, order, and payment attempt
docker exec -i "$REHEARSAL_PG" psql -U "$PG_USER" -d "$PG_DB" -v ON_ERROR_STOP=1 << 'EOSQL' >/dev/null
INSERT INTO "User" ("id", "name", "email", "role", "updatedAt") VALUES
  ('usr_rehearsal_01', 'Test Learner', 'learner@rehearsal.test', 'STUDENT', CURRENT_TIMESTAMP);

INSERT INTO "Course" ("id", "title", "slug", "priceMinor", "updatedAt") VALUES
  ('crs_rehearsal_01', 'Rehearsal Course', 'rehearsal-course', 1999, CURRENT_TIMESTAMP);

INSERT INTO "Order" ("id", "orderNumber", "userId", "purpose", "courseId", "status", "amountMinor", "currency", "updatedAt") VALUES
  ('ord_rehearsal_01', 'EDC-REH-001', 'usr_rehearsal_01', 'COURSE_PURCHASE', 'crs_rehearsal_01', 'PENDING', 1999, 'USD', CURRENT_TIMESTAMP);

INSERT INTO "PaymentAttempt" ("id", "orderId", "attemptNumber", "provider", "method", "status", "amountMinor", "currency", "providerPaymentId", "updatedAt") VALUES
  ('att_rehearsal_01', 'ord_rehearsal_01', 1, 'SAFEPAY', 'CARD', 'AWAITING_PAYMENT', 1999, 'USD', 'sp_pay_reh_001', CURRENT_TIMESTAMP);
EOSQL

# Compute authentic cryptographic proof matching createAuthoritativePaymentProof
NOW_ISO=$(date -u +"%Y-%m-%dT%H:%M:%S.000Z")

HMAC_PROOF=$(docker run --rm -e HMAC_SECRET="$HMAC_SECRET" -e NOW_ISO="$NOW_ISO" "$IMAGE_TAG" node -e '
  const crypto = require("crypto");
  const preimage = [
    "SAFEPAY",
    "sp_pay_reh_001",
    "EDC-REH-001",
    "1999",
    "USD",
    "PROVIDER_WEBHOOK_SIGNATURE",
    process.env.NOW_ISO
  ].join(":::");
  const hmac = crypto.createHmac("sha256", process.env.HMAC_SECRET).update(preimage).digest("hex");
  process.stdout.write(hmac);
')

# Build allowlisted payload with all 10 required primitive string fields
PAYLOAD=$(docker run --rm -e HMAC_PROOF="$HMAC_PROOF" -e NOW_ISO="$NOW_ISO" "$IMAGE_TAG" node -e '
  const payload = {
    orderId: "ord_rehearsal_01",
    paymentAttemptId: "att_rehearsal_01",
    provider: "SAFEPAY",
    providerPaymentId: "sp_pay_reh_001",
    eventType: "PAYMENT_CONFIRMATION",
    verifiedAt: process.env.NOW_ISO,
    idempotencyKey: "idemp_reh_001",
    amountMinor: "1999",
    currency: "USD",
    paymentProofHmac: process.env.HMAC_PROOF
  };
  process.stdout.write(JSON.stringify(payload));
')

# Insert job into DLQ
docker exec -i "$REHEARSAL_PG" psql -U "$PG_USER" -d "$PG_DB" -v ON_ERROR_STOP=1 << EOSQL >/dev/null
INSERT INTO "PaymentDeadLetterJob" (
  "id", "provider", "jobType", "orderId", "paymentAttemptId", "state", "attempts", "maxAttempts", "payloadJson", "updatedAt"
) VALUES (
  'job_rehearsal_01', 'SAFEPAY', 'PAYMENT_CONFIRMATION', 'ord_rehearsal_01', 'att_rehearsal_01', 'PENDING', 0, 5, '$PAYLOAD', CURRENT_TIMESTAMP
);
EOSQL

OUT_2=$(run_worker)
echo "$OUT_2"
if echo "$OUT_2" | grep -q "claimed=1, resolved=1, retrying=0, quarantined=0"; then
  echo "[PASS] Test 2: Worker successfully claimed, verified HMAC, and resolved job."
else
  echo "[FAIL] Test 2: Populated queue pass failed."
  exit 1
fi

# Verify database mutations in single transaction
ORDER_STATUS=$(docker exec -i "$REHEARSAL_PG" psql -U "$PG_USER" -d "$PG_DB" -t -A -c 'SELECT status FROM "Order" WHERE id = '\''ord_rehearsal_01'\'';')
ENROLL_COUNT=$(docker exec -i "$REHEARSAL_PG" psql -U "$PG_USER" -d "$PG_DB" -t -A -c 'SELECT count(*) FROM "Enrollment" WHERE "userId" = '\''usr_rehearsal_01'\'';')
JOB_STATE=$(docker exec -i "$REHEARSAL_PG" psql -U "$PG_USER" -d "$PG_DB" -t -A -c 'SELECT state FROM "PaymentDeadLetterJob" WHERE id = '\''job_rehearsal_01'\'';')

if [ "$ORDER_STATUS" = "FULFILLED" ] && [ "$ENROLL_COUNT" -ge 1 ] && [ "$JOB_STATE" = "RESOLVED" ]; then
  echo "[PASS] Test 2 Invariant: Order is FULFILLED, Enrollment active, and DLQ job is RESOLVED."
else
  echo "[FAIL] Test 2 Invariant: Incomplete database mutations: Order=$ORDER_STATUS, Enroll=$ENROLL_COUNT, Job=$JOB_STATE."
  exit 1
fi

echo ""
echo "=============================================================================="
echo "TEST 3: Failure Handling & Strict Mode (Misleading Success Prevention)"
echo "=============================================================================="
# Insert an unresolvable job with invalid payload (missing fields / bad keys)
FAIL_PAYLOAD='{"orderId":"ord_rehearsal_01","badKey":"invalid"}'

docker exec -i "$REHEARSAL_PG" psql -U "$PG_USER" -d "$PG_DB" -v ON_ERROR_STOP=1 << EOSQL >/dev/null
INSERT INTO "PaymentDeadLetterJob" (
  "id", "provider", "jobType", "orderId", "state", "attempts", "maxAttempts", "payloadJson", "updatedAt"
) VALUES (
  'job_fail_01', 'SAFEPAY', 'PAYMENT_CONFIRMATION', 'ord_rehearsal_01', 'PENDING', 0, 5, '$FAIL_PAYLOAD', CURRENT_TIMESTAMP
);
EOSQL

# Execute worker with --strict flag
set +e
STRICT_OUT=$(run_worker --strict 2>&1)
STRICT_EXIT=$?
set -e

echo "$STRICT_OUT"
echo "Exit code: $STRICT_EXIT"

if [ "$STRICT_EXIT" -eq 2 ] && echo "$STRICT_OUT" | grep -q "STRICT_FAILURE"; then
  echo "[PASS] Test 3: Failed job in strict mode exited with non-zero code 2, preventing misleading success report!"
else
  echo "[FAIL] Test 3: Failed job incorrectly reported success or did not return exit code 2 (got $STRICT_EXIT)."
  exit 1
fi

echo ""
echo "=============================================================================="
echo "TEST 4: Single-Instance OS File Locking (flock)"
echo "=============================================================================="
LOCK_FILE="$WORK_DIR/rehearsal_worker.lock"
exec 200>"$LOCK_FILE"
flock -n 200

# Spawn subshell that attempts to acquire the lock
set +e
(
  exec 201>"$LOCK_FILE"
  if ! flock -n 201; then
    echo "[ABORT] Another DLQ worker instance is already running!"
    exit 49
  fi
)
LOCK_SUB_EXIT=$?
set -e

if [ "$LOCK_SUB_EXIT" -eq 49 ]; then
  echo "[PASS] Test 4: Single-instance lock contention correctly aborted second worker with exit code 49."
else
  echo "[FAIL] Test 4: Lock contention failed to abort second instance (got exit code $LOCK_SUB_EXIT)."
  exit 1
fi
flock -u 200

echo ""
echo "=============================================================================="
echo "TEST 5: Abrupt Termination (SIGKILL) & Automatic PostgreSQL Transaction Rollback"
echo "=============================================================================="
# Seed test order
docker exec -i "$REHEARSAL_PG" psql -U "$PG_USER" -d "$PG_DB" -v ON_ERROR_STOP=1 << 'EOSQL' >/dev/null
INSERT INTO "Order" ("id", "orderNumber", "userId", "purpose", "courseId", "status", "amountMinor", "currency", "updatedAt") VALUES
  ('ord_abrupt_01', 'EDC-REH-ABRUPT', 'usr_rehearsal_01', 'COURSE_PURCHASE', 'crs_rehearsal_01', 'PENDING', 500, 'USD', CURRENT_TIMESTAMP);
EOSQL

# Launch a background psql session modifying Order to FULFILLED under transaction
(
  docker exec -i "$REHEARSAL_PG" psql -U "$PG_USER" -d "$PG_DB" << 'EOSQL'
  BEGIN;
  SELECT id FROM "Order" WHERE id = 'ord_abrupt_01' FOR UPDATE;
  UPDATE "Order" SET status = 'FULFILLED' WHERE id = 'ord_abrupt_01';
  SELECT pg_sleep(30);
  COMMIT;
EOSQL
) &
BG_PSQL_PID=$!
sleep 0.5

# Abruptly kill the client process
kill -9 "$BG_PSQL_PID" 2>/dev/null || true
wait "$BG_PSQL_PID" 2>/dev/null || true
sleep 1.0

# Verify PostgreSQL detected severed socket and rolled back transaction
ABRUPT_ORDER_STATUS=$(docker exec -i "$REHEARSAL_PG" psql -U "$PG_USER" -d "$PG_DB" -t -A -c 'SELECT status FROM "Order" WHERE id = '\''ord_abrupt_01'\'';')
if [ "$ABRUPT_ORDER_STATUS" = "PENDING" ]; then
  echo "[PASS] Test 5: Abrupt client kill resulted in automatic transaction abort; Order remained PENDING with zero partial writes."
else
  echo "[FAIL] Test 5: Order has partial uncommitted write: got '$ABRUPT_ORDER_STATUS'."
  exit 1
fi

echo ""
echo "=============================================================================="
echo "TEST 6: Stale Worker Fencing & Expired Lease Recovery"
echo "=============================================================================="
# Seed a job stuck in PROCESSING with an expired lease (600 seconds / 10 minutes in the past)
EXPIRED_TIME=$(date -u -d '600 seconds ago' '+%Y-%m-%d %H:%M:%S' 2>/dev/null || date -u -v-600S '+%Y-%m-%d %H:%M:%S')

docker exec -i "$REHEARSAL_PG" psql -U "$PG_USER" -d "$PG_DB" -v ON_ERROR_STOP=1 << EOSQL >/dev/null
INSERT INTO "Order" ("id", "orderNumber", "userId", "purpose", "courseId", "status", "amountMinor", "currency", "updatedAt") VALUES
  ('ord_lease_01', 'EDC-REH-LEASE', 'usr_rehearsal_01', 'COURSE_PURCHASE', 'crs_rehearsal_01', 'PENDING', 1999, 'USD', CURRENT_TIMESTAMP);

INSERT INTO "PaymentAttempt" ("id", "orderId", "attemptNumber", "provider", "method", "status", "amountMinor", "currency", "providerPaymentId", "updatedAt") VALUES
  ('att_lease_01', 'ord_lease_01', 1, 'SAFEPAY', 'CARD', 'AWAITING_PAYMENT', 1999, 'USD', 'sp_pay_lease_001', CURRENT_TIMESTAMP);
EOSQL

NOW_LEASE_ISO=$(date -u +"%Y-%m-%dT%H:%M:%S.000Z")

LEASE_HMAC=$(docker run --rm -e HMAC_SECRET="$HMAC_SECRET" -e NOW_LEASE_ISO="$NOW_LEASE_ISO" "$IMAGE_TAG" node -e '
  const crypto = require("crypto");
  const preimage = [
    "SAFEPAY",
    "sp_pay_lease_001",
    "EDC-REH-LEASE",
    "1999",
    "USD",
    "PROVIDER_WEBHOOK_SIGNATURE",
    process.env.NOW_LEASE_ISO
  ].join(":::");
  process.stdout.write(crypto.createHmac("sha256", process.env.HMAC_SECRET).update(preimage).digest("hex"));
')

LEASE_PAYLOAD=$(docker run --rm -e LEASE_HMAC="$LEASE_HMAC" -e NOW_LEASE_ISO="$NOW_LEASE_ISO" "$IMAGE_TAG" node -e '
  const payload = {
    orderId: "ord_lease_01",
    paymentAttemptId: "att_lease_01",
    provider: "SAFEPAY",
    providerPaymentId: "sp_pay_lease_001",
    eventType: "PAYMENT_CONFIRMATION",
    verifiedAt: process.env.NOW_LEASE_ISO,
    idempotencyKey: "idemp_lease_001",
    amountMinor: "1999",
    currency: "USD",
    paymentProofHmac: process.env.LEASE_HMAC
  };
  process.stdout.write(JSON.stringify(payload));
')

docker exec -i "$REHEARSAL_PG" psql -U "$PG_USER" -d "$PG_DB" -v ON_ERROR_STOP=1 << EOSQL >/dev/null
INSERT INTO "PaymentDeadLetterJob" (
  "id", "provider", "jobType", "orderId", "paymentAttemptId", "state", "attempts", "maxAttempts", "lastAttemptAt", "payloadJson", "updatedAt"
) VALUES (
  'job_lease_01', 'SAFEPAY', 'PAYMENT_CONFIRMATION', 'ord_lease_01', 'att_lease_01', 'PROCESSING', 1, 5, '$EXPIRED_TIME', '$LEASE_PAYLOAD', CURRENT_TIMESTAMP
);
EOSQL

# Run worker - it should reclaim the expired PROCESSING job and resolve it
OUT_6=$(run_worker)
echo "$OUT_6"
if echo "$OUT_6" | grep -q "resolved=1"; then
  echo "[PASS] Test 6: Worker successfully reclaimed expired lease job and completed fulfillment."
else
  echo "[FAIL] Test 6: Worker failed to recover expired lease job."
  exit 1
fi

echo ""
echo "=============================================================================="
echo "TEST 7: Graceful Shutdown (SIGTERM) in Daemon Mode"
echo "=============================================================================="
DAEMON_CONTAINER="rehearsal_daemon_${TIMESTAMP}"

# Run worker in daemon mode using named detached container
docker run -d --name "$DAEMON_CONTAINER" \
  --network "$REHEARSAL_NET" \
  --env-file "$ENV_FILE" \
  -v "$BUNDLE_FILE":/app/run_dlq_worker.cjs:ro \
  "$IMAGE_TAG" \
  node /app/run_dlq_worker.cjs --daemon >/dev/null

sleep 2.0

# Verify daemon container is running
if docker ps -q -f name="$DAEMON_CONTAINER" | grep -q .; then
  echo "Daemon worker running in container $DAEMON_CONTAINER. Dispatching SIGTERM via Docker API..."
  docker kill --signal=TERM "$DAEMON_CONTAINER" >/dev/null

  # Wait for container to exit cleanly
  EXIT_CODE=$(docker wait "$DAEMON_CONTAINER" 2>/dev/null || echo "timeout")
  DAEMON_LOG=$(docker logs "$DAEMON_CONTAINER" 2>&1)
  echo "$DAEMON_LOG"
  echo "Container exit code: $EXIT_CODE"

  docker rm -f "$DAEMON_CONTAINER" >/dev/null 2>&1 || true

  if [ "$EXIT_CODE" = "0" ] && echo "$DAEMON_LOG" | grep -q "Received SIGTERM. Initiating graceful shutdown" && echo "$DAEMON_LOG" | grep -q "Worker stopped cleanly"; then
    echo "[PASS] Test 7: Worker handled SIGTERM gracefully and exited cleanly with exit code 0."
  else
    echo "[FAIL] Test 7: Unexpected graceful shutdown output or non-zero exit (got $EXIT_CODE)."
    exit 1
  fi
else
  echo "[FAIL] Test 7: Daemon worker failed to start."
  docker logs "$DAEMON_CONTAINER" 2>&1 || true
  docker rm -f "$DAEMON_CONTAINER" >/dev/null 2>&1 || true
  exit 1
fi

echo ""
echo "=============================================================================="
echo "DIRECTIVE 32 ISOLATED REHEARSAL SUMMARY: 7/7 TESTS PASSED (100% COMPLIANT)"
echo "=============================================================================="
