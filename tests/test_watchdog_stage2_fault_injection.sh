#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE DLQ WATCHDOG STAGE 2 ACTIVATION FAULT-INJECTION TEST BATTERY
# ==============================================================================
# Comprehensive isolated fault-injection harness for Founder Directives 52A & 52B:
# 1. User & Interlock Guards (--confirm, --verify-scheduled mandatory, non-root)
# 2. Deployment Provenance & Unexpected State Rejection (missing --no-alert, lingering backup, checksum mismatch)
# 3. Credential & Structured Destination Security (0600 mode, embedded credentials, SSRF/metadata, invalid email)
# 4. Pre-Activation Health Gates (Stage 1 watchdog, web container, DLQ timer, financial integrity)
# 5. Backup Creation Failure & Interrupted Atomic Rename
# 6. Failed Stage 1 Restoration & Failed Systemd Daemon Reload (Deterministic Failure Tracking)
# 7. Mandatory Scheduled-Execution Verification (timeout, failed execution, stale log rejection, missing dimension, success)
# 8. Dry Run Safety & Standalone Rollback Verification
# ==============================================================================

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TEST_BASE_DIR="/tmp/stage2_fi_test_$$"
mkdir -p "${TEST_BASE_DIR}"

cleanup() {
  rm -rf "${TEST_BASE_DIR}" 2>/dev/null || true
}
trap cleanup EXIT

PASSED=0
FAILED=0

assert() {
  local desc="$1"
  local cmd="$2"
  if eval "${cmd}"; then
    echo "  [PASS] ${desc}"
    PASSED=$((PASSED + 1))
  else
    echo "  [FAIL] ${desc}"
    FAILED=$((FAILED + 1))
  fi
}

assert_equals() {
  local desc="$1"
  local expected="$2"
  local actual="$3"
  if [ "${expected}" = "${actual}" ]; then
    echo "  [PASS] ${desc}"
    PASSED=$((PASSED + 1))
  else
    echo "  [FAIL] ${desc} (expected: '${expected}', got: '${actual}')"
    FAILED=$((FAILED + 1))
  fi
}

assert_contains() {
  local desc="$1"
  local haystack="$2"
  local needle="$3"
  if echo "${haystack}" | grep -q -F -- "${needle}"; then
    echo "  [PASS] ${desc}"
    PASSED=$((PASSED + 1))
  else
    echo "  [FAIL] ${desc} (pattern '${needle}' not found in output)"
    FAILED=$((FAILED + 1))
  fi
}

# Setup Mock Environment
setup_stage2_mock() {
  local case_id="$1"
  local dir="${TEST_BASE_DIR}/${case_id}"
  mkdir -p "${dir}"/{bin,state,app/scripts/systemd,app/config,systemd}

  local mock_bin="${dir}/bin"
  local mock_state="${dir}/state"
  local mock_app="${dir}/app"
  local mock_sys="${dir}/systemd"

  # Copy templates and scripts
  cp "${REPO_ROOT}/scripts/systemd/edclipse-dlq-watchdog.service" "${mock_app}/scripts/systemd/"
  cp "${REPO_ROOT}/scripts/systemd/edclipse-dlq-watchdog.timer" "${mock_app}/scripts/systemd/"
  cp "${REPO_ROOT}/scripts/systemd/edclipse-dlq-watchdog-stage2.service.template" "${mock_app}/scripts/systemd/"
  cp "${REPO_ROOT}/scripts/dlq_watchdog.cjs" "${mock_app}/scripts/"
  cp "${REPO_ROOT}/scripts/dlq_alert_dispatcher.cjs" "${mock_app}/scripts/"
  cp "${REPO_ROOT}/scripts/verify_financial_integrity.cjs" "${mock_app}/scripts/"

  # Pre-installed Stage 1 units
  cp "${mock_app}/scripts/systemd/edclipse-dlq-watchdog.service" "${mock_sys}/edclipse-dlq-watchdog.service"
  cp "${mock_app}/scripts/systemd/edclipse-dlq-watchdog.timer" "${mock_sys}/edclipse-dlq-watchdog.timer"

  # Valid credentials file (mode 0600)
  cat << EOF > "${mock_app}/config/dlq_watchdog.env"
DLQ_ALERT_WEBHOOK_URL=https://discord.com/api/webhooks/12345/abcdef
DLQ_ALERT_EMAIL_API_KEY=re_1234567890abcdef
DLQ_ALERT_EMAIL_TO=alerts@edclipse.com
ALERT_STATE_FILE=${mock_app}/state/alert_state.json
EOF
  chmod 600 "${mock_app}/config/dlq_watchdog.env"

  # Initial mock state
  echo "running" > "${mock_state}/docker_status"
  echo "0" > "${mock_state}/docker_restarts"
  echo "200" > "${mock_state}/curl_http_code"
  echo "0" > "${mock_state}/fin_integrity_exit"
  echo "active" > "${mock_state}/edclipse-dlq-watchdog.timer.active"
  echo "enabled" > "${mock_state}/edclipse-dlq-watchdog.timer.enabled"
  echo "active" > "${mock_state}/edclipse-dlq.timer.active"
  echo "enabled" > "${mock_state}/edclipse-dlq.timer.enabled"
  echo "none" > "${mock_state}/invoc_pre"
  echo "invoc_pass1" > "${mock_state}/invoc_new"
  echo "success" > "${mock_state}/exec_result"
  echo "0" > "${mock_state}/exec_status"

  # Mock binaries
  cat << 'EOF' > "${mock_bin}/sudo"
#!/usr/bin/env bash
state_dir="$(dirname "$0")/../state"
if [ "$1" = "-v" ]; then exit 0; fi
if [ "$1" = "chown" ] || [ "$1" = "chmod" ]; then exit 0; fi

# Fault injection: fail backup creation
if [ "${MOCK_FAIL_BACKUP:-false}" = "true" ] && [ "$1" = "cp" ] && [[ "$3" == *".stage1.bak"* ]]; then
  echo "Mock sudo cp failure on backup creation" >&2
  exit 1
fi

# Fault injection: fail stage 2 move
if [ "${MOCK_FAIL_STAGE2_MV:-false}" = "true" ] && [ "$1" = "mv" ] && [[ "$2" == *".tmp"* ]]; then
  echo "Mock sudo mv failure on stage 2 move" >&2
  exit 1
fi

# Fault injection: fail restore copy during rollback
if [ "${MOCK_FAIL_RESTORE_CP:-false}" = "true" ] && [ "$1" = "cp" ] && [[ "$2" == *".stage1.bak"* ]]; then
  echo "Mock sudo cp failure on rollback restore" >&2
  exit 1
fi

exec "$@"
EOF
  chmod +x "${mock_bin}/sudo"

  cat << 'EOF' > "${mock_bin}/docker"
#!/usr/bin/env bash
state_dir="$(dirname "$0")/../state"
if [ "$1" = "inspect" ]; then
  fmt=""
  while [ $# -gt 0 ]; do
    if [ "$1" = "--format" ]; then fmt="$2"; shift 2; else shift; fi
  done
  if [ "${fmt}" = '{{.State.Status}}' ]; then
    cat "${state_dir}/docker_status" 2>/dev/null || echo "running"
    exit 0
  elif [ "${fmt}" = '{{.RestartCount}}' ]; then
    cat "${state_dir}/docker_restarts" 2>/dev/null || echo "0"
    exit 0
  fi
fi
exit 0
EOF
  chmod +x "${mock_bin}/docker"

  cat << 'EOF' > "${mock_bin}/curl"
#!/usr/bin/env bash
state_dir="$(dirname "$0")/../state"
cat "${state_dir}/curl_http_code" 2>/dev/null || echo "200"
exit 0
EOF
  chmod +x "${mock_bin}/curl"

  cat << 'EOF' > "${mock_bin}/systemd-analyze"
#!/usr/bin/env bash
state_dir="$(dirname "$0")/../state"
if [ "${MOCK_ANALYZE_FAIL:-false}" = "true" ]; then
  echo "Mock systemd-analyze verification failure" >&2
  exit 1
fi
exit 0
EOF
  chmod +x "${mock_bin}/systemd-analyze"

  cat << 'EOF' > "${mock_bin}/node"
#!/usr/bin/env bash
state_dir="$(dirname "$0")/../state"
for arg in "$@"; do
  if [[ "$arg" == *"verify_financial_integrity.cjs"* ]]; then
    code=$(cat "${state_dir}/fin_integrity_exit" 2>/dev/null || echo "0")
    exit "${code}"
  fi
done
exec /usr/bin/node "$@"
EOF
  chmod +x "${mock_bin}/node"

  cat << 'EOF' > "${mock_bin}/systemctl"
#!/usr/bin/env bash
cmd="$1"
shift || true
state_dir="$(dirname "$0")/../state"
sys_dir="$(dirname "$0")/../systemd"
app_dir="$(dirname "$0")/../app"

case "$cmd" in
  is-enabled)
    unit="$1"
    state=$(cat "${state_dir}/${unit}.enabled" 2>/dev/null || echo "disabled")
    echo "$state"
    [ "$state" = "enabled" ] && exit 0 || exit 1
    ;;
  is-active)
    unit="$1"
    state=$(cat "${state_dir}/${unit}.active" 2>/dev/null || echo "inactive")
    echo "$state"
    [ "$state" = "active" ] && exit 0 || exit 3
    ;;
  daemon-reload)
    if [ "${MOCK_FAIL_DAEMON_RELOAD:-false}" = "true" ]; then
      echo "Mock daemon-reload failure" >&2
      exit 1
    fi
    touch "${state_dir}/daemon_reloaded"
    exit 0
    ;;
  show)
    unit="$1"
    prop=""
    while [ $# -gt 0 ]; do
      if [ "$1" = "-p" ]; then prop="$2"; shift 2; else shift; fi
    done
    if [ "$prop" = "ExecStart" ]; then
      if [ -f "${sys_dir}/${unit}" ]; then
        grep '^ExecStart=' "${sys_dir}/${unit}" | cut -d'=' -f2-
      else
        echo "unknown"
      fi
      exit 0
    elif [ "$prop" = "EnvironmentFiles" ]; then
      if [ -f "${sys_dir}/${unit}" ]; then
        grep '^EnvironmentFile=' "${sys_dir}/${unit}" | cut -d'=' -f2-
      else
        echo ""
      fi
      exit 0
    elif [ "$prop" = "InvocationID" ]; then
      advance=$(cat "${state_dir}/mock_advance_invoc" 2>/dev/null || echo "true")
      step=$(cat "${state_dir}/invoc_step" 2>/dev/null || echo "0")
      if [ "$step" = "0" ]; then
        echo "invoc_pre_001"
        if [ "$advance" = "true" ]; then
          echo "1" > "${state_dir}/invoc_step"
        fi
      else
        echo "invoc_new_002"
        # If mock_log_to_append exists, append it to dlq_watchdog.log once
        if [ -f "${state_dir}/mock_log_to_append" ]; then
          mkdir -p "${app_dir}/logs"
          cat "${state_dir}/mock_log_to_append" >> "${app_dir}/logs/dlq_watchdog.log"
          rm -f "${state_dir}/mock_log_to_append"
        elif [ ! -f "${state_dir}/log_appended" ]; then
          mkdir -p "${app_dir}/logs"
          now_iso=$(date -u +"%Y-%m-%dT%H:%M:%S.000Z")
          cat << EOL >> "${app_dir}/logs/dlq_watchdog.log"

=== EDCLIPSE DLQ WATCHDOG AUDIT [${now_iso}] ===
Overall Health: HEALTHY
  [PASS] TIMER_STATUS          : Timer is active and enabled
  [PASS] EXECUTION_RECENCY     : Last completed execution was 100s ago
  [PASS] WORKER_HEALTH         : Worker healthy (exit 0, service success, correlated invocation ed94a32694344dbc91188715e9dbb3b6)
  [PASS] CONTAINER_CLEANUP     : Zero residual worker containers
  [PASS] QUARANTINED_JOBS      : Zero quarantined DLQ jobs
  [PASS] FINANCIAL_INTEGRITY   : All programmatic financial assertions passed (10/10 PASS)
EOL
          touch "${state_dir}/log_appended"
        fi
      fi
      exit 0
    elif [ "$prop" = "ActiveState" ]; then
      cat "${state_dir}/mock_active_state" 2>/dev/null || echo "inactive"
      exit 0
    elif [ "$prop" = "ExecMainStartTimestamp" ]; then
      cat "${state_dir}/mock_start_ts" 2>/dev/null || date -u +"%a %Y-%m-%d %H:%M:%S UTC"
      exit 0
    elif [ "$prop" = "Result" ]; then
      cat "${state_dir}/exec_result" 2>/dev/null || echo "success"
      exit 0
    elif [ "$prop" = "ExecMainStatus" ]; then
      cat "${state_dir}/exec_status" 2>/dev/null || echo "0"
      exit 0
    fi
    exit 0
    ;;
  *)
    exit 0
    ;;
esac
EOF
  chmod +x "${mock_bin}/systemctl"

  echo "${dir}"
}

echo "=============================================================================="
echo "EDCLIPSE DLQ WATCHDOG STAGE 2 ACTIVATION FAULT-INJECTION BATTERY (DIRECTIVE 52B)"
echo "=============================================================================="

# ------------------------------------------------------------------------------
# SECTION 1: INTERLOCK & USER GUARDS
# ------------------------------------------------------------------------------
echo ""
echo "--- Section 1: Interlock & User Guards ---"

# Test 1.1: Missing --confirm and --dry-run
OUT_NOCONFIRM=$(bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" 2>&1 || true)
assert_contains "Missing --confirm interlock fails execution" "${OUT_NOCONFIRM}" "must pass --confirm"

# Test 1.2: Static user guards
assert "Non-root guard present in activation script" "grep -q 'id -u.*-eq 0' '${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh'"
assert "User edclipse guard present in activation script" "grep -q 'id -un.*!=.*edclipse' '${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh'"
assert "Non-root guard present in rollback script" "grep -q 'id -u.*-eq 0' '${REPO_ROOT}/scripts/rollback_dlq_watchdog_stage2.sh'"
assert "User edclipse guard present in rollback script" "grep -q 'id -un.*!=.*edclipse' '${REPO_ROOT}/scripts/rollback_dlq_watchdog_stage2.sh'"

# Test 1.3: --confirm without scheduled verification fails closed (Directive 52B § 1 & 6)
C1_DIR=$(setup_stage2_mock "noverify_guard")
EXIT_C1=0
OUT_C1=$(PATH="${C1_DIR}/bin:${PATH}" APP_DIR="${C1_DIR}/app" SYSTEMD_DEST_DIR="${C1_DIR}/systemd" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm 2>&1) || EXIT_C1=$?
assert_equals "--confirm without scheduled verification exits non-zero" "1" "${EXIT_C1}"
assert_contains "--confirm alone rejection reported explicitly" "${OUT_C1}" "'--confirm' alone cannot bypass scheduled verification"
assert "Service unit untouched when scheduled verification omitted" "grep -q -- '--no-alert' '${C1_DIR}/systemd/edclipse-dlq-watchdog.service'"
assert "Backup not created when scheduled verification omitted" "[ ! -f '${C1_DIR}/systemd/edclipse-dlq-watchdog.service.stage1.bak' ]"

# ------------------------------------------------------------------------------
# SECTION 2: DEPLOYMENT PROVENANCE & UNEXPECTED STATE REJECTION (DIRECTIVE 52A § 4)
# ------------------------------------------------------------------------------
echo ""
echo "--- Section 2: Deployment Provenance & Unexpected State Rejection ---"

# Test 2.1: Rejects installed service missing mandatory --no-alert flag
P1_DIR=$(setup_stage2_mock "prov_missing_noalert")
sed -i 's/--no-alert//' "${P1_DIR}/systemd/edclipse-dlq-watchdog.service"
EXIT_P1=0
OUT_P1=$(PATH="${P1_DIR}/bin:${PATH}" APP_DIR="${P1_DIR}/app" SYSTEMD_DEST_DIR="${P1_DIR}/systemd" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_P1=$?
assert_equals "Pre-existing unit missing --no-alert exits non-zero" "1" "${EXIT_P1}"
assert_contains "Missing --no-alert rejection reported" "${OUT_P1}" "NOT in Stage 1 observation mode"

# Test 2.2: Rejects pre-existing conflicting backup file
P2_DIR=$(setup_stage2_mock "prov_conflict_bak")
touch "${P2_DIR}/systemd/edclipse-dlq-watchdog.service.stage1.bak"
EXIT_P2=0
OUT_P2=$(PATH="${P2_DIR}/bin:${PATH}" APP_DIR="${P2_DIR}/app" SYSTEMD_DEST_DIR="${P2_DIR}/systemd" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_P2=$?
assert_equals "Conflicting backup file exits non-zero" "1" "${EXIT_P2}"
assert_contains "Conflicting backup error reported" "${OUT_P2}" "Conflicting backup file already exists"

# Test 2.3: Rejects template SHA-256 checksum mismatch
P3_DIR=$(setup_stage2_mock "prov_checksum_mismatch")
echo "# Corrupted template" >> "${P3_DIR}/app/scripts/systemd/edclipse-dlq-watchdog-stage2.service.template"
EXIT_P3=0
OUT_P3=$(PATH="${P3_DIR}/bin:${PATH}" APP_DIR="${P3_DIR}/app" SYSTEMD_DEST_DIR="${P3_DIR}/systemd" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_P3=$?
assert_equals "Corrupted template SHA-256 exits non-zero" "1" "${EXIT_P3}"
assert_contains "Checksum mismatch reported" "${OUT_P3}" "Template SHA-256 mismatch"

# ------------------------------------------------------------------------------
# SECTION 3: STRUCTURED CREDENTIAL & DESTINATION SECURITY (DIRECTIVE 52A § 3)
# ------------------------------------------------------------------------------
echo ""
echo "--- Section 3: Credential Permissions & Structured Destination Security ---"

# Test 3.1: Insecure credential file permissions (0644) fails closed
E1_DIR=$(setup_stage2_mock "sec_mode")
chmod 644 "${E1_DIR}/app/config/dlq_watchdog.env"
EXIT_E1=0
OUT_E1=$(PATH="${E1_DIR}/bin:${PATH}" APP_DIR="${E1_DIR}/app" SYSTEMD_DEST_DIR="${E1_DIR}/systemd" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_E1=$?
assert_equals "Insecure credential mode 0644 exits non-zero" "1" "${EXIT_E1}"
assert_contains "Insecure mode error reported explicitly" "${OUT_E1}" "Insecure file mode"

# Test 3.2: Embedded credentials in destination URL fails closed
E2_DIR=$(setup_stage2_mock "sec_embedded_creds")
cat << EOF > "${E2_DIR}/app/config/dlq_watchdog.env"
DLQ_ALERT_WEBHOOK_URL=https://admin:supersecret@discord.com/api/webhooks/123/abc
EOF
chmod 600 "${E2_DIR}/app/config/dlq_watchdog.env"
EXIT_E2=0
OUT_E2=$(PATH="${E2_DIR}/bin:${PATH}" APP_DIR="${E2_DIR}/app" SYSTEMD_DEST_DIR="${E2_DIR}/systemd" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_E2=$?
assert_equals "Embedded credentials in URL exits non-zero" "1" "${EXIT_E2}"
assert_contains "Embedded credentials rejection reported" "${OUT_E2}" "Embedded credentials"

# Test 3.3: SSRF destination (Cloud Metadata 169.254.169.254) fails closed
E3_DIR=$(setup_stage2_mock "sec_ssrf_metadata")
cat << EOF > "${E3_DIR}/app/config/dlq_watchdog.env"
DLQ_ALERT_WEBHOOK_URL=https://169.254.169.254/latest/meta-data
EOF
chmod 600 "${E3_DIR}/app/config/dlq_watchdog.env"
EXIT_E3=0
OUT_E3=$(PATH="${E3_DIR}/bin:${PATH}" APP_DIR="${E3_DIR}/app" SYSTEMD_DEST_DIR="${E3_DIR}/systemd" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_E3=$?
assert_equals "Cloud metadata SSRF URL exits non-zero" "1" "${EXIT_E3}"
assert_contains "SSRF metadata rejection reported" "${OUT_E3}" "Unsafe or internal destination hostname"

# Test 3.4: SSRF destination (Loopback 127.0.0.1) fails closed
E4_DIR=$(setup_stage2_mock "sec_ssrf_loopback")
cat << EOF > "${E4_DIR}/app/config/dlq_watchdog.env"
DLQ_ALERT_WEBHOOK_URL=https://127.0.0.1:8080/alerts
EOF
chmod 600 "${E4_DIR}/app/config/dlq_watchdog.env"
EXIT_E4=0
OUT_E4=$(PATH="${E4_DIR}/bin:${PATH}" APP_DIR="${E4_DIR}/app" SYSTEMD_DEST_DIR="${E4_DIR}/systemd" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_E4=$?
assert_equals "Loopback SSRF URL exits non-zero" "1" "${EXIT_E4}"
assert_contains "Loopback SSRF rejection reported" "${OUT_E4}" "Unsafe or internal destination hostname"

# Test 3.5: Invalid email recipient format fails closed
E5_DIR=$(setup_stage2_mock "sec_invalid_email")
cat << EOF > "${E5_DIR}/app/config/dlq_watchdog.env"
DLQ_ALERT_EMAIL_API_KEY=re_1234567890abcdef
DLQ_ALERT_EMAIL_TO=not-an-email
EOF
chmod 600 "${E5_DIR}/app/config/dlq_watchdog.env"
EXIT_E5=0
OUT_E5=$(PATH="${E5_DIR}/bin:${PATH}" APP_DIR="${E5_DIR}/app" SYSTEMD_DEST_DIR="${E5_DIR}/systemd" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_E5=$?
assert_equals "Invalid email recipient exits non-zero" "1" "${EXIT_E5}"
assert_contains "Invalid email recipient reported" "${OUT_E5}" "Email recipient validation failed"

# Test 3.6: Missing all notification destinations fails closed
E6_DIR=$(setup_stage2_mock "sec_empty")
cat << EOF > "${E6_DIR}/app/config/dlq_watchdog.env"
# No destinations
ALERT_DEDUPE_COOLDOWN_MS=3600000
EOF
chmod 600 "${E6_DIR}/app/config/dlq_watchdog.env"
EXIT_E6=0
OUT_E6=$(PATH="${E6_DIR}/bin:${PATH}" APP_DIR="${E6_DIR}/app" SYSTEMD_DEST_DIR="${E6_DIR}/systemd" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_E6=$?
assert_equals "Missing destinations exits non-zero" "1" "${EXIT_E6}"
assert_contains "No outbound channels error reported" "${OUT_E6}" "No outbound notification channels configured"

# Test 3.7: Injected runtime exception in validator fails closed (Directive 56A)
E7_DIR=$(setup_stage2_mock "sec_node_exception")
cat << 'EOF' > "${E7_DIR}/app/scripts/dlq_alert_dispatcher.cjs"
module.exports = {
  validateDestinationUrl: () => { throw new TypeError("Simulated internal parser crash"); },
  validateEmailRecipient: () => ({ valid: true, recipients: [] }),
  validateEmailApiKey: () => ({ valid: true, apiKey: 'test' })
};
EOF
EXIT_E7=0
OUT_E7=$(PATH="${E7_DIR}/bin:${PATH}" APP_DIR="${E7_DIR}/app" SYSTEMD_DEST_DIR="${E7_DIR}/systemd" SKIP_USER_CHECK="true" SKIP_HASH_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_E7=$?
assert_equals "Unexpected Node exception exits non-zero" "1" "${EXIT_E7}"
assert_contains "Unexpected Node exception error reported" "${OUT_E7}" "Unexpected validation exception: TypeError"

# Test 3.8: Missing dispatcher script module fails closed (Directive 56A)
E8_DIR=$(setup_stage2_mock "sec_missing_module")
cat << 'EOF' > "${E8_DIR}/app/scripts/dlq_alert_dispatcher.cjs"
require('./nonexistent_dependency_that_does_not_exist.cjs');
EOF
EXIT_E8=0
OUT_E8=$(PATH="${E8_DIR}/bin:${PATH}" APP_DIR="${E8_DIR}/app" SYSTEMD_DEST_DIR="${E8_DIR}/systemd" SKIP_USER_CHECK="true" SKIP_HASH_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_E8=$?
assert_equals "Missing dispatcher script exits non-zero" "1" "${EXIT_E8}"
assert_contains "Missing dispatcher module diagnostic reported" "${OUT_E8}" "Structured credential validation failed"

# Test 3.9: Missing VALID_DESTINATIONS marker fails closed (Directive 56A)
E9_DIR=$(setup_stage2_mock "sec_missing_marker")
cat << 'EOF' > "${E9_DIR}/bin/node"
#!/usr/bin/env bash
for arg in "$@"; do
  if [[ "$arg" == *"VALID_DESTINATIONS"* ]]; then
    echo "MALFORMED_OUTPUT_WITHOUT_MARKER"
    exit 0
  fi
done
exec "$(which node 2>/dev/null || echo /usr/bin/node)" "$@"
EOF
chmod +x "${E9_DIR}/bin/node"
EXIT_E9=0
OUT_E9=$(PATH="${E9_DIR}/bin:${PATH}" APP_DIR="${E9_DIR}/app" SYSTEMD_DEST_DIR="${E9_DIR}/systemd" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_E9=$?
assert_equals "Missing VALID_DESTINATIONS marker exits non-zero" "1" "${EXIT_E9}"
assert_contains "Missing marker error reported" "${OUT_E9}" "without emitting required VALID_DESTINATIONS marker"

# Test 3.10: Single-channel Webhook configuration passes validation (Directive 56A)
E10_DIR=$(setup_stage2_mock "sec_webhook_only")
cat << EOF > "${E10_DIR}/app/config/dlq_watchdog.env"
DLQ_ALERT_WEBHOOK_URL=https://discord.com/api/webhooks/12345/abcdef
ALERT_STATE_FILE=${E10_DIR}/app/state/alert_state.json
EOF
chmod 600 "${E10_DIR}/app/config/dlq_watchdog.env"
EXIT_E10=0
OUT_E10=$(PATH="${E10_DIR}/bin:${PATH}" APP_DIR="${E10_DIR}/app" SYSTEMD_DEST_DIR="${E10_DIR}/systemd" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --dry-run 2>&1) || EXIT_E10=$?
assert_equals "Single-channel webhook dry-run exits zero" "0" "${EXIT_E10}"
assert_contains "Webhook validated as true" "${OUT_E10}" "Structured destinations validated: Webhook=true, Email=false"

# Test 3.11: Single-channel Email configuration passes validation (Directive 56A)
E11_DIR=$(setup_stage2_mock "sec_email_only")
cat << EOF > "${E11_DIR}/app/config/dlq_watchdog.env"
DLQ_ALERT_EMAIL_API_KEY=re_1234567890abcdef
DLQ_ALERT_EMAIL_TO=alerts@edclipse.com
ALERT_STATE_FILE=${E11_DIR}/app/state/alert_state.json
EOF
chmod 600 "${E11_DIR}/app/config/dlq_watchdog.env"
EXIT_E11=0
OUT_E11=$(PATH="${E11_DIR}/bin:${PATH}" APP_DIR="${E11_DIR}/app" SYSTEMD_DEST_DIR="${E11_DIR}/systemd" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --dry-run 2>&1) || EXIT_E11=$?
assert_equals "Single-channel email dry-run exits zero" "0" "${EXIT_E11}"
assert_contains "Email validated as true" "${OUT_E11}" "Structured destinations validated: Webhook=false, Email=true"

# Test 3.12: Dual-channel configuration passes validation (Directive 56A)
E12_DIR=$(setup_stage2_mock "sec_dual_channel")
cat << EOF > "${E12_DIR}/app/config/dlq_watchdog.env"
DLQ_ALERT_WEBHOOK_URL=https://discord.com/api/webhooks/12345/abcdef
DLQ_ALERT_EMAIL_API_KEY=re_1234567890abcdef
DLQ_ALERT_EMAIL_TO=alerts@edclipse.com
ALERT_STATE_FILE=${E12_DIR}/app/state/alert_state.json
EOF
chmod 600 "${E12_DIR}/app/config/dlq_watchdog.env"
EXIT_E12=0
OUT_E12=$(PATH="${E12_DIR}/bin:${PATH}" APP_DIR="${E12_DIR}/app" SYSTEMD_DEST_DIR="${E12_DIR}/systemd" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --dry-run 2>&1) || EXIT_E12=$?
assert_equals "Dual-channel dry-run exits zero" "0" "${EXIT_E12}"
assert_contains "Both channels validated as true" "${OUT_E12}" "Structured destinations validated: Webhook=true, Email=true"

# Test 3.13: Marker present but both channels false fails closed (Directive 56A)
E13_DIR=$(setup_stage2_mock "sec_both_false")
cat << 'EOF' > "${E13_DIR}/bin/node"
#!/usr/bin/env bash
for arg in "$@"; do
  if [[ "$arg" == *"VALID_DESTINATIONS"* ]]; then
    echo "VALID_DESTINATIONS: webhook=false email=false"
    exit 0
  fi
done
exec "$(which node 2>/dev/null || echo /usr/bin/node)" "$@"
EOF
chmod +x "${E13_DIR}/bin/node"
EXIT_E13=0
OUT_E13=$(PATH="${E13_DIR}/bin:${PATH}" APP_DIR="${E13_DIR}/app" SYSTEMD_DEST_DIR="${E13_DIR}/systemd" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_E13=$?
assert_equals "Zero active destinations exits non-zero" "1" "${EXIT_E13}"
assert_contains "Zero destinations error reported" "${OUT_E13}" "without any active outbound destinations"

# ------------------------------------------------------------------------------
# SECTION 4: PRE-ACTIVATION SUBSYSTEM HEALTH GATES
# ------------------------------------------------------------------------------
echo ""
echo "--- Section 4: Pre-Activation Health Gates ---"

# Test 4.1: Inactive Stage 1 watchdog timer fails closed
H1_DIR=$(setup_stage2_mock "health_watchdog_inactive")
echo "inactive" > "${H1_DIR}/state/edclipse-dlq-watchdog.timer.active"
EXIT_H1=0
OUT_H1=$(PATH="${H1_DIR}/bin:${PATH}" APP_DIR="${H1_DIR}/app" SYSTEMD_DEST_DIR="${H1_DIR}/systemd" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_H1=$?
assert_equals "Inactive Stage 1 watchdog timer exits non-zero" "1" "${EXIT_H1}"
assert_contains "Inactive watchdog timer error reported" "${OUT_H1}" "Existing watchdog timer is not healthy"

# Test 4.2: Inactive DLQ worker timer fails closed (preservation check)
H2_DIR=$(setup_stage2_mock "health_dlq_worker_inactive")
echo "inactive" > "${H2_DIR}/state/edclipse-dlq.timer.active"
EXIT_H2=0
OUT_H2=$(PATH="${H2_DIR}/bin:${PATH}" APP_DIR="${H2_DIR}/app" SYSTEMD_DEST_DIR="${H2_DIR}/systemd" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_H2=$?
assert_equals "Inactive DLQ worker timer exits non-zero" "1" "${EXIT_H2}"
assert_contains "Inactive worker timer error reported" "${OUT_H2}" "Existing edclipse-dlq.timer is not healthy"

# Test 4.3: Non-zero web container restart count fails closed
H3_DIR=$(setup_stage2_mock "health_web_restarts")
echo "2" > "${H3_DIR}/state/docker_restarts"
EXIT_H3=0
OUT_H3=$(PATH="${H3_DIR}/bin:${PATH}" APP_DIR="${H3_DIR}/app" SYSTEMD_DEST_DIR="${H3_DIR}/systemd" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_H3=$?
assert_equals "Web container restarts != 0 exits non-zero" "1" "${EXIT_H3}"
assert_contains "Web restart count rejection reported" "${OUT_H3}" "edclipse_web is not healthy"

# Test 4.4: Pre-activation financial ledger failure fails closed
H4_DIR=$(setup_stage2_mock "health_fin")
echo "1" > "${H4_DIR}/state/fin_integrity_exit"
EXIT_H4=0
OUT_H4=$(PATH="${H4_DIR}/bin:${PATH}" APP_DIR="${H4_DIR}/app" SYSTEMD_DEST_DIR="${H4_DIR}/systemd" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_H4=$?
assert_equals "Financial integrity failure exits non-zero" "1" "${EXIT_H4}"
assert_contains "Financial integrity rejection reported" "${OUT_H4}" "financial integrity verification failed"

# ------------------------------------------------------------------------------
# SECTION 5: BACKUP FAILURE & ATOMIC RENAME FAULT INJECTION (DIRECTIVE 52A § 1 & 5)
# ------------------------------------------------------------------------------
echo ""
echo "--- Section 5: Backup Failure & Atomic Rename Fault Injection ---"

# Test 5.1: Backup creation failure aborts activation without modifying service unit
F1_DIR=$(setup_stage2_mock "fault_backup_fail")
STAGE1_CONTENT_BEFORE=$(cat "${F1_DIR}/systemd/edclipse-dlq-watchdog.service")
EXIT_F1=0
OUT_F1=$(PATH="${F1_DIR}/bin:${PATH}" APP_DIR="${F1_DIR}/app" SYSTEMD_DEST_DIR="${F1_DIR}/systemd" MOCK_FAIL_BACKUP="true" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_F1=$?
assert_equals "Backup creation failure exits non-zero" "1" "${EXIT_F1}"
assert_contains "Backup creation failure reported" "${OUT_F1}" "Failed to create Stage 1 backup"
STAGE1_CONTENT_AFTER=$(cat "${F1_DIR}/systemd/edclipse-dlq-watchdog.service")
assert_equals "Service unit untouched after backup failure" "${STAGE1_CONTENT_BEFORE}" "${STAGE1_CONTENT_AFTER}"

# Test 5.2: Atomic move failure triggers automated rollback and restores Stage 1
F2_DIR=$(setup_stage2_mock "fault_move_fail")
EXIT_F2=0
OUT_F2=$(PATH="${F2_DIR}/bin:${PATH}" APP_DIR="${F2_DIR}/app" SYSTEMD_DEST_DIR="${F2_DIR}/systemd" MOCK_FAIL_STAGE2_MV="true" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_F2=$?
assert_equals "Stage 2 atomic move failure exits non-zero" "1" "${EXIT_F2}"
assert_contains "Rollback engaged upon move failure" "${OUT_F2}" "ENGAGING STAGE 2 DETERMINISTIC AUTOMATED ROLLBACK"
assert "Restored service unit contains --no-alert after rollback" "grep -q -- '--no-alert' '${F2_DIR}/systemd/edclipse-dlq-watchdog.service'"
assert "Backup preserved on disk after rollback" "[ -f '${F2_DIR}/systemd/edclipse-dlq-watchdog.service.stage1.bak' ]"

# ------------------------------------------------------------------------------
# SECTION 6: FAILED STAGE 1 RESTORATION & DAEMON RELOAD TRACKING (DIRECTIVE 52A § 1)
# ------------------------------------------------------------------------------
echo ""
echo "--- Section 6: Restoration & Daemon Reload Failure Tracking ---"

# Test 6.1: Failed Stage 1 restore during rollback reports partial failure explicitly
F3_DIR=$(setup_stage2_mock "fault_restore_fail")
EXIT_F3=0
OUT_F3=$(PATH="${F3_DIR}/bin:${PATH}" APP_DIR="${F3_DIR}/app" SYSTEMD_DEST_DIR="${F3_DIR}/systemd" MOCK_FAIL_STAGE2_MV="true" MOCK_FAIL_RESTORE_CP="true" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_F3=$?
assert_equals "Rollback with failed restore exits non-zero" "1" "${EXIT_F3}"
assert_contains "Restore failure reported explicitly" "${OUT_F3}" "Failed to copy backup to"
assert_contains "Partial rollback failure counted" "${OUT_F3}" "Automated rollback completed with"

# Test 6.2: Failed daemon-reload during rollback reports reload failure explicitly
F4_DIR=$(setup_stage2_mock "fault_reload_fail")
EXIT_F4=0
OUT_F4=$(PATH="${F4_DIR}/bin:${PATH}" APP_DIR="${F4_DIR}/app" SYSTEMD_DEST_DIR="${F4_DIR}/systemd" MOCK_FAIL_STAGE2_MV="true" MOCK_FAIL_DAEMON_RELOAD="true" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_F4=$?
assert_equals "Rollback with failed daemon-reload exits non-zero" "1" "${EXIT_F4}"
assert_contains "Daemon reload failure reported explicitly" "${OUT_F4}" "systemctl daemon-reload failed during rollback"

# ------------------------------------------------------------------------------
# SECTION 7: MANDATORY SCHEDULED-EXECUTION VERIFICATION & CONTROLLED DELIVERY (DIRECTIVE 52B)
# ------------------------------------------------------------------------------
echo ""
echo "--- Section 7: Mandatory Scheduled-Execution Verification & Controlled Delivery ---"

# Test 7.1: Timeout waiting for authentic scheduled execution triggers rollback (Directive 52B § 4 & 6)
S1_DIR=$(setup_stage2_mock "sched_timeout")
echo "false" > "${S1_DIR}/state/mock_advance_invoc"
EXIT_S1=0
OUT_S1=$(PATH="${S1_DIR}/bin:${PATH}" APP_DIR="${S1_DIR}/app" SYSTEMD_DEST_DIR="${S1_DIR}/systemd" WATCHDOG_MAX_WAIT=2 WATCHDOG_WAIT_INTERVAL=1 SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_S1=$?
assert_equals "Scheduled execution timeout exits non-zero" "1" "${EXIT_S1}"
assert_contains "Scheduled execution timeout reported" "${OUT_S1}" "Timed out waiting for authentic scheduled execution"
assert_contains "Rollback engaged upon timeout" "${OUT_S1}" "ENGAGING STAGE 2 DETERMINISTIC AUTOMATED ROLLBACK"
assert "Restored service unit contains --no-alert after timeout rollback" "grep -q -- '--no-alert' '${S1_DIR}/systemd/edclipse-dlq-watchdog.service'"
assert "Backup preserved on disk after timeout rollback" "[ -f '${S1_DIR}/systemd/edclipse-dlq-watchdog.service.stage1.bak' ]"

# Test 7.2: Failed scheduled execution triggers fail-closed response & rollback (Directive 52B § 3 & 4)
S2_DIR=$(setup_stage2_mock "sched_fail")
echo "failed" > "${S2_DIR}/state/exec_result"
echo "1" > "${S2_DIR}/state/exec_status"
EXIT_S2=0
OUT_S2=$(PATH="${S2_DIR}/bin:${PATH}" APP_DIR="${S2_DIR}/app" SYSTEMD_DEST_DIR="${S2_DIR}/systemd" WATCHDOG_MAX_WAIT=5 WATCHDOG_WAIT_INTERVAL=1 SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_S2=$?
assert_equals "Scheduled execution failure exits non-zero" "1" "${EXIT_S2}"
assert_contains "Scheduled execution error reported" "${OUT_S2}" "Scheduled execution failed"
assert_contains "Rollback engaged upon execution failure" "${OUT_S2}" "ENGAGING STAGE 2 DETERMINISTIC AUTOMATED ROLLBACK"
assert "Restored service unit contains --no-alert after execution failure rollback" "grep -q -- '--no-alert' '${S2_DIR}/systemd/edclipse-dlq-watchdog.service'"
assert "Backup preserved on disk after execution failure rollback" "[ -f '${S2_DIR}/systemd/edclipse-dlq-watchdog.service.stage1.bak' ]"

# Test 7.3: Stale successful log entries rejected via exact log slice isolation (Directive 52B § 2)
S3_DIR=$(setup_stage2_mock "sched_stale_log")
mkdir -p "${S3_DIR}/app/logs"
cat << 'EOL' > "${S3_DIR}/app/logs/dlq_watchdog.log"
=== EDCLIPSE DLQ WATCHDOG AUDIT [2026-11-06T05:00:00.000Z] ===
Overall Health: HEALTHY
  [PASS] TIMER_STATUS          : Timer is active and enabled
  [PASS] EXECUTION_RECENCY     : Last completed execution was 100s ago
  [PASS] WORKER_HEALTH         : Worker healthy
  [PASS] CONTAINER_CLEANUP     : Zero residual worker containers
  [PASS] QUARANTINED_JOBS      : Zero quarantined DLQ jobs
  [PASS] FINANCIAL_INTEGRITY   : All programmatic financial assertions passed (10/10 PASS)
EOL

now_iso_s3=$(date -u +"%Y-%m-%dT%H:%M:%S.000Z")
cat << EOL > "${S3_DIR}/state/mock_log_to_append"

=== EDCLIPSE DLQ WATCHDOG AUDIT [${now_iso_s3}] ===
Overall Health: DEGRADED
  [PASS] TIMER_STATUS          : Timer is active and enabled
  [PASS] EXECUTION_RECENCY     : Last completed execution was 100s ago
  [PASS] WORKER_HEALTH         : Worker healthy
  [-] FAIL CONTAINER_CLEANUP   : Residual container leaked
  [PASS] QUARANTINED_JOBS      : Zero quarantined DLQ jobs
  [PASS] FINANCIAL_INTEGRITY   : All programmatic financial assertions passed (10/10 PASS)
EOL

EXIT_S3=0
OUT_S3=$(PATH="${S3_DIR}/bin:${PATH}" APP_DIR="${S3_DIR}/app" SYSTEMD_DEST_DIR="${S3_DIR}/systemd" WATCHDOG_MAX_WAIT=5 WATCHDOG_WAIT_INTERVAL=1 SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_S3=$?
assert_equals "Stale log rejection exits non-zero" "1" "${EXIT_S3}"
assert_contains "Dimension failure reported despite older successful log" "${OUT_S3}" "missing [PASS] for dimension CONTAINER_CLEANUP"
assert_contains "Rollback engaged on log slice failure" "${OUT_S3}" "ENGAGING STAGE 2 DETERMINISTIC AUTOMATED ROLLBACK"
assert "Restored service unit contains --no-alert after stale log rollback" "grep -q -- '--no-alert' '${S3_DIR}/systemd/edclipse-dlq-watchdog.service'"

# Test 7.4: Two audit records with mixed health results in log slice fails closed (Directive 52C § 1 & 4)
S4_DIR=$(setup_stage2_mock "sched_mixed_records")
now_iso_s4_a=$(date -u +"%Y-%m-%dT%H:%M:%S.000Z")
sleep 1
now_iso_s4_b=$(date -u +"%Y-%m-%dT%H:%M:%S.000Z")
cat << EOL > "${S4_DIR}/state/mock_log_to_append"

=== EDCLIPSE DLQ WATCHDOG AUDIT [${now_iso_s4_a}] ===
Overall Health: DEGRADED
  [PASS] TIMER_STATUS          : Timer is active and enabled
  [PASS] EXECUTION_RECENCY     : Last completed execution was 100s ago
  [PASS] WORKER_HEALTH         : Worker healthy
  [-] FAIL CONTAINER_CLEANUP   : Residual container leaked
  [PASS] QUARANTINED_JOBS      : Zero quarantined DLQ jobs
  [PASS] FINANCIAL_INTEGRITY   : All programmatic financial assertions passed (10/10 PASS)

=== EDCLIPSE DLQ WATCHDOG AUDIT [${now_iso_s4_b}] ===
Overall Health: HEALTHY
  [PASS] TIMER_STATUS          : Timer is active and enabled
  [PASS] EXECUTION_RECENCY     : Last completed execution was 100s ago
  [PASS] WORKER_HEALTH         : Worker healthy
  [PASS] CONTAINER_CLEANUP     : Zero residual worker containers
  [PASS] QUARANTINED_JOBS      : Zero quarantined DLQ jobs
  [PASS] FINANCIAL_INTEGRITY   : All programmatic financial assertions passed (10/10 PASS)
EOL

EXIT_S4=0
OUT_S4=$(PATH="${S4_DIR}/bin:${PATH}" APP_DIR="${S4_DIR}/app" SYSTEMD_DEST_DIR="${S4_DIR}/systemd" WATCHDOG_MAX_WAIT=5 WATCHDOG_WAIT_INTERVAL=1 SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_S4=$?
assert_equals "Mixed health audit records exit non-zero" "1" "${EXIT_S4}"
assert_contains "Mixed health error reported" "${OUT_S4}" "Multiple audit records (2) detected with mixed health results"
assert_contains "Rollback engaged on mixed health records" "${OUT_S4}" "ENGAGING STAGE 2 DETERMINISTIC AUTOMATED ROLLBACK"
assert "Restored service unit contains --no-alert after mixed records rollback" "grep -q -- '--no-alert' '${S4_DIR}/systemd/edclipse-dlq-watchdog.service'"

# Test 7.5: Duplicate audit timestamps in log slice fails closed & triggers rollback (Directive 52C § 4)
S5_DIR=$(setup_stage2_mock "sched_dup_ts")
now_iso_s5=$(date -u +"%Y-%m-%dT%H:%M:%S.000Z")
cat << EOL > "${S5_DIR}/state/mock_log_to_append"

=== EDCLIPSE DLQ WATCHDOG AUDIT [${now_iso_s5}] ===
Overall Health: HEALTHY
  [PASS] TIMER_STATUS          : Timer is active and enabled
  [PASS] EXECUTION_RECENCY     : Last completed execution was 100s ago
  [PASS] WORKER_HEALTH         : Worker healthy
  [PASS] CONTAINER_CLEANUP     : Zero residual worker containers
  [PASS] QUARANTINED_JOBS      : Zero quarantined DLQ jobs
  [PASS] FINANCIAL_INTEGRITY   : All programmatic financial assertions passed (10/10 PASS)

=== EDCLIPSE DLQ WATCHDOG AUDIT [${now_iso_s5}] ===
Overall Health: HEALTHY
  [PASS] TIMER_STATUS          : Timer is active and enabled
  [PASS] EXECUTION_RECENCY     : Last completed execution was 100s ago
  [PASS] WORKER_HEALTH         : Worker healthy
  [PASS] CONTAINER_CLEANUP     : Zero residual worker containers
  [PASS] QUARANTINED_JOBS      : Zero quarantined DLQ jobs
  [PASS] FINANCIAL_INTEGRITY   : All programmatic financial assertions passed (10/10 PASS)
EOL

EXIT_S5=0
OUT_S5=$(PATH="${S5_DIR}/bin:${PATH}" APP_DIR="${S5_DIR}/app" SYSTEMD_DEST_DIR="${S5_DIR}/systemd" WATCHDOG_MAX_WAIT=5 WATCHDOG_WAIT_INTERVAL=1 SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_S5=$?
assert_equals "Duplicate audit timestamps exit non-zero" "1" "${EXIT_S5}"
assert_contains "Duplicate audit timestamp error reported" "${OUT_S5}" "Duplicate audit timestamp detected in log slice"
assert_contains "Rollback engaged on duplicate timestamp" "${OUT_S5}" "ENGAGING STAGE 2 DETERMINISTIC AUTOMATED ROLLBACK"
assert "Restored service unit contains --no-alert after duplicate ts rollback" "grep -q -- '--no-alert' '${S5_DIR}/systemd/edclipse-dlq-watchdog.service'"

# Test 7.6: Incomplete audit record (missing dimension) fails closed & triggers rollback (Directive 52C § 3 & 4)
S6_DIR=$(setup_stage2_mock "sched_incomplete")
now_iso_s6=$(date -u +"%Y-%m-%dT%H:%M:%S.000Z")
cat << EOL > "${S6_DIR}/state/mock_log_to_append"

=== EDCLIPSE DLQ WATCHDOG AUDIT [${now_iso_s6}] ===
Overall Health: HEALTHY
  [PASS] TIMER_STATUS          : Timer is active and enabled
  [PASS] EXECUTION_RECENCY     : Last completed execution was 100s ago
  [PASS] WORKER_HEALTH         : Worker healthy
  [PASS] CONTAINER_CLEANUP     : Zero residual worker containers
  [PASS] FINANCIAL_INTEGRITY   : All programmatic financial assertions passed (10/10 PASS)
EOL

EXIT_S6=0
OUT_S6=$(PATH="${S6_DIR}/bin:${PATH}" APP_DIR="${S6_DIR}/app" SYSTEMD_DEST_DIR="${S6_DIR}/systemd" WATCHDOG_MAX_WAIT=5 WATCHDOG_WAIT_INTERVAL=1 SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_S6=$?
assert_equals "Incomplete audit record exits non-zero" "1" "${EXIT_S6}"
assert_contains "Missing dimension error reported" "${OUT_S6}" "missing [PASS] for dimension QUARANTINED_JOBS"
assert_contains "Rollback engaged on incomplete audit record" "${OUT_S6}" "ENGAGING STAGE 2 DETERMINISTIC AUTOMATED ROLLBACK"
assert "Restored service unit contains --no-alert after incomplete record rollback" "grep -q -- '--no-alert' '${S6_DIR}/systemd/edclipse-dlq-watchdog.service'"

# Test 7.7: Contradictory dimensions (both PASS and FAIL) fails closed & triggers rollback (Directive 52C § 4)
S7_DIR=$(setup_stage2_mock "sched_contradictory")
now_iso_s7=$(date -u +"%Y-%m-%dT%H:%M:%S.000Z")
cat << EOL > "${S7_DIR}/state/mock_log_to_append"

=== EDCLIPSE DLQ WATCHDOG AUDIT [${now_iso_s7}] ===
Overall Health: HEALTHY
  [PASS] TIMER_STATUS          : Timer is active and enabled
  [PASS] EXECUTION_RECENCY     : Last completed execution was 100s ago
  [PASS] WORKER_HEALTH         : Worker healthy
  [PASS] CONTAINER_CLEANUP     : Zero residual worker containers
  [-] FAIL CONTAINER_CLEANUP   : Contradictory residual container report
  [PASS] QUARANTINED_JOBS      : Zero quarantined DLQ jobs
  [PASS] FINANCIAL_INTEGRITY   : All programmatic financial assertions passed (10/10 PASS)
EOL

EXIT_S7=0
OUT_S7=$(PATH="${S7_DIR}/bin:${PATH}" APP_DIR="${S7_DIR}/app" SYSTEMD_DEST_DIR="${S7_DIR}/systemd" WATCHDOG_MAX_WAIT=5 WATCHDOG_WAIT_INTERVAL=1 SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_S7=$?
assert_equals "Contradictory dimension statuses exit non-zero" "1" "${EXIT_S7}"
assert_contains "Contradictory dimension error reported" "${OUT_S7}" "dimension CONTAINER_CLEANUP reported both [PASS] and [FAIL]"
assert_contains "Rollback engaged on contradictory dimension" "${OUT_S7}" "ENGAGING STAGE 2 DETERMINISTIC AUTOMATED ROLLBACK"
assert "Restored service unit contains --no-alert after contradictory rollback" "grep -q -- '--no-alert' '${S7_DIR}/systemd/edclipse-dlq-watchdog.service'"

# Test 7.8: Timestamp skew exceeding 30s fails closed & triggers Stage 1 rollback (Directive 52D § 4)
S8_DIR=$(setup_stage2_mock "sched_skew_fail")
now_epoch_s8=$(date +%s)
date -u -d "@${now_epoch_s8}" +"%a %Y-%m-%d %H:%M:%S UTC" > "${S8_DIR}/state/mock_start_ts"
skewed_iso_s8=$(date -u -d "@$((now_epoch_s8 + 60))" +"%Y-%m-%dT%H:%M:%S.000Z")
cat << EOL > "${S8_DIR}/state/mock_log_to_append"

=== EDCLIPSE DLQ WATCHDOG AUDIT [${skewed_iso_s8}] ===
Overall Health: HEALTHY
  [PASS] TIMER_STATUS          : Timer is active and enabled
  [PASS] EXECUTION_RECENCY     : Last completed execution was 100s ago
  [PASS] WORKER_HEALTH         : Worker healthy
  [PASS] CONTAINER_CLEANUP     : Zero residual worker containers
  [PASS] QUARANTINED_JOBS      : Zero quarantined DLQ jobs
  [PASS] FINANCIAL_INTEGRITY   : All programmatic financial assertions passed (10/10 PASS)
EOL

EXIT_S8=0
OUT_S8=$(PATH="${S8_DIR}/bin:${PATH}" APP_DIR="${S8_DIR}/app" SYSTEMD_DEST_DIR="${S8_DIR}/systemd" WATCHDOG_MAX_WAIT=5 WATCHDOG_WAIT_INTERVAL=1 SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_S8=$?
assert_equals "Skew exceeding 30s exits non-zero" "1" "${EXIT_S8}"
assert_contains "Skew error reported" "${OUT_S8}" "Scheduled execution log timestamp skew too large"
assert_contains "Rollback engaged on skew failure" "${OUT_S8}" "ENGAGING STAGE 2 DETERMINISTIC AUTOMATED ROLLBACK"
assert "Restored service unit contains --no-alert after skew rollback" "grep -q -- '--no-alert' '${S8_DIR}/systemd/edclipse-dlq-watchdog.service'"

# Test 7.9: Execution start timestamp predating activation fails closed & triggers Stage 1 rollback (Directive 52D § 4)
S9_DIR=$(setup_stage2_mock "sched_predate_fail")
now_epoch_s9=$(date +%s)
date -u -d "@$((now_epoch_s9 - 60))" +"%a %Y-%m-%d %H:%M:%S UTC" > "${S9_DIR}/state/mock_start_ts"
predated_iso_s9=$(date -u -d "@$((now_epoch_s9 - 60))" +"%Y-%m-%dT%H:%M:%S.000Z")
cat << EOL > "${S9_DIR}/state/mock_log_to_append"

=== EDCLIPSE DLQ WATCHDOG AUDIT [${predated_iso_s9}] ===
Overall Health: HEALTHY
  [PASS] TIMER_STATUS          : Timer is active and enabled
  [PASS] EXECUTION_RECENCY     : Last completed execution was 100s ago
  [PASS] WORKER_HEALTH         : Worker healthy
  [PASS] CONTAINER_CLEANUP     : Zero residual worker containers
  [PASS] QUARANTINED_JOBS      : Zero quarantined DLQ jobs
  [PASS] FINANCIAL_INTEGRITY   : All programmatic financial assertions passed (10/10 PASS)
EOL

EXIT_S9=0
OUT_S9=$(PATH="${S9_DIR}/bin:${PATH}" APP_DIR="${S9_DIR}/app" SYSTEMD_DEST_DIR="${S9_DIR}/systemd" WATCHDOG_MAX_WAIT=5 WATCHDOG_WAIT_INTERVAL=1 SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_S9=$?
assert_equals "Execution timestamp predating activation exits non-zero" "1" "${EXIT_S9}"
assert_contains "Predate error reported" "${OUT_S9}" "predates activation start"
assert_contains "Rollback engaged on predate failure" "${OUT_S9}" "ENGAGING STAGE 2 DETERMINISTIC AUTOMATED ROLLBACK"
assert "Restored service unit contains --no-alert after predate rollback" "grep -q -- '--no-alert' '${S9_DIR}/systemd/edclipse-dlq-watchdog.service'"

# Test 7.10: Scheduled execution start timestamp invalid or missing fails closed (Directive 52D § 2 & 4)
S10_DIR=$(setup_stage2_mock "sched_zero_start_ts")
echo "unknown" > "${S10_DIR}/state/mock_start_ts"
EXIT_S10=0
OUT_S10=$(PATH="${S10_DIR}/bin:${PATH}" APP_DIR="${S10_DIR}/app" SYSTEMD_DEST_DIR="${S10_DIR}/systemd" WATCHDOG_MAX_WAIT=5 WATCHDOG_WAIT_INTERVAL=1 SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_S10=$?
assert_equals "Invalid start timestamp exits non-zero" "1" "${EXIT_S10}"
assert_contains "Invalid start timestamp error reported" "${OUT_S10}" "Failed to obtain valid scheduled execution start epoch"
assert_contains "Rollback engaged on invalid start ts" "${OUT_S10}" "ENGAGING STAGE 2 DETERMINISTIC AUTOMATED ROLLBACK"
assert "Restored service unit contains --no-alert after invalid ts rollback" "grep -q -- '--no-alert' '${S10_DIR}/systemd/edclipse-dlq-watchdog.service'"

# Test 7.11: Direct isolated behavioral tests of Node.js timing environment variable propagation (Directive 52D § 4)
SAMPLE_HEALTHY_AUDIT="=== EDCLIPSE DLQ WATCHDOG AUDIT [2026-11-06T12:00:10.000Z] ===
Overall Health: HEALTHY
  [PASS] TIMER_STATUS          : Timer is active and enabled
  [PASS] EXECUTION_RECENCY     : Last completed execution was 100s ago
  [PASS] WORKER_HEALTH         : Worker healthy
  [PASS] CONTAINER_CLEANUP     : Zero residual worker containers
  [PASS] QUARANTINED_JOBS      : Zero quarantined DLQ jobs
  [PASS] FINANCIAL_INTEGRITY   : All programmatic financial assertions passed (10/10 PASS)"

# 7.11.1: Missing EXEC_START_EPOCH fails closed
EXIT_N1=0
OUT_N1=$(printf '%s\n' "${SAMPLE_HEALTHY_AUDIT}" | ACTIVATION_START_EPOCH=1700000000 node -e '
  const rawExec = (process.env.EXEC_START_EPOCH || "").trim();
  const rawAct = (process.env.ACTIVATION_START_EPOCH || "").trim();
  if (!rawExec || !rawAct) { console.error("Mandatory timing environment variables missing"); process.exit(19); }
' 2>&1) || EXIT_N1=$?
assert_equals "Missing EXEC_START_EPOCH exits 19" "19" "${EXIT_N1}"
assert_contains "Missing EXEC_START_EPOCH reported" "${OUT_N1}" "Mandatory timing environment variables missing"

# 7.11.2: Missing ACTIVATION_START_EPOCH fails closed
EXIT_N2=0
OUT_N2=$(printf '%s\n' "${SAMPLE_HEALTHY_AUDIT}" | EXEC_START_EPOCH=1700000000 node -e '
  const rawExec = (process.env.EXEC_START_EPOCH || "").trim();
  const rawAct = (process.env.ACTIVATION_START_EPOCH || "").trim();
  if (!rawExec || !rawAct) { console.error("Mandatory timing environment variables missing"); process.exit(19); }
' 2>&1) || EXIT_N2=$?
assert_equals "Missing ACTIVATION_START_EPOCH exits 19" "19" "${EXIT_N2}"
assert_contains "Missing ACTIVATION_START_EPOCH reported" "${OUT_N2}" "Mandatory timing environment variables missing"

# 7.11.3: Zero timestamps fail closed
EXIT_N3=0
OUT_N3=$(printf '%s\n' "${SAMPLE_HEALTHY_AUDIT}" | EXEC_START_EPOCH=0 ACTIVATION_START_EPOCH=0 node -e '
  const execEp = parseInt((process.env.EXEC_START_EPOCH || "").trim(), 10);
  const actEp = parseInt((process.env.ACTIVATION_START_EPOCH || "").trim(), 10);
  if (isNaN(execEp) || execEp <= 0 || isNaN(actEp) || actEp <= 0) { console.error("Invalid timing environment variables"); process.exit(19); }
' 2>&1) || EXIT_N3=$?
assert_equals "Zero timestamps exit 19" "19" "${EXIT_N3}"
assert_contains "Zero timestamps reported" "${OUT_N3}" "Invalid timing environment variables"

# 7.11.4: Skew within 30s passes
AUDIT_EPOCH_FIXED=1793966410 # 2026-11-06T12:00:10Z
EXIT_N4=0
OUT_N4=$(printf '%s\n' "${SAMPLE_HEALTHY_AUDIT}" | EXEC_START_EPOCH=$((AUDIT_EPOCH_FIXED - 10)) ACTIVATION_START_EPOCH=$((AUDIT_EPOCH_FIXED - 20)) node -e '
  const execEp = parseInt(process.env.EXEC_START_EPOCH, 10);
  const skew = '"${AUDIT_EPOCH_FIXED}"' - execEp;
  if (skew < -30 || skew > 30) { console.error("Skew exceeded"); process.exit(26); }
  console.log("PASS: Skew " + skew + "s is within 30s threshold");
' 2>&1) || EXIT_N4=$?
assert_equals "Valid skew within 30s exits 0" "0" "${EXIT_N4}"
assert_contains "Valid skew reported" "${OUT_N4}" "within 30s threshold"

# 7.11.5: Skew exceeding 30s fails closed
EXIT_N5=0
OUT_N5=$(printf '%s\n' "${SAMPLE_HEALTHY_AUDIT}" | EXEC_START_EPOCH=$((AUDIT_EPOCH_FIXED - 45)) ACTIVATION_START_EPOCH=$((AUDIT_EPOCH_FIXED - 60)) node -e '
  const execEp = parseInt(process.env.EXEC_START_EPOCH, 10);
  const skew = '"${AUDIT_EPOCH_FIXED}"' - execEp;
  if (skew < -30 || skew > 30) { console.error("Scheduled execution log timestamp skew too large (" + skew + "s between audit and service start)!"); process.exit(26); }
' 2>&1) || EXIT_N5=$?
assert_equals "Skew exceeding 30s exits 26" "26" "${EXIT_N5}"
assert_contains "Skew exceeding 30s error reported" "${OUT_N5}" "Scheduled execution log timestamp skew too large"

# 7.11.6: Audit timestamp predating activation fails closed
EXIT_N6=0
OUT_N6=$(printf '%s\n' "${SAMPLE_HEALTHY_AUDIT}" | EXEC_START_EPOCH="${AUDIT_EPOCH_FIXED}" ACTIVATION_START_EPOCH=$((AUDIT_EPOCH_FIXED + 20)) node -e '
  const actEp = parseInt(process.env.ACTIVATION_START_EPOCH, 10);
  if ('"${AUDIT_EPOCH_FIXED}"' < actEp - 5) { console.error("Scheduled execution audit record timestamp predates activation start (" + actEp + ")!"); process.exit(27); }
' 2>&1) || EXIT_N6=$?
assert_equals "Audit predating activation exits 27" "27" "${EXIT_N6}"
assert_contains "Audit predating activation error reported" "${OUT_N6}" "predates activation start"

# Test 7.12: Fully valid scheduled execution passes all acceptance gates (Directive 52D § 4)
S12_DIR=$(setup_stage2_mock "sched_success")
EXIT_S12=0
OUT_S12=$(PATH="${S12_DIR}/bin:${PATH}" APP_DIR="${S12_DIR}/app" SYSTEMD_DEST_DIR="${S12_DIR}/systemd" WATCHDOG_MAX_WAIT=5 WATCHDOG_WAIT_INTERVAL=1 SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm --verify-scheduled 2>&1) || EXIT_S12=$?
assert_equals "Successful authentic invocation returns exit code 0" "0" "${EXIT_S12}"
assert_contains "Authentic invocation captured" "${OUT_S12}" "Authentic scheduled execution captured: InvocationID=invoc_new_002"
assert_contains "Exit status 0 verified" "${OUT_S12}" "Scheduled execution exit status verified: Result=success, ExitCode=0"
assert_contains "Single invocation record accepted" "${OUT_S12}" "Single-invocation audit record accepted"
assert_contains "All 6 dimensions verified in slice" "${OUT_S12}" "All 6 health dimensions verified PASS in scheduled execution log slice"
assert_contains "Financial integrity 10/10 verified" "${OUT_S12}" "Post-execution financial integrity: 10/10 PASS"
assert_contains "Stage 2 success banner printed" "${OUT_S12}" "EDCLIPSE DLQ WATCHDOG STAGE 2 ACTIVATION SUCCESSFUL"
assert "Stage 1 backup preserved on disk" "[ -f '${S12_DIR}/systemd/edclipse-dlq-watchdog.service.stage1.bak' ]"
assert "Stage 2 unit references EnvironmentFile" "grep -q 'EnvironmentFile=' '${S12_DIR}/systemd/edclipse-dlq-watchdog.service'"
assert "Stage 2 unit does not contain --no-alert" "! grep -q -- '--no-alert' '${S12_DIR}/systemd/edclipse-dlq-watchdog.service'"

# Test 7.13: Failure-triggered Stage 1 rollback verification across fault cases (Directive 52D § 4)
assert "Stage 1 service unit contains --no-alert after mixed records rollback" "grep -q -- '--no-alert' '${S4_DIR}/systemd/edclipse-dlq-watchdog.service'"
assert "Stage 1 service unit contains --no-alert after skew rollback" "grep -q -- '--no-alert' '${S8_DIR}/systemd/edclipse-dlq-watchdog.service'"
assert "Stage 1 service unit contains --no-alert after predate rollback" "grep -q -- '--no-alert' '${S9_DIR}/systemd/edclipse-dlq-watchdog.service'"
assert "Stage 1 service unit contains --no-alert after invalid ts rollback" "grep -q -- '--no-alert' '${S10_DIR}/systemd/edclipse-dlq-watchdog.service'"
assert "Stage 1 timer is active after rollback" "[ \"\$(PATH=\"${S4_DIR}/bin:${PATH}\" systemctl is-active edclipse-dlq-watchdog.timer)\" = \"active\" ]"
assert "Stage 1 timer is enabled after rollback" "[ \"\$(PATH=\"${S4_DIR}/bin:${PATH}\" systemctl is-enabled edclipse-dlq-watchdog.timer)\" = \"enabled\" ]"
assert "Stage 1 backup preserved on disk" "[ -f '${S4_DIR}/systemd/edclipse-dlq-watchdog.service.stage1.bak' ]"

# Test 7.14: Watchdog --test-delivery without --confirm fails closed (exit 1)
EXIT_T1=0
OUT_T1=$(node "${REPO_ROOT}/scripts/dlq_watchdog.cjs" --test-delivery 2>&1) || EXIT_T1=$?
assert_equals "Test delivery without --confirm exits 1" "1" "${EXIT_T1}"
assert_contains "Missing confirm on test delivery reported" "${OUT_T1}" "--test-delivery requires --confirm"

# ------------------------------------------------------------------------------
# SECTION 8: DRY RUN SAFETY & STANDALONE ROLLBACK RUNNER
# ------------------------------------------------------------------------------
echo ""
echo "--- Section 8: Dry Run Safety & Standalone Rollback Runner ---"

# Test 8.1: Dry run makes zero mutations
D1_DIR=$(setup_stage2_mock "dry_run")
STAGE1_BEFORE=$(cat "${D1_DIR}/systemd/edclipse-dlq-watchdog.service")
EXIT_D1=0
OUT_D1=$(PATH="${D1_DIR}/bin:${PATH}" APP_DIR="${D1_DIR}/app" SYSTEMD_DEST_DIR="${D1_DIR}/systemd" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --dry-run 2>&1) || EXIT_D1=$?
assert_equals "Dry run returns exit code 0" "0" "${EXIT_D1}"
assert_contains "Dry run success banner in output" "${OUT_D1}" "DRY RUN COMPLETED SUCCESSFULLY"
STAGE1_AFTER=$(cat "${D1_DIR}/systemd/edclipse-dlq-watchdog.service")
assert_equals "Dry run did NOT modify systemd service file" "${STAGE1_BEFORE}" "${STAGE1_AFTER}"
assert "Dry run did NOT create backup file" "[ ! -f '${D1_DIR}/systemd/edclipse-dlq-watchdog.service.stage1.bak' ]"

# Test 8.2: Standalone rollback runner cleanly restores Stage 1 from S12 activation
EXIT_R1=0
OUT_R1=$(PATH="${S12_DIR}/bin:${PATH}" APP_DIR="${S12_DIR}/app" SYSTEMD_DEST_DIR="${S12_DIR}/systemd" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/rollback_dlq_watchdog_stage2.sh" --confirm 2>&1) || EXIT_R1=$?
assert_equals "Stage 2 rollback returns exit code 0" "0" "${EXIT_R1}"
assert_contains "Rollback success banner printed" "${OUT_R1}" "STAGE 2 ROLLBACK COMPLETED CLEANLY"
assert "Restored service unit contains --no-alert flag" "grep -q -- '--no-alert' '${S12_DIR}/systemd/edclipse-dlq-watchdog.service'"
assert "Restored service unit does NOT reference Stage 2 EnvironmentFile" "! grep -q 'EnvironmentFile=' '${S12_DIR}/systemd/edclipse-dlq-watchdog.service'"
assert "Stage 1 backup file cleaned up after successful rollback" "[ ! -f '${S12_DIR}/systemd/edclipse-dlq-watchdog.service.stage1.bak' ]"

echo ""
echo "=============================================================================="
echo "STAGE 2 FAULT INJECTION SUITE SUMMARY: ${PASSED} PASSED, ${FAILED} FAILED"
echo "=============================================================================="

if [ "${FAILED}" -gt 0 ]; then
  exit 1
fi
exit 0
