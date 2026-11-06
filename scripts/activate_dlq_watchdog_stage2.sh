#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — STAGE 2 PRODUCTION DLQ WATCHDOG ACTIVATION (ALERTING)
# ==============================================================================
# Target: Transition read-only watchdog to outbound alerting via EnvironmentFile
# Governance: Edclipse Master Rule 17 & Master Rule 18 (Founder Directives 52, 52A & 52B)
#
# Mandatory Operational Controls:
# 1. Non-root user guard: Must be executed as 'edclipse' (NEVER 'sudo bash ...')
# 2. Strict --confirm and --verify-scheduled command-line interlocks required:
#    - --confirm alone MUST NOT bypass scheduled verification (Directive 52B § 1)
# 3. Deployment provenance & checksum pinning:
#    - Validates Stage 2 template SHA-256
#    - Validates dlq_watchdog.cjs SHA-256
#    - Validates dlq_alert_dispatcher.cjs SHA-256
#    - Refuses unexpected or conflicting production unit states
# 4. Structured credential & destination validation (zero secret exposure):
#    - Structured parsing rejects embedded credentials, insecure HTTP, and unsafe/internal SSRF
#    - Validates email recipient format and API key structure
# 5. Comprehensive read-only Pre-Activation Gate:
#    - Confirms Stage 1 watchdog timer is active and enabled
#    - Confirms existing edclipse-dlq.timer is active and enabled
#    - Confirms edclipse_web is running, 0 restarts, HTTP 200 OK
#    - Confirms financial ledger integrity passes 10/10
# 6. Deterministic atomic installation with backup and automated rollback trap:
#    - Backs up existing Stage 1 service file to .stage1.bak
#    - Restores Stage 1 unit automatically if reload, verify, timer health, or scheduled verification fails/times out
#    - Preserves Stage 1 backup until rollback success is fully established
#    - Reports partial rollback failures explicitly with exit codes (130 on INT, 143 on TERM)
# 7. Effective installed unit configuration & mandatory scheduled-execution verification:
#    - Verifies effective systemd unit properties (ExecStart, EnvironmentFiles)
#    - Correlates all six watchdog health dimensions with the exact newly observed systemd invocation (Directive 52B § 2)
#    - Verifies invocation ID is fresh, result is success, exit code is 0, and financial integrity is 10/10 (Directive 52B § 3)
#    - Automatically rolls back to Stage 1 --no-alert if scheduled verification fails or times out (Directive 52B § 4)
# ==============================================================================

set -euo pipefail

APP_DIR="${APP_DIR:-/home/edclipse/Edclipse}"
SERVICE_NAME="edclipse-dlq-watchdog.service"
TIMER_NAME="edclipse-dlq-watchdog.timer"
SYSTEMD_DIR="${SYSTEMD_DEST_DIR:-/etc/systemd/system}"
SERVICE_DEST="${SYSTEMD_DIR}/${SERVICE_NAME}"
SERVICE_BAK="${SYSTEMD_DIR}/${SERVICE_NAME}.stage1.bak"
TIMER_DEST="${SYSTEMD_DIR}/${TIMER_NAME}"
STAGE2_TEMPLATE="${APP_DIR}/scripts/systemd/edclipse-dlq-watchdog-stage2.service.template"
STAGE1_TEMPLATE="${APP_DIR}/scripts/systemd/edclipse-dlq-watchdog.service"
WATCHDOG_SCRIPT="${APP_DIR}/scripts/dlq_watchdog.cjs"
DISPATCHER_SCRIPT="${APP_DIR}/scripts/dlq_alert_dispatcher.cjs"
ENV_FILE="${WATCHDOG_ENV_FILE:-${APP_DIR}/config/dlq_watchdog.env}"
FIN_SCRIPT="${APP_DIR}/scripts/verify_financial_integrity.cjs"
HTTP_ENDPOINT="${HTTP_ENDPOINT:-https://edclipse.com}"

# Pinned SHA-256 Checksums (Directive 52A Provenance)
PINNED_TEMPLATE_SHA256="${PINNED_TEMPLATE_SHA256:-f19be3a815f5ddab816a27fa508f26245796e1ac8b276dc04ae8422f295a0efd}"
PINNED_WATCHDOG_SHA256="${PINNED_WATCHDOG_SHA256:-395ff80288bb544d210a1bd4abe723aa557219dec71ba55209b584993789dbb9}"
PINNED_DISPATCHER_SHA256="${PINNED_DISPATCHER_SHA256:-2255ed8a2761cfe913ce7f8a0ec25e260fe6f52525449d127021853680c3744d}"

# ------------------------------------------------------------------------------
# 1. USER & INVOCATION GUARDS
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
DRY_RUN=false
VERIFY_SCHEDULED=false
for arg in "$@"; do
  if [ "$arg" = "--confirm" ]; then
    CONFIRMED=true
  elif [ "$arg" = "--dry-run" ]; then
    DRY_RUN=true
  elif [ "$arg" = "--verify-scheduled" ]; then
    VERIFY_SCHEDULED=true
  fi
done

if [ "$CONFIRMED" != "true" ] && [ "$DRY_RUN" != "true" ]; then
  echo "[-] ERROR: This script activates Stage 2 production DLQ watchdog outbound alerts." >&2
  echo "[-] You must pass --confirm under Founder authorization, or --dry-run to validate." >&2
  echo "[-] Usage: bash $0 --confirm --verify-scheduled" >&2
  exit 1
fi

# Directive 52B Requirement 1: Authentic scheduled-execution verification is mandatory for production activation.
# --confirm alone MUST NOT bypass this requirement.
if [ "$CONFIRMED" = "true" ] && [ "$VERIFY_SCHEDULED" != "true" ]; then
  echo "[-] ERROR: Authentic scheduled-execution verification is mandatory for Stage 2 production activation." >&2
  echo "[-] '--confirm' alone cannot bypass scheduled verification. Supply '--verify-scheduled' alongside '--confirm'." >&2
  echo "[-] Usage: bash $0 --confirm --verify-scheduled" >&2
  exit 1
fi

if [ "$DRY_RUN" != "true" ]; then
  echo "[+] Validating sudo access..."
  if ! sudo -v; then
    echo "[-] ERROR: sudo authentication failed. Aborting." >&2
    exit 1
  fi
fi

parse_epoch() {
  local ts="$1"
  if [ -z "${ts}" ] || [ "${ts}" = "n/a" ] || [ "${ts}" = "unknown" ]; then
    echo "0"
    return
  fi
  local ep
  ep=$(date -d "${ts}" +%s 2>/dev/null || echo "0")
  if [ "${ep}" -eq 0 ] && command -v node >/dev/null 2>&1; then
    ep=$(node -e "const d = new Date(process.argv[1]); console.log(isNaN(d.getTime()) ? 0 : Math.floor(d.getTime()/1000));" "${ts}" 2>/dev/null || echo "0")
  fi
  echo "${ep}"
}

# ------------------------------------------------------------------------------
# 2. STATE TRACKING & DETERMINISTIC ROLLBACK TRAP (DIRECTIVE 52A § 1)
# ------------------------------------------------------------------------------
BACKUP_CREATED=false
SERVICE_UPDATED=false
ACTIVATION_SUCCESS=false
ROLLBACK_EXECUTED=false
INTERRUPTED_SIGNAL=""

rollback() {
  local exit_code=$?
  if [ "$ACTIVATION_SUCCESS" = "true" ] || [ "$ROLLBACK_EXECUTED" = "true" ] || [ "$DRY_RUN" = "true" ]; then
    exit "$exit_code"
  fi

  ROLLBACK_EXECUTED=true
  local final_exit="${exit_code}"
  if [ "${INTERRUPTED_SIGNAL}" = "INT" ]; then
    final_exit=130
  elif [ "${INTERRUPTED_SIGNAL}" = "TERM" ]; then
    final_exit=143
  elif [ "${final_exit}" -eq 0 ]; then
    final_exit=1
  fi

  echo ""
  echo "[-] ENGAGING STAGE 2 DETERMINISTIC AUTOMATED ROLLBACK (exit=${final_exit})..." >&2

  local rollback_failures=0

  # Step R.1: Restore Stage 1 backup or template
  if [ "$BACKUP_CREATED" = "true" ] && [ -f "${SERVICE_BAK}" ]; then
    echo "[*] Restoring Stage 1 service file from backup: ${SERVICE_BAK}..." >&2
    if ! sudo cp "${SERVICE_BAK}" "${SERVICE_DEST}.tmp" 2>/dev/null; then
      echo "[-] CRITICAL: Failed to copy backup to ${SERVICE_DEST}.tmp during rollback!" >&2
      rollback_failures=$((rollback_failures + 1))
    fi
    if ! sudo chown root:root "${SERVICE_DEST}.tmp" 2>/dev/null; then
      echo "[-] WARNING: Failed to chown temporary file during rollback!" >&2
      rollback_failures=$((rollback_failures + 1))
    fi
    if ! sudo chmod 0644 "${SERVICE_DEST}.tmp" 2>/dev/null; then
      echo "[-] WARNING: Failed to chmod temporary file during rollback!" >&2
      rollback_failures=$((rollback_failures + 1))
    fi
    if ! sudo mv "${SERVICE_DEST}.tmp" "${SERVICE_DEST}" 2>/dev/null; then
      echo "[-] CRITICAL: Failed to atomic move restored unit to ${SERVICE_DEST}!" >&2
      rollback_failures=$((rollback_failures + 1))
    fi
  elif [ "$SERVICE_UPDATED" = "true" ] && [ -f "${STAGE1_TEMPLATE}" ]; then
    echo "[*] Restoring Stage 1 service file from template fallback: ${STAGE1_TEMPLATE}..." >&2
    sudo cp "${STAGE1_TEMPLATE}" "${SERVICE_DEST}.tmp" 2>/dev/null || rollback_failures=$((rollback_failures + 1))
    sudo chown root:root "${SERVICE_DEST}.tmp" 2>/dev/null || rollback_failures=$((rollback_failures + 1))
    sudo chmod 0644 "${SERVICE_DEST}.tmp" 2>/dev/null || rollback_failures=$((rollback_failures + 1))
    sudo mv "${SERVICE_DEST}.tmp" "${SERVICE_DEST}" 2>/dev/null || rollback_failures=$((rollback_failures + 1))
  fi

  # Step R.2: Reload systemd daemon
  echo "[*] Reloading systemd daemon..." >&2
  if ! sudo systemctl daemon-reload 2>/dev/null; then
    echo "[-] CRITICAL: systemctl daemon-reload failed during rollback!" >&2
    rollback_failures=$((rollback_failures + 1))
  fi

  # Step R.3: Clean up temporary files
  sudo rm -f "${SERVICE_DEST}.tmp" 2>/dev/null || true

  # Step R.4: Verify restored service file contains --no-alert
  echo "[*] Verifying restored service file configuration..." >&2
  if [ -f "${SERVICE_DEST}" ]; then
    if ! grep -qF 'dlq_watchdog.cjs --no-alert' "${SERVICE_DEST}" 2>/dev/null; then
      echo "[-] CRITICAL: Restored service file does NOT contain mandatory --no-alert flag!" >&2
      rollback_failures=$((rollback_failures + 1))
    else
      echo "[+] Restored service file verified: contains --no-alert." >&2
    fi
  else
    echo "[-] CRITICAL: Restored service file does not exist at ${SERVICE_DEST}!" >&2
    rollback_failures=$((rollback_failures + 1))
  fi

  # Step R.5: Verify watchdog timer is active and enabled
  local chk_timer_act chk_timer_en
  chk_timer_act=$(systemctl is-active "${TIMER_NAME}" 2>/dev/null || echo "inactive")
  chk_timer_en=$(systemctl is-enabled "${TIMER_NAME}" 2>/dev/null || echo "disabled")
  if [ "${chk_timer_act}" != "active" ] || [ "${chk_timer_en}" != "enabled" ]; then
    echo "[-] CRITICAL: ${TIMER_NAME} is not active/enabled after rollback (active=${chk_timer_act}, enabled=${chk_timer_en})!" >&2
    rollback_failures=$((rollback_failures + 1))
  else
    echo "[+] Watchdog timer verified active and enabled." >&2
  fi

  # Step R.6: Verify existing DLQ worker timer is active and enabled
  local chk_dlq_act chk_dlq_en
  chk_dlq_act=$(systemctl is-active edclipse-dlq.timer 2>/dev/null || echo "inactive")
  chk_dlq_en=$(systemctl is-enabled edclipse-dlq.timer 2>/dev/null || echo "disabled")
  if [ "${chk_dlq_act}" != "active" ] || [ "${chk_dlq_en}" != "enabled" ]; then
    echo "[-] CRITICAL: edclipse-dlq.timer is not active/enabled after rollback!" >&2
    rollback_failures=$((rollback_failures + 1))
  else
    echo "[+] Existing DLQ worker timer verified active and enabled." >&2
  fi

  # Step R.7: Preserve Stage 1 backup on disk
  if [ -f "${SERVICE_BAK}" ]; then
    echo "[+] Stage 1 backup file preserved for operator inspection at: ${SERVICE_BAK}" >&2
  fi

  # Step R.8: Report partial rollback outcome
  if [ "${rollback_failures}" -gt 0 ]; then
    echo "[-] CRITICAL: Automated rollback completed with ${rollback_failures} failure(s)!" >&2
    final_exit=1
  else
    echo "[+] Automated rollback restored Stage 1 successfully with 0 errors." >&2
  fi

  trap - EXIT INT TERM
  exit "${final_exit}"
}

trap 'INTERRUPTED_SIGNAL="INT"; rollback' INT
trap 'INTERRUPTED_SIGNAL="TERM"; rollback' TERM
trap rollback EXIT

# ------------------------------------------------------------------------------
# 3. PRE-ACTIVATION GATE CHECKS (FAIL-CLOSED)
# ------------------------------------------------------------------------------
echo ""
echo "=== STEP 1: PRE-ACTIVATION GATE CHECKS ==="

# Check 1.1: Stage 1 watchdog units must already be installed, active, and uncorrupted
echo "[*] Verifying existing Stage 1 watchdog units..."
if [ ! -f "${SERVICE_DEST}" ] || [ ! -f "${TIMER_DEST}" ]; then
  echo "[-] ERROR: Stage 1 watchdog units not found in ${SYSTEMD_DIR}! Stage 1 must be active first." >&2
  exit 1
fi

# Verify existing service file explicitly contains --no-alert (refuse unexpected states)
if ! grep -qF 'dlq_watchdog.cjs --no-alert' "${SERVICE_DEST}" 2>/dev/null; then
  echo "[-] ERROR: Installed service ${SERVICE_DEST} is NOT in Stage 1 observation mode (missing --no-alert)!" >&2
  echo "[-] Refusing to activate over an unexpected or conflicting service state." >&2
  exit 1
fi

# Refuse if conflicting lingering backup or temporary files exist
if [ -f "${SERVICE_BAK}" ]; then
  echo "[-] ERROR: Conflicting backup file already exists at ${SERVICE_BAK}!" >&2
  echo "[-] Inspect and resolve previous backup before initiating new activation." >&2
  exit 1
fi

if [ -f "${SERVICE_DEST}.tmp" ]; then
  echo "[-] ERROR: Conflicting temporary file already exists at ${SERVICE_DEST}.tmp!" >&2
  exit 1
fi

WATCHDOG_ACT=$(systemctl is-active "${TIMER_NAME}" 2>/dev/null || echo "inactive")
WATCHDOG_EN=$(systemctl is-enabled "${TIMER_NAME}" 2>/dev/null || echo "disabled")
if [ "${WATCHDOG_ACT}" != "active" ] || [ "${WATCHDOG_EN}" != "enabled" ]; then
  echo "[-] ERROR: Existing watchdog timer is not healthy (active=${WATCHDOG_ACT}, enabled=${WATCHDOG_EN})!" >&2
  exit 1
fi
echo "[+] Stage 1 watchdog timer verified: active and enabled with --no-alert."

# Check 1.2: Template file presence & SHA-256 verification (Directive 52A § 4)
echo "[*] Verifying Stage 2 service template and deployment artifacts..."
if [ ! -f "${STAGE2_TEMPLATE}" ]; then
  echo "[-] ERROR: Stage 2 template missing: ${STAGE2_TEMPLATE}" >&2
  exit 1
fi

if [ ! -f "${WATCHDOG_SCRIPT}" ] || [ ! -f "${DISPATCHER_SCRIPT}" ]; then
  echo "[-] ERROR: Watchdog or dispatcher scripts missing from ${APP_DIR}/scripts!" >&2
  exit 1
fi

if [ "${SKIP_HASH_CHECK:-false}" != "true" ]; then
  ACTUAL_TEMPLATE_HASH=$(sha256sum "${STAGE2_TEMPLATE}" | awk '{print $1}')
  if [ "${ACTUAL_TEMPLATE_HASH}" != "${PINNED_TEMPLATE_SHA256}" ]; then
    echo "[-] ERROR: Template SHA-256 mismatch (actual: ${ACTUAL_TEMPLATE_HASH}, expected: ${PINNED_TEMPLATE_SHA256})!" >&2
    exit 1
  fi

  ACTUAL_WATCHDOG_HASH=$(sha256sum "${WATCHDOG_SCRIPT}" | awk '{print $1}')
  if [ "${ACTUAL_WATCHDOG_HASH}" != "${PINNED_WATCHDOG_SHA256}" ]; then
    echo "[-] ERROR: Watchdog script SHA-256 mismatch (actual: ${ACTUAL_WATCHDOG_HASH}, expected: ${PINNED_WATCHDOG_SHA256})!" >&2
    exit 1
  fi

  ACTUAL_DISPATCHER_HASH=$(sha256sum "${DISPATCHER_SCRIPT}" | awk '{print $1}')
  if [ "${ACTUAL_DISPATCHER_HASH}" != "${PINNED_DISPATCHER_SHA256}" ]; then
    echo "[-] ERROR: Dispatcher script SHA-256 mismatch (actual: ${ACTUAL_DISPATCHER_HASH}, expected: ${PINNED_DISPATCHER_SHA256})!" >&2
    exit 1
  fi
  echo "[+] Provenance verified: Artifact SHA-256 checksums match pinned approved hashes."
fi

# Check 1.3: Environment credential file presence & permissions
echo "[*] Verifying environment credential file: ${ENV_FILE}..."
if [ ! -f "${ENV_FILE}" ]; then
  echo "[-] ERROR: Credential file missing at ${ENV_FILE}!" >&2
  echo "[-] Create ${ENV_FILE} from config/dlq_watchdog.env.example with mode 0600." >&2
  exit 1
fi

ENV_MODE=$(stat -c '%a' "${ENV_FILE}" 2>/dev/null || stat -f '%Lp' "${ENV_FILE}" 2>/dev/null || echo "unknown")
if [ "${ENV_MODE}" != "600" ] && [ "${ENV_MODE}" != "400" ]; then
  echo "[-] ERROR: Insecure file mode on ${ENV_FILE} (actual: ${ENV_MODE}, required: 0600 or 0400)!" >&2
  exit 1
fi

ENV_OWNER=$(stat -c '%U:%G' "${ENV_FILE}" 2>/dev/null || stat -f '%Su:%Sg' "${ENV_FILE}" 2>/dev/null || echo "unknown")
if [ "${ENV_OWNER}" != "edclipse:edclipse" ]; then
  echo "[-] ERROR: Invalid ownership on ${ENV_FILE} (actual: ${ENV_OWNER}, required: edclipse:edclipse)!" >&2
  exit 1
fi
echo "[+] Credential file verified: mode ${ENV_MODE}, owned by ${ENV_OWNER}."

# Check 1.4: Structured credential & destination validation (Directive 52A § 3, Directive 56A Fail-Closed Remediation)
echo "[*] Validating credential destinations in ${ENV_FILE} via structured parser..."
STRUCTURED_CHECK_EXIT=0
STRUCTURED_CHECK_OUTPUT=$(DISPATCHER_SCRIPT="${DISPATCHER_SCRIPT}" ENV_FILE="${ENV_FILE}" node -e "
  const fs = require('fs');
  const path = require('path');
  const dispatcherPath = path.resolve(process.env.DISPATCHER_SCRIPT);
  const { validateDestinationUrl, validateEmailRecipient, validateEmailApiKey } = require(dispatcherPath);

  try {
    const envPath = path.resolve(process.env.ENV_FILE);
    const content = fs.readFileSync(envPath, 'utf-8');
    const lines = content.split('\n');
    let webhook = '', emailKey = '', emailTo = '';
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      if (line.startsWith('DLQ_ALERT_WEBHOOK_URL=')) webhook = line.slice(22).trim().replace(/^['\"]|['\"]$/g, '');
      if (line.startsWith('DLQ_ALERT_EMAIL_API_KEY=')) emailKey = line.slice(24).trim().replace(/^['\"]|['\"]$/g, '');
      if (line.startsWith('DLQ_ALERT_EMAIL_TO=')) emailTo = line.slice(19).trim().replace(/^['\"]|['\"]$/g, '');
    }

    let hasWebhook = false;
    let hasEmail = false;

    if (webhook) {
      const v = validateDestinationUrl(webhook);
      if (!v.valid) {
        console.error('DESTINATION_ERROR: Webhook URL validation failed: ' + v.error);
        process.exit(10);
      }
      hasWebhook = true;
    }

    if (emailKey || emailTo) {
      const vKey = validateEmailApiKey(emailKey);
      if (!vKey.valid) {
        console.error('DESTINATION_ERROR: Email API key validation failed: ' + vKey.error);
        process.exit(11);
      }
      const vTo = validateEmailRecipient(emailTo);
      if (!vTo.valid) {
        console.error('DESTINATION_ERROR: Email recipient validation failed: ' + vTo.error);
        process.exit(12);
      }
      hasEmail = true;
    }

    if (!hasWebhook && !hasEmail) {
      console.error('DESTINATION_ERROR: No outbound notification channels configured');
      process.exit(13);
    }

    console.log('VALID_DESTINATIONS: webhook=' + hasWebhook + ' email=' + hasEmail);
  } catch (err) {
    console.error('DESTINATION_ERROR: Unexpected validation exception: ' + (err && err.name ? err.name : 'Error'));
    process.exit(14);
  }
" 2>&1) || STRUCTURED_CHECK_EXIT=$?

if [ "${STRUCTURED_CHECK_EXIT}" -ne 0 ]; then
  if echo "${STRUCTURED_CHECK_OUTPUT}" | grep -q "DESTINATION_ERROR:"; then
    DEST_ERR=$(echo "${STRUCTURED_CHECK_OUTPUT}" | grep "DESTINATION_ERROR:" | head -n 1)
    echo "[-] ERROR: ${DEST_ERR}" >&2
  else
    echo "[-] ERROR: Structured credential validation failed with exit code ${STRUCTURED_CHECK_EXIT}." >&2
    if echo "${STRUCTURED_CHECK_OUTPUT}" | grep -q "Cannot find module"; then
      echo "[-] Diagnostic: Dispatcher script or required dependency missing." >&2
    fi
  fi
  exit 1
fi

if ! echo "${STRUCTURED_CHECK_OUTPUT}" | grep -q "^VALID_DESTINATIONS:"; then
  echo "[-] ERROR: Structured credential validation succeeded without emitting required VALID_DESTINATIONS marker!" >&2
  exit 1
fi

DEST_LINE=$(echo "${STRUCTURED_CHECK_OUTPUT}" | grep "^VALID_DESTINATIONS:" | head -n 1)
HAS_WEBHOOK=false
HAS_EMAIL=false
if echo "${DEST_LINE}" | grep -q "webhook=true"; then HAS_WEBHOOK=true; fi
if echo "${DEST_LINE}" | grep -q "email=true"; then HAS_EMAIL=true; fi

if [ "${HAS_WEBHOOK}" != "true" ] && [ "${HAS_EMAIL}" != "true" ]; then
  echo "[-] ERROR: Structured credential validation completed without any active outbound destinations!" >&2
  exit 1
fi

echo "[+] Structured destinations validated: Webhook=${HAS_WEBHOOK}, Email=${HAS_EMAIL}."

# Check 1.5: Existing DLQ worker timer must be enabled and active
echo "[*] Checking existing edclipse-dlq.timer status..."
DLQ_EN=$(systemctl is-enabled edclipse-dlq.timer 2>/dev/null || echo "disabled")
DLQ_ACT=$(systemctl is-active edclipse-dlq.timer 2>/dev/null || echo "inactive")
if [ "${DLQ_EN}" != "enabled" ] || [ "${DLQ_ACT}" != "active" ]; then
  echo "[-] ERROR: Existing edclipse-dlq.timer is not healthy (enabled=${DLQ_EN}, active=${DLQ_ACT})!" >&2
  exit 1
fi
echo "[+] Existing edclipse-dlq.timer verified: enabled and active."

# Check 1.6: Production web container health & zero restarts
echo "[*] Checking production web container health..."
WEB_CONTAINER_STATE=$(docker inspect --format '{{.State.Status}}' edclipse_web 2>/dev/null || echo "unknown")
WEB_RESTART_COUNT=$(docker inspect --format '{{.RestartCount}}' edclipse_web 2>/dev/null || echo "-1")

if [ "${WEB_CONTAINER_STATE}" != "running" ] || [ "${WEB_RESTART_COUNT}" -ne 0 ]; then
  echo "[-] ERROR: edclipse_web is not healthy (State: ${WEB_CONTAINER_STATE}, Restarts: ${WEB_RESTART_COUNT})!" >&2
  exit 1
fi

HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" "${HTTP_ENDPOINT}" || echo "000")
if [ "${HTTP_CODE}" != "200" ]; then
  echo "[-] ERROR: Public HTTPS endpoint returned ${HTTP_CODE} (expected 200)!" >&2
  exit 1
fi
echo "[+] Production web confirmed: running, 0 restarts, HTTP 200 OK."

# Check 1.7: Financial integrity baseline
echo "[*] Checking financial integrity on live database..."
if ! node "${FIN_SCRIPT}" > /dev/null 2>&1; then
  echo "[-] ERROR: Pre-activation financial integrity verification failed!" >&2
  exit 1
fi
echo "[+] Financial integrity: 10/10 PASS."
echo "[+] All Pre-Activation Gate checks PASSED."

if [ "$DRY_RUN" = "true" ]; then
  echo ""
  echo "=== DRY RUN COMPLETED SUCCESSFULLY ==="
  echo "[+] All Stage 2 preflight checks passed. System is ready for Founder activation."
  exit 0
fi

# ------------------------------------------------------------------------------
# 4. CONTROLLED ATOMIC INSTALLATION
# ------------------------------------------------------------------------------
echo ""
echo "=== STEP 2: CONTROLLED INSTALLATION ==="

# Record pre-activation invocation ID, activation start epoch, and baseline log lines (Directive 52B § 2 & 3)
ACTIVATION_START_EPOCH=$(date +%s)
PRE_INVOCATION=$(systemctl show "${SERVICE_NAME}" -p InvocationID --value 2>/dev/null || echo "none")
WATCHDOG_LOG="${APP_DIR}/logs/dlq_watchdog.log"
PRE_LOG_LINES=0
if [ -f "${WATCHDOG_LOG}" ]; then
  PRE_LOG_LINES=$(wc -l < "${WATCHDOG_LOG}" | tr -d ' ')
fi

# Step 2.1: Back up existing Stage 1 service file
echo "[*] Creating backup of current Stage 1 service unit..."
if ! sudo cp "${SERVICE_DEST}" "${SERVICE_BAK}"; then
  echo "[-] ERROR: Failed to create Stage 1 backup at ${SERVICE_BAK}!" >&2
  exit 1
fi
BACKUP_CREATED=true
echo "[+] Backup created: ${SERVICE_BAK}"

# Step 2.2: Copy Stage 2 service template to .tmp and atomic mv
echo "[*] Deploying Stage 2 service definition..."
LOCAL_TMP="/tmp/${SERVICE_NAME}.tmp.$$"
sed "s|EnvironmentFile=.*|EnvironmentFile=${ENV_FILE}|" "${STAGE2_TEMPLATE}" > "${LOCAL_TMP}"
if ! sudo cp "${LOCAL_TMP}" "${SERVICE_DEST}.tmp"; then
  rm -f "${LOCAL_TMP}" 2>/dev/null || true
  echo "[-] ERROR: Failed to copy template to temporary file!" >&2
  exit 1
fi
rm -f "${LOCAL_TMP}" 2>/dev/null || true

sudo chown root:root "${SERVICE_DEST}.tmp"
sudo chmod 0644 "${SERVICE_DEST}.tmp"

if ! sudo mv "${SERVICE_DEST}.tmp" "${SERVICE_DEST}"; then
  echo "[-] ERROR: Atomic move of Stage 2 service unit failed!" >&2
  exit 1
fi
SERVICE_UPDATED=true

# Step 2.3: Reload systemd daemon
echo "[*] Reloading systemd daemon..."
if ! sudo systemctl daemon-reload; then
  echo "[-] ERROR: systemctl daemon-reload failed after Stage 2 deployment!" >&2
  exit 1
fi

# ------------------------------------------------------------------------------
# 5. EFFECTIVE UNIT CONFIGURATION VERIFICATION (DIRECTIVE 52A § 2)
# ------------------------------------------------------------------------------
echo ""
echo "=== STEP 3: EFFECTIVE UNIT CONFIGURATION VERIFICATION ==="

# Step 3.1: Syntax analysis
if ! systemd-analyze verify "${SERVICE_DEST}" "${TIMER_DEST}"; then
  echo "[-] ERROR: systemd-analyze verify failed on Stage 2 service unit!" >&2
  exit 1
fi
echo "[+] systemd-analyze verify passed."

# Step 3.2: Inspect effective installed ExecStart property
EFFECTIVE_EXEC=$(systemctl show "${SERVICE_NAME}" -p ExecStart --value 2>/dev/null || echo "unknown")
if echo "${EFFECTIVE_EXEC}" | grep -q -- '--no-alert'; then
  echo "[-] ERROR: Effective installed ExecStart still contains --no-alert flag!" >&2
  exit 1
fi
if ! echo "${EFFECTIVE_EXEC}" | grep -q 'dlq_watchdog.cjs'; then
  echo "[-] ERROR: Effective installed ExecStart does not target dlq_watchdog.cjs!" >&2
  exit 1
fi
echo "[+] Effective ExecStart verified: alert dispatching enabled (without --no-alert)."

# Step 3.3: Inspect effective EnvironmentFiles property
EFFECTIVE_ENV=$(systemctl show "${SERVICE_NAME}" -p EnvironmentFiles --value 2>/dev/null || echo "unknown")
if ! echo "${EFFECTIVE_ENV}" | grep -q "${ENV_FILE}"; then
  echo "[-] ERROR: Effective installed unit does not reference ${ENV_FILE} in EnvironmentFiles!" >&2
  exit 1
fi
echo "[+] Effective EnvironmentFiles verified: references ${ENV_FILE}."

# Step 3.4: Verify watchdog timer remains active and enabled
CHECK_TIMER=$(systemctl is-active "${TIMER_NAME}" 2>/dev/null || echo "inactive")
CHECK_TIMER_EN=$(systemctl is-enabled "${TIMER_NAME}" 2>/dev/null || echo "disabled")
if [ "${CHECK_TIMER}" != "active" ] || [ "${CHECK_TIMER_EN}" != "enabled" ]; then
  echo "[-] ERROR: ${TIMER_NAME} is not active/enabled after Stage 2 deployment!" >&2
  exit 1
fi
echo "[+] Watchdog timer confirmed active and enabled on schedule."

# Step 3.5: Verify worker timer remains active and enabled
CHECK_DLQ=$(systemctl is-active edclipse-dlq.timer 2>/dev/null || echo "inactive")
if [ "${CHECK_DLQ}" != "active" ]; then
  echo "[-] ERROR: edclipse-dlq.timer is not active after Stage 2 deployment!" >&2
  exit 1
fi
echo "[+] Existing DLQ worker timer confirmed active."

# ------------------------------------------------------------------------------
# 6. MANDATORY AUTHENTIC SCHEDULED-EXECUTION ACCEPTANCE GATE (DIRECTIVE 52B)
# ------------------------------------------------------------------------------
echo ""
echo "=== STEP 4: MANDATORY AUTHENTIC SCHEDULED-EXECUTION ACCEPTANCE GATE ==="
echo "[*] Waiting for authentic timer-triggered execution (pre-invocation: ${PRE_INVOCATION}, pre-log-lines: ${PRE_LOG_LINES})..."
MAX_WAIT="${WATCHDOG_MAX_WAIT:-660}"
WAIT_INTERVAL="${WATCHDOG_WAIT_INTERVAL:-5}"
echo "[*] Maximum wait time: ${MAX_WAIT} seconds (poll interval: ${WAIT_INTERVAL}s)..."

ELAPSED=0
SCHEDULED_INVOCATION=""

while [ "${ELAPSED}" -lt "${MAX_WAIT}" ]; do
  CURRENT_INVOCATION=$(systemctl show "${SERVICE_NAME}" -p InvocationID --value 2>/dev/null || echo "")
  if [ -n "${CURRENT_INVOCATION}" ] && [ "${CURRENT_INVOCATION}" != "n/a" ] && [ "${CURRENT_INVOCATION}" != "${PRE_INVOCATION}" ]; then
    SERVICE_STATE=$(systemctl show "${SERVICE_NAME}" -p ActiveState --value 2>/dev/null || echo "")
    if [ "${SERVICE_STATE}" = "inactive" ] || [ "${SERVICE_STATE}" = "failed" ]; then
      SCHEDULED_INVOCATION="${CURRENT_INVOCATION}"
      break
    fi
  fi
  sleep "${WAIT_INTERVAL}"
  ELAPSED=$((ELAPSED + WAIT_INTERVAL))
done

if [ -z "${SCHEDULED_INVOCATION}" ]; then
  echo "[-] ERROR: Timed out waiting for authentic scheduled execution after ${ELAPSED}s!" >&2
  exit 1
fi

echo "[+] Authentic scheduled execution captured: InvocationID=${SCHEDULED_INVOCATION}."

# Step 4.1: Verify invocation telemetry, exit status, and start timestamp (Directive 52B § 3)
EXEC_RESULT=$(systemctl show "${SERVICE_NAME}" -p Result --value 2>/dev/null || echo "unknown")
EXEC_STATUS=$(systemctl show "${SERVICE_NAME}" -p ExecMainStatus --value 2>/dev/null || echo "-1")
EXEC_START=$(systemctl show "${SERVICE_NAME}" -p ExecMainStartTimestamp --value 2>/dev/null || echo "")
EXEC_START_EPOCH=$(parse_epoch "${EXEC_START}")

echo "[+] Scheduled Execution Telemetry: InvocationID=${SCHEDULED_INVOCATION}, Result=${EXEC_RESULT}, Status=${EXEC_STATUS}"
echo "[+] Scheduled Execution Start: ${EXEC_START} (Epoch: ${EXEC_START_EPOCH})"

if [ -z "${SCHEDULED_INVOCATION}" ] || [ "${SCHEDULED_INVOCATION}" = "n/a" ]; then
  echo "[-] ERROR: Scheduled execution InvocationID is empty or missing!" >&2
  exit 1
fi

if [ -n "${PRE_INVOCATION}" ] && [ "${SCHEDULED_INVOCATION}" = "${PRE_INVOCATION}" ]; then
  echo "[-] ERROR: Scheduled execution InvocationID matches stale pre-activation invocation!" >&2
  exit 1
fi

if [ "${EXEC_RESULT}" != "success" ] || [ "${EXEC_STATUS}" -ne 0 ]; then
  echo "[-] ERROR: Scheduled execution failed (Result=${EXEC_RESULT}, ExitStatus=${EXEC_STATUS})!" >&2
  exit 1
fi

if [ -z "${EXEC_START_EPOCH}" ] || [ "${EXEC_START_EPOCH}" -le 0 ]; then
  echo "[-] ERROR: Failed to obtain valid scheduled execution start epoch (raw: '${EXEC_START}', epoch: '${EXEC_START_EPOCH}')!" >&2
  exit 1
fi

if [ -z "${ACTIVATION_START_EPOCH}" ] || [ "${ACTIVATION_START_EPOCH}" -le 0 ]; then
  echo "[-] ERROR: Activation start epoch is invalid or missing (epoch: '${ACTIVATION_START_EPOCH}')!" >&2
  exit 1
fi

if [ "${EXEC_START_EPOCH}" -lt "$((ACTIVATION_START_EPOCH - 5))" ]; then
  echo "[-] ERROR: Scheduled execution start timestamp (${EXEC_START_EPOCH}) predates activation start (${ACTIVATION_START_EPOCH})!" >&2
  exit 1
fi
echo "[+] Scheduled execution exit status verified: Result=success, ExitCode=0."

# Step 4.2: Exact Log Slice Correlation & Single-Invocation Parsing (Directive 52C & 52D)
POST_LOG_LINES=0
if [ -f "${WATCHDOG_LOG}" ]; then
  POST_LOG_LINES=$(wc -l < "${WATCHDOG_LOG}" | tr -d ' ')
fi

SLICE_LINES=$((POST_LOG_LINES - PRE_LOG_LINES))
echo "[*] Correlating exact log slice: pre-lines=${PRE_LOG_LINES}, post-lines=${POST_LOG_LINES}, slice-lines=${SLICE_LINES}..."

if [ "${SLICE_LINES}" -le 0 ]; then
  echo "[-] ERROR: No log lines generated during scheduled execution (pre=${PRE_LOG_LINES}, post=${POST_LOG_LINES})!" >&2
  exit 1
fi

LOG_SLICE=$(tail -n +"$((PRE_LOG_LINES + 1))" "${WATCHDOG_LOG}" | head -n "${SLICE_LINES}")

echo "[*] Parsing discrete audit records and validating single-invocation correlation..."
set +e
export EXEC_START_EPOCH="${EXEC_START_EPOCH}"
export ACTIVATION_START_EPOCH="${ACTIVATION_START_EPOCH}"
PARSE_RESULT=$(printf '%s\n' "${LOG_SLICE}" | EXEC_START_EPOCH="${EXEC_START_EPOCH}" ACTIVATION_START_EPOCH="${ACTIVATION_START_EPOCH}" node -e '
  const fs = require("fs");
  const rawExecStart = (process.env.EXEC_START_EPOCH || "").trim();
  const rawActivationStart = (process.env.ACTIVATION_START_EPOCH || "").trim();

  if (!rawExecStart || !rawActivationStart) {
    console.error("[-] ERROR: Mandatory timing environment variables missing (EXEC_START_EPOCH or ACTIVATION_START_EPOCH absent)!");
    process.exit(19);
  }

  const execStartEpoch = parseInt(rawExecStart, 10);
  const activationStartEpoch = parseInt(rawActivationStart, 10);

  if (isNaN(execStartEpoch) || execStartEpoch <= 0 || isNaN(activationStartEpoch) || activationStartEpoch <= 0) {
    console.error(`[-] ERROR: Invalid timing environment variables (EXEC_START_EPOCH=${rawExecStart}, ACTIVATION_START_EPOCH=${rawActivationStart}; must be positive epoch integers)!`);
    process.exit(19);
  }

  if (execStartEpoch < activationStartEpoch - 5) {
    console.error(`[-] ERROR: Scheduled execution start timestamp (${execStartEpoch}) predates activation start (${activationStartEpoch})!`);
    process.exit(19);
  }

  const input = fs.readFileSync(0, "utf-8");

  const lines = input.split("\n");
  const records = [];
  let currentRecord = null;
  const leadingLines = [];

  for (const line of lines) {
    const trimmed = line.trim();
    const headerMatch = trimmed.match(/^===\s*EDCLIPSE DLQ WATCHDOG AUDIT\s*\[([^\]]+)\]\s*===$/);
    if (headerMatch) {
      if (currentRecord) {
        records.push(currentRecord);
      }
      const tsStr = headerMatch[1].trim();
      let epoch = 0;
      try {
        epoch = Math.floor(Date.parse(tsStr) / 1000);
      } catch (e) {
        epoch = 0;
      }
      currentRecord = {
        timestampStr: tsStr,
        epoch: isNaN(epoch) ? 0 : epoch,
        overallHealth: null,
        overallHealthCount: 0,
        dimensions: {},
        dimensionStatuses: {},
        rawLines: [line]
      };
    } else if (currentRecord) {
      currentRecord.rawLines.push(line);
      const healthMatch = trimmed.match(/^Overall Health:\s*([A-Za-z_-]+)/);
      if (healthMatch) {
        currentRecord.overallHealthCount++;
        currentRecord.overallHealth = healthMatch[1];
      }
      const dimMatch = trimmed.match(/^(\[PASS\]|\[-\]\s*FAIL|\[FAIL\])\s+([A-Z_]+)\s*:\s*(.*)$/);
      if (dimMatch) {
        const status = dimMatch[1].includes("PASS") ? "PASS" : "FAIL";
        const dimName = dimMatch[2];
        const details = dimMatch[3];
        if (!currentRecord.dimensions[dimName]) {
          currentRecord.dimensions[dimName] = [];
        }
        currentRecord.dimensions[dimName].push({ status, details, raw: trimmed });
        if (!currentRecord.dimensionStatuses[dimName]) {
          currentRecord.dimensionStatuses[dimName] = new Set();
        }
        currentRecord.dimensionStatuses[dimName].add(status);
      }
    } else {
      if (trimmed) {
        leadingLines.push(trimmed);
      }
    }
  }

  if (currentRecord) {
    records.push(currentRecord);
  }

  // 1. Check for orphaned / severed leading lines before first header
  for (const l of leadingLines) {
    if (l.startsWith("Overall Health:") || l.includes("[PASS]") || l.includes("FAIL")) {
      console.error("[-] ERROR: Incomplete or orphaned audit lines detected before audit header in log slice!");
      process.exit(20);
    }
  }

  // 2. Check for zero records
  if (records.length === 0) {
    console.error("[-] ERROR: Scheduled execution log slice contains zero complete audit records!");
    process.exit(21);
  }

  // 3. Check for invalid or unparseable timestamps
  for (const rec of records) {
    if (!rec.epoch || rec.epoch <= 0) {
      console.error(`[-] ERROR: Scheduled execution log slice does not contain valid audit header timestamp (${rec.timestampStr})!`);
      process.exit(22);
    }
  }

  // 4. Check for duplicate timestamps across records in slice
  const seenTimestamps = new Set();
  for (const rec of records) {
    if (seenTimestamps.has(rec.timestampStr)) {
      console.error(`[-] ERROR: Duplicate audit timestamp detected in log slice: ${rec.timestampStr}!`);
      process.exit(23);
    }
    seenTimestamps.add(rec.timestampStr);
  }

  function hasAnyFails(r) {
    for (const statuses of Object.values(r.dimensionStatuses)) {
      if (statuses.has("FAIL")) return true;
    }
    return false;
  }

  // 5. Check multiple records & mixed health results
  if (records.length > 1) {
    const hasHealthy = records.some(r => r.overallHealth === "HEALTHY" && !hasAnyFails(r));
    const hasUnhealthy = records.some(r => r.overallHealth !== "HEALTHY" || hasAnyFails(r));
    if (hasHealthy && hasUnhealthy) {
      console.error(`[-] ERROR: Multiple audit records (${records.length}) detected with mixed health results in log slice!`);
      process.exit(24);
    }
    console.error(`[-] ERROR: Ambiguous audit records: multiple discrete records (${records.length}) detected in scheduled execution log slice!`);
    process.exit(25);
  }

  // Exactly one record
  const record = records[0];

  // 6. Verify skew against systemd ExecMainStartTimestamp (mandatory fail-closed)
  const skew = record.epoch - execStartEpoch;
  if (skew < -30 || skew > 30) {
    console.error(`[-] ERROR: Scheduled execution log timestamp skew too large (${skew}s between audit and service start)!`);
    process.exit(26);
  }
  if (record.epoch < activationStartEpoch - 5) {
    console.error(`[-] ERROR: Scheduled execution audit record timestamp (${record.epoch}) predates activation start (${activationStartEpoch})!`);
    process.exit(27);
  }

  // 7. Verify all 6 required dimensions in this single record (BEFORE Overall Health check)
  const REQUIRED_DIMS = ["TIMER_STATUS", "EXECUTION_RECENCY", "WORKER_HEALTH", "CONTAINER_CLEANUP", "QUARANTINED_JOBS", "FINANCIAL_INTEGRITY"];
  for (const dim of REQUIRED_DIMS) {
    if (!record.dimensions[dim] || record.dimensions[dim].length === 0) {
      console.error(`[-] ERROR: Scheduled execution log slice missing [PASS] for dimension ${dim}!`);
      process.exit(31);
    }
    const statuses = record.dimensionStatuses[dim];
    if (statuses.has("PASS") && statuses.has("FAIL")) {
      console.error(`[-] ERROR: Contradictory dimensions: dimension ${dim} reported both [PASS] and [FAIL] in same audit record!`);
      process.exit(32);
    }
    if (statuses.has("FAIL") || !statuses.has("PASS")) {
      console.error(`[-] ERROR: Scheduled execution log slice missing [PASS] for dimension ${dim}!`);
      process.exit(33);
    }
  }

  // 8. Check Overall Health completeness and consistency
  if (record.overallHealthCount === 0) {
    console.error("[-] ERROR: Scheduled execution audit record missing Overall Health line!");
    process.exit(28);
  }
  if (record.overallHealthCount > 1) {
    console.error("[-] ERROR: Contradictory audit record: multiple conflicting Overall Health lines detected!");
    process.exit(29);
  }
  if (record.overallHealth !== "HEALTHY") {
    console.error(`[-] ERROR: Scheduled execution audit record does not report '\''Overall Health: HEALTHY'\'' (actual: ${record.overallHealth})!`);
    process.exit(30);
  }

  // 9. Contradiction check: HEALTHY overall but has failed dimensions
  if (record.overallHealth === "HEALTHY" && hasAnyFails(record)) {
    console.error("[-] ERROR: Contradictory audit record: Overall Health is HEALTHY but contains failing dimension!");
    process.exit(34);
  }

  console.log(`[+] Single-invocation audit record accepted: ts=${record.timestampStr}, epoch=${record.epoch}, dimensions=6/6 [PASS], health=HEALTHY`);
' 2>&1)
PARSE_EXIT=$?
set -e

if [ "${PARSE_EXIT}" -ne 0 ]; then
  echo "${PARSE_RESULT}" >&2
  exit 1
fi

echo "${PARSE_RESULT}"
echo "[+] All 6 health dimensions verified PASS in scheduled execution log slice."

# Step 4.4: Independent verification of financial integrity on live database (Directive 52B § 3)
echo "[*] Running independent post-scheduled financial integrity verification..."
if ! node "${FIN_SCRIPT}" > /dev/null 2>&1; then
  echo "[-] ERROR: Post-execution financial integrity verification failed (10/10 assertions not satisfied)!" >&2
  exit 1
fi
echo "[+] Post-execution financial integrity: 10/10 PASS."

ACTIVATION_SUCCESS=true
echo ""
echo "=============================================================================="
echo "EDCLIPSE DLQ WATCHDOG STAGE 2 ACTIVATION SUCCESSFUL"
echo "=============================================================================="
echo "[+] Watchdog service upgraded to Stage 2 (outbound alerting configuration)."
echo "[+] Effective ExecStart: ${EFFECTIVE_EXEC}"
echo "[+] Effective EnvironmentFiles: ${EFFECTIVE_ENV}"
echo "[+] Outbound channels configured: Webhook=${HAS_WEBHOOK}, Email=${HAS_EMAIL}"
echo "[+] Stage 1 backup preserved at: ${SERVICE_BAK}"
echo "[+] Controlled delivery test command (requires Founder authorization):"
echo "    node scripts/dlq_watchdog.cjs --test-delivery --confirm"
echo "[+] To rollback to Stage 1 observation mode:"
echo "    bash scripts/rollback_dlq_watchdog_stage2.sh --confirm"
echo "=============================================================================="
exit 0
