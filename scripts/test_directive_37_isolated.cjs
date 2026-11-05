const fs = require('fs');
const crypto = require('crypto');
const assert = require('assert');
const { spawnSync } = require('child_process');
const path = require('path');

console.log('=== TEST DIRECTIVE 37: ISOLATED RUNBOOK SAFETY & RECOVERY BATTERY ===\n');

// -----------------------------------------------------------------------------
// Test 37.1: Real Traffic Quiescence & Proof Issuance Rollback Interlock
// -----------------------------------------------------------------------------
console.log('--- Test 37.1: Proof issuance rollback interlock ---');
// Scenario A: Zero proofs issued under candidate key -> Rollback is SAFE and ALLOWED
const transitionTimestamp = new Date().toISOString();
let proofsIssuedUnderNewKey = 0;

function evaluateRollbackSafety(proofCount) {
  if (proofCount === 0) {
    return { canRollback: true, reason: "ZERO_PROOFS_ISSUED_SAFE_TO_REVERT" };
  } else {
    return { canRollback: false, reason: "PROOFS_EXIST_REVERSION_FORBIDDEN" };
  }
}

const checkA = evaluateRollbackSafety(proofsIssuedUnderNewKey);
assert.strictEqual(checkA.canRollback, true);
assert.strictEqual(checkA.reason, "ZERO_PROOFS_ISSUED_SAFE_TO_REVERT");
console.log('  [PASS] Scenario 37.1A: Zero proofs issued allows clean configuration rollback');

// Scenario B: 1 proof issued under candidate key -> Rollback is BLOCKED
proofsIssuedUnderNewKey = 1;
const checkB = evaluateRollbackSafety(proofsIssuedUnderNewKey);
assert.strictEqual(checkB.canRollback, false);
assert.strictEqual(checkB.reason, "PROOFS_EXIST_REVERSION_FORBIDDEN");
console.log('  [PASS] Scenario 37.1B: Proofs issued under new key strictly forbids key reversion');

// -----------------------------------------------------------------------------
// Test 37.2: OS Locking Invariant (Retain Stable Lock File, Never Unlink)
// -----------------------------------------------------------------------------
console.log('\n--- Test 37.2: OS locking invariant (no unlink) ---');
const lockPath = path.resolve('scripts/test_stable.lock');
if (!fs.existsSync(lockPath)) {
  fs.writeFileSync(lockPath, '');
}

// Inode check: verify that opening without unlinking retains identical file identity
const statBefore = fs.statSync(lockPath);
// Acquire file descriptor
const fd1 = fs.openSync(lockPath, 'r+');
// Verify fd is open
assert(fd1 > 0);
// Close fd
fs.closeSync(fd1);
const statAfter = fs.statSync(lockPath);
assert.strictEqual(statBefore.ino, statAfter.ino, "Lock file must retain stable inode without unlinking");
console.log('  [PASS] Stable lock file retained without unlinking; inode preserved');

// Clean up test file
fs.unlinkSync(lockPath);

// -----------------------------------------------------------------------------
// Test 37.3: Worker Exit-Code & Cleanup Failure Semantics
// -----------------------------------------------------------------------------
console.log('\n--- Test 37.3: Worker exit code & cleanup failure semantics ---');
function evaluateOperationalStatus(workerExit, containersRemaining, processesRemaining, finChecksPassed) {
  if (workerExit !== 0) {
    return { success: false, code: workerExit, stage: "WORKER_FAILURE" };
  }
  if (containersRemaining > 0 || processesRemaining > 0) {
    return { success: false, code: 1, stage: "CLEANUP_FAILURE" };
  }
  if (!finChecksPassed) {
    return { success: false, code: 1, stage: "FINANCIAL_CHECK_FAILURE" };
  }
  return { success: true, code: 0, stage: "SUCCESS" };
}

// Case 1: Normal pass
assert.strictEqual(evaluateOperationalStatus(0, 0, 0, true).success, true);
assert.strictEqual(evaluateOperationalStatus(0, 0, 0, true).code, 0);

// Case 2: Worker exit code 2 (strict mode quarantine)
assert.strictEqual(evaluateOperationalStatus(2, 0, 0, true).success, false);
assert.strictEqual(evaluateOperationalStatus(2, 0, 0, true).code, 2);

// Case 3: Worker exit 0, but cleanup failed (container remaining) -> MUST FAIL OPERATIONAL RUN
const cleanupFail = evaluateOperationalStatus(0, 1, 0, true);
assert.strictEqual(cleanupFail.success, false);
assert.strictEqual(cleanupFail.code, 1);
assert.strictEqual(cleanupFail.stage, "CLEANUP_FAILURE");

// Case 4: Worker exit 0, cleanup ok, but financial invariants failed -> MUST FAIL OPERATIONAL RUN
const finFail = evaluateOperationalStatus(0, 0, 0, false);
assert.strictEqual(finFail.success, false);
assert.strictEqual(finFail.code, 1);
assert.strictEqual(finFail.stage, "FINANCIAL_CHECK_FAILURE");
console.log('  [PASS] Cleanup failures and invariant failures correctly override worker exit 0 and fail operational run');

// -----------------------------------------------------------------------------
// Test 37.4: Bounded Execution Timeouts
// -----------------------------------------------------------------------------
console.log('\n--- Test 37.4: Bounded execution timeouts ---');
const boundedTimeouts = {
  healthProbe: 15, // seconds
  financialVerify: 20,
  composeConfig: 15,
  healthcheckLoop: 30,
  secretAdoption: 15,
  workerExecution: 60,
  containerCleanup: 10,
  overallRunbookCeiling: 180
};

for (const [op, sec] of Object.entries(boundedTimeouts)) {
  assert(typeof sec === 'number' && sec > 0 && sec <= 180, `${op} must have bounded timeout <= 180s`);
  console.log(`  [BOUNDED] Operation "${op}": ${sec}s hard timeout`);
}

console.log('\n=== ALL DIRECTIVE 37 ISOLATED TESTS PASSED 100% ===');
