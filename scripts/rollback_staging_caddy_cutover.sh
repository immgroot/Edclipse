#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — EMERGENCY STAGING CADDY ROLLBACK RUNBOOK
# Restores original production Caddyfile from explicit backup and restarts Caddy
# Zero wildcards used. Single explicit backup path.
# Governance: Master Rules 17 & 18 (Founder Directives 78K & 78L)
# ==============================================================================
set -euo pipefail

PROD_CADDYFILE="/home/edclipse/Edclipse/Caddyfile"
EXPLICIT_BACKUP="/home/edclipse/Edclipse/Caddyfile.production.v1.28.1.bak"
EXPECTED_ORIG_SHA="25a57fc268cee55174ae85ef4cb924ddd35806092c9b4bec1a63166e7ef4be74"

echo "================================================================="
echo " EDCLIPSE CLASSIC — CADDY EMERGENCY ROLLBACK"
echo " Target VPS: 169.58.74.10"
echo " Explicit Backup File: $EXPLICIT_BACKUP"
echo "================================================================="

# 1. Verify Explicit Backup Exists
if [ ! -f "$EXPLICIT_BACKUP" ]; then
    echo "[-] FATAL: Backup file $EXPLICIT_BACKUP does not exist!" >&2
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

# 3. Restore File
echo "[+] Restoring $PROD_CADDYFILE from explicit backup..."
cp -p "$EXPLICIT_BACKUP" "$PROD_CADDYFILE"
chmod 0644 "$PROD_CADDYFILE"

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
    echo "[-] ERROR: Container failed to restart into running state!" >&2
    exit 1
fi

# 6. Verify Production Health (Trusted CA, no -k)
echo "[+] Verifying production application health (https://edclipse.com/api/health)..."
PROD_STATUS=$(curl -s -m 10 -o /dev/null -w "%{http_code}" https://edclipse.com/api/health || echo "000")
if [ "$PROD_STATUS" != "200" ]; then
    echo "[-] ERROR: Production health endpoint returned HTTP $PROD_STATUS!" >&2
    exit 1
fi
echo "[+] Production health confirmed: HTTP 200 OK."

echo "================================================================="
echo " [SUCCESS] EMERGENCY ROLLBACK COMPLETE"
echo " Original production Caddyfile restored and verified."
echo " Production: https://edclipse.com is healthy."
echo "================================================================="
