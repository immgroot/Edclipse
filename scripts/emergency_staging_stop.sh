#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE — EMERGENCY STAGING SHUTDOWN SCRIPT
# Purpose: Immediately halts all staging containers on shared Contabo VPS
# with strict project targeting, protecting production services.
# Target Host: Contabo Cloud VPS 169.58.74.10
# Governance: Master Rules 17 & 18 (Founder Directives 78G & 78G.1)
# ==============================================================================

set -euo pipefail

COMPOSE_PROJECT="edclipse-staging"
STAGING_DIR="${STAGING_COMPOSE_DIR:-/home/edclipse/staging}"
STAGING_COMPOSE_FILE="$STAGING_DIR/docker-compose.staging.yml"

echo "=== EMERGENCY STAGING SHUTDOWN TRIGGERED ==="
echo "Targeting project '$COMPOSE_PROJECT' containers only..."

START_TIME=$(date +%s%N)
STOPPED_COUNT=0

# 1. Primary stop: targeted docker compose command if configuration exists
if [ -f "$STAGING_COMPOSE_FILE" ]; then
  echo "[SHUTDOWN] Executing 'docker compose stop' for project '$COMPOSE_PROJECT'..."
  docker compose -p "$COMPOSE_PROJECT" -f "$STAGING_COMPOSE_FILE" stop || {
    echo "WARNING: Docker compose stop reported non-zero status; proceeding to direct container targeting." >&2
  }
fi

# 2. Defensive sweep: query and halt any remaining containers labeled with this project
STAGING_CONTAINER_IDS=$(docker ps -q --filter "label=com.docker.compose.project=$COMPOSE_PROJECT" 2>/dev/null || true)

if [ -n "$STAGING_CONTAINER_IDS" ]; then
  echo "[SHUTDOWN] Halting running containers labeled for project '$COMPOSE_PROJECT'..."
  # shellcheck disable=SC2086
  docker stop $STAGING_CONTAINER_IDS
  STOPPED_COUNT=$(echo "$STAGING_CONTAINER_IDS" | wc -w)
else
  # Check known container names as fallback
  for cname in edclipse_staging_web edclipse_staging_postgres edclipse_staging_migrate; do
    if docker ps -q --filter "name=^/${cname}$" | grep -q .; then
      echo "[SHUTDOWN] Stopping lingering container '$cname'..."
      docker stop "$cname" || true
      STOPPED_COUNT=$(( STOPPED_COUNT + 1 ))
    fi
  done
fi

END_TIME=$(date +%s%N)
ELAPSED_MS=$(( (END_TIME - START_TIME) / 1000000 ))
echo "[SHUTDOWN COMPLETED] Halted $STOPPED_COUNT container(s) in ${ELAPSED_MS} ms."

# 3. Verify zero staging containers remain running
REMAINING_STAGING=$(docker ps -q --filter "label=com.docker.compose.project=$COMPOSE_PROJECT" 2>/dev/null || true)
if [ -n "$REMAINING_STAGING" ]; then
  echo "FATAL: One or more staging containers failed to stop!" >&2
  docker ps --filter "label=com.docker.compose.project=$COMPOSE_PROJECT"
  exit 1
fi
echo "[VERIFIED] Zero staging containers running on host."

# 4. Mandatory Production Health Verification
echo "=== PRODUCTION HEALTH INVARIANT CHECK ==="
PROD_RUNNING=$(docker ps --format "{{.Names}}" | grep -E "^(edclipse_web|edclipse_postgres|edclipse_caddy)$" | wc -l)
if [ "$PROD_RUNNING" -ne 3 ]; then
  echo "CRITICAL ALERT: Production containers are NOT fully running! Found $PROD_RUNNING/3 running." >&2
  docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"
  exit 2
fi

echo "[VERIFIED] All 3 production containers healthy and running undisturbed:"
docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}" | grep -E "edclipse_web|edclipse_postgres|edclipse_caddy"

echo "=== RESOURCE USAGE POST-SHUTDOWN ==="
free -m
echo "=== EMERGENCY STOP COMPLETED CLEANLY ==="
