#!/bin/bash
set -euo pipefail

echo "=== ISOLATED BASH TEST: WORKER EXIT CODE & CLEANUP STATUS EVALUATION ==="

WORKER_CONTAINER="test_worker_cleanup_eval_$$"

# Mock Docker function for isolated testing
run_test_case() {
  local mock_worker_exit=$1
  local mock_rm_fail=$2
  local mock_still_present=$3

  WORKER_EXIT=${mock_worker_exit}
  CLEANUP_STATUS=0

  # Simulate checking if container exists
  if [ "${mock_still_present}" = "true" ] || [ "${mock_rm_fail}" = "true" ]; then
    # Simulate docker rm attempt
    if [ "${mock_rm_fail}" = "true" ]; then
      echo "Simulated error: docker rm -f failed" >&2
      CLEANUP_STATUS=1
    fi
  fi

  # Simulate final inspect
  if [ "${mock_still_present}" = "true" ]; then
    echo "Simulated inspect: container still present" >&2
    CLEANUP_STATUS=1
  fi

  echo "Worker Exit Code: ${WORKER_EXIT} | Cleanup Status: ${CLEANUP_STATUS}"

  if [ ${WORKER_EXIT} -ne 0 ]; then
    return ${WORKER_EXIT}
  fi

  if [ ${CLEANUP_STATUS} -ne 0 ]; then
    return 1
  fi

  return 0
}

# Test Case 1: Worker 0, Cleanup 0 -> Exit 0
set +e
run_test_case 0 false false
RES=$?
set -e
if [ $RES -ne 0 ]; then echo "FAILED Case 1"; exit 1; fi
echo "PASS Case 1: (0, 0) -> Exit 0"

# Test Case 2: Worker 2, Cleanup 0 -> Exit 2
set +e
run_test_case 2 false false
RES=$?
set -e
if [ $RES -ne 2 ]; then echo "FAILED Case 2"; exit 1; fi
echo "PASS Case 2: (2, 0) -> Exit 2"

# Test Case 3: Worker 0, Cleanup 1 (rm fail) -> Exit 1
set +e
run_test_case 0 true false
RES=$?
set -e
if [ $RES -ne 1 ]; then echo "FAILED Case 3"; exit 1; fi
echo "PASS Case 3: (0, 1) -> Exit 1"

# Test Case 4: Worker 0, Cleanup 1 (still present) -> Exit 1
set +e
run_test_case 0 false true
RES=$?
set -e
if [ $RES -ne 1 ]; then echo "FAILED Case 4"; exit 1; fi
echo "PASS Case 4: (0, 1) -> Exit 1"

# Test Case 5: Worker 124 (timeout), Cleanup 0 -> Exit 124
set +e
run_test_case 124 false false
RES=$?
set -e
if [ $RES -ne 124 ]; then echo "FAILED Case 5"; exit 1; fi
echo "PASS Case 5: (124, 0) -> Exit 124"

echo "=== ALL BASH ISOLATED CASES PASSED 100% ==="
