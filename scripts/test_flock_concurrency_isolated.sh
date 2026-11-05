#!/bin/bash
set -euo pipefail

echo "=== ISOLATED TEST: OS FLOCK MUTUAL EXCLUSION & STABLE LOCK INODE ==="
LOCK_FILE="/tmp/edclipse_flock_test_$(date +%s).lock"
touch "${LOCK_FILE}"
chmod 0600 "${LOCK_FILE}"

exec 200>"${LOCK_FILE}"
flock -n 200 || { echo "FAIL: Process 1 could not acquire lock"; exit 1; }
echo "[PASS] Process 1 acquired flock on descriptor 200."

# Attempt concurrent acquisition by Process 2 (Must FAIL)
set +e
(
  exec 201>"${LOCK_FILE}"
  flock -n 201
) 2>/dev/null
CONCURRENT_EXIT=$?
set -e

echo "Process 2 concurrent acquisition exit code: ${CONCURRENT_EXIT}"
[ "${CONCURRENT_EXIT}" -ne 0 ] || { echo "FAIL: Concurrency interlock broken! Process 2 acquired lock"; exit 1; }
echo "[PASS] Process 2 was blocked from acquiring lock while Process 1 held it."

# Simulate Process 1 completion and closing descriptor 200 (WITHOUT UNLINKING)
exec 200>&-
echo "[PASS] Process 1 released lock descriptor without unlinking lock file."

# Verify lock file still exists
[ -f "${LOCK_FILE}" ] || { echo "FAIL: Lock file was unlinked!"; exit 1; }

# Process 3 attempts acquisition on the same stable lock file (Must SUCCEED)
exec 202>"${LOCK_FILE}"
flock -n 202 || { echo "FAIL: Process 3 could not acquire lock on released stable file"; exit 1; }
echo "[PASS] Process 3 acquired lock on same stable lock file."
exec 202>&-

# Cleanup test file after test completes
rm -f "${LOCK_FILE}"
echo "=== ALL OS LOCKING TESTS PASSED 100% ==="
