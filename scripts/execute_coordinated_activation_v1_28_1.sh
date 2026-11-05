#!/bin/bash
# ==============================================================================
# EDCLIPSE — PRODUCTION ACTIVATION EXECUTION RUNBOOK (v1.28.1)
# Phase 4.2: Payment-Proof Key Synchronization & DLQ One-Shot Pass
# Governance: Edclipse Master Rules 17 & 18 (Founder Authorization Required)
# ==============================================================================
set -euo pipefail

if [ "${1:-}" != "--confirm" ]; then
  echo "ERROR: This script executes production configuration and worker rollout."
  echo "Explicit Founder authorization required. Usage: $0 --confirm"
  exit 1
fi

# ------------------------------------------------------------------------------
# EXCLUSIVE DEPLOYMENT & DLQ ACTIVATION LOCK ACQUISITION
# ------------------------------------------------------------------------------
LOCK_FILE="/var/lock/edclipse_dlq_worker.lock"
touch "${LOCK_FILE}"
chmod 0600 "${LOCK_FILE}"

exec 200>"${LOCK_FILE}"
if ! flock -n 200; then
  echo "ABORT: Another deployment or DLQ worker process holds the exclusive lock." >&2
  echo "Exclusive lock on ${LOCK_FILE} could not be acquired." >&2
  echo "Terminating immediately with ZERO production mutations or side effects." >&2
  exit 1
fi
LOCK_ACQUIRED=true

cd /home/edclipse/Edclipse || { echo "ABORT: Cannot cd to /home/edclipse/Edclipse"; exit 1; }

START_TIME=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
echo "=== EDCLIPSE PRODUCTION ACTIVATION ROLLOUT (START: ${START_TIME}) ==="
echo "[LOCK ACQUIRED] Exclusive deployment lock held on ${LOCK_FILE} across all 10 stages."

# ------------------------------------------------------------------------------
# FAIL-SAFE STATE MACHINE TRACKING & TRAP HANDLER
# ------------------------------------------------------------------------------
DEPLOY_SUCCESS=false
WEB_STOPPED=false
NEW_PROCESS_STARTED=false
CONFIG_BACKUP_EXISTS=false
BACKUP_FILE=""
WORKER_CONTAINER="edclipse_dlq_worker_oneshot"

fail_safe_cleanup() {
  local code=$?
  trap - EXIT INT TERM

  # Safety Invariant: If this invocation did not acquire the lock, touch nothing!
  if [ "${LOCK_ACQUIRED:-false}" != "true" ]; then
    exit ${code}
  fi

  # 1. Normal successful termination: do not modify state or services
  if [ "${DEPLOY_SUCCESS}" = "true" ] && [ ${code} -eq 0 ]; then
    exit 0
  fi

  # 2. Worker Container Cleanup: if worker container exists, remove it without silencing errors
  if docker inspect "${WORKER_CONTAINER}" >/dev/null 2>&1; then
    echo "Fail-safe: Removing residual worker container '${WORKER_CONTAINER}'..." >&2
    if ! docker rm -f "${WORKER_CONTAINER}"; then
      echo "ERROR: Fail-safe failed to remove worker container '${WORKER_CONTAINER}'" >&2
      if [ ${code} -eq 0 ]; then code=1; fi
    fi
  fi
  if docker inspect "${WORKER_CONTAINER}" >/dev/null 2>&1; then
    echo "CRITICAL: Worker container '${WORKER_CONTAINER}' still present after cleanup!" >&2
    if [ ${code} -eq 0 ]; then code=1; fi
  fi

  # 3. Pre-Start Failure Recovery: Web container was stopped, but new process NEVER started
  if [ "${WEB_STOPPED}" = "true" ] && [ "${NEW_PROCESS_STARTED}" = "false" ]; then
    echo "FAIL-SAFE RECOVERY: Failure occurred before new process started. Restoring service..." >&2
    
    # If backup was created, restore original environment file
    if [ "${CONFIG_BACKUP_EXISTS}" = "true" ] && [ -n "${BACKUP_FILE}" ] && [ -f "${BACKUP_FILE}" ]; then
      echo "Restoring original .env.production from ${BACKUP_FILE}..." >&2
      cp -p "${BACKUP_FILE}" /home/edclipse/Edclipse/.env.production
    fi

    # Recover the previous healthy web container
    echo "Recovering previous web service..." >&2
    cd /home/edclipse/Edclipse
    if ! docker compose -f docker-compose.prod.yml -f docker-compose.candidate-v1.28.1.yml up -d --no-deps web; then
      echo "CRITICAL: Failed to restart web container during fail-safe recovery!" >&2
    fi

    # Wait up to 15s to confirm recovery
    local recovered=false
    for i in $(seq 1 15); do
      if [ "$(docker inspect -f '{{.State.Status}}' edclipse_web 2>/dev/null)" = "running" ]; then
        recovered=true
        echo "FAIL-SAFE RECOVERY: Web service successfully recovered to running state." >&2
        break
      fi
      sleep 1
    done
    if [ "$recovered" != "true" ]; then
      echo "CRITICAL: Web service could not be confirmed running after recovery!" >&2
    fi
    if [ ${code} -eq 0 ]; then code=1; fi
  fi

  # 4. Post-Start Failure Alert: Failure occurred after new-key process started
  if [ "${NEW_PROCESS_STARTED}" = "true" ] && [ ${code} -ne 0 ]; then
    echo "POST-START FAILURE ALERT: Failure occurred after new-key process started." >&2
    echo "AUTOMATIC ROLLBACK IS PROHIBITED. Persistent key in .env.production is PRESERVED." >&2
    echo "Further rollout is STOPPED. Report immediately to Founder for manual recovery." >&2
  fi

  # Stable lock descriptor 200 closes automatically upon process exit.
  # The lock file /var/lock/edclipse_dlq_worker.lock is NEVER unlinked.
  exit ${code}
}
trap fail_safe_cleanup EXIT INT TERM

# ------------------------------------------------------------------------------
# STAGE 1: PREFLIGHT PRODUCTION HEALTH & FINANCIAL BASELINE (TIMEOUT: 30s)
# ------------------------------------------------------------------------------
echo "--- STAGE 1: Verifying baseline health & financial integrity ---"
timeout 15 curl -f -sS https://edclipse.com/api/health >/dev/null || {
  echo "ABORT: Preflight public health probe failed"; exit 1;
}

timeout 20 node scripts/verify_financial_integrity.cjs || {
  echo "ABORT: Financial ledger baseline drift detected"; exit 1;
}

# Verify baseline DLQ count is strictly zero
BASE_DLQ_COUNT=$(docker exec edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -A -c \
  "SELECT count(*) FROM \"PaymentDeadLetterJob\";")
if [ "${BASE_DLQ_COUNT}" -ne 0 ]; then
  echo "ABORT: Non-zero DLQ jobs found in baseline: ${BASE_DLQ_COUNT}"; exit 1;
fi
echo "[STAGE 1 PASS] Health and financial baseline verified (DLQ jobs: 0)."

# ------------------------------------------------------------------------------
# STAGE 2: CONTROLLED PAYMENT-WRITE QUIESCENCE & DRAIN
# ------------------------------------------------------------------------------
echo "--- STAGE 2: Establishing real payment-write quiescence boundary ---"
TRANSITION_START=$(date -u +"%Y-%m-%d %H:%M:%S")

# Mark web container as stopped and drain in-flight requests gracefully (15s bounded grace period)
WEB_STOPPED=true
docker stop -t 15 edclipse_web >/dev/null

# Confirm container is in Exited state
WEB_STATE=$(docker inspect -f '{{.State.Status}}' edclipse_web 2>/dev/null || echo "unknown")
if [ "${WEB_STATE}" != "exited" ]; then
  echo "ABORT: Web container did not reach exited state (Status: ${WEB_STATE})"; exit 1;
fi

# Verify zero active database queries on payment tables
ACTIVE_QUERIES=$(docker exec edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -A -c \
  "SELECT count(*) FROM pg_stat_activity WHERE query ILIKE '%payment%' AND pid <> pg_backend_pid() AND state = 'active';")
if [ "${ACTIVE_QUERIES}" -ne 0 ]; then
  echo "ABORT: Active database transactions still running during quiescence: ${ACTIVE_QUERIES}"; exit 1;
fi
echo "[STAGE 2 PASS] Real traffic quiescence established. Zero payment writes possible."

# ------------------------------------------------------------------------------
# STAGE 3: SECURE PERSISTENT SECRET GENERATION & BACKUP
# ------------------------------------------------------------------------------
echo "--- STAGE 3: Generating persistent secret and creating backup ---"
TS=$(date -u +%Y%m%d_%H%M%S)
BACKUP_FILE="/home/edclipse/Edclipse/.env.production.bak.${TS}"
cp -p /home/edclipse/Edclipse/.env.production "${BACKUP_FILE}"
chmod 0600 "${BACKUP_FILE}"
CONFIG_BACKUP_EXISTS=true

NEW_SECRET=$(openssl rand -hex 32)
if [ ${#NEW_SECRET} -ne 64 ]; then
  echo "ABORT: Insecure secret entropy generated"; exit 1;
fi

echo "" >> /home/edclipse/Edclipse/.env.production
echo "# Phase 4.2 Canonical Payment Proof Secret (${TS})" >> /home/edclipse/Edclipse/.env.production
echo "PAYMENT_INTERNAL_PROOF_SECRET=${NEW_SECRET}" >> /home/edclipse/Edclipse/.env.production
chmod 0600 /home/edclipse/Edclipse/.env.production

if [ $(grep -c '^PAYMENT_INTERNAL_PROOF_SECRET=' /home/edclipse/Edclipse/.env.production) -ne 1 ]; then
  echo "ABORT: Corrupted secret append before new process started";
  exit 1;
fi
echo "[STAGE 3 PASS] Canonical secret generated and appended to .env.production."

# ------------------------------------------------------------------------------
# STAGE 4: COMPOSE CONFIGURATION SYNTAX VALIDATION (TIMEOUT: 15s)
# ------------------------------------------------------------------------------
echo "--- STAGE 4: Validating Docker Compose syntax (Pre-Start Boundary) ---"
cd /home/edclipse/Edclipse
if ! timeout 15 docker compose -f docker-compose.prod.yml -f docker-compose.candidate-v1.28.1.yml config --quiet; then
  echo "ABORT: Docker compose syntax invalid before new process started";
  exit 1;
fi
echo "[STAGE 4 PASS] Compose syntax valid."

# ------------------------------------------------------------------------------
# STAGE 5: CONTROLLED WEB RECREATION & BOUNDED HEALTH CHECK (TIMEOUT: 30s)
# ------------------------------------------------------------------------------
echo "--- STAGE 5: Recreating web container with persistent secret ---"
# POINT OF NO RETURN FOR AUTOMATIC ROLLBACK: New-key web process starts here and may receive traffic
NEW_PROCESS_STARTED=true
docker compose -f docker-compose.prod.yml -f docker-compose.candidate-v1.28.1.yml up -d --no-deps web

HEALTHY=false
for i in $(seq 1 30); do
  if [ "$(docker inspect -f '{{.State.Health.Status}}' edclipse_web 2>/dev/null)" = "healthy" ]; then
    HEALTHY=true
    echo "Web container became healthy at ${i}s."
    break
  fi
  sleep 1
done

if [ "$HEALTHY" != "true" ]; then
  echo "CRITICAL: Web container failed healthcheck within 30s."
  echo "POST-START FAILURE: The new-key web process has started and may have received traffic."
  echo "AUTOMATIC ROLLBACK IS PROHIBITED. Persistent key in .env.production is PRESERVED."
  echo "Further rollout is STOPPED. Report immediately to Founder for manual recovery."
  exit 1
fi
echo "[STAGE 5 PASS] Web container recreated and healthy."

# ------------------------------------------------------------------------------
# STAGE 6: NON-DISCLOSING FINGERPRINT ADOPTION CHECK (TIMEOUT: 15s)
# ------------------------------------------------------------------------------
echo "--- STAGE 6: Verifying key adoption via non-disclosing fingerprint ---"
FP_HOST=$(printf "%s" "${NEW_SECRET}" | sha256sum | awk '{print $1}')
FP_CONTAINER=$(docker exec edclipse_web sh -c 'printf "%s" "$PAYMENT_INTERNAL_PROOF_SECRET" | sha256sum | awk "{print \$1}"')

if [ "$FP_HOST" != "$FP_CONTAINER" ]; then
  echo "CRITICAL: Secret fingerprint mismatch between host and container!"
  echo "POST-START FAILURE: The new-key web process has started and may have received traffic."
  echo "AUTOMATIC ROLLBACK IS PROHIBITED. Persistent key in .env.production is PRESERVED."
  echo "Further rollout is STOPPED. Report immediately to Founder for manual recovery."
  exit 1
fi
echo "[STAGE 6 PASS] Secret identity confirmed (Fingerprint prefix: ${FP_HOST:0:8}...). Post-Traffic boundary established."

# ------------------------------------------------------------------------------
# STAGE 7: WORKER BUNDLE SHA-256 CHECKSUM VERIFICATION
# ------------------------------------------------------------------------------
echo "--- STAGE 7: Verifying DLQ worker bundle integrity ---"
EXPECTED_HASH="c102c87576ea9e13eca1e5800cc487c1a5810a02a28e5c39274d376683b34fc1"
ACTUAL_HASH=$(sha256sum /home/edclipse/Edclipse/scripts/dist/run_dlq_worker.cjs | awk '{print $1}')
if [ "$ACTUAL_HASH" != "$EXPECTED_HASH" ]; then
  echo "CRITICAL: Worker bundle checksum mismatch!";
  echo "NOTE: Persistent key in .env.production is PRESERVED to protect active web traffic."
  exit 1;
fi
if [ "$(stat -c '%a' /home/edclipse/Edclipse/scripts/dist/run_dlq_worker.cjs)" != "444" ]; then
  echo "CRITICAL: Worker bundle permissions are not 0444!";
  echo "NOTE: Persistent key in .env.production is PRESERVED to protect active web traffic."
  exit 1;
fi
echo "[STAGE 7 PASS] Worker bundle SHA-256 and permissions verified."

# ------------------------------------------------------------------------------
# STAGE 8: CONTROLLED DLQ ONE-SHOT EXECUTION (BATCH SIZE 5, STRICT MODE)
# ------------------------------------------------------------------------------
echo "--- STAGE 8: Executing controlled one-shot DLQ pass (Batch Size 5) ---"
echo "Exclusive deployment lock on descriptor 200 (${LOCK_FILE}) continuously held."

set +e
timeout 60 docker run \
  --name "${WORKER_CONTAINER}" \
  --rm \
  --network edclipse_internal_net \
  --env-file /home/edclipse/Edclipse/.env.production \
  -e DLQ_WORKER_ENABLED=true \
  -e NODE_ENV=production \
  -v /home/edclipse/Edclipse/scripts/dist/run_dlq_worker.cjs:/app/run_dlq_worker.cjs:ro \
  edclipse-web:candidate-v1.28.1-057a296 \
  node /app/run_dlq_worker.cjs --batch-size 5 --strict
WORKER_EXIT=$?
set -e

echo "DLQ Worker execution finished. Raw Worker Exit Code: ${WORKER_EXIT}"

# Explicitly ensure worker container is destroyed and absent without silently ignoring errors
CLEANUP_STATUS=0
if docker inspect "${WORKER_CONTAINER}" >/dev/null 2>&1; then
  echo "Worker container '${WORKER_CONTAINER}' detected post-run; executing explicit removal..."
  if ! docker rm -f "${WORKER_CONTAINER}"; then
    echo "ERROR: Explicit docker rm -f failed for container '${WORKER_CONTAINER}'" >&2
    CLEANUP_STATUS=1
  fi
fi

# Verify named container is strictly absent before reporting success
if docker inspect "${WORKER_CONTAINER}" >/dev/null 2>&1; then
  echo "OPERATIONAL FAILURE: Worker container '${WORKER_CONTAINER}' is still present in Docker engine!" >&2
  CLEANUP_STATUS=1
fi

echo "Worker Exit Code: ${WORKER_EXIT} | Cleanup Status: ${CLEANUP_STATUS}"

# Preserve original worker exit code separately from cleanup status, and report both
if [ ${WORKER_EXIT} -ne 0 ]; then
  echo "ERROR: DLQ Worker failed with exit code ${WORKER_EXIT} (Cleanup Status: ${CLEANUP_STATUS})."
  echo "NOTE: Persistent key in .env.production is PRESERVED to protect active web traffic."
  exit ${WORKER_EXIT}
fi

if [ ${CLEANUP_STATUS} -ne 0 ]; then
  echo "OPERATIONAL FAILURE: Worker exited cleanly (Exit: 0), but container cleanup failed (Cleanup Status: ${CLEANUP_STATUS})."
  exit 1
fi

echo "[STAGE 8 PASS] Worker executed cleanly (Exit: ${WORKER_EXIT}) and container cleanup verified (Status: ${CLEANUP_STATUS})."

# ------------------------------------------------------------------------------
# STAGE 9: WORKER DORMANCY & CLEANUP VERIFICATION
# ------------------------------------------------------------------------------
echo "--- STAGE 9: Verifying worker dormancy and cleanup ---"
REMAINING_CONTAINERS=$(docker ps -a --filter name="^/${WORKER_CONTAINER}$" -q | wc -l)
if [ "${REMAINING_CONTAINERS}" -ne 0 ]; then
  echo "OPERATIONAL FAILURE: Residual worker container detected (${REMAINING_CONTAINERS})";
  exit 1
fi

if pgrep -f run_dlq_worker >/dev/null 2>&1; then
  echo "OPERATIONAL FAILURE: Residual worker process detected";
  exit 1
fi

TIMER_STATUS=$(systemctl status edclipse-dlq.timer 2>&1 || echo "INACTIVE")
if echo "${TIMER_STATUS}" | grep -q "Active: active"; then
  echo "OPERATIONAL FAILURE: Systemd timer is unexpectedly active";
  exit 1
fi
echo "[STAGE 9 PASS] Zero worker containers, zero worker processes, systemd dormant."

# ------------------------------------------------------------------------------
# STAGE 10: POST-EXECUTION FINANCIAL INVARIANT AUDIT (TIMEOUT: 30s)
# ------------------------------------------------------------------------------
echo "--- STAGE 10: Auditing post-execution financial ledger invariants ---"
timeout 20 node scripts/verify_financial_integrity.cjs || {
  echo "OPERATIONAL FAILURE: Financial ledger invariants compromised"; exit 1;
}
echo "[STAGE 10 PASS] All 10 financial ledger invariants confirmed 100% intact."

# ------------------------------------------------------------------------------
# SUCCESS COMPLETION GATE
# ------------------------------------------------------------------------------
DEPLOY_SUCCESS=true
END_TIME=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
echo "=== PRODUCTION ACTIVATION ROLLOUT SUCCESSFULLY COMPLETED at ${END_TIME} ==="
