#!/bin/bash
# ==============================================================================
# EDCLIPSE CLASSIC — v1.26.0 PRODUCTION CUTOVER RUNNER
# Target Candidate Image: edclipse-web:candidate-v1.26.0-0f18ae0
# Rollback Image: edclipse-web:candidate-7ee0ff2 (v1.25.0, ID: e9210c1cdc70)
# Governance: Mandatory Invariant Rule 18 (Founder Release Gate)
# ==============================================================================

set -eo pipefail

CANDIDATE_OVERRIDE="docker-compose.candidate-v1.26.yml"
ROLLBACK_OVERRIDE="docker-compose.candidate-ui.yml"
BASE_COMPOSE="docker-compose.prod.yml"

cd /home/edclipse/Edclipse

echo "=============================================================================="
echo "EDCLIPSE CLASSIC — v1.26.0 PRODUCTION CUTOVER INITIALIZATION"
echo "Timestamp: $(date -u '+%Y-%m-%d %H:%M:%S UTC')"
echo "=============================================================================="

# Preflight: Verify Compose files exist
if [ ! -f "$BASE_COMPOSE" ] || [ ! -f "$CANDIDATE_OVERRIDE" ] || [ ! -f "$ROLLBACK_OVERRIDE" ]; then
  echo "FATAL: One or more required Compose files missing from current working directory!"
  exit 1
fi

# Step 1: Pre-cutover sanity check
echo ">>> [STEP 1] Pre-Cutover Baseline Verification..."
OLD_CID=$(docker inspect --format '{{.Id}}' edclipse_web 2>/dev/null || true)
OLD_IMG=$(docker inspect --format '{{.Image}}' edclipse_web 2>/dev/null || true)
echo "    Active Live Container ID: ${OLD_CID:-NONE}"
echo "    Active Live Image ID:     ${OLD_IMG:-NONE}"

PRE_HEALTH=$(curl -s -o /dev/null -w "%{http_code}" https://edclipse.com/api/health || true)
if [ "$PRE_HEALTH" != "200" ]; then
  echo "FATAL: Pre-cutover public health check failed with HTTP $PRE_HEALTH! Aborting."
  exit 1
fi
echo "    Public HTTPS baseline health check: PASS (HTTP 200)"

# Verify username column exists in production database before cutting over web container
DB_COL_COUNT=$(docker exec edclipse_postgres psql -U edclipse_admin -d edclipse_prod -tAc "SELECT COUNT(*) FROM information_schema.columns WHERE table_name = 'User' AND column_name = 'username';" || echo "0")
if [ "$DB_COL_COUNT" != "1" ]; then
  echo "FATAL: Database schema expansion missing! 'User.username' column does not exist. Aborting cutover."
  exit 1
fi
echo "    Database schema expansion prerequisite: PASS ('User.username' exists)"

# Step 2: Cutover via deterministic Compose override
echo ">>> [STEP 2] Executing Compose Cutover to v1.26.0 Candidate Image..."
START_TS=$(date +%s)
docker compose -f "$BASE_COMPOSE" -f "$CANDIDATE_OVERRIDE" up -d --no-deps web
END_TS=$(date +%s)
SWITCH_DOWNTIME=$(( END_TS - START_TS ))
echo "    Switchover execution time: ~${SWITCH_DOWNTIME}s"

NEW_CID=$(docker inspect --format '{{.Id}}' edclipse_web)
NEW_IMG=$(docker inspect --format '{{.Image}}' edclipse_web)
echo "    New Container ID: $NEW_CID"
echo "    New Image ID:     $NEW_IMG"

# Step 3: Verification
echo ">>> [STEP 3] Container-Native & Public Health Verification..."
HEALTH_PASSED=false
for i in {1..12}; do
  if docker exec "$NEW_CID" wget -qO- http://127.0.0.1:3000/api/health >/dev/null 2>&1; then
    echo "    Container-native healthcheck: PASS (Attempt $i)"
    HEALTH_PASSED=true
    break
  fi
  sleep 2
done

if [ "$HEALTH_PASSED" != "true" ]; then
  echo "FATAL: Container-native healthcheck failed! Reverting to v1.25.0..."
  docker compose -f "$BASE_COMPOSE" -f "$ROLLBACK_OVERRIDE" up -d --no-deps web
  exit 1
fi

PUB_HEALTH=$(curl -s -o /dev/null -w "%{http_code}" https://edclipse.com/api/health || true)
if [ "$PUB_HEALTH" != "200" ]; then
  echo "FATAL: Public health check failed with HTTP $PUB_HEALTH! Reverting to v1.25.0..."
  docker compose -f "$BASE_COMPOSE" -f "$ROLLBACK_OVERRIDE" up -d --no-deps web
  exit 1
fi
echo "    Public HTTPS healthcheck: PASS (HTTP 200)"

echo "=============================================================================="
echo "v1.26.0 PRODUCTION CUTOVER SUCCESSFUL"
echo "Active Image: $NEW_IMG"
echo "Active Container: $NEW_CID"
echo "Measured Switchover Time: ~${SWITCH_DOWNTIME}s"
echo "Timestamp: $(date -u '+%Y-%m-%d %H:%M:%S UTC')"
echo "=============================================================================="
