#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — ATOMIC ISOLATED DATABASE RESTORATION DRILL & RECOVERY
# Directive: 80.0 / 80.1 / 80.1.1 / 80.1.2 (Phase 8.1 Disaster Recovery Verification)
# Governance: Master Rules 17 & 18 Enforced
# Principles:
# 1. Two-Pass Anti-TOCTOU Verification: Pre-authenticate and pin SHA-256
# 2. Strict Isolation: Restore ONLY into a fresh disposable scratch database
# 3. Non-Destructive Invariant: Failed restore cannot damage existing database
# 4. Forensic Invariant: Assert 85 tables and 21 migrations before completion
# ==============================================================================

set -euo pipefail

# Configuration
POSTGRES_HOST="${POSTGRES_HOST:-localhost}"
POSTGRES_PORT="${POSTGRES_PORT:-5432}"
POSTGRES_USER="${POSTGRES_USER:-edclipse_admin}"
TARGET_PROD_DB="${TARGET_PROD_DB:-edclipse_prod}"
MODE="${MODE:-rehearsal}" # 'rehearsal' (drops scratch DB after verification) or 'disaster_recovery'
PG_RESTORE_CMD="${PG_RESTORE_CMD:-pg_restore}"
PSQL_CMD="${PSQL_CMD:-psql}"
CREATEDB_CMD="${CREATEDB_CMD:-createdb}"
DROPDB_CMD="${DROPDB_CMD:-dropdb}"
AGE_CMD="${AGE_CMD:-age}"
SECRET_KEY_PATH="${SECRET_KEY_PATH:-}"
INPUT_CIPHERTEXT="${INPUT_CIPHERTEXT:-}"
INPUT_MANIFEST="${INPUT_MANIFEST:-}"
BACKUP_TEMP_DIR="${BACKUP_TEMP_DIR:-/tmp}"

TIMESTAMP="$(date -u +"%Y%m%d_%H%M%S")"
SCRATCH_DB="edclipse_restore_scratch_${TIMESTAMP}"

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
log_json "INFO" "RESTORE_ATOMIC_START" "Initiating atomic isolated restore workflow" \
    "mode" "${MODE}" "scratch_db" "${SCRATCH_DB}" "source" "${INPUT_CIPHERTEXT}"

# Cleanup handler ensures scratch DB is dropped on failure
RESTORE_SUCCESSFUL=false
cleanup() {
    local exit_code=$?
    if [ "${RESTORE_SUCCESSFUL}" != "true" ]; then
        log_json "WARN" "RESTORE_ABORTED" "Restoration did not complete successfully. Purging scratch database." \
            "scratch_db" "${SCRATCH_DB}"
        ${DROPDB_CMD} -h "${POSTGRES_HOST}" -p "${POSTGRES_PORT}" -U "${POSTGRES_USER}" \
            --if-exists "${SCRATCH_DB}" 2>/dev/null || true
    fi
}
trap cleanup EXIT ERR

# ------------------------------------------------------------------------------
# STAGE 2.1 — PRE-AUTHENTICATION GATE & ARTIFACT PINNING (ANTI-TOCTOU)
# ------------------------------------------------------------------------------
log_json "INFO" "PRE_AUTHENTICATION_START" "Pass 1: Verifying AEAD MAC tags on all 64 KiB chunks"
PREAUTH_ERR="${BACKUP_TEMP_DIR}/preauth_${TIMESTAMP}.err"

# Pin exact SHA-256 before authentication
PINNED_SHA256="$(sha256sum "${INPUT_CIPHERTEXT}" | awk '{print $1}')"

t0_preauth=$(date +%s)
if ! ${AGE_CMD} -d -i "${SECRET_KEY_PATH}" < "${INPUT_CIPHERTEXT}" > /dev/null 2>"${PREAUTH_ERR}"; then
    ERR_MSG="$(cat "${PREAUTH_ERR}" 2>/dev/null || echo "Unknown decryption error")"
    rm -f "${PREAUTH_ERR}"
    log_json "ERROR" "PRE_AUTHENTICATION_FAILED" "Archive authentication failed. Pre-restore abort. Database untouched." \
        "error" "${ERR_MSG}"
    exit 1
fi
rm -f "${PREAUTH_ERR}"
t1_preauth=$(date +%s)
log_json "INFO" "PRE_AUTHENTICATION_PASSED" "Archive AEAD integrity verified and pinned" \
    "pinned_sha256" "${PINNED_SHA256}" \
    "duration_seconds" "$(( t1_preauth - t0_preauth ))"

# Checksum verification against manifest if provided
if [ -n "${INPUT_MANIFEST}" ] && [ -f "${INPUT_MANIFEST}" ]; then
    EXPECTED_SHA="$(grep '"ciphertext_sha256":' "${INPUT_MANIFEST}" | head -n1 | sed -E 's/.*"ciphertext_sha256": *"([^"]+)".*/\1/')"
    if [ "${EXPECTED_SHA}" != "${PINNED_SHA256}" ]; then
        log_json "ERROR" "CHECKSUM_MISMATCH" "Ciphertext SHA-256 does not match manifest" \
            "expected" "${EXPECTED_SHA}" "actual" "${PINNED_SHA256}"
        exit 1
    fi
    log_json "INFO" "CHECKSUM_VERIFIED" "Ciphertext SHA-256 matches manifest envelope"
fi

# ------------------------------------------------------------------------------
# STAGE 2.2 — FRESH DISPOSABLE SCRATCH DATABASE PROVISIONING
# ------------------------------------------------------------------------------
log_json "INFO" "PROVISION_SCRATCH_DB" "Creating disposable scratch database" "scratch_db" "${SCRATCH_DB}"
${CREATEDB_CMD} -h "${POSTGRES_HOST}" -p "${POSTGRES_PORT}" -U "${POSTGRES_USER}" "${SCRATCH_DB}"

# ------------------------------------------------------------------------------
# STAGE 2.3 — ISOLATED RESTORATION WITH SECOND-PASS TOCTOU PINNING
# ------------------------------------------------------------------------------
# Re-verify pinned SHA-256 immediately before opening restore stream to prevent TOCTOU
CURRENT_SHA256="$(sha256sum "${INPUT_CIPHERTEXT}" | awk '{print $1}')"
if [ "${CURRENT_SHA256}" != "${PINNED_SHA256}" ]; then
    log_json "ERROR" "TOCTOU_ARTIFACT_TAMPERED" "Ciphertext artifact modified between authentication and restore passes" \
        "pinned_sha256" "${PINNED_SHA256}" "current_sha256" "${CURRENT_SHA256}"
    exit 1
fi

START_RESTORE=$(date +%s)
log_json "INFO" "STREAM_RESTORE_START" "Streaming verified age stream into pg_restore"

# Execute decryption and restore with strict exit checking
RESTORE_STATUS=0
${AGE_CMD} -d -i "${SECRET_KEY_PATH}" < "${INPUT_CIPHERTEXT}" | \
    ${PG_RESTORE_CMD} -h "${POSTGRES_HOST}" -p "${POSTGRES_PORT}" -U "${POSTGRES_USER}" \
    -d "${SCRATCH_DB}" --no-owner --no-privileges || RESTORE_STATUS=$?

if [ ${RESTORE_STATUS} -ne 0 ]; then
    log_json "ERROR" "RESTORE_STREAM_FAILED" "Decryption or pg_restore stream failed" "status" "${RESTORE_STATUS}"
    exit 1
fi

END_RESTORE=$(date +%s)
RESTORE_DURATION=$(( END_RESTORE - START_RESTORE ))

# ------------------------------------------------------------------------------
# STAGE 2.4 — FORENSIC INTEGRITY & INVARIANT ASSERTIONS
# ------------------------------------------------------------------------------
TABLE_COUNT="$(${PSQL_CMD} -h "${POSTGRES_HOST}" -p "${POSTGRES_PORT}" -U "${POSTGRES_USER}" -d "${SCRATCH_DB}" -t -A -c "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'")"
MIGRATION_COUNT="$(${PSQL_CMD} -h "${POSTGRES_HOST}" -p "${POSTGRES_PORT}" -U "${POSTGRES_USER}" -d "${SCRATCH_DB}" -t -A -c "SELECT count(*) FROM _prisma_migrations" 2>/dev/null || echo "0")"

log_json "INFO" "FORENSIC_CHECK" "Checking restored schema invariants" \
    "table_count" "${TABLE_COUNT}" "migration_count" "${MIGRATION_COUNT}"

if [ "${TABLE_COUNT}" -lt 85 ]; then
    log_json "ERROR" "TABLE_COUNT_INSUFFICIENT" "Expected >= 85 tables in restored database" \
        "found" "${TABLE_COUNT}"
    exit 1
fi

if [ "${MIGRATION_COUNT}" -lt 21 ]; then
    log_json "ERROR" "MIGRATION_COUNT_INSUFFICIENT" "Expected >= 21 migrations in restored database" \
        "found" "${MIGRATION_COUNT}"
    exit 1
fi

# ------------------------------------------------------------------------------
# STAGE 2.5 — ATOMIC COMPLETION / PROMOTION
# ------------------------------------------------------------------------------
RESTORE_SUCCESSFUL=true

if [ "${MODE}" = "rehearsal" ]; then
    log_json "INFO" "REHEARSAL_CLEANUP" "Rehearsal drill passed 100%. Dropping scratch database."
    ${DROPDB_CMD} -h "${POSTGRES_HOST}" -p "${POSTGRES_PORT}" -U "${POSTGRES_USER}" "${SCRATCH_DB}"
else
    log_json "INFO" "DISASTER_RECOVERY_PROMOTION_READY" "Scratch database verified 100%. Ready for promotion." \
        "scratch_db" "${SCRATCH_DB}" "target_prod_db" "${TARGET_PROD_DB}"
fi

END_TOTAL=$(date +%s)
TOTAL_DURATION=$(( END_TOTAL - START_TOTAL ))

log_json "INFO" "RESTORE_ATOMIC_COMPLETE" "Atomic restoration completed and verified" \
    "table_count" "${TABLE_COUNT}" \
    "migration_count" "${MIGRATION_COUNT}" \
    "restore_duration_seconds" "${RESTORE_DURATION}" \
    "total_duration_seconds" "${TOTAL_DURATION}"

exit 0
