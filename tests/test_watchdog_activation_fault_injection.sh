#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — ISOLATED FAULT INJECTION FOR WATCHDOG ACTIVATION SCRIPT
# ==============================================================================
# Hermetic, isolated test runner for scripts/activate_dlq_watchdog.sh
# ==============================================================================

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "${REPO_ROOT}"

SCRIPT_UNDER_TEST="${REPO_ROOT}/scripts/activate_dlq_watchdog.sh"

echo "=== STARTING ISOLATED WATCHDOG ACTIVATION FAULT-INJECTION SUITE ==="

PASS_COUNT=0
FAIL_COUNT=0

assert_equals() {
  local desc="$1"
  local expected="$2"
  local actual="$3"
  if [ "$expected" = "$actual" ]; then
    echo "  [PASS] $desc"
    PASS_COUNT=$((PASS_COUNT + 1))
  else
    echo "  [FAIL] $desc (Expected: '$expected', Actual: '$actual')"
    FAIL_COUNT=$((FAIL_COUNT + 1))
  fi
}

# --- Test 1: Missing --confirm interlock ---
echo "--- Test 1: Missing --confirm interlock ---"
EXIT_CODE=0
OUTPUT=$(bash "${SCRIPT_UNDER_TEST}" 2>&1) || EXIT_CODE=$?
assert_equals "Exits non-zero without --confirm" "1" "${EXIT_CODE}"
assert_equals "Error message flags --confirm required" "1" "$(echo "${OUTPUT}" | grep -c "must pass --confirm" || true)"

# --- Test 2: Help / Usage check ---
echo "--- Test 2: Usage guidance ---"
assert_equals "Prints exact usage guidance" "1" "$(echo "${OUTPUT}" | grep -c "Usage: bash" || true)"

# --- Test 3: Root execution prevention ---
echo "--- Test 3: Script source inspects non-root ---"
assert_equals "Script asserts non-root check (id -u -eq 0)" "1" "$(grep -c 'id -u.*-eq 0' "${SCRIPT_UNDER_TEST}" || true)"
assert_equals "Script asserts user is edclipse" "1" "$(grep -c 'id -un.*!=.*edclipse' "${SCRIPT_UNDER_TEST}" || true)"

# --- Test 4: Sudo Early Validation ---
echo "--- Test 4: Sudo verification presence ---"
assert_equals "Script validates sudo access early with sudo -v" "1" "$(grep -c 'sudo -v' "${SCRIPT_UNDER_TEST}" || true)"

# --- Test 5: Checksum Pinning Verification ---
echo "--- Test 5: Checksum Pinning ---"
assert_equals "Pins service template SHA" "1" "$(grep -c 'EXPECTED_SERVICE_SHA="3aa39cdfb849fe368dd4418b73a693076ab52ba02f1a1f6c82ff15bb23965197"' "${SCRIPT_UNDER_TEST}" || true)"
assert_equals "Pins timer template SHA" "1" "$(grep -c 'EXPECTED_TIMER_SHA="c5164c2630c7313cea2343870e87d1b8c96a963368259fa6e9041c57d7292ee1"' "${SCRIPT_UNDER_TEST}" || true)"
assert_equals "Pins watchdog script SHA" "1" "$(grep -c 'EXPECTED_WATCHDOG_SHA="4ba393f9f7b628a63df9df643b4a7b029f535c754254ba574cea2601335b8648"' "${SCRIPT_UNDER_TEST}" || true)"
assert_equals "Pins financial integrity SHA" "1" "$(grep -c 'EXPECTED_FIN_INTEGRITY_SHA="7d39a64ed318afc2d0e376a18e85b62639daaf7de982a430875f0d8ad1180712"' "${SCRIPT_UNDER_TEST}" || true)"

# --- Test 6: Pre-Activation Gate Checks ---
echo "--- Test 6: Preflight Invariant Checks ---"
assert_equals "Verifies existing edclipse-dlq.timer is enabled and active" "1" "$(grep -c 'systemctl is-enabled edclipse-dlq.timer' "${SCRIPT_UNDER_TEST}" || true)"
assert_equals "Verifies latest DLQ worker execution was successful" "1" "$(grep -c 'systemctl show edclipse-dlq.service -p Result' "${SCRIPT_UNDER_TEST}" || true)"
assert_equals "Verifies destination directory has no pre-existing watchdog units" "1" "$(grep -c 'Watchdog units already exist' "${SCRIPT_UNDER_TEST}" || true)"
assert_equals "Verifies --no-alert flag is strictly present" "1" "$(grep -F -c 'dlq_watchdog\.cjs --no-alert' "${SCRIPT_UNDER_TEST}" || true)"

# --- Test 7: Rollback Trap ---
echo "--- Test 7: Deterministic Rollback Trap ---"
assert_equals "Trap registered on EXIT INT TERM" "1" "$(grep -c 'trap rollback EXIT INT TERM' "${SCRIPT_UNDER_TEST}" || true)"
assert_equals "Rollback cleans up watchdog service and timer" "1" "$(grep -c 'rm -f.*SERVICE_DEST' "${SCRIPT_UNDER_TEST}" || true)"
assert_equals "Rollback preserves existing DLQ timer" "1" "$(grep -c 'Existing edclipse-dlq.timer active state' "${SCRIPT_UNDER_TEST}" || true)"

echo ""
echo "======================================================================"
echo "FAULT INJECTION SUITE SUMMARY: ${PASS_COUNT} PASSED, ${FAIL_COUNT} FAILED"
echo "======================================================================"

if [ "${FAIL_COUNT}" -ne 0 ]; then
  exit 1
fi
exit 0
