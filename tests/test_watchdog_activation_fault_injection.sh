#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — PRODUCTION WATCHDOG ACTIVATION FAULT-INJECTION TEST SUITE
# ==============================================================================
# Governance: Edclipse Master Rule 17 & Master Rule 18 (Directive 50A § 5)
# Target: Comprehensive behavioral integration test battery with mocked systemd,
#         sudo, Docker, filesystem, curl, node, and logs for activate_dlq_watchdog.sh.
#
# Vectors Covered:
# 1. Static Safety, User Guards & Checksum Pinning
# 2. Preflight Web Restarts & Telemetry Rejection (Fail-Closed)
# 3. Checksum Mismatch & Destination Conflict Rejection
# 4. Atomic Copy, Partial File Cleanup & Rollback Integrity
# 5. Timer Enable & Start Failure Tracking with Decoupled Safety
# 6. Scheduled-Pass Identity & Monotonic Timestamp Enforcement
# 7. Hermetic Log Slicing & Skew-Bounded Correlation
# 8. Signal Handling (SIGINT/SIGTERM) & Exit Status Preservation
# 9. Full End-to-End Scheduled Activation (Happy Path)
# ==============================================================================

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SCRIPT_UNDER_TEST="${REPO_ROOT}/scripts/activate_dlq_watchdog.sh"

PASS_COUNT=0
FAIL_COUNT=0

assert() {
  local desc="$1"
  local cond="$2"
  if eval "$cond"; then
    echo "  [PASS] ${desc}"
    PASS_COUNT=$((PASS_COUNT + 1))
  else
    echo "  [FAIL] ${desc}" >&2
    FAIL_COUNT=$((FAIL_COUNT + 1))
  fi
}

assert_equals() {
  local desc="$1"
  local expected="$2"
  local actual="$3"
  if [ "$expected" = "$actual" ]; then
    echo "  [PASS] $desc"
    PASS_COUNT=$((PASS_COUNT + 1))
  else
    echo "  [FAIL] $desc (Expected: '$expected', Actual: '$actual')" >&2
    FAIL_COUNT=$((FAIL_COUNT + 1))
  fi
}

assert_contains() {
  local desc="$1"
  local content="$2"
  local pattern="$3"
  if echo "$content" | grep -qE "$pattern"; then
    echo "  [PASS] ${desc}"
    PASS_COUNT=$((PASS_COUNT + 1))
  else
    echo "  [FAIL] ${desc} (Pattern '$pattern' not found in output)" >&2
    FAIL_COUNT=$((FAIL_COUNT + 1))
  fi
}

TEST_BASE_DIR=$(mktemp -d /tmp/watchdog_fi_test_XXXXXX)
chmod 0700 "${TEST_BASE_DIR}"

cleanup_test_base() {
  rm -rf "${TEST_BASE_DIR}" 2>/dev/null || true
}
trap cleanup_test_base EXIT

echo "=============================================================================="
echo "EDCLIPSE DLQ WATCHDOG ACTIVATION FAULT-INJECTION TEST BATTERY (DIRECTIVE 50A)"
echo "Test Workspace: ${TEST_BASE_DIR}"
echo "Script Under Test: ${SCRIPT_UNDER_TEST}"
echo "=============================================================================="

# ------------------------------------------------------------------------------
# HELPER: MOCK ENVIRONMENT SETUP
# ------------------------------------------------------------------------------
setup_mock_env() {
  local case_id="$1"
  local case_dir="${TEST_BASE_DIR}/${case_id}"
  mkdir -p "${case_dir}"/{bin,state,app/scripts/systemd,app/logs,systemd}

  local mock_bin="${case_dir}/bin"
  local mock_state="${case_dir}/state"
  local mock_app="${case_dir}/app"
  local mock_systemd="${case_dir}/systemd"

  # Copy authentic artifacts matching pinned SHA-256
  cp "${REPO_ROOT}/scripts/systemd/edclipse-dlq-watchdog.service" "${mock_app}/scripts/systemd/"
  cp "${REPO_ROOT}/scripts/systemd/edclipse-dlq-watchdog.timer" "${mock_app}/scripts/systemd/"
  cp "${REPO_ROOT}/scripts/dlq_watchdog.cjs" "${mock_app}/scripts/"
  cp "${REPO_ROOT}/scripts/verify_financial_integrity.cjs" "${mock_app}/scripts/"

  touch "${mock_app}/logs/dlq_watchdog.log"
  touch "${mock_app}/logs/dlq_worker.log"

  # Default state values
  echo "running" > "${mock_state}/docker_status"
  echo "0" > "${mock_state}/docker_restarts"
  echo "200" > "${mock_state}/curl_http_code"
  echo "0" > "${mock_state}/analyze_exit"
  echo "0" > "${mock_state}/fin_integrity_exit"

  # Existing edclipse-dlq.timer state (default healthy)
  echo "enabled" > "${mock_state}/edclipse-dlq.timer.enabled"
  echo "active" > "${mock_state}/edclipse-dlq.timer.active"
  echo "success" > "${mock_state}/edclipse-dlq.service.Result"
  echo "0" > "${mock_state}/edclipse-dlq.service.ExecMainStatus"

  # Watchdog unit initial state
  echo "disabled" > "${mock_state}/edclipse-dlq-watchdog.timer.enabled"
  echo "inactive" > "${mock_state}/edclipse-dlq-watchdog.timer.active"
  echo "inactive" > "${mock_state}/edclipse-dlq-watchdog.service.active"
  echo "success" > "${mock_state}/edclipse-dlq-watchdog.service.Result"
  echo "0" > "${mock_state}/edclipse-dlq-watchdog.service.ExecMainStatus"
  echo "0" > "${mock_state}/active_calls"

  local now_sec
  now_sec=$(date +%s)
  local p1_sec=$((now_sec + 2))
  local p2_sec=$((now_sec + 20))
  local p1_iso
  p1_iso=$(date -d "@${p1_sec}" -u +"%Y-%m-%dT%H:%M:%SZ")
  local p2_iso
  p2_iso=$(date -d "@${p2_sec}" -u +"%Y-%m-%dT%H:%M:%SZ")
  local p1_date
  p1_date=$(date -d "@${p1_sec}" -u +"%a %Y-%m-%d %H:%M:%S UTC")
  local p2_date
  p2_date=$(date -d "@${p2_sec}" -u +"%a %Y-%m-%d %H:%M:%S UTC")

  cat << EOF > "${mock_state}/pass1_log_slice"
=== EDCLIPSE DLQ WATCHDOG AUDIT [${p1_iso}] ===
[PASS] TIMER_STATUS: edclipse-dlq.timer active and enabled
[PASS] EXECUTION_RECENCY: Last execution within threshold
[PASS] WORKER_HEALTH: Exit code 0, Result success
[PASS] CONTAINER_CLEANUP: Zero residual containers
[PASS] QUARANTINED_JOBS: Zero quarantined records
[PASS] FINANCIAL_INTEGRITY: 10/10 assertions pass
Overall Health: HEALTHY
=== END DLQ WATCHDOG AUDIT ===
EOF

  cat << EOF > "${mock_state}/pass2_log_slice"
=== EDCLIPSE DLQ WATCHDOG AUDIT [${p2_iso}] ===
[PASS] TIMER_STATUS: edclipse-dlq.timer active and enabled
[PASS] EXECUTION_RECENCY: Last execution within threshold
[PASS] WORKER_HEALTH: Exit code 0, Result success
[PASS] CONTAINER_CLEANUP: Zero residual containers
[PASS] QUARANTINED_JOBS: Zero quarantined records
[PASS] FINANCIAL_INTEGRITY: 10/10 assertions pass
Overall Health: HEALTHY
=== END DLQ WATCHDOG AUDIT ===
EOF

  echo "" > "${mock_state}/pre_activation_inv"
  echo "inv-pass-1-fresh" > "${mock_state}/pass1_inv"
  echo "inv-pass-2-fresh" > "${mock_state}/pass2_inv"
  echo "${p1_date}" > "${mock_state}/pass1_start"
  echo "${p2_date}" > "${mock_state}/pass2_start"
  echo "${p1_date}" > "${mock_state}/pass1_exit"
  echo "${p2_date}" > "${mock_state}/pass2_exit"

  # Mock binaries
  cat << EOF > "${mock_bin}/sudo"
#!/usr/bin/env bash
if [ "\$1" = "-v" ]; then exit 0; fi
if [ "\$1" = "chown" ]; then exit 0; fi

state_dir="${mock_state}"

if [ "\$1" = "rm" ] && [ -f "\${state_dir}/fail_rm_tmp" ]; then
  for arg in "\$@"; do
    if [[ "\$arg" == *".tmp"* ]]; then
      exit 1
    fi
  done
fi

if [ "\$1" = "mv" ]; then
  /bin/mv "\$2" "\$3"
  ret=\$?
  if [ -f "\${state_dir}/interrupt_after_service_rename" ] && [[ "\$3" == *"edclipse-dlq-watchdog.service" ]]; then
    rm -f "\${state_dir}/interrupt_after_service_rename"
    kill -INT \$PPID 2>/dev/null || true
    exit 130
  fi
  if [ -f "\${state_dir}/interrupt_after_timer_rename" ] && [[ "\$3" == *"edclipse-dlq-watchdog.timer" ]]; then
    rm -f "\${state_dir}/interrupt_after_timer_rename"
    kill -INT \$PPID 2>/dev/null || true
    exit 130
  fi
  exit \$ret
fi

exec "\$@"
EOF
  chmod +x "${mock_bin}/sudo"

  cat << EOF > "${mock_bin}/docker"
#!/usr/bin/env bash
if [ "\$1" = "inspect" ]; then
  fmt=""
  while [ \$# -gt 0 ]; do
    if [ "\$1" = "--format" ]; then
      fmt="\$2"
      shift 2
    else
      shift
    fi
  done
  if [ "\${fmt}" = '{{.State.Status}}' ]; then
    cat "${mock_state}/docker_status" 2>/dev/null || echo "running"
    exit 0
  elif [ "\${fmt}" = '{{.RestartCount}}' ]; then
    cat "${mock_state}/docker_restarts" 2>/dev/null || echo "0"
    exit 0
  fi
fi
exit 0
EOF
  chmod +x "${mock_bin}/docker"

  cat << EOF > "${mock_bin}/curl"
#!/usr/bin/env bash
cat "${mock_state}/curl_http_code" 2>/dev/null || echo "200"
exit 0
EOF
  chmod +x "${mock_bin}/curl"

  cat << EOF > "${mock_bin}/systemd-analyze"
#!/usr/bin/env bash
code=\$(cat "${mock_state}/analyze_exit" 2>/dev/null || echo "0")
exit "\${code}"
EOF
  chmod +x "${mock_bin}/systemd-analyze"

  cat << EOF > "${mock_bin}/node"
#!/usr/bin/env bash
for arg in "\$@"; do
  if [[ "\$arg" == *"verify_financial_integrity.cjs"* ]]; then
    code=\$(cat "${mock_state}/fin_integrity_exit" 2>/dev/null || echo "0")
    exit "\${code}"
  fi
done
exec /usr/bin/node "\$@"
EOF
  chmod +x "${mock_bin}/node"

  cat << EOF > "${mock_bin}/systemctl"
#!/usr/bin/env bash
cmd="\$1"
shift || true
state_dir="${mock_state}"
app_dir="${mock_app}"

case "\$cmd" in
  is-enabled)
    unit="\$1"
    state=\$(cat "\${state_dir}/\${unit}.enabled" 2>/dev/null || echo "disabled")
    echo "\$state"
    [ "\$state" = "enabled" ] && exit 0 || exit 1
    ;;
  is-active)
    unit="\$1"
    state=\$(cat "\${state_dir}/\${unit}.active" 2>/dev/null || echo "inactive")
    echo "\$state"
    [ "\$state" = "active" ] && exit 0 || exit 3
    ;;
  show)
    unit="\$1"
    prop=""
    while [ \$# -gt 0 ]; do
      if [ "\$1" = "-p" ]; then prop="\$2"; shift 2; else shift; fi
    done
    val_file="\${state_dir}/\${unit}.\${prop}"
    if [ -f "\$val_file" ]; then
      cat "\$val_file"
      exit 0
    fi
    case "\$prop" in
      Result) echo "success" ;;
      ExecMainStatus) echo "0" ;;
      ActiveState)
        if [ -f "\${state_dir}/custom_active_state" ]; then
          cat "\${state_dir}/custom_active_state"
          exit 0
        fi
        calls=\$(cat "\${state_dir}/active_calls" 2>/dev/null || echo "0")
        calls=\$((calls + 1))
        echo "\$calls" > "\${state_dir}/active_calls"
        if [ "\$calls" -eq 1 ]; then
          if [ -f "\${state_dir}/pass1_log_slice" ]; then
            cat "\${state_dir}/pass1_log_slice" >> "\${app_dir}/logs/dlq_watchdog.log"
          fi
          echo "activating"
        elif [ "\$calls" -eq 2 ]; then
          echo "inactive"
        elif [ "\$calls" -eq 3 ]; then
          if [ -f "\${state_dir}/pass2_log_slice" ]; then
            cat "\${state_dir}/pass2_log_slice" >> "\${app_dir}/logs/dlq_watchdog.log"
          fi
          echo "activating"
        else
          echo "inactive"
        fi
        ;;
      InvocationID)
        calls=\$(cat "\${state_dir}/active_calls" 2>/dev/null || echo "0")
        if [ "\$calls" -eq 0 ]; then
          cat "\${state_dir}/pre_activation_inv" 2>/dev/null || echo ""
        elif [ "\$calls" -le 2 ]; then
          cat "\${state_dir}/pass1_inv" 2>/dev/null || echo "inv-pass-1-default"
        else
          cat "\${state_dir}/pass2_inv" 2>/dev/null || echo "inv-pass-2-default"
        fi
        ;;
      ExecMainStartTimestamp)
        calls=\$(cat "\${state_dir}/active_calls" 2>/dev/null || echo "0")
        if [ "\$calls" -le 2 ]; then
          cat "\${state_dir}/pass1_start" 2>/dev/null || date -u +"%a %Y-%m-%d %H:%M:%S UTC"
        else
          cat "\${state_dir}/pass2_start" 2>/dev/null || date -u +"%a %Y-%m-%d %H:%M:%S UTC"
        fi
        ;;
      ExecMainExitTimestamp)
        calls=\$(cat "\${state_dir}/active_calls" 2>/dev/null || echo "0")
        if [ "\$calls" -le 2 ]; then
          cat "\${state_dir}/pass1_exit" 2>/dev/null || date -u +"%a %Y-%m-%d %H:%M:%S UTC"
        else
          cat "\${state_dir}/pass2_exit" 2>/dev/null || date -u +"%a %Y-%m-%d %H:%M:%S UTC"
        fi
        ;;
      *) echo "" ;;
    esac
    exit 0
    ;;
  enable)
    unit="\$1"
    if [ -f "\${state_dir}/fail_enable" ]; then exit 1; fi
    echo "enabled" > "\${state_dir}/\${unit}.enabled"
    exit 0
    ;;
  disable)
    unit="\$1"
    if [ -f "\${state_dir}/fail_disable" ]; then exit 1; fi
    echo "disabled" > "\${state_dir}/\${unit}.enabled"
    exit 0
    ;;
  start)
    unit="\$1"
    if [ -f "\${state_dir}/fail_start" ]; then exit 1; fi
    echo "active" > "\${state_dir}/\${unit}.active"
    exit 0
    ;;
  stop)
    unit="\$1"
    if [ -f "\${state_dir}/fail_stop" ] || [ -f "\${state_dir}/fail_stop_\${unit}" ]; then exit 1; fi
    echo "inactive" > "\${state_dir}/\${unit}.active"
    exit 0
    ;;
  daemon-reload)
    if [ -f "\${state_dir}/fail_daemon_reload" ]; then exit 1; fi
    touch "\${state_dir}/daemon_reloaded"
    exit 0
    ;;
  list-timers)
    echo "Fri 2026-11-06 05:00:00 CET 10min left n/a n/a edclipse-dlq-watchdog.timer edclipse-dlq-watchdog.service"
    exit 0
    ;;
  *)
    exit 0
    ;;
esac
EOF
  chmod +x "${mock_bin}/systemctl"

  echo "${case_dir}"
}

# ------------------------------------------------------------------------------
# SECTION 1: STATIC SAFETY, USER GUARDS & CHECKSUM PINNING
# ------------------------------------------------------------------------------
echo ""
echo "--- Section 1: Static Safety & User Guard Assertions ---"

# Test 1.1: Missing --confirm interlock
OUT_CONFIRM=$(bash "${SCRIPT_UNDER_TEST}" 2>&1 || true)
assert_contains "Missing --confirm interlock fails execution" "${OUT_CONFIRM}" "must pass --confirm"

# Test 1.2: Check user guards
assert "Non-root guard present in script" "grep -q 'id -u.*-eq 0' '${SCRIPT_UNDER_TEST}'"
assert "User edclipse guard present in script" "grep -q 'id -un.*!=.*edclipse' '${SCRIPT_UNDER_TEST}'"
assert "Early sudo validation with sudo -v" "grep -q 'sudo -v' '${SCRIPT_UNDER_TEST}'"

# Test 1.3: Checksum pinning in script
assert "Service template SHA-256 pinned" "grep -q 'EXPECTED_SERVICE_SHA=\"3aa39cdfb849fe368dd4418b73a693076ab52ba02f1a1f6c82ff15bb23965197\"' '${SCRIPT_UNDER_TEST}'"
assert "Timer template SHA-256 pinned" "grep -q 'EXPECTED_TIMER_SHA=\"c5164c2630c7313cea2343870e87d1b8c96a963368259fa6e9041c57d7292ee1\"' '${SCRIPT_UNDER_TEST}'"
assert "Watchdog script SHA-256 pinned" "grep -q 'EXPECTED_WATCHDOG_SHA=\"4ba393f9f7b628a63df9df643b4a7b029f535c754254ba574cea2601335b8648\"' '${SCRIPT_UNDER_TEST}'"
assert "Financial integrity script SHA-256 pinned" "grep -q 'EXPECTED_FIN_INTEGRITY_SHA=\"7d39a64ed318afc2d0e376a18e85b62639daaf7de982a430875f0d8ad1180712\"' '${SCRIPT_UNDER_TEST}'"

# Test 1.4: Strict --no-alert enforcement
assert "Service template --no-alert flag enforcement" "grep -F -q 'dlq_watchdog.cjs --no-alert' '${SCRIPT_UNDER_TEST}'"

# Test 1.5: Deterministic rollback trap
assert "Rollback trap registered on EXIT INT TERM" "grep -q 'trap rollback EXIT' '${SCRIPT_UNDER_TEST}' && grep -q 'trap .*INT' '${SCRIPT_UNDER_TEST}' && grep -q 'trap .*TERM' '${SCRIPT_UNDER_TEST}'"

# ------------------------------------------------------------------------------
# SECTION 2: PREFLIGHT GATE ENFORCEMENT (FAIL-CLOSED) (Directive 50A § 4)
# ------------------------------------------------------------------------------
echo ""
echo "--- Section 2: Preflight Gate Enforcement (Directive 50A § 4) ---"

# Test 2.1: Non-zero web container restart count fails closed
V1_DIR=$(setup_mock_env "v1_restart")
echo "2" > "${V1_DIR}/state/docker_restarts"
EXIT_V1=0
OUT_V1=$(PATH="${V1_DIR}/bin:${PATH}" APP_DIR="${V1_DIR}/app" SYSTEMD_DEST_DIR="${V1_DIR}/systemd" SKIP_USER_CHECK="true" bash "${SCRIPT_UNDER_TEST}" --confirm 2>&1) || EXIT_V1=$?
assert_equals "Non-zero web restart count exits non-zero" "1" "${EXIT_V1}"
assert_contains "Non-zero web restart count fails closed with error message" "${OUT_V1}" "unexpected or invalid restart count"
assert "No watchdog service file installed on restart count rejection" "[ ! -f '${V1_DIR}/systemd/edclipse-dlq-watchdog.service' ]"

# Test 2.2: Web container status != running fails closed
V2_DIR=$(setup_mock_env "v1_status")
echo "exited" > "${V2_DIR}/state/docker_status"
EXIT_V2=0
OUT_V2=$(PATH="${V2_DIR}/bin:${PATH}" APP_DIR="${V2_DIR}/app" SYSTEMD_DEST_DIR="${V2_DIR}/systemd" SKIP_USER_CHECK="true" bash "${SCRIPT_UNDER_TEST}" --confirm 2>&1) || EXIT_V2=$?
assert_equals "Non-running web container state exits non-zero" "1" "${EXIT_V2}"
assert_contains "Non-running web container error message reported" "${OUT_V2}" "edclipse_web is NOT running"
assert "No watchdog timer file installed on non-running state rejection" "[ ! -f '${V2_DIR}/systemd/edclipse-dlq-watchdog.timer' ]"

# Test 2.3: Public HTTP endpoint failure (500) fails closed
V3_DIR=$(setup_mock_env "v1_http")
echo "500" > "${V3_DIR}/state/curl_http_code"
EXIT_V3=0
OUT_V3=$(PATH="${V3_DIR}/bin:${PATH}" APP_DIR="${V3_DIR}/app" SYSTEMD_DEST_DIR="${V3_DIR}/systemd" SKIP_USER_CHECK="true" bash "${SCRIPT_UNDER_TEST}" --confirm 2>&1) || EXIT_V3=$?
assert_equals "HTTP 500 endpoint returns non-zero" "1" "${EXIT_V3}"
assert_contains "HTTP 500 error logged explicitly" "${OUT_V3}" "returned 500 \(expected 200\)"

# Test 2.4: Pre-activation financial integrity failure fails closed
V4_DIR=$(setup_mock_env "v1_fin")
echo "1" > "${V4_DIR}/state/fin_integrity_exit"
EXIT_V4=0
OUT_V4=$(PATH="${V4_DIR}/bin:${PATH}" APP_DIR="${V4_DIR}/app" SYSTEMD_DEST_DIR="${V4_DIR}/systemd" SKIP_USER_CHECK="true" bash "${SCRIPT_UNDER_TEST}" --confirm 2>&1) || EXIT_V4=$?
assert_equals "Pre-activation financial failure exits non-zero" "1" "${EXIT_V4}"
assert_contains "Financial integrity error logged explicitly" "${OUT_V4}" "Pre-activation financial integrity verification failed"

# ------------------------------------------------------------------------------
# SECTION 3: CHECKSUM MISMATCH & DESTINATION CONFLICT REJECTION
# ------------------------------------------------------------------------------
echo ""
echo "--- Section 3: Checksum & Destination Conflict Rejection ---"

# Test 3.1: Tampered service file checksum fails closed
V5_DIR=$(setup_mock_env "v2_tamper")
echo "# TAMPERED" >> "${V5_DIR}/app/scripts/systemd/edclipse-dlq-watchdog.service"
EXIT_V5=0
OUT_V5=$(PATH="${V5_DIR}/bin:${PATH}" APP_DIR="${V5_DIR}/app" SYSTEMD_DEST_DIR="${V5_DIR}/systemd" SKIP_USER_CHECK="true" bash "${SCRIPT_UNDER_TEST}" --confirm 2>&1) || EXIT_V5=$?
assert_equals "Tampered service template exits non-zero" "1" "${EXIT_V5}"
assert_contains "Service template SHA-256 mismatch detected" "${OUT_V5}" "Service template SHA-256 mismatch"

# Test 3.2: Pre-existing unit in destination directory is NEVER overwritten
V6_DIR=$(setup_mock_env "v2_conflict")
echo "PRE-EXISTING-CUSTOM-CONTENT" > "${V6_DIR}/systemd/edclipse-dlq-watchdog.service"
EXIT_V6=0
OUT_V6=$(PATH="${V6_DIR}/bin:${PATH}" APP_DIR="${V6_DIR}/app" SYSTEMD_DEST_DIR="${V6_DIR}/systemd" SKIP_USER_CHECK="true" bash "${SCRIPT_UNDER_TEST}" --confirm 2>&1) || EXIT_V6=$?
assert_equals "Destination conflict exits non-zero" "1" "${EXIT_V6}"
assert_contains "Destination conflict error message logged" "${OUT_V6}" "Conflicting units already exist"
assert "Pre-existing unit in destination is NOT overwritten" "[ \"\$(cat '${V6_DIR}/systemd/edclipse-dlq-watchdog.service')\" = 'PRE-EXISTING-CUSTOM-CONTENT' ]"

# ------------------------------------------------------------------------------
# SECTION 4: ATOMIC COPY, PARTIAL COPY & ROLLBACK INTEGRITY (Directive 50A & 50B)
# ------------------------------------------------------------------------------
echo ""
echo "--- Section 4: Atomic Copy & Rollback Integrity ---"

# Test 4.1: Pre-existing timer unit is NEVER deleted during rollback
V7_DIR=$(setup_mock_env "v3_preserve_preexisting_timer")
echo "EXISTING-TIMER-NEVER-DELETE" > "${V7_DIR}/systemd/edclipse-dlq-watchdog.timer"
EXIT_V7=0
OUT_V7=$(PATH="${V7_DIR}/bin:${PATH}" APP_DIR="${V7_DIR}/app" SYSTEMD_DEST_DIR="${V7_DIR}/systemd" SKIP_USER_CHECK="true" bash "${SCRIPT_UNDER_TEST}" --confirm 2>&1) || EXIT_V7=$?
assert_equals "Timer conflict aborts cleanly" "1" "${EXIT_V7}"
assert "Pre-existing timer unit preserved during rollback" "[ -f '${V7_DIR}/systemd/edclipse-dlq-watchdog.timer' ]"
assert "Pre-existing timer content preserved intact" "[ \"\$(cat '${V7_DIR}/systemd/edclipse-dlq-watchdog.timer')\" = 'EXISTING-TIMER-NEVER-DELETE' ]"

# Test 4.2: Pre-existing service unit is NEVER deleted during rollback (Directive 50B § 3)
V7B_DIR=$(setup_mock_env "v3_preserve_preexisting_service")
echo "EXISTING-SERVICE-NEVER-DELETE" > "${V7B_DIR}/systemd/edclipse-dlq-watchdog.service"
EXIT_V7B=0
OUT_V7B=$(PATH="${V7B_DIR}/bin:${PATH}" APP_DIR="${V7B_DIR}/app" SYSTEMD_DEST_DIR="${V7B_DIR}/systemd" SKIP_USER_CHECK="true" bash "${SCRIPT_UNDER_TEST}" --confirm 2>&1) || EXIT_V7B=$?
assert_equals "Service conflict aborts cleanly" "1" "${EXIT_V7B}"
assert "Pre-existing service unit preserved during rollback" "[ -f '${V7B_DIR}/systemd/edclipse-dlq-watchdog.service' ]"
assert "Pre-existing service content preserved intact" "[ \"\$(cat '${V7B_DIR}/systemd/edclipse-dlq-watchdog.service')\" = 'EXISTING-SERVICE-NEVER-DELETE' ]"

# Test 4.3: Interruption immediately after service-file rename (Directive 50B § 1 & § 5)
V_INT_SVC=$(setup_mock_env "v3_int_service_rename")
touch "${V_INT_SVC}/state/interrupt_after_service_rename"
EXIT_INT_SVC=0
OUT_INT_SVC=$(PATH="${V_INT_SVC}/bin:${PATH}" APP_DIR="${V_INT_SVC}/app" SYSTEMD_DEST_DIR="${V_INT_SVC}/systemd" SKIP_USER_CHECK="true" bash "${SCRIPT_UNDER_TEST}" --confirm 2>&1) || EXIT_INT_SVC=$?
assert_equals "Interruption after service rename exits 130" "130" "${EXIT_INT_SVC}"
assert "Service unit uninstalled after interrupted service rename" "[ ! -f '${V_INT_SVC}/systemd/edclipse-dlq-watchdog.service' ]"
assert "Service tmp file cleaned up after interrupted service rename" "[ ! -f '${V_INT_SVC}/systemd/edclipse-dlq-watchdog.service.tmp' ]"
assert "Timer unit was never created on interrupted service rename" "[ ! -f '${V_INT_SVC}/systemd/edclipse-dlq-watchdog.timer' ]"

# Test 4.4: Interruption immediately after timer-file rename (Directive 50B § 1 & § 5)
V_INT_TMR=$(setup_mock_env "v3_int_timer_rename")
touch "${V_INT_TMR}/state/interrupt_after_timer_rename"
EXIT_INT_TMR=0
OUT_INT_TMR=$(PATH="${V_INT_TMR}/bin:${PATH}" APP_DIR="${V_INT_TMR}/app" SYSTEMD_DEST_DIR="${V_INT_TMR}/systemd" SKIP_USER_CHECK="true" bash "${SCRIPT_UNDER_TEST}" --confirm 2>&1) || EXIT_INT_TMR=$?
assert_equals "Interruption after timer rename exits 130" "130" "${EXIT_INT_TMR}"
assert "Service unit uninstalled after interrupted timer rename" "[ ! -f '${V_INT_TMR}/systemd/edclipse-dlq-watchdog.service' ]"
assert "Timer unit uninstalled after interrupted timer rename" "[ ! -f '${V_INT_TMR}/systemd/edclipse-dlq-watchdog.timer' ]"

# Test 4.5: Failure to stop watchdog service during rollback (Directive 50B § 4 & § 5)
V_FAIL_SVC_STOP=$(setup_mock_env "v3_fail_service_stop")
touch "${V_FAIL_SVC_STOP}/state/fail_stop_edclipse-dlq-watchdog.service"
touch "${V_FAIL_SVC_STOP}/state/fail_enable"
EXIT_FAIL_SVC_STOP=0
OUT_FAIL_SVC_STOP=$(PATH="${V_FAIL_SVC_STOP}/bin:${PATH}" APP_DIR="${V_FAIL_SVC_STOP}/app" SYSTEMD_DEST_DIR="${V_FAIL_SVC_STOP}/systemd" SKIP_USER_CHECK="true" bash "${SCRIPT_UNDER_TEST}" --confirm 2>&1) || EXIT_FAIL_SVC_STOP=$?
assert_equals "Service stop failure exits non-zero" "1" "${EXIT_FAIL_SVC_STOP}"
assert_contains "Failure to stop watchdog service is reported" "${OUT_FAIL_SVC_STOP}" "WARNING: Failed to stop edclipse-dlq-watchdog.service"
assert_contains "Rollback failures counted on service stop error" "${OUT_FAIL_SVC_STOP}" "CRITICAL: Rollback encountered [0-9]+ errors"

# Test 4.6: Failure to remove temporary files during rollback (Directive 50B § 4 & § 5)
V_FAIL_RM_TMP=$(setup_mock_env "v3_fail_rm_tmp")
touch "${V_FAIL_RM_TMP}/systemd/edclipse-dlq-watchdog.service.tmp"
touch "${V_FAIL_RM_TMP}/state/fail_rm_tmp"
echo "500" > "${V_FAIL_RM_TMP}/state/curl_http_code"
EXIT_FAIL_RM_TMP=0
OUT_FAIL_RM_TMP=$(PATH="${V_FAIL_RM_TMP}/bin:${PATH}" APP_DIR="${V_FAIL_RM_TMP}/app" SYSTEMD_DEST_DIR="${V_FAIL_RM_TMP}/systemd" SKIP_USER_CHECK="true" bash "${SCRIPT_UNDER_TEST}" --confirm 2>&1) || EXIT_FAIL_RM_TMP=$?
assert_equals "Failure to remove temporary files exits non-zero" "1" "${EXIT_FAIL_RM_TMP}"
assert_contains "Failure to remove temporary files is reported" "${OUT_FAIL_RM_TMP}" "WARNING: Failed to remove temporary file"
assert_contains "Rollback failures counted on temporary file removal error" "${OUT_FAIL_RM_TMP}" "CRITICAL: Rollback encountered [0-9]+ errors"

# Test 4.7: Partial / temporary unit files are deterministically cleaned up on rollback
V8_DIR=$(setup_mock_env "v3_tmp_cleanup")
touch "${V8_DIR}/systemd/edclipse-dlq-watchdog.service.tmp"
touch "${V8_DIR}/systemd/edclipse-dlq-watchdog.timer.tmp"
echo "500" > "${V8_DIR}/state/curl_http_code"
EXIT_V8=0
OUT_V8=$(PATH="${V8_DIR}/bin:${PATH}" APP_DIR="${V8_DIR}/app" SYSTEMD_DEST_DIR="${V8_DIR}/systemd" SKIP_USER_CHECK="true" bash "${SCRIPT_UNDER_TEST}" --confirm 2>&1) || EXIT_V8=$?
assert "Partial .tmp files cleaned up during rollback" "[ ! -f '${V8_DIR}/systemd/edclipse-dlq-watchdog.service.tmp' ] && [ ! -f '${V8_DIR}/systemd/edclipse-dlq-watchdog.timer.tmp' ]"

# Test 4.8: Rollback failure reporting when rollback step fails
V9_DIR=$(setup_mock_env "v3_rollback_failure")
touch "${V9_DIR}/state/fail_disable"
touch "${V9_DIR}/state/fail_start"
EXIT_V9=0
OUT_V9=$(PATH="${V9_DIR}/bin:${PATH}" APP_DIR="${V9_DIR}/app" SYSTEMD_DEST_DIR="${V9_DIR}/systemd" SKIP_USER_CHECK="true" bash "${SCRIPT_UNDER_TEST}" --confirm 2>&1) || EXIT_V9=$?
assert_equals "Start failure triggers rollback" "1" "${EXIT_V9}"
assert_contains "Rollback failure is explicitly reported" "${OUT_V9}" "CRITICAL: Rollback encountered [0-9]+ errors"

# ------------------------------------------------------------------------------
# SECTION 5: TIMER ENABLE & START FAILURE TRACKING
# ------------------------------------------------------------------------------
echo ""
echo "--- Section 5: Timer Enable & Start Failure Tracking ---"

# Test 5.1: Failure during systemctl enable triggers rollback and uninstalls units
V10_DIR=$(setup_mock_env "v4_fail_enable")
touch "${V10_DIR}/state/fail_enable"
EXIT_V10=0
OUT_V10=$(PATH="${V10_DIR}/bin:${PATH}" APP_DIR="${V10_DIR}/app" SYSTEMD_DEST_DIR="${V10_DIR}/systemd" SKIP_USER_CHECK="true" bash "${SCRIPT_UNDER_TEST}" --confirm 2>&1) || EXIT_V10=$?
assert_equals "Enable failure exits non-zero" "1" "${EXIT_V10}"
assert "Rollback removed installed service unit after enable failure" "[ ! -f '${V10_DIR}/systemd/edclipse-dlq-watchdog.service' ]"
assert "Rollback removed installed timer unit after enable failure" "[ ! -f '${V10_DIR}/systemd/edclipse-dlq-watchdog.timer' ]"
assert "Systemd daemon reload executed during rollback" "[ -f '${V10_DIR}/state/daemon_reloaded' ]"

# Test 5.2: Failure during systemctl start triggers rollback and disables timer
V11_DIR=$(setup_mock_env "v4_fail_start")
touch "${V11_DIR}/state/fail_start"
EXIT_V11=0
OUT_V11=$(PATH="${V11_DIR}/bin:${PATH}" APP_DIR="${V11_DIR}/app" SYSTEMD_DEST_DIR="${V11_DIR}/systemd" SKIP_USER_CHECK="true" bash "${SCRIPT_UNDER_TEST}" --confirm 2>&1) || EXIT_V11=$?
assert_equals "Start failure exits non-zero" "1" "${EXIT_V11}"
assert "Timer disabled during rollback after start failure" "[ \"\$(cat '${V11_DIR}/state/edclipse-dlq-watchdog.timer.enabled')\" = 'disabled' ]"
assert "Service unit removed after start failure rollback" "[ ! -f '${V11_DIR}/systemd/edclipse-dlq-watchdog.service' ]"

# ------------------------------------------------------------------------------
# SECTION 6: SCHEDULED-PASS IDENTITY & TIMESTAMP MONOTONICITY (Directive 50A § 2)
# ------------------------------------------------------------------------------
echo ""
echo "--- Section 6: Scheduled-Pass Identity & Monotonic Timestamps ---"

# Test 6.1: Empty Pass 1 InvocationID fails closed
V12_DIR=$(setup_mock_env "v5_empty_inv")
echo "" > "${V12_DIR}/state/pass1_inv"
EXIT_V12=0
OUT_V12=$(PATH="${V12_DIR}/bin:${PATH}" APP_DIR="${V12_DIR}/app" SYSTEMD_DEST_DIR="${V12_DIR}/systemd" SKIP_USER_CHECK="true" SCHEDULE_TIMEOUT="5" bash "${SCRIPT_UNDER_TEST}" --confirm 2>&1) || EXIT_V12=$?
assert_equals "Empty InvocationID exits non-zero" "1" "${EXIT_V12}"
assert_contains "Empty InvocationID error message logged" "${OUT_V12}" "Pass 1 InvocationID is empty or missing"

# Test 6.2: Pass 1 InvocationID matches stale pre-activation InvocationID
V13_DIR=$(setup_mock_env "v5_stale_inv")
echo "inv-stale-match" > "${V13_DIR}/state/pre_activation_inv"
echo "inv-stale-match" > "${V13_DIR}/state/pass1_inv"
EXIT_V13=0
OUT_V13=$(PATH="${V13_DIR}/bin:${PATH}" APP_DIR="${V13_DIR}/app" SYSTEMD_DEST_DIR="${V13_DIR}/systemd" SKIP_USER_CHECK="true" SCHEDULE_TIMEOUT="5" bash "${SCRIPT_UNDER_TEST}" --confirm 2>&1) || EXIT_V13=$?
assert_equals "Stale pre-activation InvocationID exits non-zero" "1" "${EXIT_V13}"
assert_contains "Stale InvocationID error message logged" "${OUT_V13}" "matches stale pre-activation invocation"

# Test 6.3: Pass 1 Start timestamp predates activation start
V14_DIR=$(setup_mock_env "v5_predated_start")
echo "Fri 2020-01-01 00:00:00 UTC" > "${V14_DIR}/state/pass1_start"
EXIT_V14=0
OUT_V14=$(PATH="${V14_DIR}/bin:${PATH}" APP_DIR="${V14_DIR}/app" SYSTEMD_DEST_DIR="${V14_DIR}/systemd" SKIP_USER_CHECK="true" SCHEDULE_TIMEOUT="5" bash "${SCRIPT_UNDER_TEST}" --confirm 2>&1) || EXIT_V14=$?
assert_equals "Predated start timestamp exits non-zero" "1" "${EXIT_V14}"
assert_contains "Predated timestamp error message logged" "${OUT_V14}" "predates activation start"

# Test 6.4: Pass 2 InvocationID is identical to Pass 1 (duplicate invocation)
V14B_DIR=$(setup_mock_env "v5_dup_inv")
echo "inv-duplicate-both-passes" > "${V14B_DIR}/state/pass1_inv"
echo "inv-duplicate-both-passes" > "${V14B_DIR}/state/pass2_inv"
EXIT_V14B=0
OUT_V14B=$(PATH="${V14B_DIR}/bin:${PATH}" APP_DIR="${V14B_DIR}/app" SYSTEMD_DEST_DIR="${V14B_DIR}/systemd" SKIP_USER_CHECK="true" SCHEDULE_TIMEOUT="5" bash "${SCRIPT_UNDER_TEST}" --confirm 2>&1) || EXIT_V14B=$?
assert_equals "Duplicate Pass 2 InvocationID exits non-zero" "1" "${EXIT_V14B}"
assert_contains "Duplicate InvocationID error message logged" "${OUT_V14B}" "is identical to Pass 1"

# Test 6.5: Pass 2 start timestamp is not newer than Pass 1 (non-monotonic)
V14C_DIR=$(setup_mock_env "v5_non_monotonic")
PASS1_TS=$(cat "${V14C_DIR}/state/pass1_start")
echo "${PASS1_TS}" > "${V14C_DIR}/state/pass2_start"
EXIT_V14C=0
OUT_V14C=$(PATH="${V14C_DIR}/bin:${PATH}" APP_DIR="${V14C_DIR}/app" SYSTEMD_DEST_DIR="${V14C_DIR}/systemd" SKIP_USER_CHECK="true" SCHEDULE_TIMEOUT="5" bash "${SCRIPT_UNDER_TEST}" --confirm 2>&1) || EXIT_V14C=$?
assert_equals "Non-monotonic Pass 2 timestamp exits non-zero" "1" "${EXIT_V14C}"
assert_contains "Non-monotonic error message logged" "${OUT_V14C}" "not strictly newer than Pass 1"

# ------------------------------------------------------------------------------
# SECTION 7: LOG SLICING & CORRELATION VERIFICATION (Directive 50A § 3)
# ------------------------------------------------------------------------------
echo ""
echo "--- Section 7: Log Slicing & Dimension Verification ---"

# Test 7.1: Log slice audit timestamp skew too large (> 15s)
V15_DIR=$(setup_mock_env "v6_large_skew")
cat << EOF > "${V15_DIR}/state/pass1_log_slice"
=== EDCLIPSE DLQ WATCHDOG AUDIT [2026-11-06T00:00:00Z] ===
[PASS] TIMER_STATUS: edclipse-dlq.timer active and enabled
[PASS] EXECUTION_RECENCY: Last execution within threshold
[PASS] WORKER_HEALTH: Exit code 0, Result success
[PASS] CONTAINER_CLEANUP: Zero residual containers
[PASS] QUARANTINED_JOBS: Zero quarantined records
[PASS] FINANCIAL_INTEGRITY: 10/10 assertions pass
Overall Health: HEALTHY
=== END DLQ WATCHDOG AUDIT ===
EOF
EXIT_V15=0
OUT_V15=$(PATH="${V15_DIR}/bin:${PATH}" APP_DIR="${V15_DIR}/app" SYSTEMD_DEST_DIR="${V15_DIR}/systemd" SKIP_USER_CHECK="true" SCHEDULE_TIMEOUT="5" bash "${SCRIPT_UNDER_TEST}" --confirm 2>&1) || EXIT_V15=$?
assert_equals "Large log timestamp skew exits non-zero" "1" "${EXIT_V15}"
assert_contains "Timestamp skew error reported explicitly" "${OUT_V15}" "timestamp skew too large"

# Test 7.2: Log slice missing one of 6 health dimensions fails closed
V16_DIR=$(setup_mock_env "v6_missing_dimension")
v16_now=$(date +%s)
v16_iso=$(date -d "@$((v16_now + 2))" -u +"%Y-%m-%dT%H:%M:%SZ")
cat << EOF > "${V16_DIR}/state/pass1_log_slice"
=== EDCLIPSE DLQ WATCHDOG AUDIT [${v16_iso}] ===
[PASS] TIMER_STATUS: edclipse-dlq.timer active and enabled
[PASS] EXECUTION_RECENCY: Last execution within threshold
[PASS] WORKER_HEALTH: Exit code 0, Result success
[PASS] CONTAINER_CLEANUP: Zero residual containers
[PASS] FINANCIAL_INTEGRITY: 10/10 assertions pass
Overall Health: HEALTHY
=== END DLQ WATCHDOG AUDIT ===
EOF
EXIT_V16=0
OUT_V16=$(PATH="${V16_DIR}/bin:${PATH}" APP_DIR="${V16_DIR}/app" SYSTEMD_DEST_DIR="${V16_DIR}/systemd" SKIP_USER_CHECK="true" SCHEDULE_TIMEOUT="5" bash "${SCRIPT_UNDER_TEST}" --confirm 2>&1) || EXIT_V16=$?
assert_equals "Missing health dimension exits non-zero" "1" "${EXIT_V16}"
assert_contains "Missing dimension error reported explicitly (QUARANTINED_JOBS)" "${OUT_V16}" "missing \[PASS\] for dimension QUARANTINED_JOBS"

# Test 7.3: Pass 2 audit timestamp is duplicate of Pass 1
V16B_DIR=$(setup_mock_env "v6_dup_log_ts")
# Overwrite pass2_log_slice with exact pass1_log_slice
cp "${V16B_DIR}/state/pass1_log_slice" "${V16B_DIR}/state/pass2_log_slice"
EXIT_V16B=0
OUT_V16B=$(PATH="${V16B_DIR}/bin:${PATH}" APP_DIR="${V16B_DIR}/app" SYSTEMD_DEST_DIR="${V16B_DIR}/systemd" SKIP_USER_CHECK="true" SCHEDULE_TIMEOUT="5" bash "${SCRIPT_UNDER_TEST}" --confirm 2>&1) || EXIT_V16B=$?
assert_equals "Duplicate audit timestamp on Pass 2 exits non-zero" "1" "${EXIT_V16B}"
assert_contains "Duplicate audit timestamp error reported" "${OUT_V16B}" "Pass 2 audit timestamp is duplicated from Pass 1"

# ------------------------------------------------------------------------------
# SECTION 8: SIGNAL HANDLING & EXIT STATUS PRESERVATION (Directive 50A § 1)
# ------------------------------------------------------------------------------
echo ""
echo "--- Section 8: Signal Handling & Exit Status Preservation ---"

# Test 8.1: SIGINT preserves exit code 130 and executes clean rollback
V17_DIR=$(setup_mock_env "v7_sigint")
# Keep service in activating state to hold the loop
echo "activating" > "${V17_DIR}/state/custom_active_state"
cat << EOF > "${V17_DIR}/run_sigint_test.sh"
#!/usr/bin/env bash
set -m
export PATH="${V17_DIR}/bin:\${PATH}"
export APP_DIR="${V17_DIR}/app"
export SYSTEMD_DEST_DIR="${V17_DIR}/systemd"
export SKIP_USER_CHECK="true"
export SCHEDULE_TIMEOUT="60"

bash "${SCRIPT_UNDER_TEST}" --confirm &
PID=\$!
sleep 0.5
kill -INT "\$PID" 2>/dev/null || true
wait "\$PID" || exit_code=\$?
exit "\${exit_code:-0}"
EOF
chmod +x "${V17_DIR}/run_sigint_test.sh"
SIGINT_EXIT=0
bash "${V17_DIR}/run_sigint_test.sh" > /dev/null 2>&1 || SIGINT_EXIT=$?
assert_equals "SIGINT preserves exit status 130" "130" "${SIGINT_EXIT}"
assert "Watchdog service uninstalled following SIGINT" "[ ! -f '${V17_DIR}/systemd/edclipse-dlq-watchdog.service' ]"
assert "Watchdog timer uninstalled following SIGINT" "[ ! -f '${V17_DIR}/systemd/edclipse-dlq-watchdog.timer' ]"

# Test 8.2: SIGTERM preserves exit code 143 and executes clean rollback
V17B_DIR=$(setup_mock_env "v7_sigterm")
echo "activating" > "${V17B_DIR}/state/custom_active_state"
cat << EOF > "${V17B_DIR}/run_sigterm_test.sh"
#!/usr/bin/env bash
export PATH="${V17B_DIR}/bin:\${PATH}"
export APP_DIR="${V17B_DIR}/app"
export SYSTEMD_DEST_DIR="${V17B_DIR}/systemd"
export SKIP_USER_CHECK="true"
export SCHEDULE_TIMEOUT="60"

bash "${SCRIPT_UNDER_TEST}" --confirm &
PID=\$!
sleep 0.5
kill -TERM "\$PID" 2>/dev/null || true
wait "\$PID" || exit_code=\$?
exit "\${exit_code:-0}"
EOF
chmod +x "${V17B_DIR}/run_sigterm_test.sh"
SIGTERM_EXIT=0
bash "${V17B_DIR}/run_sigterm_test.sh" > /dev/null 2>&1 || SIGTERM_EXIT=$?
assert_equals "SIGTERM preserves exit status 143" "143" "${SIGTERM_EXIT}"
assert "Watchdog service uninstalled following SIGTERM" "[ ! -f '${V17B_DIR}/systemd/edclipse-dlq-watchdog.service' ]"
assert "Watchdog timer uninstalled following SIGTERM" "[ ! -f '${V17B_DIR}/systemd/edclipse-dlq-watchdog.timer' ]"

# ------------------------------------------------------------------------------
# SECTION 9: COMPLETE END-TO-END PASS (HAPPY PATH)
# ------------------------------------------------------------------------------
echo ""
echo "--- Section 9: End-to-End Scheduled Verification (Happy Path) ---"

V18_DIR=$(setup_mock_env "v8_happy_path")
HAPPY_EXIT=0
HAPPY_OUT=$(PATH="${V18_DIR}/bin:${PATH}" APP_DIR="${V18_DIR}/app" SYSTEMD_DEST_DIR="${V18_DIR}/systemd" SKIP_USER_CHECK="true" SCHEDULE_TIMEOUT="15" bash "${SCRIPT_UNDER_TEST}" --confirm 2>&1) || HAPPY_EXIT=$?

assert_equals "End-to-End happy path execution returns exit code 0" "0" "${HAPPY_EXIT}"
assert_contains "Success banner printed in output" "${HAPPY_OUT}" "STAGE 1 PRODUCTION WATCHDOG ACTIVATION COMPLETED SUCCESSFULLY"
assert_contains "Pass 1 Invocation verified in output" "${HAPPY_OUT}" "Pass 1 Invocation: inv-pass-1-fresh"
assert_contains "Pass 2 Invocation verified in output" "${HAPPY_OUT}" "Pass 2 Invocation: inv-pass-2-fresh"
assert_contains "Invocations verified distinct and monotonic" "${HAPPY_OUT}" "Invocations Verified: DISTINCT, NON-EMPTY, MONOTONIC, CORRELATED"
assert_contains "Both passes verified 6/6 dimensions" "${HAPPY_OUT}" "Both Passes Verified: 6/6 Dimensions \[PASS\]"
assert_contains "Decoupled invariant maintained in output" "${HAPPY_OUT}" "edclipse-dlq.timer remains untouched and running"
assert "Watchdog timer remains enabled in mock state" "[ \"\$(cat '${V18_DIR}/state/edclipse-dlq-watchdog.timer.enabled')\" = 'enabled' ]"
assert "Watchdog timer remains active in mock state" "[ \"\$(cat '${V18_DIR}/state/edclipse-dlq-watchdog.timer.active')\" = 'active' ]"

# ------------------------------------------------------------------------------
# SUITE SUMMARY
# ------------------------------------------------------------------------------
echo ""
echo "=============================================================================="
echo "FAULT INJECTION SUITE SUMMARY: ${PASS_COUNT} PASSED, ${FAIL_COUNT} FAILED"
echo "=============================================================================="

if [ "${FAIL_COUNT}" -ne 0 ]; then
  echo "[-] ${FAIL_COUNT} test(s) failed!" >&2
  exit 1
fi

echo "[+] ALL ${PASS_COUNT} FAULT INJECTION TESTS PASSED (100% GREEN)!"
exit 0
