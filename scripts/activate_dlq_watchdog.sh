#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — STAGE 1 PRODUCTION DLQ WATCHDOG ACTIVATION & VERIFICATION (50B)
# ==============================================================================
# Target: Controlled installation and scheduled observation of edclipse-dlq-watchdog.timer
# Governance: Edclipse Master Rule 17 & Master Rule 18 (Founder Directives 50, 50A, 50B)
#
# Mandatory Operational Controls (Directives 50, 50A, 50B):
# 1. Non-root user guard: Must be executed as 'edclipse' (NEVER 'sudo bash ...')
# 2. Strict --confirm command-line interlock required
# 3. Exact SHA-256 pinning for unit definitions and watchdog scripts
# 4. Comprehensive read-only Pre-Activation Gate (fail-closed on web restarts != 0,
#    HTTP != 200, container state != running, destination unit conflict, checksums)
# 5. Atomic installation with rollback integrity: eliminates interruption windows
#    between unit-file renames and bookkeeping, removes every newly created unit file
#    even if bookkeeping was interrupted, preserves all pre-existing systemd files,
#    counts and reports any failure to stop service, remove temporary files, disable timer,
#    or reload systemd, and preserves signal exit codes (130 on INT, 143 on TERM).
# 6. Scheduled-pass identity: authentic timer-triggered passes, distinct non-empty
#    InvocationIDs, strictly monotonic timestamps, correlated log slices.
# 7. Full 6-dimension verification, financial integrity (10/10 PASS), zero residual
#    processes, and existing DLQ timer health verified on EACH pass.
# 8. Decoupled safety: Zero impact on existing edclipse-dlq.timer or production web.
# ==============================================================================

set -euo pipefail

APP_DIR="${APP_DIR:-/home/edclipse/Edclipse}"
SERVICE_NAME="edclipse-dlq-watchdog.service"
TIMER_NAME="edclipse-dlq-watchdog.timer"
SYSTEMD_DIR="${SYSTEMD_DEST_DIR:-/etc/systemd/system}"
SERVICE_DEST="${SYSTEMD_DIR}/${SERVICE_NAME}"
TIMER_DEST="${SYSTEMD_DIR}/${TIMER_NAME}"
WATCHDOG_LOG="${APP_DIR}/logs/dlq_watchdog.log"
DLQ_WORKER_LOG="${APP_DIR}/logs/dlq_worker.log"
HTTP_ENDPOINT="${HTTP_ENDPOINT:-https://edclipse.com}"
SCHEDULE_TIMEOUT="${SCHEDULE_TIMEOUT:-720}"

EXPECTED_SERVICE_SHA="3fbc39ba8adb1745b34846054706fc64678e72469c615fee709cd706ccf416ff"
EXPECTED_TIMER_SHA="c5164c2630c7313cea2343870e87d1b8c96a963368259fa6e9041c57d7292ee1"
EXPECTED_WATCHDOG_SHA="a27b707af54fd0fd658164da248f1758e6a4a6b2eb82793b0248e371b2436dfa"
EXPECTED_FIN_INTEGRITY_SHA="7d39a64ed318afc2d0e376a18e85b62639daaf7de982a430875f0d8ad1180712"

# ------------------------------------------------------------------------------
# 1. INVOCATION & USER VALIDATION
# ------------------------------------------------------------------------------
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
  echo "[-] ERROR: This script activates the production DLQ watchdog systemd timer." >&2
  echo "[-] You must pass --confirm under Founder Directive 50 authorization." >&2
  echo "[-] Usage: bash $0 --confirm" >&2
  exit 1
fi

echo "[+] Validating sudo access..."
if ! sudo -v; then
  echo "[-] ERROR: sudo authentication failed. Aborting." >&2
  exit 1
fi

# ------------------------------------------------------------------------------
# 2. STATE TRACKING & DETERMINISTIC ROLLBACK TRAP (Directive 50A § 1)
# ------------------------------------------------------------------------------
SERVICE_PREEXISTED=false
TIMER_PREEXISTED=false
SERVICE_COPIED=false
TIMER_COPIED=false
SERVICE_INSTALLED=false
TIMER_INSTALLED=false
TIMER_ENABLED=false
TIMER_STARTED=false
ACTIVATION_SUCCESS=false
ROLLBACK_EXECUTED=false
INTERRUPTED_SIGNAL=""

# Check pre-existing status before any operation
if [ -e "${SERVICE_DEST}" ]; then SERVICE_PREEXISTED=true; fi
if [ -e "${TIMER_DEST}" ]; then TIMER_PREEXISTED=true; fi

parse_epoch() {
  local ts="$1"
  if [ -z "${ts}" ] || [ "${ts}" = "n/a" ] || [ "${ts}" = "unknown" ]; then
    echo "0"
    return
  fi
  date -d "${ts}" +%s 2>/dev/null || echo "0"
}

check_residual_watchdog_processes() {
  # Matches genuine node dlq_watchdog execution while ignoring this script, tests, and editors
  pgrep -f "node.*dlq_watchdog\.cjs" 2>/dev/null || true
}

rollback() {
  local orig_exit=$?
  if [ "$ROLLBACK_EXECUTED" = "true" ]; then
    return 0
  fi
  ROLLBACK_EXECUTED=true

  if [ "$ACTIVATION_SUCCESS" = "true" ]; then
    return 0
  fi

  # Determine exit status to preserve (SIGINT=130, SIGTERM=143, or non-zero error)
  local final_exit="${orig_exit}"
  if [ -n "${INTERRUPTED_SIGNAL}" ]; then
    if [ "${INTERRUPTED_SIGNAL}" = "INT" ]; then
      final_exit=130
    elif [ "${INTERRUPTED_SIGNAL}" = "TERM" ]; then
      final_exit=143
    fi
  elif [ "${final_exit}" -eq 0 ]; then
    final_exit=1
  fi

  echo ""
  echo "======================================================================"
  echo "[-] ACTIVATION FAILED OR INTERRUPTED (Exit Code: ${final_exit})"
  echo "[-] Initiating deterministic decoupled rollback of watchdog units..."
  echo "======================================================================"

  local rollback_failures=0

  # 1. Stop timer if started
  if [ "$TIMER_STARTED" = "true" ]; then
    echo "[*] Stopping ${TIMER_NAME}..."
    if ! sudo systemctl stop "${TIMER_NAME}" 2>/dev/null; then
      echo "[-] WARNING: Failed to stop ${TIMER_NAME}" >&2
      rollback_failures=$((rollback_failures + 1))
    fi
  fi

  # 2. Disable timer if enabled
  if [ "$TIMER_ENABLED" = "true" ]; then
    echo "[*] Disabling ${TIMER_NAME}..."
    if ! sudo systemctl disable "${TIMER_NAME}" 2>/dev/null; then
      echo "[-] WARNING: Failed to disable ${TIMER_NAME}" >&2
      rollback_failures=$((rollback_failures + 1))
    fi
  fi

  # 3. Stop watchdog service if active or installed
  if [ "$SERVICE_PREEXISTED" != "true" ]; then
    local svc_active
    svc_active=$(systemctl is-active "${SERVICE_NAME}" 2>/dev/null || echo "inactive")
    if [ "${svc_active}" = "active" ] || [ "${svc_active}" = "activating" ] || [ "$SERVICE_COPIED" = "true" ] || [ -e "${SERVICE_DEST}" ]; then
      echo "[*] Stopping ${SERVICE_NAME}..."
      if ! sudo systemctl stop "${SERVICE_NAME}" 2>/dev/null; then
        echo "[-] WARNING: Failed to stop ${SERVICE_NAME}" >&2
        rollback_failures=$((rollback_failures + 1))
      fi
    fi
  fi

  # 4. Remove temporary / partially created files
  for tmp_file in "${SERVICE_DEST}.tmp" "${TIMER_DEST}.tmp"; do
    if [ -e "${tmp_file}" ] || [ -L "${tmp_file}" ]; then
      echo "[*] Removing temporary file: ${tmp_file}..."
      if ! sudo rm -f "${tmp_file}" 2>/dev/null; then
        echo "[-] WARNING: Failed to remove temporary file: ${tmp_file}" >&2
        rollback_failures=$((rollback_failures + 1))
      fi
    fi
  done

  # 5. Remove unit files created by this run ONLY (never touch pre-existing)
  # Handles cases where installation was interrupted before bookkeeping completed
  if [ "$SERVICE_PREEXISTED" != "true" ] && { [ "$SERVICE_COPIED" = "true" ] || [ -e "${SERVICE_DEST}" ]; }; then
    echo "[*] Removing installed ${SERVICE_DEST}..."
    if ! sudo rm -f "${SERVICE_DEST}" 2>/dev/null; then
      echo "[-] WARNING: Failed to remove ${SERVICE_DEST}" >&2
      rollback_failures=$((rollback_failures + 1))
    fi
  fi

  if [ "$TIMER_PREEXISTED" != "true" ] && { [ "$TIMER_COPIED" = "true" ] || [ -e "${TIMER_DEST}" ]; }; then
    echo "[*] Removing installed ${TIMER_DEST}..."
    if ! sudo rm -f "${TIMER_DEST}" 2>/dev/null; then
      echo "[-] WARNING: Failed to remove ${TIMER_DEST}" >&2
      rollback_failures=$((rollback_failures + 1))
    fi
  fi

  # 6. Reload daemon
  echo "[*] Reloading systemd daemon..."
  if ! sudo systemctl daemon-reload 2>/dev/null; then
    echo "[-] WARNING: systemctl daemon-reload failed during rollback" >&2
    rollback_failures=$((rollback_failures + 1))
  fi

  # 7. Verify rollback state
  echo "[*] Verifying rollback outcome..."
  local check_timer_active
  check_timer_active=$(systemctl is-active "${TIMER_NAME}" 2>/dev/null || echo "inactive")
  if [ "${check_timer_active}" = "active" ]; then
    echo "[-] ERROR: ${TIMER_NAME} is still active after rollback!" >&2
    rollback_failures=$((rollback_failures + 1))
  fi

  local check_timer_enabled
  check_timer_enabled=$(systemctl is-enabled "${TIMER_NAME}" 2>/dev/null || echo "disabled")
  if [ "${check_timer_enabled}" = "enabled" ]; then
    echo "[-] ERROR: ${TIMER_NAME} is still enabled after rollback!" >&2
    rollback_failures=$((rollback_failures + 1))
  fi

  if [ "$SERVICE_PREEXISTED" != "true" ] && [ -e "${SERVICE_DEST}" ]; then
    echo "[-] ERROR: ${SERVICE_DEST} still exists after rollback!" >&2
    rollback_failures=$((rollback_failures + 1))
  fi

  if [ "$TIMER_PREEXISTED" != "true" ] && [ -e "${TIMER_DEST}" ]; then
    echo "[-] ERROR: ${TIMER_DEST} still exists after rollback!" >&2
    rollback_failures=$((rollback_failures + 1))
  fi

  for tmp_file in "${SERVICE_DEST}.tmp" "${TIMER_DEST}.tmp"; do
    if [ -e "${tmp_file}" ] || [ -L "${tmp_file}" ]; then
      echo "[-] ERROR: Temporary file ${tmp_file} still exists after rollback!" >&2
      rollback_failures=$((rollback_failures + 1))
    fi
  done

  # 8. Verify existing DLQ worker timer remains active and healthy
  echo "[*] Verifying existing edclipse-dlq.timer status after rollback..."
  local dlq_active
  dlq_active=$(systemctl is-active edclipse-dlq.timer 2>/dev/null || echo "inactive")
  local dlq_enabled
  dlq_enabled=$(systemctl is-enabled edclipse-dlq.timer 2>/dev/null || echo "disabled")
  if [ "${dlq_active}" != "active" ] || [ "${dlq_enabled}" != "enabled" ]; then
    echo "[-] CRITICAL: Existing edclipse-dlq.timer was compromised during rollback (active=${dlq_active}, enabled=${dlq_enabled})!" >&2
    rollback_failures=$((rollback_failures + 1))
  else
    echo "[+] Existing edclipse-dlq.timer verified: active=${dlq_active}, enabled=${dlq_enabled}."
  fi

  # 9. Verify production web container health
  local web_status
  web_status=$(docker inspect --format '{{.State.Status}}' edclipse_web 2>/dev/null || echo "unknown")
  if [ "${web_status}" != "running" ]; then
    echo "[-] CRITICAL: Production web container is in '${web_status}' state after rollback!" >&2
    rollback_failures=$((rollback_failures + 1))
  else
    echo "[+] Production web container confirmed running."
  fi

  if [ "${rollback_failures}" -gt 0 ]; then
    echo ""
    echo "[-] CRITICAL: Rollback encountered ${rollback_failures} errors! System may be in an inconsistent state." >&2
  else
    echo ""
    echo "[+] Rollback completed cleanly with 0 errors. System returned to pre-activation baseline."
  fi

  trap - EXIT INT TERM
  exit "${final_exit}"
}

trap 'INTERRUPTED_SIGNAL="INT"; rollback' INT
trap 'INTERRUPTED_SIGNAL="TERM"; rollback' TERM
trap rollback EXIT

# ------------------------------------------------------------------------------
# 3. PRE-ACTIVATION GATE (Directive 50A § 4)
# ------------------------------------------------------------------------------
echo ""
echo "=== STEP 1: PRE-ACTIVATION GATE CHECKS ==="

SERVICE_SRC="${APP_DIR}/scripts/systemd/${SERVICE_NAME}"
TIMER_SRC="${APP_DIR}/scripts/systemd/${TIMER_NAME}"
WATCHDOG_SCRIPT="${APP_DIR}/scripts/dlq_watchdog.cjs"
FIN_SCRIPT="${APP_DIR}/scripts/verify_financial_integrity.cjs"

# Check 1.1: File presence
echo "[*] Checking presence of deployment templates and scripts..."
for req_file in "${SERVICE_SRC}" "${TIMER_SRC}" "${WATCHDOG_SCRIPT}" "${FIN_SCRIPT}"; do
  if [ ! -f "${req_file}" ]; then
    echo "[-] ERROR: Required file missing: ${req_file}" >&2
    exit 1
  fi
done
echo "[+] All required files present in repository."

# Check 1.2: Checksum Pinning
echo "[*] Checking SHA-256 checksums..."
calc_sha() {
  sha256sum "$1" | awk '{print $1}'
}

if [ "$(calc_sha "${SERVICE_SRC}")" != "${EXPECTED_SERVICE_SHA}" ]; then
  echo "[-] ERROR: Service template SHA-256 mismatch!" >&2
  exit 1
fi
if [ "$(calc_sha "${TIMER_SRC}")" != "${EXPECTED_TIMER_SHA}" ]; then
  echo "[-] ERROR: Timer template SHA-256 mismatch!" >&2
  exit 1
fi
if [ "$(calc_sha "${WATCHDOG_SCRIPT}")" != "${EXPECTED_WATCHDOG_SHA}" ]; then
  echo "[-] ERROR: dlq_watchdog.cjs SHA-256 mismatch!" >&2
  exit 1
fi
if [ "$(calc_sha "${FIN_SCRIPT}")" != "${EXPECTED_FIN_INTEGRITY_SHA}" ]; then
  echo "[-] ERROR: verify_financial_integrity.cjs SHA-256 mismatch!" >&2
  exit 1
fi
echo "[+] SHA-256 checksums verified 100% green."

# Check 1.3: Existing DLQ timer must be enabled and active
echo "[*] Checking existing edclipse-dlq.timer status..."
DLQ_EN=$(systemctl is-enabled edclipse-dlq.timer 2>/dev/null || echo "disabled")
DLQ_ACT=$(systemctl is-active edclipse-dlq.timer 2>/dev/null || echo "inactive")
if [ "${DLQ_EN}" != "enabled" ] || [ "${DLQ_ACT}" != "active" ]; then
  echo "[-] ERROR: Existing edclipse-dlq.timer is not healthy (enabled=${DLQ_EN}, active=${DLQ_ACT})!" >&2
  exit 1
fi
echo "[+] Existing edclipse-dlq.timer verified: enabled and active."

# Check 1.4: Latest DLQ worker execution was successful
echo "[*] Checking latest DLQ worker execution..."
LATEST_DLQ_RESULT=$(systemctl show edclipse-dlq.service -p Result --value 2>/dev/null || echo "unknown")
LATEST_DLQ_STATUS=$(systemctl show edclipse-dlq.service -p ExecMainStatus --value 2>/dev/null || echo "-1")
if [ "${LATEST_DLQ_RESULT}" != "success" ] || [ "${LATEST_DLQ_STATUS}" != "0" ]; then
  echo "[-] ERROR: Latest DLQ worker execution did not succeed (Result=${LATEST_DLQ_RESULT}, ExecMainStatus=${LATEST_DLQ_STATUS})!" >&2
  exit 1
fi
echo "[+] Latest DLQ worker execution verified: Result=success, ExecMainStatus=0."

# Check 1.5: Financial integrity baseline passes 10/10
echo "[*] Running programmatic financial integrity check on live database..."
if ! node "${FIN_SCRIPT}" > /dev/null 2>&1; then
  echo "[-] ERROR: Pre-activation financial integrity verification failed!" >&2
  exit 1
fi
echo "[+] Financial integrity: 10/10 PASS."

# Check 1.6: Web container health and strict zero-restart enforcement (Directive 50A § 4)
echo "[*] Checking production web container health..."
WEB_CONTAINER_STATE=$(docker inspect --format '{{.State.Status}}' edclipse_web 2>/dev/null || echo "unknown")
WEB_RESTART_COUNT=$(docker inspect --format '{{.RestartCount}}' edclipse_web 2>/dev/null || echo "-1")

if [ "${WEB_CONTAINER_STATE}" != "running" ]; then
  echo "[-] ERROR: edclipse_web is NOT running (State: ${WEB_CONTAINER_STATE})!" >&2
  exit 1
fi

if [ -z "${WEB_RESTART_COUNT}" ] || ! [[ "${WEB_RESTART_COUNT}" =~ ^[0-9]+$ ]] || [ "${WEB_RESTART_COUNT}" -ne 0 ]; then
  echo "[-] ERROR: edclipse_web has unexpected or invalid restart count ('${WEB_RESTART_COUNT}' != 0)!" >&2
  exit 1
fi

HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" "${HTTP_ENDPOINT}" || echo "000")
if [ "${HTTP_CODE}" != "200" ]; then
  echo "[-] ERROR: Public HTTPS endpoint ${HTTP_ENDPOINT} returned ${HTTP_CODE} (expected 200)!" >&2
  exit 1
fi
echo "[+] Production web confirmed: running, 0 restarts, HTTP 200 OK."

# Check 1.7: Target units must NOT already exist
echo "[*] Verifying destination systemd directory has no conflicting units..."
if [ -e "${SERVICE_DEST}" ] || [ -e "${TIMER_DEST}" ]; then
  echo "[-] ERROR: Conflicting units already exist in ${SYSTEMD_DIR}! Pre-existing files will not be overwritten." >&2
  exit 1
fi
echo "[+] Destination directory verified clean."

# Check 1.8: Service template ExecStart contains --no-alert
echo "[*] Verifying service unit template explicitly contains --no-alert..."
if ! grep -F -q 'dlq_watchdog.cjs --no-alert' "${SERVICE_SRC}"; then
  echo "[-] ERROR: Service template missing mandatory --no-alert flag!" >&2
  exit 1
fi
echo "[+] Service ExecStart verified with --no-alert."

# Check 1.9: Watchdog log file permissions, ownership, and writability (Directive 50D § 4)
echo "[*] Verifying watchdog log file permissions, ownership, and writability..."
mkdir -p "${APP_DIR}/logs"
if [ ! -f "${WATCHDOG_LOG}" ]; then
  touch "${WATCHDOG_LOG}"
fi
sudo chown edclipse:edclipse "${WATCHDOG_LOG}" 2>/dev/null || chown edclipse:edclipse "${WATCHDOG_LOG}" 2>/dev/null || true
chmod 640 "${WATCHDOG_LOG}" 2>/dev/null || true

if [ ! -w "${WATCHDOG_LOG}" ]; then
  echo "[-] ERROR: Watchdog log file ${WATCHDOG_LOG} is not writable by $(id -un)!" >&2
  exit 1
fi
echo "[+] Watchdog log file verified: writable by edclipse (mode $(stat -c '%a' "${WATCHDOG_LOG}" 2>/dev/null || echo '0640'))."
echo "[+] All Pre-Activation Gate checks PASSED."

# ------------------------------------------------------------------------------
# 4. CONTROLLED INSTALLATION (Directive 50A § 1)
# ------------------------------------------------------------------------------
echo ""
echo "=== STEP 2: CONTROLLED INSTALLATION ==="

# Record pre-activation invocation ID if service ever ran in the past
PRE_ACTIVATION_INVOCATION=$(systemctl show "${SERVICE_NAME}" -p InvocationID --value 2>/dev/null || echo "")
ACTIVATION_START_EPOCH=$(date +%s)

echo "[*] Copying unit files atomically to ${SYSTEMD_DIR}..."
# Use .tmp + atomic move to avoid leaving corrupted partial files on abort
# Set tracking flags before move to eliminate post-rename interruption window (Directive 50B § 1)
sudo cp "${SERVICE_SRC}" "${SERVICE_DEST}.tmp"
SERVICE_COPIED=true
sudo mv "${SERVICE_DEST}.tmp" "${SERVICE_DEST}"
SERVICE_INSTALLED=true

sudo cp "${TIMER_SRC}" "${TIMER_DEST}.tmp"
TIMER_COPIED=true
sudo mv "${TIMER_DEST}.tmp" "${TIMER_DEST}"
TIMER_INSTALLED=true

echo "[*] Setting ownership to root:root and permissions to 0644..."
sudo chown root:root "${SERVICE_DEST}" "${TIMER_DEST}"
sudo chmod 0644 "${SERVICE_DEST}" "${TIMER_DEST}"

echo "[*] Reloading systemd daemon..."
sudo systemctl daemon-reload

echo "[*] Verifying installed systemd unit syntax..."
systemd-analyze verify "${SERVICE_DEST}" "${TIMER_DEST}"
echo "[+] Unit syntax verified clean via systemd-analyze."

echo "[*] Enabling ${TIMER_NAME}..."
sudo systemctl enable "${TIMER_NAME}"
TIMER_ENABLED=true

echo "[*] Starting ${TIMER_NAME}..."
sudo systemctl start "${TIMER_NAME}"
TIMER_STARTED=true

TIMER_STATE=$(systemctl is-active "${TIMER_NAME}")
if [ "${TIMER_STATE}" != "active" ]; then
  echo "[-] ERROR: ${TIMER_NAME} failed to reach active state (current: ${TIMER_STATE})!" >&2
  exit 1
fi
echo "[+] ${TIMER_NAME} is active (waiting)."

# ------------------------------------------------------------------------------
# 5. FIRST SCHEDULED EXECUTION OBSERVATION (Directive 50A § 2 & § 3)
# ------------------------------------------------------------------------------
echo ""
echo "=== STEP 3: OBSERVING FIRST SCHEDULED EXECUTION ==="

NEXT_TRIGGER=$(systemctl list-timers "${TIMER_NAME}" --no-legend 2>/dev/null | awk '{print $3, $4}' || echo "unknown")
echo "[+] Watchdog timer registered next scheduled trigger: ${NEXT_TRIGGER}"

PRE_LOG_LINES=0
if [ -f "${WATCHDOG_LOG}" ]; then
  PRE_LOG_LINES=$(wc -l < "${WATCHDOG_LOG}" | tr -d ' ')
fi

echo "[*] Waiting for first scheduled pass to trigger (timeout ${SCHEDULE_TIMEOUT}s)..."
START_WAIT=$(date +%s)

while true; do
  NOW=$(date +%s)
  ELAPSED=$((NOW - START_WAIT))
  if [ "${ELAPSED}" -gt "${SCHEDULE_TIMEOUT}" ]; then
    echo "[-] ERROR: Timed out waiting for first scheduled watchdog pass!" >&2
    exit 1
  fi

  CURRENT_LOG_LINES=0
  if [ -f "${WATCHDOG_LOG}" ]; then
    CURRENT_LOG_LINES=$(wc -l < "${WATCHDOG_LOG}" | tr -d ' ')
  fi

  SERVICE_STATE=$(systemctl show "${SERVICE_NAME}" -p ActiveState --value 2>/dev/null || echo "unknown")

  if [ "${CURRENT_LOG_LINES}" -gt "${PRE_LOG_LINES}" ] || [ "${SERVICE_STATE}" = "activating" ] || [ "${SERVICE_STATE}" = "active" ]; then
    echo "[+] First execution detected in progress..."
    break
  fi

  sleep 5
done

echo "[*] Waiting for service to reach terminal state (inactive/dead)..."
SERVICE_DONE=false
WAIT_DONE=0
while [ "${WAIT_DONE}" -lt 60 ]; do
  STATE=$(systemctl show "${SERVICE_NAME}" -p ActiveState --value 2>/dev/null || echo "unknown")
  if [ "${STATE}" = "inactive" ] || [ "${STATE}" = "failed" ]; then
    SERVICE_DONE=true
    break
  fi
  sleep 2
  WAIT_DONE=$((WAIT_DONE + 2))
done

if [ "${SERVICE_DONE}" != "true" ]; then
  echo "[-] ERROR: First pass service did not reach terminal state within 60s!" >&2
  exit 1
fi

POST_LOG_LINES=0
if [ -f "${WATCHDOG_LOG}" ]; then
  POST_LOG_LINES=$(wc -l < "${WATCHDOG_LOG}" | tr -d ' ')
fi

# Identity verification for Pass 1 (Directive 50A § 2)
PASS1_INVOCATION=$(systemctl show "${SERVICE_NAME}" -p InvocationID --value 2>/dev/null || echo "")
PASS1_RESULT=$(systemctl show "${SERVICE_NAME}" -p Result --value 2>/dev/null || echo "unknown")
PASS1_STATUS=$(systemctl show "${SERVICE_NAME}" -p ExecMainStatus --value 2>/dev/null || echo "-1")
PASS1_START=$(systemctl show "${SERVICE_NAME}" -p ExecMainStartTimestamp --value 2>/dev/null || echo "")
PASS1_EXIT=$(systemctl show "${SERVICE_NAME}" -p ExecMainExitTimestamp --value 2>/dev/null || echo "")
PASS1_START_EPOCH=$(parse_epoch "${PASS1_START}")
PASS1_EXIT_EPOCH=$(parse_epoch "${PASS1_EXIT}")

echo "[+] Pass 1 Telemetry: InvocationID=${PASS1_INVOCATION}, Result=${PASS1_RESULT}, Status=${PASS1_STATUS}"
echo "[+] Pass 1 Start: ${PASS1_START} (Epoch: ${PASS1_START_EPOCH})"

if [ -z "${PASS1_INVOCATION}" ] || [ "${PASS1_INVOCATION}" = "n/a" ]; then
  echo "[-] ERROR: Pass 1 InvocationID is empty or missing!" >&2
  exit 1
fi

if [ -n "${PRE_ACTIVATION_INVOCATION}" ] && [ "${PASS1_INVOCATION}" = "${PRE_ACTIVATION_INVOCATION}" ]; then
  echo "[-] ERROR: Pass 1 InvocationID matches stale pre-activation invocation!" >&2
  exit 1
fi

if [ "${PASS1_START_EPOCH}" -lt "$((ACTIVATION_START_EPOCH - 5))" ]; then
  echo "[-] ERROR: Pass 1 start timestamp (${PASS1_START_EPOCH}) predates activation start (${ACTIVATION_START_EPOCH})!" >&2
  exit 1
fi

if [ "${PASS1_RESULT}" != "success" ] || [ "${PASS1_STATUS}" != "0" ]; then
  echo "[-] ERROR: Pass 1 service exited with error (Result=${PASS1_RESULT}, Status=${PASS1_STATUS})!" >&2
  exit 1
fi

# Correlate log slice for Pass 1
PASS1_SLICE_LINES=$((POST_LOG_LINES - PRE_LOG_LINES))
if [ "${PASS1_SLICE_LINES}" -le 0 ]; then
  echo "[-] ERROR: No log lines generated during Pass 1 execution!" >&2
  exit 1
fi

PASS1_LOG_CONTENT=$(tail -n +"$((PRE_LOG_LINES + 1))" "${WATCHDOG_LOG}" | head -n "${PASS1_SLICE_LINES}")
PASS1_AUDIT_TS=$(echo "${PASS1_LOG_CONTENT}" | grep -oE '=== EDCLIPSE DLQ WATCHDOG AUDIT \[[^]]+\] ===' | sed -E 's/.*\[([^]]+)\].*/\1/' | tail -n 1 || true)
PASS1_AUDIT_EPOCH=$(parse_epoch "${PASS1_AUDIT_TS}")

if [ -z "${PASS1_AUDIT_TS}" ] || [ "${PASS1_AUDIT_EPOCH}" -eq 0 ]; then
  echo "[-] ERROR: Pass 1 log slice does not contain valid audit header timestamp!" >&2
  exit 1
fi

# Skew tolerance: audit timestamp must match service start within 15s
SKEW1=$((PASS1_AUDIT_EPOCH - PASS1_START_EPOCH))
if [ "${SKEW1}" -lt -15 ] || [ "${SKEW1}" -gt 15 ]; then
  echo "[-] ERROR: Pass 1 audit log timestamp skew too large (${SKEW1}s difference between log and service start)!" >&2
  exit 1
fi

# Full 6-dimension verification for Pass 1 (Directive 50A § 3)
echo "[*] Verifying all 6 health dimensions in Pass 1 log slice..."
for dim in "TIMER_STATUS" "EXECUTION_RECENCY" "WORKER_HEALTH" "CONTAINER_CLEANUP" "QUARANTINED_JOBS" "FINANCIAL_INTEGRITY"; do
  if ! echo "${PASS1_LOG_CONTENT}" | grep -q "\[PASS\] ${dim}"; then
    echo "[-] ERROR: Pass 1 log slice missing [PASS] for dimension ${dim}!" >&2
    exit 1
  fi
done

if ! echo "${PASS1_LOG_CONTENT}" | grep -q "Overall Health: HEALTHY"; then
  echo "[-] ERROR: Pass 1 log slice does not report 'Overall Health: HEALTHY'!" >&2
  exit 1
fi

# Independent verification checks after Pass 1
if ! node "${FIN_SCRIPT}" > /dev/null 2>&1; then
  echo "[-] ERROR: Financial integrity check failed following Pass 1!" >&2
  exit 1
fi

RESIDUAL_WATCHDOG1=$(check_residual_watchdog_processes)
if [ -n "${RESIDUAL_WATCHDOG1}" ]; then
  echo "[-] ERROR: Residual watchdog process detected following Pass 1 (PIDs: ${RESIDUAL_WATCHDOG1})!" >&2
  exit 1
fi

if [ "$(systemctl is-active edclipse-dlq.timer 2>/dev/null || echo "inactive")" != "active" ]; then
  echo "[-] ERROR: Existing edclipse-dlq.timer became inactive after Pass 1!" >&2
  exit 1
fi

echo "[+] PASS 1 COMPLETE & FULLY VERIFIED (100% green)."

# ------------------------------------------------------------------------------
# 6. SECOND SCHEDULED EXECUTION OBSERVATION (Directive 50A § 2 & § 3)
# ------------------------------------------------------------------------------
echo ""
echo "=== STEP 4: OBSERVING SECOND SCHEDULED EXECUTION ==="

NEXT_TRIGGER2=$(systemctl list-timers "${TIMER_NAME}" --no-legend 2>/dev/null | awk '{print $3, $4}' || echo "unknown")
echo "[+] Watchdog timer registered second scheduled trigger: ${NEXT_TRIGGER2}"

PRE_LOG_LINES2="${POST_LOG_LINES}"

echo "[*] Waiting for second scheduled pass to trigger (timeout ${SCHEDULE_TIMEOUT}s)..."
START_WAIT2=$(date +%s)

while true; do
  NOW=$(date +%s)
  ELAPSED=$((NOW - START_WAIT2))
  if [ "${ELAPSED}" -gt "${SCHEDULE_TIMEOUT}" ]; then
    echo "[-] ERROR: Timed out waiting for second scheduled watchdog pass!" >&2
    exit 1
  fi

  CURRENT_LOG_LINES2=0
  if [ -f "${WATCHDOG_LOG}" ]; then
    CURRENT_LOG_LINES2=$(wc -l < "${WATCHDOG_LOG}" | tr -d ' ')
  fi

  SERVICE_STATE2=$(systemctl show "${SERVICE_NAME}" -p ActiveState --value 2>/dev/null || echo "unknown")

  if [ "${CURRENT_LOG_LINES2}" -gt "${PRE_LOG_LINES2}" ] || [ "${SERVICE_STATE2}" = "activating" ] || [ "${SERVICE_STATE2}" = "active" ]; then
    echo "[+] Second execution detected in progress..."
    break
  fi

  sleep 5
done

echo "[*] Waiting for second pass to reach terminal state (inactive/dead)..."
SERVICE_DONE2=false
WAIT_DONE2=0
while [ "${WAIT_DONE2}" -lt 60 ]; do
  STATE=$(systemctl show "${SERVICE_NAME}" -p ActiveState --value 2>/dev/null || echo "unknown")
  if [ "${STATE}" = "inactive" ] || [ "${STATE}" = "failed" ]; then
    SERVICE_DONE2=true
    break
  fi
  sleep 2
  WAIT_DONE2=$((WAIT_DONE2 + 2))
done

if [ "${SERVICE_DONE2}" != "true" ]; then
  echo "[-] ERROR: Second pass service did not reach terminal state within 60s!" >&2
  exit 1
fi

POST_LOG_LINES2=0
if [ -f "${WATCHDOG_LOG}" ]; then
  POST_LOG_LINES2=$(wc -l < "${WATCHDOG_LOG}" | tr -d ' ')
fi

# Identity verification for Pass 2 (Directive 50A § 2)
PASS2_INVOCATION=$(systemctl show "${SERVICE_NAME}" -p InvocationID --value 2>/dev/null || echo "")
PASS2_RESULT=$(systemctl show "${SERVICE_NAME}" -p Result --value 2>/dev/null || echo "unknown")
PASS2_STATUS=$(systemctl show "${SERVICE_NAME}" -p ExecMainStatus --value 2>/dev/null || echo "-1")
PASS2_START=$(systemctl show "${SERVICE_NAME}" -p ExecMainStartTimestamp --value 2>/dev/null || echo "")
PASS2_EXIT=$(systemctl show "${SERVICE_NAME}" -p ExecMainExitTimestamp --value 2>/dev/null || echo "")
PASS2_START_EPOCH=$(parse_epoch "${PASS2_START}")
PASS2_EXIT_EPOCH=$(parse_epoch "${PASS2_EXIT}")

echo "[+] Pass 2 Telemetry: InvocationID=${PASS2_INVOCATION}, Result=${PASS2_RESULT}, Status=${PASS2_STATUS}"
echo "[+] Pass 2 Start: ${PASS2_START} (Epoch: ${PASS2_START_EPOCH})"

if [ -z "${PASS2_INVOCATION}" ] || [ "${PASS2_INVOCATION}" = "n/a" ]; then
  echo "[-] ERROR: Pass 2 InvocationID is empty or missing!" >&2
  exit 1
fi

# Must be strictly distinct from Pass 1 and pre-activation
if [ "${PASS2_INVOCATION}" = "${PASS1_INVOCATION}" ]; then
  echo "[-] ERROR: Pass 2 InvocationID (${PASS2_INVOCATION}) is identical to Pass 1! (Not a fresh invocation)" >&2
  exit 1
fi

if [ -n "${PRE_ACTIVATION_INVOCATION}" ] && [ "${PASS2_INVOCATION}" = "${PRE_ACTIVATION_INVOCATION}" ]; then
  echo "[-] ERROR: Pass 2 InvocationID matches stale pre-activation invocation!" >&2
  exit 1
fi

# Monotonic advancement
if [ "${PASS2_START_EPOCH}" -le "${PASS1_START_EPOCH}" ]; then
  echo "[-] ERROR: Pass 2 start timestamp (${PASS2_START_EPOCH}) is not strictly newer than Pass 1 (${PASS1_START_EPOCH})!" >&2
  exit 1
fi

if [ "${PASS2_RESULT}" != "success" ] || [ "${PASS2_STATUS}" != "0" ]; then
  echo "[-] ERROR: Pass 2 service exited with error (Result=${PASS2_RESULT}, Status=${PASS2_STATUS})!" >&2
  exit 1
fi

# Correlate log slice for Pass 2
PASS2_SLICE_LINES=$((POST_LOG_LINES2 - PRE_LOG_LINES2))
if [ "${PASS2_SLICE_LINES}" -le 0 ]; then
  echo "[-] ERROR: No log lines generated during Pass 2 execution!" >&2
  exit 1
fi

PASS2_LOG_CONTENT=$(tail -n +"$((PRE_LOG_LINES2 + 1))" "${WATCHDOG_LOG}" | head -n "${PASS2_SLICE_LINES}")
PASS2_AUDIT_TS=$(echo "${PASS2_LOG_CONTENT}" | grep -oE '=== EDCLIPSE DLQ WATCHDOG AUDIT \[[^]]+\] ===' | sed -E 's/.*\[([^]]+)\].*/\1/' | tail -n 1 || true)
PASS2_AUDIT_EPOCH=$(parse_epoch "${PASS2_AUDIT_TS}")

if [ -z "${PASS2_AUDIT_TS}" ] || [ "${PASS2_AUDIT_EPOCH}" -eq 0 ]; then
  echo "[-] ERROR: Pass 2 log slice does not contain valid audit header timestamp!" >&2
  exit 1
fi

if [ "${PASS2_AUDIT_TS}" = "${PASS1_AUDIT_TS}" ]; then
  echo "[-] ERROR: Pass 2 audit timestamp is duplicated from Pass 1!" >&2
  exit 1
fi

SKEW2=$((PASS2_AUDIT_EPOCH - PASS2_START_EPOCH))
if [ "${SKEW2}" -lt -15 ] || [ "${SKEW2}" -gt 15 ]; then
  echo "[-] ERROR: Pass 2 audit log timestamp skew too large (${SKEW2}s)!" >&2
  exit 1
fi

# Full 6-dimension verification for Pass 2 (Directive 50A § 3)
echo "[*] Verifying all 6 health dimensions in Pass 2 log slice..."
for dim in "TIMER_STATUS" "EXECUTION_RECENCY" "WORKER_HEALTH" "CONTAINER_CLEANUP" "QUARANTINED_JOBS" "FINANCIAL_INTEGRITY"; do
  if ! echo "${PASS2_LOG_CONTENT}" | grep -q "\[PASS\] ${dim}"; then
    echo "[-] ERROR: Pass 2 log slice missing [PASS] for dimension ${dim}!" >&2
    exit 1
  fi
done

if ! echo "${PASS2_LOG_CONTENT}" | grep -q "Overall Health: HEALTHY"; then
  echo "[-] ERROR: Pass 2 log slice does not report 'Overall Health: HEALTHY'!" >&2
  exit 1
fi

# Independent verification checks after Pass 2
if ! node "${FIN_SCRIPT}" > /dev/null 2>&1; then
  echo "[-] ERROR: Financial integrity check failed following Pass 2!" >&2
  exit 1
fi

RESIDUAL_WATCHDOG2=$(check_residual_watchdog_processes)
if [ -n "${RESIDUAL_WATCHDOG2}" ]; then
  echo "[-] ERROR: Residual watchdog process detected following Pass 2 (PIDs: ${RESIDUAL_WATCHDOG2})!" >&2
  exit 1
fi

if [ "$(systemctl is-active edclipse-dlq.timer 2>/dev/null || echo "inactive")" != "active" ]; then
  echo "[-] ERROR: Existing edclipse-dlq.timer became inactive after Pass 2!" >&2
  exit 1
fi

echo "[+] PASS 2 COMPLETE & FULLY VERIFIED (100% green)."

# ------------------------------------------------------------------------------
# 7. FINAL ENFORCEMENT & SUCCESS BANNER (Directive 50A § 4)
# ------------------------------------------------------------------------------
echo ""
echo "=== STEP 5: FINAL SYSTEM INTEGRITY VERIFICATION ==="

# Confirm timers remain enabled and active
if [ "$(systemctl is-enabled "${TIMER_NAME}")" != "enabled" ] || [ "$(systemctl is-active "${TIMER_NAME}")" != "active" ]; then
  echo "[-] ERROR: ${TIMER_NAME} is not persistently enabled and active!" >&2
  exit 1
fi

if [ "$(systemctl is-enabled edclipse-dlq.timer)" != "enabled" ] || [ "$(systemctl is-active edclipse-dlq.timer)" != "active" ]; then
  echo "[-] ERROR: edclipse-dlq.timer is not persistently enabled and active!" >&2
  exit 1
fi

if [ "$(docker inspect --format '{{.State.Status}}' edclipse_web 2>/dev/null || echo "unknown")" != "running" ]; then
  echo "[-] ERROR: Web container is not running!" >&2
  exit 1
fi

ACTIVATION_SUCCESS=true

echo ""
echo "======================================================================"
echo "[+] STAGE 1 PRODUCTION WATCHDOG ACTIVATION COMPLETED SUCCESSFULLY!"
echo "[+] Watchdog Timer: ${TIMER_NAME} is ENABLED and ACTIVE (10-min cadence)."
echo "[+] Pass 1 Invocation: ${PASS1_INVOCATION} (Start: ${PASS1_START}, Result: ${PASS1_RESULT})"
echo "[+] Pass 2 Invocation: ${PASS2_INVOCATION} (Start: ${PASS2_START}, Result: ${PASS2_RESULT})"
echo "[+] Invocations Verified: DISTINCT, NON-EMPTY, MONOTONIC, CORRELATED."
echo "[+] Both Passes Verified: 6/6 Dimensions [PASS], Financial Integrity 10/10 PASS."
echo "[+] Decoupled Invariant: edclipse-dlq.timer remains untouched and running."
echo "[+] Zero external notifications transmitted."
echo "[+] Master Rule 18 Standdown Re-Engaged."
echo "======================================================================"
exit 0
