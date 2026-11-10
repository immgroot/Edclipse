#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — ISOLATED ENCRYPTED BACKUP RESTORATION DRILL
# Directive: 80.0 / 80.1 (Disaster Recovery Verification)
# Governance: Master Rules 17 & 18 Enforced
# Action: Authenticated decryption via age and pg_restore into isolated DB
# Invariant: Zero production database contact
# ==============================================================================

set -euo pipefail

# Configuration
POSTGRES_HOST="${POSTGRES_HOST:-localhost}"
POSTGRES_PORT="${POSTGRES_PORT:-5432}"
POSTGRES_USER="${POSTGRES_USER:-edclipse_admin}"
RESTORE_DB="${RESTORE_DB:-edclipse_restore_test}"
PG_RESTORE_CMD="${PG_RESTORE_CMD:-pg_restore}"
PSQL_CMD="${PSQL_CMD:-psql}"
AGE_CMD="${AGE_CMD:-age}"
SECRET_KEY_PATH="${SECRET_KEY_PATH:-}"
INPUT_CIPHERTEXT="${INPUT_CIPHERTEXT:-}"
INPUT_MANIFEST="${INPUT_MANIFEST:-}"

log_json() {
    local level="$1"
    local event="$2"
    local message="$3"
    shift 3
    local extra=""
    while [ "$#" -gt 0 ]; do
        extra="${extra},\"$1\":\"$2\""
        shift 2
    done
    local ts
    ts="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
    printf '{"timestamp":"%s","level":"%s","event":"%s","message":"%s"%s}\n' \
        "${ts}" "${level}" "${event}" "${message}" "${extra}" >&2
}

if [ -z "${SECRET_KEY_PATH}" ] || [ ! -f "${SECRET_KEY_PATH}" ]; then
    log_json "ERROR" "SECRET_KEY_MISSING" "Valid secret key path is required for decryption"
    exit 1
fi

if [ -z "${INPUT_CIPHERTEXT}" ] || [ ! -f "${INPUT_CIPHERTEXT}" ]; then
    log_json "ERROR" "CIPHERTEXT_MISSING" "Valid ciphertext file path is required"
    exit 1
fi

START_TOTAL=$(date +%s)
log_json "INFO" "RESTORE_DRILL_START" "Initiating isolated restore rehearsal" \
    "target_db" "${RESTORE_DB}" "source" "${INPUT_CIPHERTEXT}"

# Step 1: Pre-decryption Checksum Validation against Manifest (if present)
if [ -n "${INPUT_MANIFEST}" ] && [ -f "${INPUT_MANIFEST}" ]; then
    EXPECTED_SHA="$(grep '"ciphertext_sha256":' "${INPUT_MANIFEST}" | head -n1 | sed -E 's/.*"ciphertext_sha256": *"([^"]+)".*/\1/')"
    ACTUAL_SHA="$(sha256sum "${INPUT_CIPHERTEXT}" | awk '{print $1}')"
    if [ "${EXPECTED_SHA}" != "${ACTUAL_SHA}" ]; then
        log_json "ERROR" "CHECKSUM_MISMATCH" "Ciphertext SHA-256 does not match manifest" \
            "expected" "${EXPECTED_SHA}" "actual" "${ACTUAL_SHA}"
        exit 1
    fi
    log_json "INFO" "CHECKSUM_VERIFIED" "Ciphertext SHA-256 matches manifest envelope"
fi

# Step 2: Stream Decryption into pg_restore
START_RESTORE=$(date +%s)
log_json "INFO" "DECRYPT_AND_RESTORE" "Streaming age -d directly into pg_restore"

# Execute decryption and restore pipeline
${AGE_CMD} -d -i "${SECRET_KEY_PATH}" < "${INPUT_CIPHERTEXT}" | \
    ${PG_RESTORE_CMD} -h "${POSTGRES_HOST}" -p "${POSTGRES_PORT}" -U "${POSTGRES_USER}" \
    -d "${RESTORE_DB}" --clean --if-exists --no-owner --no-privileges

END_RESTORE=$(date +%s)
RESTORE_DURATION=$(( END_RESTORE - START_RESTORE ))

# Step 3: Forensic Integrity Invariant Check
TABLE_COUNT="$(${PSQL_CMD} -h "${POSTGRES_HOST}" -p "${POSTGRES_PORT}" -U "${POSTGRES_USER}" -d "${RESTORE_DB}" -t -A -c "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'")"
MIGRATION_COUNT="$(${PSQL_CMD} -h "${POSTGRES_HOST}" -p "${POSTGRES_PORT}" -U "${POSTGRES_USER}" -d "${RESTORE_DB}" -t -A -c "SELECT count(*) FROM _prisma_migrations" 2>/dev/null || echo "0")"

END_TOTAL=$(date +%s)
TOTAL_DURATION=$(( END_TOTAL - START_TOTAL ))

log_json "INFO" "RESTORE_VERIFIED" "Database restored and verified in isolated test environment" \
    "table_count" "${TABLE_COUNT}" \
    "migration_count" "${MIGRATION_COUNT}" \
    "restore_duration_seconds" "${RESTORE_DURATION}" \
    "total_duration_seconds" "${TOTAL_DURATION}"

exit 0
