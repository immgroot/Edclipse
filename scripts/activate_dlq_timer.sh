#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — PRODUCTION DLQ TIMER ACTIVATION & FIRST PASS VERIFIER
# Target: Controlled activation of edclipse-dlq.timer (15-min recurring schedule)
# Governance: Edclipse Master Rule 17 & Master Rule 18 (Founder Directive 45)
# ==============================================================================
# Invariants:
# 1. Non-root invoker with sudo access: Must be run as user 'edclipse'.
# 2. Strict confirmation: Requires --confirm flag.
# 3. Read-only preflight: Asserts production web health, unit parity, timer dormancy,
#    zero residual workers, worker bundle checksum, and financial baseline.
# 4. Zero mutation of .env.production: Uses persistent systemd drop-in
#    (/etc/systemd/system/edclipse-dlq.service.d/10-enable-dlq.conf).
# 5. Timer-only start: Starts ONLY edclipse-dlq.timer; does NOT run service manually.
# 6. Genuine scheduled trigger observation: Waits for next calendar boundary (:00/:15/:30/:45).
# 7. Comprehensive verification: Validates worker init, batch size 5, strict mode,
#    completion metrics, zero residual containers, service ExecMainStatus=0, and
#    10/10 financial ledger invariants.
# 8. Deterministic rollback: Automatic cleanup on any failure before completion.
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

ACTIVATION_SUCCESS=false
DROPIN_CREATED=false
TIMER_ACTIVATED=false

cleanup_rollback() {
  if [ "${ACTIVATION_SUCCESS}" != "true" ]; then
    echo "" >&2
    echo "[-] [ALERT] Failure detected or interrupted. Commencing automated rollback..." >&2

    if [ "${TIMER_ACTIVATED}" = "true" ]; then
      echo "  [*] Stopping and disabling ${TIMER_NAME}..." >&2
      sudo systemctl stop "${TIMER_NAME}" >/dev/null 2>&1 || true
      sudo systemctl disable "${TIMER_NAME}" >/dev/null 2>&1 || true
    fi

    if [ "${DROPIN_CREATED}" = "true" ]; then
      echo "  [*] Removing drop-in ${DROPIN_FILE}..." >&2
      sudo rm -f "${DROPIN_FILE}" >/dev/null 2>&1 || true
      sudo rmdir "${DROPIN_DIR}" >/dev/null 2>&1 || true
      sudo systemctl daemon-reload >/dev/null 2>&1 || true
    fi

    echo "  [*] Checking for active DLQ service or orphaned containers..." >&2
    if systemctl is-active --quiet "${SERVICE_NAME}" 2>/dev/null; then
      echo "  [*] Stopping active ${SERVICE_NAME}..." >&2
      sudo systemctl stop "${SERVICE_NAME}" >/dev/null 2>&1 || true
    fi

    local orphan_ids
    orphan_ids=$(docker ps -q --filter name=edclipse_dlq_worker 2>/dev/null || true)
    if [ -n "${orphan_ids}" ]; then
      echo "  [*] Force-removing orphaned DLQ worker container(s): ${orphan_ids}..." >&2
      docker rm -f ${orphan_ids} >/dev/null 2>&1 || true
    fi

    echo "[-] Rollback completed. System restored to safe baseline." >&2
    exit 1
  fi
}

trap cleanup_rollback EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

echo "=============================================================================="
echo "EDCLIPSE CLASSIC — CONTROLLED DLQ TIMER ACTIVATION (DIRECTIVE 45)"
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

# 1.5 Zero residual DLQ workers
RESIDUAL_CONTAINERS=$(docker ps -a --filter name=edclipse_dlq_worker -q | wc -l)
if [ "${RESIDUAL_CONTAINERS}" -ne 0 ]; then
  echo "[-] FATAL: Residual DLQ worker containers exist (${RESIDUAL_CONTAINERS})!" >&2
  exit 1
fi
RESIDUAL_PROCS=$(pgrep -f "run_dlq_worker" | wc -l)
if [ "${RESIDUAL_PROCS}" -ne 0 ]; then
  echo "[-] FATAL: Residual DLQ worker processes exist (${RESIDUAL_PROCS})!" >&2
  exit 1
fi
echo "  [PASS] Zero residual DLQ containers and zero residual processes confirmed."

# 1.6 Worker bundle verification
ACTUAL_BUNDLE_SHA=$(sha256sum "${BUNDLE_FILE}" | awk '{print $1}')
if [ "${ACTUAL_BUNDLE_SHA}" != "${EXPECTED_BUNDLE_SHA}" ]; then
  echo "[-] FATAL: Worker bundle checksum mismatch (${ACTUAL_BUNDLE_SHA} != ${EXPECTED_BUNDLE_SHA})!" >&2
  exit 1
fi
echo "  [PASS] Worker bundle checksum verified (${ACTUAL_BUNDLE_SHA:0:16}...)."

# 1.7 Environment immutability
ACTUAL_ENV_MD5=$(md5sum "${ENV_FILE}" | awk '{print $1}')
if [ "${ACTUAL_ENV_MD5}" != "${EXPECTED_ENV_MD5}" ]; then
  echo "[-] FATAL: ${ENV_FILE} MD5 mismatch (${ACTUAL_ENV_MD5} != ${EXPECTED_ENV_MD5})!" >&2
  exit 1
fi
echo "  [PASS] ${ENV_FILE} MD5 verified unmodified (${ACTUAL_ENV_MD5})."

# 1.8 Financial baseline capture
echo "  [*] Capturing pre-activation financial baseline..."
FINANCIAL_BASELINE=$(node "${APP_DIR}/scripts/verify_financial_integrity.cjs" --snapshot)
echo "  [PASS] Financial baseline captured (10/10 invariants verified green)."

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
# PHASE 4: ENABLE & START edclipse-dlq.timer ONLY
# ------------------------------------------------------------------------------
echo ""
echo "[+] Phase 4: Enabling and starting ${TIMER_NAME} ONLY..."
sudo systemctl enable "${TIMER_NAME}"
sudo systemctl start "${TIMER_NAME}"
TIMER_ACTIVATED=true

# ------------------------------------------------------------------------------
# PHASE 5: VERIFY TIMER ACTIVATION & ENSURE ZERO IMMEDIATE TRIGGER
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
if systemctl is-active --quiet "${SERVICE_NAME}" 2>/dev/null; then
  echo "[-] FATAL: ${SERVICE_NAME} triggered immediately on timer start!" >&2
  exit 1
fi
echo "  [PASS] Confirmed: ${SERVICE_NAME} did NOT trigger prematurely."

# ------------------------------------------------------------------------------
# PHASE 6: OBSERVE FIRST GENUINE SCHEDULED TRIGGER
# ------------------------------------------------------------------------------
echo ""
echo "[+] Phase 6: Monitoring for first genuine scheduled trigger..."
systemctl list-timers "${TIMER_NAME}" --no-pager

PRE_LINES=0
if [ -f "${LOG_FILE}" ]; then
  PRE_LINES=$(wc -l < "${LOG_FILE}")
fi

echo "  [*] Pre-trigger log baseline: ${PRE_LINES} lines in ${LOG_FILE}."
echo "  [*] Waiting for scheduled trigger on 15-minute boundary (:00, :15, :30, :45)..."

START_WAIT=$(date +%s)
MAX_WAIT=1020  # Up to 17 minutes maximum wait to cover full 15m cycle + jitter
TRIGGER_DETECTED=false

while true; do
  NOW=$(date +%s)
  ELAPSED=$((NOW - START_WAIT))

  if [ "${ELAPSED}" -gt "${MAX_WAIT}" ]; then
    echo "[-] FATAL: Timed out waiting for scheduled trigger after ${ELAPSED} seconds!" >&2
    exit 1
  fi

  # Check if service is active or has run
  CURRENT_LINES=0
  if [ -f "${LOG_FILE}" ]; then
    CURRENT_LINES=$(wc -l < "${LOG_FILE}")
  fi

  if [ "${CURRENT_LINES}" -gt "${PRE_LINES}" ]; then
    echo "  [!] New log output detected (${CURRENT_LINES} > ${PRE_LINES})! Trigger initiated."
    TRIGGER_DETECTED=true
    break
  fi

  if systemctl is-active --quiet "${SERVICE_NAME}" 2>/dev/null; then
    echo "  [!] ${SERVICE_NAME} is active! Scheduled pass in progress."
    TRIGGER_DETECTED=true
    break
  fi

  # Display heartbeat every 30 seconds
  if [ $((ELAPSED % 30)) -eq 0 ] && [ "${ELAPSED}" -gt 0 ]; then
    NEXT_EVENT=$(systemctl list-timers "${TIMER_NAME}" --no-pager | grep "${TIMER_NAME}" | awk '{print $1, $2, $3}' || echo "pending")
    echo "  [*] Heartbeat (${ELAPSED}s elapsed): Next event: ${NEXT_EVENT}..."
  fi

  sleep 2
done

# Wait for service pass to complete
echo "  [*] Waiting for service pass execution to complete..."
WAIT_FINISH=0
while systemctl is-active --quiet "${SERVICE_NAME}" 2>/dev/null; do
  sleep 1
  WAIT_FINISH=$((WAIT_FINISH + 1))
  if [ "${WAIT_FINISH}" -gt 90 ]; then
    echo "[-] FATAL: Service pass exceeded 90s runtime!" >&2
    exit 1
  fi
done

echo "  [PASS] Scheduled pass completed. Commencing verification."

# ------------------------------------------------------------------------------
# PHASE 7: POST-EXECUTION VERIFICATION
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

# 7.2 Read new log lines
NEW_LOG=$(tail -n +"$((PRE_LINES + 1))" "${LOG_FILE}")
echo ""
echo "--- NEW EXECUTION LOG ---"
echo "${NEW_LOG}"
echo "-------------------------"

# 7.3 Assert worker initialized (no disabled guard skip)
if ! echo "${NEW_LOG}" | grep -q "starting job processing pass"; then
  echo "[-] FATAL: Worker did NOT start job processing pass! Check disabled-by-default guard." >&2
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

# 7.5 Pass complete summary and exit codes
if ! echo "${NEW_LOG}" | grep -q "Pass complete in .*ms: claimed=0, resolved=0, retrying=0, quarantined=0"; then
  echo "[-] FATAL: Pass completion summary missing or non-empty queue reported!" >&2
  exit 1
fi
if ! echo "${NEW_LOG}" | grep -q "Worker Exit Code: 0 | Cleanup Status: 0"; then
  echo "[-] FATAL: Worker exit code or cleanup status non-zero!" >&2
  exit 1
fi
if ! echo "${NEW_LOG}" | grep -q "DLQ pass completed successfully"; then
  echo "[-] FATAL: Successful pass marker missing!" >&2
  exit 1
fi
echo "  [PASS] Worker pass completed cleanly in expected telemetry format."

# 7.6 Ephemeral container destruction
CONTAINER_COUNT=$(docker ps -a --filter name=edclipse_dlq_worker -q | wc -l)
if [ "${CONTAINER_COUNT}" -ne 0 ]; then
  echo "[-] FATAL: Residual worker container(s) detected (${CONTAINER_COUNT})!" >&2
  exit 1
fi
echo "  [PASS] Zero residual worker containers confirmed."

# 7.7 Residual processes
PROC_COUNT=$(pgrep -f "run_dlq_worker" | wc -l)
if [ "${PROC_COUNT}" -ne 0 ]; then
  echo "[-] FATAL: Residual worker process(es) detected (${PROC_COUNT})!" >&2
  exit 1
fi
echo "  [PASS] Zero residual worker processes confirmed."

# 7.8 Web container continuity
if ! docker inspect edclipse_web --format '{{.State.Status}} {{.RestartCount}}' | grep -q '^running 0$'; then
  echo "[-] FATAL: Web container interrupted during scheduled pass!" >&2
  exit 1
fi
echo "  [PASS] Production web container continuously running with 0 restarts."

# 7.9 Financial integrity against pre-activation baseline
echo "  [*] Verifying financial integrity against pre-activation baseline..."
node "${APP_DIR}/scripts/verify_financial_integrity.cjs" --assert-baseline "${FINANCIAL_BASELINE}"
echo "  [PASS] 10/10 financial ledger invariants verified green."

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
