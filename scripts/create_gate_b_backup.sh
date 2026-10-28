#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — GATE B PRE-MIGRATION BACKUP RUNNER
# Target: Production database edclipse_prod
# Governance: Mandatory Invariants Rule 17 & Rule 18 (Founder Release Gate B)
# ==============================================================================
set -euo pipefail

BACKUP_DIR="/home/edclipse/backups"
mkdir -p "$BACKUP_DIR"

TIMESTAMP=$(date -u +%Y%m%d_%H%M%S)
BACKUP_FILE="$BACKUP_DIR/edclipse_prod_pre_gate_b_${TIMESTAMP}.dump"
SHA_FILE="${BACKUP_FILE}.sha256"
TOC_FILE="${BACKUP_FILE}.toc"

echo "=============================================================================="
echo "EDCLIPSE CLASSIC — GATE B PRODUCTION DATABASE BACKUP"
echo "Timestamp: $(date -u '+%Y-%m-%d %H:%M:%S UTC')"
echo "Target Backup Path: $BACKUP_FILE"
echo "=============================================================================="

# Preflight: Check PostgreSQL container is healthy
PG_STATUS=$(docker inspect --format '{{.State.Health.Status}}' edclipse_postgres 2>/dev/null || echo "not_healthy")
if [ "$PG_STATUS" != "healthy" ]; then
  echo "FATAL: edclipse_postgres container health status is '$PG_STATUS' (expected 'healthy')! Aborting." >&2
  exit 1
fi

# 1. Capture WAL LSN and database metadata before dump
WAL_BEFORE=$(docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -A -c "SELECT pg_current_wal_lsn();")
TX_COMMITS=$(docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -A -c "SELECT xact_commit FROM pg_stat_database WHERE datname = 'edclipse_prod';")
echo ">>> [STEP 1] Database Baseline:"
echo "    PostgreSQL WAL LSN before: $WAL_BEFORE"
echo "    Committed Transactions:    $TX_COMMITS"

# 2. Execute pg_dump (custom-format, compressed, transaction-consistent)
echo ">>> [STEP 2] Executing pg_dump -Fc..."
docker exec edclipse_postgres pg_dump -U edclipse_admin -d edclipse_prod -Fc > "$BACKUP_FILE"
chmod 600 "$BACKUP_FILE"

# 3. Capture WAL LSN after dump
WAL_AFTER=$(docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -A -c "SELECT pg_current_wal_lsn();")
echo ">>> [STEP 3] Dump Complete:"
echo "    PostgreSQL WAL LSN after:  $WAL_AFTER"

# 4. Validate file size (must be >= 450 KB)
SIZE=$(stat -c%s "$BACKUP_FILE")
echo ">>> [STEP 4] Size Validation:"
echo "    Backup size in bytes: $SIZE"
if [ "$SIZE" -lt 450000 ]; then
  echo "FATAL: Backup size ($SIZE bytes) is below expected threshold (450,000 bytes)!" >&2
  exit 1
fi
echo "    File size check: PASS (>= 450 KB)"

# 5. Validate PostgreSQL custom format magic header (PGDMP)
MAGIC=$(head -c 5 "$BACKUP_FILE")
if [ "$MAGIC" != "PGDMP" ]; then
  echo "FATAL: Invalid backup format (expected PGDMP, got '$MAGIC')!" >&2
  exit 1
fi
echo "    Magic header check: PASS (PGDMP)"

# 6. Validate TOC readability with pg_restore
echo ">>> [STEP 5] Validating archive TOC readability..."
docker exec -i edclipse_postgres pg_restore -l < "$BACKUP_FILE" > "$TOC_FILE"
TOC_ITEMS=$(grep -v '^;' "$TOC_FILE" | wc -l)
TOTAL_TOC=$(wc -l < "$TOC_FILE")
echo "    Archive TOC entries: $TOTAL_TOC total, $TOC_ITEMS active data/schema items"
if [ "$TOC_ITEMS" -lt 600 ]; then
  echo "FATAL: TOC item count ($TOC_ITEMS) is below expected threshold (600)!" >&2
  exit 1
fi
echo "    TOC validation: PASS (archive readable without errors)"

# 7. Compute SHA-256 checksum
SHA256=$(sha256sum "$BACKUP_FILE" | awk '{print $1}')
echo "$SHA256  $(basename "$BACKUP_FILE")" > "$SHA_FILE"
echo ">>> [STEP 6] Cryptographic Checksum:"
echo "    SHA-256: $SHA256"

# 8. Confirm Gate A backup preservation
GATE_A_DUMP="/home/edclipse/backups/edclipse_prod_pre_v1_26_0_gate_a_20261027_231512.dump"
if [ ! -f "$GATE_A_DUMP" ]; then
  echo "FATAL: Gate A backup file missing! Preservation check failed." >&2
  exit 1
fi
echo ">>> [STEP 7] Preservation Checks:"
echo "    Gate A Backup Archive: Preserved ($GATE_A_DUMP)"

# 9. Verify available disk space
DISK_AVAIL=$(df -BG / | awk 'NR==2 {print $4}')
echo "    Disk Available:        $DISK_AVAIL"

echo "=============================================================================="
echo "GATE B PRE-MIGRATION BACKUP SUCCESSFULLY CREATED & VERIFIED"
echo "Archive: $BACKUP_FILE"
echo "SHA-256: $SHA256"
echo "=============================================================================="
