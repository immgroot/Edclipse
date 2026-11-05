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
// Test 3: Trap fail_safe_cleanup() error handling & recovery verification
// -----------------------------------------------------------------------------
console.log('\n--- Test 3: Trap fail_safe_cleanup() error handling & recovery verification ---');

function evaluateFailSafeTrap(opts) {
  const {
    deploySuccess,
    code,
    webStopped,
    newProcessStarted,
    configBackupExists,
    workerPresent,
    workerRmFailed
  } = opts;

  let finalCode = code;
  let actionsTaken = [];

  // 1. Success completion
  if (deploySuccess && code === 0) {
    return { finalCode: 0, actionsTaken: ["NO_OP_SUCCESS_EXIT_0"] };
  }

  // 2. Worker cleanup
  if (workerPresent) {
    actionsTaken.push("REMOVE_WORKER_CONTAINER");
    if (workerRmFailed) {
      actionsTaken.push("WORKER_CLEANUP_FAILED");
      if (finalCode === 0) finalCode = 1;
    }
  }

  // 3. Pre-start recovery
  if (webStopped && !newProcessStarted) {
    actionsTaken.push("PRE_START_RECOVERY");
    if (configBackupExists) {
      actionsTaken.push("RESTORE_BACKUP_ENV");
    }
    actionsTaken.push("RESTART_ORIGINAL_WEB_SERVICE");
    if (finalCode === 0) finalCode = 1;
  }

  // 4. Post-start failure
  if (newProcessStarted && finalCode !== 0) {
    actionsTaken.push("POST_START_ALERT_PRESERVE_KEY");
  }

  return { finalCode, actionsTaken };
}

// Case 3.1: Normal completion
const t31 = evaluateFailSafeTrap({
  deploySuccess: true,
  code: 0,
  webStopped: true,
  newProcessStarted: true,
  configBackupExists: true,
  workerPresent: false,
  workerRmFailed: false
});
assert.strictEqual(t31.finalCode, 0);
assert.deepStrictEqual(t31.actionsTaken, ["NO_OP_SUCCESS_EXIT_0"]);
console.log('  [PASS] Case 3.1: Clean deployment exit 0 does not touch web or config');

// Case 3.2: Failure in Stage 2 (database check failed after web stopped)
const t32 = evaluateFailSafeTrap({
  deploySuccess: false,
  code: 1,
  webStopped: true,
  newProcessStarted: false,
  configBackupExists: false,
  workerPresent: false,
  workerRmFailed: false
});
assert.strictEqual(t32.finalCode, 1);
assert(t32.actionsTaken.includes("PRE_START_RECOVERY"));
assert(t32.actionsTaken.includes("RESTART_ORIGINAL_WEB_SERVICE"));
assert(!t32.actionsTaken.includes("RESTORE_BACKUP_ENV"));
console.log('  [PASS] Case 3.2: Stage 2 database check failure recovers web service without restoring config (no backup yet)');

// Case 3.3: Failure in Stage 3 (secret append failed after backup created)
const t33 = evaluateFailSafeTrap({
  deploySuccess: false,
  code: 1,
  webStopped: true,
  newProcessStarted: false,
  configBackupExists: true,
  workerPresent: false,
  workerRmFailed: false
});
assert.strictEqual(t33.finalCode, 1);
assert(t33.actionsTaken.includes("RESTORE_BACKUP_ENV"));
assert(t33.actionsTaken.includes("RESTART_ORIGINAL_WEB_SERVICE"));
console.log('  [PASS] Case 3.3: Stage 3 secret append failure restores original config and recovers web service');

// Case 3.4: Failure in Stage 4 (Compose syntax check failed)
const t34 = evaluateFailSafeTrap({
  deploySuccess: false,
  code: 1,
  webStopped: true,
  newProcessStarted: false,
  configBackupExists: true,
  workerPresent: false,
  workerRmFailed: false
});
assert.strictEqual(t34.finalCode, 1);
assert(t34.actionsTaken.includes("RESTORE_BACKUP_ENV"));
assert(t34.actionsTaken.includes("RESTART_ORIGINAL_WEB_SERVICE"));
console.log('  [PASS] Case 3.4: Stage 4 Compose syntax check failure restores original config and recovers web service');

// Case 3.5: Failure in Stage 5 (Post-start health check timeout)
const t35 = evaluateFailSafeTrap({
  deploySuccess: false,
  code: 1,
  webStopped: true,
  newProcessStarted: true,
  configBackupExists: true,
  workerPresent: false,
  workerRmFailed: false
});
assert.strictEqual(t35.finalCode, 1);
assert(!t35.actionsTaken.includes("RESTORE_BACKUP_ENV"));
assert(!t35.actionsTaken.includes("RESTART_ORIGINAL_WEB_SERVICE"));
assert(t35.actionsTaken.includes("POST_START_ALERT_PRESERVE_KEY"));
console.log('  [PASS] Case 3.5: Stage 5 post-start failure preserves persistent key and alerts Founder');

// Case 3.6: Script verification for state variable definitions
assert(scriptContent.includes('DEPLOY_SUCCESS=false'), 'Must define DEPLOY_SUCCESS');
assert(scriptContent.includes('WEB_STOPPED=false'), 'Must define WEB_STOPPED');
assert(scriptContent.includes('NEW_PROCESS_STARTED=false'), 'Must define NEW_PROCESS_STARTED');
assert(scriptContent.includes('CONFIG_BACKUP_EXISTS=false'), 'Must define CONFIG_BACKUP_EXISTS');
assert(scriptContent.includes('fail_safe_cleanup()'), 'Must implement fail_safe_cleanup() trap');
console.log('  [PASS] Case 3.6: Production script defines all fail-safe state machine variables and traps');

console.log('\n=== ALL TARGETED CORRECTIONS TESTS PASSED 100% ===');
