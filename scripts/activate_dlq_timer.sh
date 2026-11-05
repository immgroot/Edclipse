#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — PRODUCTION DLQ TIMER ACTIVATION & FIRST PASS VERIFIER
# Target: Controlled activation of edclipse-dlq.timer (15-min recurring schedule)
# Governance: Edclipse Master Rule 17 & Master Rule 18 (Founder Directives 45, 45A, 45B)
# ==============================================================================
# Invariants & Race-Condition Controls:
# 1. Non-root invoker with sudo access: Must be run as user 'edclipse'.
# 2. Strict confirmation: Requires --confirm flag.
# 3. Read-only preflight: Asserts production web health, unit parity, timer dormancy,
#    zero residual workers, worker bundle checksum, and financial baseline.
# 4. Financial baseline API: Captures via --capture-baseline into secure chmod 0600
#    temporary file, verified non-empty before any systemd mutation.
# 5. Pre-existing drop-in safety: Aborts without mutation if target drop-in exists;
#    never deletes or overwrites configuration not created by this script.
# 6. Independent activation tracking: Tracks enable and start operations independently;
#    rolls back partial activation and verifies rollback outcome.
# 7. Precise residual process detection: Excludes verifier itself, editors, sha256sum,
#    and matches only authentic node worker or bash runner executions.
# 8. Lifecycle distinction: Explicitly distinguishes 'service triggered',
#    'service running' (activating/active), and 'service completed' (inactive + terminal markers).
# 9. Stale-state rejection: Never accepts stale systemd Result=success from prior runs;
#    waits for explicit terminal markers and current invocation completion.
# 10. Graceful rollback: When rolling back, gracefully stops active/activating service
#     and waits for process exit before force-removing containers. Never kills a
#     healthy container due to premature log sampling.
# 11. Non-empty queue handling: Correctly accepts non-empty queue activity while
#     enforcing strict fail-closed handling on any worker or cleanup error.
# ==============================================================================

set -euo pipefail

APP_DIR="/home/edclipse/Edclipse"
SERVICE_NAME="edclipse-dlq.service"
TIMER_NAME="edclipse-dlq.timer"
DROPIN_DIR="/etc/systemd/system/${SERVICE_NAME}.d"
DROPIN_FILE="${DROPIN_DIR}/10-enable-dlq.conf"
LOG_FILE="${APP_DIR}/logs/dlq_worker.log"
BUNDLE_FILE="${APP_DIR}/scripts/dist/run_dlq_worker.cjs"
ENV_FILE="${APP_DIR}/.env.production"

EXPECTED_SERVICE_SHA="d148c2c3fce293f0482352ddbcb5000d3a1de44d933a9d81554b44e8b21d4743"
EXPECTED_TIMER_SHA="d9429271e9479e2f75bf779e182aea78aa9d76ca0d163f3e9a8da052f5ecb83e"
EXPECTED_BUNDLE_SHA="c7d3ec3e938dbed99fd81bb439007879f5fa0fdb5358a4a937706932d5c14299"
EXPECTED_ENV_MD5="12eff9a9d554096450400cec20ab5a37"

# ------------------------------------------------------------------------------
# INVOCATION & USER VALIDATION
# ------------------------------------------------------------------------------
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

CONFIRMED=false
for arg in "$@"; do
  if [ "$arg" = "--confirm" ]; then
    CONFIRMED=true
  fi
done

if [ "$CONFIRMED" != "true" ]; then
  echo "[-] ERROR: This script activates recurring production DLQ processing." >&2
  echo "[-] You must pass --confirm under Founder Directive 45 authorization." >&2
  echo "[-] Usage: bash $0 --confirm" >&2
  exit 1
fi

# Validate sudo privileges early
echo "[+] Validating sudo access..."
if ! sudo -v; then
  echo "[-] ERROR: sudo authentication failed. Aborting." >&2
  exit 1
fi

# ------------------------------------------------------------------------------
# STATE TRACKING & DETERMINISTIC ROLLBACK TRAP (Directive 45B § 6)
# ------------------------------------------------------------------------------
ACTIVATION_SUCCESS=false
DROPIN_CREATED=false
TIMER_ENABLED=false
TIMER_STARTED=false
DROPIN_DIR_PREEXISTED=false
FINANCIAL_BASELINE_FILE=""

# Helper function to detect authentic DLQ worker processes precisely (Directive 45A § 3)
check_residual_dlq_processes() {
  local self_pid="$$"
  local ppid="$PPID"
  local pids
  pids=$(pgrep -f "(run_dlq_worker|run_dlq_oneshot)" 2>/dev/null || true)
  local matched=""

  for pid in ${pids}; do
    if [ "${pid}" = "${self_pid}" ] || [ "${pid}" = "${ppid}" ]; then
      continue
    fi
    local cmd
    cmd=$(ps -p "${pid}" -o args= 2>/dev/null || true)
    if echo "${cmd}" | grep -qE "(activate_dlq_timer|test_activation|sha256sum|md5sum|cat|grep|nano|vim|less)"; then
      continue
    fi
    if echo "${cmd}" | grep -qE "(node[0-9]*[[:space:]]+.*run_dlq_worker\.(cjs|js|ts)|bash[[:space:]]+.*run_dlq_oneshot\.sh)"; then
      matched="${matched} ${pid}"
    fi
  done
  echo "${matched}" | tr -s ' ' | sed 's/^ //;s/ $//'
}

cleanup_rollback() {
  local exit_code=$?
  if [ "${ACTIVATION_SUCCESS}" != "true" ]; then
    echo "" >&2
    echo "[-] [ALERT] Activation failure or interrupt detected (exit=${exit_code}). Commencing automated rollback..." >&2
    local rollback_error=false

    # Roll back timer start if started
    if [ "${TIMER_STARTED}" = "true" ]; then
      echo "  [*] Stopping ${TIMER_NAME}..." >&2
      if ! sudo systemctl stop "${TIMER_NAME}" 2>/dev/null; then
        echo "[-] ERROR: Failed to stop ${TIMER_NAME} during rollback!" >&2
        rollback_error=true
      fi
    fi

    # Roll back timer enablement if enabled
    if [ "${TIMER_ENABLED}" = "true" ]; then
      echo "  [*] Disabling ${TIMER_NAME}..." >&2
      if ! sudo systemctl disable "${TIMER_NAME}" 2>/dev/null; then
        echo "[-] ERROR: Failed to disable ${TIMER_NAME} during rollback!" >&2
        rollback_error=true
      fi
    fi

    # Roll back drop-in only if created by this run
    if [ "${DROPIN_CREATED}" = "true" ]; then
      echo "  [*] Removing drop-in ${DROPIN_FILE}..." >&2
      if ! sudo rm -f "${DROPIN_FILE}" 2>/dev/null; then
        echo "[-] ERROR: Failed to remove ${DROPIN_FILE} during rollback!" >&2
        rollback_error=true
      fi
      if [ "${DROPIN_DIR_PREEXISTED}" != "true" ]; then
        sudo rmdir "${DROPIN_DIR}" 2>/dev/null || true
      fi
      sudo systemctl daemon-reload 2>/dev/null || true
    fi

    # Gracefully stop active/activating service before touching containers (Directive 45B § 6)
    local svc_state
    svc_state=$(systemctl show -p ActiveState --value "${SERVICE_NAME}" 2>/dev/null || echo "inactive")
    if [ "${svc_state}" = "active" ] || [ "${svc_state}" = "activating" ]; then
      echo "  [*] Service is ${svc_state}; requesting graceful stop of ${SERVICE_NAME}..." >&2
      sudo systemctl stop "${SERVICE_NAME}" 2>/dev/null || true

      # Wait up to 15 seconds for graceful termination
      local stop_wait=0
      while [ "${stop_wait}" -lt 15 ]; do
        svc_state=$(systemctl show -p ActiveState --value "${SERVICE_NAME}" 2>/dev/null || echo "inactive")
        if [ "${svc_state}" = "inactive" ] || [ "${svc_state}" = "failed" ]; then
          echo "  [*] Service ${SERVICE_NAME} terminated gracefully." >&2
          break
        fi
        sleep 1
        stop_wait=$((stop_wait + 1))
      done
    fi

    # Only remove orphaned container if still residual after graceful service termination
    local orphan_ids
    orphan_ids=$(docker ps -q --filter name=edclipse_dlq_worker 2>/dev/null || true)
    if [ -n "${orphan_ids}" ]; then
      echo "  [*] Warning: Residual container(s) found after service stop: ${orphan_ids}. Removing..." >&2
      docker rm -f ${orphan_ids} >/dev/null 2>&1 || true
    fi

    # Verify rollback outcome
    local post_rb_enabled post_rb_active
    post_rb_enabled=$(systemctl is-enabled "${TIMER_NAME}" 2>/dev/null | tr -d '[:space:]' || true)
    post_rb_active=$(systemctl is-active "${TIMER_NAME}" 2>/dev/null | tr -d '[:space:]' || true)
    if [ "${post_rb_enabled}" = "enabled" ] || [ "${post_rb_active}" = "active" ]; then
      echo "[-] CRITICAL: Rollback failed to deactivate ${TIMER_NAME} (is-enabled=${post_rb_enabled}, is-active=${post_rb_active})!" >&2
      rollback_error=true
    fi
    if [ -e "${DROPIN_FILE}" ]; then
      echo "[-] CRITICAL: Rollback failed to remove drop-in ${DROPIN_FILE}!" >&2
      rollback_error=true
    fi

    if [ "${rollback_error}" = "true" ]; then
      echo "[-] FATAL: Rollback finished with errors! System requires manual operational review." >&2
    else
      echo "  [PASS] Rollback outcome verified: timer disabled/inactive, drop-in removed." >&2
    fi
  fi

  # Deterministic baseline file cleanup
  if [ -n "${FINANCIAL_BASELINE_FILE}" ] && [ -f "${FINANCIAL_BASELINE_FILE}" ]; then
    rm -f "${FINANCIAL_BASELINE_FILE}" 2>/dev/null || true
  fi
}

trap cleanup_rollback EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

echo "=============================================================================="
echo "EDCLIPSE CLASSIC — CONTROLLED DLQ TIMER ACTIVATION (DIRECTIVE 45B)"
echo "Timestamp: $(date -u +"%Y-%m-%dT%H:%M:%SZ")"
echo "=============================================================================="

# ------------------------------------------------------------------------------
# PHASE 1: FRESH READ-ONLY PREFLIGHT
# ------------------------------------------------------------------------------
echo ""
echo "[+] Phase 1: Running fresh read-only preflight..."

# 1.1 Web container continuity
if ! docker inspect edclipse_web --format '{{.State.Status}} {{.RestartCount}}' | grep -q '^running 0$'; then
  echo "[-] FATAL: Production web container 'edclipse_web' is not running or has restarted!" >&2
  exit 1
fi
echo "  [PASS] Web container 'edclipse_web' running with 0 restarts."

# 1.2 Public HTTPS health
HTTP_CODE=$(curl -sI https://edclipse.com | head -n 1 | awk '{print $2}')
if [ "${HTTP_CODE}" != "200" ]; then
  echo "[-] FATAL: Public HTTPS returned status '${HTTP_CODE}' (expected 200)!" >&2
  exit 1
fi
echo "  [PASS] Public HTTPS (https://edclipse.com) returned HTTP 200 OK."

# 1.3 Systemd unit definition parity
ACTUAL_SVC_SHA=$(sha256sum "/etc/systemd/system/${SERVICE_NAME}" | awk '{print $1}')
if [ "${ACTUAL_SVC_SHA}" != "${EXPECTED_SERVICE_SHA}" ]; then
  echo "[-] FATAL: ${SERVICE_NAME} checksum mismatch (${ACTUAL_SVC_SHA} != ${EXPECTED_SERVICE_SHA})!" >&2
  exit 1
fi
echo "  [PASS] ${SERVICE_NAME} matches authorized checksum (${ACTUAL_SVC_SHA:0:16}...)."

ACTUAL_TMR_SHA=$(sha256sum "/etc/systemd/system/${TIMER_NAME}" | awk '{print $1}')
if [ "${ACTUAL_TMR_SHA}" != "${EXPECTED_TIMER_SHA}" ]; then
  echo "[-] FATAL: ${TIMER_NAME} checksum mismatch (${ACTUAL_TMR_SHA} != ${EXPECTED_TIMER_SHA})!" >&2
  exit 1
fi
echo "  [PASS] ${TIMER_NAME} matches authorized checksum (${ACTUAL_TMR_SHA:0:16}...)."

# 1.4 Timer dormancy check
TMR_ENABLED=$(systemctl is-enabled "${TIMER_NAME}" 2>/dev/null || true)
TMR_ENABLED=$(echo "${TMR_ENABLED}" | tr -d '[:space:]')
if [ "${TMR_ENABLED}" != "disabled" ]; then
  echo "[-] FATAL: ${TIMER_NAME} is '${TMR_ENABLED}' (MUST be 'disabled' before activation)!" >&2
  exit 1
fi
TMR_ACTIVE=$(systemctl is-active "${TIMER_NAME}" 2>/dev/null || true)
TMR_ACTIVE=$(echo "${TMR_ACTIVE}" | tr -d '[:space:]')
if [ "${TMR_ACTIVE}" != "inactive" ]; then
  echo "[-] FATAL: ${TIMER_NAME} is '${TMR_ACTIVE}' (MUST be 'inactive' before activation)!" >&2
  exit 1
fi
echo "  [PASS] ${TIMER_NAME} verified strictly disabled and inactive."

# 1.5 Pre-existing drop-in safety
if [ -d "${DROPIN_DIR}" ]; then
  DROPIN_DIR_PREEXISTED=true
fi
if [ -e "${DROPIN_FILE}" ]; then
  echo "[-] FATAL: Pre-existing drop-in '${DROPIN_FILE}' detected!" >&2
  echo "[-] Refusing to overwrite pre-existing configuration. Aborting." >&2
  exit 1
fi
echo "  [PASS] Drop-in destination verified clear; zero conflicting configuration."

# 1.6 Zero residual DLQ workers and processes
RESIDUAL_CONTAINERS=$(docker ps -a --filter name=edclipse_dlq_worker -q | wc -l)
if [ "${RESIDUAL_CONTAINERS}" -ne 0 ]; then
  echo "[-] FATAL: Residual DLQ worker containers exist (${RESIDUAL_CONTAINERS})!" >&2
  exit 1
fi
RESIDUAL_PROCS=$(check_residual_dlq_processes)
if [ -n "${RESIDUAL_PROCS}" ]; then
  echo "[-] FATAL: Residual DLQ worker processes exist (PIDs: ${RESIDUAL_PROCS})!" >&2
  exit 1
fi
echo "  [PASS] Zero residual DLQ containers and zero residual processes confirmed."

# 1.7 Worker bundle verification
ACTUAL_BUNDLE_SHA=$(sha256sum "${BUNDLE_FILE}" | awk '{print $1}')
if [ "${ACTUAL_BUNDLE_SHA}" != "${EXPECTED_BUNDLE_SHA}" ]; then
  echo "[-] FATAL: Worker bundle checksum mismatch (${ACTUAL_BUNDLE_SHA} != ${EXPECTED_BUNDLE_SHA})!" >&2
  exit 1
fi
echo "  [PASS] Worker bundle checksum verified (${ACTUAL_BUNDLE_SHA:0:16}...)."

# 1.8 Environment immutability
ACTUAL_ENV_MD5=$(md5sum "${ENV_FILE}" | awk '{print $1}')
if [ "${ACTUAL_ENV_MD5}" != "${EXPECTED_ENV_MD5}" ]; then
  echo "[-] FATAL: ${ENV_FILE} MD5 mismatch (${ACTUAL_ENV_MD5} != ${EXPECTED_ENV_MD5})!" >&2
  exit 1
fi
echo "  [PASS] ${ENV_FILE} MD5 verified unmodified (${ACTUAL_ENV_MD5})."

# 1.9 Financial baseline capture via supported API
echo "  [*] Capturing pre-activation financial baseline via --capture-baseline..."
FINANCIAL_BASELINE_FILE=$(mktemp /tmp/edclipse_fin_baseline_XXXXXX.json)
chmod 0600 "${FINANCIAL_BASELINE_FILE}"

if ! node "${APP_DIR}/scripts/verify_financial_integrity.cjs" --capture-baseline "${FINANCIAL_BASELINE_FILE}"; then
  echo "[-] FATAL: Programmatic financial baseline capture failed!" >&2
  exit 1
fi
if [ ! -s "${FINANCIAL_BASELINE_FILE}" ]; then
  echo "[-] FATAL: Financial baseline file is empty or missing (${FINANCIAL_BASELINE_FILE})!" >&2
  exit 1
fi
echo "  [PASS] Financial baseline captured to secure file (0600, 10/10 invariants verified green)."

# ------------------------------------------------------------------------------
# PHASE 2: INSTALL PERSISTENT SYSTEMD DROP-IN
# ------------------------------------------------------------------------------
echo ""
echo "[+] Phase 2: Installing persistent systemd drop-in..."
sudo mkdir -p "${DROPIN_DIR}"
sudo tee "${DROPIN_FILE}" > /dev/null << 'EOF'
[Service]
Environment="DLQ_WORKER_ENABLED=true"
EOF

sudo chown root:root "${DROPIN_FILE}"
sudo chmod 644 "${DROPIN_FILE}"
sudo chown root:root "${DROPIN_DIR}"
sudo chmod 755 "${DROPIN_DIR}"
DROPIN_CREATED=true

# Verify permissions
DROPIN_PERMS=$(stat -c '%a' "${DROPIN_FILE}" 2>/dev/null || stat -f '%A' "${DROPIN_FILE}" 2>/dev/null)
if [ "${DROPIN_PERMS}" != "644" ]; then
  echo "[-] FATAL: Drop-in file permissions are ${DROPIN_PERMS} (expected 644)!" >&2
  exit 1
fi
echo "  [PASS] Drop-in installed: ${DROPIN_FILE} (owner: root:root, perms: 644)."

# ------------------------------------------------------------------------------
# PHASE 3: RELOAD SYSTEMD & VERIFY SERVICE ENVIRONMENT
# ------------------------------------------------------------------------------
echo ""
echo "[+] Phase 3: Reloading systemd daemon and inspecting service environment..."
sudo systemctl daemon-reload

EFFECTIVE_ENV=$(systemctl show "${SERVICE_NAME}" --property=Environment --no-pager)
if ! echo "${EFFECTIVE_ENV}" | grep -q "DLQ_WORKER_ENABLED=true"; then
  echo "[-] FATAL: Effective service environment does NOT contain 'DLQ_WORKER_ENABLED=true'!" >&2
  echo "[-] Output: ${EFFECTIVE_ENV}" >&2
  exit 1
fi
echo "  [PASS] Effective environment verified: ${EFFECTIVE_ENV}"

# ------------------------------------------------------------------------------
# PHASE 4: ENABLE & START edclipse-dlq.timer INDEPENDENTLY
# ------------------------------------------------------------------------------
echo ""
echo "[+] Phase 4: Enabling and starting ${TIMER_NAME} ONLY..."
sudo systemctl enable "${TIMER_NAME}"
TIMER_ENABLED=true

sudo systemctl start "${TIMER_NAME}"
TIMER_STARTED=true

# ------------------------------------------------------------------------------
# PHASE 5: VERIFY TIMER ACTIVATION & PREVENT PREMATURE TRIGGER
# ------------------------------------------------------------------------------
echo ""
echo "[+] Phase 5: Verifying timer activation state..."

TMR_STATUS_ENABLED=$(systemctl is-enabled "${TIMER_NAME}" 2>/dev/null | tr -d '[:space:]')
if [ "${TMR_STATUS_ENABLED}" != "enabled" ]; then
  echo "[-] FATAL: ${TIMER_NAME} is-enabled returned '${TMR_STATUS_ENABLED}' (expected 'enabled')!" >&2
  exit 1
fi
echo "  [PASS] ${TIMER_NAME} is enabled."

TMR_STATUS_ACTIVE=$(systemctl is-active "${TIMER_NAME}" 2>/dev/null | tr -d '[:space:]')
if [ "${TMR_STATUS_ACTIVE}" != "active" ]; then
  echo "[-] FATAL: ${TIMER_NAME} is-active returned '${TMR_STATUS_ACTIVE}' (expected 'active')!" >&2
  exit 1
fi
echo "  [PASS] ${TIMER_NAME} is active."

# Verify schedule parameters
if ! systemctl cat "${TIMER_NAME}" | grep -q 'OnCalendar=\*:0/15'; then
  echo "[-] FATAL: Timer unit does not define 'OnCalendar=*:0/15'!" >&2
  exit 1
fi
if ! systemctl cat "${TIMER_NAME}" | grep -q 'Persistent=false'; then
  echo "[-] FATAL: Timer unit does not define 'Persistent=false'!" >&2
  exit 1
fi
echo "  [PASS] Timer configuration confirmed: OnCalendar=*:0/15, Persistent=false."

# Verify no unexpected immediate worker execution
SVC_STATE_INIT=$(systemctl show -p ActiveState --value "${SERVICE_NAME}" 2>/dev/null || echo "inactive")
if [ "${SVC_STATE_INIT}" = "active" ] || [ "${SVC_STATE_INIT}" = "activating" ]; then
  echo "[-] FATAL: ${SERVICE_NAME} triggered immediately on timer start (ActiveState=${SVC_STATE_INIT})!" >&2
  exit 1
fi
echo "  [PASS] Confirmed: ${SERVICE_NAME} did NOT trigger prematurely."

# ------------------------------------------------------------------------------
# PHASE 6: OBSERVE FIRST GENUINE SCHEDULED TRIGGER (Directive 45B § 2-5)
# ------------------------------------------------------------------------------
echo ""
echo "[+] Phase 6: Monitoring for first genuine scheduled trigger..."
systemctl list-timers "${TIMER_NAME}" --no-pager

PRE_INVOCATION_EPOCH=$(date +%s)
PRE_LOG_LINES=0
if [ -f "${LOG_FILE}" ]; then
  PRE_LOG_LINES=$(wc -l < "${LOG_FILE}")
fi

echo "  [*] Pre-activation invocation timestamp: $(date -u -d "@${PRE_INVOCATION_EPOCH}" +"%Y-%m-%dT%H:%M:%SZ")"
echo "  [*] Pre-activation log baseline: ${PRE_LOG_LINES} lines in ${LOG_FILE}."
echo "  [*] Waiting for scheduled trigger on 15-minute boundary (:00, :15, :30, :45)..."

START_WAIT=$(date +%s)
MAX_CALENDAR_WAIT=1020  # Up to 17 minutes maximum wait to cover full 15m cycle + jitter

# Stage 6.1: Wait for trigger initiation (distinguish 'service triggered')
while true; do
  NOW=$(date +%s)
  ELAPSED=$((NOW - START_WAIT))

  if [ "${ELAPSED}" -gt "${MAX_CALENDAR_WAIT}" ]; then
    echo "[-] FATAL: Timed out waiting for scheduled trigger after ${ELAPSED} seconds!" >&2
    exit 1
  fi

  CURRENT_LINES=0
  if [ -f "${LOG_FILE}" ]; then
    CURRENT_LINES=$(wc -l < "${LOG_FILE}")
  fi

  SVC_STATE=$(systemctl show -p ActiveState --value "${SERVICE_NAME}" 2>/dev/null || echo "inactive")

  if [ "${CURRENT_LINES}" -gt "${PRE_LOG_LINES}" ] || [ "${SVC_STATE}" = "activating" ] || [ "${SVC_STATE}" = "active" ]; then
    echo "  [!] Service trigger detected (ActiveState=${SVC_STATE}, log lines: ${CURRENT_LINES} > ${PRE_LOG_LINES}) at +${ELAPSED}s."
    break
  fi

  # Display heartbeat every 30 seconds
  if [ $((ELAPSED % 30)) -eq 0 ] && [ "${ELAPSED}" -gt 0 ]; then
    NEXT_EVENT=$(systemctl list-timers "${TIMER_NAME}" --no-pager | grep "${TIMER_NAME}" | awk '{print $1, $2, $3}' || echo "pending")
    echo "  [*] Heartbeat (${ELAPSED}s elapsed): Next event: ${NEXT_EVENT}..."
  fi

  sleep 2
done

# Stage 6.2: Wait for terminal condition (distinguish 'service running' and 'service completed')
echo "  [*] Service triggered; awaiting execution completion and runner terminal markers..."
EXEC_WAIT_START=$(date +%s)
MAX_EXEC_WAIT=120  # Bounded execution wait
EXEC_COMPLETED=false

while true; do
  NOW=$(date +%s)
  EXEC_ELAPSED=$((NOW - EXEC_WAIT_START))

  if [ "${EXEC_ELAPSED}" -gt "${MAX_EXEC_WAIT}" ]; then
    echo "[-] FATAL: Service execution exceeded ${MAX_EXEC_WAIT}s timeout!" >&2
    exit 1
  fi

  SVC_STATE=$(systemctl show -p ActiveState --value "${SERVICE_NAME}" 2>/dev/null || echo "inactive")

  # Read new log content
  NEW_LOG_LINES=""
  if [ -f "${LOG_FILE}" ]; then
    CURRENT_TOTAL=$(wc -l < "${LOG_FILE}")
    if [ "${CURRENT_TOTAL}" -gt "${PRE_LOG_LINES}" ]; then
      NEW_LOG_LINES=$(tail -n +"$((PRE_LOG_LINES + 1))" "${LOG_FILE}")
    fi
  fi

  HAS_SUCCESS_MARKER=false
  HAS_FAILURE_MARKER=false
  if echo "${NEW_LOG_LINES}" | grep -q "DLQ pass completed successfully"; then
    HAS_SUCCESS_MARKER=true
  fi
  if echo "${NEW_LOG_LINES}" | grep -qE "(\[ALERT\]|\[ERROR\]|OPERATIONAL FAILURE)"; then
    HAS_FAILURE_MARKER=true
  fi

  # Terminal Condition: Service is NOT running (inactive/failed) AND explicit runner terminal marker exists
  if [ "${SVC_STATE}" != "activating" ] && [ "${SVC_STATE}" != "active" ]; then
    if [ "${HAS_SUCCESS_MARKER}" = "true" ] || [ "${HAS_FAILURE_MARKER}" = "true" ]; then
      echo "  [PASS] Service completed execution at +${EXEC_ELAPSED}s (ActiveState=${SVC_STATE}, terminal marker found)."
      EXEC_COMPLETED=true
      break
    fi
  fi

  sleep 2
done

# ------------------------------------------------------------------------------
# PHASE 7: POST-EXECUTION VERIFICATION (Directive 45B § 3-5)
# ------------------------------------------------------------------------------
echo ""
echo "[+] Phase 7: Post-execution verification of first scheduled pass..."

# 7.1 Systemd service status
SVC_RESULT=$(systemctl show "${SERVICE_NAME}" --property=Result --value)
SVC_STATUS=$(systemctl show "${SERVICE_NAME}" --property=ExecMainStatus --value)
if [ "${SVC_RESULT}" != "success" ] || [ "${SVC_STATUS}" != "0" ]; then
  echo "[-] FATAL: ${SERVICE_NAME} failed (Result=${SVC_RESULT}, ExecMainStatus=${SVC_STATUS})!" >&2
  exit 1
fi
echo "  [PASS] Service execution successful: Result=${SVC_RESULT}, ExecMainStatus=${SVC_STATUS}."

# 7.2 Read ONLY new log lines from this invocation
NEW_LOG=$(tail -n +"$((PRE_LOG_LINES + 1))" "${LOG_FILE}")
echo ""
echo "--- NEW EXECUTION LOG ---"
echo "${NEW_LOG}"
echo "-------------------------"

# 7.3 Assert worker initialized (no disabled guard skip)
if ! echo "${NEW_LOG}" | grep -q "starting job processing pass"; then
  echo "[-] FATAL: Worker did NOT start job processing pass in new execution log!" >&2
  exit 1
fi
if echo "${NEW_LOG}" | grep -q "Worker is disabled by default"; then
  echo "[-] FATAL: Worker exited via disabled guard despite drop-in configuration!" >&2
  exit 1
fi
echo "  [PASS] Worker initialization confirmed; disabled guard correctly bypassed."

# 7.4 Batch size 5 and strict mode verification
if ! echo "${NEW_LOG}" | grep -q "batch size: 5"; then
  echo "[-] FATAL: Worker did not report batch size 5!" >&2
  exit 1
fi
if ! echo "${NEW_LOG}" | grep -q "strict=true"; then
  echo "[-] FATAL: Worker did not report strict=true!" >&2
  exit 1
fi
echo "  [PASS] Confirmed worker parameters: batch size 5, strict mode active."

# 7.5 Pass completion summary & telemetry analysis
if ! echo "${NEW_LOG}" | grep -qE "Pass complete in [0-9]+ms: claimed=[0-9]+, resolved=[0-9]+, retrying=[0-9]+, quarantined=[0-9]+"; then
  echo "[-] FATAL: Pass complete summary missing from execution log!" >&2
  exit 1
fi

METRICS_LINE=$(echo "${NEW_LOG}" | grep -E "Pass complete in [0-9]+ms: claimed=[0-9]+, resolved=[0-9]+, retrying=[0-9]+, quarantined=[0-9]+" | head -n 1)
CLAIMED_COUNT=$(echo "${METRICS_LINE}" | sed -E 's/.*claimed=([0-9]+).*/\1/')
RESOLVED_COUNT=$(echo "${METRICS_LINE}" | sed -E 's/.*resolved=([0-9]+).*/\1/')
RETRYING_COUNT=$(echo "${METRICS_LINE}" | sed -E 's/.*retrying=([0-9]+).*/\1/')
QUARANTINED_COUNT=$(echo "${METRICS_LINE}" | sed -E 's/.*quarantined=([0-9]+).*/\1/')

if [ "${CLAIMED_COUNT}" -gt 0 ]; then
  echo "  [INFO] Observable DLQ activity detected: claimed=${CLAIMED_COUNT}, resolved=${RESOLVED_COUNT}, retrying=${RETRYING_COUNT}, quarantined=${QUARANTINED_COUNT}."
else
  echo "  [INFO] Clean queue pass confirmed: 0 jobs claimed."
fi

# 7.6 Strict exit and cleanup status verification
if ! echo "${NEW_LOG}" | grep -q "Worker Exit Code: 0 | Cleanup Status: 0"; then
  echo "[-] FATAL: Worker exit code or cleanup status non-zero in new execution log!" >&2
  exit 1
fi
if ! echo "${NEW_LOG}" | grep -q "DLQ pass completed successfully (Worker Exit: 0, Cleanup Status: 0)"; then
  echo "[-] FATAL: Successful pass marker missing!" >&2
  exit 1
fi
echo "  [PASS] Worker pass completed cleanly: Exit Code 0, Cleanup Status 0."

# 7.7 Ephemeral container destruction
CONTAINER_COUNT=$(docker ps -a --filter name=edclipse_dlq_worker -q | wc -l)
if [ "${CONTAINER_COUNT}" -ne 0 ]; then
  echo "[-] FATAL: Residual worker container(s) detected (${CONTAINER_COUNT})!" >&2
  exit 1
fi
echo "  [PASS] Zero residual worker containers confirmed."

# 7.8 Residual worker processes
POST_PROCS=$(check_residual_dlq_processes)
if [ -n "${POST_PROCS}" ]; then
  echo "[-] FATAL: Residual worker process(es) detected (PIDs: ${POST_PROCS})!" >&2
  exit 1
fi
echo "  [PASS] Zero residual worker processes confirmed."

# 7.9 Web container continuity
if ! docker inspect edclipse_web --format '{{.State.Status}} {{.RestartCount}}' | grep -q '^running 0$'; then
  echo "[-] FATAL: Web container interrupted during scheduled pass!" >&2
  exit 1
fi
echo "  [PASS] Production web container continuously running with 0 restarts."

# 7.10 Financial integrity assertion against pre-activation baseline
echo "  [*] Verifying financial integrity against pre-activation baseline..."
node "${APP_DIR}/scripts/verify_financial_integrity.cjs" --assert-baseline "${FINANCIAL_BASELINE_FILE}"
echo "  [PASS] 10/10 financial ledger invariants verified green against baseline."

# ------------------------------------------------------------------------------
# PHASE 8: CONFIRM CONTINUED TIMER ACTIVATION & SUCCESS
# ------------------------------------------------------------------------------
FINAL_TMR_ACTIVE=$(systemctl is-active "${TIMER_NAME}" 2>/dev/null | tr -d '[:space:]')
if [ "${FINAL_TMR_ACTIVE}" != "active" ]; then
  echo "[-] FATAL: ${TIMER_NAME} is not active post-execution!" >&2
  exit 1
fi

ACTIVATION_SUCCESS=true

echo ""
echo "=============================================================================="
echo ">>> PRODUCTION DLQ TIMER ACTIVATION & FIRST SCHEDULED PASS SUCCESSFUL <<<"
echo "Timer: ${TIMER_NAME} remains ENABLED and ACTIVE"
echo "Next trigger: $(systemctl list-timers "${TIMER_NAME}" --no-pager | grep "${TIMER_NAME}" | awk '{print $1, $2, $3}')"
echo "=============================================================================="
exit 0
