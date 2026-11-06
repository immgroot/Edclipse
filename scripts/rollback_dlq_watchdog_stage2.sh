#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — STAGE 2 TO STAGE 1 WATCHDOG ROLLBACK RUNNER
# ==============================================================================
# Target: Restores read-only observation mode (--no-alert) from Stage 2 alerting
# Governance: Edclipse Master Rule 17 & Master Rule 18 (Founder Directive 52)
# ==============================================================================

set -euo pipefail

APP_DIR="${APP_DIR:-/home/edclipse/Edclipse}"
SERVICE_NAME="edclipse-dlq-watchdog.service"
TIMER_NAME="edclipse-dlq-watchdog.timer"
SYSTEMD_DIR="${SYSTEMD_DEST_DIR:-/etc/systemd/system}"
SERVICE_DEST="${SYSTEMD_DIR}/${SERVICE_NAME}"
SERVICE_BAK="${SYSTEMD_DIR}/${SERVICE_NAME}.stage1.bak"
STAGE1_TEMPLATE="${APP_DIR}/scripts/systemd/edclipse-dlq-watchdog.service"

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

echo ""
echo "=== STEP 1: RESTORING STAGE 1 SERVICE UNIT ==="

RESTORE_SOURCE=""
if [ -f "${SERVICE_BAK}" ]; then
  RESTORE_SOURCE="${SERVICE_BAK}"
  echo "[*] Using Stage 1 backup file: ${SERVICE_BAK}"
elif [ -f "${STAGE1_TEMPLATE}" ]; then
  RESTORE_SOURCE="${STAGE1_TEMPLATE}"
  echo "[*] Using repository Stage 1 template: ${STAGE1_TEMPLATE}"
else
  echo "[-] ERROR: Neither Stage 1 backup nor repository template found!" >&2
  exit 1
fi

sudo cp "${RESTORE_SOURCE}" "${SERVICE_DEST}.tmp"
sudo chown root:root "${SERVICE_DEST}.tmp"
sudo chmod 0644 "${SERVICE_DEST}.tmp"
sudo mv "${SERVICE_DEST}.tmp" "${SERVICE_DEST}"
sudo rm -f "${SERVICE_BAK}" 2>/dev/null || true

echo "[*] Reloading systemd daemon..."
sudo systemctl daemon-reload

echo ""
echo "=== STEP 2: VERIFYING ROLLBACK OUTCOME ==="

CHECK_SERVICE_FLAG=$(grep -F 'dlq_watchdog.cjs --no-alert' "${SERVICE_DEST}" || true)
if [ -z "${CHECK_SERVICE_FLAG}" ]; then
  echo "[-] ERROR: Restored service unit missing mandatory --no-alert flag!" >&2
  exit 1
fi
echo "[+] Service unit verified with --no-alert."

CHECK_TIMER=$(systemctl is-active "${TIMER_NAME}" 2>/dev/null || echo "inactive")
if [ "${CHECK_TIMER}" != "active" ]; then
  echo "[-] ERROR: ${TIMER_NAME} is not active after rollback!" >&2
  exit 1
fi
echo "[+] Watchdog timer confirmed active."

DLQ_ACT=$(systemctl is-active edclipse-dlq.timer 2>/dev/null || echo "inactive")
if [ "${DLQ_ACT}" != "active" ]; then
  echo "[-] ERROR: Existing edclipse-dlq.timer is not active!" >&2
  exit 1
fi
echo "[+] Existing DLQ timer confirmed active."

echo ""
echo "=============================================================================="
echo "[+] STAGE 2 ROLLBACK COMPLETED CLEANLY"
echo "[+] DLQ Watchdog restored to Stage 1 read-only observation mode (--no-alert)."
echo "=============================================================================="
exit 0
