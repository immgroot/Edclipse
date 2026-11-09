#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — SET STAGING BASIC AUTH CREDENTIALS
# Securely generates/records bcrypt hash into /home/edclipse/staging/.env.caddy
# Zero plaintext passwords in git, logs, or governance documents.
# Governance: Master Rules 17 & 18 (Founder Directive 78L)
# ==============================================================================
set -euo pipefail

ENV_FILE="/home/edclipse/staging/.env.caddy"
USERNAME="${1:-founder_staging}"

echo "================================================================="
echo " EDCLIPSE CLASSIC — STAGING CREDENTIAL SETUP"
echo " Target: $ENV_FILE"
echo " Username: $USERNAME"
echo "================================================================="

# Prompt for password securely if not piped
if [ -t 0 ]; then
    read -r -s -p "Enter Staging Basic Auth Password (min 16 chars): " STAGING_PASS
    echo ""
    read -r -s -p "Confirm Staging Basic Auth Password: " STAGING_PASS_CONFIRM
    echo ""
    if [ "$STAGING_PASS" != "$STAGING_PASS_CONFIRM" ]; then
        echo "[-] ERROR: Passwords do not match!" >&2
        exit 1
    fi
else
    # Piped input
    read -r STAGING_PASS
fi

if [ "${#STAGING_PASS}" -lt 16 ]; then
    echo "[-] ERROR: Password length must be at least 16 characters (got ${#STAGING_PASS})." >&2
    exit 1
fi

echo "[+] Generating bcrypt hash via Caddy 2.8..."
# Hash password via standard input without exposing in process arguments
BCRYPT_HASH=$(printf '%s' "$STAGING_PASS" | docker run --rm -i caddy:2.8-alpine caddy hash-password)

# Validate bcrypt hash format: $2a$ or $2b$ with cost and 53 char base64 string (total 60 chars)
if [[ ! "$BCRYPT_HASH" =~ ^\$2[ab]\$[0-9]{2}\$[A-Za-z0-9./]{53}$ ]]; then
    echo "[-] ERROR: Generated hash does not match valid Caddy bcrypt format!" >&2
    exit 1
fi

# Write protected .env.caddy file
umask 077
cat <<EOF > "$ENV_FILE"
# Staging Basic Auth Credentials — Mode 0600
# Generated $(date -u +"%Y-%m-%d %H:%M:%SZ")
STAGING_AUTH_USER="$USERNAME"
STAGING_AUTH_HASH='$BCRYPT_HASH'
EOF

chmod 0600 "$ENV_FILE"

# Zero memory
unset STAGING_PASS STAGING_PASS_CONFIRM BCRYPT_HASH

echo "[+] Credentials securely recorded in $ENV_FILE (mode 0600)."
echo "[+] Bcrypt hash validated. Ready for controlled cutover."
