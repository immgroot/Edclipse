#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — PRODUCTION SUBSCRIPTION EXPIRY CRON WRAPPER (DEC-026)
# Target: Daily automated pre-expiry reminder dispatch at 06:00 UTC
# Governance: Edclipse Master Rule 17 & Master Rule 18
# Security: Strict 0700 permissions; credential never exposed in args or logs;
#           deterministic trap cleanup on normal completion, timeouts, and signals.
# ==============================================================================
set -eo pipefail

LOCK_DIR="/home/edclipse/Edclipse/locks"
LOG_DIR="/home/edclipse/Edclipse/logs"
ENV_FILE="/home/edclipse/Edclipse/.env.production"
LOCK_FILE="${LOCK_DIR}/subscription_expiry_cron.lock"
LOG_FILE="${LOG_DIR}/cron_subscription_expiry.log"

# Temporary working directory reference initialized to empty for trap cleanup
TMP_WORK_DIR=""

cleanup() {
  # Reliable atomic cleanup of temporary directory and credentials across all exits
  if [ -n "${TMP_WORK_DIR:-}" ] && [ -d "$TMP_WORK_DIR" ]; then
    rm -rf "$TMP_WORK_DIR"
    TMP_WORK_DIR=""
  fi
}

handle_signal() {
  # Handler for INT, TERM, HUP signals to guarantee cleanup before exiting
  cleanup
  trap - EXIT
  exit 143
}

# Attach traps: EXIT for normal and error exits; INT/TERM/HUP for process signals
trap cleanup EXIT
trap handle_signal INT TERM HUP

mkdir -p "$LOCK_DIR" "$LOG_DIR"
chmod 700 "$LOCK_DIR" "$LOG_DIR"

# 1. Anti-Overlapping Invocation Guard via File Descriptor Lock (flock)
exec 200>"$LOCK_FILE"
if ! flock -n 200; then
  echo "[$(date -u '+%Y-%m-%d %H:%M:%S UTC')] [WARN] Overlapping cron execution detected; lock busy. Exiting." >> "$LOG_FILE"
  exit 49
fi

# 2. Read CRON_SECRET securely from .env.production
if [ ! -f "$ENV_FILE" ]; then
  echo "[$(date -u '+%Y-%m-%d %H:%M:%S UTC')] [FATAL] Environment file not found: $ENV_FILE" >> "$LOG_FILE"
  exit 1
fi

CRON_SECRET=$(grep '^CRON_SECRET=' "$ENV_FILE" | cut -d= -f2- | tr -d '\r\n')
if [ -z "$CRON_SECRET" ] || [ "${#CRON_SECRET}" -lt 16 ]; then
  echo "[$(date -u '+%Y-%m-%d %H:%M:%S UTC')] [FATAL] CRON_SECRET is missing or invalid in $ENV_FILE" >> "$LOG_FILE"
  exit 41
fi

# 3. Locate Target Web Application Container IP
CONTAINER_IP=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}' edclipse_web 2>/dev/null | awk '{print $1}')
if [ -z "$CONTAINER_IP" ]; then
  echo "[$(date -u '+%Y-%m-%d %H:%M:%S UTC')] [FATAL] Unable to determine edclipse_web container IP" >> "$LOG_FILE"
  exit 1
fi

TARGET_URL="http://${CONTAINER_IP}:3000/api/cron/subscription-expiry"

# 4. Create Protected Ephemeral Working Directory (mode 0700) and Config (mode 0600)
OLD_UMASK=$(umask)
umask 077
TMP_WORK_DIR=$(mktemp -d /tmp/edclipse_cron_work_XXXXXX)
chmod 700 "$TMP_WORK_DIR"

CURL_CFG="${TMP_WORK_DIR}/curl.cfg"
RESP_BODY_FILE="${TMP_WORK_DIR}/resp.json"
touch "$CURL_CFG" "$RESP_BODY_FILE"
chmod 600 "$CURL_CFG" "$RESP_BODY_FILE"
umask "$OLD_UMASK"

printf 'header = "Authorization: Bearer %s"\nheader = "Accept: application/json"\n' "$CRON_SECRET" > "$CURL_CFG"

# Unset in shell memory immediately after file generation
unset CRON_SECRET

# 5. Execute HTTP Request with Scheduler-Level Timeout (max 180s)
# Note: Temporarily disable -e around curl so transport errors (e.g., timeout exit code 28)
# can be captured and logged explicitly before script termination.
HTTP_CODE="000"
CURL_STATUS=0

set +e
HTTP_CODE=$(curl -s -S \
  --connect-timeout 15 \
  --max-time 180 \
  --config "$CURL_CFG" \
  -o "$RESP_BODY_FILE" \
  -w "%{http_code}" \
  "$TARGET_URL")
CURL_STATUS=$?
set -e

# Immediately scrub credential config as soon as curl completes
if [ -f "$CURL_CFG" ]; then
  rm -f "$CURL_CFG"
fi

TIMESTAMP=$(date -u '+%Y-%m-%d %H:%M:%S UTC')
SANITIZED_BODY=""
if [ -f "$RESP_BODY_FILE" ]; then
  SANITIZED_BODY=$(tr -d '\r\n' < "$RESP_BODY_FILE" | cut -c 1-1000)
fi

# Clean up working directory before branching to final exit codes
cleanup

# 6. Check for Curl Transport Errors vs. HTTP Application Responses
if [ "$CURL_STATUS" -ne 0 ] || [ "$HTTP_CODE" = "000" ]; then
  echo "[$TIMESTAMP] [TRANSPORT-ERROR] curl exited with status $CURL_STATUS (HTTP $HTTP_CODE) - network or connection failure" >> "$LOG_FILE"
  exit 1
fi

# 7. Parse Application Response & Log Sanitized Operational Summary
case "$HTTP_CODE" in
  200)
    echo "[$TIMESTAMP] [SUCCESS] HTTP 200 - $SANITIZED_BODY" >> "$LOG_FILE"
    exit 0
    ;;
  207)
    echo "[$TIMESTAMP] [MULTI-STATUS / CIRCUIT-BREAKER] HTTP 207 - $SANITIZED_BODY" >> "$LOG_FILE"
    exit 27
    ;;
  401)
    echo "[$TIMESTAMP] [AUTH-FAILURE] HTTP 401 - Unauthorized: check CRON_SECRET" >> "$LOG_FILE"
    exit 41
    ;;
  409)
    echo "[$TIMESTAMP] [LOCK-CONTENTION] HTTP 409 - Runner advisory lock held by another process" >> "$LOG_FILE"
    exit 49
    ;;
  429)
    echo "[$TIMESTAMP] [RATE-LIMITED] HTTP 429 - Provider rate limit encountered" >> "$LOG_FILE"
    exit 29
    ;;
  5*)
    echo "[$TIMESTAMP] [SERVER-ERROR] HTTP $HTTP_CODE - $SANITIZED_BODY" >> "$LOG_FILE"
    exit 50
    ;;
  *)
    echo "[$TIMESTAMP] [UNEXPECTED-ERROR] HTTP $HTTP_CODE - $SANITIZED_BODY" >> "$LOG_FILE"
    exit 1
    ;;
esac
