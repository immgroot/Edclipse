#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE — STAGING IMMUTABLE ROLLBACK EXECUTION SCRIPT
# Reverts staging web container to an immutable baseline image and verifies health.
# Governance: Master Rules 17 & 18 (Founder Directives 75, 76A, 76B, 76C - SEC-01, SEC-02, SEC-06)
# ==============================================================================
set -euo pipefail

COMPOSE_DIR="${STAGING_COMPOSE_DIR:-/home/edclipse/staging}"
if [ ! -d "$COMPOSE_DIR" ] && [ -d "/opt/edclipse-staging" ]; then
  COMPOSE_DIR="/opt/edclipse-staging"
fi
cd "$COMPOSE_DIR"

echo "=== INITIATING STAGING IMMUTABLE ROLLBACK PROCEDURE ==="
START_TIME_MS=$(date +%s%3N 2>/dev/null || echo "$(( $(date +%s) * 1000 ))")

# ------------------------------------------------------------------------------
# STEP 1: Positive Baseline Image Identification & Validation (SEC-01 & SEC-02)
# ------------------------------------------------------------------------------
# Fail-closed invariant: Rollback strictly requires an explicit, verified
# immutable Docker Image ID. Mutable tag fallbacks are strictly prohibited.

BASELINE_FILE="$COMPOSE_DIR/baseline_image_id.txt"
EXPECTED_IMAGE_ID=""

if [ -f "$BASELINE_FILE" ]; then
  EXPECTED_IMAGE_ID=$(tr -d '[:space:]' < "$BASELINE_FILE")
elif [ -n "${STAGING_BASELINE_IMAGE_ID:-}" ]; then
  EXPECTED_IMAGE_ID=$(echo "$STAGING_BASELINE_IMAGE_ID" | tr -d '[:space:]')
fi

# Reject missing baseline identifier
if [ -z "$EXPECTED_IMAGE_ID" ]; then
  echo "[CRITICAL ROLLBACK ERROR] Missing baseline image ID! Neither '$BASELINE_FILE' exists nor is 'STAGING_BASELINE_IMAGE_ID' set." >&2
  echo "[CRITICAL ROLLBACK ERROR] Rollback halted: Refusing to deploy mutable fallback tag." >&2
  exit 1
fi

# Assert strict sha256 Docker Image ID format (sha256:<64 hex chars>)
if [[ ! "$EXPECTED_IMAGE_ID" =~ ^sha256:[a-f0-9]{64}$ ]]; then
  echo "[CRITICAL ROLLBACK ERROR] Malformed baseline image ID: '$EXPECTED_IMAGE_ID'." >&2
  echo "[CRITICAL ROLLBACK ERROR] Expected format: sha256:<64 hex characters>. Rollback halted." >&2
  exit 1
fi

echo "[ROLLBACK PREFLIGHT] Target Baseline Image ID: $EXPECTED_IMAGE_ID"

# Validate that the expected image exists in the local Docker daemon before deploying
if ! docker image inspect "$EXPECTED_IMAGE_ID" >/dev/null 2>&1; then
  echo "[CRITICAL ROLLBACK ERROR] Baseline image '$EXPECTED_IMAGE_ID' is not available in local Docker daemon!" >&2
  echo "[CRITICAL ROLLBACK ERROR] Rollback halted: Target image must be present on host before container recreation." >&2
  exit 1
fi
echo "[ROLLBACK PREFLIGHT] Verified: Baseline image is present locally."

# ------------------------------------------------------------------------------
# STEP 2: Deploy Baseline Artifact via Docker Compose Override (SEC-04 & SEC-06)
# ------------------------------------------------------------------------------
ENV_FILE="$COMPOSE_DIR/.env.staging"
if [ ! -f "$ENV_FILE" ]; then
  echo "[CRITICAL ROLLBACK ERROR] Staging environment file '$ENV_FILE' missing!" >&2
  exit 1
fi

# Configuration consistency invariant (SEC-06):
# Define unified Docker Compose command targeting the exact rollback composition
# for deployment, health check, and database compatibility checks.
export STAGING_ROLLBACK_IMAGE="$EXPECTED_IMAGE_ID"
COMPOSE_BASE_CMD=(docker compose --env-file "$ENV_FILE" -f "$COMPOSE_DIR/docker-compose.staging.yml" -f "$COMPOSE_DIR/docker-compose.staging.rollback.yml")

echo "[ROLLBACK DEPLOY] Recreating staging_web container with baseline image..."
"${COMPOSE_BASE_CMD[@]}" up -d --no-deps --force-recreate staging_web

# ------------------------------------------------------------------------------
# STEP 3: Cryptographic & Immutable Image ID Assertion (SEC-01)
# ------------------------------------------------------------------------------
ACTUAL_CONTAINER_IMAGE_ID=$(docker inspect --format='{{.Image}}' edclipse_staging_web 2>/dev/null || echo "")

echo "[ROLLBACK VERIFICATION] Expected Image ID: $EXPECTED_IMAGE_ID"
echo "[ROLLBACK VERIFICATION] Actual Container Image: $ACTUAL_CONTAINER_IMAGE_ID"

if [ "$ACTUAL_CONTAINER_IMAGE_ID" != "$EXPECTED_IMAGE_ID" ]; then
  echo "[CRITICAL ROLLBACK ERROR] Image ID mismatch! Container runs '$ACTUAL_CONTAINER_IMAGE_ID', expected '$EXPECTED_IMAGE_ID'." >&2
  echo "[CRITICAL ROLLBACK ERROR] Rollback verification failed closed!" >&2
  exit 1
fi
echo "[ROLLBACK VERIFICATION] Image ID match confirmed (100% Immutable Match)."

# ------------------------------------------------------------------------------
# STEP 4: Monotonic Healthcheck Recovery Verification (PART B & SEC-06)
# ------------------------------------------------------------------------------
echo "[ROLLBACK HEALTH] Polling restored staging_web baseline healthcheck endpoint..."
TIMEOUT_SEC=45
POLL_INTERVAL=0.5
HEALTHY=false
LOOP_START=$(date +%s)

while true; do
  NOW=$(date +%s)
  ELAPSED=$((NOW - LOOP_START))

  # Probe internal healthcheck targeting the exact restored container
  if "${COMPOSE_BASE_CMD[@]}" exec -T staging_web wget -qO- http://127.0.0.1:3000/api/health > /dev/null 2>&1; then
    # Double-check that running container image was not mutated during startup
    CURRENT_RUNNING_IMAGE=$(docker inspect --format='{{.Image}}' edclipse_staging_web 2>/dev/null || echo "")
    if [ "$CURRENT_RUNNING_IMAGE" = "$EXPECTED_IMAGE_ID" ]; then
      HEALTHY=true
      break
    fi
  fi

  if [ "$ELAPSED" -ge "$TIMEOUT_SEC" ]; then
    break
  fi

  sleep "$POLL_INTERVAL"
done

if [ "$HEALTHY" != true ]; then
  echo "[CRITICAL ROLLBACK ERROR] Rollback healthcheck timed out after ${ELAPSED}s (limit: ${TIMEOUT_SEC}s)!" >&2
  exit 1
fi

# ------------------------------------------------------------------------------
# STEP 5: Database Schema & Migration Compatibility Verification (SEC-06)
# ------------------------------------------------------------------------------
# Database checks must execute inside the restored baseline container environment
echo "[ROLLBACK DB] Verifying staging database schema compatibility via baseline container..."
if ! "${COMPOSE_BASE_CMD[@]}" run --rm staging_web npx prisma migrate status; then
  echo "[CRITICAL ROLLBACK ERROR] Database migration compatibility check failed on baseline container!" >&2
  exit 1
fi

# ------------------------------------------------------------------------------
# STEP 6: Empirical Duration Recording (Only On Verified Success)
# ------------------------------------------------------------------------------
END_TIME_MS=$(date +%s%3N 2>/dev/null || echo "$(( $(date +%s) * 1000 ))")
DURATION_MS=$((END_TIME_MS - START_TIME_MS))
DURATION_SEC=$(awk "BEGIN {printf \"%.3f\", $DURATION_MS / 1000}" 2>/dev/null || echo "$((DURATION_MS / 1000))")

echo "=== STAGING IMMUTABLE ROLLBACK COMPLETE (100% VERIFIED) ==="
echo "[EVIDENCE] Measured Empirical Rollback Duration: ${DURATION_SEC}s (${DURATION_MS} ms)"
