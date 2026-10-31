#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — ISOLATED CRON WRAPPER RELIABILITY & CLEANUP TEST SUITE
# Tests trap cleanup, signal handling, exit codes, transport errors, and locking
# Zero connection to external email providers.
# ==============================================================================
set -eo pipefail

echo "=============================================================================="
echo "RUNNING ISOLATED CRON WRAPPER RELIABILITY TEST SUITE"
echo "Timestamp: $(date -u '+%Y-%m-%d %H:%M:%S UTC')"
echo "=============================================================================="

TEST_DIR=$(mktemp -d /tmp/edclipse_cron_test_XXXXXX)
chmod 700 "$TEST_DIR"

cleanup_test_dir() {
  rm -rf "$TEST_DIR"
}
trap cleanup_test_dir EXIT

MOCK_ENV="${TEST_DIR}/mock.env"
MOCK_LOCK="${TEST_DIR}/mock.lock"
MOCK_LOG="${TEST_DIR}/mock.log"
MOCK_WRAPPER="${TEST_DIR}/wrapper_under_test.sh"

# Copy the real wrapper script and adapt path variables for test isolation
sed \
  -e "s|ENV_FILE=.*|ENV_FILE=\"${MOCK_ENV}\"|" \
  -e "s|LOCK_FILE=.*|LOCK_FILE=\"${MOCK_LOCK}\"|" \
  -e "s|LOG_FILE=.*|LOG_FILE=\"${MOCK_LOG}\"|" \
  -e "s|LOCK_DIR=.*|LOCK_DIR=\"${TEST_DIR}/locks\"|" \
  -e "s|LOG_DIR=.*|LOG_DIR=\"${TEST_DIR}/logs\"|" \
  scripts/cron_subscription_expiry.sh > "$MOCK_WRAPPER"
chmod 700 "$MOCK_WRAPPER"

echo "=== 1. Shell Syntax Validation ==="
bash -n scripts/cron_subscription_expiry.sh
bash -n "$MOCK_WRAPPER"
echo "PASS: Shell syntax 100% valid."

echo ""
echo "=== 2. Missing Environment File Test ==="
rm -f "$MOCK_ENV"
set +e
bash "$MOCK_WRAPPER"
CODE=$?
set -e
if [ "$CODE" -eq 1 ]; then
  echo "PASS: Missing env file exits with code 1 (got $CODE)."
else
  echo "FAIL: Expected code 1, got $CODE."
  exit 1
fi

echo ""
echo "=== 3. Invalid Secret Length Test ==="
echo "CRON_SECRET=short_secret" > "$MOCK_ENV"
chmod 600 "$MOCK_ENV"
set +e
bash "$MOCK_WRAPPER"
CODE=$?
set -e
if [ "$CODE" -eq 41 ]; then
  echo "PASS: Invalid secret exits with code 41 (got $CODE)."
else
  echo "FAIL: Expected code 41, got $CODE."
  exit 1
fi

echo ""
echo "=== 4. Anti-Overlapping Concurrency Lock (flock) Test ==="
echo "CRON_SECRET=test_secret_1234567890abcdef1234567890abcdef" > "$MOCK_ENV"
chmod 600 "$MOCK_ENV"
mkdir -p "${TEST_DIR}/locks"
# Hold lock externally in a subshell background process
(
  exec 200>"$MOCK_LOCK"
  flock 200
  sleep 2
) &
LOCK_PID=$!
sleep 0.2

set +e
bash "$MOCK_WRAPPER"
CODE=$?
set -e
wait $LOCK_PID || true

if [ "$CODE" -eq 49 ]; then
  echo "PASS: Overlapping invocation detected; exited with code 49."
else
  echo "FAIL: Expected code 49 for lock contention, got $CODE."
  exit 1
fi

echo ""
echo "=== 5. Transport Failure / Connection Error Cleanup Test ==="
# Test with a mock script that points TARGET_URL to an unreachable port
TEST_MOCK_TRANSPORT="${TEST_DIR}/transport_test.sh"
sed 's|TARGET_URL=.*|TARGET_URL="http://127.0.0.1:49991/api/cron/subscription-expiry"|' "$MOCK_WRAPPER" > "$TEST_MOCK_TRANSPORT"
chmod 700 "$TEST_MOCK_TRANSPORT"

PRE_TMP_COUNT=$(find /tmp -maxdepth 1 -name 'edclipse_cron_work_*' | wc -l)

set +e
bash "$TEST_MOCK_TRANSPORT"
CODE=$?
set -e

POST_TMP_COUNT=$(find /tmp -maxdepth 1 -name 'edclipse_cron_work_*' | wc -l)

if [ "$CODE" -eq 1 ]; then
  echo "PASS: Connection failure exited with code 1 (got $CODE)."
else
  echo "FAIL: Expected code 1 for transport error, got $CODE."
  exit 1
fi

if [ "$PRE_TMP_COUNT" -eq "$POST_TMP_COUNT" ]; then
  echo "PASS: Trap cleanup verified. Zero orphaned temporary directories in /tmp (pre=$PRE_TMP_COUNT, post=$POST_TMP_COUNT)."
else
  echo "FAIL: Temporary directories leaked! pre=$PRE_TMP_COUNT, post=$POST_TMP_COUNT."
  exit 1
fi

echo ""
echo "=== 6. SIGTERM / Interruption Trap Cleanup Test ==="
# Test with a mock script where curl is replaced with a trap-responsive sleep
TEST_MOCK_SIG="${TEST_DIR}/sig_test.sh"
sed 's|HTTP_CODE=\$(curl.*|sleep 10 \& wait \$!|' "$MOCK_WRAPPER" > "$TEST_MOCK_SIG"
chmod 700 "$TEST_MOCK_SIG"

PRE_SIG_TMP=$(find /tmp -maxdepth 1 -name 'edclipse_cron_work_*' | wc -l)

bash "$TEST_MOCK_SIG" &
RUN_PID=$!

# Wait until the temporary directory is created by the script
for i in {1..20}; do
  CUR_TMP=$(find /tmp -maxdepth 1 -name 'edclipse_cron_work_*' | wc -l)
  if [ "$CUR_TMP" -gt "$PRE_SIG_TMP" ]; then
    break
  fi
  sleep 0.1
done

# Send SIGTERM to the running wrapper process
kill -TERM "$RUN_PID" 2>/dev/null || true
wait "$RUN_PID" 2>/dev/null || true

POST_SIG_TMP=$(find /tmp -maxdepth 1 -name 'edclipse_cron_work_*' | wc -l)

if [ "$PRE_SIG_TMP" -eq "$POST_SIG_TMP" ]; then
  echo "PASS: Interruption trap cleanup verified. Temporary directories removed on SIGTERM (pre=$PRE_SIG_TMP, post=$POST_SIG_TMP)."
else
  echo "FAIL: Temporary directories leaked on SIGTERM! pre=$PRE_SIG_TMP, post=$POST_SIG_TMP."
  exit 1
fi

echo ""
echo "=== 7. Credential Confidentiality & Logging Verification ==="
# Check that the test secret NEVER appears in any mock log file
if grep -q "test_secret" "$MOCK_LOG" 2>/dev/null; then
  echo "FAIL: Secret detected in log output!"
  exit 1
else
  echo "PASS: CRON_SECRET strictly absent from log files."
fi

echo ""
echo "=============================================================================="
echo "ALL ISOLATED RELIABILITY TESTS PASSED (7 / 7 GREEN)"
echo "=============================================================================="
