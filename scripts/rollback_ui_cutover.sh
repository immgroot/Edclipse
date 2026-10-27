#!/bin/bash
# ==============================================================================
# EDCLIPSE CLASSIC — PRODUCTION UI ROLLBACK RUNNER
# Rollback Image: edclipse-web:rollback-pre-ui-hardening-8f60d05 (ID: 7ba5e7cad365)
# ==============================================================================

set -eo pipefail

ROLLBACK_OVERRIDE="docker-compose.rollback-ui.yml"
BASE_COMPOSE="docker-compose.prod.yml"
EXPECTED_ROLLBACK_IMG_ID="sha256:7ba5e7cad3658ece34c03bcd897437b29a1f2ade2edc3cbe89cfdc44eb7c5d30"

cd /home/edclipse/Edclipse

echo "=============================================================================="
echo "EDCLIPSE CLASSIC — EXECUTING EMERGENCY UI ROLLBACK"
echo "Timestamp: $(date -u '+%Y-%m-%d %H:%M:%S UTC')"
echo "=============================================================================="

docker compose -f "$BASE_COMPOSE" -f "$ROLLBACK_OVERRIDE" up -d --no-deps web

ROLLBACK_CID=$(docker inspect --format '{{.Id}}' edclipse_web)
ROLLBACK_IMG=$(docker inspect --format '{{.Image}}' edclipse_web)
echo "    Rollback Container ID: $ROLLBACK_CID"
echo "    Rollback Image ID:     $ROLLBACK_IMG"

if [ "$ROLLBACK_IMG" != "$EXPECTED_ROLLBACK_IMG_ID" ]; then
  echo "WARNING: Restored image does not match expected rollback SHA!"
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
echo "ROLLBACK COMPLETE"
echo "=============================================================================="
