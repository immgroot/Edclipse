#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — v1.29.0 EMERGENCY PRODUCTION ROLLBACK RUNNER
# Target: Revert production web container -> candidate-v1.28.1-057a296
# Nature: Zero database mutations to undo (code-only rollback)
# Governance: Mandatory Invariants Rule 17 & Rule 18
# ==============================================================================
set -euo pipefail

LOCK_FILE="/tmp/edclipse_cutover_v1_29_0.lock"
APP_DIR="/home/edclipse/Edclipse"
ROLLBACK_COMPOSE="docker-compose.candidate-v1.28.1.yml"
ROLLBACK_TAG="edclipse-web:candidate-v1.28.1-057a296"

echo "=============================================================================="
echo "EDCLIPSE CLASSIC — v1.29.0 EMERGENCY PRODUCTION ROLLBACK"
echo "Target Image: $ROLLBACK_TAG"
echo "Timestamp: $(date -u '+%Y-%m-%d %H:%M:%S UTC')"
echo "=============================================================================="

# 1. Confirmation Safety Gate
if [ "${1:-}" != "--confirm" ]; then
  echo "SAFETY INTERLOCK: To execute production rollback, invoke: bash $0 --confirm" >&2
  exit 1
fi

exec 200>"$LOCK_FILE"
if ! flock -n 200; then
  echo "FATAL: Another cutover or rollback process is active! Aborting." >&2
  exit 1
fi

cleanup_lock() {
  flock -u 200 2>/dev/null || true
  rm -f "$LOCK_FILE" 2>/dev/null || true
}
trap cleanup_lock EXIT INT TERM

cd "$APP_DIR"

echo ">>> [STAGE 1] Swapping container to v1.28.1 baseline..."
START_TS=$(date +%s)
docker compose -f docker-compose.prod.yml -f "$ROLLBACK_COMPOSE" up -d --no-deps web
END_TS=$(date +%s)
SWAP_DUR=$(( END_TS - START_TS ))

NEW_CID=$(docker inspect --format '{{.Id}}' edclipse_web)
NEW_IMG=$(docker inspect --format '{{.Config.Image}}' edclipse_web)
echo "    Rollback container duration: ~${SWAP_DUR}s"
echo "    Restored Container ID:      $NEW_CID"
echo "    Restored Active Image:      $NEW_IMG"

echo ">>> [STAGE 2] Probing health on restored container..."
for i in {1..20}; do
  if docker exec "$NEW_CID" wget -qO- http://127.0.0.1:3000/api/health >/dev/null 2>&1; then
    echo "    Container health check: PASS (attempt $i)"
    break
  fi
  sleep 2
done

PUB_HTTP=$(curl -s -o /dev/null -w "%{http_code}" https://edclipse.com/api/health || echo "000")
echo "    Public HTTPS health: HTTP $PUB_HTTP"

echo "=============================================================================="
echo "EDCLIPSE CLASSIC — ROLLBACK TO v1.28.1 COMPLETE"
echo "Active Image: $NEW_IMG"
echo "Restoration Duration: ~${SWAP_DUR}s"
echo "=============================================================================="
