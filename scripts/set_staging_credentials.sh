#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — SET STAGING BASIC AUTH CREDENTIALS (REMEDIATED)
# Securely generates and records bcrypt hash into /home/edclipse/staging/.env.caddy
# Zero plaintext passwords in git, logs, command arguments, or governance documents.
# Governance: Master Rules 17 & 18 (Founder Directives 78L, 78L.1, 78L.2, 78L.3)
# Directive 78L.3: umask 077 enforced; zero recoverable credential tokens
# ==============================================================================
set -euo pipefail
umask 077

ENV_FILE="/home/edclipse/staging/.env.caddy"
RAW_USERNAME="${1:-founder_staging}"

echo "================================================================="
echo " EDCLIPSE CLASSIC — STAGING CREDENTIAL SETUP (HARDENED)"
echo " Target File: $ENV_FILE"
echo "================================================================="

# 1. Restrictive Username Validation (Allowlist check)
# Enforce: 3-32 chars, starts with letter, only alphanumeric + underscore
if [[ ! "$RAW_USERNAME" =~ ^[a-zA-Z][a-zA-Z0-9_]{2,31}$ ]]; then
    echo "[-] ERROR: Username '$RAW_USERNAME' is invalid." >&2
    echo "    Must start with a letter, contain only [a-zA-Z0-9_], length 3-32 chars." >&2
    exit 1
fi

# Disallow system/reserved usernames
case "$RAW_USERNAME" in
    root|admin|administrator|caddy|postgres|edclipse|guest|daemon|bin|sys)
        echo "[-] ERROR: Username '$RAW_USERNAME' is reserved and cannot be used for staging auth." >&2
        exit 1
        ;;
esac

USERNAME="$RAW_USERNAME"
echo "[+] Validated username: $USERNAME"

# 2. Secure Silent Password Prompt (Zero terminal echo)
if [ -t 0 ]; then
    read -r -s -p "Enter Staging Basic Auth Password (min 16 chars): " STAGING_PASS
    echo ""
    read -r -s -p "Confirm Staging Basic Auth Password: " STAGING_PASS_CONFIRM
    echo ""
    if [ "$STAGING_PASS" != "$STAGING_PASS_CONFIRM" ]; then
        echo "[-] ERROR: Passwords do not match!" >&2
        unset STAGING_PASS STAGING_PASS_CONFIRM
        exit 1
    fi
    unset STAGING_PASS_CONFIRM
else
    # Piped input (for automated non-interactive deployment tests)
    read -r STAGING_PASS
fi

# 3. Minimum Length & Entropy Validation
if [ "${#STAGING_PASS}" -lt 16 ]; then
    echo "[-] ERROR: Password length must be at least 16 characters (got ${#STAGING_PASS})." >&2
    unset STAGING_PASS
    exit 1
fi

if [[ "$STAGING_PASS" =~ ^[[:space:]]+$ ]]; then
    echo "[-] ERROR: Password cannot be whitespace-only." >&2
    unset STAGING_PASS
    exit 1
fi

# 4. Secure Bcrypt Generation via Caddy 2.8 (Stdin pipe — zero process arg exposure)
echo "[+] Generating bcrypt hash via Caddy 2.8..."
BCRYPT_HASH=$(printf '%s\n' "$STAGING_PASS" | docker run --rm -i caddy:2.8-alpine caddy hash-password)

# Immediately zero plaintext password from memory
unset STAGING_PASS

# 5. Strict Bcrypt Format Verification
# Matches $2a$ or $2b$ with cost 04-31 and 53 char base64 alphabet (total 60 chars)
if [[ ! "$BCRYPT_HASH" =~ ^\$2[ab]\$[0-9]{2}\$[A-Za-z0-9./]{53}$ ]]; then
    echo "[-] ERROR: Generated hash does not match valid Caddy bcrypt format!" >&2
    unset BCRYPT_HASH
    exit 1
fi

# 6. Atomic & Protected File Creation (Mode 0600)
# Directive 78L.2 Gate 1: ZERO recoverable password or base64 storage. Only username and bcrypt hash.
STAGING_DIR="$(dirname "$ENV_FILE")"
mkdir -p "$STAGING_DIR"

RUN_TMP_ID="cred_${$}_$(date +%s%N 2>/dev/null || date +%s)"
TMP_ENV="${ENV_FILE}.${RUN_TMP_ID}.tmp"
(
    umask 077
    cat <<EOF > "$TMP_ENV"
# Edclipse Classic Staging Basic Auth Credentials
# Generated: $(date -u +"%Y-%m-%d %H:%M:%SZ")
# Mode: 0600 (Strictly protected; zero plaintext or recoverable credentials stored)
STAGING_AUTH_USER="$USERNAME"
STAGING_AUTH_HASH='$BCRYPT_HASH'
EOF
    chmod 0600 "$TMP_ENV"
)

# Atomic rename on same filesystem
mv -f "$TMP_ENV" "$ENV_FILE"
chmod 0600 "$ENV_FILE"

# Zero remaining secrets in shell environment
unset BCRYPT_HASH

echo "[+] Credentials securely recorded in $ENV_FILE"
echo "    - Owner permissions: $(stat -c "%a (%A)" "$ENV_FILE")"
echo "    - User: $USERNAME"
echo "    - Bcrypt hash format: 60-character standard bcrypt"
echo "    - Recoverable password storage: ELIMINATED (zero base64 or plaintext tokens stored)"
echo "[+] Ready for controlled cutover."
