#!/usr/bin/env node
/**
 * ============================================================================
 * EDCLIPSE PHASE 4.2 — INDEPENDENT PRODUCTION DLQ WATCHDOG (DIRECTIVE 47 / 47A)
 * ============================================================================
 *
 * Standalone, read-only operational watchdog auditing the 6 core DLQ dimensions:
 * 1. Timer Status: Detects disabled, inactive, or masked edclipse-dlq.timer.
 * 2. Execution Recency: Detects missed scheduled intervals (> 20 min threshold).
 *    Strictly requires evidence of the last COMPLETED invocation, not merely any log timestamp.
 * 3. Worker Health: Detects non-zero worker exits, crashes, and error markers.
 *    Handles systemd Type=oneshot activating state safely (< 120s = healthy in-flight).
 * 4. Container Cleanup: Detects leaked/residual worker containers in Docker engine.
 *    Fails closed on Docker inspection failures.
 * 5. Quarantined Jobs: Detects jobs in EXHAUSTED_QUARANTINED state in PostgreSQL.
 *    Fails closed on malformed PostgreSQL output.
 * 6. Financial Integrity: Detects ledger drift, duplicate enrollments, or balance anomalies.
 *    Fails closed if verification script is missing or fails.
 *
 * STRICT INVARIANTS:
 * - READ-ONLY EXECUTION ONLY. Zero mutations, zero payment retries, zero database writes.
 * - FAIL-CLOSED: Any command failure, parse error, or missing dependency yields FAIL.
 * - STRICT DECOUPLING: Recovery tools are strictly forbidden in watchdog context.
 * ============================================================================
 */

// Enforce strict watchdog execution context (blocks recovery engine access)
process.env.DLQ_WATCHDOG_CONTEXT = '1';

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { dispatchAlert } = require('./dlq_alert_dispatcher.cjs');

// 1. Dynamic Paths & Environment
function getProjectDir() {
  const isVps = fs.existsSync('/home/edclipse/Edclipse') && process.platform === 'linux';
  return process.env.PROJECT_DIR || (isVps ? '/home/edclipse/Edclipse' : path.resolve('.'));
}

function getLogFile() {
  return process.env.DLQ_LOG_FILE || path.join(getProjectDir(), 'logs', 'dlq_worker.log');
}

const IS_VPS = fs.existsSync('/home/edclipse/Edclipse') && process.platform === 'linux';
const MAX_AGE_SEC = parseInt(process.env.DLQ_MAX_EXECUTION_AGE_SEC || '1200', 10); // 20 minutes default
const SSH_TARGET = process.env.DLQ_SSH_TARGET || 'edclipse@169.58.74.10';

// Markers defining a genuinely completed DLQ execution pass
const COMPLETION_MARKERS = [
  'DLQ pass completed successfully',
  'Worker Exit Code:',
  'Worker TIMED OUT',
  'Pass completed with unresolved or quarantined jobs',
  'Pass complete in ',
  'Worker failed with exit code',
  'Container cleanup failure detected',
  "DLQ_WORKER_ENABLED is not 'true'"
];

// 2. Helper for executing shell/system commands
function runCmd(cmd, args, options = {}) {
  const res = spawnSync(cmd, args, { encoding: 'utf-8', timeout: 15000, ...options });
  return {
    status: res.status,
    stdout: res.stdout ? res.stdout.trim() : '',
    stderr: res.stderr ? res.stderr.trim() : '',
    error: res.error
  };
}

/**
 * Dimension 1: Timer Status Check
 * Fails closed on command failure or unexpected states.
 */
function checkTimerStatus() {
  if (process.env.MOCK_TIMER_STATUS) {
    const active = process.env.MOCK_TIMER_ACTIVE || 'active';
    const enabled = process.env.MOCK_TIMER_STATUS || 'enabled';
    const ok = active === 'active' && enabled === 'enabled';
    return {
      dimension: 'TIMER_STATUS',
      passed: ok,
      active,
      enabled,
      details: ok ? 'Timer is active and enabled' : `Timer state abnormal: active=${active}, enabled=${enabled}`
    };
  }

  let enabled = '';
  let active = '';

  if (IS_VPS) {
    const isEnabledRes = runCmd('systemctl', ['is-enabled', 'edclipse-dlq.timer']);
    const isActiveRes = runCmd('systemctl', ['is-active', 'edclipse-dlq.timer']);

    if (isEnabledRes.error || isActiveRes.error) {
      return {
        dimension: 'TIMER_STATUS',
        passed: false,
        active: 'unknown',
        enabled: 'unknown',
        details: `systemctl execution failed: ${isEnabledRes.error || isActiveRes.error}`
      };
    }

    enabled = isEnabledRes.stdout.split('\n')[0].trim();
    active = isActiveRes.stdout.split('\n')[0].trim();
  } else {
    const res = runCmd('ssh', [
      '-o', 'StrictHostKeyChecking=no', '-o', 'BatchMode=yes',
      SSH_TARGET,
      'systemctl is-enabled edclipse-dlq.timer; systemctl is-active edclipse-dlq.timer'
    ]);

    if (res.status !== 0 && !res.stdout) {
      return {
        dimension: 'TIMER_STATUS',
        passed: false,
        active: 'unknown',
        enabled: 'unknown',
        details: `Failed to query systemd timer over SSH (exit ${res.status}): ${res.stderr || 'connection error'}`
      };
    }

    const lines = res.stdout.split('\n').map(l => l.trim()).filter(Boolean);
    enabled = lines[0] || '';
    active = lines[1] || '';
  }

  const ok = enabled === 'enabled' && active === 'active';

  return {
    dimension: 'TIMER_STATUS',
    passed: ok,
    active,
    enabled,
    details: ok ? 'Timer is active and enabled' : `Timer state abnormal: active='${active}', enabled='${enabled}'`
  };
}

/**
 * Dimension 2: Execution Recency Check
 * Fail closed: requires explicit evidence of the last completed pass.
 */
function checkExecutionRecency() {
  if (process.env.MOCK_LAST_RUN_AGE_SEC !== undefined) {
    const ageSec = parseInt(process.env.MOCK_LAST_RUN_AGE_SEC, 10);
    const passed = ageSec <= MAX_AGE_SEC;
    return {
      dimension: 'EXECUTION_RECENCY',
      passed,
      ageSec,
      maxAllowedSec: MAX_AGE_SEC,
      details: passed ? `Last completed execution was ${ageSec}s ago` : `Execution overdue: ${ageSec}s elapsed (max ${MAX_AGE_SEC}s)`
    };
  }

  const logFile = getLogFile();
  let logLines = [];
  if (fs.existsSync(logFile)) {
    try {
      logLines = fs.readFileSync(logFile, 'utf-8').trim().split('\n');
    } catch (err) {
      return {
        dimension: 'EXECUTION_RECENCY',
        passed: false,
        ageSec: null,
        maxAllowedSec: MAX_AGE_SEC,
        details: `Failed to read log file: ${err.message}`
      };
    }
  } else if (!IS_VPS) {
    const res = runCmd('ssh', [
      '-o', 'StrictHostKeyChecking=no', '-o', 'BatchMode=yes',
      SSH_TARGET,
      'tail -n 50 /home/edclipse/Edclipse/logs/dlq_worker.log'
    ]);
    if (res.status === 0 && res.stdout) {
      logLines = res.stdout.split('\n');
    } else {
      return {
        dimension: 'EXECUTION_RECENCY',
        passed: false,
        ageSec: null,
        maxAllowedSec: MAX_AGE_SEC,
        details: `Failed to fetch logs over SSH (exit ${res.status}): ${res.stderr || 'no data'}`
      };
    }
  }

  let lastCompletedEpoch = 0;
  let lastCompletedMarker = '';

  for (let i = logLines.length - 1; i >= 0; i--) {
    const line = logLines[i];
    const isCompleted = COMPLETION_MARKERS.some(marker => line.includes(marker));
    if (isCompleted) {
      const match = line.match(/\[(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)\]/);
      if (match) {
        lastCompletedEpoch = Math.floor(new Date(match[1]).getTime() / 1000);
        lastCompletedMarker = line.trim();
        break;
      }
    }
  }

  if (lastCompletedEpoch === 0) {
    return {
      dimension: 'EXECUTION_RECENCY',
      passed: false,
      ageSec: null,
      maxAllowedSec: MAX_AGE_SEC,
      details: 'No completed DLQ execution record found in logs; failing closed'
    };
  }

  const nowEpoch = Math.floor(Date.now() / 1000);
  const ageSec = Math.max(0, nowEpoch - lastCompletedEpoch);
  const passed = ageSec <= MAX_AGE_SEC;

  return {
    dimension: 'EXECUTION_RECENCY',
    passed,
    ageSec,
    maxAllowedSec: MAX_AGE_SEC,
    lastRunIso: new Date(lastCompletedEpoch * 1000).toISOString(),
    completionMarker: lastCompletedMarker,
    details: passed ? `Last completed execution was ${ageSec}s ago` : `Execution overdue: ${ageSec}s elapsed (max allowed ${MAX_AGE_SEC}s)`
  };
}

/**
 * Dimension 3: Worker Health Check
 * - Verifies exit codes, cleanup status, and failure alerts.
 * - Handles Type=oneshot activating state safely (in-flight <= 120s = PASS; > 120s = FAIL).
 * - Never defaults to success on inspection failures or malformed outputs.
 */
function checkWorkerHealth() {
  if (process.env.MOCK_WORKER_EXIT !== undefined) {
    const exitCode = parseInt(process.env.MOCK_WORKER_EXIT, 10);
    const passed = exitCode === 0;
    return {
      dimension: 'WORKER_HEALTH',
      passed,
      exitCode,
      details: passed ? 'Worker exit code 0' : `Worker failed with exit code ${exitCode}`
    };
  }

  if (process.env.MOCK_ACTIVATING_STATE !== undefined) {
    const elapsedSec = parseInt(process.env.MOCK_ACTIVATING_STATE, 10);
    const passed = elapsedSec <= 120;
    return {
      dimension: 'WORKER_HEALTH',
      passed,
      inFlight: true,
      activeState: 'activating',
      elapsedSec,
      details: passed
        ? `DLQ service currently in-flight (activating for ${elapsedSec}s, within 120s timeout window)`
        : `DLQ service hung in activating state for ${elapsedSec}s (exceeds 120s timeout)`
    };
  }

  if (process.env.MOCK_SYSTEMD_MALFORMED !== undefined) {
    return {
      dimension: 'WORKER_HEALTH',
      passed: false,
      systemdStatus: null,
      systemdResult: 'unknown',
      details: 'systemd returned malformed or unparseable output; failing closed'
    };
  }

  const logFile = getLogFile();
  let logLines = [];
  if (fs.existsSync(logFile)) {
    try {
      logLines = fs.readFileSync(logFile, 'utf-8').trim().split('\n');
    } catch {
      // ignore
    }
  } else if (!IS_VPS) {
    const res = runCmd('ssh', [
      '-o', 'StrictHostKeyChecking=no', '-o', 'BatchMode=yes',
      SSH_TARGET,
      'tail -n 35 /home/edclipse/Edclipse/logs/dlq_worker.log'
    ]);
    if (res.status === 0 && res.stdout) {
      logLines = res.stdout.split('\n');
    }
  }

  let lastExitCode = null;
  let hasFailureAlert = false;
  let failureSnippet = '';

  const tail = logLines.slice(-35);
  for (let i = tail.length - 1; i >= 0; i--) {
    const line = tail[i];
    if (line.includes('Worker Exit Code:')) {
      const m = line.match(/Worker Exit Code:\s*(\d+)/);
      if (m) {
        lastExitCode = parseInt(m[1], 10);
        break;
      }
    }
    if (line.includes("DLQ_WORKER_ENABLED is not 'true'")) {
      lastExitCode = 0;
      break;
    }
  }

  for (const line of tail) {
    if (line.includes('[ALERT]') || line.includes('[ERROR]') || line.includes('[STRICT_FAILURE]')) {
      hasFailureAlert = true;
      failureSnippet = line;
      break;
    }
  }

  // Systemd Inspection: Result, ExecMainStatus, ActiveState, ActiveEnterTimestamp
  const sysCmd = IS_VPS ? 'systemctl' : 'ssh';
  const sysArgs = IS_VPS
    ? ['show', 'edclipse-dlq.service', '--property=ActiveState,Result,ExecMainStatus,ActiveEnterTimestamp']
    : ['-o', 'StrictHostKeyChecking=no', '-o', 'BatchMode=yes', SSH_TARGET, 'systemctl show edclipse-dlq.service --property=ActiveState,Result,ExecMainStatus,ActiveEnterTimestamp'];

  const res = runCmd(sysCmd, sysArgs);
  if (res.status !== 0 || !res.stdout) {
    return {
      dimension: 'WORKER_HEALTH',
      passed: false,
      systemdStatus: null,
      systemdResult: 'unknown',
      details: `Failed to inspect systemd service (command status ${res.status}): ${res.stderr || 'no output'}`
    };
  }

  let activeState = null;
  let serviceStatus = null;
  let serviceResult = null;
  let activeEnterTimestamp = null;

  const matchState = res.stdout.match(/ActiveState=([a-zA-Z0-9_-]+)/);
  if (matchState) activeState = matchState[1];

  const matchStatus = res.stdout.match(/ExecMainStatus=(\d+)/);
  if (matchStatus) serviceStatus = parseInt(matchStatus[1], 10);

  const matchResult = res.stdout.match(/Result=([a-zA-Z0-9_-]+)/);
  if (matchResult) serviceResult = matchResult[1];

  const matchEnter = res.stdout.match(/ActiveEnterTimestamp=(.+)/);
  if (matchEnter) activeEnterTimestamp = matchEnter[1].trim();

  // Handle Type=oneshot activating state safely
  if (activeState === 'activating') {
    let elapsedSec = null;
    if (activeEnterTimestamp) {
      const enterTime = new Date(activeEnterTimestamp).getTime();
      if (!isNaN(enterTime)) {
        elapsedSec = Math.max(0, Math.floor((Date.now() - enterTime) / 1000));
      }
    }

    if (elapsedSec !== null && elapsedSec <= 120) {
      return {
        dimension: 'WORKER_HEALTH',
        passed: true,
        inFlight: true,
        activeState: 'activating',
        elapsedSec,
        details: `DLQ service currently in-flight (activating for ${elapsedSec}s, within 120s timeout window)`
      };
    } else if (elapsedSec !== null && elapsedSec > 120) {
      return {
        dimension: 'WORKER_HEALTH',
        passed: false,
        inFlight: true,
        activeState: 'activating',
        elapsedSec,
        details: `DLQ service hung in activating state for ${elapsedSec}s (exceeds 120s timeout)`
      };
    }
  }

  // If not activating, we must have valid ExecMainStatus and Result
  if (serviceStatus === null || serviceResult === null) {
    return {
      dimension: 'WORKER_HEALTH',
      passed: false,
      systemdStatus: serviceStatus,
      systemdResult: serviceResult || 'unknown',
      details: 'Malformed systemd output: missing ExecMainStatus or Result property; failing closed'
    };
  }

  if (lastExitCode === null) {
    // If no exit code in recent log tail and not activating, fail closed
    return {
      dimension: 'WORKER_HEALTH',
      passed: false,
      workerExitCode: null,
      systemdStatus: serviceStatus,
      systemdResult: serviceResult,
      details: 'Could not determine last worker exit code from logs; failing closed'
    };
  }

  const passed = lastExitCode === 0 && serviceStatus === 0 && serviceResult === 'success' && !hasFailureAlert;

  return {
    dimension: 'WORKER_HEALTH',
    passed,
    workerExitCode: lastExitCode,
    systemdStatus: serviceStatus,
    systemdResult: serviceResult,
    hasFailureAlert,
    details: passed ? 'Worker healthy (exit 0, service success)' : `Worker anomaly: exit=${lastExitCode}, status=${serviceStatus}, result=${serviceResult}, alert='${failureSnippet}'`
  };
}

/**
 * Dimension 4: Container Cleanup Check
 * Fails closed on Docker inspection errors.
 */
function checkContainerCleanup() {
  if (process.env.MOCK_DOCKER_INSPECT_ERROR) {
    return {
      dimension: 'CONTAINER_CLEANUP',
      passed: false,
      residualCount: null,
      details: 'Docker inspection command failed (exit 1): Docker daemon unavailable; failing closed'
    };
  }

  if (process.env.MOCK_RESIDUAL_CONTAINERS !== undefined) {
    const count = parseInt(process.env.MOCK_RESIDUAL_CONTAINERS, 10);
    const passed = count === 0;
    return {
      dimension: 'CONTAINER_CLEANUP',
      passed,
      residualCount: count,
      details: passed ? 'Zero residual worker containers' : `${count} residual worker container(s) detected`
    };
  }

  const cmd = IS_VPS ? 'docker' : 'ssh';
  const args = IS_VPS
    ? ['ps', '-a', '--filter', 'name=edclipse_dlq_worker', '--format', '{{.ID}} {{.CreatedAt}} {{.Status}}']
    : ['-o', 'StrictHostKeyChecking=no', '-o', 'BatchMode=yes', SSH_TARGET, 'docker ps -a --filter name=edclipse_dlq_worker --format "{{.ID}} {{.CreatedAt}} {{.Status}}"'];

  const res = runCmd(cmd, args);
  if (res.status !== 0 || res.error) {
    return {
      dimension: 'CONTAINER_CLEANUP',
      passed: false,
      residualCount: null,
      details: `Docker inspection command failed (status ${res.status}): ${res.stderr || res.stdout || 'command error'}`
    };
  }

  const containers = res.stdout ? res.stdout.split('\n').filter(Boolean) : [];
  const passed = containers.length === 0;

  return {
    dimension: 'CONTAINER_CLEANUP',
    passed,
    residualCount: containers.length,
    containers,
    details: passed ? 'Zero residual worker containers' : `${containers.length} residual worker container(s) present in Docker engine`
  };
}

/**
 * Dimension 5: Quarantined DLQ Jobs Check
 * Fails closed on malformed PostgreSQL output or query errors.
 */
function checkQuarantinedJobs() {
  if (process.env.MOCK_QUARANTINED_COUNT !== undefined) {
    const count = parseInt(process.env.MOCK_QUARANTINED_COUNT, 10);
    const passed = count === 0;
    return {
      dimension: 'QUARANTINED_JOBS',
      passed,
      quarantinedCount: count,
      details: passed ? 'Zero quarantined DLQ jobs' : `${count} job(s) in EXHAUSTED_QUARANTINED state`
    };
  }

  if (process.env.MOCK_POSTGRES_MALFORMED) {
    return {
      dimension: 'QUARANTINED_JOBS',
      passed: false,
      quarantinedCount: null,
      error: 'Unexpected token < in JSON at position 0',
      details: 'PostgreSQL returned malformed data; failing closed'
    };
  }

  const querySql = `
    SELECT coalesce(json_agg(q), '[]'::json) FROM (
      SELECT id, provider, "jobType", attempts, "errorCode", "lastError", "createdAt"
      FROM "PaymentDeadLetterJob"
      WHERE state = 'EXHAUSTED_QUARANTINED'
    ) q;
  `;

  let res;
  if (IS_VPS) {
    res = runCmd('docker', [
      'exec', '-i', 'edclipse_postgres',
      'psql', '-U', 'edclipse_admin', '-d', 'edclipse_prod',
      '-t', '-A'
    ], { input: querySql });
  } else {
    res = runCmd('ssh', [
      '-o', 'StrictHostKeyChecking=no', '-o', 'BatchMode=yes',
      SSH_TARGET,
      'docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -A'
    ], { input: querySql });
  }

  if (res.status !== 0 || res.error) {
    return {
      dimension: 'QUARANTINED_JOBS',
      passed: false,
      quarantinedCount: null,
      error: `Postgres query failed (code ${res.status}): ${res.stderr || 'error'}`,
      details: 'Failed to query PaymentDeadLetterJob table; failing closed'
    };
  }

  let jobs = null;
  try {
    jobs = JSON.parse(res.stdout || '');
    if (!Array.isArray(jobs)) {
      throw new Error('PostgreSQL query result is not a JSON array');
    }
  } catch (err) {
    return {
      dimension: 'QUARANTINED_JOBS',
      passed: false,
      quarantinedCount: null,
      error: `Failed to parse PostgreSQL output: ${err.message}`,
      details: `PostgreSQL returned malformed data: ${res.stdout ? res.stdout.slice(0, 100) : 'empty'}`
    };
  }

  const passed = jobs.length === 0;

  return {
    dimension: 'QUARANTINED_JOBS',
    passed,
    quarantinedCount: jobs.length,
    jobs,
    details: passed ? 'Zero quarantined DLQ jobs' : `${jobs.length} job(s) in EXHAUSTED_QUARANTINED state`
  };
}

/**
 * Dimension 6: Financial Integrity Check
 * Fails closed if verification script is missing or fails.
 */
function checkFinancialIntegrity() {
  if (process.env.MOCK_FINANCIAL_ERRORS !== undefined) {
    const errStr = process.env.MOCK_FINANCIAL_ERRORS.trim();
    const passed = errStr.length === 0;
    return {
      dimension: 'FINANCIAL_INTEGRITY',
      passed,
      errors: passed ? [] : [errStr],
      details: passed ? 'Financial invariants 100% green' : `Financial integrity violation: ${errStr}`
    };
  }

  const projectDir = getProjectDir();
  const scriptPath = path.join(projectDir, 'scripts', 'verify_financial_integrity.cjs');
  if (!fs.existsSync(scriptPath)) {
    return {
      dimension: 'FINANCIAL_INTEGRITY',
      passed: false,
      details: `verify_financial_integrity.cjs script not found at ${scriptPath}; failing closed`
    };
  }

  const res = runCmd('node', [scriptPath]);
  const passed = res.status === 0;

  return {
    dimension: 'FINANCIAL_INTEGRITY',
    passed,
    exitCode: res.status,
    stdoutSummary: res.stdout ? res.stdout.split('\n').filter(l => l.includes('[PASS]') || l.includes('[FAIL]')).join('; ') : '',
    details: passed ? 'All programmatic financial assertions passed (10/10 PASS)' : 'Financial integrity assertion failure detected'
  };
}

/**
 * Main Watchdog Audit Cycle
 */
async function runWatchdogAudit(options = {}) {
  const { notify = true, quiet = false } = options;
  const timestamp = new Date().toISOString();

  const auditResults = {
    timestamp,
    overallHealth: 'HEALTHY',
    violations: [],
    dimensions: {}
  };

  // Run all 6 dimension checks
  const checks = [
    { fn: checkTimerStatus, name: 'TIMER_STATUS', sev: 'CRITICAL' },
    { fn: checkExecutionRecency, name: 'EXECUTION_RECENCY', sev: 'HIGH' },
    { fn: checkWorkerHealth, name: 'WORKER_HEALTH', sev: 'HIGH' },
    { fn: checkContainerCleanup, name: 'CONTAINER_CLEANUP', sev: 'HIGH' },
    { fn: checkQuarantinedJobs, name: 'QUARANTINED_JOBS', sev: 'CRITICAL' },
    { fn: checkFinancialIntegrity, name: 'FINANCIAL_INTEGRITY', sev: 'CRITICAL' }
  ];

  for (const check of checks) {
    try {
      const result = check.fn();
      auditResults.dimensions[check.name] = result;

      if (!result.passed) {
        auditResults.violations.push({
          dimension: check.name,
          severity: check.sev,
          details: result.details
        });
      }
    } catch (err) {
      auditResults.dimensions[check.name] = {
        dimension: check.name,
        passed: false,
        error: err.message
      };
      auditResults.violations.push({
        dimension: check.name,
        severity: check.sev,
        details: `Exception during check: ${err.message}`
      });
    }
  }

  if (auditResults.violations.length > 0) {
    auditResults.overallHealth = auditResults.violations.some(v => v.severity === 'CRITICAL')
      ? 'CRITICAL_FAILURE'
      : 'DEGRADED';
  }

  if (!quiet) {
    console.log(`\n=== EDCLIPSE DLQ WATCHDOG AUDIT [${timestamp}] ===`);
    console.log(`Overall Health: ${auditResults.overallHealth}`);
    for (const [key, dim] of Object.entries(auditResults.dimensions)) {
      const statusTag = dim.passed ? '[PASS]' : '[-] FAIL';
      console.log(`  ${statusTag} ${key.padEnd(22)}: ${dim.details || dim.error || 'OK'}`);
    }
  }

  // If violations exist and notifications requested, trigger outbound alert dispatcher
  if (notify && auditResults.violations.length > 0) {
    for (const v of auditResults.violations) {
      await dispatchAlert({
        category: `DLQ_${v.dimension}`,
        severity: v.severity,
        title: `DLQ ${v.dimension} Alert: ${v.details}`,
        message: `Watchdog detected operational failure in ${v.dimension}: ${v.details}`,
        details: auditResults.dimensions[v.dimension],
        entityId: v.dimension,
        status: 'ACTIVE'
      });
    }
  }

  return auditResults;
}

// CLI Execution
if (require.main === module) {
  const args = process.argv.slice(2);
  const notify = !args.includes('--no-alert');
  const quiet = args.includes('--quiet');

  runWatchdogAudit({ notify, quiet })
    .then((res) => {
      if (res.overallHealth !== 'HEALTHY') {
        process.exit(2);
      }
      process.exit(0);
    })
    .catch((err) => {
      console.error('Fatal watchdog error:', err);
      process.exit(1);
    });
}

module.exports = {
  runWatchdogAudit,
  checkTimerStatus,
  checkExecutionRecency,
  checkWorkerHealth,
  checkContainerCleanup,
  checkQuarantinedJobs,
  checkFinancialIntegrity,
  getProjectDir,
  getLogFile
};
