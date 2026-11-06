#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — STAGE 2 TO STAGE 1 WATCHDOG ROLLBACK RUNNER
# ==============================================================================
# Target: Restores read-only observation mode (--no-alert) from Stage 2 alerting
# Governance: Edclipse Master Rule 17 & Master Rule 18 (Founder Directives 52 & 52A)
#
# Mandatory Operational Controls:
# 1. Non-root user guard: Must be executed as 'edclipse' (NEVER 'sudo bash ...')
# 2. Strict --confirm command-line interlock required
# 3. Deterministic rollback & signal trap:
#    - Traps INT (130), TERM (143), and EXIT
#    - Tracks restoration and reload failures monotonically
#    - Preserves Stage 1 backup until rollback success is fully verified
#    - Cleans up temporary files safely
# 4. Comprehensive rollback verification:
#    - Verifies restored service unit file explicitly contains --no-alert
#    - Verifies effective systemd properties (ExecStart, EnvironmentFiles)
#    - Verifies watchdog timer and worker timer remain enabled and active
# ==============================================================================

set -euo pipefail

APP_DIR="${APP_DIR:-/home/edclipse/Edclipse}"
SERVICE_NAME="edclipse-dlq-watchdog.service"
TIMER_NAME="edclipse-dlq-watchdog.timer"
SYSTEMD_DIR="${SYSTEMD_DEST_DIR:-/etc/systemd/system}"
SERVICE_DEST="${SYSTEMD_DIR}/${SERVICE_NAME}"
SERVICE_BAK="${SYSTEMD_DIR}/${SERVICE_NAME}.stage1.bak"
STAGE1_TEMPLATE="${APP_DIR}/scripts/systemd/edclipse-dlq-watchdog.service"
ENV_FILE="${WATCHDOG_ENV_FILE:-${APP_DIR}/config/dlq_watchdog.env}"

if [ "${SKIP_USER_CHECK:-false}" != "true" ]; then
  if [ "$(id -u)" -eq 0 ]; then
    echo "[-] ERROR: Do NOT run this script as root or with 'sudo bash ...'!" >&2
    echo "[-] This script must be run as user 'edclipse'. Sudo is invoked internally." >&2
    echo "[-] Usage: bash $0 --confirm" >&2
    exit 1
  fi

  if [ "$(id -un)" != "edclipse" ]; then
    echo "[-] ERROR: This script must be executed by user 'edclipse' (current: $(id -un))." >&2
    exit 1
  fi
fi

CONFIRMED=false
for arg in "$@"; do
  if [ "$arg" = "--confirm" ]; then
    CONFIRMED=true
  fi
done

if [ "$CONFIRMED" != "true" ]; then
  echo "[-] ERROR: This script rolls back Stage 2 alerting to Stage 1 read-only mode." >&2
  echo "[-] You must pass --confirm under Founder authorization." >&2
  echo "[-] Usage: bash $0 --confirm" >&2
  exit 1
fi

echo "[+] Validating sudo access..."
if ! sudo -v; then
  echo "[-] ERROR: sudo authentication failed. Aborting." >&2
  exit 1
fi

ROLLBACK_SUCCESS=false
ROLLBACK_CLEANUP_DONE=false
INTERRUPTED_SIGNAL=""

cleanup_trap() {
  local exit_code=$?
  if [ "$ROLLBACK_SUCCESS" = "true" ] || [ "$ROLLBACK_CLEANUP_DONE" = "true" ]; then
    exit "$exit_code"
  fi

  ROLLBACK_CLEANUP_DONE=true
  local final_exit="${exit_code}"
  if [ "${INTERRUPTED_SIGNAL}" = "INT" ]; then
    final_exit=130
  elif [ "${INTERRUPTED_SIGNAL}" = "TERM" ]; then
    final_exit=143
  elif [ "${final_exit}" -eq 0 ]; then
    final_exit=1
  fi

  echo "[-] Rollback runner interrupted or failed (exit=${final_exit}). Cleaning temporary files..." >&2
  sudo rm -f "${SERVICE_DEST}.tmp" 2>/dev/null || true
  if [ -f "${SERVICE_BAK}" ]; then
    echo "[+] Preserving backup file at ${SERVICE_BAK} for operator recovery." >&2
  fi

  trap - EXIT INT TERM
  exit "${final_exit}"
}

trap 'INTERRUPTED_SIGNAL="INT"; cleanup_trap' INT
trap 'INTERRUPTED_SIGNAL="TERM"; cleanup_trap' TERM
trap cleanup_trap EXIT

echo ""
echo "=== STEP 1: DETERMINISTIC RESTORATION OF STAGE 1 SERVICE UNIT ==="

RESTORE_SOURCE=""
if [ -f "${SERVICE_BAK}" ]; then
  RESTORE_SOURCE="${SERVICE_BAK}"
  echo "[*] Using Stage 1 backup file: ${SERVICE_BAK}"
elif [ -f "${STAGE1_TEMPLATE}" ]; then
  RESTORE_SOURCE="${STAGE1_TEMPLATE}"
  echo "[*] Using repository Stage 1 template fallback: ${STAGE1_TEMPLATE}"
else
  echo "[-] CRITICAL: Neither Stage 1 backup nor repository template found!" >&2
  exit 1
fi

# Track errors monotonically
RESTORE_FAILURES=0

if ! sudo cp "${RESTORE_SOURCE}" "${SERVICE_DEST}.tmp"; then
  echo "[-] CRITICAL: Failed to copy restore source to temporary file!" >&2
  RESTORE_FAILURES=$((RESTORE_FAILURES + 1))
fi

if ! sudo chown root:root "${SERVICE_DEST}.tmp"; then
  echo "[-] WARNING: Failed to set root ownership on temporary unit file!" >&2
  RESTORE_FAILURES=$((RESTORE_FAILURES + 1))
fi

if ! sudo chmod 0644 "${SERVICE_DEST}.tmp"; then
  echo "[-] WARNING: Failed to set 0644 permissions on temporary unit file!" >&2
  RESTORE_FAILURES=$((RESTORE_FAILURES + 1))
fi

if ! sudo mv "${SERVICE_DEST}.tmp" "${SERVICE_DEST}"; then
  echo "[-] CRITICAL: Failed to atomic move restored unit to ${SERVICE_DEST}!" >&2
  RESTORE_FAILURES=$((RESTORE_FAILURES + 1))
fi

echo "[*] Reloading systemd daemon..."
if ! sudo systemctl daemon-reload; then
  echo "[-] CRITICAL: systemctl daemon-reload failed during rollback!" >&2
  RESTORE_FAILURES=$((RESTORE_FAILURES + 1))
fi

if [ "${RESTORE_FAILURES}" -gt 0 ]; then
  echo "[-] CRITICAL: Restoration encountered ${RESTORE_FAILURES} failure(s)! Aborting before backup removal." >&2
  exit 1
fi

echo ""
echo "=== STEP 2: VERIFYING ROLLBACK OUTCOME ==="

# Verification 2.1: Restored unit file contains mandatory --no-alert
if ! grep -qF 'dlq_watchdog.cjs --no-alert' "${SERVICE_DEST}" 2>/dev/null; then
  echo "[-] ERROR: Restored service unit missing mandatory --no-alert flag!" >&2
  exit 1
fi
echo "[+] Service unit verified: contains --no-alert flag."

# Verification 2.2: Effective installed properties via systemctl show
EFFECTIVE_EXEC=$(systemctl show "${SERVICE_NAME}" -p ExecStart --value 2>/dev/null || echo "unknown")
if ! echo "${EFFECTIVE_EXEC}" | grep -q -- '--no-alert'; then
  echo "[-] ERROR: Effective installed ExecStart does NOT contain --no-alert flag!" >&2
  exit 1
fi
echo "[+] Effective ExecStart verified: contains --no-alert."

EFFECTIVE_ENV=$(systemctl show "${SERVICE_NAME}" -p EnvironmentFiles --value 2>/dev/null || echo "")
if echo "${EFFECTIVE_ENV}" | grep -q "${ENV_FILE}"; then
  echo "[-] ERROR: Effective installed unit still references ${ENV_FILE} in EnvironmentFiles!" >&2
  exit 1
fi
echo "[+] Effective EnvironmentFiles verified: Stage 2 environment file unbound."

# Verification 2.3: Watchdog timer active and enabled
CHECK_TIMER=$(systemctl is-active "${TIMER_NAME}" 2>/dev/null || echo "inactive")
CHECK_TIMER_EN=$(systemctl is-enabled "${TIMER_NAME}" 2>/dev/null || echo "disabled")
if [ "${CHECK_TIMER}" != "active" ] || [ "${CHECK_TIMER_EN}" != "enabled" ]; then
  echo "[-] ERROR: ${TIMER_NAME} is not active/enabled after rollback (active=${CHECK_TIMER}, enabled=${CHECK_TIMER_EN})!" >&2
  exit 1
fi
echo "[+] Watchdog timer confirmed active and enabled."

# Verification 2.4: DLQ worker timer active and enabled
DLQ_ACT=$(systemctl is-active edclipse-dlq.timer 2>/dev/null || echo "inactive")
DLQ_EN=$(systemctl is-enabled edclipse-dlq.timer 2>/dev/null || echo "disabled")
if [ "${DLQ_ACT}" != "active" ] || [ "${DLQ_EN}" != "enabled" ]; then
  echo "[-] ERROR: Existing edclipse-dlq.timer is not active/enabled (active=${DLQ_ACT}, enabled=${DLQ_EN})!" >&2
  exit 1
fi
echo "[+] Existing DLQ worker timer confirmed active and enabled."

# Step 3: Only delete backup file AFTER 100% verification passes
if [ -f "${SERVICE_BAK}" ]; then
  echo "[*] Cleaning up Stage 1 backup file after full verification..."
  sudo rm -f "${SERVICE_BAK}"
  echo "[+] Backup file removed cleanly."
fi

ROLLBACK_SUCCESS=true
echo ""
echo "=============================================================================="
echo "[+] STAGE 2 ROLLBACK COMPLETED CLEANLY WITH ZERO ERRORS"
echo "[+] DLQ Watchdog restored to Stage 1 read-only observation mode (--no-alert)."
echo "=============================================================================="
exit 0
