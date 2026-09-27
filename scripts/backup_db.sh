#!/bin/sh
# ==============================================================================
# EDCLIPSE — PRODUCTION DATABASE BACKUP SCRIPT (PostgreSQL)
# Format: Plain SQL text with GZIP compression (.sql.gz)
# Matching Restore Tool: scripts/restore_db.sh
# Target Server: OVHcloud VPS-2 (Ubuntu 24.04 / Docker Compose Stack)
# ==============================================================================

set -e

BACKUP_DIR="${BACKUP_DIR:-/var/backups/edclipse_db}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_FILE="${BACKUP_DIR}/edclipse_prod_${TIMESTAMP}.sql.gz"

# Database connection credentials (from environment or defaults)
DB_USER="${POSTGRES_USER:-edclipse_admin}"
DB_NAME="${POSTGRES_DB:-edclipse_prod}"
DB_HOST="${POSTGRES_HOST:-localhost}"
DB_PORT="${POSTGRES_PORT:-5432}"

if [ -z "${POSTGRES_PASSWORD}" ]; then
  echo "Error: POSTGRES_PASSWORD environment variable is required."
  exit 1
fi

mkdir -p "${BACKUP_DIR}"

echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] Starting database backup for '${DB_NAME}' on ${DB_HOST}:${DB_PORT}..."

# Execute pg_dump as plain SQL (-F p) with --clean and --if-exists, piped into gzip -9
PGPASSWORD="${POSTGRES_PASSWORD}" pg_dump \
  -h "${DB_HOST}" \
  -p "${DB_PORT}" \
  -U "${DB_USER}" \
  -d "${DB_NAME}" \
  -F p \
  --clean \
  --if-exists \
  --no-owner \
  --no-privileges \
  | gzip -9 > "${BACKUP_FILE}"

# Test archive integrity
if ! gzip -t "${BACKUP_FILE}"; then
  echo "CRITICAL: Backup file '${BACKUP_FILE}' failed gzip integrity test!"
  rm -f "${BACKUP_FILE}"
  exit 1
fi

FILE_SIZE=$(du -h "${BACKUP_FILE}" | cut -f1)
SHA_CHECKSUM=$(sha256sum "${BACKUP_FILE}" | cut -d' ' -f1)
echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] Backup created successfully: ${BACKUP_FILE}"
echo "       Size: ${FILE_SIZE} | SHA256: ${SHA_CHECKSUM}"

# Prune local backups older than RETENTION_DAYS
echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] Pruning local backups older than ${RETENTION_DAYS} days..."
find "${BACKUP_DIR}" -name "edclipse_prod_*.sql.gz" -type f -mtime +"${RETENTION_DAYS}" -delete

# ==============================================================================
# OFF-SERVER BACKUP RECOMMENDATION:
# Local VPS backups are vulnerable to VPS-wide storage loss or datacenter failure.
# When off-server storage (Bunny Storage / S3 / Backblaze B2) is provisioned,
# add an automated off-site sync command here, e.g.:
# rclone copy "${BACKUP_FILE}" bunny_storage:edclipse-backups/daily/
# ==============================================================================

echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] Backup workflow complete."
