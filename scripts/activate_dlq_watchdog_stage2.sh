#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — STAGE 2 PRODUCTION DLQ WATCHDOG ACTIVATION (ALERTING)
# ==============================================================================
# Target: Transition read-only watchdog to outbound alerting via EnvironmentFile
# Governance: Edclipse Master Rule 17 & Master Rule 18 (Founder Directive 52)
#
# Mandatory Operational Controls:
# 1. Non-root user guard: Must be executed as 'edclipse' (NEVER 'sudo bash ...')
# 2. Strict --confirm command-line interlock required
# 3. Environment credential file validation:
#    - Must exist at /home/edclipse/Edclipse/config/dlq_watchdog.env
#    - Must have mode 0600 (owner read/write only)
#    - Must be owned by edclipse:edclipse
#    - Must contain valid HTTPS webhook or Resend email credentials
# 4. Comprehensive read-only Pre-Activation Gate:
#    - Confirms Stage 1 watchdog timer is active and enabled
#    - Confirms existing edclipse-dlq.timer is active and enabled
#    - Confirms edclipse_web is running, 0 restarts, HTTP 200 OK
#    - Confirms financial ledger integrity passes 10/10
# 5. Atomic installation with backup and automated rollback trap:
#    - Backs up existing Stage 1 service file to .stage1.bak
#    - Restores Stage 1 unit automatically if reload or timer verification fails
# 6. Decoupled safety: Zero impact on existing edclipse-dlq.timer or production web.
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
ENV_FILE="${WATCHDOG_ENV_FILE:-${APP_DIR}/config/dlq_watchdog.env}"
FIN_SCRIPT="${APP_DIR}/scripts/verify_financial_integrity.cjs"
HTTP_ENDPOINT="${HTTP_ENDPOINT:-https://edclipse.com}"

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
for arg in "$@"; do
  if [ "$arg" = "--confirm" ]; then
    CONFIRMED=true
  elif [ "$arg" = "--dry-run" ]; then
    DRY_RUN=true
  fi
done

if [ "$CONFIRMED" != "true" ] && [ "$DRY_RUN" != "true" ]; then
  echo "[-] ERROR: This script activates Stage 2 production DLQ watchdog outbound alerts." >&2
  echo "[-] You must pass --confirm under Founder Directive 52 authorization, or --dry-run to validate." >&2
  echo "[-] Usage: bash $0 --confirm" >&2
  exit 1
fi

if [ "$DRY_RUN" != "true" ]; then
  echo "[+] Validating sudo access..."
  if ! sudo -v; then
    echo "[-] ERROR: sudo authentication failed. Aborting." >&2
    exit 1
  fi
fi

# ------------------------------------------------------------------------------
# 2. STATE TRACKING & DETERMINISTIC ROLLBACK TRAP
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
  echo "[-] ENGAGING STAGE 2 AUTOMATED ROLLBACK (exit=${final_exit})..." >&2

  # Restore Stage 1 backup if created
  if [ "$BACKUP_CREATED" = "true" ] && [ -f "${SERVICE_BAK}" ]; then
    echo "[*] Restoring Stage 1 service file from backup..." >&2
    sudo cp "${SERVICE_BAK}" "${SERVICE_DEST}" 2>/dev/null || true
    sudo systemctl daemon-reload 2>/dev/null || true
  fi

  # Remove temporary files
  sudo rm -f "${SERVICE_DEST}.tmp" 2>/dev/null || true

  # Verify watchdog timer health
  local check_timer_active
  check_timer_active=$(systemctl is-active "${TIMER_NAME}" 2>/dev/null || echo "inactive")
  echo "[*] Watchdog timer status after rollback: ${check_timer_active}" >&2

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

# Check 1.1: Stage 1 watchdog units must already be installed and active
echo "[*] Verifying existing Stage 1 watchdog units..."
if [ ! -f "${SERVICE_DEST}" ] || [ ! -f "${TIMER_DEST}" ]; then
  echo "[-] ERROR: Stage 1 watchdog units not found in ${SYSTEMD_DIR}! Stage 1 must be active first." >&2
  exit 1
fi

WATCHDOG_ACT=$(systemctl is-active "${TIMER_NAME}" 2>/dev/null || echo "inactive")
WATCHDOG_EN=$(systemctl is-enabled "${TIMER_NAME}" 2>/dev/null || echo "disabled")
if [ "${WATCHDOG_ACT}" != "active" ] || [ "${WATCHDOG_EN}" != "enabled" ]; then
  echo "[-] ERROR: Existing watchdog timer is not healthy (active=${WATCHDOG_ACT}, enabled=${WATCHDOG_EN})!" >&2
  exit 1
fi
echo "[+] Stage 1 watchdog timer verified: active and enabled."

# Check 1.2: Template file presence
echo "[*] Verifying Stage 2 service template..."
if [ ! -f "${STAGE2_TEMPLATE}" ]; then
  echo "[-] ERROR: Stage 2 template missing: ${STAGE2_TEMPLATE}" >&2
  exit 1
fi
echo "[+] Stage 2 template present."

# Check 1.3: Environment credential file presence & permissions
echo "[*] Verifying environment credential file: ${ENV_FILE}..."
if [ ! -f "${ENV_FILE}" ]; then
  echo "[-] ERROR: Credential file missing at ${ENV_FILE}!" >&2
  echo "[-] Create ${ENV_FILE} from config/dlq_watchdog.env.example with mode 0600." >&2
  exit 1
fi

# Check permissions: must be mode 600 or 400
ENV_MODE=$(stat -c '%a' "${ENV_FILE}" 2>/dev/null || stat -f '%Lp' "${ENV_FILE}" 2>/dev/null || echo "unknown")
if [ "${ENV_MODE}" != "600" ] && [ "${ENV_MODE}" != "400" ]; then
  echo "[-] ERROR: Insecure file mode on ${ENV_FILE} (actual: ${ENV_MODE}, required: 0600 or 0400)!" >&2
  exit 1
fi

# Check ownership: must be owned by edclipse
ENV_OWNER=$(stat -c '%U:%G' "${ENV_FILE}" 2>/dev/null || stat -f '%Su:%Sg' "${ENV_FILE}" 2>/dev/null || echo "unknown")
if [ "${ENV_OWNER}" != "edclipse:edclipse" ]; then
  echo "[-] ERROR: Invalid ownership on ${ENV_FILE} (actual: ${ENV_OWNER}, required: edclipse:edclipse)!" >&2
  exit 1
fi
echo "[+] Credential file verified: mode ${ENV_MODE}, owned by ${ENV_OWNER}."

# Check 1.4: Credential file contents validation (parse securely without exposing in logs)
echo "[*] Validating credential destinations in ${ENV_FILE}..."
HAS_WEBHOOK=false
HAS_EMAIL=false

WEBHOOK_LINE=$(grep -E '^[[:space:]]*DLQ_ALERT_WEBHOOK_URL=' "${ENV_FILE}" | head -n 1 || true)
if [ -n "${WEBHOOK_LINE}" ]; then
  WEBHOOK_VAL=$(echo "${WEBHOOK_LINE}" | cut -d'=' -f2- | tr -d '"'\'' ')
  if [[ "${WEBHOOK_VAL}" =~ ^https:// ]]; then
    HAS_WEBHOOK=true
    echo "[+] Valid HTTPS webhook destination configured."
  elif [[ "${WEBHOOK_VAL}" =~ ^http:// ]]; then
    echo "[-] ERROR: Insecure plain HTTP webhook destination detected in ${ENV_FILE}! All production webhooks must use HTTPS." >&2
    exit 1
  fi
fi

EMAIL_KEY_LINE=$(grep -E '^[[:space:]]*DLQ_ALERT_EMAIL_API_KEY=' "${ENV_FILE}" | head -n 1 || true)
EMAIL_TO_LINE=$(grep -E '^[[:space:]]*DLQ_ALERT_EMAIL_TO=' "${ENV_FILE}" | head -n 1 || true)
if [ -n "${EMAIL_KEY_LINE}" ] && [ -n "${EMAIL_TO_LINE}" ]; then
  EMAIL_KEY_VAL=$(echo "${EMAIL_KEY_LINE}" | cut -d'=' -f2- | tr -d '"'\'' ')
  EMAIL_TO_VAL=$(echo "${EMAIL_TO_LINE}" | cut -d'=' -f2- | tr -d '"'\'' ')
  if [ -n "${EMAIL_KEY_VAL}" ] && [ -n "${EMAIL_TO_VAL}" ] && [[ "${EMAIL_TO_VAL}" == *"@"* ]]; then
    HAS_EMAIL=true
    echo "[+] Valid email destination configured (Resend API)."
  fi
fi

if [ "${HAS_WEBHOOK}" != "true" ] && [ "${HAS_EMAIL}" != "true" ]; then
  echo "[-] ERROR: No valid outbound notification channels configured in ${ENV_FILE}!" >&2
  echo "[-] Must provide at least DLQ_ALERT_WEBHOOK_URL (HTTPS) or DLQ_ALERT_EMAIL_API_KEY + DLQ_ALERT_EMAIL_TO." >&2
  exit 1
fi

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

# Step 2.1: Back up existing Stage 1 service file
echo "[*] Creating backup of current Stage 1 service unit..."
sudo cp "${SERVICE_DEST}" "${SERVICE_BAK}"
BACKUP_CREATED=true
echo "[+] Backup created: ${SERVICE_BAK}"

# Step 2.2: Copy Stage 2 service template to .tmp and atomic mv
echo "[*] Deploying Stage 2 service definition..."
sudo cp "${STAGE2_TEMPLATE}" "${SERVICE_DEST}.tmp"
sudo chown root:root "${SERVICE_DEST}.tmp"
sudo chmod 0644 "${SERVICE_DEST}.tmp"
sudo mv "${SERVICE_DEST}.tmp" "${SERVICE_DEST}"
SERVICE_UPDATED=true

# Step 2.3: Reload systemd daemon
echo "[*] Reloading systemd daemon..."
sudo systemctl daemon-reload

# Step 2.4: Verify systemd syntax and timer status
echo "[*] Verifying unit configuration and timer health..."
if ! systemd-analyze verify "${SERVICE_DEST}" "${TIMER_DEST}"; then
  echo "[-] ERROR: systemd-analyze verify failed on Stage 2 service unit!" >&2
  exit 1
fi

CHECK_TIMER=$(systemctl is-active "${TIMER_NAME}" 2>/dev/null || echo "inactive")
if [ "${CHECK_TIMER}" != "active" ]; then
  echo "[-] ERROR: ${TIMER_NAME} is not active after Stage 2 deployment!" >&2
  exit 1
fi
echo "[+] Watchdog timer verified active."

ACTIVATION_SUCCESS=true
echo ""
echo "=============================================================================="
echo "EDCLIPSE DLQ WATCHDOG STAGE 2 ACTIVATION SUCCESSFUL"
echo "=============================================================================="
echo "[+] Watchdog service upgraded to Stage 2 (outbound alerting enabled)."
echo "[+] Outbound channels: Webhook=${HAS_WEBHOOK}, Email=${HAS_EMAIL}"
echo "[+] Backup preserved at: ${SERVICE_BAK}"
echo "[+] To rollback to Stage 1 observation mode: bash scripts/rollback_dlq_watchdog_stage2.sh --confirm"
echo "=============================================================================="
exit 0
