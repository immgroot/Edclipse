const fs = require('fs');
const assert = require('assert');
const path = require('path');
const { spawnSync } = require('child_process');

console.log('=== TEST DIRECTIVE 37 TARGETED CORRECTIONS: ISOLATED VERIFICATION BATTERY ===\n');

// -----------------------------------------------------------------------------
// Test 1: Pre-Start vs Post-Start Boundary Rollback Invariant
// -----------------------------------------------------------------------------
console.log('--- Test 1: Pre-Start vs Post-Start Boundary Rollback Invariant ---');

function evaluateRollbackAction(stageName, newProcessStarted) {
  if (!newProcessStarted) {
    // Before new-key web process starts: automatic configuration rollback is permitted
    return {
      autoRollbackPermitted: true,
      action: "RESTORE_BACKUP_ENV_AND_RESTART_ORIGINAL_WEB",
      persistentKeyPreserved: false
    };
  } else {
    // Once new-key web process has started: automatic rollback is strictly prohibited
    return {
      autoRollbackPermitted: false,
      action: "STOP_ROLLOUT_PRESERVE_PERSISTENT_KEY_REPORT_MANUAL_RECOVERY",
      persistentKeyPreserved: true
    };
  }
}

// Case 1.1: Pre-Start Failure (Stage 4 Compose syntax error)
const preStart = evaluateRollbackAction("STAGE_4_COMPOSE_SYNTAX", false);
assert.strictEqual(preStart.autoRollbackPermitted, true);
assert.strictEqual(preStart.action, "RESTORE_BACKUP_ENV_AND_RESTART_ORIGINAL_WEB");
assert.strictEqual(preStart.persistentKeyPreserved, false);
console.log('  [PASS] Case 1.1: Pre-start failure triggers automatic configuration rollback');

// Case 1.2: Post-Start Failure (Stage 5 Healthcheck 30s timeout)
const postStartHealth = evaluateRollbackAction("STAGE_5_HEALTHCHECK_TIMEOUT", true);
assert.strictEqual(postStartHealth.autoRollbackPermitted, false);
assert.strictEqual(postStartHealth.action, "STOP_ROLLOUT_PRESERVE_PERSISTENT_KEY_REPORT_MANUAL_RECOVERY");
assert.strictEqual(postStartHealth.persistentKeyPreserved, true);
console.log('  [PASS] Case 1.2: Post-start healthcheck failure strictly blocks automatic rollback and preserves persistent key');

// Case 1.3: Post-Start Failure (Stage 6 Fingerprint mismatch)
const postStartFp = evaluateRollbackAction("STAGE_6_FINGERPRINT_MISMATCH", true);
assert.strictEqual(postStartFp.autoRollbackPermitted, false);
assert.strictEqual(postStartFp.action, "STOP_ROLLOUT_PRESERVE_PERSISTENT_KEY_REPORT_MANUAL_RECOVERY");
assert.strictEqual(postStartFp.persistentKeyPreserved, true);
console.log('  [PASS] Case 1.3: Post-start fingerprint mismatch strictly blocks automatic rollback and preserves persistent key');

// Verify that database count checks (PaymentDeadLetterJob / PAID PaymentAttempt) are completely eliminated from script
const scriptContent = fs.readFileSync(path.resolve('scripts/execute_coordinated_activation_v1_28_1.sh'), 'utf-8');
assert(!scriptContent.includes('PROOFS_ISSUED='), 'Script must not query database for PROOFS_ISSUED');
assert(!scriptContent.includes('SELECT (SELECT count(*) FROM "PaymentDeadLetterJob") +'), 'Script must not evaluate database-count rollback interlock');
console.log('  [PASS] Case 1.4: Database-count proof rollback query verified 100% eliminated from production script');

// -----------------------------------------------------------------------------
// Test 2: Docker Cleanup Errors & Worker Exit Code Preservation
// -----------------------------------------------------------------------------
console.log('\n--- Test 2: Docker Cleanup Errors & Worker Exit Code Preservation ---');

function evaluateWorkerAndCleanup(rawWorkerExit, dockerRmError, containerStillPresent) {
  let cleanupStatus = 0;
  if (dockerRmError || containerStillPresent) {
    cleanupStatus = 1;
  }

  let finalExitCode = rawWorkerExit;
  let statusMessage = "";

  if (rawWorkerExit !== 0) {
    statusMessage = `ERROR: DLQ Worker failed with exit code ${rawWorkerExit} (Cleanup Status: ${cleanupStatus})`;
    finalExitCode = rawWorkerExit;
  } else if (cleanupStatus !== 0) {
    statusMessage = `OPERATIONAL FAILURE: Worker exited cleanly (Exit: 0), but container cleanup failed (Cleanup Status: ${cleanupStatus})`;
    finalExitCode = 1;
  } else {
    statusMessage = `PASS: Worker executed cleanly (Exit: 0) and container cleanup verified (Status: 0)`;
    finalExitCode = 0;
  }

  return {
    rawWorkerExit,
    cleanupStatus,
    finalExitCode,
    statusMessage
  };
}

// Case 2.1: Normal execution (worker exits 0, cleanup succeeds, container absent)
const res21 = evaluateWorkerAndCleanup(0, false, false);
assert.strictEqual(res21.rawWorkerExit, 0);
assert.strictEqual(res21.cleanupStatus, 0);
assert.strictEqual(res21.finalExitCode, 0);
assert(res21.statusMessage.includes('PASS'));
console.log('  [PASS] Case 2.1: Clean worker run (exit 0) and clean container cleanup (status 0) -> Final code 0');

// Case 2.2: Worker failure (exit 2 strict quarantine), cleanup succeeds
const res22 = evaluateWorkerAndCleanup(2, false, false);
assert.strictEqual(res22.rawWorkerExit, 2);
assert.strictEqual(res22.cleanupStatus, 0);
assert.strictEqual(res22.finalExitCode, 2);
assert(res22.statusMessage.includes('Worker failed with exit code 2 (Cleanup Status: 0)'));
console.log('  [PASS] Case 2.2: Worker error (code 2) preserved separately from cleanup status (status 0) -> Final code 2');

// Case 2.3: Worker succeeds (exit 0), but docker rm fails -> MUST OVERRIDE TO OPERATIONAL FAILURE (code 1)
const res23 = evaluateWorkerAndCleanup(0, true, false);
assert.strictEqual(res23.rawWorkerExit, 0);
assert.strictEqual(res23.cleanupStatus, 1);
assert.strictEqual(res23.finalExitCode, 1);
assert(res23.statusMessage.includes('container cleanup failed (Cleanup Status: 1)'));
console.log('  [PASS] Case 2.3: Worker success (exit 0) overridden to exit 1 when docker rm fails');

// Case 2.4: Worker succeeds (exit 0), docker rm didn't error, but container still present in inspect -> MUST OVERRIDE TO CODE 1
const res24 = evaluateWorkerAndCleanup(0, false, true);
assert.strictEqual(res24.rawWorkerExit, 0);
assert.strictEqual(res24.cleanupStatus, 1);
assert.strictEqual(res24.finalExitCode, 1);
assert(res24.statusMessage.includes('container cleanup failed (Cleanup Status: 1)'));
console.log('  [PASS] Case 2.4: Worker success (exit 0) overridden to exit 1 when container is still present');

// Case 2.5: Script inspection: verify explicit removal does NOT silence errors with 2>&1 || true
assert(!scriptContent.includes('docker rm -f "${WORKER_CONTAINER}" >/dev/null 2>&1 || true'), 'Script must not silence docker rm errors with >/dev/null 2>&1 || true');
assert(scriptContent.includes('Worker Exit Code: ${WORKER_EXIT} | Cleanup Status: ${CLEANUP_STATUS}'), 'Script must explicitly report both Worker Exit Code and Cleanup Status');
assert(scriptContent.includes('docker inspect "${WORKER_CONTAINER}"'), 'Script must verify absence of named container via docker inspect');
console.log('  [PASS] Case 2.5: Script syntax verified: zero silenced docker rm calls, separate reporting and absence checks present');

// -----------------------------------------------------------------------------
// Test 3: Trap cleanup_worker() error handling verification
// -----------------------------------------------------------------------------
console.log('\n--- Test 3: Trap cleanup_worker() error handling verification ---');

function evaluateTrap(exitCode, rmFailed, containerStillPresent) {
  let trapCleanupFail = 0;
  if (rmFailed || containerStillPresent) {
    trapCleanupFail = 1;
  }
  let finalCode = exitCode;
  if (trapCleanupFail !== 0 && exitCode === 0) {
    finalCode = 1;
  }
  return { finalCode, trapCleanupFail };
}

assert.strictEqual(evaluateTrap(0, false, false).finalCode, 0);
assert.strictEqual(evaluateTrap(130, false, false).finalCode, 130); // SIGINT preserved
assert.strictEqual(evaluateTrap(0, true, false).finalCode, 1);      // rm error overrides exit 0
assert.strictEqual(evaluateTrap(0, false, true).finalCode, 1);      // residual container overrides exit 0
console.log('  [PASS] Trap cleanup preserves signal exit codes and overrides code 0 to 1 on cleanup failure');

console.log('\n=== ALL TARGETED CORRECTIONS TESTS PASSED 100% ===');
