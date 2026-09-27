#!/bin/sh
# ==============================================================================
# EDCLIPSE — PRODUCTION DATABASE RESTORE SCRIPT (PostgreSQL)
# Format: Plain SQL text with GZIP compression (.sql.gz)
# Matching Backup Tool: scripts/backup_db.sh
# Target Server: OVHcloud VPS-2 (Ubuntu 24.04 / Docker Compose Stack)
#
# CAUTION: Executing this script will DROP AND RECREATE all existing tables,
# constraints, and data in the target database!
# ==============================================================================

set -e

BACKUP_FILE="$1"

# 1. Verify Argument Provided
if [ -z "${BACKUP_FILE}" ]; then
  echo "Error: No backup file specified."
  echo "Usage:   $0 <path_to_backup.sql.gz>"
  echo "Example: $0 /var/backups/edclipse_db/edclipse_prod_20260927_120000.sql.gz"
  exit 1
fi

# 2. Verify File Exists and Is Readable
if [ ! -f "${BACKUP_FILE}" ]; then
  echo "Error: Backup file '${BACKUP_FILE}' does not exist or is not a regular file."
  exit 1
fi

# 3. Target Database Configuration
DB_USER="${POSTGRES_USER:-edclipse_admin}"
DB_NAME="${POSTGRES_DB:-edclipse_prod}"
DB_HOST="${POSTGRES_HOST:-localhost}"
DB_PORT="${POSTGRES_PORT:-5432}"

# 4. Reject Empty or Incomplete Credentials
if [ -z "${DB_USER}" ] || [ -z "${DB_NAME}" ] || [ -z "${DB_HOST}" ]; then
  echo "Error: Database user, name, and host must not be empty."
  exit 1
fi

if [ -z "${POSTGRES_PASSWORD}" ]; then
  echo "Error: POSTGRES_PASSWORD environment variable is required to authenticate restore."
  exit 1
fi

# 5. Verify Backup GZIP Integrity
echo "[1/4] Verifying archive integrity with gzip -t..."
if ! gzip -t "${BACKUP_FILE}"; then
  echo "CRITICAL: Backup file '${BACKUP_FILE}' is corrupted or not a valid gzip file. Aborting!"
  exit 1
fi
echo "      Archive integrity verified."

# 6. Verify Backup Format & Header
echo "[2/4] Verifying SQL header contents..."
HEADER_CHECK=$(gunzip -c "${BACKUP_FILE}" | head -n 30)
if ! echo "${HEADER_CHECK}" | grep -qi "PostgreSQL database dump"; then
  echo "CRITICAL: Backup file does not contain a recognized PostgreSQL plain SQL dump header. Aborting!"
  exit 1
fi
echo "      PostgreSQL plain SQL header recognized."

# 7. Print Prominent Target Details & Safeguards
echo ""
echo "================================================================================"
echo "                         CRITICAL DATABASE RESTORE WARNING                      "
echo "================================================================================"
echo " Target Database:  ${DB_NAME}"
echo " Target Host:      ${DB_HOST}:${DB_PORT}"
echo " Target User:      ${DB_USER}"
echo " Source Backup:    ${BACKUP_FILE}"
echo " File Size:        $(du -h "${BACKUP_FILE}" | cut -f1)"
echo " SHA256:           $(sha256sum "${BACKUP_FILE}" | cut -d' ' -f1)"
echo "--------------------------------------------------------------------------------"
echo " WHAT WILL BE REMOVED:"
echo " The backup contains '--clean --if-exists' statements. Restoring will DROP and  "
echo " RECREATE all existing tables (User, Course, Lecture, Payment, WalletTransaction,"
echo " SubscriptionPeriod, etc.) in '${DB_NAME}'."
echo " Any data written since this backup was created WILL BE PERMANENTLY LOST!"
echo "================================================================================"
echo ""

# 8. Require Deliberate Production Confirmation
printf "To proceed, type 'RESTORE-DATABASE-OVERWRITE' exactly: "
read -r CONFIRMATION

if [ "${CONFIRMATION}" != "RESTORE-DATABASE-OVERWRITE" ]; then
  echo "Restore aborted by user. No database changes were made."
  exit 0
fi

# 9. Execute Safe Restore with ON_ERROR_STOP
echo ""
echo "[3/4] [$(date -u +"%Y-%m-%dT%H:%M:%SZ")] Beginning database restoration..."

PGPASSWORD="${POSTGRES_PASSWORD}" gunzip -c "${BACKUP_FILE}" | psql \
  -h "${DB_HOST}" \
  -p "${DB_PORT}" \
  -U "${DB_USER}" \
  -d "${DB_NAME}" \
  -v ON_ERROR_STOP=1

echo "[4/4] [$(date -u +"%Y-%m-%dT%H:%M:%SZ")] Restore completed successfully."
echo "Database '${DB_NAME}' has been restored from '${BACKUP_FILE}'."
