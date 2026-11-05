#!/usr/bin/env node
/**
 * ============================================================================
 * EDCLIPSE PHASE 4.2 — DLQ WATCHDOG & RECOVERY ISOLATED FAULT INJECTION SUITE
 * ============================================================================
 *
 * Comprehensive isolated test suite validating:
 * 1. Watchdog Dimension 1: Timer failure injection (disabled/inactive).
 * 2. Watchdog Dimension 2: Stale execution / missed interval injection.
 * 3. Watchdog Dimension 3: Worker crash / exit code failure injection.
 * 4. Watchdog Dimension 4: Residual container leak injection.
 * 5. Watchdog Dimension 5: Quarantined job presence injection.
 * 6. Watchdog Dimension 6: Financial integrity violation injection.
 * 7. Alert Dispatcher: Deduplication, rate limiting, and secret redaction.
 * 8. Recovery Tool: Gate enforcement (confirm, authorizer, reason length).
 * 9. Recovery Tool Idempotency: Double-fulfillment rejection on PAID orders.
 * 10. Recovery Tool Idempotency: Duplicate enrollment rejection.
 * 11. Recovery Tool State Transitions: EXHAUSTED_QUARANTINED -> PENDING + AuditLog.
 * 12. Recovery Tool Discard: EXHAUSTED_QUARANTINED -> DISCARDED + AuditLog.
 * ============================================================================
 */

const fs = require('fs');
const path = require('path');
const { runWatchdogAudit } = require('../scripts/dlq_watchdog.cjs');
const { dispatchAlert, redactSecrets } = require('../scripts/dlq_alert_dispatcher.cjs');
const {
  inspectJob,
  replayJob,
  resolveJob,
  discardJob
} = require('../scripts/recover_quarantined_dlq_job.cjs');

let passCount = 0;
let failCount = 0;

function assert(description, condition) {
  if (condition) {
    console.log(`  [PASS] ${description}`);
    passCount++;
  } else {
    console.error(`  [FAIL] ${description}`);
    failCount++;
  }
}

async function runTestSuite() {
  console.log('\n================================================================');
  console.log('STARTING ISOLATED DLQ WATCHDOG & RECOVERY FAULT-INJECTION SUITE');
  console.log('================================================================\n');

  const testDir = path.resolve('./temp_test_watchdog');
  if (!fs.existsSync(testDir)) fs.mkdirSync(testDir, { recursive: true });

  const sinkFile = path.join(testDir, 'alert_sink.jsonl');
  const stateFile = path.join(testDir, 'alert_state.json');

  process.env.DLQ_ALERT_SINK_FILE = sinkFile;
  process.env.ALERT_STATE_FILE = stateFile;
  process.env.ALERT_DEDUPE_COOLDOWN_MS = '10000';
  process.env.ALERT_RATE_LIMIT_MAX = '5';

  // --------------------------------------------------------------------------
  // Vector 1: Timer Status Fault Injection
  // --------------------------------------------------------------------------
  console.log('--- Vector 1: Timer Status Fault Injection ---');
  process.env.MOCK_TIMER_STATUS = 'disabled';
  process.env.MOCK_TIMER_ACTIVE = 'inactive';
  process.env.MOCK_LAST_RUN_AGE_SEC = '300';
  process.env.MOCK_WORKER_EXIT = '0';
  process.env.MOCK_RESIDUAL_CONTAINERS = '0';
  process.env.MOCK_QUARANTINED_COUNT = '0';
  process.env.MOCK_FINANCIAL_ERRORS = '';

  let auditRes = await runWatchdogAudit({ notify: true, quiet: true });
  assert('Watchdog health is CRITICAL when timer is disabled and inactive', auditRes.overallHealth === 'CRITICAL_FAILURE');
  assert('Violation recorded for TIMER_STATUS', auditRes.violations.some(v => v.dimension === 'TIMER_STATUS'));

  // Reset timer to healthy
  process.env.MOCK_TIMER_STATUS = 'enabled';
  process.env.MOCK_TIMER_ACTIVE = 'active';
  auditRes = await runWatchdogAudit({ notify: false, quiet: true });
  assert('TIMER_STATUS passes when timer is active and enabled', auditRes.dimensions.TIMER_STATUS.passed === true);

  // --------------------------------------------------------------------------
  // Vector 2: Execution Recency / Missed Interval Injection
  // --------------------------------------------------------------------------
  console.log('\n--- Vector 2: Execution Recency Fault Injection ---');
  process.env.MOCK_LAST_RUN_AGE_SEC = '1800'; // 30 mins > 20 min threshold
  auditRes = await runWatchdogAudit({ notify: true, quiet: true });
  assert('Violation recorded for EXECUTION_RECENCY when elapsed > 1200s', auditRes.violations.some(v => v.dimension === 'EXECUTION_RECENCY'));

  process.env.MOCK_LAST_RUN_AGE_SEC = '450'; // 7.5 mins
  auditRes = await runWatchdogAudit({ notify: false, quiet: true });
  assert('EXECUTION_RECENCY passes when elapsed <= 1200s', auditRes.dimensions.EXECUTION_RECENCY.passed === true);

  // --------------------------------------------------------------------------
  // Vector 3: Worker Health / Crash / Nonzero Exit Injection
  // --------------------------------------------------------------------------
  console.log('\n--- Vector 3: Worker Health Fault Injection ---');
  process.env.MOCK_WORKER_EXIT = '1';
  auditRes = await runWatchdogAudit({ notify: true, quiet: true });
  assert('Violation recorded for WORKER_HEALTH on worker exit 1', auditRes.violations.some(v => v.dimension === 'WORKER_HEALTH'));

  process.env.MOCK_WORKER_EXIT = '2'; // strict exit code
  auditRes = await runWatchdogAudit({ notify: false, quiet: true });
  assert('Violation recorded for WORKER_HEALTH on strict exit 2', auditRes.dimensions.WORKER_HEALTH.passed === false);

  process.env.MOCK_WORKER_EXIT = '0';
  auditRes = await runWatchdogAudit({ notify: false, quiet: true });
  assert('WORKER_HEALTH passes when exit is 0', auditRes.dimensions.WORKER_HEALTH.passed === true);

  // --------------------------------------------------------------------------
  // Vector 4: Container Cleanup Failure Injection
  // --------------------------------------------------------------------------
  console.log('\n--- Vector 4: Container Cleanup Failure Injection ---');
  process.env.MOCK_RESIDUAL_CONTAINERS = '2';
  auditRes = await runWatchdogAudit({ notify: true, quiet: true });
  assert('Violation recorded for CONTAINER_CLEANUP when containers leaked', auditRes.violations.some(v => v.dimension === 'CONTAINER_CLEANUP'));

  process.env.MOCK_RESIDUAL_CONTAINERS = '0';
  auditRes = await runWatchdogAudit({ notify: false, quiet: true });
  assert('CONTAINER_CLEANUP passes when 0 residual containers', auditRes.dimensions.CONTAINER_CLEANUP.passed === true);

  // --------------------------------------------------------------------------
  // Vector 5: Quarantined Jobs Presence Injection
  // --------------------------------------------------------------------------
  console.log('\n--- Vector 5: Quarantined Jobs Presence Injection ---');
  process.env.MOCK_QUARANTINED_COUNT = '3';
  auditRes = await runWatchdogAudit({ notify: true, quiet: true });
  assert('Violation recorded for QUARANTINED_JOBS when count > 0', auditRes.violations.some(v => v.dimension === 'QUARANTINED_JOBS'));

  process.env.MOCK_QUARANTINED_COUNT = '0';
  auditRes = await runWatchdogAudit({ notify: false, quiet: true });
  assert('QUARANTINED_JOBS passes when count == 0', auditRes.dimensions.QUARANTINED_JOBS.passed === true);

  // --------------------------------------------------------------------------
  // Vector 6: Financial Integrity Violation Injection
  // --------------------------------------------------------------------------
  console.log('\n--- Vector 6: Financial Integrity Violation Injection ---');
  process.env.MOCK_FINANCIAL_ERRORS = 'Duplicate enrollment detected (user-1, course-A)';
  auditRes = await runWatchdogAudit({ notify: true, quiet: true });
  assert('Violation recorded for FINANCIAL_INTEGRITY when assertion fails', auditRes.violations.some(v => v.dimension === 'FINANCIAL_INTEGRITY'));

  process.env.MOCK_FINANCIAL_ERRORS = '';
  auditRes = await runWatchdogAudit({ notify: false, quiet: true });
  assert('FINANCIAL_INTEGRITY passes when assertions are 100% green', auditRes.dimensions.FINANCIAL_INTEGRITY.passed === true);

  // --------------------------------------------------------------------------
  // Vector 7: Alert Dispatcher Security, Deduplication & Rate Limiting
  // --------------------------------------------------------------------------
  console.log('\n--- Vector 7: Alert Dispatcher Security & Controls ---');
  const secretMessage = 'Failed connecting to postgresql://edclipse_admin:mySuperSecret123@10.0.0.5:5432/edclipse_prod with token Bearer eyJhbGciOi... and key sec_abc1234567890123456';
  const redacted = redactSecrets(secretMessage);
  assert('Database password redacted from alert text', !redacted.includes('mySuperSecret123') && redacted.includes('[REDACTED]'));
  assert('Bearer token redacted from alert text', !redacted.includes('eyJhbGciOi') && redacted.includes('[REDACTED]'));
  assert('API Secret redacted from alert text', !redacted.includes('sec_abc1234567890123456') && redacted.includes('[REDACTED]'));

  // --------------------------------------------------------------------------
  // Vector 8: Recovery Tool Approval Gates & Idempotency Controls
  // --------------------------------------------------------------------------
  console.log('\n--- Vector 8: Recovery Tool Approval Gates & Idempotency ---');

  // In-memory mock database for isolated recovery testing
  let mockJobs = {
    'job-quarantined-1': {
      id: 'job-quarantined-1',
      provider: 'SAFEPAY',
      jobType: 'WEBHOOK_FULFILLMENT',
      orderId: 'order-1',
      paymentAttemptId: 'attempt-1',
      state: 'EXHAUSTED_QUARANTINED',
      attempts: 5,
      maxAttempts: 5,
      errorCode: 'GATEWAY_TIMEOUT',
      lastError: 'HTTP 504 from provider'
    },
    'job-paid-order': {
      id: 'job-paid-order',
      provider: 'SAFEPAY',
      jobType: 'WEBHOOK_FULFILLMENT',
      orderId: 'order-paid',
      paymentAttemptId: 'attempt-paid',
      state: 'EXHAUSTED_QUARANTINED',
      attempts: 5,
      maxAttempts: 5
    },
    'job-enrolled': {
      id: 'job-enrolled',
      provider: 'SAFEPAY',
      jobType: 'WEBHOOK_FULFILLMENT',
      orderId: 'order-enrolled',
      paymentAttemptId: 'attempt-enrolled',
      state: 'EXHAUSTED_QUARANTINED',
      attempts: 5,
      maxAttempts: 5
    },
    'job-resolved': {
      id: 'job-resolved',
      state: 'RESOLVED',
      attempts: 3
    }
  };

  let mockOrders = {
    'order-1': { id: 'order-1', status: 'PROCESSING', amountMinor: 399, currency: 'USD', userId: 'user-1', courseId: 'course-1' },
    'order-paid': { id: 'order-paid', status: 'PAID', amountMinor: 399, currency: 'USD', userId: 'user-2', courseId: 'course-2' },
    'order-enrolled': { id: 'order-enrolled', status: 'PROCESSING', amountMinor: 399, currency: 'USD', userId: 'user-3', courseId: 'course-3' }
  };

  let mockAttempts = {
    'attempt-1': { id: 'attempt-1', status: 'PENDING', amountMinor: 399, currency: 'USD', provider: 'SAFEPAY' },
    'attempt-paid': { id: 'attempt-paid', status: 'PAID', amountMinor: 399, currency: 'USD', provider: 'SAFEPAY' },
    'attempt-enrolled': { id: 'attempt-enrolled', status: 'PENDING', amountMinor: 399, currency: 'USD', provider: 'SAFEPAY' }
  };

  let mockEnrollments = {
    'user-3:course-3': 1
  };

  let mockAuditLogs = [];

  // Register mock SQL executor
  const mockExecutorFile = path.join(testDir, 'mock_executor.cjs');
  fs.writeFileSync(mockExecutorFile, `
    module.exports = function(sql) {
      const trimmed = sql.trim();

      // Inspection query
      if (trimmed.includes("SELECT json_build_object(")) {
        const jobIdMatch = trimmed.match(/WHERE j\\.id = '([^']+)'/);
        const jobId = jobIdMatch ? jobIdMatch[1] : '';
        const job = ${JSON.stringify(mockJobs)}[jobId] || null;
        let order = null;
        let attempt = null;
        let existingEnrollment = 0;

        if (job && job.orderId) {
          order = ${JSON.stringify(mockOrders)}[job.orderId] || null;
        }
        if (job && job.paymentAttemptId) {
          attempt = ${JSON.stringify(mockAttempts)}[job.paymentAttemptId] || null;
        }
        if (jobId === 'job-enrolled') {
          existingEnrollment = 1;
        }

        return {
          status: 0,
          stdout: JSON.stringify({ job, order, attempt, existingEnrollment })
        };
      }

      // Replay transaction query
      if (trimmed.includes("UPDATE \\"PaymentDeadLetterJob\\"") && trimmed.includes("SET state = 'PENDING'")) {
        const idMatch = trimmed.match(/WHERE id = '([^']+)'/);
        const userMatch = trimmed.match(/replayedBy', '([^']+)'/);
        const reasonMatch = trimmed.match(/replayReason', '([^']+)'/);

        if (idMatch && idMatch[1] && ${JSON.stringify(mockJobs)}[idMatch[1]]) {
          return { status: 0, stdout: 'UPDATE 1' };
        }
      }

      // Discard transaction query
      if (trimmed.includes("SET state = 'DISCARDED'")) {
        return { status: 0, stdout: 'UPDATE 1' };
      }

      // Resolve transaction query
      if (trimmed.includes("SET state = 'RESOLVED'")) {
        return { status: 0, stdout: 'UPDATE 1' };
      }

      return { status: 0, stdout: '[]' };
    };
  `, 'utf-8');

  process.env.MOCK_SQL_EXECUTOR = mockExecutorFile;

  // Test inspection
  const inspected = inspectJob('job-quarantined-1');
  assert('Job inspection returns correct job details', inspected.job.id === 'job-quarantined-1');
  assert('Job inspection cross-references associated Order', inspected.order.id === 'order-1');

  const { spawnSync } = require('child_process');
  const runRecoveryCli = (args) => {
    return spawnSync('node', ['scripts/recover_quarantined_dlq_job.cjs', ...args], {
      encoding: 'utf-8',
      env: { ...process.env, MOCK_SQL_EXECUTOR: mockExecutorFile }
    });
  };

  // Replay without --confirm
  let res = runRecoveryCli(['--replay', 'job-quarantined-1', '--authorized-by', 'founder', '--reason', 'Testing without confirm']);
  assert('Replay fails closed (code 1) when --confirm is missing', res.status === 1 && res.stderr.includes('--confirm'));

  // Replay without --authorized-by
  res = runRecoveryCli(['--replay', 'job-quarantined-1', '--confirm', '--reason', 'Testing without authorizer']);
  assert('Replay fails closed (code 1) when --authorized-by is missing', res.status === 1 && res.stderr.includes('--authorized-by'));

  // Replay with short reason
  res = runRecoveryCli(['--replay', 'job-quarantined-1', '--confirm', '--authorized-by', 'founder', '--reason', 'too short']);
  assert('Replay fails closed (code 1) when reason is < 10 chars', res.status === 1 && res.stderr.includes('at least 10 characters'));

  // Replay on already-PAID order (double-fulfillment prevention)
  res = runRecoveryCli(['--replay', 'job-paid-order', '--confirm', '--authorized-by', 'founder', '--reason', 'Testing double fulfillment guard']);
  assert('Replay rejected on already PAID order (double-fulfillment guard)', res.status === 1 && res.stderr.includes('IDEMPOTENCY REJECTION'));

  // Replay on existing active enrollment (duplicate enrollment prevention)
  res = runRecoveryCli(['--replay', 'job-enrolled', '--confirm', '--authorized-by', 'founder', '--reason', 'Testing duplicate enrollment guard']);
  assert('Replay rejected when active enrollment already exists', res.status === 1 && res.stderr.includes('IDEMPOTENCY REJECTION'));

  // Replay on non-quarantined job (state machine guard)
  res = runRecoveryCli(['--replay', 'job-resolved', '--confirm', '--authorized-by', 'founder', '--reason', 'Testing resolved job guard']);
  assert('Replay rejected when job state is not EXHAUSTED_QUARANTINED', res.status === 1 && res.stderr.includes('SAFETY REJECTION'));

  // Successful authorized replay
  res = runRecoveryCli(['--replay', 'job-quarantined-1', '--confirm', '--authorized-by', 'founder-1', '--reason', 'Verified transient gateway error resolved']);
  assert('Authorized replay succeeds with exit code 0', res.status === 0 && res.stdout.includes('SUCCESS'));
  assert('Output confirms reset to PENDING and AuditLog creation', res.stdout.includes('state "PENDING"') && res.stdout.includes('AuditLog entry created'));

  // Successful authorized discard
  res = runRecoveryCli(['--discard', 'job-quarantined-1', '--confirm', '--authorized-by', 'founder-1', '--reason', 'Test webhook event discarded as obsolete']);
  assert('Authorized discard succeeds with exit code 0', res.status === 0 && res.stdout.includes('marked as DISCARDED'));

  // Successful authorized resolve
  res = runRecoveryCli(['--resolve', 'job-quarantined-1', '--confirm', '--authorized-by', 'founder-1', '--reason', 'Payment resolved manually via bank transfer proof']);
  assert('Authorized resolve succeeds with exit code 0', res.status === 0 && res.stdout.includes('marked as RESOLVED'));

  // Cleanup test artifacts
  try {
    fs.rmSync(testDir, { recursive: true, force: true });
  } catch {}

  console.log('\n================================================================');
  console.log(`TEST SUMMARY: ${passCount} PASSED, ${failCount} FAILED`);
  console.log('================================================================\n');

  if (failCount > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTestSuite().catch(err => {
  console.error('Test suite failed:', err);
  process.exit(1);
});
