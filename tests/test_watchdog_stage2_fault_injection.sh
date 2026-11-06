#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE DLQ WATCHDOG STAGE 2 ACTIVATION FAULT-INJECTION TEST BATTERY
# ==============================================================================
# Isolated test harness verifying:
# 1. Static User & Interlock Guards (--confirm, non-root)
# 2. Credential Security & Permission Gates (0600 mode, ownership, HTTPS only)
# 3. Pre-Activation Health Gates (Stage 1 watchdog, web, DLQ timer, financial)
# 4. Dry-Run Execution Safety (zero systemd mutations)
# 5. Atomic Unit Upgrade & Backup Preservation
# 6. Automated Rollback Trap & Standalone Rollback Runner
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
  if echo "${haystack}" | grep -q "${needle}"; then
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

  # Mock binaries
  cat << 'EOF' > "${mock_bin}/sudo"
#!/usr/bin/env bash
if [ "$1" = "-v" ]; then exit 0; fi
if [ "$1" = "chown" ] || [ "$1" = "chmod" ]; then exit 0; fi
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
    touch "${state_dir}/daemon_reloaded"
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
echo "EDCLIPSE DLQ WATCHDOG STAGE 2 ACTIVATION FAULT-INJECTION BATTERY"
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

# ------------------------------------------------------------------------------
# SECTION 2: CREDENTIAL PERMISSION & DESTINATION SECURITY
# ------------------------------------------------------------------------------
echo ""
echo "--- Section 2: Credential Permissions & Destination Security ---"

# Test 2.1: Insecure credential file permissions (0644) fails closed
E1_DIR=$(setup_stage2_mock "sec_mode")
chmod 644 "${E1_DIR}/app/config/dlq_watchdog.env"
EXIT_E1=0
OUT_E1=$(PATH="${E1_DIR}/bin:${PATH}" APP_DIR="${E1_DIR}/app" SYSTEMD_DEST_DIR="${E1_DIR}/systemd" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm 2>&1) || EXIT_E1=$?
assert_equals "Insecure credential mode 0644 exits non-zero" "1" "${EXIT_E1}"
assert_contains "Insecure mode error reported explicitly" "${OUT_E1}" "Insecure file mode"

# Test 2.2: Insecure plain HTTP webhook destination fails closed
E2_DIR=$(setup_stage2_mock "sec_http")
cat << EOF > "${E2_DIR}/app/config/dlq_watchdog.env"
DLQ_ALERT_WEBHOOK_URL=http://insecure-webhook.example.com/alerts
EOF
chmod 600 "${E2_DIR}/app/config/dlq_watchdog.env"
EXIT_E2=0
OUT_E2=$(PATH="${E2_DIR}/bin:${PATH}" APP_DIR="${E2_DIR}/app" SYSTEMD_DEST_DIR="${E2_DIR}/systemd" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm 2>&1) || EXIT_E2=$?
assert_equals "Insecure plain HTTP webhook destination exits non-zero" "1" "${EXIT_E2}"
assert_contains "Plain HTTP rejection reported explicitly" "${OUT_E2}" "Insecure plain HTTP webhook destination detected"

# Test 2.3: Missing all notification destinations fails closed
E3_DIR=$(setup_stage2_mock "sec_empty")
cat << EOF > "${E3_DIR}/app/config/dlq_watchdog.env"
# No destinations defined
ALERT_DEDUPE_COOLDOWN_MS=3600000
EOF
chmod 600 "${E3_DIR}/app/config/dlq_watchdog.env"
EXIT_E3=0
OUT_E3=$(PATH="${E3_DIR}/bin:${PATH}" APP_DIR="${E3_DIR}/app" SYSTEMD_DEST_DIR="${E3_DIR}/systemd" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm 2>&1) || EXIT_E3=$?
assert_equals "Missing destinations exits non-zero" "1" "${EXIT_E3}"
assert_contains "No outbound channels error reported explicitly" "${OUT_E3}" "No valid outbound notification channels configured"

# ------------------------------------------------------------------------------
# SECTION 3: PRE-ACTIVATION SUBSYSTEM HEALTH GATES
# ------------------------------------------------------------------------------
echo ""
echo "--- Section 3: Pre-Activation Health Gates ---"

# Test 3.1: Inactive Stage 1 watchdog timer fails closed
H1_DIR=$(setup_stage2_mock "health_watchdog_inactive")
echo "inactive" > "${H1_DIR}/state/edclipse-dlq-watchdog.timer.active"
EXIT_H1=0
OUT_H1=$(PATH="${H1_DIR}/bin:${PATH}" APP_DIR="${H1_DIR}/app" SYSTEMD_DEST_DIR="${H1_DIR}/systemd" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm 2>&1) || EXIT_H1=$?
assert_equals "Inactive Stage 1 watchdog timer exits non-zero" "1" "${EXIT_H1}"
assert_contains "Inactive watchdog timer error reported" "${OUT_H1}" "Existing watchdog timer is not healthy"

# Test 3.2: Non-zero web container restart count fails closed
H2_DIR=$(setup_stage2_mock "health_web_restarts")
echo "3" > "${H2_DIR}/state/docker_restarts"
EXIT_H2=0
OUT_H2=$(PATH="${H2_DIR}/bin:${PATH}" APP_DIR="${H2_DIR}/app" SYSTEMD_DEST_DIR="${H2_DIR}/systemd" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm 2>&1) || EXIT_H2=$?
assert_equals "Web container restarts != 0 exits non-zero" "1" "${EXIT_H2}"
assert_contains "Web restart count rejection reported" "${OUT_H2}" "edclipse_web is not healthy"

# Test 3.3: Pre-activation financial ledger failure fails closed
H3_DIR=$(setup_stage2_mock "health_fin")
echo "1" > "${H3_DIR}/state/fin_integrity_exit"
EXIT_H3=0
OUT_H3=$(PATH="${H3_DIR}/bin:${PATH}" APP_DIR="${H3_DIR}/app" SYSTEMD_DEST_DIR="${H3_DIR}/systemd" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm 2>&1) || EXIT_H3=$?
assert_equals "Financial integrity failure exits non-zero" "1" "${EXIT_H3}"
assert_contains "Financial integrity rejection reported" "${OUT_H3}" "financial integrity verification failed"

# ------------------------------------------------------------------------------
# SECTION 4: DRY RUN SAFETY (ZERO SYSTEMD MUTATIONS)
# ------------------------------------------------------------------------------
echo ""
echo "--- Section 4: Dry Run Safety ---"

D1_DIR=$(setup_stage2_mock "dry_run")
STAGE1_CONTENT_BEFORE=$(cat "${D1_DIR}/systemd/edclipse-dlq-watchdog.service")
EXIT_D1=0
OUT_D1=$(PATH="${D1_DIR}/bin:${PATH}" APP_DIR="${D1_DIR}/app" SYSTEMD_DEST_DIR="${D1_DIR}/systemd" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --dry-run 2>&1) || EXIT_D1=$?

assert_equals "Dry run returns exit code 0" "0" "${EXIT_D1}"
assert_contains "Dry run success banner in output" "${OUT_D1}" "DRY RUN COMPLETED SUCCESSFULLY"
STAGE1_CONTENT_AFTER=$(cat "${D1_DIR}/systemd/edclipse-dlq-watchdog.service")
assert_equals "Dry run did NOT modify systemd service file" "${STAGE1_CONTENT_BEFORE}" "${STAGE1_CONTENT_AFTER}"
assert "Dry run did NOT create backup file" "[ ! -f '${D1_DIR}/systemd/edclipse-dlq-watchdog.service.stage1.bak' ]"

# ------------------------------------------------------------------------------
# SECTION 5: ATOMIC STAGE 2 ACTIVATION & BACKUP CREATION
# ------------------------------------------------------------------------------
echo ""
echo "--- Section 5: Atomic Stage 2 Activation & Backup ---"

A1_DIR=$(setup_stage2_mock "activate_happy")
EXIT_A1=0
OUT_A1=$(PATH="${A1_DIR}/bin:${PATH}" APP_DIR="${A1_DIR}/app" SYSTEMD_DEST_DIR="${A1_DIR}/systemd" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/activate_dlq_watchdog_stage2.sh" --confirm 2>&1) || EXIT_A1=$?

assert_equals "Stage 2 activation returns exit code 0" "0" "${EXIT_A1}"
assert_contains "Stage 2 success banner printed" "${OUT_A1}" "STAGE 2 ACTIVATION SUCCESSFUL"
assert "Stage 1 backup file created and preserved" "[ -f '${A1_DIR}/systemd/edclipse-dlq-watchdog.service.stage1.bak' ]"
assert "Stage 2 unit references EnvironmentFile" "grep -q 'EnvironmentFile=' '${A1_DIR}/systemd/edclipse-dlq-watchdog.service'"
assert "Stage 2 unit removes --no-alert flag" "! grep -q -- '--no-alert' '${A1_DIR}/systemd/edclipse-dlq-watchdog.service'"

# ------------------------------------------------------------------------------
# SECTION 6: STANDALONE ROLLBACK RUNNER TO STAGE 1
# ------------------------------------------------------------------------------
echo ""
echo "--- Section 6: Standalone Rollback to Stage 1 ---"

EXIT_R1=0
OUT_R1=$(PATH="${A1_DIR}/bin:${PATH}" APP_DIR="${A1_DIR}/app" SYSTEMD_DEST_DIR="${A1_DIR}/systemd" SKIP_USER_CHECK="true" bash "${REPO_ROOT}/scripts/rollback_dlq_watchdog_stage2.sh" --confirm 2>&1) || EXIT_R1=$?

assert_equals "Stage 2 rollback returns exit code 0" "0" "${EXIT_R1}"
assert_contains "Rollback success banner printed" "${OUT_R1}" "STAGE 2 ROLLBACK COMPLETED CLEANLY"
assert "Restored service unit contains --no-alert flag" "grep -q -- '--no-alert' '${A1_DIR}/systemd/edclipse-dlq-watchdog.service'"
assert "Restored service unit does NOT reference Stage 2 EnvironmentFile" "! grep -q 'EnvironmentFile=' '${A1_DIR}/systemd/edclipse-dlq-watchdog.service'"
assert "Stage 1 backup file cleaned up after successful rollback" "[ ! -f '${A1_DIR}/systemd/edclipse-dlq-watchdog.service.stage1.bak' ]"

echo ""
echo "=============================================================================="
echo "STAGE 2 FAULT INJECTION SUITE SUMMARY: ${PASSED} PASSED, ${FAILED} FAILED"
echo "=============================================================================="

if [ "${FAILED}" -gt 0 ]; then
  exit 1
fi
exit 0
