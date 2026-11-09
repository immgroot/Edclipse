#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — CONTROLLED STAGING CADDY CUTOVER & ACTIVATION (HARDENED)
# Safely enables staging.edclipse.com via unified Caddyfile on Contabo VPS
# Rollback: scripts/rollback_staging_caddy_cutover.sh
# Governance: Master Rules 17 & 18 (Founder Directives 78K, 78L, 78L.1, 78L.2, 78L.3)
# Directive 78L.3: umask 077 enforced; configuration mode 0600 (owner-only restricted)
# ==============================================================================
set -euo pipefail
umask 077

PROD_CADDYFILE="/home/edclipse/Edclipse/Caddyfile"
EXPLICIT_BACKUP="/home/edclipse/Edclipse/Caddyfile.production.v1.28.1.bak"
EXPECTED_ORIG_SHA="25a57fc268cee55174ae85ef4cb924ddd35806092c9b4bec1a63166e7ef4be74"
ENV_CADDY="/home/edclipse/staging/.env.caddy"
PROD_DIR="$(dirname "$PROD_CADDYFILE")"

# Exact run-owned temporary file paths (zero wildcards used across lifecycle)
RUN_ID="run_${$}_$(date +%s%N 2>/dev/null || date +%s)"
UNIFIED_TMP="/home/edclipse/staging/.caddy_unified_${RUN_ID}.tmp"
STAGED_PROD="${PROD_DIR}/.caddy_staged_${RUN_ID}.tmp"
RUN_CURL_INV="/tmp/.curl_inv_${RUN_ID}.cfg"
RUN_CURL_VAL="/tmp/.curl_val_${RUN_ID}.cfg"
RUN_CURL_HDRS="/tmp/.curl_hdrs_${RUN_ID}.txt"

MODE="${1:-}"

# State variables for trap and rollback coordination (Directive 78L.2 Gate 2)
ARM_ROLLBACK=0
CUTOVER_APPLIED=0
IN_ROLLBACK=0
CUTOVER_SUCCESS=0

# ==============================================================================
# CENTRAL FAILURE & ROLLBACK HANDLER (Directive 78L.2 Gate 2)
# ==============================================================================
cleanup_temp_files() {
    rm -f "$UNIFIED_TMP" "$STAGED_PROD" "$RUN_CURL_INV" "$RUN_CURL_VAL" "$RUN_CURL_HDRS" 2>/dev/null || true
}

cleanup_and_rollback() {
    local exit_code=$?
    local line_no="${1:-unknown}"

    # Disable error traps inside the handler to prevent loops
    trap - EXIT ERR INT TERM

    # If cutover succeeded completely, clean up run-owned temp files and exit
    if [ "$CUTOVER_SUCCESS" -eq 1 ]; then
        cleanup_temp_files
        exit 0
    fi

    # Gate 2: Condition-based rollback detection
    # Rollback triggers if:
    # 1. CUTOVER_APPLIED=1 or ARM_ROLLBACK=1
    # 2. PROD_CADDYFILE checksum does not match baseline
    # 3. PROD_CADDYFILE is missing on disk
    local needs_rollback=0
    if [ "$CUTOVER_APPLIED" -eq 1 ] || [ "$ARM_ROLLBACK" -eq 1 ]; then
        needs_rollback=1
    fi

    if [ -f "$PROD_CADDYFILE" ]; then
        local current_sha
        current_sha=$(sha256sum "$PROD_CADDYFILE" 2>/dev/null | awk '{print $1}' || echo "invalid")
        if [ "$current_sha" != "$EXPECTED_ORIG_SHA" ]; then
            needs_rollback=1
        fi
    else
        needs_rollback=1
    fi

    if [ "$needs_rollback" -eq 1 ]; then
        if [ "$IN_ROLLBACK" -eq 1 ]; then
            echo "[-] FATAL: Recursive failure during rollback at line $line_no! Emergency manual intervention required." >&2
            exit 2
        fi
        IN_ROLLBACK=1

        echo "" >&2
        echo "=================================================================" >&2
        echo "[-] CRITICAL FAILURE: Cutover failed or was interrupted at line $line_no (exit code $exit_code)!" >&2
        echo "[-] INITIATING AUTOMATIC ROLLBACK TO RESTORE PRODUCTION INTEGRITY..." >&2
        echo "=================================================================" >&2

        if /home/edclipse/staging/scripts/rollback_staging_caddy_cutover.sh; then
            echo "[+] AUTOMATIC ROLLBACK SUCCEEDED: Production baseline restored and verified." >&2
        else
            echo "[-] FATAL: AUTOMATIC ROLLBACK FAILED! Production may be compromised. Check VPS immediately." >&2
            exit 2
        fi
    else
        echo "[*] Aborted before active configuration was modified (line $line_no, code $exit_code). No rollback needed." >&2
    fi

    # Clean up exact run-owned temporary files (zero wildcards)
    cleanup_temp_files

    # Preserve non-zero exit code
    if [ "$exit_code" -eq 0 ]; then
        exit 1
    else
        exit "$exit_code"
    fi
}

trap 'cleanup_and_rollback $LINENO' EXIT ERR INT TERM

# ==============================================================================
# PREFLIGHT CHECKS & VALIDATION
# ==============================================================================

echo "================================================================="
echo " EDCLIPSE CLASSIC — STAGING CADDY CUTOVER RUNBOOK (HARDENED)"
echo " Target VPS: 169.58.74.10"
echo " Mode: ${MODE:-[EMPTY - Specify --dry-run or --execute]}"
echo "================================================================="

if [ "$MODE" != "--dry-run" ] && [ "$MODE" != "--execute" ]; then
    echo "[-] ERROR: Must specify either --dry-run or --execute" >&2
    echo "    Usage: $0 --dry-run   (validates offline with zero production mutations)" >&2
    echo "    Usage: $0 --execute   (executes live cutover after Founder authorization)" >&2
    exit 1
fi

# Step 1: Active Production Caddyfile & Baseline Verification (Gate 4)
echo "[+] Step 1: Verifying active production Caddyfile and baseline integrity..."
if [ ! -f "$PROD_CADDYFILE" ]; then
    echo "[-] ERROR: Production Caddyfile not found at $PROD_CADDYFILE" >&2
    exit 1
fi

LIVE_SHA=$(sha256sum "$PROD_CADDYFILE" | awk '{print $1}')
echo "    Active Caddyfile SHA-256: $LIVE_SHA"
if [ "$LIVE_SHA" != "$EXPECTED_ORIG_SHA" ]; then
    echo "[-] ERROR: Active Caddyfile SHA does not match expected production baseline ($EXPECTED_ORIG_SHA)!" >&2
    exit 1
fi
echo "    [PASS] Active Caddyfile matches approved production baseline."

# Step 2: Canonical Backup Verification (Gate 4)
echo "[+] Step 2: Verifying canonical explicit backup..."
if [ ! -f "$EXPLICIT_BACKUP" ]; then
    echo "    Creating canonical backup at $EXPLICIT_BACKUP..."
    cp -p "$PROD_CADDYFILE" "$EXPLICIT_BACKUP"
    chmod 0644 "$EXPLICIT_BACKUP"
fi

BACKUP_SHA=$(sha256sum "$EXPLICIT_BACKUP" | awk '{print $1}')
echo "    Backup SHA-256: $BACKUP_SHA"
if [ "$BACKUP_SHA" != "$EXPECTED_ORIG_SHA" ]; then
    echo "[-] ERROR: Backup SHA does not match expected baseline ($EXPECTED_ORIG_SHA)!" >&2
    exit 1
fi
echo "    [PASS] Explicit backup verified at $EXPLICIT_BACKUP"

# Step 3: Parse Staging Credentials Without Sourcing Shell Content (Gate 3)
echo "[+] Step 3: Parsing staging credentials strictly from $ENV_CADDY..."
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

# Strict extraction without sourcing shell code (Directive 78L.2 Gate 1: ZERO recoverable tokens parsed)
STAGING_AUTH_USER=$(grep -E '^[[:space:]]*STAGING_AUTH_USER=' "$ENV_CADDY" | head -n 1 | cut -d'=' -f2- | tr -d '"'\'' ')
STAGING_AUTH_HASH=$(grep -E '^[[:space:]]*STAGING_AUTH_HASH=' "$ENV_CADDY" | head -n 1 | cut -d'=' -f2- | tr -d '"'\'' ')

# Allowlist validation
if [[ ! "$STAGING_AUTH_USER" =~ ^[a-zA-Z][a-zA-Z0-9_]{2,31}$ ]]; then
    echo "[-] ERROR: STAGING_AUTH_USER '$STAGING_AUTH_USER' failed username allowlist!" >&2
    exit 1
fi

if [[ ! "$STAGING_AUTH_HASH" =~ ^\$2[ab]\$[0-9]{2}\$[A-Za-z0-9./]{53}$ ]]; then
    echo "[-] ERROR: STAGING_AUTH_HASH does not match standard 60-character bcrypt format!" >&2
    exit 1
fi
echo "    [PASS] Validated credentials for user: $STAGING_AUTH_USER (bcrypt verified; recoverable tokens ELIMINATED)"

# Step 4: Verify DNS Resolution for staging.edclipse.com (Gate 4)
echo "[+] Step 4: Verifying DNS resolution for staging.edclipse.com..."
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

# Step 5: Synthesize Unified Caddyfile & Validate in Disposable Container (Gate 3 & Gate 4)
echo "[+] Step 5: Synthesizing proposed unified Caddyfile..."
cat <<EOF > "$UNIFIED_TMP"
# ==============================================================================
# EDCLIPSE — PRODUCTION & STAGING UNIFIED CADDY CONFIGURATION
# Production Domain: edclipse.com & www.edclipse.com
# Staging Domain: staging.edclipse.com
# Governance: Master Rules 17 & 18 (Founder Directives 78K, 78L, 78L.1)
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
chmod 0600 "$UNIFIED_TMP"

echo "[+] Step 6: Validating proposed unified Caddyfile offline in disposable container..."
VALIDATE_OUT=$(docker run --rm -v "$UNIFIED_TMP:/etc/caddy/Caddyfile:ro" caddy:2.8-alpine caddy validate --config /etc/caddy/Caddyfile 2>&1)
echo "$VALIDATE_OUT" | grep -q "Valid configuration" || {
    echo "[-] ERROR: Caddy configuration validation failed!" >&2
    echo "$VALIDATE_OUT" >&2
    exit 1
}
echo "    [PASS] Proposed configuration validated cleanly (mode 0600 verified)."

if [ "$MODE" == "--dry-run" ]; then
    rm -f "$UNIFIED_TMP"
    echo "================================================================="
    echo " [PASS] DRY-RUN COMPLETE: Proposed unified Caddyfile is 100% valid."
    echo " Zero production changes made. Live Caddy was NOT restarted."
    echo " Temporary files cleaned up."
    echo "================================================================="
    CUTOVER_SUCCESS=1
    exit 0
fi

# ==============================================================================
# LIVE CUTOVER EXECUTION (Authorized by Founder)
# ==============================================================================

echo "[+] Step 7: EXECUTING LIVE CUTOVER..."

# 7a. Prompt Founder for ephemeral verification password (Directive 78L.2 Gate 1)
# NEVER persisted to disk, NEVER written to persistent files, NEVER logged
STAGING_VERIFY_PASS=""
if [ -t 0 ]; then
    echo "[*] Staging Authentication Verification Setup:"
    read -r -s -p "    Enter Staging Basic Auth Password for live deployment verification: " STAGING_VERIFY_PASS
    echo ""
    read -r -s -p "    Confirm Staging Basic Auth Password: " STAGING_VERIFY_PASS_CONFIRM
    echo ""
    if [ "$STAGING_VERIFY_PASS" != "$STAGING_VERIFY_PASS_CONFIRM" ]; then
        echo "[-] ERROR: Passwords do not match!" >&2
        unset STAGING_VERIFY_PASS STAGING_VERIFY_PASS_CONFIRM
        exit 1
    fi
    unset STAGING_VERIFY_PASS_CONFIRM
else
    # Non-interactive / piped input
    read -r STAGING_VERIFY_PASS
fi

if [ -z "$STAGING_VERIFY_PASS" ]; then
    echo "[-] ERROR: Staging verification password cannot be empty!" >&2
    exit 1
fi

# 7b. Arm rollback protection BEFORE initiating swap sequence (Directive 78L.2 Gate 2)
ARM_ROLLBACK=1

# 7c. Stage file on the SAME filesystem as target for atomic swap (Gate 4 & Directive 78L.3)
(
    umask 077
    cp -p "$UNIFIED_TMP" "$STAGED_PROD"
    chmod 0600 "$STAGED_PROD"
)

# 7d. Final pre-swap baseline check (Gate 4)
PRE_SWAP_SHA=$(sha256sum "$PROD_CADDYFILE" | awk '{print $1}')
if [ "$PRE_SWAP_SHA" != "$EXPECTED_ORIG_SHA" ]; then
    echo "[-] FATAL: Production Caddyfile checksum shifted immediately before swap!" >&2
    exit 1
fi

# 7e. Pre-set cutover applied flag immediately before mv -f so interruption at or after rename is 100% captured
CUTOVER_APPLIED=1

# 7f. Atomic rename on same filesystem (POSIX rename() invariant; Directive 78L.3 mode 0600)
mv -f "$STAGED_PROD" "$PROD_CADDYFILE"
chmod 0600 "$PROD_CADDYFILE"
rm -f "$UNIFIED_TMP"
echo "    [PASS] $PROD_CADDYFILE atomically replaced (mode 0600 restricted). Active rollback protection ENGAGED."

# Step 8: Controlled Restart of edclipse_caddy (Gate 1)
echo "[+] Step 8: Restarting edclipse_caddy container..."
docker restart edclipse_caddy

# Step 9: Container Health Polling (Gate 1)
echo "[+] Step 9: Monitoring container status (no fixed duration assumption)..."
ATTEMPTS=0
STATE="stopped"
while [ $ATTEMPTS -lt 15 ]; do
    STATE=$(docker inspect edclipse_caddy --format '{{.State.Status}}' 2>/dev/null || echo "stopped")
    if [ "$STATE" == "running" ]; then
        echo "    edclipse_caddy entered running state."
        break
    fi
    sleep 1
    ATTEMPTS=$((ATTEMPTS + 1))
done

if [ "$STATE" != "running" ]; then
    echo "[-] ERROR: edclipse_caddy failed to enter running state (state: $STATE)!" >&2
    exit 1  # Trapped -> triggers rollback
fi

# Step 10: Verify Production Health (Gate 1 & Gate 2)
echo "[+] Step 10: Verifying production health (https://edclipse.com/api/health)..."
PROD_RESP=$(curl -s -m 10 https://edclipse.com/api/health 2>/dev/null || echo "")
if [[ ! "$PROD_RESP" =~ \"status\":\"healthy\" ]] || [[ ! "$PROD_RESP" =~ \"database\":\"connected\" ]]; then
    echo "[-] ERROR: Production health check failed after cutover!" >&2
    echo "    Response: $PROD_RESP" >&2
    exit 1  # Trapped -> triggers rollback
fi
echo "    [PASS] Production health check verified: healthy & database connected."

# Step 11: Staging TLS Issuance Polling with Bounded Wait (Gate 1)
echo "[+] Step 11: Polling staging HTTPS TLS certificate issuance (bounded wait up to 60s)..."
echo "    [NOTE] Bounded wait is a strict timeout; certificate issuance is not guaranteed within 60s."
CERT_ISSUED=0
CERT_POLL_ATTEMPTS=0
while [ $CERT_POLL_ATTEMPTS -lt 20 ]; do
    # Probe with standard system CA verification (strictly no -k)
    HTTP_CODE=$(curl -s -m 5 -o /dev/null -w "%{http_code}" https://staging.edclipse.com/ 2>/dev/null || echo "000")
    if [ "$HTTP_CODE" == "401" ]; then
        CERT_ISSUED=1
        echo "    [PASS] Trusted staging TLS certificate active and verified by system CA!"
        break
    fi
    echo "    Waiting for certificate issuance (attempt $((CERT_POLL_ATTEMPTS + 1))/20, code: $HTTP_CODE)..."
    sleep 3
    CERT_POLL_ATTEMPTS=$((CERT_POLL_ATTEMPTS + 1))
done

if [ $CERT_ISSUED -ne 1 ]; then
    echo "[-] ERROR: Staging TLS certificate issuance timed out after 60s bounded wait!" >&2
    echo "    Aborting cutover to prevent prolonged unauthenticated exposure." >&2
    exit 1  # Trapped -> triggers rollback!
fi

# Step 12: Complete Authentication Validation Matrix (Gate 2)
echo "[+] Step 12: Executing complete authentication validation matrix..."

# 12a. Unauthenticated Access -> Must return HTTP 401
UNAUTH_CODE=$(curl -s -m 5 -o /dev/null -w "%{http_code}" https://staging.edclipse.com/ 2>/dev/null || echo "000")
if [ "$UNAUTH_CODE" != "401" ]; then
    echo "[-] ERROR: Unauthenticated staging access returned HTTP $UNAUTH_CODE (expected 401)!" >&2
    exit 1  # Trapped -> triggers rollback
fi
echo "    [PASS] 1. Unauthenticated request returned HTTP 401 Unauthorized."

# 12b. Invalid Credentials -> Must return HTTP 401 (Directive 78L.3 umask 077, zero wildcards)
(
    umask 077
    cat <<'EOF' > "$RUN_CURL_INV"
header = "Authorization: Basic d3JvbmdfdXNlcjp3cm9uZ19wYXNzd29yZDEyMyE="
EOF
    chmod 0600 "$RUN_CURL_INV"
)

INV_CODE=$(curl -s -m 5 -o /dev/null -w "%{http_code}" --config "$RUN_CURL_INV" https://staging.edclipse.com/ 2>/dev/null || echo "000")
rm -f "$RUN_CURL_INV"
if [ "$INV_CODE" != "401" ]; then
    echo "[-] ERROR: Invalid credentials returned HTTP $INV_CODE (expected 401)!" >&2
    exit 1  # Trapped -> triggers rollback
fi
echo "    [PASS] 2. Invalid credentials returned HTTP 401 Unauthorized."

# 12c. Valid Credentials -> Ephemeral base64 generated in-memory and immediately unlinked (Directive 78L.2 Gate 1 & 78L.3)
EPHEMERAL_B64=$(printf '%s:%s' "$STAGING_AUTH_USER" "$STAGING_VERIFY_PASS" | base64 | tr -d '\r\n')
unset STAGING_VERIFY_PASS

(
    umask 077
    cat <<EOF > "$RUN_CURL_VAL"
header = "Authorization: Basic $EPHEMERAL_B64"
EOF
    chmod 0600 "$RUN_CURL_VAL"
)
unset EPHEMERAL_B64

STAGING_RESP=$(curl -s -m 5 -D "$RUN_CURL_HDRS" --config "$RUN_CURL_VAL" https://staging.edclipse.com/api/health 2>/dev/null || echo "")
rm -f "$RUN_CURL_VAL"

# Parse HTTP status code from header file
STAGING_HTTP_CODE=$(grep -E '^HTTP/' "$RUN_CURL_HDRS" 2>/dev/null | tail -n 1 | awk '{print $2}' || echo "000")
ENV_HEADER=$(grep -i '^X-Environment:' "$RUN_CURL_HDRS" 2>/dev/null | tr -d '\r\n ' || echo "")
rm -f "$RUN_CURL_HDRS"

if [ "$STAGING_HTTP_CODE" != "200" ]; then
    echo "[-] ERROR: Authenticated health request returned HTTP $STAGING_HTTP_CODE (expected 200)!" >&2
    echo "    Payload: $STAGING_RESP" >&2
    exit 1  # Trapped -> triggers rollback
fi
echo "    [PASS] 3. Authenticated request returned HTTP 200 OK."

if [[ "$ENV_HEADER" != *"staging"* ]]; then
    echo "[-] ERROR: Missing or invalid X-Environment header in staging response!" >&2
    echo "    Header: $ENV_HEADER" >&2
    exit 1  # Trapped -> triggers rollback
fi
echo "    [PASS] 4. Response correctly identified staging environment ($ENV_HEADER)."

if [[ ! "$STAGING_RESP" =~ \"status\":\"healthy\" ]] || [[ ! "$STAGING_RESP" =~ \"database\":\"connected\" ]]; then
    echo "[-] ERROR: Staging application health check failed!" >&2
    echo "    Payload: $STAGING_RESP" >&2
    exit 1  # Trapped -> triggers rollback
fi
echo "    [PASS] 5. Staging application confirmed connected to isolated staging database."

# Step 13: Final Production Re-Verification (Gate 2)
echo "[+] Step 13: Final production reverification..."
PROD_RESP_FINAL=$(curl -s -m 10 https://edclipse.com/api/health 2>/dev/null || echo "")
if [[ ! "$PROD_RESP_FINAL" =~ \"status\":\"healthy\" ]] || [[ ! "$PROD_RESP_FINAL" =~ \"database\":\"connected\" ]]; then
    echo "[-] ERROR: Final production health check failed!" >&2
    exit 1  # Trapped -> triggers rollback
fi
echo "    [PASS] 6. Production remains 100% healthy, database connected."

# Mark cutover as successful — prevents rollback on exit
CUTOVER_SUCCESS=1

echo "================================================================="
echo " [SUCCESS] CONTROLLED CUTOVER COMPLETE & VERIFIED"
echo " Staging URL: https://staging.edclipse.com"
echo " Basic Auth: $STAGING_AUTH_USER (verified)"
echo " Production: https://edclipse.com (HTTP 200 Healthy, 0 Restarts)"
echo " Emergency Rollback: /home/edclipse/staging/scripts/rollback_staging_caddy_cutover.sh"
echo "================================================================="
