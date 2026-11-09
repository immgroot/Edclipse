#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — CONTROLLED STAGING CADDY CUTOVER & ACTIVATION
# Safely enables staging.edclipse.com via unified Caddyfile on Contabo VPS
# Rollback: scripts/rollback_staging_caddy_cutover.sh
# Governance: Master Rules 17 & 18 (Founder Directives 78K & 78L)
# ==============================================================================
set -euo pipefail

PROD_CADDYFILE="/home/edclipse/Edclipse/Caddyfile"
EXPLICIT_BACKUP="/home/edclipse/Edclipse/Caddyfile.production.v1.28.1.bak"
EXPECTED_ORIG_SHA="25a57fc268cee55174ae85ef4cb924ddd35806092c9b4bec1a63166e7ef4be74"
ENV_CADDY="/home/edclipse/staging/.env.caddy"
STAGING_CONF_TEMPLATE="/home/edclipse/staging/Caddyfile.staging"
UNIFIED_TMP="/home/edclipse/staging/Caddyfile.unified"

MODE="${1:-}"

echo "================================================================="
echo " EDCLIPSE CLASSIC — STAGING CADDY CUTOVER RUNBOOK"
echo " Target VPS: 169.58.74.10"
echo " Mode: ${MODE:-[EMPTY - Run with --dry-run or --execute]}"
echo "================================================================="

if [ "$MODE" != "--dry-run" ] && [ "$MODE" != "--execute" ]; then
    echo "[-] ERROR: Must specify either --dry-run or --execute" >&2
    echo "    Usage: $0 --dry-run   (validates everything offline with zero mutations)" >&2
    echo "    Usage: $0 --execute   (executes live cutover after Founder authorization)" >&2
    exit 1
fi

# 1. Prerequisite Checks
echo "[+] Step 1: Checking prerequisites..."

if [ ! -f "$PROD_CADDYFILE" ]; then
    echo "[-] ERROR: Production Caddyfile not found at $PROD_CADDYFILE" >&2
    exit 1
fi

if [ ! -f "$ENV_CADDY" ]; then
    echo "[-] ERROR: Credentials file not found at $ENV_CADDY" >&2
    echo "    Run: /home/edclipse/staging/scripts/set_staging_credentials.sh first." >&2
    exit 1
fi

ENV_PERMS=$(stat -c "%a" "$ENV_CADDY")
if [ "$ENV_PERMS" != "600" ]; then
    echo "[-] ERROR: $ENV_CADDY permissions must be 0600 (got $ENV_PERMS)" >&2
    exit 1
fi

# Read credentials
# shellcheck disable=SC1090
source "$ENV_CADDY"

if [ -z "${STAGING_AUTH_USER:-}" ] || [ -z "${STAGING_AUTH_HASH:-}" ]; then
    echo "[-] ERROR: STAGING_AUTH_USER or STAGING_AUTH_HASH missing in $ENV_CADDY" >&2
    exit 1
fi

if [[ ! "$STAGING_AUTH_HASH" =~ ^\$2[ab]\$[0-9]{2}\$[A-Za-z0-9./]{53}$ ]]; then
    echo "[-] ERROR: STAGING_AUTH_HASH does not match standard 60-character bcrypt format!" >&2
    exit 1
fi
echo "    Credentials verified for user: $STAGING_AUTH_USER (bcrypt hash validated)"

# 2. Check DNS Resolution
echo "[+] Step 2: Verifying DNS resolution for staging.edclipse.com..."
STAGING_RESOLVED_IP=$(getent ahostsv4 staging.edclipse.com 2>/dev/null | awk '{print $1}' | head -n 1 || true)
if [ -z "$STAGING_RESOLVED_IP" ]; then
    if [ "$MODE" == "--execute" ]; then
        echo "[-] ERROR: staging.edclipse.com does NOT resolve! Cloudflare DNS A record must be created first." >&2
        exit 1
    else
        echo "    [NOTE] staging.edclipse.com does not resolve yet (expected for dry-run before DNS creation)."
    fi
else
    echo "    staging.edclipse.com resolves to: $STAGING_RESOLVED_IP"
    if [ "$STAGING_RESOLVED_IP" != "169.58.74.10" ]; then
        echo "[-] ERROR: staging.edclipse.com resolves to $STAGING_RESOLVED_IP, expected 169.58.74.10!" >&2
        exit 1
    fi
fi

# 3. Canonical Backup Verification
echo "[+] Step 3: Verifying canonical production Caddyfile backup..."
if [ ! -f "$EXPLICIT_BACKUP" ]; then
    echo "    Creating canonical backup at $EXPLICIT_BACKUP..."
    cp -p "$PROD_CADDYFILE" "$EXPLICIT_BACKUP"
    chmod 0644 "$EXPLICIT_BACKUP"
fi

BACKUP_SHA=$(sha256sum "$EXPLICIT_BACKUP" | awk '{print $1}')
echo "    Backup SHA-256: $BACKUP_SHA"
if [ "$BACKUP_SHA" != "$EXPECTED_ORIG_SHA" ]; then
    echo "[-] ERROR: Backup SHA does not match expected production baseline SHA ($EXPECTED_ORIG_SHA)!" >&2
    exit 1
fi
echo "    [PASS] Canonical backup verified at $EXPLICIT_BACKUP"

# 4. Synthesize Unified Caddyfile
echo "[+] Step 4: Synthesizing unified Caddyfile..."
cat <<EOF > "$UNIFIED_TMP"
# ==============================================================================
# EDCLIPSE — PRODUCTION & STAGING UNIFIED CADDY CONFIGURATION
# Production Domain: edclipse.com & www.edclipse.com
# Staging Domain: staging.edclipse.com
# Governance: Master Rules 17 & 18 (Founder Directives 78K & 78L)
# Generated: $(date -u +"%Y-%m-%d %H:%M:%SZ")
# ==============================================================================

{
    admin localhost:2019
    email admin@edclipse.com
}

# 1. Production Domain: edclipse.com & www.edclipse.com
edclipse.com, www.edclipse.com {
    reverse_proxy web:3000 {
        header_up Host {host}
        header_up X-Real-IP {remote_host}
        header_up X-Forwarded-For {remote_host}
        header_up X-Forwarded-Proto {scheme}
        header_up Connection {>Connection}
        header_up Upgrade {>Upgrade}
        transport http {
            response_header_timeout 60s
            read_timeout 60s
        }
    }
    encode zstd gzip
    header {
        Strict-Transport-Security "max-age=31536000; includeSubDomains; preload"
        X-Content-Type-Options "nosniff"
        X-Frame-Options "SAMEORIGIN"
        Referrer-Policy "strict-origin-when-cross-origin"
        -Server
    }
    log {
        output file /var/log/caddy/access.log {
            roll_size 50mb
            roll_keep 5
            roll_keep_for 14d
        }
        format json
    }
}

# 2. Staging Domain: staging.edclipse.com
staging.edclipse.com {
    basic_auth {
        $STAGING_AUTH_USER $STAGING_AUTH_HASH
    }
    reverse_proxy edclipse_staging_web:3000 {
        header_up Host {host}
        header_up X-Real-IP {remote_host}
        header_up Connection {>Connection}
        header_up Upgrade {>Upgrade}
        header_down X-Environment "staging"
        transport http {
            response_header_timeout 60s
            read_timeout 60s
        }
    }
    encode zstd gzip
    header {
        Strict-Transport-Security "max-age=31536000"
        X-Content-Type-Options "nosniff"
        X-Frame-Options "SAMEORIGIN"
        Referrer-Policy "strict-origin-when-cross-origin"
        X-Robots-Tag "noindex, nofollow, noarchive"
        -Server
    }
    log {
        output file /var/log/caddy/staging_access.log {
            roll_size 20mb
            roll_keep 3
            roll_keep_for 7d
        }
        format json
    }
}
EOF

chmod 0644 "$UNIFIED_TMP"

# 5. Offline Syntax Validation via Disposable Container
echo "[+] Step 5: Validating unified Caddyfile offline in disposable caddy:2.8-alpine container..."
VALIDATE_OUT=$(docker run --rm -v "$UNIFIED_TMP:/etc/caddy/Caddyfile:ro" caddy:2.8-alpine caddy validate --config /etc/caddy/Caddyfile 2>&1)
echo "$VALIDATE_OUT" | grep -q "Valid configuration" || {
    echo "[-] ERROR: Caddy configuration validation failed!" >&2
    echo "$VALIDATE_OUT" >&2
    exit 1
}
echo "    [PASS] Unified configuration validated cleanly."

if [ "$MODE" == "--dry-run" ]; then
    echo "================================================================="
    echo " [PASS] DRY-RUN COMPLETE: Unified Caddyfile is 100% valid."
    echo " Zero production changes made. Live Caddy was NOT restarted."
    echo "================================================================="
    exit 0
fi

# 6. LIVE CUTOVER EXECUTION (Authorized by Founder)
echo "[+] Step 6: EXECUTING LIVE CUTOVER..."

# Copy unified configuration into place
cp -p "$UNIFIED_TMP" "$PROD_CADDYFILE"
chmod 0644 "$PROD_CADDYFILE"
echo "    Updated $PROD_CADDYFILE"

# Controlled restart of edclipse_caddy
echo "[+] Step 7: Restarting edclipse_caddy container..."
docker restart edclipse_caddy

# Wait for container to be Up
echo "[+] Step 8: Verifying container health..."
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
    echo "[-] ERROR: edclipse_caddy failed to enter running state! Initiating immediate rollback..." >&2
    /home/edclipse/staging/scripts/rollback_staging_caddy_cutover.sh
    exit 1
fi

# Step 9: Verify Production Health (Trusted CA, no -k)
echo "[+] Step 9: Verifying production health (https://edclipse.com/api/health)..."
PROD_STATUS=$(curl -s -m 10 -o /dev/null -w "%{http_code}" https://edclipse.com/api/health || echo "000")
if [ "$PROD_STATUS" != "200" ]; then
    echo "[-] ERROR: Production health check returned HTTP $PROD_STATUS! Initiating immediate rollback..." >&2
    /home/edclipse/staging/scripts/rollback_staging_caddy_cutover.sh
    exit 1
fi
echo "    [PASS] Production health check HTTP 200 OK."

# Step 10: Verify Staging Certificate & Basic Auth (Bounded Polling up to 60s)
echo "[+] Step 10: Polling for staging Let's Encrypt TLS certificate issuance..."
CERT_ISSUED=0
CERT_POLL_ATTEMPTS=0
while [ $CERT_POLL_ATTEMPTS -lt 20 ]; do
    # Probe with standard CA validation (no -k)
    HTTP_CODE=$(curl -s -m 5 -o /dev/null -w "%{http_code}" https://staging.edclipse.com/ || echo "000")
    if [ "$HTTP_CODE" == "401" ]; then
        CERT_ISSUED=1
        echo "    [PASS] Staging TLS certificate active and verified by system CA!"
        echo "    [PASS] Staging unauthenticated request returned HTTP 401 Unauthorized."
        break
    fi
    echo "    Waiting for certificate issuance (attempt $((CERT_POLL_ATTEMPTS + 1))/20, code: $HTTP_CODE)..."
    sleep 3
    CERT_POLL_ATTEMPTS=$((CERT_POLL_ATTEMPTS + 1))
done

if [ $CERT_ISSUED -ne 1 ]; then
    echo "[-] WARNING: Staging certificate was not verified within 60s."
    echo "    Check Caddy logs: docker logs --tail 30 edclipse_caddy"
    echo "    Production remains healthy."
    exit 1
fi

echo "================================================================="
echo " [SUCCESS] CONTROLLED CUTOVER COMPLETE"
echo " Staging URL: https://staging.edclipse.com"
echo " Basic Auth: $STAGING_AUTH_USER (password protected)"
echo " Production: https://edclipse.com (HTTP 200 Healthy)"
echo " Rollback Runbook: /home/edclipse/staging/scripts/rollback_staging_caddy_cutover.sh"
echo "================================================================="
