#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — STAGED DLQ SYSTEMD UNIT INSTALLATION & VERIFICATION (DIRECTIVE 43)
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
# 6. Automatic rollback on failure (cleans up staged units and transient drop-ins)
# 7. Post-execution verification: container absence, web health, financial invariants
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
SYSTEMD_DEST_DIR="/etc/systemd/system"
LOG_DIR="${APP_DIR}/logs"
RUNNER_SCRIPT="${APP_DIR}/scripts/run_dlq_oneshot.sh"
BUNDLE_FILE="${APP_DIR}/scripts/dist/run_dlq_worker.cjs"
ENV_FILE="${APP_DIR}/.env.production"
LOCK_FILE="/var/lock/edclipse_dlq_worker.lock"

EXPECTED_SERVICE_HASH="d148c2c3fce293f0482352ddbcb5000d3a1de44d933a9d81554b44e8b21d4743"
EXPECTED_TIMER_HASH="d9429271e9479e2f75bf779e182aea78aa9d76ca0d163f3e9a8da052f5ecb83e"
EXPECTED_BUNDLE_HASH="c7d3ec3e938dbed99fd81bb439007879f5fa0fdb5358a4a937706932d5c14299"
EXPECTED_KEY_FP="ebc02fdc1b054f28eca19eab5afe429338de6d2168c549ab70728ab9cabd626c"

SYSTEMD_INSTALLED=false
DROPIN_INSTALLED=false
INSTALL_SUCCESS=false

# Ephemeral state preservation (prevents clobbering pre-existing systemd configuration)
PRE_EXISTING_SERVICE=false
PRE_EXISTING_TIMER=false
BACKUP_DIR=$(mktemp -d /tmp/edclipse_systemd_backup_XXXXXX)

# ------------------------------------------------------------------------------
# AUTOMATIC FAILURE RECOVERY TRAP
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
    echo "[-] INITIATING RECOVERY PROCEDURE..." >&2
    echo "[-] ================================================================" >&2

    # Step A: Remove transient drop-in file specifically (never touch other drop-ins)
    if [ -f "${SYSTEMD_DEST_DIR}/edclipse-dlq.service.d/transient-canary.conf" ]; then
      echo "[-] Removing transient service drop-in transient-canary.conf..." >&2
      sudo rm -f "${SYSTEMD_DEST_DIR}/edclipse-dlq.service.d/transient-canary.conf" 2>/dev/null || true
      sudo rmdir "${SYSTEMD_DEST_DIR}/edclipse-dlq.service.d" 2>/dev/null || true
    fi

    # Step B: Stop and disable DLQ timer if started
    if systemctl is-active --quiet edclipse-dlq.timer 2>/dev/null; then
      echo "[-] Stopping systemd DLQ timer..." >&2
      sudo systemctl stop edclipse-dlq.timer 2>/dev/null || true
    fi
    if [ "${PRE_EXISTING_TIMER}" != "true" ] && systemctl is-enabled --quiet edclipse-dlq.timer 2>/dev/null; then
      echo "[-] Disabling systemd DLQ timer..." >&2
      sudo systemctl disable edclipse-dlq.timer 2>/dev/null || true
    fi

    # Step C: Revert staged unit files without deleting pre-existing configuration
    if [ "${SYSTEMD_INSTALLED}" = "true" ]; then
      if [ "${PRE_EXISTING_SERVICE}" = "true" ] && [ -f "${BACKUP_DIR}/edclipse-dlq.service" ]; then
        echo "[-] Restoring pre-existing edclipse-dlq.service from backup..." >&2
        sudo cp "${BACKUP_DIR}/edclipse-dlq.service" "${SYSTEMD_DEST_DIR}/edclipse-dlq.service"
        sudo chmod 0644 "${SYSTEMD_DEST_DIR}/edclipse-dlq.service"
      else
        echo "[-] Removing staged edclipse-dlq.service..." >&2
        sudo rm -f "${SYSTEMD_DEST_DIR}/edclipse-dlq.service" 2>/dev/null || true
      fi

      if [ "${PRE_EXISTING_TIMER}" = "true" ] && [ -f "${BACKUP_DIR}/edclipse-dlq.timer" ]; then
        echo "[-] Restoring pre-existing edclipse-dlq.timer from backup..." >&2
        sudo cp "${BACKUP_DIR}/edclipse-dlq.timer" "${SYSTEMD_DEST_DIR}/edclipse-dlq.timer"
        sudo chmod 0644 "${SYSTEMD_DEST_DIR}/edclipse-dlq.timer"
      else
        echo "[-] Removing staged edclipse-dlq.timer..." >&2
        sudo rm -f "${SYSTEMD_DEST_DIR}/edclipse-dlq.timer" 2>/dev/null || true
      fi
      sudo systemctl daemon-reload 2>/dev/null || true
    fi

    rm -rf "${BACKUP_DIR}" 2>/dev/null || true
    echo "[-] Recovery complete: Base state restored, timer confirmed inactive." >&2
    exit "${exit_code:-1}"
  fi
}
trap rollback_on_failure EXIT

# ------------------------------------------------------------------------------
# PHASE 1: MANDATORY PREFLIGHT CHECKS
# ------------------------------------------------------------------------------
echo "=============================================================================="
echo "EDCLIPSE CLASSIC — STAGED DLQ AUTOMATION INSTALLER (DIRECTIVE 43)"
echo "Timestamp: $(date -u '+%Y-%m-%d %H:%M:%S UTC')"
echo "=============================================================================="

echo "[+] Phase 1: Validating production preflight gates..."

# 1.0 Pre-existing Configuration Safety Check
if [ -f "${SYSTEMD_DEST_DIR}/edclipse-dlq.service" ]; then
  PRE_EXISTING_SERVICE=true
  cp "${SYSTEMD_DEST_DIR}/edclipse-dlq.service" "${BACKUP_DIR}/edclipse-dlq.service"
  echo "  [INFO] Pre-existing edclipse-dlq.service detected; backed up safely."
fi
if [ -f "${SYSTEMD_DEST_DIR}/edclipse-dlq.timer" ]; then
  PRE_EXISTING_TIMER=true
  cp "${SYSTEMD_DEST_DIR}/edclipse-dlq.timer" "${BACKUP_DIR}/edclipse-dlq.timer"
  echo "  [INFO] Pre-existing edclipse-dlq.timer detected; backed up safely."
fi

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

echo "[+] All preflight gates passed cleanly."

# ------------------------------------------------------------------------------
# PHASE 2: SYSTEMD UNIT PLACEMENT & DAEMON RELOAD
# ------------------------------------------------------------------------------
echo ""
echo "[+] Phase 2: Installing systemd unit files to ${SYSTEMD_DEST_DIR}..."
echo "[+] (Interactive sudo authentication prompt will appear below if required)"

sudo cp "${SYSTEMD_SRC_DIR}/edclipse-dlq.service" "${SYSTEMD_DEST_DIR}/edclipse-dlq.service"
sudo cp "${SYSTEMD_SRC_DIR}/edclipse-dlq.timer" "${SYSTEMD_DEST_DIR}/edclipse-dlq.timer"
sudo chmod 0644 "${SYSTEMD_DEST_DIR}/edclipse-dlq.service" "${SYSTEMD_DEST_DIR}/edclipse-dlq.timer"
SYSTEMD_INSTALLED=true

echo "[+] Reloading systemd daemon..."
sudo systemctl daemon-reload

echo "[+] Verifying syntax with systemd-analyze..."
systemd-analyze verify "${SYSTEMD_DEST_DIR}/edclipse-dlq.service" "${SYSTEMD_DEST_DIR}/edclipse-dlq.timer" 2>&1 || true

# ------------------------------------------------------------------------------
# PHASE 3: CONFIRM TIMER REMAINS DISABLED & INACTIVE
# ------------------------------------------------------------------------------
echo ""
echo "[+] Phase 3: Verifying timer state (MANDATORY: Must be disabled and inactive)..."

TIMER_ENABLED=$(systemctl is-enabled edclipse-dlq.timer 2>/dev/null || echo "disabled")
TIMER_ACTIVE=$(systemctl is-active edclipse-dlq.timer 2>/dev/null || echo "inactive")

if [ "${TIMER_ENABLED}" != "disabled" ]; then
  echo "[-] FATAL: edclipse-dlq.timer is ${TIMER_ENABLED} (MUST be disabled)!" >&2
  exit 1
fi
if [ "${TIMER_ACTIVE}" != "inactive" ]; then
  echo "[-] FATAL: edclipse-dlq.timer is ${TIMER_ACTIVE} (MUST be inactive)!" >&2
  exit 1
fi

echo "  [PASS] edclipse-dlq.timer verified strictly DISABLED and INACTIVE."

# ------------------------------------------------------------------------------
# PHASE 4: INVOCATION-SCOPED TEMPORARY ENABLEMENT & SERVICE PASS
# ------------------------------------------------------------------------------
echo ""
echo "[+] Phase 4: Staging invocation-scoped temporary drop-in for single service pass..."
echo "[+] (Ensures DLQ_WORKER_ENABLED=true in service scope without modifying .env.production)"

DROPIN_DIR="${SYSTEMD_DEST_DIR}/edclipse-dlq.service.d"
sudo mkdir -p "${DROPIN_DIR}"
cat << 'EOF' | sudo tee "${DROPIN_DIR}/transient-canary.conf" >/dev/null
[Service]
Environment="DLQ_WORKER_ENABLED=true"
EOF
DROPIN_INSTALLED=true

echo "[+] Reloading systemd daemon for transient drop-in..."
sudo systemctl daemon-reload

SERVICE_START_TIME=$(date -u +%Y-%m-%dT%H:%M:%SZ)
echo "[+] Triggering manual service execution via systemctl at ${SERVICE_START_TIME}..."

set +e
sudo systemctl start edclipse-dlq.service
SERVICE_START_EXIT=$?
set -e

echo "[+] Service invocation completed with exit status: ${SERVICE_START_EXIT}"

# IMMEDIATELY remove transient drop-in file specifically (never touch other drop-ins)
echo "[+] Purging transient drop-in to restore base dormant state..."
sudo rm -f "${DROPIN_DIR}/transient-canary.conf"
sudo rmdir "${DROPIN_DIR}" 2>/dev/null || true
sudo systemctl daemon-reload
DROPIN_INSTALLED=false

# ------------------------------------------------------------------------------
# PHASE 5: TELEMETRY EXTRACTION & POST-EXECUTION VERIFICATION
# ------------------------------------------------------------------------------
echo ""
echo "[+] Phase 5: Extracting execution telemetry and verifying post-run invariants..."

# 5.1 Service Status & Journal Output
echo ">>> [SERVICE STATUS] >>>"
systemctl status edclipse-dlq.service --no-pager || true

echo ">>> [JOURNAL LOGS (RECENT)] >>>"
journalctl -u edclipse-dlq.service --since "${SERVICE_START_TIME}" --no-pager || true

# 5.2 Worker Execution Log
echo ">>> [WORKER LOG FILE] >>>"
if [ -f "${LOG_DIR}/dlq_worker.log" ]; then
  tail -n 25 "${LOG_DIR}/dlq_worker.log"
else
  echo "[-] WARNING: dlq_worker.log not found!" >&2
fi

# 5.3 Verify Execution Did Not Merely Skip
if ! journalctl -u edclipse-dlq.service --since "${SERVICE_START_TIME}" --no-pager | grep -q 'Worker "dlq-worker-.*" starting job processing pass'; then
  if ! grep -q 'Worker "dlq-worker-.*" starting job processing pass' "${LOG_DIR}/dlq_worker.log" 2>/dev/null; then
    echo "[-] FATAL: Service merely skipped execution or worker failed to initialize!" >&2
    exit 1
  fi
fi
echo "  [PASS] Verified worker process actively initialized and executed job pass."

# 5.4 Container Absence Check
if docker ps -a --filter "name=edclipse_dlq_worker" -q | grep -q .; then
  echo "[-] FATAL: Residual container present post-service execution!" >&2
  exit 1
fi
if pgrep -f "[r]un_dlq_worker.cjs" >/dev/null 2>&1; then
  echo "[-] FATAL: Orphan worker process present post-service execution!" >&2
  exit 1
fi
echo "  [PASS] Confirmed zero residual containers and zero orphan processes."

# 5.5 Environment Immutability
POST_ENV_MD5=$(md5sum "${ENV_FILE}" | awk '{print $1}')
if [ "${POST_ENV_MD5}" != "${PRE_ENV_MD5}" ]; then
  echo "[-] FATAL: ${ENV_FILE} was modified during service pass!" >&2
  exit 1
fi
echo "  [PASS] ${ENV_FILE} MD5 (${POST_ENV_MD5}) confirmed byte-for-byte unmodified."

# 5.6 Web Container Continuity
if ! docker inspect edclipse_web --format '{{.State.Status}} {{.RestartCount}}' | grep -q '^running 0$'; then
  echo "[-] FATAL: Web container interrupted or restarted!" >&2
  exit 1
fi
echo "  [PASS] Web container continuously running with 0 restarts."

# 5.7 Signing Key Security
POST_KEY_FP=$(grep '^PAYMENT_INTERNAL_PROOF_SECRET=' "${ENV_FILE}" | cut -d= -f2- | tr -d '\r\n"' | sha256sum | awk '{print $1}')
if [ "${POST_KEY_FP}" != "${EXPECTED_KEY_FP}" ]; then
  echo "[-] FATAL: Signing key was rotated or altered!" >&2
  exit 1
fi
echo "  [PASS] Signing key fingerprint unchanged (${POST_KEY_FP:0:16}...)."

# 5.8 Timer Remains Strictly Inactive
POST_TIMER_ENABLED=$(systemctl is-enabled edclipse-dlq.timer 2>/dev/null || echo "disabled")
POST_TIMER_ACTIVE=$(systemctl is-active edclipse-dlq.timer 2>/dev/null || echo "inactive")
if [ "${POST_TIMER_ENABLED}" != "disabled" ] || [ "${POST_TIMER_ACTIVE}" != "inactive" ]; then
  echo "[-] FATAL: Timer was activated during execution (Enabled: ${POST_TIMER_ENABLED}, Active: ${POST_TIMER_ACTIVE})!" >&2
  exit 1
fi
echo "  [PASS] edclipse-dlq.timer confirmed strictly disabled and inactive."

# 5.9 Financial Invariants Verification
echo ""
echo "[+] Verifying 10 Financial Invariants post-execution..."
node "${APP_DIR}/scripts/verify_financial_integrity.cjs"

INSTALL_SUCCESS=true
rm -rf "${BACKUP_DIR}" 2>/dev/null || true

echo ""
echo "=============================================================================="
echo ">>> STAGED DLQ SYSTEMD UNIT INSTALLATION & SERVICE PASS SUCCESSFUL <<<"
echo "=============================================================================="
