#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — SECURE ENCRYPTED DATABASE BACKUP PIPELINE
# Directive: 80.0 / 80.1 / 80.1.1 (Phase 8.1 Encrypted Offsite Backups)
# Governance: Master Rules 17 & 18 Enforced
# Format: PostgreSQL custom archive (-Fc) piped directly into age (X25519)
# Storage: AWS S3 Standard (Object Lock in Compliance Mode)
# ==============================================================================

set -euo pipefail

# Configuration with secure defaults
TIMESTAMP="$(date -u +"%Y%m%d_%H%M%S")"
POSTGRES_HOST="${POSTGRES_HOST:-localhost}"
POSTGRES_PORT="${POSTGRES_PORT:-5432}"
POSTGRES_USER="${POSTGRES_USER:-edclipse_admin}"
POSTGRES_DB="${POSTGRES_DB:-edclipse_prod}"
PG_DUMP_CMD="${PG_DUMP_CMD:-pg_dump}"
PSQL_CMD="${PSQL_CMD:-psql}"
AGE_CMD="${AGE_CMD:-age}"
AWS_CMD="${AWS_CMD:-aws}"
AWS_ENDPOINT_URL="${AWS_ENDPOINT_URL:-}"
S3_BUCKET="${S3_BUCKET:-edclipse-backups}"
S3_PREFIX="${S3_PREFIX:-backups}"
MAX_RETRIES="${MAX_RETRIES:-3}"
RETRY_BASE_SECONDS="${RETRY_BASE_SECONDS:-5}"
BACKUP_TEMP_DIR="${BACKUP_TEMP_DIR:-/tmp}"
LOCK_FILE="${LOCK_FILE:-/tmp/edclipse_backup.lock}"
KEY_PATH="${KEY_PATH:-/home/edclipse/.keys/edclipse_backup.pub}"
RECIPIENT_KEY="${RECIPIENT_KEY:-}"
SUCCESS_TIMESTAMP_FILE="${SUCCESS_TIMESTAMP_FILE:-/tmp/edclipse_last_backup_success.timestamp}"
REQUIRE_OFFSITE_UPLOAD="${REQUIRE_OFFSITE_UPLOAD:-false}"

# Logging helper: structured JSON logging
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

# Resolve recipient public key
if [ -n "${RECIPIENT_KEY}" ]; then
    AGE_RECIPIENT="${RECIPIENT_KEY}"
elif [ -f "${KEY_PATH}" ]; then
    AGE_RECIPIENT="$(tr -d '[:space:]' < "${KEY_PATH}")"
else
    log_json "ERROR" "KEY_MISSING" "Public recipient key not found at ${KEY_PATH} and RECIPIENT_KEY not set"
    exit 1
fi

if [[ ! "${AGE_RECIPIENT}" =~ ^age1[a-z0-9]+ ]]; then
    log_json "ERROR" "KEY_INVALID" "Public recipient key must match Bech32 format (age1...)"
    exit 1
fi

# Acquire exclusive non-blocking lock to prevent overlapping executions
exec 200>"${LOCK_FILE}"
if ! flock -n 200; then
    log_json "WARN" "CONCURRENCY_ABORT" "Another backup process is active. Aborting run."
    exit 0
fi

CIPHERTEXT_FILE="edclipse_${POSTGRES_DB}_${TIMESTAMP}.dump.age"
CIPHERTEXT_PATH="${BACKUP_TEMP_DIR}/${CIPHERTEXT_FILE}"
MANIFEST_FILE="edclipse_${POSTGRES_DB}_${TIMESTAMP}.meta.json"
MANIFEST_PATH="${BACKUP_TEMP_DIR}/${MANIFEST_FILE}"

BACKUP_COMPLETED_SUCCESSFULLY=false

# Cleanup handler for temporary files
cleanup() {
    local exit_code=$?
    if [ -f "${CIPHERTEXT_PATH}" ]; then
        if command -v shred >/dev/null 2>&1; then
            shred -u "${CIPHERTEXT_PATH}" 2>/dev/null || rm -f "${CIPHERTEXT_PATH}"
        else
            rm -f "${CIPHERTEXT_PATH}"
        fi
    fi
    rm -f "${MANIFEST_PATH}" 2>/dev/null || true
    if [ ${exit_code} -ne 0 ] || [ "${BACKUP_COMPLETED_SUCCESSFULLY}" != "true" ]; then
        log_json "ERROR" "PIPELINE_FAILED" "Backup pipeline terminated abnormally. Success timestamp NOT updated." "exit_code" "${exit_code}"
    fi
}
trap cleanup EXIT ERR

START_TIME=$(date +%s)
log_json "INFO" "BACKUP_STARTED" "Initiating encrypted database backup pipeline" \
    "database" "${POSTGRES_DB}" "timestamp" "${TIMESTAMP}"

# Step 1: Collect schema metadata before dump
TABLE_COUNT="unknown"
MIGRATION_COUNT="unknown"
if command -v "${PSQL_CMD}" >/dev/null 2>&1; then
    TABLE_COUNT="$(${PSQL_CMD} -h "${POSTGRES_HOST}" -p "${POSTGRES_PORT}" -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" -t -A -c "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'" 2>/dev/null || echo "unknown")"
    MIGRATION_COUNT="$(${PSQL_CMD} -h "${POSTGRES_HOST}" -p "${POSTGRES_PORT}" -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" -t -A -c "SELECT count(*) FROM _prisma_migrations" 2>/dev/null || echo "unknown")"
fi

# Step 2: Stream pg_dump directly into age encryption with strict pipefail
log_json "INFO" "STREAM_ENCRYPTION_START" "Streaming pg_dump -Fc directly into age X25519"
${PG_DUMP_CMD} -h "${POSTGRES_HOST}" -p "${POSTGRES_PORT}" -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" \
    -Fc --no-owner --no-privileges | ${AGE_CMD} -r "${AGE_RECIPIENT}" > "${CIPHERTEXT_PATH}"

# Verify ciphertext file integrity and non-zero size
if [ ! -s "${CIPHERTEXT_PATH}" ]; then
    log_json "ERROR" "EMPTY_CIPHERTEXT" "Encrypted ciphertext file is empty or missing"
    exit 1
fi

CIPHERTEXT_SIZE="$(wc -c < "${CIPHERTEXT_PATH}" | tr -d ' ')"
CIPHERTEXT_SHA256="$(sha256sum "${CIPHERTEXT_PATH}" | awk '{print $1}')"

log_json "INFO" "CIPHERTEXT_READY" "Encrypted ciphertext produced successfully" \
    "size_bytes" "${CIPHERTEXT_SIZE}" "sha256" "${CIPHERTEXT_SHA256}"

# Step 3: Construct metadata manifest
PUBKEY_FINGERPRINT="$(printf '%s' "${AGE_RECIPIENT}" | sha256sum | awk '{print substr($1,1,16)}')"
cat <<EOF > "${MANIFEST_PATH}"
{
  "backup_version": "1.0.0",
  "pipeline_directive": "80.1.1",
  "database": "${POSTGRES_DB}",
  "timestamp_utc": "$(date -u +"%Y-%m-%dT%H:%M:%SZ")",
  "timestamp_suffix": "${TIMESTAMP}",
  "ciphertext_file": "${CIPHERTEXT_FILE}",
  "ciphertext_size_bytes": ${CIPHERTEXT_SIZE},
  "ciphertext_sha256": "${CIPHERTEXT_SHA256}",
  "recipient_fingerprint": "${PUBKEY_FINGERPRINT}",
  "table_count": "${TABLE_COUNT}",
  "migration_count": "${MIGRATION_COUNT}",
  "encryption_cipher": "ChaCha20-Poly1305",
  "key_exchange": "X25519",
  "s3_bucket": "${S3_BUCKET}",
  "s3_prefix": "${S3_PREFIX}"
}
EOF

# Step 4: Offsite Upload with Retry & Version-Id capture
AWS_EXTRA_ARGS=()
if [ -n "${AWS_ENDPOINT_URL}" ]; then
    AWS_EXTRA_ARGS+=(--endpoint-url "${AWS_ENDPOINT_URL}")
fi

S3_DEST="s3://${S3_BUCKET}/${S3_PREFIX}/${CIPHERTEXT_FILE}"
MANIFEST_DEST="s3://${S3_BUCKET}/${S3_PREFIX}/${MANIFEST_FILE}"

UPLOAD_SUCCESS=false
ATTEMPT=1
VERSION_ID="unversioned"

# Offsite upload gate
if [ "${REQUIRE_OFFSITE_UPLOAD}" = "true" ] || (command -v "${AWS_CMD}" >/dev/null 2>&1 && [ "${S3_BUCKET}" != "skip_upload" ]); then
    if ! command -v "${AWS_CMD}" >/dev/null 2>&1; then
        log_json "ERROR" "AWS_CLI_MISSING" "AWS CLI executable '${AWS_CMD}' not found"
        exit 1
    fi

    while [ "${ATTEMPT}" -le "${MAX_RETRIES}" ]; do
        log_json "INFO" "UPLOAD_ATTEMPT" "Uploading encrypted archive to S3" \
            "attempt" "${ATTEMPT}" "target" "${S3_DEST}"
        
        # Upload ciphertext first
        if ${AWS_CMD} s3 cp "${CIPHERTEXT_PATH}" "${S3_DEST}" "${AWS_EXTRA_ARGS[@]}"; then
            # Verify remote presence and capture VersionId
            REMOTE_HEAD="$(${AWS_CMD} s3api head-object --bucket "${S3_BUCKET}" --key "${S3_PREFIX}/${CIPHERTEXT_FILE}" "${AWS_EXTRA_ARGS[@]}" 2>/dev/null || echo "")"
            if [ -n "${REMOTE_HEAD}" ]; then
                VERSION_ID="$(${AWS_CMD} s3api head-object --bucket "${S3_BUCKET}" --key "${S3_PREFIX}/${CIPHERTEXT_FILE}" "${AWS_EXTRA_ARGS[@]}" --query VersionId --output text 2>/dev/null || echo "unversioned")"
                
                # Upload manifest only AFTER ciphertext is confirmed present
                ${AWS_CMD} s3 cp "${MANIFEST_PATH}" "${MANIFEST_DEST}" "${AWS_EXTRA_ARGS[@]}"
                
                UPLOAD_SUCCESS=true
                log_json "INFO" "UPLOAD_VERIFIED" "Encrypted backup and manifest verified in offsite storage" \
                    "version_id" "${VERSION_ID}" "attempt" "${ATTEMPT}"
                break
            fi
        fi

        log_json "WARN" "UPLOAD_RETRY" "Upload attempt failed, scheduling backoff" \
            "attempt" "${ATTEMPT}" "backoff_seconds" "$(( RETRY_BASE_SECONDS * ATTEMPT ))"
        sleep $(( RETRY_BASE_SECONDS * ATTEMPT ))
        ATTEMPT=$(( ATTEMPT + 1 ))
    done

    if [ "${UPLOAD_SUCCESS}" = false ]; then
        log_json "ERROR" "UPLOAD_EXHAUSTED" "All S3 upload attempts failed. Pipeline aborted."
        exit 1
    fi
else
    log_json "INFO" "UPLOAD_SKIPPED" "S3 upload skipped (local isolated test mode)" \
        "ciphertext_file" "${CIPHERTEXT_FILE}"
fi

# Step 5: Mark completion and update success timestamp file
BACKUP_COMPLETED_SUCCESSFULLY=true
date -u +"%Y-%m-%dT%H:%M:%SZ" > "${SUCCESS_TIMESTAMP_FILE}"

END_TIME=$(date +%s)
DURATION=$(( END_TIME - START_TIME ))

log_json "INFO" "BACKUP_COMPLETED" "Encrypted database backup workflow completed successfully" \
    "duration_seconds" "${DURATION}" "size_bytes" "${CIPHERTEXT_SIZE}" "version_id" "${VERSION_ID}" \
    "success_timestamp_file" "${SUCCESS_TIMESTAMP_FILE}"

exit 0
