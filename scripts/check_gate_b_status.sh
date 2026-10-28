#!/usr/bin/env bash
set -euo pipefail

ENV_FILE="/home/edclipse/Edclipse/.env.production"
PRISMA_DIR="/home/edclipse/Edclipse/prisma"
RUNNER_IMAGE="edclipse-prisma-runner:latest"
NETWORK="edclipse_internal_net"

RAW_DB_URL=$(grep '^DATABASE_URL=' "$ENV_FILE" | cut -d'=' -f2-)
RAW_DB_URL="${RAW_DB_URL%\"}"
RAW_DB_URL="${RAW_DB_URL#\"}"
RAW_DB_URL="${RAW_DB_URL%\'}"
RAW_DB_URL="${RAW_DB_URL#\'}"

# Append lock_timeout (3s) and statement_timeout (5s)
if [[ "$RAW_DB_URL" == *"?"* ]]; then
  TIMEOUT_DB_URL="${RAW_DB_URL}&options=-c%20lock_timeout%3D3000ms%20-c%20statement_timeout%3D5000ms"
else
  TIMEOUT_DB_URL="${RAW_DB_URL}?options=-c%20lock_timeout%3D3000ms%20-c%20statement_timeout%3D5000ms"
fi

echo "=== CHECKING PRISMA MIGRATION STATUS ==="
docker run --rm \
  -v "$PRISMA_DIR":/app/prisma \
  --network "$NETWORK" \
  -e DATABASE_URL="$TIMEOUT_DB_URL" \
  "$RUNNER_IMAGE" \
  npx prisma migrate status --schema /app/prisma/schema.prisma
