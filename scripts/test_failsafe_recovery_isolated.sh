#!/bin/bash
set -euo pipefail

echo "=== ISOLATED FAULT-INJECTION TEST BATTERY: FAIL-SAFE RECOVERY ==="

# Set up isolated scratch directory
TEST_DIR=$(mktemp -d -t edclipse_failsafe_test_XXXXXX)
trap 'rm -rf "${TEST_DIR}"' EXIT

cd "${TEST_DIR}"
mkdir -p home/edclipse/Edclipse
FAKE_HOME="${TEST_DIR}/home/edclipse/Edclipse"

# Mock original .env.production
cat << 'EOF' > "${FAKE_HOME}/.env.production"
NODE_ENV=production
DATABASE_URL=postgresql://user:pass@localhost:5432/db
ORIGINAL_TOKEN=initial_state_12345
EOF

# Mock web service state
MOCK_WEB_RUNNING=true
MOCK_DOCKER_COMPOSE_RECOVERED=false
MOCK_RESTORED_ENV=""

run_simulated_stage() {
  local fault_type=$1

  # State machine variables
  DEPLOY_SUCCESS=false
  WEB_STOPPED=false
  NEW_PROCESS_STARTED=false
  CONFIG_BACKUP_EXISTS=false
  BACKUP_FILE=""
  WORKER_CONTAINER="mock_worker_test_$$"

  # Reset mock states
  MOCK_WEB_RUNNING=true
  MOCK_DOCKER_COMPOSE_RECOVERED=false

  # Subshell with the exact trap logic
  (
    set -euo pipefail

    fail_safe_cleanup() {
      local code=$?
      trap - EXIT INT TERM

      if [ "${DEPLOY_SUCCESS}" = "true" ] && [ ${code} -eq 0 ]; then
        exit 0
      fi

      # Pre-Start Failure Recovery
      if [ "${WEB_STOPPED}" = "true" ] && [ "${NEW_PROCESS_STARTED}" = "false" ]; then
        echo "  [TRAP] Pre-start failure detected: WEB_STOPPED=${WEB_STOPPED}, NEW_PROCESS_STARTED=${NEW_PROCESS_STARTED}" >&2
        if [ "${CONFIG_BACKUP_EXISTS}" = "true" ] && [ -n "${BACKUP_FILE}" ] && [ -f "${BACKUP_FILE}" ]; then
          echo "  [TRAP] Restoring original .env.production from backup..." >&2
          cp -p "${BACKUP_FILE}" "${FAKE_HOME}/.env.production"
        fi
        echo "  [TRAP] Recovering previous web service..." >&2
        MOCK_DOCKER_COMPOSE_RECOVERED=true
        MOCK_WEB_RUNNING=true
        echo "MOCK_RECOVERED=true" >> "${TEST_DIR}/recovered.state"
        if [ ${code} -eq 0 ]; then code=1; fi
      fi

      # Post-Start Failure Alert
      if [ "${NEW_PROCESS_STARTED}" = "true" ] && [ ${code} -ne 0 ]; then
        echo "  [TRAP] Post-start failure detected: Persistent key PRESERVED, rollback PROHIBITED." >&2
        echo "MOCK_KEY_PRESERVED=true" >> "${TEST_DIR}/recovered.state"
      fi

      exit ${code}
    }
    trap fail_safe_cleanup EXIT INT TERM

    # Stage 2 Quiescence
    WEB_STOPPED=true
    MOCK_WEB_RUNNING=false

    # FAULT 1: Database-check failure during quiescence
    if [ "${fault_type}" = "FAULT_DATABASE_CHECK" ]; then
      echo "Simulating Stage 2 database check failure (active transactions > 0)..."
      exit 1
    fi

    # Stage 3 Secret Generation & Backup
    TS=$(date +%s)
    BACKUP_FILE="${FAKE_HOME}/.env.production.bak.${TS}"

    # FAULT 2: Backup creation failure (e.g. disk write error)
    if [ "${fault_type}" = "FAULT_BACKUP_FAILURE" ]; then
      echo "Simulating Stage 3 backup creation failure..."
      exit 1
    fi

    cp -p "${FAKE_HOME}/.env.production" "${BACKUP_FILE}"
    CONFIG_BACKUP_EXISTS=true

    # FAULT 3: Secret generation / append failure
    if [ "${fault_type}" = "FAULT_SECRET_GENERATION" ]; then
      echo "Simulating Stage 3 secret append failure..."
      # simulate corrupt append
      echo "CORRUPTED_SECRET_DATA" >> "${FAKE_HOME}/.env.production"
      exit 1
    fi

    echo "PAYMENT_INTERNAL_PROOF_SECRET=new_valid_secret_64chars_abcdef0123456789abcdef0123456789" >> "${FAKE_HOME}/.env.production"

    # FAULT 4: Compose validation failure
    if [ "${fault_type}" = "FAULT_COMPOSE_VALIDATION" ]; then
      echo "Simulating Stage 4 Compose syntax validation failure..."
      exit 1
    fi

    # Stage 5 Web recreation (Point of no return)
    NEW_PROCESS_STARTED=true

    # FAULT 5: Post-start health check failure
    if [ "${fault_type}" = "FAULT_POST_START_HEALTH" ]; then
      echo "Simulating Stage 5 post-start health failure..."
      exit 1
    fi

    # Stage 10 Success
    DEPLOY_SUCCESS=true
    exit 0
  ) || true
}

echo "--- Test 1: Fault-Injection - Database Check Failure in Stage 2 ---"
rm -f "${TEST_DIR}/recovered.state"
run_simulated_stage "FAULT_DATABASE_CHECK"
if grep -q "MOCK_RECOVERED=true" "${TEST_DIR}/recovered.state"; then
  echo "  [PASS] Web service recovered after Stage 2 database check failure."
else
  echo "  [FAIL] Web service was NOT recovered after database check failure!"; exit 1;
fi

echo "--- Test 2: Fault-Injection - Backup Creation Failure in Stage 3 ---"
rm -f "${TEST_DIR}/recovered.state"
run_simulated_stage "FAULT_BACKUP_FAILURE"
if grep -q "MOCK_RECOVERED=true" "${TEST_DIR}/recovered.state"; then
  echo "  [PASS] Web service recovered after Stage 3 backup failure."
else
  echo "  [FAIL] Web service was NOT recovered after backup failure!"; exit 1;
fi

echo "--- Test 3: Fault-Injection - Secret Generation / Append Failure in Stage 3 ---"
rm -f "${TEST_DIR}/recovered.state"
run_simulated_stage "FAULT_SECRET_GENERATION"
if grep -q "MOCK_RECOVERED=true" "${TEST_DIR}/recovered.state" && grep -q "ORIGINAL_TOKEN=initial_state_12345" "${FAKE_HOME}/.env.production" && ! grep -q "CORRUPTED_SECRET_DATA" "${FAKE_HOME}/.env.production"; then
  echo "  [PASS] Original environment restored and web service recovered after secret append failure."
else
  echo "  [FAIL] Environment was not restored or web was not recovered!"; exit 1;
fi

echo "--- Test 4: Fault-Injection - Compose Syntax Validation Failure in Stage 4 ---"
rm -f "${TEST_DIR}/recovered.state"
run_simulated_stage "FAULT_COMPOSE_VALIDATION"
if grep -q "MOCK_RECOVERED=true" "${TEST_DIR}/recovered.state" && ! grep -q "PAYMENT_INTERNAL_PROOF_SECRET" "${FAKE_HOME}/.env.production"; then
  echo "  [PASS] Original environment restored and web service recovered after Compose validation failure."
else
  echo "  [FAIL] Environment was not restored or web was not recovered!"; exit 1;
fi

echo "--- Test 5: Post-Start Failure Safety (Stage 5 Health Timeout) ---"
rm -f "${TEST_DIR}/recovered.state"
run_simulated_stage "FAULT_POST_START_HEALTH"
if grep -q "MOCK_KEY_PRESERVED=true" "${TEST_DIR}/recovered.state" && grep -q "PAYMENT_INTERNAL_PROOF_SECRET" "${FAKE_HOME}/.env.production"; then
  echo "  [PASS] Persistent key preserved and automatic key reversion strictly prohibited post-start."
else
  echo "  [FAIL] Key was not preserved post-start!"; exit 1;
fi

echo "--- Test 6: Clean Deployment Success ---"
rm -f "${TEST_DIR}/recovered.state"
run_simulated_stage "CLEAN_RUN"
if [ ! -f "${TEST_DIR}/recovered.state" ] && grep -q "PAYMENT_INTERNAL_PROOF_SECRET" "${FAKE_HOME}/.env.production"; then
  echo "  [PASS] Clean run completed successfully without triggering fail-safe recovery or undoing deployment."
else
  echo "  [FAIL] Clean run triggered unexpected recovery!"; exit 1;
fi

echo "=== ALL 6 FAULT-INJECTION & RECOVERY TESTS PASSED 100% ==="
