#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — EMERGENCY STAGING CADDY ROLLBACK RUNBOOK (REMEDIATED)
# Atomically restores original production Caddyfile from explicit backup and restarts Caddy
# Zero wildcards used. Single explicit backup path. Atomic file replacement.
# Governance: Master Rules 17 & 18 (Founder Directives 78K, 78L, 78L.1, 78L.2, 78L.3)
# Directive 78L.3: umask 077 enforced; configuration permissions restricted
# ==============================================================================
set -euo pipefail
umask 077

PROD_CADDYFILE="/home/edclipse/Edclipse/Caddyfile"
EXPLICIT_BACKUP="/home/edclipse/Edclipse/Caddyfile.production.v1.28.1.bak"
EXPECTED_ORIG_SHA="25a57fc268cee55174ae85ef4cb924ddd35806092c9b4bec1a63166e7ef4be74"

PROD_DIR="$(dirname "$PROD_CADDYFILE")"
ROLLBACK_RUN_ID="rb_${$}_$(date +%s%N 2>/dev/null || date +%s)"
ROLLBACK_TMP="${PROD_DIR}/.caddy_rollback_${ROLLBACK_RUN_ID}.tmp"

# Exact run-owned cleanup trap (zero wildcards)
trap 'rm -f "$ROLLBACK_TMP" 2>/dev/null || true' EXIT ERR INT TERM

echo "================================================================="
echo " EDCLIPSE CLASSIC — CADDY EMERGENCY ROLLBACK"
echo " Target VPS: 169.58.74.10"
echo " Explicit Backup File: $EXPLICIT_BACKUP"
echo "================================================================="

# 1. Verify Explicit Backup Exists
if [ ! -f "$EXPLICIT_BACKUP" ]; then
    echo "[-] FATAL: Explicit backup file $EXPLICIT_BACKUP does not exist!" >&2
    exit 1
fi

# 2. Check Backup Checksum
BACKUP_SHA=$(sha256sum "$EXPLICIT_BACKUP" | awk '{print $1}')
echo "[+] Checking backup SHA-256..."
echo "    Found:    $BACKUP_SHA"
echo "    Expected: $EXPECTED_ORIG_SHA"

if [ "$BACKUP_SHA" != "$EXPECTED_ORIG_SHA" ]; then
    echo "[-] FATAL: Backup SHA-256 does NOT match expected production baseline!" >&2
    exit 1
fi
echo "[+] Backup integrity verified."

# 3. Atomic File Restoration (Staged on same filesystem + mv -f)
echo "[+] Restoring $PROD_CADDYFILE atomically..."
(
    umask 077
    cp -p "$EXPLICIT_BACKUP" "$ROLLBACK_TMP"
    chmod 0640 "$ROLLBACK_TMP"
)

# Atomic swap on same filesystem
mv -f "$ROLLBACK_TMP" "$PROD_CADDYFILE"
chmod 0640 "$PROD_CADDYFILE"

RESTORED_SHA=$(sha256sum "$PROD_CADDYFILE" | awk '{print $1}')
if [ "$RESTORED_SHA" != "$EXPECTED_ORIG_SHA" ]; then
    echo "[-] FATAL: Restored file checksum does not match expected baseline!" >&2
    exit 1
fi
echo "[+] File restored successfully (SHA verified: $RESTORED_SHA)."

# 4. Restart Caddy Container
echo "[+] Restarting edclipse_caddy container..."
docker restart edclipse_caddy

# 5. Wait for Container Health
echo "[+] Verifying container state..."
ATTEMPTS=0
STATE="stopped"
while [ $ATTEMPTS -lt 15 ]; do
    STATE=$(docker inspect edclipse_caddy --format '{{.State.Status}}' 2>/dev/null || echo "stopped")
    if [ "$STATE" == "running" ]; then
        echo "    edclipse_caddy is running."
        break
    fi
    sleep 1
    ATTEMPTS=$((ATTEMPTS + 1))
done

if [ "$STATE" != "running" ]; then
    echo "[-] FATAL: Container failed to restart into running state (state: $STATE)!" >&2
    exit 1
fi

# 6. Verify Production Health (Trusted CA, no -k, HTTP 200 + database: connected)
echo "[+] Verifying production application health (https://edclipse.com/api/health)..."
PROD_RESP=$(curl -s -m 10 https://edclipse.com/api/health 2>/dev/null || echo "")
if [[ ! "$PROD_RESP" =~ \"status\":\"healthy\" ]] || [[ ! "$PROD_RESP" =~ \"database\":\"connected\" ]]; then
    echo "[-] FATAL: Production health check failed after rollback!" >&2
    echo "    Response: $PROD_RESP" >&2
    exit 1
fi
echo "[+] Production health confirmed: healthy & database connected."

echo "================================================================="
echo " [SUCCESS] EMERGENCY ROLLBACK COMPLETE"
echo " Original production Caddyfile restored and verified."
echo " Production: https://edclipse.com is healthy."
echo "================================================================="
