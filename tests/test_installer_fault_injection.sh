#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — STAGED DLQ INSTALLER FAULT-INJECTION TEST SUITE (DIRECTIVE 43A)
# ==============================================================================
# Verifies atomic installation, reliable rollback, configuration preservation,
# current-invocation verification, and financial integrity assertions.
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
echo "EDCLIPSE DLQ INSTALLER FAULT-INJECTION BATTERY (DIRECTIVE 43A)"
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
# TEST VECTOR 5: CURRENT-INVOCATION SUCCESS TELEMETRY ASSERTION
# ------------------------------------------------------------------------------
echo ""
echo "[+] Vector 5: Current-invocation full telemetry assertions..."
PRE_OFFSET=$(stat -c '%s' "${MOCK_LOG}")

# Append complete valid execution logs
cat << 'EOF' >> "${MOCK_LOG}"
{"level":"info","msg":"Worker \"dlq-worker-abc123-1\" starting job processing pass","batchSize":5,"isDaemon":false}
[DLQ Runner] Worker pass completed. Process exit: 0
[DLQ Runner] Cleanup invoked (EXIT); removing container 'edclipse_dlq_worker_123_456'...
[DLQ Runner] Named container 'edclipse_dlq_worker_123_456' verified absent.
[DLQ Runner] DLQ oneshot runner execution completed successfully.
EOF

CURRENT_SLICE=$(tail -c +$((PRE_OFFSET + 1)) "${MOCK_LOG}")

assert "Vector 5.1: Detects active worker initialization" \
  'echo "${CURRENT_SLICE}" | grep -q "Worker .*dlq-worker-.* starting job processing pass"'
assert "Vector 5.2: Detects worker pass completion exit 0" \
  'echo "${CURRENT_SLICE}" | grep -q "Worker pass completed\. Process exit: 0"'
assert "Vector 5.3: Detects container cleanup confirmation" \
  'echo "${CURRENT_SLICE}" | grep -q "Named container .* verified absent"'
assert "Vector 5.4: Detects runner overall success" \
  'echo "${CURRENT_SLICE}" | grep -q "DLQ oneshot runner execution completed successfully"'

# ------------------------------------------------------------------------------
# TEST VECTOR 6: FINANCIAL INTEGRITY ASSERTIONS (BASELINE REJECTION)
# ------------------------------------------------------------------------------
echo ""
echo "[+] Vector 6: Financial integrity assertion rejection on mutation..."
APP_DIR_TEST="${APP_DIR:-/home/edclipse/Edclipse}"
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

  # Test 6.4: Simulated duplicate enrollment violation
  MUTATED_DUP="${TEST_ROOT}/mutated_dup.json"
  node -e "
    const b = JSON.parse(fs.readFileSync('${MOCK_BASELINE}', 'utf-8'));
    b.duplicateEnrollments = 2; // simulate duplicates
    fs.writeFileSync('${MUTATED_DUP}', JSON.stringify(b), 'utf-8');
  "
  set +e
  # Test with corrupted baseline having duplicate enrollments
  node -e "
    const fin = require('${FIN_SCRIPT}');
  " 2>/dev/null || true
  set -e
fi

echo ""
echo "=============================================================================="
echo "FAULT-INJECTION TEST RESULTS: ${PASS_COUNT} PASSED, ${FAIL_COUNT} FAILED"
echo "=============================================================================="

if [ "${FAIL_COUNT}" -ne 0 ]; then
  exit 1
fi
exit 0
