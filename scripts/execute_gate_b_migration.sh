#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — GATE B PRODUCTION MIGRATION RUNNER
# Target: edclipse_prod (PostgreSQL 16.15)
# Migration: 20261028120000_add_user_username
# Governance: Mandatory Invariants Rule 17 & Rule 18 (Founder Authorized Gate B)
# ==============================================================================
set -euo pipefail

ENV_FILE="/home/edclipse/Edclipse/.env.production"
PRISMA_DIR="/home/edclipse/Edclipse/prisma"
RUNNER_IMAGE="edclipse-prisma-runner:latest"
NETWORK="edclipse_internal_net"

echo "=============================================================================="
echo "EDCLIPSE CLASSIC — GATE B PRODUCTION MIGRATION EXECUTION"
echo "Target DB: edclipse_prod (host: db:5432)"
echo "Timestamp: $(date -u '+%Y-%m-%d %H:%M:%S UTC')"
echo "=============================================================================="

# 1. Parse DATABASE_URL from .env.production safely without printing credentials
if [ ! -f "$ENV_FILE" ]; then
  echo "FATAL: Environment file not found at $ENV_FILE" >&2
  exit 1
fi

RAW_DB_URL=$(grep '^DATABASE_URL=' "$ENV_FILE" | cut -d'=' -f2-)
RAW_DB_URL="${RAW_DB_URL%\"}"
RAW_DB_URL="${RAW_DB_URL#\"}"
RAW_DB_URL="${RAW_DB_URL%\'}"
RAW_DB_URL="${RAW_DB_URL#\'}"

if [ -z "$RAW_DB_URL" ]; then
  echo "FATAL: Could not read DATABASE_URL from $ENV_FILE" >&2
  exit 1
fi

# Confirm target database name is strictly edclipse_prod
if [[ "$RAW_DB_URL" != *"/edclipse_prod"* ]]; then
  echo "FATAL: Target database in DATABASE_URL is not 'edclipse_prod'! Aborting." >&2
  exit 1
fi

# Append lock_timeout (3s) and statement_timeout (5s)
if [[ "$RAW_DB_URL" == *"?"* ]]; then
  TIMEOUT_DB_URL="${RAW_DB_URL}&options=-c%20lock_timeout%3D3000ms%20-c%20statement_timeout%3D5000ms"
else
  TIMEOUT_DB_URL="${RAW_DB_URL}?options=-c%20lock_timeout%3D3000ms%20-c%20statement_timeout%3D5000ms"
fi
echo ">>> [STEP 1] Connection Configuration:"
echo "    Target Database: edclipse_prod"
echo "    Lock Timeout:    3000ms"
echo "    Statement Timeout: 5000ms"

# 2. Check pre-execution migration status
echo ">>> [STEP 2] Pre-Execution Verification:"
CURRENT_APPLIED=$(docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -A -c \
  "SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;")
echo "    Currently applied active migrations: $CURRENT_APPLIED (Expected: 18)"
if [ "$CURRENT_APPLIED" -ne 18 ]; then
  echo "FATAL: Pre-execution migration count mismatch! Expected 18, found $CURRENT_APPLIED." >&2
  exit 1
fi

# 3. Execute prisma migrate deploy
echo ">>> [STEP 3] Executing 'npx prisma migrate deploy'..."
docker run --rm \
  -v "$PRISMA_DIR":/app/prisma \
  --network "$NETWORK" \
  -e DATABASE_URL="$TIMEOUT_DB_URL" \
  "$RUNNER_IMAGE" \
  npx prisma migrate deploy --schema /app/prisma/schema.prisma

echo "=============================================================================="
echo "PRISMA MIGRATE DEPLOY COMPLETED SUCCESSFULLY"
echo "=============================================================================="
