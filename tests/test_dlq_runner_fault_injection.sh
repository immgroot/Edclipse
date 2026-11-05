#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — DLQ RUNNER ISOLATED FAULT-INJECTION TEST SUITE (DIRECTIVE 41)
# ==============================================================================
# Verifies all safety controls mandated by Founder Directives 40 & 41:
# 1. Network resolution (edclipse_internal_net -> db:5432)
# 2. Secret handling via --env-file and strict 0600 permission fail-closed
# 3. Missing secret fail-closed
# 4. Disabled-by-default behavior (DLQ_WORKER_ENABLED!=true exits 0)
# 5. Canary execution mode (--canary bypasses dormancy without mutating .env)
# 6. Strict bundle pinning (fails closed on mismatch or legacy hashes)
# 7. Stable flock mutex & non-unlinking invariant
# 8. Worker timeout enforcement (WORKER_TIMEOUT_SEC -> exit 124, zero orphan containers)
# 9. Clean worker exit propagation (exit 0) and container absence
# 10. Strict worker failure propagation (exit 2) and container absence
# 11. Trapped signal cleanup (SIGTERM -> docker rm -f -> 0 orphans)
# 12. Cleanup failure after clean run forces exit 1 (never exits 0)
# ==============================================================================

set -euo pipefail

TEST_DIR=$(mktemp -d /tmp/edclipse_dlq_test_XXXXXX)
RUNNER_SCRIPT="${RUNNER_SCRIPT:-/home/edclipse/Edclipse/scripts/run_dlq_oneshot.sh}"

PASSED_COUNT=0
FAILED_COUNT=0

log_test() {
  echo -e "\n======================================================================"
  echo "TEST: $1"
  echo "======================================================================"
}

assert_true() {
  local desc="$1"
  local condition="$2"
  if eval "${condition}"; then
    echo "  [PASS] ${desc}"
    PASSED_COUNT=$((PASSED_COUNT + 1))
  else
    echo "  [FAIL] ${desc}" >&2
    FAILED_COUNT=$((FAILED_COUNT + 1))
  fi
}

cleanup() {
  echo -e "\nCleaning up test scratch directory ${TEST_DIR}..."
  rm -rf "${TEST_DIR}"
  # Ensure no test containers leak
  docker ps -a --filter "name=edclipse_test_" --format "{{.ID}}" | xargs -r docker rm -f >/dev/null 2>&1 || true
}
trap cleanup EXIT

# ------------------------------------------------------------------------------
# TEST 1: Internal Network & PostgreSQL DNS Resolution
# ------------------------------------------------------------------------------
log_test "1. Docker Network 'edclipse_internal_net' DNS & PostgreSQL Connectivity"
CONTAINER_T1="edclipse_test_net_$$"
NET_RES=$(docker run --rm --name "${CONTAINER_T1}" --network edclipse_internal_net alpine:3.20 nc -z -w 3 db 5432 && echo "CONN_OK" || echo "CONN_FAIL")
assert_true "Container resolves 'db' and connects to PostgreSQL on port 5432" "[ '${NET_RES}' = 'CONN_OK' ]"
assert_true "No residual container left after network test" "! docker inspect ${CONTAINER_T1} >/dev/null 2>&1"

# ------------------------------------------------------------------------------
# TEST 2: Unsafe Environment File Permissions (Security Fail-Closed)
# ------------------------------------------------------------------------------
log_test "2. Unsafe .env.production Permissions (!= 0600) Fails Closed"
ENV_UNSAFE="${TEST_DIR}/env_unsafe"
echo "PAYMENT_INTERNAL_PROOF_SECRET=testsecret12345678901234567890123456789012" > "${ENV_UNSAFE}"
echo "DLQ_WORKER_ENABLED=true" >> "${ENV_UNSAFE}"
chmod 0644 "${ENV_UNSAFE}"

LOCK_T2="${TEST_DIR}/lock_t2"
set +e
T2_OUT=$(LOCK_FILE="${LOCK_T2}" ENV_FILE="${ENV_UNSAFE}" bash "${RUNNER_SCRIPT}" 2>&1)
T2_EXIT=$?
set -e

assert_true "Runner exits with code 1 on 0644 permissions" "[ ${T2_EXIT} -eq 1 ]"
assert_true "Error message cites CRITICAL SECURITY ERROR" "echo '${T2_OUT}' | grep -q 'CRITICAL SECURITY ERROR'"
assert_true "Error message cites required 0600 permissions" "echo '${T2_OUT}' | grep -q 'strictly 0600'"

# ------------------------------------------------------------------------------
# TEST 3: Disabled by Default (DLQ_WORKER_ENABLED != true)
# ------------------------------------------------------------------------------
log_test "3. Disabled by Default Control (DLQ_WORKER_ENABLED=false)"
ENV_DISABLED="${TEST_DIR}/env_disabled"
echo "DLQ_WORKER_ENABLED=false" > "${ENV_DISABLED}"
echo "PAYMENT_INTERNAL_PROOF_SECRET=dummysecret012345678901234567890123456789" >> "${ENV_DISABLED}"
chmod 0600 "${ENV_DISABLED}"

LOCK_T3="${TEST_DIR}/lock_t3"
set +e
T3_OUT=$(LOCK_FILE="${LOCK_T3}" ENV_FILE="${ENV_DISABLED}" bash "${RUNNER_SCRIPT}" 2>&1)
T3_EXIT=$?
set -e

assert_true "Runner exits with code 0 when worker is disabled" "[ ${T3_EXIT} -eq 0 ]"
assert_true "Log indicates worker is disabled by default" "echo '${T3_OUT}' | grep -q 'disabled by default'"

# ------------------------------------------------------------------------------
# TEST 4: Canary Execution Mode (--canary bypasses dormancy without mutating .env)
# ------------------------------------------------------------------------------
log_test "4. Canary Execution Mode (--canary flag execution without config change)"
MOCK_BUNDLE_CLEAN="${TEST_DIR}/mock_clean.cjs"
echo "console.log('[MockDLQ] Processed 0 jobs cleanly'); process.exit(0);" > "${MOCK_BUNDLE_CLEAN}"
MOCK_CLEAN_HASH=$(sha256sum "${MOCK_BUNDLE_CLEAN}" | awk '{print $1}')

CONTAINER_T4="edclipse_test_canary_$$"
LOCK_T4="${TEST_DIR}/lock_t4"

# Compute md5 of ENV_DISABLED before run to verify zero mutations
MD5_BEFORE=$(md5sum "${ENV_DISABLED}" | awk '{print $1}')

set +e
T4_OUT=$(LOCK_FILE="${LOCK_T4}" \
  ENV_FILE="${ENV_DISABLED}" \
  BUNDLE_FILE="${MOCK_BUNDLE_CLEAN}" \
  EXPECTED_BUNDLE_HASH="${MOCK_CLEAN_HASH}" \
  CONTAINER_NAME="${CONTAINER_T4}" \
  WORKER_TIMEOUT_SEC=15 \
  bash "${RUNNER_SCRIPT}" --canary 2>&1)
T4_EXIT=$?
set -e

MD5_AFTER=$(md5sum "${ENV_DISABLED}" | awk '{print $1}')

assert_true "Runner exits with code 0 on --canary invocation" "[ ${T4_EXIT} -eq 0 ]"
assert_true "Log indicates CANARY MODE was detected" "echo '${T4_OUT}' | grep -q 'CANARY MODE: Explicit --canary flag detected'"
assert_true "Environment file is completely untouched by canary execution" "[ '${MD5_BEFORE}' = '${MD5_AFTER}' ]"
assert_true "Canary container is completely absent post-execution" "! docker inspect ${CONTAINER_T4} >/dev/null 2>&1"

# ------------------------------------------------------------------------------
# TEST 5: Strict Bundle Pinning & Legacy Hash Rejection
# ------------------------------------------------------------------------------
log_test "5. Strict Bundle Pinning & Fail-Closed on Mismatch"
ENV_VALID="${TEST_DIR}/env_valid"
echo "DLQ_WORKER_ENABLED=true" > "${ENV_VALID}"
echo "PAYMENT_INTERNAL_PROOF_SECRET=dummysecret012345678901234567890123456789" >> "${ENV_VALID}"
chmod 0600 "${ENV_VALID}"

MOCK_BUNDLE_CORRUPT="${TEST_DIR}/mock_corrupt.cjs"
echo "console.log('corrupted');" > "${MOCK_BUNDLE_CORRUPT}"

LOCK_T5="${TEST_DIR}/lock_t5"
set +e
T5_OUT=$(LOCK_FILE="${LOCK_T5}" \
  ENV_FILE="${ENV_VALID}" \
  BUNDLE_FILE="${MOCK_BUNDLE_CORRUPT}" \
  bash "${RUNNER_SCRIPT}" 2>&1)
T5_EXIT=$?
set -e

assert_true "Runner exits with code 1 on bundle checksum mismatch" "[ ${T5_EXIT} -eq 1 ]"
assert_true "Log cites bundle checksum mismatch error" "echo '${T5_OUT}' | grep -q 'Worker bundle checksum mismatch'"
assert_true "Log indicates expected authorized hash c7d3ec..." "echo '${T5_OUT}' | grep -q 'c7d3ec3e938dbed99fd81bb439007879f5fa0fdb5358a4a937706932d5c14299'"

# ------------------------------------------------------------------------------
# TEST 6: Missing Secret Fails Closed
# ------------------------------------------------------------------------------
log_test "6. Missing PAYMENT_INTERNAL_PROOF_SECRET Fails Closed"
ENV_NOSECRET="${TEST_DIR}/env_nosecret"
echo "DLQ_WORKER_ENABLED=true" > "${ENV_NOSECRET}"
chmod 0600 "${ENV_NOSECRET}"

LOCK_T6="${TEST_DIR}/lock_t6"
set +e
T6_OUT=$(LOCK_FILE="${LOCK_T6}" ENV_FILE="${ENV_NOSECRET}" bash "${RUNNER_SCRIPT}" 2>&1)
T6_EXIT=$?
set -e

assert_true "Runner exits with code 1 when secret is missing" "[ ${T6_EXIT} -eq 1 ]"
assert_true "Error message indicates secret missing" "echo '${T6_OUT}' | grep -q 'PAYMENT_INTERNAL_PROOF_SECRET is missing or empty'"

# ------------------------------------------------------------------------------
# TEST 7: Stable flock Mutex & Lock File Non-Unlinking Invariant
# ------------------------------------------------------------------------------
log_test "7. Stable flock Mutex & Non-Unlinking Invariant"
LOCK_T7="${TEST_DIR}/lock_t7"

# Hold flock on LOCK_T7 in background process
(
  exec 200>"${LOCK_T7}"
  flock -x 200
  sleep 4
) &
LOCK_PID=$!
sleep 0.5

set +e
T7_OUT=$(LOCK_FILE="${LOCK_T7}" ENV_FILE="${ENV_VALID}" bash "${RUNNER_SCRIPT}" 2>&1)
T7_EXIT=$?
set -e

wait "${LOCK_PID}" 2>/dev/null || true

assert_true "Runner exits with code 0 when lock is already held" "[ ${T7_EXIT} -eq 0 ]"
assert_true "Log indicates lock held by another instance" "echo '${T7_OUT}' | grep -q 'Exiting cleanly (lock held)'"
assert_true "Stable lock file is never unlinked" "[ -f '${LOCK_T7}' ]"

# ------------------------------------------------------------------------------
# TEST 8: Worker Timeout Enforcement & Deterministic Cleanup
# ------------------------------------------------------------------------------
log_test "8. Bounded Timeout Enforcement (Exit 124 & 0 Orphan Containers)"
MOCK_BUNDLE_SLEEP="${TEST_DIR}/mock_sleep.cjs"
echo "setTimeout(() => {}, 20000);" > "${MOCK_BUNDLE_SLEEP}"
MOCK_SLEEP_HASH=$(sha256sum "${MOCK_BUNDLE_SLEEP}" | awk '{print $1}')

CONTAINER_T8="edclipse_test_timeout_$$"
LOCK_T8="${TEST_DIR}/lock_t8"

set +e
T8_OUT=$(LOCK_FILE="${LOCK_T8}" \
  ENV_FILE="${ENV_VALID}" \
  BUNDLE_FILE="${MOCK_BUNDLE_SLEEP}" \
  EXPECTED_BUNDLE_HASH="${MOCK_SLEEP_HASH}" \
  CONTAINER_NAME="${CONTAINER_T8}" \
  WORKER_TIMEOUT_SEC=2 \
  bash "${RUNNER_SCRIPT}" 2>&1)
T8_EXIT=$?
set -e

assert_true "Runner exits with code 124 on worker timeout" "[ ${T8_EXIT} -eq 124 ]"
assert_true "Log contains timeout alert message" "echo '${T8_OUT}' | grep -q 'Worker TIMED OUT after 2s'"
assert_true "Timed out container is absent from Docker engine" "! docker inspect ${CONTAINER_T8} >/dev/null 2>&1"

# ------------------------------------------------------------------------------
# TEST 9: Clean Worker Execution & Container Absence Verification
# ------------------------------------------------------------------------------
log_test "9. Clean Worker Pass (Exit 0) & Container Absence"
CONTAINER_T9="edclipse_test_clean_$$"
LOCK_T9="${TEST_DIR}/lock_t9"

set +e
T9_OUT=$(LOCK_FILE="${LOCK_T9}" \
  ENV_FILE="${ENV_VALID}" \
  BUNDLE_FILE="${MOCK_BUNDLE_CLEAN}" \
  EXPECTED_BUNDLE_HASH="${MOCK_CLEAN_HASH}" \
  CONTAINER_NAME="${CONTAINER_T9}" \
  WORKER_TIMEOUT_SEC=15 \
  bash "${RUNNER_SCRIPT}" 2>&1)
T9_EXIT=$?
set -e

assert_true "Runner exits with code 0 on clean pass" "[ ${T9_EXIT} -eq 0 ]"
assert_true "Log reports Worker Exit Code: 0 | Cleanup Status: 0" "echo '${T9_OUT}' | grep -q 'Worker Exit Code: 0 | Cleanup Status: 0'"
assert_true "Container is absent from Docker engine post-execution" "! docker inspect ${CONTAINER_T9} >/dev/null 2>&1"

# ------------------------------------------------------------------------------
# TEST 10: Strict Failure Pass (Exit Code 2) & Deterministic Cleanup
# ------------------------------------------------------------------------------
log_test "10. Strict Failure Propagation (Exit Code 2) & Container Absence"
MOCK_BUNDLE_FAIL="${TEST_DIR}/mock_fail.cjs"
echo "console.error('[MockDLQ] Quarantined jobs present'); process.exit(2);" > "${MOCK_BUNDLE_FAIL}"
MOCK_FAIL_HASH=$(sha256sum "${MOCK_BUNDLE_FAIL}" | awk '{print $1}')

CONTAINER_T10="edclipse_test_strict_$$"
LOCK_T10="${TEST_DIR}/lock_t10"

set +e
T10_OUT=$(LOCK_FILE="${LOCK_T10}" \
  ENV_FILE="${ENV_VALID}" \
  BUNDLE_FILE="${MOCK_BUNDLE_FAIL}" \
  EXPECTED_BUNDLE_HASH="${MOCK_FAIL_HASH}" \
  CONTAINER_NAME="${CONTAINER_T10}" \
  WORKER_TIMEOUT_SEC=15 \
  bash "${RUNNER_SCRIPT}" 2>&1)
T10_EXIT=$?
set -e

assert_true "Runner exits with code 2 on strict quarantine pass" "[ ${T10_EXIT} -eq 2 ]"
assert_true "Log reports strict exit code 2 and Cleanup: 0" "echo '${T10_OUT}' | grep -q 'strict exit code 2, Cleanup: 0'"
assert_true "Container is absent from Docker engine post-execution" "! docker inspect ${CONTAINER_T10} >/dev/null 2>&1"

# ------------------------------------------------------------------------------
# TEST 11: Trapped Signal / Interruption Cleanup (SIGTERM)
# ------------------------------------------------------------------------------
log_test "11. Trapped Signal Cleanup (SIGTERM -> docker rm -f -> 0 Residuals)"
CONTAINER_T11="edclipse_test_sigterm_$$"
LOCK_T11="${TEST_DIR}/lock_t11"

# Start runner in background with long-running mock bundle
LOCK_FILE="${LOCK_T11}" \
ENV_FILE="${ENV_VALID}" \
BUNDLE_FILE="${MOCK_BUNDLE_SLEEP}" \
EXPECTED_BUNDLE_HASH="${MOCK_SLEEP_HASH}" \
CONTAINER_NAME="${CONTAINER_T11}" \
WORKER_TIMEOUT_SEC=60 \
bash "${RUNNER_SCRIPT}" > "${TEST_DIR}/t11.log" 2>&1 &
T11_PID=$!

# Wait for container to start
CONTAINER_UP=false
for i in {1..20}; do
  if docker inspect "${CONTAINER_T11}" >/dev/null 2>&1; then
    CONTAINER_UP=true
    break
  fi
  sleep 0.2
done
assert_true "Container started before signal" "[ '${CONTAINER_UP}' = 'true' ]"

# Send SIGTERM to the runner script
kill -TERM "${T11_PID}" 2>/dev/null || true
wait "${T11_PID}" 2>/dev/null || true

assert_true "Runner trapped SIGTERM and removed container" "! docker inspect ${CONTAINER_T11} >/dev/null 2>&1"
assert_true "Log indicates cleanup invoked on trap" "grep -q 'Cleanup invoked (TERM)' '${TEST_DIR}/t11.log'"

# ------------------------------------------------------------------------------
# TEST 12: Cleanup Failure After Clean Worker Run Forces Exit Code 1
# ------------------------------------------------------------------------------
log_test "12. Cleanup Failure After Clean Run Forces Exit Code 1 (Never Exits 0)"
# Setup isolated mock docker environment where:
# - 'docker run' succeeds cleanly (exit 0)
# - 'docker inspect' on post-run check simulates that the container is still present
# - 'docker rm -f' fails or container remains
MOCK_BIN_DIR="${TEST_DIR}/mock_bin"
mkdir -p "${MOCK_BIN_DIR}"

cat > "${MOCK_BIN_DIR}/docker" << 'EOF'
#!/usr/bin/env bash
if [ "$1" = "run" ]; then
  echo "[MockDocker] Container started and exited cleanly (0)"
  exit 0
elif [ "$1" = "inspect" ]; then
  # Simulate container is present in engine!
  echo '{"State": {"Running": false}}'
  exit 0
elif [ "$1" = "rm" ]; then
  # Simulate removal failure!
  echo "[MockDocker] Error: daemon failed to remove container" >&2
  exit 1
else
  /usr/bin/docker "$@"
fi
EOF
chmod +x "${MOCK_BIN_DIR}/docker"

LOCK_T12="${TEST_DIR}/lock_t12"
CONTAINER_T12="edclipse_test_mock_cleanup_$$"

set +e
T12_OUT=$(PATH="${MOCK_BIN_DIR}:${PATH}" \
  LOCK_FILE="${LOCK_T12}" \
  ENV_FILE="${ENV_VALID}" \
  BUNDLE_FILE="${MOCK_BUNDLE_CLEAN}" \
  EXPECTED_BUNDLE_HASH="${MOCK_CLEAN_HASH}" \
  CONTAINER_NAME="${CONTAINER_T12}" \
  WORKER_TIMEOUT_SEC=15 \
  bash "${RUNNER_SCRIPT}" 2>&1)
T12_EXIT=$?
set -e

assert_true "Runner exits with code 1 despite clean worker pass when cleanup fails" "[ ${T12_EXIT} -eq 1 ]"
assert_true "Log reports OPERATIONAL FAILURE" "echo '${T12_OUT}' | grep -q 'OPERATIONAL FAILURE'"
assert_true "Log reports Worker Exit Code: 0 | Cleanup Status: 1" "echo '${T12_OUT}' | grep -q 'Worker Exit Code: 0 | Cleanup Status: 1'"
assert_true "Log reports forced exit code 1" "echo '${T12_OUT}' | grep -q 'Forcing non-zero exit code 1\|Cleanup: 1'"

# ------------------------------------------------------------------------------
# Final Test Summary
# ------------------------------------------------------------------------------
echo -e "\n======================================================================"
echo "FAULT-INJECTION TEST SUITE COMPLETE"
echo "Passed: ${PASSED_COUNT}"
echo "Failed: ${FAILED_COUNT}"
echo "======================================================================"

if [ "${FAILED_COUNT}" -eq 0 ]; then
  echo "ALL ISOLATED FAULT-INJECTION TESTS PASSED (12/12)"
  exit 0
else
  echo "TEST FAILURES DETECTED" >&2
  exit 1
fi
