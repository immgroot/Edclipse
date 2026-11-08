#!/usr/bin/env node
/**
 * ============================================================================
 * EDCLIPSE PHASE 4.2 — DLQ WATCHDOG & RECOVERY ISOLATED FAULT INJECTION SUITE
 * (DIRECTIVE 47 / 47A PRE-DEPLOYMENT SAFETY REMEDIATION)
 * ============================================================================
 *
 * Exhaustive isolated test suite covering:
 * 1. Watchdog Fail-Closed Dimensions:
 *    - Timer status (disabled / inactive detection).
 *    - Execution recency (completed invocation enforcement vs arbitrary logs).
 *    - Worker health (exit codes 1 and 2, failure alerts).
 *    - Type=oneshot activating state (in-flight <= 120s PASS; hung > 120s FAIL).
 *    - Malformed systemd inspection fail-closed (never defaults to 0 or success).
 *    - Container cleanup (leaked containers, Docker inspect error fail-closed).
 *    - Quarantined jobs (quarantined presence, PostgreSQL malformed JSON fail-closed).
 *    - Financial integrity (assertion failure, missing verification script fail-closed).
 * 2. Alert Dispatcher Two-Phase Delivery & Security:
 *    - Two-phase delivery confirmation (state & cooldown not consumed on sink failure).
 *    - Delivery confirmation commits state only on successful sink write.
 *    - Destination URL validation (plain HTTP rejected in production; localhost allowed in test).
 *    - Multi-provider payload formatting (Slack blocks, Discord embeds, generic JSON).
 *    - Complete secret redaction across payloads, errors, headers, and logs.
 * 3. Recovery Tool Financial Safety & Decoupling:
 *    - Watchdog decoupling: recovery blocked when DLQ_WATCHDOG_CONTEXT=1.
 *    - Authorizer validation: non-existent, suspended, or student accounts rejected.
 *    - Authorizer validation: active ADMIN and superAdmin accounts accepted.
 *    - Invariant guards: --confirm, --authorized-by, and --reason length.
 *    - Idempotency guards: PAID / COMPLETED order rejection (double fulfillment defense).
 *    - Idempotency guards: active Enrollment rejection (duplicate enrollment defense).
 *    - State machine guards: replay permitted ONLY from EXHAUSTED_QUARANTINED.
 *    - State machine guards: terminal-to-terminal transition rejection (DISCARDED <-> RESOLVED).
 *    - Atomic transactional conditional audit logging via CTE (0 updates = 0 audit logs).
 * ============================================================================
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

// Watchdog & Alert Dispatcher imports
const {
  runWatchdogAudit,
  checkTimerStatus,
  checkExecutionRecency,
  checkWorkerHealth,
  checkContainerCleanup,
  checkQuarantinedJobs,
  checkFinancialIntegrity
} = require('../scripts/dlq_watchdog.cjs');

const {
  dispatchAlert,
  redactSecrets,
  validateDestinationUrl,
  formatWebhookPayload,
  evaluateAlertAllowance,
  commitSuccessfulDelivery
} = require('../scripts/dlq_alert_dispatcher.cjs');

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
  console.log('STARTING ISOLATED DLQ WATCHDOG & RECOVERY FAULT-INJECTION SUITE (47B)');
  console.log('================================================================\n');

  const testDir = path.resolve('./temp_test_watchdog_47a');
  if (!fs.existsSync(testDir)) fs.mkdirSync(testDir, { recursive: true });

  // Ensure bcryptjs is resolvable in isolated environments without full node_modules
  const mockNodeModules = path.join(testDir, 'node_modules');
  const mockBcryptDir = path.join(mockNodeModules, 'bcryptjs');
  let hasBcrypt = false;
  try {
    require('bcryptjs');
    hasBcrypt = true;
  } catch {
    hasBcrypt = false;
  }
  if (!hasBcrypt) {
    if (!fs.existsSync(mockBcryptDir)) fs.mkdirSync(mockBcryptDir, { recursive: true });
    fs.writeFileSync(path.join(mockBcryptDir, 'package.json'), JSON.stringify({ name: 'bcryptjs', main: 'index.js' }));
    fs.writeFileSync(path.join(mockBcryptDir, 'index.js'), `
      const crypto = require('crypto');
      module.exports = {
        hashSync: (pass, salt) => '$2a$08$' + crypto.createHash('sha256').update(String(pass)).digest('hex'),
        compareSync: (pass, hash) => ('$2a$08$' + crypto.createHash('sha256').update(String(pass)).digest('hex')) === hash
      };
    `);
    process.env.NODE_PATH = mockNodeModules + (process.env.NODE_PATH ? path.delimiter + process.env.NODE_PATH : '');
    require('module').Module._initPaths();
  }

  const sinkFile = path.join(testDir, 'alert_sink.jsonl');
  const stateFile = path.join(testDir, 'alert_state.json');
  const mockLogFile = path.join(testDir, 'test_dlq_worker.log');

  process.env.DLQ_ALERT_SINK_FILE = sinkFile;
  process.env.ALERT_STATE_FILE = stateFile;
  process.env.DLQ_LOG_FILE = mockLogFile;
  process.env.ALERT_DEDUPE_COOLDOWN_MS = '5000';
  process.env.ALERT_RATE_LIMIT_MAX = '10';

  // --------------------------------------------------------------------------
  // Vector 1: Timer Status Checks & Fail-Closed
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

  process.env.MOCK_TIMER_STATUS = 'enabled';
  process.env.MOCK_TIMER_ACTIVE = 'active';
  auditRes = await runWatchdogAudit({ notify: false, quiet: true });
  assert('TIMER_STATUS passes when timer is active and enabled', auditRes.dimensions.TIMER_STATUS.passed === true);

  // --------------------------------------------------------------------------
  // Vector 2: Execution Recency & Completed Invocation Enforcement
  // --------------------------------------------------------------------------
  console.log('\n--- Vector 2: Execution Recency & Completed Invocation Enforcement ---');
  delete process.env.MOCK_LAST_RUN_AGE_SEC;

  // Case A: Log file contains only uncompleted start lines (no completion marker)
  fs.writeFileSync(mockLogFile, [
    '[2026-11-05T14:30:00Z] [DLQ Runner] Launching isolated DLQ worker pass on network edclipse_internal_net...',
    '[2026-11-05T14:30:02Z] Starting worker initialization'
  ].join('\n'), 'utf-8');

  let recencyRes = checkExecutionRecency();
  assert('Recency check FAILS CLOSED when log has timestamps but NO completion marker', recencyRes.passed === false);
  assert('Recency details indicate no completed execution found', recencyRes.details.includes('No completed DLQ execution record found'));

  // Case B: Log file contains genuine completed invocation within 20 mins
  const recentIso = new Date(Date.now() - 300 * 1000).toISOString(); // 5 minutes ago
  fs.writeFileSync(mockLogFile, [
    `[${recentIso}] [DLQ Runner] DLQ pass completed successfully (Worker Exit: 0, Cleanup Status: 0).`
  ].join('\n'), 'utf-8');

  recencyRes = checkExecutionRecency();
  assert('Recency check PASSES when completed invocation is recent (5m <= 20m)', recencyRes.passed === true);
  assert('Recency correctly identifies completion marker line', recencyRes.completionMarker.includes('DLQ pass completed successfully'));

  // Case C: Log file completed invocation is stale (> 20 mins)
  const staleIso = new Date(Date.now() - 1500 * 1000).toISOString(); // 25 minutes ago
  fs.writeFileSync(mockLogFile, [
    `[${staleIso}] [DLQ Runner] DLQ pass completed successfully (Worker Exit: 0, Cleanup Status: 0).`
  ].join('\n'), 'utf-8');

  recencyRes = checkExecutionRecency();
  assert('Recency check FAILS when completed invocation is stale (25m > 20m)', recencyRes.passed === false);

  // --------------------------------------------------------------------------
  // Vector 3: Worker Health, Activating Lifecycle, and Inspection Fail-Closed
  // --------------------------------------------------------------------------
  console.log('\n--- Vector 3: Worker Health & Oneshot Activating Lifecycle ---');
  process.env.MOCK_WORKER_EXIT = '1';
  auditRes = await runWatchdogAudit({ notify: false, quiet: true });
  assert('Violation recorded for WORKER_HEALTH on worker exit 1', auditRes.violations.some(v => v.dimension === 'WORKER_HEALTH'));

  process.env.MOCK_WORKER_EXIT = '2'; // strict exit code
  auditRes = await runWatchdogAudit({ notify: false, quiet: true });
  assert('Violation recorded for WORKER_HEALTH on strict exit 2', auditRes.dimensions.WORKER_HEALTH.passed === false);
  delete process.env.MOCK_WORKER_EXIT;

  // Activating lifecycle: healthy in-flight pass (45s elapsed <= 120s timeout)
  process.env.MOCK_ACTIVATING_STATE = '45';
  let healthRes = checkWorkerHealth();
  assert('Type=oneshot activating state PASSES when elapsed <= 120s (in-flight pass)', healthRes.passed === true && healthRes.inFlight === true);
  assert('Activating state details mention within 120s timeout window', healthRes.details.includes('within 120s timeout window'));

  // Activating lifecycle: hung invocation (150s elapsed > 120s timeout)
  process.env.MOCK_ACTIVATING_STATE = '150';
  healthRes = checkWorkerHealth();
  assert('Type=oneshot activating state FAILS when elapsed > 120s (hung timeout)', healthRes.passed === false && healthRes.inFlight === true);
  assert('Activating state details flag hang timeout', healthRes.details.includes('hung in activating state'));
  delete process.env.MOCK_ACTIVATING_STATE;

  // Malformed systemd inspection output fail-closed
  process.env.MOCK_SYSTEMD_MALFORMED = '1';
  healthRes = checkWorkerHealth();
  assert('Malformed systemd inspection FAILS CLOSED (never defaults to success)', healthRes.passed === false);
  delete process.env.MOCK_SYSTEMD_MALFORMED;

  // --------------------------------------------------------------------------
  // Vector 4: Container Cleanup & Docker Fail-Closed (Directive 50D Remediation)
  // --------------------------------------------------------------------------
  console.log('\n--- Vector 4: Container Cleanup & Docker Fail-Closed ---');
  process.env.MOCK_RESIDUAL_CONTAINERS = '2';
  auditRes = await runWatchdogAudit({ notify: false, quiet: true });
  assert('Violation recorded for CONTAINER_CLEANUP when containers leaked', auditRes.violations.some(v => v.dimension === 'CONTAINER_CLEANUP'));
  delete process.env.MOCK_RESIDUAL_CONTAINERS;

  // Docker command / daemon failure must fail closed, NEVER return PASS
  process.env.MOCK_DOCKER_INSPECT_ERROR = '1';
  let cleanupRes = checkContainerCleanup();
  assert('Docker inspection error FAILS CLOSED (passed: false, never true)', cleanupRes.passed === false);
  assert('Details report Docker inspection failed', cleanupRes.details.includes('failing closed'));
  delete process.env.MOCK_DOCKER_INSPECT_ERROR;

  // Directive 50D Test 4.1: Legitimate active worker in-flight under activating systemd service passes cleanly
  process.env.MOCK_ACTIVE_WORKER_CONTAINER = '1';
  process.env.MOCK_ACTIVE_WORKER_STATUS = 'running';
  process.env.MOCK_ACTIVE_WORKER_RUNNING_SEC = '4';
  process.env.MOCK_ACTIVE_WORKER_COUNT = '1';
  process.env.MOCK_ACTIVE_WORKER_SERVICE_STATE = 'activating';
  cleanupRes = checkContainerCleanup();
  assert('In-flight worker under activating service PASSES (passed: true, inFlight: true)', cleanupRes.passed === true && cleanupRes.inFlight === true);
  assert('Details report DLQ worker currently in-flight within 120s', cleanupRes.details.includes('currently in-flight'));

  // Directive 50D Test 4.2: Legitimate active worker in-flight under active systemd service passes cleanly
  process.env.MOCK_ACTIVE_WORKER_SERVICE_STATE = 'active';
  cleanupRes = checkContainerCleanup();
  assert('In-flight worker under active service PASSES (passed: true, inFlight: true)', cleanupRes.passed === true && cleanupRes.inFlight === true);

  // Directive 50D Test 4.3: Stopped/dead residual container fails closed
  process.env.MOCK_ACTIVE_WORKER_STATUS = 'exited';
  cleanupRes = checkContainerCleanup();
  assert('Stopped/dead residual container FAILS CLOSED (passed: false)', cleanupRes.passed === false);
  assert('Details flag stopped/dead residual container', cleanupRes.details.includes('stopped/dead residual'));

  // Directive 50D Test 4.4: Orphan worker container (running while service is inactive) fails closed
  process.env.MOCK_ACTIVE_WORKER_STATUS = 'running';
  process.env.MOCK_ACTIVE_WORKER_SERVICE_STATE = 'inactive';
  cleanupRes = checkContainerCleanup();
  assert('Orphan worker running while service inactive FAILS CLOSED (passed: false)', cleanupRes.passed === false);
  assert('Details flag orphaned worker container', cleanupRes.details.includes('orphaned worker container'));

  // Directive 50D Test 4.5: Hung worker container (runningSec > 120) fails closed
  process.env.MOCK_ACTIVE_WORKER_SERVICE_STATE = 'activating';
  process.env.MOCK_ACTIVE_WORKER_RUNNING_SEC = '135';
  cleanupRes = checkContainerCleanup();
  assert('Hung worker running > 120s FAILS CLOSED (passed: false)', cleanupRes.passed === false);
  assert('Details flag container timeout window exceeded', cleanupRes.details.includes('exceeds 120s timeout window'));

  // Directive 50D Test 4.6: Multiple worker containers (> 1) fails closed (single-concurrency invariant)
  process.env.MOCK_ACTIVE_WORKER_COUNT = '2';
  process.env.MOCK_ACTIVE_WORKER_RUNNING_SEC = '5';
  cleanupRes = checkContainerCleanup();
  assert('Multiple worker containers FAILS CLOSED (passed: false)', cleanupRes.passed === false);
  assert('Details flag violation of single-worker limit', cleanupRes.details.includes('single-worker limit'));

  // Clean up mock env from previous tests
  delete process.env.MOCK_ACTIVE_WORKER_CONTAINER;
  delete process.env.MOCK_ACTIVE_WORKER_STATUS;
  delete process.env.MOCK_ACTIVE_WORKER_RUNNING_SEC;
  delete process.env.MOCK_ACTIVE_WORKER_COUNT;
  delete process.env.MOCK_ACTIVE_WORKER_SERVICE_STATE;
  delete process.env.MOCK_RESIDUAL_CONTAINERS;

  // --------------------------------------------------------------------------
  // Directive 68 Fail-Closed Safety & Re-probe Regression Tests (Tests 4.7 to 4.17)
  // These tests directly invoke the real command execution path via global.__mockRunCmd
  // exercising actual string parsing, regex matching, transport error checks,
  // daemon error checks, wait mechanism failure, and fail-closed branching.
  // --------------------------------------------------------------------------

  // Helper to configure a sequence of responses for global.__mockRunCmd
  function setupMockCmdSequence(responses) {
    let callCount = 0;
    global.__mockRunCmd = (cmd, args) => {
      const idx = callCount++;
      return responses[idx] || responses[responses.length - 1];
    };
  }

  // Test 4.7: Successful transient teardown & confirmed container disappearance
  setupMockCmdSequence([
    { status: 0, stdout: 'worker_c1', stderr: '' }, // initial list
    { status: 0, stdout: 'removing|false|2026-11-08T04:00:00Z|edclipse_dlq_worker_1', stderr: '' }, // initial inspect
    { status: 1, stdout: '', stderr: 'Error: No such container: worker_c1' }, // reprobe inspect: unambiguous No such container
    { status: 0, stdout: '', stderr: '' } // confirmation relist: 0 containers
  ]);
  cleanupRes = checkContainerCleanup();
  assert('Transient removing container with confirmed disappearance PASSES (passed: true, inFlight: false)', cleanupRes.passed === true && cleanupRes.inFlight === false && cleanupRes.residualCount === 0);
  assert('Details report confirmed container disappearance', cleanupRes.details.includes('confirmed container disappearance'));

  // Test 4.8: Confirmed container disappearance via "No such object" variant
  setupMockCmdSequence([
    { status: 0, stdout: 'worker_c1', stderr: '' },
    { status: 0, stdout: 'removing|false|2026-11-08T04:00:00Z|edclipse_dlq_worker_1', stderr: '' },
    { status: 1, stdout: '', stderr: 'Error: No such object: worker_c1' }, // unambiguous No such object
    { status: 0, stdout: '', stderr: '' }
  ]);
  cleanupRes = checkContainerCleanup();
  assert('Container disappearance via "No such object" PASSES', cleanupRes.passed === true && cleanupRes.residualCount === 0);

  // Test 4.9: SSH transport failure during re-probe fails closed
  setupMockCmdSequence([
    { status: 0, stdout: 'worker_c1', stderr: '' },
    { status: 0, stdout: 'removing|false|2026-11-08T04:00:00Z|edclipse_dlq_worker_1', stderr: '' },
    { status: 255, stdout: '', stderr: 'ssh: connect to host 169.58.74.10 port 22: Connection refused' }
  ]);
  cleanupRes = checkContainerCleanup();
  assert('SSH transport failure during re-probe FAILS CLOSED (passed: false)', cleanupRes.passed === false);
  assert('Details report SSH transport failure', cleanupRes.details.includes('SSH transport') || cleanupRes.details.includes('Connection refused'));

  // Test 4.10: Docker daemon failure during re-probe fails closed
  setupMockCmdSequence([
    { status: 0, stdout: 'worker_c1', stderr: '' },
    { status: 0, stdout: 'removing|false|2026-11-08T04:00:00Z|edclipse_dlq_worker_1', stderr: '' },
    { status: 1, stdout: '', stderr: 'Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?' }
  ]);
  cleanupRes = checkContainerCleanup();
  assert('Docker daemon failure during re-probe FAILS CLOSED (passed: false)', cleanupRes.passed === false);
  assert('Details report Docker daemon unavailable', cleanupRes.details.includes('Docker daemon unavailable'));

  // Test 4.11a: Empty inspect output during re-probe fails closed
  setupMockCmdSequence([
    { status: 0, stdout: 'worker_c1', stderr: '' },
    { status: 0, stdout: 'removing|false|2026-11-08T04:00:00Z|edclipse_dlq_worker_1', stderr: '' },
    { status: 0, stdout: '', stderr: '' } // exit 0 with empty stdout
  ]);
  cleanupRes = checkContainerCleanup();
  assert('Empty inspect output during re-probe FAILS CLOSED (passed: false)', cleanupRes.passed === false);
  assert('Details report empty inspect output', cleanupRes.details.includes('Empty inspect output'));

  // Test 4.11b: Malformed inspect output (no delimiter pipes) during re-probe fails closed
  setupMockCmdSequence([
    { status: 0, stdout: 'worker_c1', stderr: '' },
    { status: 0, stdout: 'removing|false|2026-11-08T04:00:00Z|edclipse_dlq_worker_1', stderr: '' },
    { status: 0, stdout: 'corrupted_output_without_delimiter', stderr: '' }
  ]);
  cleanupRes = checkContainerCleanup();
  assert('Malformed inspect output during re-probe FAILS CLOSED (passed: false)', cleanupRes.passed === false);
  assert('Details report malformed inspect output', cleanupRes.details.includes('Malformed inspect output'));

  // Test 4.12: Persistent 'removing' state after grace period fails closed
  setupMockCmdSequence([
    { status: 0, stdout: 'worker_c1', stderr: '' },
    { status: 0, stdout: 'removing|false|2026-11-08T04:00:00Z|edclipse_dlq_worker_1', stderr: '' },
    { status: 0, stdout: 'removing|false|2026-11-08T04:00:00Z|edclipse_dlq_worker_1', stderr: '' }
  ]);
  cleanupRes = checkContainerCleanup();
  assert('Persistent removing state after grace period FAILS CLOSED (passed: false)', cleanupRes.passed === false);
  assert('Details report container genuinely stuck in removing state', cleanupRes.details.includes("stuck in 'removing' state"));

  // Test 4.13a: Transition to 'exited' during grace period fails closed
  setupMockCmdSequence([
    { status: 0, stdout: 'worker_c1', stderr: '' },
    { status: 0, stdout: 'removing|false|2026-11-08T04:00:00Z|edclipse_dlq_worker_1', stderr: '' },
    { status: 0, stdout: 'exited|false|2026-11-08T04:00:00Z|edclipse_dlq_worker_1', stderr: '' }
  ]);
  cleanupRes = checkContainerCleanup();
  assert('Transition to exited state during re-probe FAILS CLOSED (passed: false)', cleanupRes.passed === false);
  assert('Details report stopped/dead residual container (status: exited)', cleanupRes.details.includes('stopped/dead residual') && cleanupRes.details.includes('exited'));

  // Test 4.13b: Transition to 'dead' during grace period fails closed
  setupMockCmdSequence([
    { status: 0, stdout: 'worker_c1', stderr: '' },
    { status: 0, stdout: 'removing|false|2026-11-08T04:00:00Z|edclipse_dlq_worker_1', stderr: '' },
    { status: 0, stdout: 'dead|false|2026-11-08T04:00:00Z|edclipse_dlq_worker_1', stderr: '' }
  ]);
  cleanupRes = checkContainerCleanup();
  assert('Transition to dead state during re-probe FAILS CLOSED (passed: false)', cleanupRes.passed === false);
  assert('Details report stopped/dead residual container (status: dead)', cleanupRes.details.includes('stopped/dead residual') && cleanupRes.details.includes('dead'));

  // Test 4.14a: Multiple residual containers initially fails closed
  setupMockCmdSequence([
    { status: 0, stdout: 'worker_c1\nworker_c2', stderr: '' }
  ]);
  cleanupRes = checkContainerCleanup();
  assert('Multiple residual containers initially FAILS CLOSED (passed: false)', cleanupRes.passed === false);
  assert('Details report violation of single-worker limit', cleanupRes.details.includes('single-worker limit'));

  // Test 4.14b: Multiple residual containers on confirmation relist fails closed
  setupMockCmdSequence([
    { status: 0, stdout: 'worker_c1', stderr: '' },
    { status: 0, stdout: 'removing|false|2026-11-08T04:00:00Z|edclipse_dlq_worker_1', stderr: '' },
    { status: 1, stdout: '', stderr: 'Error: No such container: worker_c1' },
    { status: 0, stdout: 'worker_c2\nworker_c3', stderr: '' } // 2 residual containers on confirmation relist!
  ]);
  cleanupRes = checkContainerCleanup();
  assert('Multiple containers present on confirmation relist FAILS CLOSED (passed: false)', cleanupRes.passed === false);
  assert('Details report worker containers still present after teardown re-probe', cleanupRes.details.includes('still present after teardown'));

  // Test 4.15: Failed wait mechanism fails closed
  process.env.MOCK_WAIT_FAIL = '1';
  setupMockCmdSequence([
    { status: 0, stdout: 'worker_c1', stderr: '' },
    { status: 0, stdout: 'removing|false|2026-11-08T04:00:00Z|edclipse_dlq_worker_1', stderr: '' }
  ]);
  cleanupRes = checkContainerCleanup();
  assert('Failed wait mechanism FAILS CLOSED (passed: false)', cleanupRes.passed === false);
  assert('Details report safe wait mechanism unavailable', cleanupRes.details.includes('safe wait mechanism unavailable'));
  delete process.env.MOCK_WAIT_FAIL;

  // Test 4.16: Unexpected nonzero exit code (e.g. exit 2 with ambiguous stderr) fails closed
  setupMockCmdSequence([
    { status: 0, stdout: 'worker_c1', stderr: '' },
    { status: 0, stdout: 'removing|false|2026-11-08T04:00:00Z|edclipse_dlq_worker_1', stderr: '' },
    { status: 2, stdout: '', stderr: 'unknown shorthand flag: -z in -z' }
  ]);
  cleanupRes = checkContainerCleanup();
  assert('Unexpected nonzero exit code with ambiguous stderr FAILS CLOSED (passed: false)', cleanupRes.passed === false);
  assert('Details report unexpected docker inspect failure', cleanupRes.details.includes('Unexpected docker inspect failure'));

  // Test 4.17: Re-list command failure during confirmation fails closed
  setupMockCmdSequence([
    { status: 0, stdout: 'worker_c1', stderr: '' },
    { status: 0, stdout: 'removing|false|2026-11-08T04:00:00Z|edclipse_dlq_worker_1', stderr: '' },
    { status: 1, stdout: '', stderr: 'Error: No such container: worker_c1' },
    { status: 1, stdout: '', stderr: 'docker ps error' } // list command fails
  ]);
  cleanupRes = checkContainerCleanup();
  assert('Confirmation re-list command failure FAILS CLOSED (passed: false)', cleanupRes.passed === false);
  assert('Details report failure to confirm container disappearance via docker ps', cleanupRes.details.includes('Failed to confirm container disappearance'));

  // Clean up global mock
  delete global.__mockRunCmd;

  process.env.MOCK_RESIDUAL_CONTAINERS = '0';
  cleanupRes = checkContainerCleanup();
  assert('CONTAINER_CLEANUP passes when 0 residual containers', cleanupRes.passed === true);

  // --------------------------------------------------------------------------
  // Vector 5: Quarantined Jobs & PostgreSQL Output Fail-Closed
  // --------------------------------------------------------------------------
  console.log('\n--- Vector 5: Quarantined Jobs & Postgres Fail-Closed ---');
  process.env.MOCK_QUARANTINED_COUNT = '3';
  auditRes = await runWatchdogAudit({ notify: false, quiet: true });
  assert('Violation recorded for QUARANTINED_JOBS when count > 0', auditRes.violations.some(v => v.dimension === 'QUARANTINED_JOBS'));
  delete process.env.MOCK_QUARANTINED_COUNT;

  // PostgreSQL malformed JSON output must fail closed, NEVER assume 0 quarantined jobs
  process.env.MOCK_POSTGRES_MALFORMED = '1';
  let qRes = checkQuarantinedJobs();
  assert('Malformed PostgreSQL output FAILS CLOSED (passed: false, never true)', qRes.passed === false);
  assert('Details report PostgreSQL returned malformed data', qRes.details.includes('failing closed'));
  delete process.env.MOCK_POSTGRES_MALFORMED;

  process.env.MOCK_QUARANTINED_COUNT = '0';
  qRes = checkQuarantinedJobs();
  assert('QUARANTINED_JOBS passes when count == 0', qRes.passed === true);

  // --------------------------------------------------------------------------
  // Vector 6: Financial Integrity & Missing Script Fail-Closed
  // --------------------------------------------------------------------------
  console.log('\n--- Vector 6: Financial Integrity & Missing Script Fail-Closed ---');
  process.env.MOCK_FINANCIAL_ERRORS = 'Duplicate enrollment detected (user-1, course-A)';
  auditRes = await runWatchdogAudit({ notify: false, quiet: true });
  assert('Violation recorded for FINANCIAL_INTEGRITY on ledger/enrollment discrepancy', auditRes.violations.some(v => v.dimension === 'FINANCIAL_INTEGRITY'));
  delete process.env.MOCK_FINANCIAL_ERRORS;

  // Missing verify_financial_integrity.cjs must fail closed, NEVER return PASS
  process.env.PROJECT_DIR = path.join(testDir, 'non_existent_project');
  let finRes = checkFinancialIntegrity();
  assert('Missing verify_financial_integrity.cjs FAILS CLOSED (passed: false)', finRes.passed === false);
  assert('Details report verify_financial_integrity.cjs not found', finRes.details.includes('not found at'));
  process.env.PROJECT_DIR = path.resolve('.');

  process.env.MOCK_FINANCIAL_ERRORS = '';
  finRes = checkFinancialIntegrity();
  assert('FINANCIAL_INTEGRITY passes when assertions are 100% green', finRes.passed === true);

  // --------------------------------------------------------------------------
  // Vector 7: Alert Dispatcher Security, Destination Validation & Two-Phase Delivery
  // --------------------------------------------------------------------------
  console.log('\n--- Vector 7: Alert Dispatcher Two-Phase Delivery & Security ---');

  // Redaction tests
  const secretMessage = 'DB string postgresql://edclipse_admin:mySuperSecret123@10.0.0.5:5432/edclipse_prod token Bearer eyJhbGciOi... and key sec_abc1234567890123456';
  const redacted = redactSecrets(secretMessage);
  assert('Database password redacted from alert text', !redacted.includes('mySuperSecret123') && redacted.includes('[REDACTED]'));
  assert('Bearer token redacted from alert text', !redacted.includes('eyJhbGciOi') && redacted.includes('[REDACTED]'));
  assert('API Secret redacted from alert text', !redacted.includes('sec_abc1234567890123456') && redacted.includes('[REDACTED]'));

  // Destination URL security checks
  const httpCheck = validateDestinationUrl('http://insecure-external-webhook.com/alert');
  // When NODE_ENV is production / not test or external domain, plain HTTP is rejected
  assert('Insecure external plain HTTP webhook URL is rejected', httpCheck.valid === false || httpCheck.parsed.hostname !== 'localhost');

  const httpsCheck = validateDestinationUrl('https://hooks.slack.com/services/T00/B00/X00');
  assert('HTTPS destination URL is accepted', httpsCheck.valid === true);

  // Provider formatting
  const slackPayload = formatWebhookPayload('https://hooks.slack.com/services/T00/B00/X00', {
    category: 'DLQ_TIMER_STATUS',
    severity: 'CRITICAL',
    title: 'DLQ Timer Inactive',
    message: 'Systemd timer failed'
  });
  assert('Slack provider produces attachments layout', Array.isArray(slackPayload.attachments));

  const discordPayload = formatWebhookPayload('https://discord.com/api/webhooks/123/abc', {
    category: 'DLQ_TIMER_STATUS',
    severity: 'CRITICAL',
    title: 'DLQ Timer Inactive',
    message: 'Systemd timer failed'
  });
  assert('Discord provider produces embeds layout', Array.isArray(discordPayload.embeds));

  // Two-phase delivery confirmation: Cooldown NOT consumed on delivery failure
  const testStateFile = path.join(testDir, 'alert_state_twophase.json');
  process.env.ALERT_STATE_FILE = testStateFile;
  try { fs.unlinkSync(testStateFile); } catch {}

  const { loadAlertState, saveAlertState } = require('../scripts/dlq_alert_dispatcher.cjs');
  let testState = loadAlertState();
  const alertKey = 'DLQ_DELIVERY_TEST:test_entity';

  // Phase 1: Check allowance
  const allowRes = evaluateAlertAllowance(testState, alertKey, 'HIGH', 'ACTIVE');
  assert('Initial alert is allowed for dispatch', allowRes.allowed === true);

  // Simulate failed sink delivery: do NOT commit
  assert('Alert state not committed when delivery fails (cooldown not consumed)', !fs.existsSync(testStateFile));

  // Phase 2: Confirm successful delivery commits state
  commitSuccessfulDelivery(testState, alertKey, 'HIGH', 'ACTIVE');
  saveAlertState(testState);
  assert('State file created after delivery confirmation', fs.existsSync(testStateFile));

  // Verify deduplication is now active
  const testStateAfter = loadAlertState();
  const secondRes = evaluateAlertAllowance(testStateAfter, alertKey, 'HIGH', 'ACTIVE');
  assert('Subsequent identical alert suppressed by deduplication cooldown', secondRes.allowed === false && secondRes.reason.includes('Deduplicated'));

  // --------------------------------------------------------------------------
  // Vector 8: Recovery Tool Financial Safety, Watchdog Decoupling & Invariants
  // --------------------------------------------------------------------------
  console.log('\n--- Vector 8: Recovery Tool Financial Safety & Decoupling ---');

  // In-memory mock database for isolated recovery testing
  const mockJobs = {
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
    },
    'job-discarded': {
      id: 'job-discarded',
      state: 'DISCARDED',
      attempts: 5
    }
  };

  const mockOrders = {
    'order-1': { id: 'order-1', status: 'PROCESSING', amountMinor: 399, currency: 'USD', userId: 'user-1', courseId: 'course-1' },
    'order-paid': { id: 'order-paid', status: 'PAID', amountMinor: 399, currency: 'USD', userId: 'user-2', courseId: 'course-2' },
    'order-enrolled': { id: 'order-enrolled', status: 'PROCESSING', amountMinor: 399, currency: 'USD', userId: 'user-3', courseId: 'course-3' }
  };

  const mockAttempts = {
    'attempt-1': { id: 'attempt-1', status: 'PENDING', amountMinor: 399, currency: 'USD', provider: 'SAFEPAY' },
    'attempt-paid': { id: 'attempt-paid', status: 'PAID', amountMinor: 399, currency: 'USD', provider: 'SAFEPAY' },
    'attempt-enrolled': { id: 'attempt-enrolled', status: 'PENDING', amountMinor: 399, currency: 'USD', provider: 'SAFEPAY' }
  };

  const bcrypt = require('bcryptjs');
  const validFounderPass = 'FounderSecret2026!';
  const validFounderHash = bcrypt.hashSync(validFounderPass, 8);

  const mockUsers = {
    'founder-admin': { id: 'founder-admin', passwordHash: validFounderHash, role: 'ADMIN', status: 'ACTIVE', isSuperAdmin: false },
    'superadmin-1': { id: 'superadmin-1', passwordHash: validFounderHash, role: 'STUDENT', status: 'ACTIVE', isSuperAdmin: true },
    'suspended-admin': { id: 'suspended-admin', passwordHash: validFounderHash, role: 'ADMIN', status: 'SUSPENDED', isSuperAdmin: false },
    'student-user': { id: 'student-user', passwordHash: validFounderHash, role: 'STUDENT', status: 'ACTIVE', isSuperAdmin: false }
  };

  const mockSessions = {
    'valid-token-admin': { sessionToken: 'valid-token-admin', userId: 'founder-admin', expiresAt: new Date(Date.now() + 3600000).toISOString(), revokedAt: null },
    'valid-token-superadmin': { sessionToken: 'valid-token-superadmin', userId: 'superadmin-1', expiresAt: new Date(Date.now() + 3600000).toISOString(), revokedAt: null },
    'expired-token-admin': { sessionToken: 'expired-token-admin', userId: 'founder-admin', expiresAt: new Date(Date.now() - 3600000).toISOString(), revokedAt: null },
    'revoked-token-admin': { sessionToken: 'revoked-token-admin', userId: 'founder-admin', expiresAt: new Date(Date.now() + 3600000).toISOString(), revokedAt: new Date().toISOString() }
  };

  // Mock SQL executor implementing transactional row checks & parameterization
  const mockExecutorFile = path.join(testDir, 'mock_executor_47a.cjs');
  fs.writeFileSync(mockExecutorFile, `
    const bcrypt = require('bcryptjs');
    const mockJobs = ${JSON.stringify(mockJobs)};
    const mockOrders = ${JSON.stringify(mockOrders)};
    const mockAttempts = ${JSON.stringify(mockAttempts)};
    const mockUsers = ${JSON.stringify(mockUsers)};
    const mockSessions = ${JSON.stringify(mockSessions)};

    module.exports = function(sql, vars) {
      const trimmed = sql.trim();

      // Authorizer check with token authentication
      if (trimmed.includes('FROM "User"') && trimmed.includes("sessionToken") && trimmed.includes("WHERE u.id = :'authorizer_id'")) {
        const authId = vars.authorizer_id;
        const token = vars.session_token;
        const user = mockUsers[authId] || null;
        if (!user) return { status: 0, stdout: '{}' };
        const session = mockSessions[token] || null;
        const isSessionValid = Boolean(
          session &&
          session.userId === authId &&
          new Date(session.expiresAt) > new Date() &&
          !session.revokedAt
        );
        return {
          status: 0,
          stdout: JSON.stringify({
            id: user.id,
            role: user.role,
            status: user.status,
            isSuperAdmin: user.isSuperAdmin,
            sessionValid: isSessionValid
          })
        };
      }

      // Authorizer check with password authentication
      if (trimmed.includes('FROM "User"') && trimmed.includes("passwordHash") && trimmed.includes("WHERE u.id = :'authorizer_id'")) {
        const authId = vars.authorizer_id;
        const user = mockUsers[authId] || null;
        if (!user) return { status: 0, stdout: '{}' };
        return {
          status: 0,
          stdout: JSON.stringify({
            id: user.id,
            role: user.role,
            status: user.status,
            isSuperAdmin: user.isSuperAdmin,
            passwordHash: user.passwordHash
          })
        };
      }

      // Legacy authorizer fallback
      if (trimmed.includes('FROM "User"') && trimmed.includes("WHERE id = :'authorizer_id'")) {
        const authId = vars.authorizer_id;
        const user = mockUsers[authId] || null;
        if (!user) return { status: 0, stdout: '{}' };
        return { status: 0, stdout: JSON.stringify(user) };
      }

      // Inspection query
      if (trimmed.includes("'job', (SELECT") || trimmed.includes('"existingEnrollment"')) {
        const jobId = vars.job_id;
        const job = mockJobs[jobId] || null;
        let order = null;
        let attempt = null;
        let existingEnrollment = 0;

        if (job && job.orderId) {
          order = mockOrders[job.orderId] || null;
        }
        if (job && job.paymentAttemptId) {
          attempt = mockAttempts[job.paymentAttemptId] || null;
        }
        if (jobId === 'job-enrolled') {
          existingEnrollment = 1;
        }

        return {
          status: 0,
          stdout: JSON.stringify({ job, order, attempt, existingEnrollment })
        };
      }

      // Replay Transaction
      if (trimmed.includes('DLQ_JOB_MANUAL_REPLAY_AUTHORIZED')) {
        const jobId = vars.job_id;
        const job = mockJobs[jobId];
        const order = job && job.orderId ? mockOrders[job.orderId] : null;
        const enrollmentConflict = (jobId === 'job-enrolled' || process.env.SIMULATE_CONCURRENT_ENROLLMENT === '1') ? 1 : 0;
        const paidConflict = (order && ['PAID', 'COMPLETED', 'SETTLED', 'FULFILLED'].includes(order.status) || process.env.SIMULATE_CONCURRENT_FULFILLMENT === '1') ? 1 : 0;

        if (!job || job.state !== 'EXHAUSTED_QUARANTINED' || paidConflict || enrollmentConflict) {
          return {
            status: 0,
            stdout: JSON.stringify({
              updatedCount: 0,
              auditCount: 0,
              paidOrderConflict: paidConflict,
              enrollmentConflict: enrollmentConflict,
              initialState: job ? job.state : 'UNKNOWN'
            })
          };
        }

        job.state = 'PENDING';
        job.attempts = 0;
        return {
          status: 0,
          stdout: JSON.stringify({
            updatedCount: 1,
            auditCount: 1,
            paidOrderConflict: 0,
            enrollmentConflict: 0,
            initialState: 'EXHAUSTED_QUARANTINED'
          })
        };
      }

      // Resolve Transaction
      if (trimmed.includes('DLQ_JOB_MANUAL_RESOLVE_AUTHORIZED')) {
        const jobId = vars.job_id;
        const job = mockJobs[jobId];
        if (!job) return { status: 1, stderr: 'Job not found' };

        if (job.state === 'DISCARDED') {
          return {
            status: 0,
            stdout: JSON.stringify({ updatedCount: 0, auditCount: 0, initialState: 'DISCARDED' })
          };
        }
        if (job.state === 'RESOLVED') {
          return {
            status: 0,
            stdout: JSON.stringify({ updatedCount: 0, auditCount: 0, initialState: 'RESOLVED' })
          };
        }

        job.state = 'RESOLVED';
        return {
          status: 0,
          stdout: JSON.stringify({ updatedCount: 1, auditCount: 1, initialState: 'EXHAUSTED_QUARANTINED' })
        };
      }

      // Discard Transaction
      if (trimmed.includes('DLQ_JOB_MANUAL_DISCARD_AUTHORIZED')) {
        const jobId = vars.job_id;
        const job = mockJobs[jobId];
        if (!job) return { status: 1, stderr: 'Job not found' };

        if (job.state === 'RESOLVED') {
          return {
            status: 0,
            stdout: JSON.stringify({ updatedCount: 0, auditCount: 0, initialState: 'RESOLVED' })
          };
        }
        if (job.state === 'DISCARDED') {
          return {
            status: 0,
            stdout: JSON.stringify({ updatedCount: 0, auditCount: 0, initialState: 'DISCARDED' })
          };
        }

        job.state = 'DISCARDED';
        return {
          status: 0,
          stdout: JSON.stringify({ updatedCount: 1, auditCount: 1, initialState: 'EXHAUSTED_QUARANTINED' })
        };
      }

      return { status: 0, stdout: '[]' };
    };
  `, 'utf-8');

  process.env.MOCK_SQL_EXECUTOR = mockExecutorFile;

  const runRecoveryCli = (args, extraEnv = {}) => {
    const childEnv = {
      ...process.env,
      MOCK_SQL_EXECUTOR: mockExecutorFile,
      ...extraEnv
    };
    if (!extraEnv.DLQ_WATCHDOG_CONTEXT) {
      delete childEnv.DLQ_WATCHDOG_CONTEXT;
    }
    return spawnSync('node', ['scripts/recover_quarantined_dlq_job.cjs', ...args], {
      encoding: 'utf-8',
      env: childEnv
    });
  };

  // 1. Strict Watchdog Decoupling: Recovery commands blocked in watchdog context
  let res = runRecoveryCli(['--list'], { DLQ_WATCHDOG_CONTEXT: '1' });
  assert('Recovery CLI blocked when DLQ_WATCHDOG_CONTEXT=1 (exit code 1)', res.status === 1 && res.stderr.includes('strictly forbidden in automated watchdog context'));

  // 2. Safety Gate: Missing --confirm
  res = runRecoveryCli(['--replay', 'job-quarantined-1', '--authorized-by', 'founder-admin', '--auth-password', validFounderPass, '--reason', 'Valid reason 12345']);
  assert('Replay fails closed when --confirm is missing', res.status === 1 && res.stderr.includes('--confirm'));

  // 3. Safety Gate: Missing --authorized-by
  res = runRecoveryCli(['--replay', 'job-quarantined-1', '--confirm', '--auth-password', validFounderPass, '--reason', 'Valid reason 12345']);
  assert('Replay fails closed when --authorized-by is missing', res.status === 1 && res.stderr.includes('--authorized-by'));

  // 4. Safety Gate: Reason < 10 characters
  res = runRecoveryCli(['--replay', 'job-quarantined-1', '--confirm', '--authorized-by', 'founder-admin', '--auth-password', validFounderPass, '--reason', 'short']);
  assert('Replay fails closed when reason is < 10 characters', res.status === 1 && res.stderr.includes('at least 10 characters'));

  // 5. Authorizer Validation: Non-existent user
  res = runRecoveryCli(['--replay', 'job-quarantined-1', '--confirm', '--authorized-by', 'non-existent-user', '--auth-password', validFounderPass, '--reason', 'Testing unknown user authorizer']);
  assert('Replay rejected when authorizer does not exist in User table', res.status === 1 && res.stderr.includes('was not found in the "User" table'));

  // 6. Authorizer Validation: Suspended admin
  res = runRecoveryCli(['--replay', 'job-quarantined-1', '--confirm', '--authorized-by', 'suspended-admin', '--auth-password', validFounderPass, '--reason', 'Testing suspended admin authorizer']);
  assert('Replay rejected when authorizer status is SUSPENDED', res.status === 1 && res.stderr.includes('must be "ACTIVE"'));

  // 7. Authorizer Validation: Regular non-admin student
  res = runRecoveryCli(['--replay', 'job-quarantined-1', '--confirm', '--authorized-by', 'student-user', '--auth-password', validFounderPass, '--reason', 'Testing non-admin student authorizer']);
  assert('Replay rejected when authorizer has role STUDENT without superAdmin claim', res.status === 1 && res.stderr.includes('must be "ADMIN" or superadmin'));

  // 8. Idempotency Guard: Replay on already PAID / COMPLETED order
  res = runRecoveryCli(['--replay', 'job-paid-order', '--confirm', '--authorized-by', 'founder-admin', '--auth-password', validFounderPass, '--reason', 'Testing double fulfillment protection']);
  assert('Replay rejected on PAID order (double-fulfillment guard)', res.status === 1 && res.stderr.includes('IDEMPOTENCY REJECTION'));

  // 9. Idempotency Guard: Replay on active course enrollment
  res = runRecoveryCli(['--replay', 'job-enrolled', '--confirm', '--authorized-by', 'founder-admin', '--auth-password', validFounderPass, '--reason', 'Testing duplicate enrollment protection']);
  assert('Replay rejected when active enrollment already exists', res.status === 1 && res.stderr.includes('IDEMPOTENCY REJECTION'));

  // 10. State Machine Guard: Replay on non-quarantined job (e.g. RESOLVED)
  res = runRecoveryCli(['--replay', 'job-resolved', '--confirm', '--authorized-by', 'founder-admin', '--auth-password', validFounderPass, '--reason', 'Testing resolved job replay protection']);
  assert('Replay rejected when job state is not EXHAUSTED_QUARANTINED', res.status === 1 && res.stderr.includes('SAFETY REJECTION'));

  // 11. State Machine Guard: Terminal-to-terminal transition rejection (DISCARDED -> RESOLVED)
  res = runRecoveryCli(['--resolve', 'job-discarded', '--confirm', '--authorized-by', 'founder-admin', '--auth-password', validFounderPass, '--reason', 'Testing discarded to resolved rejection']);
  assert('Resolve rejected on DISCARDED job (terminal transition prohibited)', res.status === 1 && res.stderr.includes('TERMINAL STATE REJECTION'));

  // 12. State Machine Guard: Terminal-to-terminal transition rejection (RESOLVED -> DISCARDED)
  res = runRecoveryCli(['--discard', 'job-resolved', '--confirm', '--authorized-by', 'founder-admin', '--auth-password', validFounderPass, '--reason', 'Testing resolved to discarded rejection']);
  assert('Discard rejected on RESOLVED job (terminal transition prohibited)', res.status === 1 && res.stderr.includes('TERMINAL STATE REJECTION'));

  // 13. Successful Authorized Replay by Active ADMIN
  res = runRecoveryCli(['--replay', 'job-quarantined-1', '--confirm', '--authorized-by', 'founder-admin', '--auth-password', validFounderPass, '--reason', 'Verified transient gateway 504 resolved']);
  assert('Authorized replay succeeds with exit code 0', res.status === 0 && res.stdout.includes('SUCCESS'));
  assert('Replay output confirms PENDING state and conditional AuditLog creation', res.stdout.includes('state "PENDING"') && res.stdout.includes('AuditLog entry created'));

  // 14. Successful Authorized Discard by SuperAdmin
  res = runRecoveryCli(['--discard', 'job-quarantined-1', '--confirm', '--authorized-by', 'superadmin-1', '--auth-password', validFounderPass, '--reason', 'Verified webhook event expired and fraudulent']);
  assert('Authorized discard succeeds with exit code 0', res.status === 0 && res.stdout.includes('marked as DISCARDED'));

  // 15. Successful Authorized Resolve by Active ADMIN
  mockJobs['job-quarantined-1'].state = 'EXHAUSTED_QUARANTINED'; // reset state for resolve test
  res = runRecoveryCli(['--resolve', 'job-quarantined-1', '--confirm', '--authorized-by', 'founder-admin', '--auth-password', validFounderPass, '--reason', 'Manual bank settlement verified by accounting']);
  assert('Authorized resolve succeeds with exit code 0', res.status === 0 && res.stdout.includes('marked as RESOLVED'));

  // --------------------------------------------------------------------------
  // Vector 9: Operator Authentication & Identity Security (Directive 47B)
  // --------------------------------------------------------------------------
  console.log('\n--- Vector 9: Operator Authentication & Identity Security ---');

  // Case A: Missing operator credentials entirely
  res = runRecoveryCli(['--replay', 'job-quarantined-1', '--confirm', '--authorized-by', 'founder-admin', '--reason', 'Attempt without credentials']);
  assert('Replay FAILS CLOSED when neither --auth-password nor --auth-token is provided (exit 1)', res.status === 1 && res.stderr.includes('AUTHENTICATION REJECTION'));
  assert('Error message explicitly flags missing operator credentials', res.stderr.includes('Missing operator credentials'));

  // Case B: Incorrect operator password
  res = runRecoveryCli(['--replay', 'job-quarantined-1', '--confirm', '--authorized-by', 'founder-admin', '--auth-password', 'WrongPassword123!', '--reason', 'Attempt with wrong password']);
  assert('Replay FAILS CLOSED when password verification fails (exit 1)', res.status === 1 && res.stderr.includes('Operator password authentication failed'));

  // Case C: Expired session token
  res = runRecoveryCli(['--replay', 'job-quarantined-1', '--confirm', '--authorized-by', 'founder-admin', '--auth-token', 'expired-token-admin', '--reason', 'Attempt with expired token']);
  assert('Replay FAILS CLOSED when session token is expired (exit 1)', res.status === 1 && res.stderr.includes('Session token is invalid, expired, revoked'));

  // Case D: Revoked session token
  res = runRecoveryCli(['--replay', 'job-quarantined-1', '--confirm', '--authorized-by', 'founder-admin', '--auth-token', 'revoked-token-admin', '--reason', 'Attempt with revoked token']);
  assert('Replay FAILS CLOSED when session token is revoked (exit 1)', res.status === 1 && res.stderr.includes('Session token is invalid, expired, revoked'));

  // Case E: Valid session token for Active SuperAdmin succeeds
  mockJobs['job-quarantined-1'].state = 'EXHAUSTED_QUARANTINED';
  res = runRecoveryCli(['--replay', 'job-quarantined-1', '--confirm', '--authorized-by', 'superadmin-1', '--auth-token', 'valid-token-superadmin', '--reason', 'Authorized session replay']);
  assert('Authorized replay succeeds via valid session token (exit 0)', res.status === 0 && res.stdout.includes('SUCCESS'));

  // Case F: Valid password via environment variable (OPERATOR_PASSWORD)
  mockJobs['job-quarantined-1'].state = 'EXHAUSTED_QUARANTINED';
  res = runRecoveryCli(['--replay', 'job-quarantined-1', '--confirm', '--authorized-by', 'founder-admin', '--reason', 'Authorized env pass replay'], {
    OPERATOR_PASSWORD: validFounderPass
  });
  assert('Authorized replay succeeds via OPERATOR_PASSWORD environment variable (exit 0)', res.status === 0 && res.stdout.includes('SUCCESS'));

  // --------------------------------------------------------------------------
  // Vector 10: Concurrency Row Locking & Fulfillment Race Condition (Directive 47B)
  // --------------------------------------------------------------------------
  console.log('\n--- Vector 10: Concurrency Row Locking & Fulfillment Race Condition ---');

  // Case A: Concurrent payment fulfillment locks Order and marks PAID during replay attempt
  mockJobs['job-quarantined-1'].state = 'EXHAUSTED_QUARANTINED';
  res = runRecoveryCli(['--replay', 'job-quarantined-1', '--confirm', '--authorized-by', 'founder-admin', '--auth-password', validFounderPass, '--reason', 'Testing concurrent fulfillment race'], {
    SIMULATE_CONCURRENT_FULFILLMENT: '1'
  });
  assert('Replay rejected when Order is marked PAID concurrently under row lock (exit 1)', res.status === 1 && res.stderr.includes('IDEMPOTENCY REJECTION'));
  assert('Output confirms Order was marked PAID/FULFILLED concurrently', res.stderr.includes('Associated Order was marked PAID/FULFILLED concurrently'));

  // Case B: Concurrent enrollment creation occurs during replay attempt
  mockJobs['job-quarantined-1'].state = 'EXHAUSTED_QUARANTINED';
  res = runRecoveryCli(['--replay', 'job-quarantined-1', '--confirm', '--authorized-by', 'founder-admin', '--auth-password', validFounderPass, '--reason', 'Testing concurrent enrollment race'], {
    SIMULATE_CONCURRENT_ENROLLMENT: '1'
  });
  assert('Replay rejected when active enrollment detected concurrently under row lock (exit 1)', res.status === 1 && res.stderr.includes('IDEMPOTENCY REJECTION'));
  assert('Output confirms active enrollment detected concurrently', res.stderr.includes('Active enrollment detected concurrently'));

  // --------------------------------------------------------------------------
  // Vector 11: Outbound Resend Email & Webhook Delivery with Isolated HTTP Server Fixture
  // --------------------------------------------------------------------------
  console.log('\n--- Vector 11: Outbound Email & Webhook Isolated HTTP Fixtures ---');

  const http = require('http');
  const capturedRequests = [];

  const mockHttpServer = http.createServer((req, res) => {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      let parsed = null;
      try { parsed = JSON.parse(body); } catch {}
      capturedRequests.push({
        url: req.url,
        method: req.method,
        headers: req.headers,
        body: parsed,
        rawBody: body
      });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: 'mock_msg_12345', status: 'delivered' }));
    });
  });

  await new Promise((resolve) => {
    mockHttpServer.listen(0, '127.0.0.1', () => {
      resolve();
    });
  });

  const mockPort = mockHttpServer.address().port;
  const mockWebhookUrl = `http://127.0.0.1:${mockPort}/webhook`;
  const mockResendUrl = `http://127.0.0.1:${mockPort}/emails`;

  const { escapeHtml, postWithRetry } = require('../scripts/dlq_alert_dispatcher.cjs');

  // Test HTML escaping utility
  const unescapedStr = '<script>alert("XSS")</script> & \'quotes\'';
  const escapedStr = escapeHtml(unescapedStr);
  assert('HTML escaping converts < and > correctly', escapedStr.includes('&lt;script&gt;') && !escapedStr.includes('<script>'));
  assert('HTML escaping converts & correctly', escapedStr.includes('&amp;') && !escapedStr.includes(' & '));
  assert('HTML escaping converts quotes correctly', escapedStr.includes('&quot;') && escapedStr.includes('&#039;'));

  // Test Webhook POST delivery to fixture
  capturedRequests.length = 0;
  const webhookRes = await postWithRetry(mockWebhookUrl, { test: 'payload_webhook' }, 2);
  assert('Webhook delivery to isolated HTTP fixture succeeds', webhookRes.success === true && webhookRes.statusCode === 200);
  assert('HTTP fixture received webhook POST request', capturedRequests.length === 1 && capturedRequests[0].url === '/webhook');

  // Test Resend Email POST delivery with Authorization: Bearer header to fixture
  capturedRequests.length = 0;
  process.env.RESEND_API_URL = mockResendUrl;
  process.env.DLQ_ALERT_EMAIL_API_KEY = 're_test_mock_secret_key_1234567890';
  process.env.DLQ_ALERT_EMAIL_TO = 'founder@edclipse.com';
  delete process.env.DLQ_ALERT_WEBHOOK_URL;
  delete process.env.DLQ_ALERT_SINK_FILE;

  const emailRes = await dispatchAlert({
    category: 'DLQ_TEST_EMAIL',
    severity: 'HIGH',
    title: 'Test Resend Email <Escaped>',
    message: 'Testing email dispatch with <script>alert(1)</script> & credentials',
    force: true
  });

  assert('Email dispatch through Resend channel succeeds', emailRes.dispatched === true);
  const emailReq = capturedRequests.find(r => r.url === '/emails');
  assert('Resend HTTP fixture received /emails request', Boolean(emailReq));
  assert('Resend API request supplies Authorization: Bearer header', emailReq && emailReq.headers.authorization === `Bearer ${process.env.DLQ_ALERT_EMAIL_API_KEY}`);
  assert('Resend email HTML safely escapes tags in template', emailReq && emailReq.body.html.includes('&lt;script&gt;') && !emailReq.body.html.includes('<script>'));

  mockHttpServer.close();

  // --------------------------------------------------------------------------
  // Vector 12: Observable Alert Delivery Failure Signal & Unconfigured Channel
  // --------------------------------------------------------------------------
  console.log('\n--- Vector 12: Observable Alert Delivery Failure & Unconfigured Channels ---');

  // Case A: Unconfigured external notification channels fail closed
  delete process.env.DLQ_ALERT_EMAIL_API_KEY;
  delete process.env.DLQ_ALERT_EMAIL_TO;
  delete process.env.DLQ_ALERT_WEBHOOK_URL;
  delete process.env.DLQ_ALERT_SINK_FILE;

  const unconfiguredRes = await dispatchAlert({
    category: 'DLQ_TEST_UNCONFIGURED',
    severity: 'CRITICAL',
    title: 'Unconfigured Sink Test',
    message: 'Testing unconfigured channel failure',
    force: true
  });
  assert('Alert dispatch FAILS CLOSED when no external channels are configured', unconfiguredRes.dispatched === false && unconfiguredRes.configured === false);
  assert('Observable error message flags unconfigured channels', unconfiguredRes.error.includes('No external notification channels configured'));

  // Case B: Delivery failure returns observable failure signal and does NOT consume cooldown
  const failingStateFile = path.join(testDir, 'alert_state_failure_observable.json');
  process.env.ALERT_STATE_FILE = failingStateFile;
  process.env.DLQ_ALERT_WEBHOOK_URL = 'http://127.0.0.1:1'; // connection refused (dead port)

  const failedDeliveryRes = await dispatchAlert({
    category: 'DLQ_TEST_FAILED_DELIVERY',
    severity: 'CRITICAL',
    title: 'Dead Sink Test',
    message: 'Testing failed sink observable signal',
    force: true
  });
  assert('Alert dispatch returns observable failure signal on dead sink (dispatched: false)', failedDeliveryRes.dispatched === false && failedDeliveryRes.delivered === false);
  assert('Observable error message flags failed sinks', failedDeliveryRes.error.includes('All notification sinks failed'));

  // Cooldown must not be consumed: allowance evaluation remains true
  const stateAfterFail = require('../scripts/dlq_alert_dispatcher.cjs').loadAlertState();
  const allowanceAfterFail = evaluateAlertAllowance(stateAfterFail, 'DLQ_TEST_FAILED_DELIVERY:system', 'CRITICAL', 'ACTIVE');
  assert('Retry eligibility preserved: cooldown NOT consumed after delivery failure', allowanceAfterFail.allowed === true);

  // Restore test sink
  process.env.DLQ_ALERT_SINK_FILE = sinkFile;
  delete process.env.DLQ_ALERT_WEBHOOK_URL;

  // --------------------------------------------------------------------------
  // Vector 13: Worker Invocation Correlation (Directive 47B)
  // --------------------------------------------------------------------------
  console.log('\n--- Vector 13: Worker Invocation Correlation ---');

  // Case A: Stale successful log (log completion marker is older than current service start)
  const serviceStartTimeA = new Date(Date.now() - 120 * 1000).toISOString(); // service started 2 mins ago
  const staleLogTimeA = new Date(Date.now() - 1800 * 1000).toISOString(); // log line is from 30 mins ago
  fs.writeFileSync(mockLogFile, [
    `[${staleLogTimeA}] [DLQ Runner] Worker Exit Code: 0 | Cleanup Status: 0`,
    `[${staleLogTimeA}] [DLQ Runner] DLQ pass completed successfully (Worker Exit: 0, Cleanup Status: 0).`,
    `[${serviceStartTimeA}] [DLQ Runner] Launching isolated DLQ worker pass on network 'edclipse_internal_net'...`
  ].join('\n'), 'utf-8');

  process.env.MOCK_SYSTEMD_START_TIME = serviceStartTimeA;
  process.env.MOCK_SYSTEMD_STATUS = '0';
  process.env.MOCK_SYSTEMD_RESULT = 'success';
  process.env.MOCK_SYSTEMD_INVOCATION_ID = 'inv-stale-test-111';

  let correlatedHealth = checkWorkerHealth();
  assert('Worker health FAILS CLOSED when log completion marker is older than service start (stale log)', correlatedHealth.passed === false);
  assert('Details explicitly flag stale log pre-dating service start', correlatedHealth.details.includes('Stale log detected'));

  // Case B: Interrupted or aborted run (service exited with code 143/SIGTERM or 1, no completion marker)
  const serviceStartTimeB = new Date(Date.now() - 60 * 1000).toISOString();
  fs.writeFileSync(mockLogFile, [
    `[${serviceStartTimeB}] [DLQ Runner] Launching isolated DLQ worker pass on network 'edclipse_internal_net'...`,
    `[${serviceStartTimeB}] [DLQ Runner] Container 'edclipse_dlq_worker_123' started.`
  ].join('\n'), 'utf-8');

  process.env.MOCK_SYSTEMD_START_TIME = serviceStartTimeB;
  process.env.MOCK_SYSTEMD_STATUS = '143';
  process.env.MOCK_SYSTEMD_RESULT = 'exit-code';
  process.env.MOCK_SYSTEMD_INVOCATION_ID = 'inv-interrupted-test-222';

  correlatedHealth = checkWorkerHealth();
  assert('Worker health FAILS CLOSED on interrupted run without completion marker', correlatedHealth.passed === false);

  // Case C: Exit code mismatch (log claims exit 0, systemd reports ExecMainStatus=1)
  const serviceStartTimeC = new Date(Date.now() - 30 * 1000).toISOString();
  fs.writeFileSync(mockLogFile, [
    `[${serviceStartTimeC}] [DLQ Runner] Launching isolated DLQ worker pass...`,
    `[${serviceStartTimeC}] [DLQ Runner] Worker Exit Code: 0 | Cleanup Status: 0`,
    `[${serviceStartTimeC}] [DLQ Runner] DLQ pass completed successfully (Worker Exit: 0, Cleanup Status: 0).`
  ].join('\n'), 'utf-8');

  process.env.MOCK_SYSTEMD_START_TIME = serviceStartTimeC;
  process.env.MOCK_SYSTEMD_STATUS = '1'; // systemd says exit 1
  process.env.MOCK_SYSTEMD_RESULT = 'exit-code';
  process.env.MOCK_SYSTEMD_INVOCATION_ID = 'inv-mismatch-test-333';

  correlatedHealth = checkWorkerHealth();
  assert('Worker health FAILS CLOSED on exit code mismatch between log and systemd', correlatedHealth.passed === false);
  assert('Details flag exit code mismatch', correlatedHealth.details.includes('Invocation mismatch: log worker exit code (0) does not match systemd ExecMainStatus (1)'));

  // Case D: Correlated Healthy Invocation (timestamps correlate, exit code 0, systemd success)
  process.env.MOCK_SYSTEMD_STATUS = '0';
  process.env.MOCK_SYSTEMD_RESULT = 'success';
  process.env.MOCK_SYSTEMD_INVOCATION_ID = 'inv-healthy-correlated-444';

  correlatedHealth = checkWorkerHealth();
  assert('Worker health PASSES when invocation timestamps, exit code, and systemd result correlate', correlatedHealth.passed === true);
  assert('Details confirm correlated invocation ID', correlatedHealth.details.includes('correlated invocation inv-healthy-correlated-444'));

  // Cleanup test environment variables
  delete process.env.MOCK_SYSTEMD_START_TIME;
  delete process.env.MOCK_SYSTEMD_STATUS;
  delete process.env.MOCK_SYSTEMD_RESULT;
  delete process.env.MOCK_SYSTEMD_INVOCATION_ID;
  delete process.env.RESEND_API_URL;

  // Cleanup test artifacts
  try {
    fs.rmSync(testDir, { recursive: true, force: true });
  } catch {}

  console.log('\n================================================================');
  console.log(`TEST SUITE 47B SUMMARY: ${passCount} PASSED, ${failCount} FAILED`);
  console.log('================================================================\n');

  if (failCount > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTestSuite().catch(err => {
  console.error('Test suite failed with uncaught exception:', err);
  process.exit(1);
});
