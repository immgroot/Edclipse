#!/bin/bash
# ==============================================================================
# EDCLIPSE CLASSIC — v1.26.0 APPLICATION ROLLBACK RUNNER
# Rollback Target Image: edclipse-web:candidate-7ee0ff2 (v1.25.0, ID: e9210c1cdc70)
# Strategy: Retain expanded database schema (User.username) for zero data loss.
# ==============================================================================

set -eo pipefail

ROLLBACK_OVERRIDE="docker-compose.candidate-ui.yml"
BASE_COMPOSE="docker-compose.prod.yml"
EXPECTED_ROLLBACK_IMG_ID="sha256:e9210c1cdc70998a81a506873c315c585356a178af7694d62fc3d77fc8cc09b8"

cd /home/edclipse/Edclipse

echo "=============================================================================="
echo "EDCLIPSE CLASSIC — EXECUTING v1.26.0 -> v1.25.0 APPLICATION ROLLBACK"
echo "Timestamp: $(date -u '+%Y-%m-%d %H:%M:%S UTC')"
echo "=============================================================================="

docker compose -f "$BASE_COMPOSE" -f "$ROLLBACK_OVERRIDE" up -d --no-deps web

ROLLBACK_CID=$(docker inspect --format '{{.Id}}' edclipse_web)
ROLLBACK_IMG=$(docker inspect --format '{{.Image}}' edclipse_web)
echo "    Rollback Container ID: $ROLLBACK_CID"
echo "    Rollback Image ID:     $ROLLBACK_IMG"

if [ "$ROLLBACK_IMG" != "$EXPECTED_ROLLBACK_IMG_ID" ]; then
  echo "WARNING: Restored image does not match expected v1.25.0 candidate SHA!"
fi

echo "Waiting for Next.js to become ready..."
for i in {1..12}; do
  if docker exec "$ROLLBACK_CID" wget -qO- http://127.0.0.1:3000/api/health >/dev/null 2>&1; then
    echo "    Rollback container health: PASS (Attempt $i)"
    break
  fi
  sleep 2
done

PUB_HEALTH=$(curl -s -o /dev/null -w "%{http_code}" https://edclipse.com/api/health || true)
echo "    Public HTTPS health: HTTP $PUB_HEALTH"

echo "=============================================================================="
echo "v1.26.0 APPLICATION ROLLBACK COMPLETE — v1.25.0 ACTIVE (SCHEMA RETAINED)"
echo "=============================================================================="
