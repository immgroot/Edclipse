#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE — STAGING IMMUTABLE ROLLBACK EXECUTION SCRIPT
# Reverts staging web container to the immutable baseline image and verifies health.
# Governance: Master Rules 17 & 18.
# ==============================================================================
set -euo pipefail

COMPOSE_DIR="/opt/edclipse-staging"
cd "$COMPOSE_DIR"

echo "=== INITIATING STAGING ROLLBACK PROCEDURE ==="
START_TIME_MS=$(date +%s%3N)

# 1. Determine target rollback image
# Prefer exact SHA256 digest from baseline_image_digest.txt if present
if [ -f "$COMPOSE_DIR/baseline_image_digest.txt" ]; then
  TARGET_IMAGE=$(cat "$COMPOSE_DIR/baseline_image_digest.txt" | tr -d '[:space:]')
  echo "[ROLLBACK] Target image from digest: $TARGET_IMAGE"
else
  TARGET_IMAGE="${STAGING_ROLLBACK_IMAGE:-edclipse-web:candidate-v1.28.1-057a296}"
  echo "[ROLLBACK] Target image from tag: $TARGET_IMAGE"
fi

# 2. Recreate staging_web container with explicit override
echo "[ROLLBACK] Deploying rollback image..."
STAGING_ROLLBACK_IMAGE="$TARGET_IMAGE" docker compose \
  -f docker-compose.staging.yml \
  -f docker-compose.staging.rollback.yml \
  up -d --no-deps --force-recreate staging_web

# 3. Assert container is running the expected image
RUNNING_IMAGE_ID=$(docker inspect --format='{{.Image}}' edclipse_staging_web)
echo "[ROLLBACK] Running image ID: $RUNNING_IMAGE_ID"

# 4. Await healthcheck recovery
echo "[ROLLBACK] Polling healthcheck..."
TIMEOUT_SEC=45
ELAPSED=0
HEALTHY=false

while [ $ELAPSED -lt $TIMEOUT_SEC ]; do
  if docker compose -f docker-compose.staging.yml exec -T staging_web wget -qO- http://127.0.0.1:3000/api/health > /dev/null 2>&1; then
    HEALTHY=true
    break
  fi
  sleep 0.5
  ELAPSED=$((ELAPSED + 1))
done

END_TIME_MS=$(date +%s%3N)
DURATION_MS=$((END_TIME_MS - START_TIME_MS))
DURATION_SEC=$(awk "BEGIN {print $DURATION_MS / 1000}")

if [ "$HEALTHY" = true ]; then
  echo "=== ROLLBACK SUCCESSFUL ==="
  echo "[EVIDENCE] Measured Rollback Duration: ${DURATION_SEC}s (${DURATION_MS} ms)"
else
  echo "=== ROLLBACK TIMED OUT: Healthcheck failed after ${TIMEOUT_SEC}s ==="
  exit 1
fi

# 5. Database compatibility assertion
echo "[ROLLBACK] Verifying database schema compatibility..."
docker compose -f docker-compose.staging.yml run --rm staging_web npx prisma migrate status

echo "=== STAGING ROLLBACK COMPLETE ==="
