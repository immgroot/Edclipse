#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE — STAGING IMMUTABLE ROLLBACK EXECUTION SCRIPT
# Reverts staging web container to an immutable baseline image and verifies health.
# Governance: Master Rules 17 & 18 (Founder Directives 75, 76A, 76B - SEC-01 & SEC-02)
# ==============================================================================
set -euo pipefail

COMPOSE_DIR="/opt/edclipse-staging"
cd "$COMPOSE_DIR"

echo "=== INITIATING STAGING IMMUTABLE ROLLBACK PROCEDURE ==="
START_TIME_MS=$(date +%s%3N)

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
# STEP 2: Deploy Baseline Artifact via Docker Compose Override (SEC-04)
# ------------------------------------------------------------------------------
ENV_FILE="$COMPOSE_DIR/.env.staging"
if [ ! -f "$ENV_FILE" ]; then
  echo "[CRITICAL ROLLBACK ERROR] Staging environment file '$ENV_FILE' missing!" >&2
  exit 1
fi

echo "[ROLLBACK DEPLOY] Recreating staging_web container with baseline image..."
STAGING_ROLLBACK_IMAGE="$EXPECTED_IMAGE_ID" docker compose \
  --env-file "$ENV_FILE" \
  -f "$COMPOSE_DIR/docker-compose.staging.yml" \
  -f "$COMPOSE_DIR/docker-compose.staging.rollback.yml" \
  up -d --no-deps --force-recreate staging_web

# ------------------------------------------------------------------------------
# STEP 3: Cryptographic & Immutable Image ID Assertion (SEC-01)
# ------------------------------------------------------------------------------
ACTUAL_CONTAINER_IMAGE_ID=$(docker inspect --format='{{.Image}}' edclipse_staging_web)

echo "[ROLLBACK VERIFICATION] Expected Image ID: $EXPECTED_IMAGE_ID"
echo "[ROLLBACK VERIFICATION] Actual Container Image: $ACTUAL_CONTAINER_IMAGE_ID"

if [ "$ACTUAL_CONTAINER_IMAGE_ID" != "$EXPECTED_IMAGE_ID" ]; then
  echo "[CRITICAL ROLLBACK ERROR] Image ID mismatch! Container runs '$ACTUAL_CONTAINER_IMAGE_ID', expected '$EXPECTED_IMAGE_ID'." >&2
  echo "[CRITICAL ROLLBACK ERROR] Rollback verification failed closed!" >&2
  exit 1
fi
echo "[ROLLBACK VERIFICATION] Image ID match confirmed (100% Immutable Match)."

# ------------------------------------------------------------------------------
# STEP 4: Monotonic Healthcheck Recovery Verification (PART B)
# ------------------------------------------------------------------------------
echo "[ROLLBACK HEALTH] Polling staging_web healthcheck endpoint..."
TIMEOUT_SEC=45
POLL_INTERVAL=0.5
HEALTHY=false
LOOP_START=$(date +%s)

while true; do
  NOW=$(date +%s)
  ELAPSED=$((NOW - LOOP_START))

  # Probe internal healthcheck
  if docker compose --env-file "$ENV_FILE" -f "$COMPOSE_DIR/docker-compose.staging.yml" exec -T staging_web wget -qO- http://127.0.0.1:3000/api/health > /dev/null 2>&1; then
    HEALTHY=true
    break
  fi

  if [ "$ELAPSED" -ge "$TIMEOUT_SEC" ]; then
    break
  fi

  sleep "$POLL_INTERVAL"
done

END_TIME_MS=$(date +%s%3N)
DURATION_MS=$((END_TIME_MS - START_TIME_MS))
DURATION_SEC=$(awk "BEGIN {printf \"%.3f\", $DURATION_MS / 1000}")

if [ "$HEALTHY" = true ]; then
  echo "=== ROLLBACK HEALTH VERIFIED ==="
  echo "[EVIDENCE] Measured Empirical Rollback Duration: ${DURATION_SEC}s (${DURATION_MS} ms)"
else
  echo "[CRITICAL ROLLBACK ERROR] Rollback healthcheck timed out after ${ELAPSED}s (limit: ${TIMEOUT_SEC}s)!" >&2
  exit 1
fi

# ------------------------------------------------------------------------------
# STEP 5: Database Schema & Migration Compatibility Verification
# ------------------------------------------------------------------------------
echo "[ROLLBACK DB] Verifying staging database schema compatibility..."
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_DIR/docker-compose.staging.yml" run --rm staging_web npx prisma migrate status

echo "=== STAGING IMMUTABLE ROLLBACK COMPLETE (100% VERIFIED) ==="
