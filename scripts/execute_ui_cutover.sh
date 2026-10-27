#!/bin/bash
# ==============================================================================
# EDCLIPSE CLASSIC — PRODUCTION UI CUTOVER RUNNER (Commit 7ee0ff2)
# Target Candidate Image: edclipse-web:candidate-7ee0ff2 (ID: e9210c1cdc70)
# Preserved Rollback: edclipse-web:rollback-pre-ui-hardening-8f60d05 (ID: 7ba5e7cad365)
# Governance: Mandatory Invariant Rule 18 (Founder Release Gate)
# ==============================================================================

set -eo pipefail

CANDIDATE_OVERRIDE="docker-compose.candidate-ui.yml"
ROLLBACK_OVERRIDE="docker-compose.rollback-ui.yml"
BASE_COMPOSE="docker-compose.prod.yml"
EXPECTED_CANDIDATE_IMG_ID="sha256:e9210c1cdc70998a81a506873c315c585356a178af7694d62fc3d77fc8cc09b8"
EXPECTED_ROLLBACK_IMG_ID="sha256:7ba5e7cad3658ece34c03bcd897437b29a1f2ade2edc3cbe89cfdc44eb7c5d30"

cd /home/edclipse/Edclipse

echo "=============================================================================="
echo "EDCLIPSE CLASSIC — PRODUCTION UI CUTOVER INITIALIZATION"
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

# Step 2: Cutover via deterministic Compose override
echo ">>> [STEP 2] Executing Compose Cutover to Candidate Image..."
START_TS=$(date +%s)
docker compose -f "$BASE_COMPOSE" -f "$CANDIDATE_OVERRIDE" up -d --no-deps web
END_TS=$(date +%s)
SWITCH_DOWNTIME=$(( END_TS - START_TS ))
echo "    Switchover execution time: ~${SWITCH_DOWNTIME}s"

NEW_CID=$(docker inspect --format '{{.Id}}' edclipse_web)
NEW_IMG=$(docker inspect --format '{{.Image}}' edclipse_web)
echo "    New Container ID: $NEW_CID"
echo "    New Image ID:     $NEW_IMG"

if [ "$NEW_IMG" != "$EXPECTED_CANDIDATE_IMG_ID" ]; then
  echo "FATAL: New container is not running expected candidate image ID! Reverting..."
  docker compose -f "$BASE_COMPOSE" -f "$ROLLBACK_OVERRIDE" up -d --no-deps web
  exit 1
fi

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
  echo "FATAL: Container-native healthcheck failed! Reverting..."
  docker compose -f "$BASE_COMPOSE" -f "$ROLLBACK_OVERRIDE" up -d --no-deps web
  exit 1
fi

PUB_HEALTH=$(curl -s -o /dev/null -w "%{http_code}" https://edclipse.com/api/health || true)
if [ "$PUB_HEALTH" != "200" ]; then
  echo "FATAL: Public health check failed with HTTP $PUB_HEALTH! Reverting..."
  docker compose -f "$BASE_COMPOSE" -f "$ROLLBACK_OVERRIDE" up -d --no-deps web
  exit 1
fi
echo "    Public HTTPS healthcheck: PASS (HTTP 200)"

echo "=============================================================================="
echo "PRODUCTION UI CUTOVER SUCCESSFUL"
echo "Active Image: edclipse-web:candidate-7ee0ff2 ($NEW_IMG)"
echo "Active Container: $NEW_CID"
echo "Measured Switchover Time: ~${SWITCH_DOWNTIME}s"
echo "Timestamp: $(date -u '+%Y-%m-%d %H:%M:%S UTC')"
echo "=============================================================================="
