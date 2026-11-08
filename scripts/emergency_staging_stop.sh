#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE — EMERGENCY STAGING SHUTDOWN SCRIPT
# Purpose: Instantly halts all staging containers on shared Contabo VPS without touching production
# Target Host: Contabo Cloud VPS 169.58.74.10
# Governance: Master Rules 17 & 18 (Founder Directive 78G)
# ==============================================================================

set -euo pipefail

echo "=== EMERGENCY STAGING SHUTDOWN TRIGGERED ==="
echo "Targeting project 'edclipse-staging' containers only..."

if docker ps -q --filter "name=edclipse_staging" | grep -q .; then
  docker stop edclipse_staging_web edclipse_staging_postgres 2>/dev/null || true
  echo "Staging containers halted."
else
  echo "No active staging containers found running."
fi

# Optional Compose command if config exists
if [ -f /home/edclipse/staging/docker-compose.staging.yml ]; then
  docker compose -p edclipse-staging -f /home/edclipse/staging/docker-compose.staging.yml stop || true
fi

echo "=== VERIFYING PRODUCTION CONTAINER STATUS ==="
docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}" | grep -E "edclipse_web|edclipse_postgres|edclipse_caddy"

echo "=== RESOURCE USAGE POST-SHUTDOWN ==="
free -m
