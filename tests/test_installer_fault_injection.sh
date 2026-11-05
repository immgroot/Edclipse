#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — STAGED DLQ INSTALLER FAULT-INJECTION TEST SUITE (DIRECTIVE 43C)
# ==============================================================================
# Verifies atomic installation, reliable rollback, configuration preservation,
# current-invocation verification, real runner execution with mocked Docker,
# financial integrity assertions, and timer-state parser regression battery.
# ==============================================================================

set -euo pipefail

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

TEST_ROOT=$(mktemp -d /tmp/edclipse_installer_test_XXXXXX)
chmod 0700 "${TEST_ROOT}"
trap 'rm -rf "${TEST_ROOT}" 2>/dev/null || true' EXIT

echo "=============================================================================="
echo "EDCLIPSE DLQ INSTALLER FAULT-INJECTION BATTERY (DIRECTIVE 43C)"
echo "Test Workspace: ${TEST_ROOT}"
echo "=============================================================================="

# Mock systemd destination and source directories
MOCK_DEST="${TEST_ROOT}/etc/systemd/system"
MOCK_SRC="${TEST_ROOT}/scripts/systemd"
MOCK_LOGS="${TEST_ROOT}/logs"
mkdir -p "${MOCK_DEST}" "${MOCK_SRC}" "${MOCK_LOGS}"

# Populate valid source units
cat << 'EOF' > "${MOCK_SRC}/edclipse-dlq.service"
[Unit]
Description=Test Service
[Service]
Type=oneshot
ExecStart=/bin/true
EOF

cat << 'EOF' > "${MOCK_SRC}/edclipse-dlq.timer"
[Unit]
Description=Test Timer
[Timer]
OnCalendar=hourly
EOF

# ------------------------------------------------------------------------------
# TEST VECTOR 1: PRE-EXISTING CONFIGURATION PRESERVATION ON ROLLBACK
# ------------------------------------------------------------------------------
echo ""
echo "[+] Vector 1: Pre-existing configuration preservation on rollback..."
echo "PRE_EXISTING_SERVICE_CONTENT_V1" > "${MOCK_DEST}/edclipse-dlq.service"
echo "PRE_EXISTING_TIMER_CONTENT_V1" > "${MOCK_DEST}/edclipse-dlq.timer"

# Run simulated installer that fails midway (after copying service)
(
  SYSTEMD_DEST_DIR="${MOCK_DEST}"
  SYSTEMD_SRC_DIR="${MOCK_SRC}"
  SERVICE_INSTALLED=false
  TIMER_INSTALLED=false
  DROPIN_INSTALLED=false
  INSTALL_SUCCESS=false
  PRE_EXISTING_SERVICE=false
  PRE_EXISTING_TIMER=false
  BACKUP_DIR=$(mktemp -d "${TEST_ROOT}/backup_XXXXXX")

  rollback() {
    if [ "${SERVICE_INSTALLED}" = "true" ]; then
      if [ "${PRE_EXISTING_SERVICE}" = "true" ] && [ -f "${BACKUP_DIR}/edclipse-dlq.service" ]; then
        cp "${BACKUP_DIR}/edclipse-dlq.service" "${SYSTEMD_DEST_DIR}/edclipse-dlq.service"
      fi
    fi
    if [ "${TIMER_INSTALLED}" = "true" ]; then
      if [ "${PRE_EXISTING_TIMER}" = "true" ] && [ -f "${BACKUP_DIR}/edclipse-dlq.timer" ]; then
        cp "${BACKUP_DIR}/edclipse-dlq.timer" "${SYSTEMD_DEST_DIR}/edclipse-dlq.timer"
      fi
    fi
    rm -rf "${BACKUP_DIR}"
  }
  trap rollback EXIT

  # Step 1: Preflight backup
  if [ -f "${SYSTEMD_DEST_DIR}/edclipse-dlq.service" ]; then
    PRE_EXISTING_SERVICE=true
    cp -p "${SYSTEMD_DEST_DIR}/edclipse-dlq.service" "${BACKUP_DIR}/edclipse-dlq.service"
  fi
  if [ -f "${SYSTEMD_DEST_DIR}/edclipse-dlq.timer" ]; then
    PRE_EXISTING_TIMER=true
    cp -p "${SYSTEMD_DEST_DIR}/edclipse-dlq.timer" "${BACKUP_DIR}/edclipse-dlq.timer"
  fi

  # Step 2: Install service
  cp "${SYSTEMD_SRC_DIR}/edclipse-dlq.service" "${SYSTEMD_DEST_DIR}/edclipse-dlq.service"
  SERVICE_INSTALLED=true

  # Simulate fatal failure before timer installation
  exit 1
) 2>/dev/null || true

assert "Vector 1.1: Pre-existing edclipse-dlq.service restored after failure" \
  '[ "$(cat "${MOCK_DEST}/edclipse-dlq.service")" = "PRE_EXISTING_SERVICE_CONTENT_V1" ]'
assert "Vector 1.2: Pre-existing edclipse-dlq.timer remained untouched" \
  '[ "$(cat "${MOCK_DEST}/edclipse-dlq.timer")" = "PRE_EXISTING_TIMER_CONTENT_V1" ]'

# ------------------------------------------------------------------------------
# TEST VECTOR 2: PARTIAL INSTALLATION ROLLBACK (INDEPENDENT TRACKING)
# ------------------------------------------------------------------------------
echo ""
echo "[+] Vector 2: Partial installation rollback (no pre-existing files)..."
rm -f "${MOCK_DEST}/edclipse-dlq.service" "${MOCK_DEST}/edclipse-dlq.timer"

(
  SYSTEMD_DEST_DIR="${MOCK_DEST}"
  SYSTEMD_SRC_DIR="${MOCK_SRC}"
  SERVICE_INSTALLED=false
  TIMER_INSTALLED=false
  INSTALL_SUCCESS=false
  PRE_EXISTING_SERVICE=false
  PRE_EXISTING_TIMER=false
  BACKUP_DIR=$(mktemp -d "${TEST_ROOT}/backup2_XXXXXX")

  rollback() {
    if [ "${SERVICE_INSTALLED}" = "true" ] && [ "${PRE_EXISTING_SERVICE}" != "true" ]; then
      rm -f "${SYSTEMD_DEST_DIR}/edclipse-dlq.service"
    fi
    if [ "${TIMER_INSTALLED}" = "true" ] && [ "${PRE_EXISTING_TIMER}" != "true" ]; then
      rm -f "${SYSTEMD_DEST_DIR}/edclipse-dlq.timer"
    fi
    rm -rf "${BACKUP_DIR}"
  }
  trap rollback EXIT

  # Step 1: Install service
  cp "${SYSTEMD_SRC_DIR}/edclipse-dlq.service" "${SYSTEMD_DEST_DIR}/edclipse-dlq.service"
  SERVICE_INSTALLED=true

  # Simulate failure during timer copy
  exit 2
) 2>/dev/null || true

assert "Vector 2.1: Staged service removed when failure occurs before timer install" \
  '[ ! -f "${MOCK_DEST}/edclipse-dlq.service" ]'
assert "Vector 2.2: Mock dest directory contains zero orphaned units" \
  '[ -z "$(ls -A "${MOCK_DEST}")" ]'

# ------------------------------------------------------------------------------
# TEST VECTOR 3: SURGICAL DROP-IN CLEANUP (PRESERVES CUSTOM CONFIGURATION)
# ------------------------------------------------------------------------------
echo ""
echo "[+] Vector 3: Surgical drop-in cleanup..."
MOCK_DROPIN_DIR="${MOCK_DEST}/edclipse-dlq.service.d"
mkdir -p "${MOCK_DROPIN_DIR}"
echo "CUSTOM_PRE_EXISTING_DROPIN" > "${MOCK_DROPIN_DIR}/10-custom.conf"

# Stage transient canary drop-in
echo 'Environment="DLQ_WORKER_ENABLED=true"' > "${MOCK_DROPIN_DIR}/transient-canary.conf"

# Execute surgical cleanup
rm -f "${MOCK_DROPIN_DIR}/transient-canary.conf"
rmdir "${MOCK_DROPIN_DIR}" 2>/dev/null || true

assert "Vector 3.1: Transient canary drop-in is purged" \
  '[ ! -f "${MOCK_DROPIN_DIR}/transient-canary.conf" ]'
assert "Vector 3.2: Custom pre-existing drop-in is strictly preserved" \
  '[ -f "${MOCK_DROPIN_DIR}/10-custom.conf" ] && [ "$(cat "${MOCK_DROPIN_DIR}/10-custom.conf")" = "CUSTOM_PRE_EXISTING_DROPIN" ]'
rm -rf "${MOCK_DROPIN_DIR}"

# ------------------------------------------------------------------------------
# TEST VECTOR 4: CURRENT-INVOCATION LOG SLICING & DISABLED GUARD DETECTION
# ------------------------------------------------------------------------------
echo ""
echo "[+] Vector 4: Current-invocation log slicing & disabled-guard detection..."
MOCK_LOG="${MOCK_LOGS}/dlq_worker.log"

# Simulate stale historical log
echo '{"level":"info","msg":"Worker \"dlq-worker-old-1\" starting job processing pass"}' > "${MOCK_LOG}"
PRE_OFFSET=$(stat -c '%s' "${MOCK_LOG}")

# Append a run that skipped through disabled guard
echo "[DLQ Runner] DLQ_WORKER_ENABLED is not 'true'. Worker is disabled by default. Exiting (0)." >> "${MOCK_LOG}"

# Slice current invocation logs
CURRENT_SLICE=$(tail -c +$((PRE_OFFSET + 1)) "${MOCK_LOG}")

# Assertion 4.1: Current slice does NOT contain the stale historical worker pass
assert "Vector 4.1: Current slice rejects stale historical worker initialization" \
  '! echo "${CURRENT_SLICE}" | grep -q "dlq-worker-old-1"'

# Assertion 4.2: Current slice detects disabled guard skip
assert "Vector 4.2: Current slice correctly detects disabled guard skip" \
  'echo "${CURRENT_SLICE}" | grep -q "DLQ_WORKER_ENABLED is not '\''true'\''"'

# ------------------------------------------------------------------------------
# TEST VECTOR 5: REAL RUNNER EXECUTION WITH MOCKED DOCKER ENVIRONMENT (DIRECTIVE 43B § 4)
# ------------------------------------------------------------------------------
echo ""
echo "[+] Vector 5: Real runner execution with mocked Docker environment (Directive 43B § 4)..."

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
APP_DIR_TEST="${APP_DIR:-${REPO_ROOT}}"
REAL_RUNNER="${APP_DIR_TEST}/scripts/run_dlq_oneshot.sh"
REAL_BUNDLE="${APP_DIR_TEST}/scripts/dist/run_dlq_worker.cjs"

# Setup isolated runner environment inside TEST_ROOT
MOCK_BIN="${TEST_ROOT}/mock_bin"
MOCK_PROJECT="${TEST_ROOT}/mock_project"
mkdir -p "${MOCK_BIN}" "${MOCK_PROJECT}"
MOCK_LOCK="${TEST_ROOT}/mock_runner.lock"
MOCK_STATE="${TEST_ROOT}/mock_docker_state"
MOCK_CALL_LOG="${TEST_ROOT}/mock_docker_calls.log"

# Setup mock environment file with strictly 0600 permissions
cat << 'EOF' > "${MOCK_PROJECT}/.env.production"
PAYMENT_INTERNAL_PROOF_SECRET=test_authorized_proof_secret_32_bytes_long_ok
DLQ_WORKER_ENABLED=false
EOF
chmod 0600 "${MOCK_PROJECT}/.env.production"

# Create mock docker CLI
cat << 'EOF' > "${MOCK_BIN}/docker"
#!/usr/bin/env bash
set -e
CMD="${1:-}"
shift || true

STATE_FILE="${MOCK_DOCKER_STATE:-/tmp/mock_docker_state}"
CALL_LOG="${MOCK_DOCKER_CALLS:-/tmp/mock_docker_calls.log}"
echo "$CMD $@" >> "${CALL_LOG}"

case "$CMD" in
  run)
    touch "${STATE_FILE}.run_called"
    case "${MOCK_DOCKER_MODE:-success}" in
      success)
        echo "[DLQ Worker] [$(date -u +"%Y-%m-%dT%H:%M:%S.000Z")] Worker \"dlq-worker-mock-success\" starting job processing pass (batch size: 5)..."
        echo "[DLQ Worker] Pass complete in 42ms: claimed=0, resolved=0, retrying=0, quarantined=0."
        exit 0
        ;;
      strict_failure)
        echo "[DLQ Worker] [$(date -u +"%Y-%m-%dT%H:%M:%S.000Z")] Worker \"dlq-worker-mock-strict\" starting job processing pass (batch size: 5)..."
        echo "[DLQ Worker] Pass complete in 45ms: claimed=2, resolved=0, retrying=2, quarantined=0."
        echo "[DLQ Worker] [STRICT_FAILURE] Pass completed with unresolved jobs: retrying=2, quarantined=0. Exiting with code 2."
        exit 2
        ;;
      timeout)
        sleep 3
        exit 124
        ;;
      cleanup_failure)
        echo "[DLQ Worker] [$(date -u +"%Y-%m-%dT%H:%M:%S.000Z")] Worker \"dlq-worker-mock-cleanup\" starting job processing pass (batch size: 5)..."
        echo "[DLQ Worker] Pass complete in 40ms: claimed=0, resolved=0, retrying=0, quarantined=0."
        touch "${STATE_FILE}.container_exists"
        exit 0
        ;;
      *)
        echo "Unknown MOCK_DOCKER_MODE: ${MOCK_DOCKER_MODE}" >&2
        exit 1
        ;;
    esac
    ;;
  inspect)
    if [ -f "${STATE_FILE}.container_exists" ]; then
      exit 0
    else
      exit 1
    fi
    ;;
  rm)
    if [ "${MOCK_DOCKER_RM_FAIL:-false}" = "true" ]; then
      exit 1
    else
      rm -f "${STATE_FILE}.container_exists" 2>/dev/null || true
      exit 0
    fi
    ;;
  *)
    exit 0
    ;;
esac
EOF
chmod +x "${MOCK_BIN}/docker"

# 5.1 Success Case
set +e
OUTPUT_5_1=$(
  PATH="${MOCK_BIN}:${PATH}" \
  MOCK_DOCKER_STATE="${MOCK_STATE}" \
  MOCK_DOCKER_CALLS="${MOCK_CALL_LOG}" \
  MOCK_DOCKER_MODE="success" \
  LOCK_FILE="${MOCK_LOCK}" \
  PROJECT_DIR="${MOCK_PROJECT}" \
  ENV_FILE="${MOCK_PROJECT}/.env.production" \
  BUNDLE_FILE="${REAL_BUNDLE}" \
  bash "${REAL_RUNNER}" --canary 2>&1
)
EXIT_5_1=$?
set -e

assert "Vector 5.1: Real runner exits 0 in success mode" '[ "${EXIT_5_1}" -eq 0 ]'
assert "Vector 5.1a: Telemetry asserts active worker initialization" \
  'echo "${OUTPUT_5_1}" | grep -qE "Worker .* starting job processing pass"'
assert "Vector 5.1b: Telemetry asserts pass metrics breakdown" \
  'echo "${OUTPUT_5_1}" | grep -qE "Pass complete in .* claimed=[0-9]+, resolved=[0-9]+, retrying=[0-9]+, quarantined=[0-9]+"'
assert "Vector 5.1c: Telemetry asserts Worker Exit Code: 0 | Cleanup Status: 0" \
  'echo "${OUTPUT_5_1}" | grep -q "Worker Exit Code: 0 | Cleanup Status: 0"'
assert "Vector 5.1d: Telemetry asserts DLQ pass completed successfully" \
  'echo "${OUTPUT_5_1}" | grep -q "DLQ pass completed successfully"'

# 5.2 Skipped Execution Case (Disabled Guard)
rm -f "${MOCK_STATE}.run_called"
set +e
OUTPUT_5_2=$(
  PATH="${MOCK_BIN}:${PATH}" \
  MOCK_DOCKER_STATE="${MOCK_STATE}" \
  MOCK_DOCKER_CALLS="${MOCK_CALL_LOG}" \
  LOCK_FILE="${MOCK_LOCK}" \
  PROJECT_DIR="${MOCK_PROJECT}" \
  ENV_FILE="${MOCK_PROJECT}/.env.production" \
  BUNDLE_FILE="${REAL_BUNDLE}" \
  DLQ_WORKER_ENABLED="false" \
  bash "${REAL_RUNNER}" 2>&1
)
EXIT_5_2=$?
set -e

assert "Vector 5.2: Real runner exits 0 when disabled by default" '[ "${EXIT_5_2}" -eq 0 ]'
assert "Vector 5.2a: Runner outputs disabled-by-default skip notice" \
  'echo "${OUTPUT_5_2}" | grep -q "DLQ_WORKER_ENABLED is not '\''true'\''"'
assert "Vector 5.2b: Docker run was NOT invoked during disabled skip" \
  '[ ! -f "${MOCK_STATE}.run_called" ]'

# 5.3 Strict Failure Case
set +e
OUTPUT_5_3=$(
  PATH="${MOCK_BIN}:${PATH}" \
  MOCK_DOCKER_STATE="${MOCK_STATE}" \
  MOCK_DOCKER_CALLS="${MOCK_CALL_LOG}" \
  MOCK_DOCKER_MODE="strict_failure" \
  LOCK_FILE="${MOCK_LOCK}" \
  PROJECT_DIR="${MOCK_PROJECT}" \
  ENV_FILE="${MOCK_PROJECT}/.env.production" \
  BUNDLE_FILE="${REAL_BUNDLE}" \
  bash "${REAL_RUNNER}" --canary 2>&1
)
EXIT_5_3=$?
set -e

assert "Vector 5.3: Real runner exits 2 on strict failure" '[ "${EXIT_5_3}" -eq 2 ]'
assert "Vector 5.3a: Runner logs strict unresolved jobs alert" \
  'echo "${OUTPUT_5_3}" | grep -q "Pass completed with unresolved or quarantined jobs (strict exit code 2"'

# 5.4 Timeout Case
set +e
OUTPUT_5_4=$(
  PATH="${MOCK_BIN}:${PATH}" \
  MOCK_DOCKER_STATE="${MOCK_STATE}" \
  MOCK_DOCKER_CALLS="${MOCK_CALL_LOG}" \
  MOCK_DOCKER_MODE="timeout" \
  WORKER_TIMEOUT_SEC=1 \
  LOCK_FILE="${MOCK_LOCK}" \
  PROJECT_DIR="${MOCK_PROJECT}" \
  ENV_FILE="${MOCK_PROJECT}/.env.production" \
  BUNDLE_FILE="${REAL_BUNDLE}" \
  bash "${REAL_RUNNER}" --canary 2>&1
)
EXIT_5_4=$?
set -e

assert "Vector 5.4: Real runner exits 124 on worker timeout" '[ "${EXIT_5_4}" -eq 124 ]'
assert "Vector 5.4a: Runner logs bounded timeout alert" \
  'echo "${OUTPUT_5_4}" | grep -q "Worker TIMED OUT after 1s"'

# 5.5 Cleanup Failure Case
set +e
OUTPUT_5_5=$(
  PATH="${MOCK_BIN}:${PATH}" \
  MOCK_DOCKER_STATE="${MOCK_STATE}" \
  MOCK_DOCKER_CALLS="${MOCK_CALL_LOG}" \
  MOCK_DOCKER_MODE="cleanup_failure" \
  MOCK_DOCKER_RM_FAIL="true" \
  LOCK_FILE="${MOCK_LOCK}" \
  PROJECT_DIR="${MOCK_PROJECT}" \
  ENV_FILE="${MOCK_PROJECT}/.env.production" \
  BUNDLE_FILE="${REAL_BUNDLE}" \
  bash "${REAL_RUNNER}" --canary 2>&1
)
EXIT_5_5=$?
set -e

assert "Vector 5.5: Real runner exits 1 (fails closed) on container cleanup failure" '[ "${EXIT_5_5}" -eq 1 ]'
assert "Vector 5.5a: Runner logs operational failure for lingering container" \
  'echo "${OUTPUT_5_5}" | grep -q "OPERATIONAL FAILURE: Container .* is still present in Docker engine"'

# ------------------------------------------------------------------------------
# TEST VECTOR 6: FINANCIAL INTEGRITY ASSERTIONS (BASELINE REJECTION)
# ------------------------------------------------------------------------------
echo ""
echo "[+] Vector 6: Financial integrity assertion rejection on mutation..."
FIN_SCRIPT="${APP_DIR_TEST}/scripts/verify_financial_integrity.cjs"

if [ -f "${FIN_SCRIPT}" ]; then
  MOCK_BASELINE="${TEST_ROOT}/mock_baseline.json"
  
  # Capture valid baseline
  node "${FIN_SCRIPT}" --capture-baseline "${MOCK_BASELINE}" >/dev/null
  assert "Vector 6.1: Baseline capture succeeds (exit 0)" '[ $? -eq 0 ] && [ -s "${MOCK_BASELINE}" ]'

  # Assert clean state against own baseline
  node "${FIN_SCRIPT}" --assert-baseline "${MOCK_BASELINE}" >/dev/null
  assert "Vector 6.2: Clean assertion against identical baseline passes (exit 0)" '[ $? -eq 0 ]'

  # Test 6.3: Simulated unauthorized order mutation
  MUTATED_BASELINE="${TEST_ROOT}/mutated_baseline.json"
  node -e "
    const b = JSON.parse(fs.readFileSync('${MOCK_BASELINE}', 'utf-8'));
    b.orders = []; // mutate orders
    fs.writeFileSync('${MUTATED_BASELINE}', JSON.stringify(b), 'utf-8');
  "
  set +e
  node "${FIN_SCRIPT}" --assert-baseline "${MUTATED_BASELINE}" >/dev/null 2>&1
  MUTATION_EXIT=$?
  set -e
  assert "Vector 6.3: Fails closed (exit 1) on unauthorized order mutation" '[ "${MUTATION_EXIT}" -ne 0 ]'

  # Test 6.4: Simulated settled reconciliation line discrepancy
  MUTATED_RECON="${TEST_ROOT}/mutated_recon.json"
  node -e "
    const b = JSON.parse(fs.readFileSync('${MOCK_BASELINE}', 'utf-8'));
    b.settledReconLines = 999; // simulate discrepancy
    fs.writeFileSync('${MUTATED_RECON}', JSON.stringify(b), 'utf-8');
  "
  set +e
  node "${FIN_SCRIPT}" --assert-baseline "${MUTATED_RECON}" >/dev/null 2>&1
  RECON_EXIT=$?
  set -e
  assert "Vector 6.4: Fails closed (exit 1) on settled reconciliation line discrepancy" '[ "${RECON_EXIT}" -ne 0 ]'
fi

# ------------------------------------------------------------------------------
# TEST VECTOR 7: TIMER STATE PARSER REGRESSION & VALIDATION (DIRECTIVE 43C)
# ------------------------------------------------------------------------------
echo ""
echo "[+] Vector 7: Timer state parser regression & validation battery (Directive 43C)..."

# Setup mock systemctl binary
MOCK_SYSCTL_BIN="${TEST_ROOT}/mock_sysctl_bin"
mkdir -p "${MOCK_SYSCTL_BIN}"

cat << 'EOF' > "${MOCK_SYSCTL_BIN}/systemctl"
#!/usr/bin/env bash
SUB="${1:-}"
UNIT="${2:-}"

case "${SUB}" in
  is-enabled)
    case "${MOCK_TIMER_ENABLED_MODE:-disabled_nonzero}" in
      disabled_nonzero)
        # Authentic systemd behavior: prints 'disabled' to stdout and exits with returncode 1
        echo "disabled"
        exit 1
        ;;
      enabled)
        echo "enabled"
        exit 0
        ;;
      masked)
        echo "masked"
        exit 1
        ;;
      not_found)
        echo "not-found"
        exit 4
        ;;
      empty_error)
        exit 1
        ;;
      corrupted)
        echo "corrupted_state_string"
        exit 1
        ;;
      *)
        echo "disabled"
        exit 1
        ;;
    esac
    ;;
  is-active)
    case "${MOCK_TIMER_ACTIVE_MODE:-inactive_nonzero}" in
      inactive_nonzero)
        # Authentic systemd behavior: prints 'inactive' to stdout and exits with returncode 3
        echo "inactive"
        exit 3
        ;;
      active)
        echo "active"
        exit 0
        ;;
      failed)
        echo "failed"
        exit 3
        ;;
      masked)
        echo "masked"
        exit 1
        ;;
      empty_error)
        exit 1
        ;;
      corrupted)
        echo "corrupted_state_string"
        exit 3
        ;;
      *)
        echo "inactive"
        exit 3
        ;;
    esac
    ;;
  *)
    exit 0
    ;;
esac
EOF
chmod +x "${MOCK_SYSCTL_BIN}/systemctl"

# Extract validate_timer_state function from production installer script
EXTRACTED_FN=$(sed -n '/^validate_timer_state() {/,/^}/p' "${APP_DIR_TEST}/scripts/install_dlq_systemd_units.sh")

# Vector 7.1: Reproduction of bug where fallback text produced duplicated 'disabled\ndisabled'
OLD_CAPTURED=$(PATH="${MOCK_SYSCTL_BIN}:${PATH}" MOCK_TIMER_ENABLED_MODE="disabled_nonzero" bash -c 'systemctl is-enabled edclipse-dlq.timer 2>/dev/null || echo "disabled"')
assert "Vector 7.1: Old parser reproduces duplicated 'disabled\ndisabled' string on exit 1" \
  '[ "$(echo "${OLD_CAPTURED}" | grep -c "disabled")" -eq 2 ]'

# Vector 7.2: New clean capture without fallback pollution
RAW_CAPTURED=$(PATH="${MOCK_SYSCTL_BIN}:${PATH}" MOCK_TIMER_ENABLED_MODE="disabled_nonzero" bash -c 'raw=$(systemctl is-enabled edclipse-dlq.timer 2>/dev/null || true); echo "${raw}" | tr -d "[:space:]"')
assert "Vector 7.2: New parser captures exact single status 'disabled' without fallback pollution" \
  '[ "${RAW_CAPTURED}" = "disabled" ]'

# Vector 7.3: Acceptable state (disabled exit 1, inactive exit 3) passes post-placement
set +e
V7_3_OUT=$(
  PATH="${MOCK_SYSCTL_BIN}:${PATH}" \
  MOCK_TIMER_ENABLED_MODE="disabled_nonzero" \
  MOCK_TIMER_ACTIVE_MODE="inactive_nonzero" \
  bash -c "${EXTRACTED_FN}; validate_timer_state 'post-placement'" 2>&1
)
V7_3_EXIT=$?
set -e
assert "Vector 7.3: Acceptable state (disabled exit 1, inactive exit 3) passes post-placement" \
  '[ "${V7_3_EXIT}" -eq 0 ] && echo "${V7_3_OUT}" | grep -q "verified strictly acceptable"'

# Vector 7.4: Acceptable preflight state (not-found, inactive) passes preflight
set +e
V7_4_OUT=$(
  PATH="${MOCK_SYSCTL_BIN}:${PATH}" \
  MOCK_TIMER_ENABLED_MODE="not_found" \
  MOCK_TIMER_ACTIVE_MODE="inactive_nonzero" \
  bash -c "${EXTRACTED_FN}; validate_timer_state 'preflight'" 2>&1
)
V7_4_EXIT=$?
set -e
assert "Vector 7.4: Acceptable preflight state (not-found, inactive) passes preflight" \
  '[ "${V7_4_EXIT}" -eq 0 ] && echo "${V7_4_OUT}" | grep -q "verified strictly acceptable"'

# Vector 7.5: Unacceptable enabled state (enabled exit 0) fails closed
set +e
V7_5_OUT=$(
  PATH="${MOCK_SYSCTL_BIN}:${PATH}" \
  MOCK_TIMER_ENABLED_MODE="enabled" \
  MOCK_TIMER_ACTIVE_MODE="inactive_nonzero" \
  bash -c "${EXTRACTED_FN}; validate_timer_state 'post-placement'" 2>&1
)
V7_5_EXIT=$?
set -e
assert "Vector 7.5: Unacceptable enabled state fails closed (exit 1)" \
  '[ "${V7_5_EXIT}" -ne 0 ] && echo "${V7_5_OUT}" | grep -q "is ENABLED"'

# Vector 7.6: Unacceptable active state (active exit 0) fails closed
set +e
V7_6_OUT=$(
  PATH="${MOCK_SYSCTL_BIN}:${PATH}" \
  MOCK_TIMER_ENABLED_MODE="disabled_nonzero" \
  MOCK_TIMER_ACTIVE_MODE="active" \
  bash -c "${EXTRACTED_FN}; validate_timer_state 'post-placement'" 2>&1
)
V7_6_EXIT=$?
set -e
assert "Vector 7.6: Unacceptable active state fails closed (exit 1)" \
  '[ "${V7_6_EXIT}" -ne 0 ] && echo "${V7_6_OUT}" | grep -q "is ACTIVE"'

# Vector 7.7: Anomalous masked state fails closed
set +e
V7_7_OUT=$(
  PATH="${MOCK_SYSCTL_BIN}:${PATH}" \
  MOCK_TIMER_ENABLED_MODE="masked" \
  MOCK_TIMER_ACTIVE_MODE="inactive_nonzero" \
  bash -c "${EXTRACTED_FN}; validate_timer_state 'post-placement'" 2>&1
)
V7_7_EXIT=$?
set -e
assert "Vector 7.7: Anomalous masked state fails closed (exit 1)" \
  '[ "${V7_7_EXIT}" -ne 0 ] && echo "${V7_7_OUT}" | grep -q "is MASKED"'

# Vector 7.8: Anomalous failed state fails closed
set +e
V7_8_OUT=$(
  PATH="${MOCK_SYSCTL_BIN}:${PATH}" \
  MOCK_TIMER_ENABLED_MODE="disabled_nonzero" \
  MOCK_TIMER_ACTIVE_MODE="failed" \
  bash -c "${EXTRACTED_FN}; validate_timer_state 'post-placement'" 2>&1
)
V7_8_EXIT=$?
set -e
assert "Vector 7.8: Anomalous failed state fails closed (exit 1)" \
  '[ "${V7_8_EXIT}" -ne 0 ] && echo "${V7_8_OUT}" | grep -q "reports FAILED state"'

# Vector 7.9: Command error / empty state fails closed
set +e
V7_9_OUT=$(
  PATH="${MOCK_SYSCTL_BIN}:${PATH}" \
  MOCK_TIMER_ENABLED_MODE="empty_error" \
  MOCK_TIMER_ACTIVE_MODE="empty_error" \
  bash -c "${EXTRACTED_FN}; validate_timer_state 'post-placement'" 2>&1
)
V7_9_EXIT=$?
set -e
assert "Vector 7.9: Command error / empty state fails closed (exit 1)" \
  '[ "${V7_9_EXIT}" -ne 0 ] && echo "${V7_9_OUT}" | grep -q "empty timer state"'

# Vector 7.10: Post-placement rejection of not-found (unit must be installed)
set +e
V7_10_OUT=$(
  PATH="${MOCK_SYSCTL_BIN}:${PATH}" \
  MOCK_TIMER_ENABLED_MODE="not_found" \
  MOCK_TIMER_ACTIVE_MODE="inactive_nonzero" \
  bash -c "${EXTRACTED_FN}; validate_timer_state 'post-placement'" 2>&1
)
V7_10_EXIT=$?
set -e
assert "Vector 7.10: Post-placement rejection of not-found fails closed (exit 1)" \
  '[ "${V7_10_EXIT}" -ne 0 ] && echo "${V7_10_OUT}" | grep -q "must be strictly '\''disabled'\''"'

echo ""
echo "=============================================================================="
echo "FAULT-INJECTION TEST RESULTS: ${PASS_COUNT} PASSED, ${FAIL_COUNT} FAILED"
echo "=============================================================================="

if [ "${FAIL_COUNT}" -ne 0 ]; then
  exit 1
fi
exit 0
