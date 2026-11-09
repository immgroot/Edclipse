#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — v1.29.0 EMERGENCY PRODUCTION ROLLBACK RUNNER
# Target: Revert production web container -> candidate-v1.28.1-057a296
# Nature: Zero database mutations to undo (code-only rollback)
# Invariant: NEVER restore database snapshots during routine web rollback.
# Governance: Mandatory Invariants Rule 17 & Rule 18
# ==============================================================================
set -euo pipefail

LOCK_FILE="/tmp/edclipse_cutover_v1_29_0.lock"
APP_DIR="/home/edclipse/Edclipse"
ROLLBACK_COMPOSE="docker-compose.candidate-v1.28.1.yml"
ROLLBACK_TAG="edclipse-web:candidate-v1.28.1-057a296"
EXPECTED_ROLLBACK_DIGEST="sha256:7b42c8256f90815b2283058fa9956e94fb57e7da71d22ca65e04a2236d008816"

echo "=============================================================================="
echo "EDCLIPSE CLASSIC — v1.29.0 EMERGENCY PRODUCTION ROLLBACK"
echo "Target Image:    $ROLLBACK_TAG"
echo "Expected Digest: $EXPECTED_ROLLBACK_DIGEST"
echo "Timestamp:       $(date -u '+%Y-%m-%d %H:%M:%S UTC')"
echo "=============================================================================="

# 1. Confirmation Safety Gate
if [ "${1:-}" != "--confirm" ]; then
  echo "==============================================================================" >&2
  echo "SAFETY INTERLOCK: This operation will revert production web to v1.28.1 baseline." >&2
  echo "To proceed with founder authorization, you must explicitly invoke:" >&2
  echo "  bash $0 --confirm" >&2
  echo "==============================================================================" >&2
  exit 1
fi

# 2. File Lock Acquisition (Mutual Exclusion)
exec 200>"$LOCK_FILE"
if ! flock -n 200; then
  echo "FATAL: Another cutover or rollback process is currently active! Aborting." >&2
  exit 1
fi

cleanup_lock() {
  flock -u 200 2>/dev/null || true
  rm -f "$LOCK_FILE" 2>/dev/null || true
}
trap cleanup_lock EXIT INT TERM

cd "$APP_DIR"

# 3. Pre-Rollback Image Integrity Check
echo ">>> [STAGE 1] Verifying Rollback Target Image..."
if ! docker image inspect "$ROLLBACK_TAG" >/dev/null 2>&1; then
  echo "FATAL: Rollback image '$ROLLBACK_TAG' does not exist in local Docker daemon!" >&2
  echo "OPERATOR INTERVENTION REQUIRED: Rollback image missing. Aborting." >&2
  exit 1
fi

ACTUAL_PRE_DIGEST=$(docker inspect --format '{{.Id}}' "$ROLLBACK_TAG" 2>/dev/null || echo "")
if [ "$ACTUAL_PRE_DIGEST" != "$EXPECTED_ROLLBACK_DIGEST" ]; then
  echo "FATAL: Rollback image digest mismatch!" >&2
  echo "Expected: $EXPECTED_ROLLBACK_DIGEST" >&2
  echo "Actual:   $ACTUAL_PRE_DIGEST" >&2
  echo "OPERATOR INTERVENTION REQUIRED: Image corrupted or mismatched. Aborting." >&2
  exit 1
fi
echo "    Rollback image verified: $ACTUAL_PRE_DIGEST"

# Invariant Warning Banner
echo ">>> [DATABASE INVARIANT] Zero database restoration permitted."
echo "    v1.29.0 introduced zero schema mutations; preserving live database transactions."

# 4. Container Swap to v1.28.1 Baseline
echo ">>> [STAGE 2] Recreating web container with v1.28.1 image..."
START_TS=$(date +%s)
docker compose -f docker-compose.prod.yml -f "$ROLLBACK_COMPOSE" up -d --no-deps web
END_TS=$(date +%s)
SWAP_DUR=$(( END_TS - START_TS ))

NEW_CID=$(docker inspect --format '{{.Id}}' edclipse_web)
NEW_IMG=$(docker inspect --format '{{.Config.Image}}' edclipse_web)
RESTORED_DIGEST=$(docker inspect --format '{{.Image}}' edclipse_web)

echo "    Rollback container duration: ~${SWAP_DUR}s"
echo "    Restored Container ID:       $NEW_CID"
echo "    Restored Active Image:       $NEW_IMG"
echo "    Restored Image Digest:       $RESTORED_DIGEST"

# Verify container image matches expected rollback target
if [ "$NEW_IMG" != "$ROLLBACK_TAG" ] || [ "$RESTORED_DIGEST" != "$EXPECTED_ROLLBACK_DIGEST" ]; then
  echo "CRITICAL: Restored container image or digest does not match expected rollback target!" >&2
  echo "Expected: $ROLLBACK_TAG ($EXPECTED_ROLLBACK_DIGEST)" >&2
  echo "Actual:   $NEW_IMG ($RESTORED_DIGEST)" >&2
  echo "OPERATOR INTERVENTION REQUIRED: Container image recreation failed. Rollback incomplete." >&2
  exit 1
fi

# 5. Internal Container Health Probing
echo ">>> [STAGE 3] Probing internal health on restored container..."
INTERNAL_HEALTH=false
for i in {1..20}; do
  if docker exec "$NEW_CID" wget -qO- http://127.0.0.1:3000/api/health >/dev/null 2>&1; then
    echo "    Container health check: PASS (attempt $i)"
    INTERNAL_HEALTH=true
    break
  fi
  sleep 2
done

if [ "$INTERNAL_HEALTH" != "true" ]; then
  echo "CRITICAL: Restored rollback container failed internal health checks after 20 attempts!" >&2
  echo "OPERATOR INTERVENTION REQUIRED: Container $NEW_CID is unhealthy. Rollback incomplete." >&2
  exit 1
fi

# 6. Public HTTPS Health Probe
echo ">>> [STAGE 4] Probing public HTTPS health endpoint..."
sleep 2
PUB_HTTP=$(curl -s -o /dev/null -w "%{http_code}" https://edclipse.com/api/health || echo "000")
if [ "$PUB_HTTP" != "200" ]; then
  echo "CRITICAL: Public HTTPS health check returned HTTP $PUB_HTTP (expected 200)!" >&2
  echo "OPERATOR INTERVENTION REQUIRED: Public traffic failing on rollback baseline. Rollback incomplete." >&2
  exit 1
fi
echo "    Public HTTPS health: PASS (HTTP 200)"

echo "=============================================================================="
echo "EDCLIPSE CLASSIC — ROLLBACK TO v1.28.1 COMPLETED SUCCESSFULLY"
echo "Active Image:          $NEW_IMG"
echo "Verified Digest:       $RESTORED_DIGEST"
echo "Container ID:          $NEW_CID"
echo "Internal Health:       HEALTHY"
echo "Public HTTPS:          HTTP 200 OK"
echo "Restoration Duration:  ~${SWAP_DUR}s"
echo "Timestamp:             $(date -u '+%Y-%m-%d %H:%M:%S UTC')"
echo "=============================================================================="
