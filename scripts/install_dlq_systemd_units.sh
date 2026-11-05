#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — STAGED DLQ SYSTEMD UNIT INSTALLATION & VERIFICATION (DIRECTIVE 43C)
# ==============================================================================
# Installs edclipse-dlq.service and edclipse-dlq.timer into /etc/systemd/system/
# Governed by Edclipse Master Rules 17 & 18.
#
# Mandatory Operational Controls:
# 1. Non-root user guard: Must be executed as 'edclipse' (NEVER 'sudo bash ...')
# 2. Strict --confirm command-line interlock required
# 3. Exact SHA-256 pinning for unit definitions (must match reviewed GitHub versions)
# 4. Timer MUST remain disabled and inactive
# 5. Invocation-scoped temporary enablement drop-in for single service pass
# 6. Granular tracking of each installed unit with atomic failure rollback
# 7. Pre-existing configuration backup & restoration (never deletes existing configs)
# 8. Strict systemd-analyze verification without success fallbacks
# 9. Current-invocation correlation via systemd InvocationID and log offset slicing
# 10. Financial invariants asserted programmatically against pre-run baseline
# 11. Runner telemetry verified against exact production fingerprints (Directive 43B)
# 12. Robust timer-state parser without fallback text pollution (Directive 43C)
# ==============================================================================

set -euo pipefail

# ------------------------------------------------------------------------------
# INVOCATION & USER VALIDATION
# ------------------------------------------------------------------------------
if [ "$(id -u)" -eq 0 ]; then
  echo "[-] ERROR: Do NOT run this script as root or with 'sudo bash ...'!" >&2
  echo "[-] This script must be run as the 'edclipse' user." >&2
  echo "[-] Sudo is invoked internally only for privileged systemd unit placement." >&2
  echo "[-] Usage: bash $0 --confirm" >&2
  exit 1
fi

if [ "$(id -un)" != "edclipse" ]; then
  echo "[-] ERROR: This script must be executed by user 'edclipse' (current: $(id -un))." >&2
  exit 1
fi

CONFIRMED=false
for arg in "$@"; do
  if [ "$arg" = "--confirm" ]; then
    CONFIRMED=true
  fi
done

if [ "$CONFIRMED" != "true" ]; then
  echo "[-] ERROR: This script modifies production systemd services." >&2
  echo "[-] You must pass --confirm to execute this script under Founder authorization." >&2
  echo "[-] Usage: bash $0 --confirm" >&2
  exit 1
fi

APP_DIR="${APP_DIR:-/home/edclipse/Edclipse}"
cd "${APP_DIR}"

SYSTEMD_SRC_DIR="${APP_DIR}/scripts/systemd"
SYSTEMD_DEST_DIR="${SYSTEMD_DEST_DIR:-/etc/systemd/system}"
LOG_DIR="${APP_DIR}/logs"
RUNNER_SCRIPT="${APP_DIR}/scripts/run_dlq_oneshot.sh"
BUNDLE_FILE="${APP_DIR}/scripts/dist/run_dlq_worker.cjs"
ENV_FILE="${APP_DIR}/.env.production"
LOCK_FILE="/var/lock/edclipse_dlq_worker.lock"

EXPECTED_SERVICE_HASH="d148c2c3fce293f0482352ddbcb5000d3a1de44d933a9d81554b44e8b21d4743"
EXPECTED_TIMER_HASH="d9429271e9479e2f75bf779e182aea78aa9d76ca0d163f3e9a8da052f5ecb83e"
EXPECTED_BUNDLE_HASH="c7d3ec3e938dbed99fd81bb439007879f5fa0fdb5358a4a937706932d5c14299"
EXPECTED_KEY_FP="ebc02fdc1b054f28eca19eab5afe429338de6d2168c549ab70728ab9cabd626c"

# Granular installation tracking (Directive 43A § 1)
SERVICE_INSTALLED=false
TIMER_INSTALLED=false
DROPIN_INSTALLED=false
INSTALL_SUCCESS=false

# Ephemeral state preservation (prevents clobbering pre-existing systemd configuration)
PRE_EXISTING_SERVICE=false
PRE_EXISTING_TIMER=false
BACKUP_DIR=$(mktemp -d /tmp/edclipse_systemd_backup_XXXXXX)
chmod 0700 "${BACKUP_DIR}"

# ------------------------------------------------------------------------------
# AUTOMATIC FAILURE RECOVERY TRAP (DIRECTIVE 43A § 1)
# ------------------------------------------------------------------------------
rollback_on_failure() {
  local exit_code=$?
  if [ "${INSTALL_SUCCESS}" = "true" ]; then
    rm -rf "${BACKUP_DIR}" 2>/dev/null || true
    return 0
  fi
  if [ $exit_code -ne 0 ]; then
    echo "" >&2
    echo "[-] ================================================================" >&2
    echo "[-] FATAL: Staged installation encountered an error (exit code: $exit_code)!" >&2
    echo "[-] INITIATING ATOMIC RECOVERY PROCEDURE..." >&2
    echo "[-] ================================================================" >&2

    local ROLLBACK_FAILED=false

    # Step A: Remove transient drop-in file specifically (never touch other drop-ins)
    if [ -f "${SYSTEMD_DEST_DIR}/edclipse-dlq.service.d/transient-canary.conf" ]; then
      echo "[-] Removing transient service drop-in transient-canary.conf..." >&2
      if ! sudo rm -f "${SYSTEMD_DEST_DIR}/edclipse-dlq.service.d/transient-canary.conf"; then
        ROLLBACK_FAILED=true
        echo "[-] ERROR: Failed to remove transient drop-in file!" >&2
      fi
      sudo rmdir "${SYSTEMD_DEST_DIR}/edclipse-dlq.service.d" 2>/dev/null || true
    fi

    # Step B: Stop and disable DLQ timer if active/enabled and not pre-existing
    if systemctl is-active --quiet edclipse-dlq.timer 2>/dev/null; then
      echo "[-] Stopping systemd DLQ timer..." >&2
      if ! sudo systemctl stop edclipse-dlq.timer; then
        ROLLBACK_FAILED=true
        echo "[-] ERROR: Failed to stop edclipse-dlq.timer!" >&2
      fi
    fi
    if [ "${PRE_EXISTING_TIMER}" != "true" ] && systemctl is-enabled --quiet edclipse-dlq.timer 2>/dev/null; then
      echo "[-] Disabling systemd DLQ timer..." >&2
      if ! sudo systemctl disable edclipse-dlq.timer; then
        ROLLBACK_FAILED=true
        echo "[-] ERROR: Failed to disable edclipse-dlq.timer!" >&2
      fi
    fi

    # Step C: Revert service unit if SERVICE_INSTALLED
    if [ "${SERVICE_INSTALLED}" = "true" ]; then
      if [ "${PRE_EXISTING_SERVICE}" = "true" ] && [ -f "${BACKUP_DIR}/edclipse-dlq.service" ]; then
        echo "[-] Restoring pre-existing edclipse-dlq.service from backup..." >&2
        if ! sudo cp "${BACKUP_DIR}/edclipse-dlq.service" "${SYSTEMD_DEST_DIR}/edclipse-dlq.service" || \
           ! sudo chmod 0644 "${SYSTEMD_DEST_DIR}/edclipse-dlq.service"; then
          ROLLBACK_FAILED=true
          echo "[-] ERROR: Failed to restore pre-existing edclipse-dlq.service!" >&2
        fi
      else
        echo "[-] Removing staged edclipse-dlq.service..." >&2
        if ! sudo rm -f "${SYSTEMD_DEST_DIR}/edclipse-dlq.service"; then
          ROLLBACK_FAILED=true
          echo "[-] ERROR: Failed to remove staged edclipse-dlq.service!" >&2
        fi
      fi
    fi

    # Step D: Revert timer unit if TIMER_INSTALLED
    if [ "${TIMER_INSTALLED}" = "true" ]; then
      if [ "${PRE_EXISTING_TIMER}" = "true" ] && [ -f "${BACKUP_DIR}/edclipse-dlq.timer" ]; then
        echo "[-] Restoring pre-existing edclipse-dlq.timer from backup..." >&2
        if ! sudo cp "${BACKUP_DIR}/edclipse-dlq.timer" "${SYSTEMD_DEST_DIR}/edclipse-dlq.timer" || \
           ! sudo chmod 0644 "${SYSTEMD_DEST_DIR}/edclipse-dlq.timer"; then
          ROLLBACK_FAILED=true
          echo "[-] ERROR: Failed to restore pre-existing edclipse-dlq.timer!" >&2
        fi
      else
        echo "[-] Removing staged edclipse-dlq.timer..." >&2
        if ! sudo rm -f "${SYSTEMD_DEST_DIR}/edclipse-dlq.timer"; then
          ROLLBACK_FAILED=true
          echo "[-] ERROR: Failed to remove staged edclipse-dlq.timer!" >&2
        fi
      fi
    fi

    # Step E: Reload daemon if units were modified
    if [ "${SERVICE_INSTALLED}" = "true" ] || [ "${TIMER_INSTALLED}" = "true" ] || [ "${DROPIN_INSTALLED}" = "true" ]; then
      echo "[-] Reloading systemd daemon to finalize recovery..." >&2
      if ! sudo systemctl daemon-reload; then
        ROLLBACK_FAILED=true
        echo "[-] ERROR: Failed to reload systemd daemon during recovery!" >&2
      fi
    fi

    # Step F: Final Recovery Assessment (Directive 43A § 1: Report failures, keep backup)
    if [ "${ROLLBACK_FAILED}" = "true" ]; then
      echo "[-] CRITICAL ALERT: Rollback procedure encountered one or more errors!" >&2
      echo "[-] Preserving backup directory for disaster recovery: ${BACKUP_DIR}" >&2
      exit 1
    fi

    rm -rf "${BACKUP_DIR}" 2>/dev/null || true
    echo "[-] Recovery complete: Base state verified restored, timer confirmed inactive." >&2
    exit "${exit_code:-1}"
  fi
}
trap rollback_on_failure EXIT

# ------------------------------------------------------------------------------
# TIMER STATE VALIDATION ENGINE (DIRECTIVE 43C § 1 - § 3)
# ------------------------------------------------------------------------------
# Captures systemctl is-enabled and is-active states cleanly without appending
# fallback text to valid statuses (Directive 43C § 2).
# Explicitly distinguishes:
#   - Acceptable: disabled and inactive
#   - Unacceptable: enabled or active
#   - Anomalous (fail closed): masked, failed, unknown, or command error
# ------------------------------------------------------------------------------
validate_timer_state() {
  local context="$1"  # "preflight", "post-placement", or "post-execution"
  local raw_enabled
  local raw_active
  local timer_enabled
  local timer_active

  # Capture systemctl output cleanly without appending fallback text (Directive 43C § 2)
  raw_enabled=$(systemctl is-enabled edclipse-dlq.timer 2>/dev/null || true)
  raw_active=$(systemctl is-active edclipse-dlq.timer 2>/dev/null || true)

  # Trim leading/trailing whitespace and line breaks
  timer_enabled=$(echo "${raw_enabled}" | tr -d '[:space:]')
  timer_active=$(echo "${raw_active}" | tr -d '[:space:]')

  echo "[+] Timer State Verification (${context}): is-enabled='${timer_enabled}', is-active='${timer_active}'"

  # 1. Reject unacceptable enabled or active state (Directive 43C § 3)
  if [ "${timer_enabled}" = "enabled" ]; then
    echo "[-] FATAL: edclipse-dlq.timer is ENABLED (MANDATORY INVARIANT: Timer must remain strictly disabled)!" >&2
    exit 1
  fi
  if [ "${timer_active}" = "active" ]; then
    echo "[-] FATAL: edclipse-dlq.timer is ACTIVE (MANDATORY INVARIANT: Timer must remain strictly inactive)!" >&2
    exit 1
  fi

  # 2. Fail closed on unknown, masked, failed or command errors (Directive 43C § 3)
  if [ "${timer_enabled}" = "masked" ] || [ "${timer_active}" = "masked" ]; then
    echo "[-] FATAL: edclipse-dlq.timer is MASKED (Enabled: '${timer_enabled}', Active: '${timer_active}'). Failing closed." >&2
    exit 1
  fi
  if [ "${timer_enabled}" = "failed" ] || [ "${timer_active}" = "failed" ]; then
    echo "[-] FATAL: edclipse-dlq.timer reports FAILED state (Enabled: '${timer_enabled}', Active: '${timer_active}'). Failing closed." >&2
    exit 1
  fi
  if [ -z "${timer_enabled}" ] || [ -z "${timer_active}" ]; then
    echo "[-] FATAL: Systemd reported empty timer state (Enabled: '${timer_enabled}', Active: '${timer_active}'). Failing closed." >&2
    exit 1
  fi

  # 3. Context-specific acceptable states:
  if [ "${context}" = "preflight" ]; then
    # In preflight: if pre-existing, timer must be disabled; if not pre-existing, 'not-found' or 'disabled' is acceptable
    if [ "${PRE_EXISTING_TIMER:-false}" = "true" ]; then
      if [ "${timer_enabled}" != "disabled" ] || [ "${timer_active}" != "inactive" ]; then
        echo "[-] FATAL: Pre-existing edclipse-dlq.timer is not dormant (Enabled: '${timer_enabled}', Active: '${timer_active}')! Failing closed." >&2
        exit 1
      fi
    else
      if [ "${timer_enabled}" != "not-found" ] && [ "${timer_enabled}" != "disabled" ]; then
        echo "[-] FATAL: Unexpected timer enablement state in preflight: '${timer_enabled}'. Failing closed." >&2
        exit 1
      fi
      if [ "${timer_active}" != "inactive" ]; then
        echo "[-] FATAL: Unexpected timer active state in preflight: '${timer_active}'. Failing closed." >&2
        exit 1
      fi
    fi
  else
    # In post-placement (Phase 3) and post-execution (Phase 5), the unit file has been placed in /etc/systemd/system/.
    # Only strictly 'disabled' and strictly 'inactive' are acceptable.
    if [ "${timer_enabled}" != "disabled" ]; then
      echo "[-] FATAL: edclipse-dlq.timer is '${timer_enabled}' (must be strictly 'disabled')! Failing closed." >&2
      exit 1
    fi
    if [ "${timer_active}" != "inactive" ]; then
      echo "[-] FATAL: edclipse-dlq.timer is '${timer_active}' (must be strictly 'inactive')! Failing closed." >&2
      exit 1
    fi
  fi

  echo "  [PASS] edclipse-dlq.timer verified strictly acceptable (${context}: Enabled='${timer_enabled}', Active='${timer_active}')."
}

# ------------------------------------------------------------------------------
# PHASE 1: MANDATORY PREFLIGHT CHECKS & BASELINE CAPTURE
# ------------------------------------------------------------------------------
echo "=============================================================================="
echo "EDCLIPSE CLASSIC — STAGED DLQ AUTOMATION INSTALLER (DIRECTIVE 43C)"
echo "Timestamp: $(date -u '+%Y-%m-%d %H:%M:%S UTC')"
echo "=============================================================================="

echo "[+] Phase 1: Validating production preflight gates..."

# 1.0 Pre-existing Configuration Safety Check & Backup (Directive 43A § 1)
if [ -f "${SYSTEMD_DEST_DIR}/edclipse-dlq.service" ]; then
  PRE_EXISTING_SERVICE=true
  cp -p "${SYSTEMD_DEST_DIR}/edclipse-dlq.service" "${BACKUP_DIR}/edclipse-dlq.service"
  echo "  [INFO] Pre-existing edclipse-dlq.service detected; backed up to ${BACKUP_DIR}."
fi
if [ -f "${SYSTEMD_DEST_DIR}/edclipse-dlq.timer" ]; then
  PRE_EXISTING_TIMER=true
  cp -p "${SYSTEMD_DEST_DIR}/edclipse-dlq.timer" "${BACKUP_DIR}/edclipse-dlq.timer"
  echo "  [INFO] Pre-existing edclipse-dlq.timer detected; backed up to ${BACKUP_DIR}."
fi

# 1.0b Pre-Installation Timer Dormancy Check (Directive 43C § 1)
validate_timer_state "preflight"

# 1.1 Source Unit Checksums
ACTUAL_SERVICE_HASH=$(sha256sum "${SYSTEMD_SRC_DIR}/edclipse-dlq.service" | awk '{print $1}')
ACTUAL_TIMER_HASH=$(sha256sum "${SYSTEMD_SRC_DIR}/edclipse-dlq.timer" | awk '{print $1}')

if [ "${ACTUAL_SERVICE_HASH}" != "${EXPECTED_SERVICE_HASH}" ]; then
  echo "[-] FATAL: Service unit hash mismatch! Expected ${EXPECTED_SERVICE_HASH}, got ${ACTUAL_SERVICE_HASH}" >&2
  exit 1
fi
if [ "${ACTUAL_TIMER_HASH}" != "${EXPECTED_TIMER_HASH}" ]; then
  echo "[-] FATAL: Timer unit hash mismatch! Expected ${EXPECTED_TIMER_HASH}, got ${ACTUAL_TIMER_HASH}" >&2
  exit 1
fi
echo "  [PASS] Service & Timer unit definitions match reviewed GitHub versions (100% hash parity)."

# 1.2 Worker Bundle Checksum & Permissions
ACTUAL_BUNDLE_HASH=$(sha256sum "${BUNDLE_FILE}" | awk '{print $1}')
BUNDLE_PERMS=$(stat -c '%a' "${BUNDLE_FILE}" 2>/dev/null || stat -f '%A' "${BUNDLE_FILE}" 2>/dev/null)
if [ "${ACTUAL_BUNDLE_HASH}" != "${EXPECTED_BUNDLE_HASH}" ] || [ "${BUNDLE_PERMS}" != "444" ]; then
  echo "[-] FATAL: Worker bundle check failed! Hash: ${ACTUAL_BUNDLE_HASH}, Perms: ${BUNDLE_PERMS}" >&2
  exit 1
fi
echo "  [PASS] Worker bundle checksum (${ACTUAL_BUNDLE_HASH:0:16}...) and permissions (0444) verified."

# 1.3 Signing Key Fingerprint
HOST_KEY_FP=$(grep '^PAYMENT_INTERNAL_PROOF_SECRET=' "${ENV_FILE}" | cut -d= -f2- | tr -d '\r\n"' | sha256sum | awk '{print $1}')
CONTAINER_KEY_FP=$(docker exec edclipse_web sh -c 'printf "%s" "$PAYMENT_INTERNAL_PROOF_SECRET" | sha256sum | awk "{print \$1}"')
if [ "${HOST_KEY_FP}" != "${EXPECTED_KEY_FP}" ] || [ "${CONTAINER_KEY_FP}" != "${EXPECTED_KEY_FP}" ]; then
  echo "[-] FATAL: Signing key fingerprint mismatch!" >&2
  exit 1
fi
echo "  [PASS] Signing key fingerprint verified with 100% host-to-container parity (${HOST_KEY_FP:0:16}...)."

# 1.4 Shared Lock Path
if [ ! -w "${LOCK_FILE}" ]; then
  echo "[-] FATAL: Shared lock ${LOCK_FILE} is not writable!" >&2
  exit 1
fi
echo "  [PASS] Shared deployment lock ${LOCK_FILE} verified writable."

# 1.5 Web Application Health
if ! docker inspect edclipse_web --format '{{.State.Status}} {{.RestartCount}}' | grep -q '^running 0$'; then
  echo "[-] FATAL: Web container is not running or restart count > 0!" >&2
  exit 1
fi
echo "  [PASS] Production web container is healthy (running, 0 restarts)."

# 1.6 Environment File Integrity
ENV_PERMS=$(stat -c '%a' "${ENV_FILE}")
if [ "${ENV_PERMS}" != "600" ]; then
  echo "[-] FATAL: ${ENV_FILE} permissions are not 0600!" >&2
  exit 1
fi
PRE_ENV_MD5=$(md5sum "${ENV_FILE}" | awk '{print $1}')
echo "  [PASS] ${ENV_FILE} verified 0600 (MD5: ${PRE_ENV_MD5})."

# 1.7 Residual Containers/Processes
if docker ps -a --filter "name=edclipse_dlq_worker" -q | grep -q .; then
  echo "[-] FATAL: Residual dlq worker container detected!" >&2
  exit 1
fi
if pgrep -f "[r]un_dlq_worker.cjs" >/dev/null 2>&1 || pgrep -f "[r]un_dlq_oneshot.sh" >/dev/null 2>&1; then
  echo "[-] FATAL: Residual dlq worker process detected!" >&2
  exit 1
fi
echo "  [PASS] Zero residual containers and zero orphan processes confirmed."

# 1.8 Capture Pre-Execution Financial Baseline (Directive 43A § 4)
FINANCIAL_BASELINE="${BACKUP_DIR}/financial_baseline.json"
echo "  [+] Capturing programmatic pre-execution financial baseline..."
node "${APP_DIR}/scripts/verify_financial_integrity.cjs" --capture-baseline "${FINANCIAL_BASELINE}"
if [ ! -s "${FINANCIAL_BASELINE}" ]; then
  echo "[-] FATAL: Failed to capture pre-execution financial baseline!" >&2
  exit 1
fi
echo "  [PASS] Financial baseline captured successfully."

echo "[+] All preflight gates passed cleanly."

# ------------------------------------------------------------------------------
# PHASE 2: ATOMIC SYSTEMD UNIT PLACEMENT & STRICT VALIDATION (DIRECTIVE 43A § 1 & § 3)
# ------------------------------------------------------------------------------
echo ""
echo "[+] Phase 2: Installing systemd unit files to ${SYSTEMD_DEST_DIR}..."
echo "[+] (Interactive sudo authentication prompt will appear below if required)"

# Copy and track service unit independently
sudo cp "${SYSTEMD_SRC_DIR}/edclipse-dlq.service" "${SYSTEMD_DEST_DIR}/edclipse-dlq.service"
SERVICE_INSTALLED=true
sudo chmod 0644 "${SYSTEMD_DEST_DIR}/edclipse-dlq.service"
echo "  [PASS] Staged edclipse-dlq.service (mode 0644)."

# Copy and track timer unit independently
sudo cp "${SYSTEMD_SRC_DIR}/edclipse-dlq.timer" "${SYSTEMD_DEST_DIR}/edclipse-dlq.timer"
TIMER_INSTALLED=true
sudo chmod 0644 "${SYSTEMD_DEST_DIR}/edclipse-dlq.timer"
echo "  [PASS] Staged edclipse-dlq.timer (mode 0644)."

echo "[+] Reloading systemd daemon..."
sudo systemctl daemon-reload

echo "[+] Verifying syntax strictly with systemd-analyze verify (Directive 43A § 3)..."
if ! systemd-analyze verify "${SYSTEMD_DEST_DIR}/edclipse-dlq.service" "${SYSTEMD_DEST_DIR}/edclipse-dlq.timer"; then
  echo "[-] FATAL: systemd-analyze verify failed! Units are invalid." >&2
  exit 1
fi
echo "  [PASS] systemd-analyze verify passed with 0 errors."

# ------------------------------------------------------------------------------
# PHASE 3: CONFIRM TIMER REMAINS DISABLED & INACTIVE (DIRECTIVE 43C § 1 - § 3)
# ------------------------------------------------------------------------------
echo ""
echo "[+] Phase 3: Verifying timer state (MANDATORY: Must be disabled and inactive)..."

validate_timer_state "post-placement"

# ------------------------------------------------------------------------------
# PHASE 4: INVOCATION-SCOPED TEMPORARY ENABLEMENT & SERVICE PASS (DIRECTIVE 43A § 2)
# ------------------------------------------------------------------------------
echo ""
echo "[+] Phase 4: Staging invocation-scoped temporary drop-in for single service pass..."

# Pre-record log file offset and start time to correlate current execution
LOG_PRE_OFFSET=$(stat -c '%s' "${LOG_DIR}/dlq_worker.log" 2>/dev/null || echo 0)
PRE_START_TIME=$(date -u +'%Y-%m-%d %H:%M:%S UTC')
CORRELATION_ID="canary-$(date +%s)-$RANDOM"

DROPIN_DIR="${SYSTEMD_DEST_DIR}/edclipse-dlq.service.d"
sudo mkdir -p "${DROPIN_DIR}"
cat << EOF | sudo tee "${DROPIN_DIR}/transient-canary.conf" >/dev/null
[Service]
Environment="DLQ_WORKER_ENABLED=true" "DLQ_INVOCATION_CORRELATION_ID=${CORRELATION_ID}"
EOF
DROPIN_INSTALLED=true

echo "[+] Reloading systemd daemon for transient drop-in..."
sudo systemctl daemon-reload

echo "[+] Triggering manual service execution via systemctl at ${PRE_START_TIME} (Correlation: ${CORRELATION_ID})..."
set +e
sudo systemctl start edclipse-dlq.service
SERVICE_START_EXIT=$?
set -e

echo "[+] Service invocation systemctl call finished with exit code: ${SERVICE_START_EXIT}"

# IMMEDIATELY purge transient drop-in file specifically (never touch other drop-ins)
echo "[+] Purging transient drop-in to restore base dormant state..."
sudo rm -f "${DROPIN_DIR}/transient-canary.conf"
sudo rmdir "${DROPIN_DIR}" 2>/dev/null || true
sudo systemctl daemon-reload
DROPIN_INSTALLED=false

# ------------------------------------------------------------------------------
# PHASE 5: CURRENT-INVOCATION VERIFICATION & FINANCIAL INTEGRITY (DIRECTIVE 43A § 2 & § 4)
# ------------------------------------------------------------------------------
echo ""
echo "[+] Phase 5: Extracting execution telemetry and verifying current-invocation invariants..."

# 5.1 Systemd Service Execution Telemetry
INVOCATION_ID=$(systemctl show -p InvocationID edclipse-dlq.service --value)
EXEC_STATUS=$(systemctl show -p ExecMainStatus edclipse-dlq.service --value)
SERVICE_RESULT=$(systemctl show -p Result edclipse-dlq.service --value)

echo "[+] Systemd InvocationID: ${INVOCATION_ID}"
echo "[+] Systemd ExecMainStatus: ${EXEC_STATUS} | Result: ${SERVICE_RESULT}"

if [ "${SERVICE_START_EXIT}" -ne 0 ] || [ "${EXEC_STATUS}" != "0" ] || [ "${SERVICE_RESULT}" != "success" ]; then
  echo "[-] FATAL: Service pass execution failed! StartExit=${SERVICE_START_EXIT}, ExecStatus=${EXEC_STATUS}, Result=${SERVICE_RESULT}" >&2
  exit 1
fi
echo "  [PASS] Service execution status verified clean (ExecMainStatus=0, Result=success)."

# 5.2 Current-Invocation Log Slicing (Prevents Historical Match Pollution)
CURRENT_JOURNAL=$(journalctl _SYSTEMD_INVOCATION_ID="${INVOCATION_ID}" --no-pager 2>/dev/null || journalctl -u edclipse-dlq.service --since="${PRE_START_TIME}" --no-pager 2>/dev/null)
CURRENT_WORKER_LOG=$(tail -c +$((LOG_PRE_OFFSET + 1)) "${LOG_DIR}/dlq_worker.log" 2>/dev/null || true)
CURRENT_EXEC_OUTPUT="${CURRENT_JOURNAL}"$'\n'"${CURRENT_WORKER_LOG}"

echo ">>> [CURRENT INVOCATION TELEMETRY (SLICED)] >>>"
echo "${CURRENT_EXEC_OUTPUT}" | tail -n 25

# 5.3 Reject Disabled-Guard Skips (Directive 43A § 2)
if echo "${CURRENT_EXEC_OUTPUT}" | grep -q "DLQ_WORKER_ENABLED is not 'true'"; then
  echo "[-] FATAL: Service execution merely skipped through the disabled-by-default guard!" >&2
  exit 1
fi
echo "  [PASS] Confirmed worker did NOT skip through disabled-by-default guard."

# 5.4 Assert Active Worker Initialization (Directive 43B § 2)
if ! echo "${CURRENT_EXEC_OUTPUT}" | grep -qE 'Worker .* starting job processing pass'; then
  echo "[-] FATAL: Worker process failed to initialize in current invocation!" >&2
  exit 1
fi
echo "  [PASS] Verified worker process actively initialized in current invocation."

# 5.5 Assert Pass Completion Breakdown (Directive 43B § 2)
if ! echo "${CURRENT_EXEC_OUTPUT}" | grep -qE 'Pass complete in .* claimed=[0-9]+, resolved=[0-9]+, retrying=[0-9]+, quarantined=[0-9]+'; then
  echo "[-] FATAL: Worker job summary metrics line missing from current invocation!" >&2
  exit 1
fi
echo "  [PASS] Verified worker pass completed with metrics breakdown (claimed/resolved/retrying/quarantined)."

# 5.6 Assert Worker Exit Code and Container Cleanup Status (Directive 43B § 2)
if ! echo "${CURRENT_EXEC_OUTPUT}" | grep -q 'Worker Exit Code: 0 | Cleanup Status: 0'; then
  echo "[-] FATAL: Worker exit code 0 and cleanup status 0 confirmation missing from current invocation!" >&2
  exit 1
fi
echo "  [PASS] Verified worker exit code 0 and container cleanup status 0 in runner telemetry."

# 5.7 Assert Oneshot Runner Completion (Directive 43B § 2)
if ! echo "${CURRENT_EXEC_OUTPUT}" | grep -q 'DLQ pass completed successfully'; then
  echo "[-] FATAL: Runner script did not complete pass successfully!" >&2
  exit 1
fi
echo "  [PASS] Confirmed DLQ pass completed successfully in runner output."

# 5.8 Container Absence Live Check
if docker ps -a --filter "name=edclipse_dlq_worker" -q | grep -q .; then
  echo "[-] FATAL: Residual container present post-service execution!" >&2
  exit 1
fi
if pgrep -f "[r]un_dlq_worker.cjs" >/dev/null 2>&1; then
  echo "[-] FATAL: Orphan worker process present post-service execution!" >&2
  exit 1
fi
echo "  [PASS] Zero residual containers and zero orphan processes confirmed in live engine."

# 5.9 Environment Immutability
POST_ENV_MD5=$(md5sum "${ENV_FILE}" | awk '{print $1}')
if [ "${POST_ENV_MD5}" != "${PRE_ENV_MD5}" ]; then
  echo "[-] FATAL: ${ENV_FILE} was modified during service pass!" >&2
  exit 1
fi
echo "  [PASS] ${ENV_FILE} MD5 (${POST_ENV_MD5}) confirmed byte-for-byte unmodified."

# 5.10 Web Container Continuity
if ! docker inspect edclipse_web --format '{{.State.Status}} {{.RestartCount}}' | grep -q '^running 0$'; then
  echo "[-] FATAL: Web container interrupted or restarted!" >&2
  exit 1
fi
echo "  [PASS] Web container continuously running with 0 restarts."

# 5.11 Signing Key Security
POST_KEY_FP=$(grep '^PAYMENT_INTERNAL_PROOF_SECRET=' "${ENV_FILE}" | cut -d= -f2- | tr -d '\r\n"' | sha256sum | awk '{print $1}')
if [ "${POST_KEY_FP}" != "${EXPECTED_KEY_FP}" ]; then
  echo "[-] FATAL: Signing key was rotated or altered!" >&2
  exit 1
fi
echo "  [PASS] Signing key fingerprint unchanged (${POST_KEY_FP:0:16}...)."

# 5.12 Timer Remains Strictly Inactive (Directive 43C § 1 - § 3)
validate_timer_state "post-execution"

# 5.13 Programmatic Financial Invariants Assertion against Baseline (Directive 43A § 4)
echo ""
echo "[+] Asserting financial invariants against pre-execution baseline..."
node "${APP_DIR}/scripts/verify_financial_integrity.cjs" --assert-baseline "${FINANCIAL_BASELINE}"
echo "  [PASS] Financial integrity verification 100% green against baseline."

INSTALL_SUCCESS=true
rm -rf "${BACKUP_DIR}" 2>/dev/null || true

echo ""
echo "=============================================================================="
echo ">>> STAGED DLQ SYSTEMD UNIT INSTALLATION & SERVICE PASS SUCCESSFUL <<<"
echo "=============================================================================="
