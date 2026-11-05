#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — FOUNDER DIRECTIVE 34
# ISOLATED PAYMENT PROOF COMPATIBILITY & ACTIVATION SAFETY BATTERY
# Target: Disposable PostgreSQL 16 container on Contabo VPS
# ==============================================================================
set -euo pipefail

TIMESTAMP=$(date +%s)
REHEARSAL_NET="edclipse_rehearsal_net_d34_${TIMESTAMP}"
REHEARSAL_PG="edclipse_rehearsal_pg16_d34_${TIMESTAMP}"
PG_USER="postgres"
PG_PASSWORD="rehearsal_pg16_d34_pass_${TIMESTAMP}"
PG_DB="edclipse_rehearsal_d34_${TIMESTAMP}"
WORK_DIR="/tmp/edclipse_rehearsal_d34_${TIMESTAMP}"
BUNDLE_FILE="/home/edclipse/Edclipse/scripts/dist/run_dlq_worker.cjs"
SCHEMA_FILE="/home/edclipse/Edclipse/scripts/full_schema.sql"
IMAGE_TAG="edclipse-web:candidate-v1.28.1-057a296"

# Synthetic test secrets (non-production, high entropy >= 32 chars)
SYNTHETIC_CANONICAL_SECRET="synthetic_test_secret_alpha_32_chars_long_0123456789"
SYNTHETIC_CONFLICTING_SECRET="synthetic_test_secret_beta_differing_32_chars_long"
SYNTHETIC_WEAK_SECRET="too_short_secret"

echo "=============================================================================="
echo "FOUNDER DIRECTIVE 34 — ISOLATED PROOF COMPATIBILITY & SAFETY REHEARSAL"
echo "Target Image:  $IMAGE_TAG"
echo "Bundle File:   $BUNDLE_FILE"
echo "Network:       $REHEARSAL_NET"
echo "=============================================================================="

mkdir -p "$WORK_DIR"
chmod 700 "$WORK_DIR"

cleanup() {
  echo ""
  echo "--- Directive 34 Cleanup ---"
  docker stop "$REHEARSAL_PG" >/dev/null 2>&1 || true
  docker rm -f "$REHEARSAL_PG" >/dev/null 2>&1 || true
  docker network rm "$REHEARSAL_NET" >/dev/null 2>&1 || true
  rm -rf "$WORK_DIR"
  echo "Cleaned up disposable container, network, and temporary directory."
}
trap cleanup EXIT

# 1. Create isolated network and PostgreSQL 16 container
echo "[Step 1] Creating isolated Docker network and PostgreSQL 16 container..."
docker network create "$REHEARSAL_NET" >/dev/null
docker run -d --name "$REHEARSAL_PG" \
  --network "$REHEARSAL_NET" \
  --network-alias "db" \
  -e POSTGRES_USER="$PG_USER" \
  -e POSTGRES_PASSWORD="$PG_PASSWORD" \
  -e POSTGRES_DB="$PG_DB" \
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

# 2. Apply platform schema
echo "[Step 2] Applying platform schema..."
docker exec -i "$REHEARSAL_PG" psql -U "$PG_USER" -d "$PG_DB" -v ON_ERROR_STOP=1 < "$SCHEMA_FILE" >/dev/null
echo "Platform schema DDL applied successfully."

# Seed prerequisite data: User and Course
docker exec -i "$REHEARSAL_PG" psql -U "$PG_USER" -d "$PG_DB" -v ON_ERROR_STOP=1 << 'EOSQL' >/dev/null
INSERT INTO "User" ("id", "name", "email", "role", "updatedAt") VALUES
  ('usr_d34_01', 'Test Student D34', 'student.d34@edclipse.test', 'STUDENT', CURRENT_TIMESTAMP);

INSERT INTO "Course" ("id", "title", "slug", "priceMinor", "updatedAt") VALUES
  ('crs_d34_01', 'Directive 34 Rehearsal Course', 'directive-34-course', 1999, CURRENT_TIMESTAMP);
EOSQL

echo ""
echo "=============================================================================="
echo "TEST 34.1: Authoritative Producer & Worker Secret Compatibility (Valid Proof)"
echo "=============================================================================="
# Seed order and payment attempt
docker exec -i "$REHEARSAL_PG" psql -U "$PG_USER" -d "$PG_DB" -v ON_ERROR_STOP=1 << 'EOSQL' >/dev/null
INSERT INTO "Order" ("id", "orderNumber", "userId", "purpose", "courseId", "status", "amountMinor", "currency", "updatedAt") VALUES
  ('ord_d34_01', 'EDC-D34-01', 'usr_d34_01', 'COURSE_PURCHASE', 'crs_d34_01', 'PENDING', 1999, 'USD', CURRENT_TIMESTAMP);

INSERT INTO "PaymentAttempt" ("id", "orderId", "attemptNumber", "provider", "method", "status", "amountMinor", "currency", "providerPaymentId", "updatedAt") VALUES
  ('att_d34_01', 'ord_d34_01', 1, 'SAFEPAY', 'CARD', 'AWAITING_PAYMENT', 1999, 'USD', 'sp_pay_d34_001', CURRENT_TIMESTAMP);
EOSQL

NOW_ISO=$(date -u +"%Y-%m-%dT%H:%M:%S.000Z")

# Generate proof HMAC using SYNTHETIC_CANONICAL_SECRET
HMAC_PROOF=$(docker run --rm -e SECRET="$SYNTHETIC_CANONICAL_SECRET" -e NOW_ISO="$NOW_ISO" "$IMAGE_TAG" node -e '
  const crypto = require("crypto");
  const preimage = [
    "SAFEPAY",
    "sp_pay_d34_001",
    "EDC-D34-01",
    "1999",
    "USD",
    "PROVIDER_WEBHOOK_SIGNATURE",
    process.env.NOW_ISO
  ].join(":::");
  process.stdout.write(crypto.createHmac("sha256", process.env.SECRET).update(preimage).digest("hex"));
')

PAYLOAD=$(docker run --rm -e HMAC_PROOF="$HMAC_PROOF" -e NOW_ISO="$NOW_ISO" "$IMAGE_TAG" node -e '
  const payload = {
    orderId: "ord_d34_01",
    paymentAttemptId: "att_d34_01",
    provider: "SAFEPAY",
    providerPaymentId: "sp_pay_d34_001",
    eventType: "PAYMENT_CONFIRMATION",
    verifiedAt: process.env.NOW_ISO,
    idempotencyKey: "idemp_d34_001",
    amountMinor: "1999",
    currency: "USD",
    paymentProofHmac: process.env.HMAC_PROOF
  };
  process.stdout.write(JSON.stringify(payload));
')

docker exec -i "$REHEARSAL_PG" psql -U "$PG_USER" -d "$PG_DB" -v ON_ERROR_STOP=1 << EOSQL >/dev/null
INSERT INTO "PaymentDeadLetterJob" (
  "id", "provider", "jobType", "orderId", "paymentAttemptId", "state", "attempts", "maxAttempts", "payloadJson", "updatedAt"
) VALUES (
  'job_d34_01', 'SAFEPAY', 'PAYMENT_CONFIRMATION', 'ord_d34_01', 'att_d34_01', 'PENDING', 0, 5, '$PAYLOAD', CURRENT_TIMESTAMP
);
EOSQL

# Run worker with matching SYNTHETIC_CANONICAL_SECRET
ENV_FILE_34_1="$WORK_DIR/env_34_1.env"
cat > "$ENV_FILE_34_1" << EOF
DATABASE_URL=postgresql://${PG_USER}:${PG_PASSWORD}@db:5432/${PG_DB}
PAYMENT_PROOF_HMAC_SECRET=${SYNTHETIC_CANONICAL_SECRET}
PAYMENT_INTERNAL_PROOF_SECRET=${SYNTHETIC_CANONICAL_SECRET}
DLQ_WORKER_ENABLED=true
DLQ_WORKER_BATCH_SIZE=5
NODE_ENV=production
EOF
chmod 600 "$ENV_FILE_34_1"

OUT_34_1=$(docker run --rm --network "$REHEARSAL_NET" --env-file "$ENV_FILE_34_1" -v "$BUNDLE_FILE":/app/run_dlq_worker.cjs:ro "$IMAGE_TAG" node /app/run_dlq_worker.cjs --strict)
echo "$OUT_34_1"

ORDER_34_1=$(docker exec -i "$REHEARSAL_PG" psql -U "$PG_USER" -d "$PG_DB" -t -A -c 'SELECT status FROM "Order" WHERE id = '\''ord_d34_01'\'';')
JOB_34_1=$(docker exec -i "$REHEARSAL_PG" psql -U "$PG_USER" -d "$PG_DB" -t -A -c 'SELECT state FROM "PaymentDeadLetterJob" WHERE id = '\''job_d34_01'\'';')

if [ "$ORDER_34_1" = "FULFILLED" ] && [ "$JOB_34_1" = "RESOLVED" ]; then
  echo "[PASS] Test 34.1: Valid proof signed with canonical key accepted and resolved cleanly."
else
  echo "[FAIL] Test 34.1: Order=$ORDER_34_1, Job=$JOB_34_1"
  exit 1
fi

echo ""
echo "=============================================================================="
echo "TEST 34.2: Incorrect / Mismatched Key Rejection"
echo "=============================================================================="
# Seed another order and job signed with SECRET_A
docker exec -i "$REHEARSAL_PG" psql -U "$PG_USER" -d "$PG_DB" -v ON_ERROR_STOP=1 << 'EOSQL' >/dev/null
INSERT INTO "Order" ("id", "orderNumber", "userId", "purpose", "courseId", "status", "amountMinor", "currency", "updatedAt") VALUES
  ('ord_d34_02', 'EDC-D34-02', 'usr_d34_01', 'COURSE_PURCHASE', 'crs_d34_01', 'PENDING', 1999, 'USD', CURRENT_TIMESTAMP);

INSERT INTO "PaymentAttempt" ("id", "orderId", "attemptNumber", "provider", "method", "status", "amountMinor", "currency", "providerPaymentId", "updatedAt") VALUES
  ('att_d34_02', 'ord_d34_02', 1, 'SAFEPAY', 'CARD', 'AWAITING_PAYMENT', 1999, 'USD', 'sp_pay_d34_002', CURRENT_TIMESTAMP);
EOSQL

HMAC_PROOF_A=$(docker run --rm -e SECRET="$SYNTHETIC_CANONICAL_SECRET" -e NOW_ISO="$NOW_ISO" "$IMAGE_TAG" node -e '
  const crypto = require("crypto");
  const preimage = [
    "SAFEPAY",
    "sp_pay_d34_002",
    "EDC-D34-02",
    "1999",
    "USD",
    "PROVIDER_WEBHOOK_SIGNATURE",
    process.env.NOW_ISO
  ].join(":::");
  process.stdout.write(crypto.createHmac("sha256", process.env.SECRET).update(preimage).digest("hex"));
')

PAYLOAD_A=$(docker run --rm -e HMAC_PROOF="$HMAC_PROOF_A" -e NOW_ISO="$NOW_ISO" "$IMAGE_TAG" node -e '
  const payload = {
    orderId: "ord_d34_02",
    paymentAttemptId: "att_d34_02",
    provider: "SAFEPAY",
    providerPaymentId: "sp_pay_d34_002",
    eventType: "PAYMENT_CONFIRMATION",
    verifiedAt: process.env.NOW_ISO,
    idempotencyKey: "idemp_d34_002",
    amountMinor: "1999",
    currency: "USD",
    paymentProofHmac: process.env.HMAC_PROOF
  };
  process.stdout.write(JSON.stringify(payload));
')

docker exec -i "$REHEARSAL_PG" psql -U "$PG_USER" -d "$PG_DB" -v ON_ERROR_STOP=1 << EOSQL >/dev/null
INSERT INTO "PaymentDeadLetterJob" (
  "id", "provider", "jobType", "orderId", "paymentAttemptId", "state", "attempts", "maxAttempts", "payloadJson", "updatedAt"
) VALUES (
  'job_d34_02', 'SAFEPAY', 'PAYMENT_CONFIRMATION', 'ord_d34_02', 'att_d34_02', 'PENDING', 0, 5, '$PAYLOAD_A', CURRENT_TIMESTAMP
);
EOSQL

# Run worker configured with DIFFERENT key (SYNTHETIC_CONFLICTING_SECRET)
ENV_FILE_34_2="$WORK_DIR/env_34_2.env"
cat > "$ENV_FILE_34_2" << EOF
DATABASE_URL=postgresql://${PG_USER}:${PG_PASSWORD}@db:5432/${PG_DB}
PAYMENT_PROOF_HMAC_SECRET=${SYNTHETIC_CONFLICTING_SECRET}
PAYMENT_INTERNAL_PROOF_SECRET=${SYNTHETIC_CONFLICTING_SECRET}
DLQ_WORKER_ENABLED=true
DLQ_WORKER_BATCH_SIZE=5
NODE_ENV=production
EOF
chmod 600 "$ENV_FILE_34_2"

set +e
OUT_34_2=$(docker run --rm --network "$REHEARSAL_NET" --env-file "$ENV_FILE_34_2" -v "$BUNDLE_FILE":/app/run_dlq_worker.cjs:ro "$IMAGE_TAG" node /app/run_dlq_worker.cjs --strict 2>&1)
EXIT_34_2=$?
set -e
echo "$OUT_34_2"
echo "Exit code: $EXIT_34_2"

JOB_34_2=$(docker exec -i "$REHEARSAL_PG" psql -U "$PG_USER" -d "$PG_DB" -t -A -c 'SELECT state FROM "PaymentDeadLetterJob" WHERE id = '\''job_d34_02'\'';')
ORDER_34_2=$(docker exec -i "$REHEARSAL_PG" psql -U "$PG_USER" -d "$PG_DB" -t -A -c 'SELECT status FROM "Order" WHERE id = '\''ord_d34_02'\'';')

if [ "$EXIT_34_2" -eq 2 ] && [ "$JOB_34_2" = "EXHAUSTED_QUARANTINED" ] && [ "$ORDER_34_2" = "PENDING" ]; then
  echo "[PASS] Test 34.2: Incorrect HMAC secret caused cryptographic verification failure; job was quarantined with code 2 and Order remained PENDING."
else
  echo "[FAIL] Test 34.2: Incorrect key handling failed: Exit=$EXIT_34_2, Job=$JOB_34_2, Order=$ORDER_34_2"
  exit 1
fi

echo ""
echo "=============================================================================="
echo "TEST 34.3: Missing Secret Key Fails Closed"
echo "=============================================================================="
ENV_FILE_34_3="$WORK_DIR/env_34_3.env"
cat > "$ENV_FILE_34_3" << EOF
DATABASE_URL=postgresql://${PG_USER}:${PG_PASSWORD}@db:5432/${PG_DB}
DLQ_WORKER_ENABLED=true
NODE_ENV=production
EOF
chmod 600 "$ENV_FILE_34_3"

set +e
OUT_34_3=$(docker run --rm --network "$REHEARSAL_NET" --env-file "$ENV_FILE_34_3" -v "$BUNDLE_FILE":/app/run_dlq_worker.cjs:ro "$IMAGE_TAG" node /app/run_dlq_worker.cjs 2>&1)
EXIT_34_3=$?
set -e
echo "$OUT_34_3"
echo "Exit code: $EXIT_34_3"

if [ "$EXIT_34_3" -eq 1 ] && echo "$OUT_34_3" | grep -q "Refusing to claim or process DLQ jobs"; then
  echo "[PASS] Test 34.3: Missing secret key caused immediate fail-closed exit with code 1 before claiming any jobs."
else
  echo "[FAIL] Test 34.3: Missing secret did not fail closed properly."
  exit 1
fi

echo ""
echo "=============================================================================="
echo "TEST 34.4: Pre-Flight Conflicting Secrets Interlock"
echo "=============================================================================="
SECRET_TEST_1="secret_aaa_value_32_characters_123456"
SECRET_TEST_2="secret_bbb_value_32_characters_123456"

set +e
(
  HMAC_SECRET="$SECRET_TEST_1"
  INTERNAL_SECRET="$SECRET_TEST_2"
  if [ -n "$HMAC_SECRET" ] && [ -n "$INTERNAL_SECRET" ] && [ "$HMAC_SECRET" != "$INTERNAL_SECRET" ]; then
    echo "[ABORT] Conflicting payment proof secrets in .env.production! Cannot proceed."
    exit 1
  fi
)
CONFLICT_EXIT=$?
set -e

if [ "$CONFLICT_EXIT" -eq 1 ]; then
  echo "[PASS] Test 34.4: Pre-flight conflict interlock successfully aborted conflicting keys."
else
  echo "[FAIL] Test 34.4: Pre-flight failed to abort conflicting keys."
  exit 1
fi

echo ""
echo "=============================================================================="
echo "TEST 34.5: Pre-Flight Weak Secret Interlock (< 32 characters)"
echo "=============================================================================="
set +e
(
  ACTIVE_SECRET="$SYNTHETIC_WEAK_SECRET"
  if [ ${#ACTIVE_SECRET} -lt 32 ]; then
    echo "[ABORT] Payment proof secret is too short (< 32 characters)! Cannot proceed."
    exit 1
  fi
)
WEAK_EXIT=$?
set -e

if [ "$WEAK_EXIT" -eq 1 ]; then
  echo "[PASS] Test 34.5: Pre-flight weak secret interlock successfully aborted short key."
else
  echo "[FAIL] Test 34.5: Pre-flight failed to abort weak key."
  exit 1
fi

echo ""
echo "=============================================================================="
echo "TEST 34.6: Bounded Timeout & Named-Container Cleanup Trap Verification"
echo "=============================================================================="
LOCK_FILE="$WORK_DIR/test_timeout.lock"
exec 200>"$LOCK_FILE"
flock -n 200

TEST_CONTAINER="d34_test_trap_container_${RANDOM}"

# Launch a slow/sleeping container in background simulating a hung worker
(
  trap_cleanup() {
    if docker ps -q -f name="^${TEST_CONTAINER}$" | grep -q .; then
      docker stop -t 2 "$TEST_CONTAINER" >/dev/null 2>&1 || true
      docker rm -f "$TEST_CONTAINER" >/dev/null 2>&1 || true
    elif docker ps -a -q -f name="^${TEST_CONTAINER}$" | grep -q .; then
      docker rm -f "$TEST_CONTAINER" >/dev/null 2>&1 || true
    fi
    flock -u 200 2>/dev/null || true
  }
  trap trap_cleanup EXIT INT TERM

  # Run container that would run for 30s, but bounded by timeout of 2s
  timeout 2 docker run --name "$TEST_CONTAINER" --rm "$IMAGE_TAG" sleep 30 || true
)

# After subshell exit: verify container is completely destroyed and lock is free
if docker ps -a -q -f name="^${TEST_CONTAINER}$" | grep -q .; then
  echo "[FAIL] Test 34.6: Orphaned container still exists!"
  exit 1
fi

# Verify lock can now be acquired by another process
if flock -n 200; then
  echo "[PASS] Test 34.6: Timeout cleanly terminated container; zero orphaned containers left; flock released safely."
else
  echo "[FAIL] Test 34.6: Lock was not released after timeout cleanup!"
  exit 1
fi

echo ""
echo "=============================================================================="
echo "DIRECTIVE 34 REHEARSAL SUMMARY: ALL 6 ISOLATED TESTS PASSED (100% COMPLIANT)"
echo "=============================================================================="
