#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — DLQ WATCHDOG & RECOVERY ISOLATED FAULT INJECTION SUITE (DIRECTIVE 47)
# ==============================================================================
# Standalone shell runner for test_dlq_watchdog_isolated.cjs
# ==============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

echo "======================================================================"
echo "RUNNING ISOLATED DLQ WATCHDOG FAULT-INJECTION TEST SUITE"
echo "======================================================================"

cd "${PROJECT_ROOT}"

if ! command -v node >/dev/null 2>&1; then
  echo "[-] ERROR: Node.js is required to execute isolated test suite." >&2
  exit 1
fi

node tests/test_dlq_watchdog_isolated.cjs
TEST_EXIT=$?

if [ "${TEST_EXIT}" -eq 0 ]; then
  echo ">>> ALL WATCHDOG AND RECOVERY ASSERTIONS PASSED (100% GREEN) <<<"
else
  echo "[-] TEST SUITE FAILED (exit code: ${TEST_EXIT})" >&2
  exit "${TEST_EXIT}"
fi
