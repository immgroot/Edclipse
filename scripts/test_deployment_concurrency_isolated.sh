#!/bin/bash
set -euo pipefail

echo "=== ISOLATED CONCURRENCY & TRAP NON-INTERFERENCE BATTERY ==="

TEST_DIR=$(mktemp -d -t edclipse_concurrency_test_XXXXXX)
trap 'rm -rf "${TEST_DIR}"' EXIT

cd "${TEST_DIR}"
LOCK_FILE="${TEST_DIR}/test_flock.lock"
STATE_FILE="${TEST_DIR}/shared_state.txt"
MUTATION_LOG="${TEST_DIR}/mutation_attempts.log"
touch "${LOCK_FILE}"
echo "ORIGINAL_STATE" > "${STATE_FILE}"

# Subshell simulating the exact production script logic
simulate_deployment_process() {
  local proc_name=$1
  local hold_seconds=$2
  local should_fail_prestart=$3

  (
    set -euo pipefail

    LOCK_ACQUIRED=false
    DEPLOY_SUCCESS=false
    WEB_STOPPED=false
    NEW_PROCESS_STARTED=false
    CONFIG_BACKUP_EXISTS=false

    fail_safe_cleanup() {
      local code=$?
      trap - EXIT INT TERM

      # Safety Invariant: If this invocation did not acquire the lock, touch nothing!
      if [ "${LOCK_ACQUIRED:-false}" != "true" ]; then
        echo "${proc_name}: Unlocked invocation exiting cleanly without touching any state (Code: ${code})" >> "${MUTATION_LOG}"
        exit ${code}
      fi

      if [ "${DEPLOY_SUCCESS}" = "true" ] && [ ${code} -eq 0 ]; then
        echo "${proc_name}: Successful deployment; no recovery triggered" >> "${MUTATION_LOG}"
        exit 0
      fi

      if [ "${WEB_STOPPED}" = "true" ] && [ "${NEW_PROCESS_STARTED}" = "false" ]; then
        echo "${proc_name}: Pre-start failure recovery executed" >> "${MUTATION_LOG}"
        echo "RECOVERED_STATE" > "${STATE_FILE}"
        if [ ${code} -eq 0 ]; then code=1; fi
      fi

      exit ${code}
    }
    trap fail_safe_cleanup EXIT INT TERM

    # Early lock acquisition
    exec 200>"${LOCK_FILE}"
    if ! flock -n 200; then
      echo "${proc_name}: Lock acquisition failed (Code 1); exiting immediately" >&2
      exit 1
    fi
    LOCK_ACQUIRED=true
    echo "${proc_name}: Acquired lock successfully" >> "${MUTATION_LOG}"

    # Stage 1 Preflight (simulated)
    # Stage 2 Quiescence
    WEB_STOPPED=true
    echo "MUTATED_BY_${proc_name}" > "${STATE_FILE}"

    if [ "${should_fail_prestart}" = "true" ]; then
      echo "${proc_name}: Pre-start failure injected!" >&2
      exit 1
    fi

    # Hold lock to simulate multi-stage execution
    sleep "${hold_seconds}"

    # Stage 5 Web recreation (Point of no return)
    NEW_PROCESS_STARTED=true

    # Stage 10 Success
    DEPLOY_SUCCESS=true
    echo "${proc_name}: Completed successfully" >> "${MUTATION_LOG}"
    exit 0
  )
}

echo "--- Test 1: Authorized Process 1 acquires lock and runs ---"
# Launch Process 1 in background (holds lock for 3s)
simulate_deployment_process "PROC_1" 3 false &
PID_1=$!
sleep 0.5

echo "--- Test 2: Concurrent Process 2 attempts invocation during Process 1 execution ---"
# Launch Process 2 concurrently: must fail to acquire lock immediately and exit 1
set +e
simulate_deployment_process "PROC_2" 1 false
EXIT_PROC_2=$?
set -e

if [ ${EXIT_PROC_2} -eq 1 ]; then
  echo "  [PASS] Process 2 was blocked immediately by early flock (Exit code: 1)"
else
  echo "  [FAIL] Process 2 was not blocked! Exit code: ${EXIT_PROC_2}"; exit 1
fi

# Verify Process 2's trap did not modify state or execute recovery
if grep -q "PROC_2: Unlocked invocation exiting cleanly without touching any state" "${MUTATION_LOG}"; then
  echo "  [PASS] Process 2 trap safely recognized LOCK_ACQUIRED=false and touched zero state"
else
  echo "  [FAIL] Process 2 trap ran unauthorized recovery!"; exit 1
fi

# Wait for Process 1 to complete cleanly
wait ${PID_1}
EXIT_PROC_1=$?
if [ ${EXIT_PROC_1} -eq 0 ]; then
  echo "  [PASS] Process 1 completed all stages undisturbed and exited cleanly (Exit code: 0)"
else
  echo "  [FAIL] Process 1 failed! Exit code: ${EXIT_PROC_1}"; exit 1
fi

# Verify Process 1 completed
if grep -q "PROC_1: Completed successfully" "${MUTATION_LOG}"; then
  echo "  [PASS] Process 1 deployment preserved without trap interference"
else
  echo "  [FAIL] Process 1 was disrupted!"; exit 1
fi

echo "--- Test 3: Subsequent Process 3 acquires the same stable lock after Process 1 terminates ---"
# Process 3 runs after Process 1 releases lock
set +e
simulate_deployment_process "PROC_3" 0.5 false
EXIT_PROC_3=$?
set -e

if [ ${EXIT_PROC_3} -eq 0 ]; then
  echo "  [PASS] Process 3 cleanly acquired lock on stable file without unlinking"
else
  echo "  [FAIL] Process 3 failed to acquire lock! Exit code: ${EXIT_PROC_3}"; exit 1
fi

echo "--- Test 4: Authorized Process 4 fails pre-start while holding lock ---"
# Process 4 holds lock, experiences pre-start failure, recovers state while holding lock, then exits
set +e
simulate_deployment_process "PROC_4" 1 true
EXIT_PROC_4=$?
set -e

if [ ${EXIT_PROC_4} -eq 1 ]; then
  echo "  [PASS] Process 4 failed pre-start cleanly (Exit code: 1)"
else
  echo "  [FAIL] Process 4 unexpected exit code: ${EXIT_PROC_4}"; exit 1
fi

if grep -q "PROC_4: Pre-start failure recovery executed" "${MUTATION_LOG}" && grep -q "RECOVERED_STATE" "${STATE_FILE}"; then
  echo "  [PASS] Process 4 fail-safe recovery executed cleanly while holding lock"
else
  echo "  [FAIL] Process 4 did not recover state!"; exit 1
fi

echo "=== ALL CONCURRENCY & TRAP ISOLATION TESTS PASSED 100% ==="
