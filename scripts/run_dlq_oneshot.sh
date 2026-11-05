#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — PAYMENT DLQ WORKER ONE-SHOT RUNNER (PHASE 4.2)
# ==============================================================================
#
# Standalone execution wrapper for scheduled or on-demand DLQ processing passes.
# Intended for execution via systemd (edclipse-dlq.service) or crontab.
#
# Mandatory Operational Controls (Directive 40):
# 1. Non-overlapping execution: Exclusive lock via flock on descriptor 200 held
#    through execution, timeout handling, and container cleanup.
# 2. Disabled by default: Exits cleanly (0) unless DLQ_WORKER_ENABLED=true in .env.production.
# 3. Secure secret handling: Passes credentials via --env-file without exposing plaintext
#    on the command line. Fails closed (code 1) if .env.production permissions != 0600.
# 4. Strict batch size & network: Runs on verified 'edclipse_internal_net' with batch size 5
#    and strict error handling (--batch-size 5 --strict).
# 5. Bounded timeout: Enforces bounded execution via timeout --kill-after=10s.
# 6. Deterministic cleanup: Traps all exits/signals to explicitly remove named container,
#    verifies container absence, treats cleanup failure as operational error (code 1),
#    and preserves worker exit code and cleanup status separately.
# ==============================================================================

set -euo pipefail

LOCK_FILE="${LOCK_FILE:-/var/lock/edclipse_dlq_worker.lock}"
if [ "${LOCK_FILE}" = "/var/lock/edclipse_dlq_worker.lock" ] && [ ! -w "/var/lock" ] 2>/dev/null && [ ! -w "/run/lock" ] 2>/dev/null; then
  LOCK_FILE="/tmp/edclipse_dlq_worker.lock"
fi
exec 200>"${LOCK_FILE}"

if ! flock -n 200; then
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] Another DLQ worker instance is currently running. Exiting cleanly (lock held)."
  exit 0
fi

PROJECT_DIR="${PROJECT_DIR:-/home/edclipse/Edclipse}"
cd "${PROJECT_DIR}"

ENV_FILE="${ENV_FILE:-${PROJECT_DIR}/.env.production}"
if [ ! -f "${ENV_FILE}" ]; then
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] ERROR: ${ENV_FILE} not found. Aborting." >&2
  exit 1
fi

# 1. Fail closed on unsafe environment-file permissions (must be strictly 0600)
ENV_PERMS=$(stat -c '%a' "${ENV_FILE}" 2>/dev/null || stat -f '%A' "${ENV_FILE}" 2>/dev/null || echo "unknown")
if [ "${ENV_PERMS}" != "600" ]; then
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] CRITICAL SECURITY ERROR: ${ENV_FILE} permissions are ${ENV_PERMS} (must be strictly 0600). Failing closed." >&2
  exit 1
fi

# 2. Disabled-by-default control
DLQ_ENABLED="${DLQ_WORKER_ENABLED:-$(grep '^DLQ_WORKER_ENABLED=' "${ENV_FILE}" 2>/dev/null | cut -d= -f2 | tr -d '\r\n"' || echo "false")}"
if [ "${1:-}" = "--canary" ]; then
  DLQ_ENABLED="true"
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] CANARY MODE: Explicit --canary flag detected. Executing single controlled pass."
fi
if [ "${DLQ_ENABLED}" != "true" ]; then
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] DLQ_WORKER_ENABLED is not 'true'. Worker is disabled by default. Exiting (0)."
  exit 0
fi

# 3. Secret presence check without exposing plaintext
if ! grep -qE '^PAYMENT_INTERNAL_PROOF_SECRET=[^[:space:]]+' "${ENV_FILE}" && \
   ! grep -qE '^PAYMENT_PROOF_HMAC_SECRET=[^[:space:]]+' "${ENV_FILE}"; then
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] ERROR: PAYMENT_INTERNAL_PROOF_SECRET is missing or empty in ${ENV_FILE}. Aborting." >&2
  exit 1
fi

# 4. Worker bundle verification
BUNDLE_FILE="${BUNDLE_FILE:-${PROJECT_DIR}/scripts/dist/run_dlq_worker.cjs}"
if [ ! -f "${BUNDLE_FILE}" ]; then
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] ERROR: Worker bundle ${BUNDLE_FILE} not found. Aborting." >&2
  exit 1
fi

AUTHORIZED_BUNDLE_HASH="c7d3ec3e938dbed99fd81bb439007879f5fa0fdb5358a4a937706932d5c14299"
EXPECTED_BUNDLE_HASH="${EXPECTED_BUNDLE_HASH:-${AUTHORIZED_BUNDLE_HASH}}"
ACTUAL_BUNDLE_HASH=$(sha256sum "${BUNDLE_FILE}" | awk '{print $1}')
if [ "${ACTUAL_BUNDLE_HASH}" != "${EXPECTED_BUNDLE_HASH}" ]; then
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] ERROR: Worker bundle checksum mismatch! Expected ${EXPECTED_BUNDLE_HASH}, got ${ACTUAL_BUNDLE_HASH}. Aborting." >&2
  exit 1
fi

CONTAINER_NAME="${CONTAINER_NAME:-edclipse_dlq_worker_$(date +%s)_$$}"
IMAGE_TAG="${IMAGE_TAG:-edclipse-web:candidate-v1.28.1-057a296}"
DOCKER_NETWORK="${DOCKER_NETWORK:-edclipse_internal_net}"
WORKER_TIMEOUT_SEC="${WORKER_TIMEOUT_SEC:-90}"

# Deterministic cleanup state tracking
CLEANUP_STATUS=0
CONTAINER_STARTED=false

cleanup_worker() {
  local trap_sig="${1:-EXIT}"
  if [ "${CONTAINER_STARTED}" = "true" ]; then
    if docker inspect "${CONTAINER_NAME}" >/dev/null 2>&1; then
      echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] Cleanup invoked (${trap_sig}); removing container '${CONTAINER_NAME}'..."
      if ! docker rm -f "${CONTAINER_NAME}" >/dev/null 2>&1; then
        echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] ERROR: Failed to remove container '${CONTAINER_NAME}'" >&2
        CLEANUP_STATUS=1
      fi
    fi
    if docker inspect "${CONTAINER_NAME}" >/dev/null 2>&1; then
      echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] OPERATIONAL FAILURE: Container '${CONTAINER_NAME}' is still present in Docker engine post-cleanup!" >&2
      CLEANUP_STATUS=1
    fi
    if [ "${CLEANUP_STATUS}" -ne 0 ]; then
      echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] [ALERT] Container cleanup failure detected in ${trap_sig} handler (CLEANUP_STATUS=${CLEANUP_STATUS}). Forcing non-zero exit code 1." >&2
      exit 1
    fi
  fi
}

trap 'cleanup_worker HUP; exit 129' HUP
trap 'cleanup_worker INT; exit 130' INT
trap 'cleanup_worker TERM; exit 143' TERM
trap 'cleanup_worker EXIT' EXIT

echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] Launching isolated DLQ worker pass on network '${DOCKER_NETWORK}' (batchSize=5, strict=true, timeout=${WORKER_TIMEOUT_SEC}s)..."

CONTAINER_STARTED=true

set +e
timeout --kill-after=10s "${WORKER_TIMEOUT_SEC}" docker run --rm \
  --name "${CONTAINER_NAME}" \
  --network "${DOCKER_NETWORK}" \
  --memory 512m \
  --cpus 1.0 \
  --env-file "${ENV_FILE}" \
  -e DLQ_WORKER_ENABLED=true \
  -e DLQ_WORKER_BATCH_SIZE=5 \
  -e NODE_ENV=production \
  -v "${BUNDLE_FILE}:/app/run_dlq_worker.cjs:ro" \
  "${IMAGE_TAG}" \
  node /app/run_dlq_worker.cjs --batch-size 5 --strict &
CHILD_PID=$!
wait "${CHILD_PID}"
WORKER_EXIT=$?
set -e

echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] Raw worker exit code: ${WORKER_EXIT}"

# Explicitly ensure worker container is destroyed and absent
if docker inspect "${CONTAINER_NAME}" >/dev/null 2>&1; then
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] Container '${CONTAINER_NAME}' present post-execution; removing..."
  if ! docker rm -f "${CONTAINER_NAME}" >/dev/null 2>&1; then
    echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] ERROR: Explicit docker rm -f failed for container '${CONTAINER_NAME}'" >&2
    CLEANUP_STATUS=1
  fi
fi

# Verify named container absence
if docker inspect "${CONTAINER_NAME}" >/dev/null 2>&1; then
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] OPERATIONAL FAILURE: Container '${CONTAINER_NAME}' is still present in Docker engine!" >&2
  CLEANUP_STATUS=1
fi

echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] Worker Exit Code: ${WORKER_EXIT} | Cleanup Status: ${CLEANUP_STATUS}"

# Preserve original worker exit code separately from cleanup status, and report both
if [ "${WORKER_EXIT}" -eq 124 ] || [ "${WORKER_EXIT}" -eq 137 ]; then
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] [ALERT] Worker TIMED OUT after ${WORKER_TIMEOUT_SEC}s (Exit: ${WORKER_EXIT}, Cleanup: ${CLEANUP_STATUS})." >&2
  exit 124
fi

if [ "${WORKER_EXIT}" -eq 2 ]; then
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] [ALERT] Pass completed with unresolved or quarantined jobs (strict exit code 2, Cleanup: ${CLEANUP_STATUS})." >&2
  if [ "${CLEANUP_STATUS}" -ne 0 ]; then
    echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] OPERATIONAL FAILURE: Container cleanup also failed!" >&2
  fi
  exit 2
fi

if [ "${WORKER_EXIT}" -ne 0 ]; then
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] [ERROR] Worker failed with exit code ${WORKER_EXIT} (Cleanup: ${CLEANUP_STATUS})." >&2
  exit "${WORKER_EXIT}"
fi

if [ "${CLEANUP_STATUS}" -ne 0 ]; then
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] OPERATIONAL FAILURE: Worker exited cleanly (Exit: 0), but container cleanup failed (Cleanup: ${CLEANUP_STATUS})." >&2
  exit 1
fi

echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] DLQ pass completed successfully (Worker Exit: 0, Cleanup Status: 0)."
exit 0
