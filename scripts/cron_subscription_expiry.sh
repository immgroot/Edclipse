#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — PRODUCTION SUBSCRIPTION EXPIRY CRON WRAPPER (DEC-026)
# Target: Daily automated pre-expiry reminder dispatch at 06:00 UTC
# Governance: Edclipse Master Rule 17 & Master Rule 18
# Security: Strict 0700 permissions; credential never exposed in args or logs
# ==============================================================================
set -eo pipefail

LOCK_DIR="/home/edclipse/Edclipse/locks"
LOG_DIR="/home/edclipse/Edclipse/logs"
ENV_FILE="/home/edclipse/Edclipse/.env.production"
LOCK_FILE="${LOCK_DIR}/subscription_expiry_cron.lock"
LOG_FILE="${LOG_DIR}/cron_subscription_expiry.log"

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

# 4. Create Protected Ephemeral Curl Config (mode 0600) to Prevent Token Exposure in ps/args
CURL_CFG=$(mktemp /tmp/edclipse_cron_curl_XXXXXX.cfg)
chmod 600 "$CURL_CFG"
printf 'header = "Authorization: Bearer %s"\nheader = "Accept: application/json"\n' "$CRON_SECRET" > "$CURL_CFG"

# Unset in memory
unset CRON_SECRET

# 5. Execute HTTP Request with Scheduler-Level Timeout (max 180s)
RESP_BODY_FILE=$(mktemp /tmp/edclipse_cron_resp_XXXXXX.json)
chmod 600 "$RESP_BODY_FILE"

HTTP_CODE=000
HTTP_CODE=$(curl -s -S \
  --connect-timeout 15 \
  --max-time 180 \
  --config "$CURL_CFG" \
  -o "$RESP_BODY_FILE" \
  -w "%{http_code}" \
  "$TARGET_URL" || echo "000")

# Immediately scrub credentials config
rm -f "$CURL_CFG"

TIMESTAMP=$(date -u '+%Y-%m-%d %H:%M:%S UTC')
SANITIZED_BODY=$(tr -d '\r\n' < "$RESP_BODY_FILE" | cut -c 1-1000)
rm -f "$RESP_BODY_FILE"

# 6. Parse Outcome & Log Sanitized Operational Summary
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
