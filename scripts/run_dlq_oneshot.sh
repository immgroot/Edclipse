#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — PAYMENT DLQ WORKER ONE-SHOT RUNNER (PHASE 4.2)
# ==============================================================================
#
# Standalone execution wrapper for scheduled or on-demand DLQ processing passes.
# Intended for execution via systemd (edclipse-dlq.service) or crontab.
#
# Mandatory Operational Controls:
# 1. Non-overlapping execution: Exclusive lock via flock on descriptor 200.
# 2. Disabled by default: Exits cleanly (0) unless DLQ_WORKER_ENABLED=true in .env.production.
# 3. Secure secret handling: Ingests PAYMENT_INTERNAL_PROOF_SECRET without logging plaintext.
# 4. Strict batch size: Enforces batch size 5 (--batch-size 5) and strict error handling.
# 5. Resource bounding: Capped to 512MB RAM and 1.0 CPU core with 90s hard timeout.
# ==============================================================================

set -euo pipefail

LOCK_FILE="/run/lock/edclipse_dlq.lock"
[ -w "/run/lock" ] || LOCK_FILE="/tmp/edclipse_dlq.lock"
exec 200>"${LOCK_FILE}"

if ! flock -n 200; then
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] Another DLQ worker instance is currently running. Exiting cleanly (lock held)."
  exit 0
fi

PROJECT_DIR="/home/edclipse/Edclipse"
cd "${PROJECT_DIR}"

ENV_FILE="${PROJECT_DIR}/.env.production"
if [ ! -f "${ENV_FILE}" ]; then
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] ERROR: ${ENV_FILE} not found. Aborting." >&2
  exit 1
fi

# Validate .env.production permissions (must be 0600)
ENV_PERMS=$(stat -c '%a' "${ENV_FILE}" 2>/dev/null || stat -f '%A' "${ENV_FILE}" 2>/dev/null || echo "unknown")
if [ "${ENV_PERMS}" != "600" ]; then
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] WARNING: ${ENV_FILE} permissions are ${ENV_PERMS} (expected 0600)." >&2
fi

# Check disabled-by-default control
DLQ_ENABLED=$(grep '^DLQ_WORKER_ENABLED=' "${ENV_FILE}" | cut -d= -f2 | tr -d '\r\n"' || echo "false")
if [ "${DLQ_ENABLED}" != "true" ]; then
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] DLQ_WORKER_ENABLED is not 'true'. Worker is disabled by default. Exiting (0)."
  exit 0
fi

# Verify secret presence (without exposing plaintext)
PROOF_SECRET=$(grep '^PAYMENT_INTERNAL_PROOF_SECRET=' "${ENV_FILE}" | cut -d= -f2 | tr -d '\r\n"' || true)
if [ -z "${PROOF_SECRET}" ]; then
  PROOF_SECRET=$(grep '^PAYMENT_PROOF_HMAC_SECRET=' "${ENV_FILE}" | cut -d= -f2 | tr -d '\r\n"' || true)
fi

if [ -z "${PROOF_SECRET}" ]; then
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] ERROR: PAYMENT_INTERNAL_PROOF_SECRET is not configured in ${ENV_FILE}. Aborting." >&2
  exit 1
fi

BUNDLE_FILE="${PROJECT_DIR}/scripts/dist/run_dlq_worker.cjs"
if [ ! -f "${BUNDLE_FILE}" ]; then
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] ERROR: Worker bundle ${BUNDLE_FILE} not found. Aborting." >&2
  exit 1
fi

EXPECTED_BUNDLE_HASH="0bb661163ce5604f15300fbdbfc5c40b35c31f043bb9f31313177230b3c4c5ae"
ACTUAL_BUNDLE_HASH=$(sha256sum "${BUNDLE_FILE}" | awk '{print $1}')
if [ "${ACTUAL_BUNDLE_HASH}" != "${EXPECTED_BUNDLE_HASH}" ]; then
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] ERROR: Worker bundle checksum mismatch! Expected ${EXPECTED_BUNDLE_HASH}, got ${ACTUAL_BUNDLE_HASH}. Aborting." >&2
  exit 1
fi

CONTAINER_NAME="edclipse_dlq_worker_$(date +%s)_$$"
IMAGE_TAG="edclipse-web:candidate-v1.28.1-057a296"

cleanup() {
  docker rm -f "${CONTAINER_NAME}" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] Launching isolated DLQ worker pass (batchSize=5, strict=true)..."

set +e
docker run --rm \
  --name "${CONTAINER_NAME}" \
  --network edclipse_default \
  --memory 512m \
  --cpus 1.0 \
  -e PAYMENT_INTERNAL_PROOF_SECRET="${PROOF_SECRET}" \
  -e DLQ_WORKER_ENABLED=true \
  -e DLQ_WORKER_BATCH_SIZE=5 \
  -e NODE_ENV=production \
  -v "${BUNDLE_FILE}:/app/run_dlq_worker.cjs:ro" \
  "${IMAGE_TAG}" \
  node /app/run_dlq_worker.cjs --batch-size 5 --strict
WORKER_EXIT=$?
set -e

if [ "${WORKER_EXIT}" -eq 0 ]; then
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] Pass completed successfully (exit code 0)."
  exit 0
elif [ "${WORKER_EXIT}" -eq 2 ]; then
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] [ALERT] Pass completed with unresolved or quarantined jobs (strict exit code 2)." >&2
  exit 2
else
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [DLQ Runner] [ERROR] Worker failed with exit code ${WORKER_EXIT}." >&2
  exit "${WORKER_EXIT}"
fi
