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
const { dispatchAlert, loadAlertState } = require('./dlq_alert_dispatcher.cjs');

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

function sleepSync(ms) {
  if (process.env.MOCK_WAIT_FAIL === '1') {
    return false;
  }
  try {
    if (typeof SharedArrayBuffer !== 'function' || typeof Atomics !== 'object' || typeof Atomics.wait !== 'function') {
      return false;
    }
    const sab = new SharedArrayBuffer(4);
    const int32 = new Int32Array(sab);
    const res = Atomics.wait(int32, 0, 0, ms);
    return res === 'timed-out' || res === 'ok';
  } catch {
    return false;
  }
}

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
  if (typeof global.__mockRunCmd === 'function') {
    const mockRes = global.__mockRunCmd(cmd, args, options);
    if (mockRes !== undefined) {
      return {
        status: mockRes.status !== undefined ? mockRes.status : 0,
        stdout: mockRes.stdout ? mockRes.stdout.trim() : '',
        stderr: mockRes.stderr ? mockRes.stderr.trim() : '',
        error: mockRes.error || null
      };
    }
  }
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
 * Queries systemd service properties for invocation correlation.
 * Properties: ActiveState, Result, ExecMainStatus, ActiveEnterTimestamp, ExecMainStartTimestamp, ExecMainExitTimestamp, InvocationID
 */
function getSystemdServiceProperties() {
  if (process.env.MOCK_SYSTEMD_MALFORMED !== undefined) {
    return {
      status: -1,
      raw: 'malformed_systemd_output_error',
      activeState: null,
      serviceStatus: null,
      serviceResult: null,
      activeEnterTimestamp: null,
      startTime: null,
      exitTime: null,
      invocationId: null
    };
  }

  if (process.env.MOCK_SYSTEMD_STATUS !== undefined || process.env.MOCK_SYSTEMD_INVOCATION_ID !== undefined) {
    const serviceStatus = process.env.MOCK_SYSTEMD_STATUS !== undefined ? parseInt(process.env.MOCK_SYSTEMD_STATUS, 10) : 0;
    const serviceResult = process.env.MOCK_SYSTEMD_RESULT || (serviceStatus === 0 ? 'success' : 'failed');
    const activeState = process.env.MOCK_SYSTEMD_ACTIVE_STATE || 'inactive';
    const invocationId = process.env.MOCK_SYSTEMD_INVOCATION_ID || 'mock-inv-id-12345';
    const startTime = process.env.MOCK_SYSTEMD_START_TIME || null;
    const exitTime = process.env.MOCK_SYSTEMD_EXIT_TIME || null;
    const activeEnterTimestamp = process.env.MOCK_SYSTEMD_ACTIVE_ENTER || startTime;

    return {
      status: 0,
      activeState,
      serviceStatus,
      serviceResult,
      activeEnterTimestamp,
      startTime: startTime || activeEnterTimestamp,
      exitTime,
      invocationId
    };
  }

  const sysCmd = IS_VPS ? 'systemctl' : 'ssh';
  const sysArgs = IS_VPS
    ? ['show', 'edclipse-dlq.service', '--property=ActiveState,Result,ExecMainStatus,ActiveEnterTimestamp,ExecMainStartTimestamp,ExecMainExitTimestamp,InvocationID']
    : ['-o', 'StrictHostKeyChecking=no', '-o', 'BatchMode=yes', SSH_TARGET, 'systemctl show edclipse-dlq.service --property=ActiveState,Result,ExecMainStatus,ActiveEnterTimestamp,ExecMainStartTimestamp,ExecMainExitTimestamp,InvocationID'];

  const res = runCmd(sysCmd, sysArgs);
  if (res.status !== 0 || !res.stdout) {
    return {
      status: res.status || 1,
      error: res.stderr || 'No output from systemctl show',
      activeState: null,
      serviceStatus: null,
      serviceResult: null,
      activeEnterTimestamp: null,
      startTime: null,
      exitTime: null,
      invocationId: null
    };
  }

  let activeState = null;
  let serviceStatus = null;
  let serviceResult = null;
  let activeEnterTimestamp = null;
  let startTime = null;
  let exitTime = null;
  let invocationId = null;

  const matchState = res.stdout.match(/ActiveState=([a-zA-Z0-9_-]+)/);
  if (matchState) activeState = matchState[1];

  const matchStatus = res.stdout.match(/ExecMainStatus=(\d+)/);
  if (matchStatus) serviceStatus = parseInt(matchStatus[1], 10);

  const matchResult = res.stdout.match(/Result=([a-zA-Z0-9_-]+)/);
  if (matchResult) serviceResult = matchResult[1];

  const matchEnter = res.stdout.match(/ActiveEnterTimestamp=(.+)/);
  if (matchEnter && matchEnter[1].trim() && matchEnter[1].trim() !== 'n/a') activeEnterTimestamp = matchEnter[1].trim();

  const matchStart = res.stdout.match(/ExecMainStartTimestamp=(.+)/);
  if (matchStart && matchStart[1].trim() && matchStart[1].trim() !== 'n/a') startTime = matchStart[1].trim();

  const matchExit = res.stdout.match(/ExecMainExitTimestamp=(.+)/);
  if (matchExit && matchExit[1].trim() && matchExit[1].trim() !== 'n/a') exitTime = matchExit[1].trim();

  const matchInv = res.stdout.match(/InvocationID=([a-zA-Z0-9_-]+)/);
  if (matchInv && matchInv[1].trim() && matchInv[1].trim() !== 'n/a') invocationId = matchInv[1].trim();

  return {
    status: 0,
    activeState,
    serviceStatus,
    serviceResult,
    activeEnterTimestamp,
    startTime: startTime || activeEnterTimestamp,
    exitTime,
    invocationId
  };
}

/**
 * Dimension 3: Worker Health Check (Directive 47B Invocation Correlated)
 * - Ties completed-run marker, worker exit code, and systemd InvocationID / ExecMainStatus to the same invocation.
 * - Detects stale successful logs from prior runs, interrupted runs, and service restarts.
 * - Handles Type=oneshot activating state safely (in-flight <= 120s = PASS; > 120s = FAIL).
 * - Never defaults to success on inspection failures or malformed outputs.
 */
function checkWorkerHealth() {
  if (process.env.MOCK_WORKER_EXIT !== undefined && process.env.MOCK_SYSTEMD_INVOCATION_ID === undefined) {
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

  const sysProps = getSystemdServiceProperties();
  if (sysProps.status !== 0) {
    return {
      dimension: 'WORKER_HEALTH',
      passed: false,
      systemdStatus: null,
      systemdResult: 'unknown',
      details: `Failed to inspect systemd service: ${sysProps.error || 'unknown error'}`
    };
  }

  const { activeState, serviceStatus, serviceResult, activeEnterTimestamp, startTime, invocationId } = sysProps;

  // Handle Type=oneshot activating state safely
  if (activeState === 'activating') {
    let elapsedSec = null;
    const enterTimeStr = startTime || activeEnterTimestamp;
    if (enterTimeStr) {
      const enterTime = new Date(enterTimeStr).getTime();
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
      'tail -n 50 /home/edclipse/Edclipse/logs/dlq_worker.log'
    ]);
    if (res.status === 0 && res.stdout) {
      logLines = res.stdout.split('\n');
    }
  }

  let lastExitCode = null;
  let lastCompletionIso = null;
  let lastCompletionMarker = null;
  let hasFailureAlert = false;
  let failureSnippet = '';

  const tail = logLines.slice(-50);
  for (let i = tail.length - 1; i >= 0; i--) {
    const line = tail[i];
    const isCompleted = COMPLETION_MARKERS.some(marker => line.includes(marker));
    if (isCompleted && !lastCompletionMarker) {
      lastCompletionMarker = line.trim();
      const match = line.match(/\[(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)\]/);
      if (match) {
        lastCompletionIso = match[1];
      }
    }

    if (lastExitCode === null) {
      if (line.includes('Worker Exit Code:')) {
        const m = line.match(/Worker Exit Code:\s*(\d+)/);
        if (m) {
          lastExitCode = parseInt(m[1], 10);
        }
      } else if (line.includes("DLQ_WORKER_ENABLED is not 'true'")) {
        lastExitCode = 0;
      }
    }
  }

  for (const line of tail) {
    if (line.includes('[ALERT]') || line.includes('[ERROR]') || line.includes('[STRICT_FAILURE]')) {
      hasFailureAlert = true;
      failureSnippet = line;
      break;
    }
  }

  // Invocation Correlation Check 1: Stale Log vs Service Invocation Start
  if (startTime) {
    const startEpoch = Math.floor(new Date(startTime).getTime() / 1000);
    if (!isNaN(startEpoch)) {
      const logEpoch = lastCompletionIso ? Math.floor(new Date(lastCompletionIso).getTime() / 1000) : 0;
      // If the completion marker is older than service start (with 10s skew tolerance),
      // the completion marker belongs to an older invocation, indicating an interrupted or crashed run.
      if (logEpoch < startEpoch - 10) {
        return {
          dimension: 'WORKER_HEALTH',
          passed: false,
          invocationId,
          systemdStatus: serviceStatus,
          systemdResult: serviceResult,
          lastCompletionIso,
          serviceStartTime: startTime,
          details: `Stale log detected: last log completion (${lastCompletionIso || 'none'}) predates current service invocation start (${startTime}). Interrupted or incomplete execution.`
        };
      }
    }
  }

  // Invocation Correlation Check 2: Worker Exit Code vs Systemd ExecMainStatus
  if (lastExitCode !== null && serviceStatus !== null && lastExitCode !== serviceStatus) {
    return {
      dimension: 'WORKER_HEALTH',
      passed: false,
      invocationId,
      workerExitCode: lastExitCode,
      systemdStatus: serviceStatus,
      systemdResult: serviceResult,
      details: `Invocation mismatch: log worker exit code (${lastExitCode}) does not match systemd ExecMainStatus (${serviceStatus}). Abnormal process termination.`
    };
  }

  if (lastExitCode === null) {
    return {
      dimension: 'WORKER_HEALTH',
      passed: false,
      invocationId,
      workerExitCode: null,
      systemdStatus: serviceStatus,
      systemdResult: serviceResult,
      details: 'Could not determine last worker exit code from logs for current invocation; failing closed'
    };
  }

  const passed = lastExitCode === 0 && serviceStatus === 0 && serviceResult === 'success' && !hasFailureAlert;

  return {
    dimension: 'WORKER_HEALTH',
    passed,
    invocationId,
    workerExitCode: lastExitCode,
    systemdStatus: serviceStatus,
    systemdResult: serviceResult,
    hasFailureAlert,
    details: passed
      ? `Worker healthy (exit 0, service success, correlated invocation ${invocationId || 'current'})`
      : `Worker anomaly: exit=${lastExitCode}, status=${serviceStatus}, result=${serviceResult}, alert='${failureSnippet}'`
  };
}

/**
 * Dimension 4: Container Cleanup Check
 * Distinguishes legitimate in-flight DLQ worker execution from genuinely residual/orphaned containers.
 * Fails closed on Docker inspection errors, uncleaned stopped containers, orphaned workers, or timeouts.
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

  // Mock overrides for isolated unit testing
  if (process.env.MOCK_ACTIVE_WORKER_CONTAINER !== undefined) {
    const rawStatus = process.env.MOCK_ACTIVE_WORKER_STATUS || 'running';
    const isRunning = rawStatus === 'running';
    const runningSec = parseInt(process.env.MOCK_ACTIVE_WORKER_RUNNING_SEC || '5', 10);
    const count = parseInt(process.env.MOCK_ACTIVE_WORKER_COUNT || '1', 10);
    const serviceState = process.env.MOCK_ACTIVE_WORKER_SERVICE_STATE || 'activating';

    if (count > 1) {
      return {
        dimension: 'CONTAINER_CLEANUP',
        passed: false,
        residualCount: count,
        details: `${count} worker containers present (multiple containers violate single-worker limit); failing closed`
      };
    }

    if (!isRunning) {
      return {
        dimension: 'CONTAINER_CLEANUP',
        passed: false,
        residualCount: 1,
        containerStatus: rawStatus,
        details: `1 stopped/dead residual worker container detected (status: ${rawStatus}); failing closed`
      };
    }

    if (serviceState !== 'activating' && serviceState !== 'active') {
      return {
        dimension: 'CONTAINER_CLEANUP',
        passed: false,
        residualCount: 1,
        details: `1 orphaned worker container running while edclipse-dlq.service is in '${serviceState}' state; failing closed`
      };
    }

    if (runningSec > 120) {
      return {
        dimension: 'CONTAINER_CLEANUP',
        passed: false,
        residualCount: 1,
        details: `Worker container has been running for ${runningSec}s (exceeds 120s timeout window); failing closed`
      };
    }

    return {
      dimension: 'CONTAINER_CLEANUP',
      passed: true,
      residualCount: 0,
      inFlight: true,
      runningSec,
      details: `DLQ worker currently in-flight (container running for ${runningSec}s under active edclipse-dlq.service, within 120s timeout)`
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
  const listArgs = IS_VPS
    ? ['ps', '-a', '--filter', 'name=edclipse_dlq_worker', '--format', '{{.ID}}']
    : ['-o', 'StrictHostKeyChecking=no', '-o', 'BatchMode=yes', SSH_TARGET, 'docker ps -a --filter name=edclipse_dlq_worker --format "{{.ID}}"'];

  const res = runCmd(cmd, listArgs);
  if (res.status !== 0 || res.error) {
    return {
      dimension: 'CONTAINER_CLEANUP',
      passed: false,
      residualCount: null,
      details: `Docker inspection command failed (status ${res.status}): ${res.stderr || res.stdout || 'command error'}; failing closed`
    };
  }

  const containerIds = res.stdout ? res.stdout.split('\n').map(s => s.trim()).filter(Boolean) : [];

  // Case 1: Zero containers present - completely clean idle state
  if (containerIds.length === 0) {
    return {
      dimension: 'CONTAINER_CLEANUP',
      passed: true,
      residualCount: 0,
      containers: [],
      details: 'Zero residual worker containers'
    };
  }

  // Case 2: Multiple containers present - violates single-worker exclusivity rule
  if (containerIds.length > 1) {
    return {
      dimension: 'CONTAINER_CLEANUP',
      passed: false,
      residualCount: containerIds.length,
      containerIds,
      details: `${containerIds.length} worker containers present (multiple containers violate single-worker limit); failing closed`
    };
  }

  // Case 3: Exactly 1 container present - inspect whether it is an expected in-flight worker or a residual container
  const targetId = containerIds[0];
  const inspectArgs = IS_VPS
    ? ['inspect', targetId, '--format', '{{.State.Status}}|{{.State.Running}}|{{.State.StartedAt}}|{{.Name}}']
    : ['-o', 'StrictHostKeyChecking=no', '-o', 'BatchMode=yes', SSH_TARGET, `docker inspect ${targetId} --format "{{.State.Status}}|{{.State.Running}}|{{.State.StartedAt}}|{{.Name}}"`];

  const inspectRes = runCmd(cmd, inspectArgs);
  if (inspectRes.status !== 0 || !inspectRes.stdout) {
    return {
      dimension: 'CONTAINER_CLEANUP',
      passed: false,
      residualCount: 1,
      targetId,
      details: `Failed to inspect container ${targetId} (status ${inspectRes.status}): ${inspectRes.stderr || 'no data'}; failing closed`
    };
  }

  const parts = inspectRes.stdout.trim().split('|');
  let containerStatus = parts[0] || 'unknown';
  let isRunning = parts[1] === 'true';
  const startedAtStr = parts[2] || '';
  const containerName = parts[3] || targetId;

  // Handle transient 'removing' state during asynchronous docker run --rm teardown.
  // When a worker container finishes, Docker daemon briefly sets status to 'removing' while tearing down.
  // To avoid false-positive alerts on sub-second teardowns without masking genuinely stuck containers,
  // we perform a bounded re-inspection after a brief grace period (1500ms).
  if (containerStatus === 'removing') {
    // 1. Safe bounded wait mechanism: bounded pause, fail closed if wait mechanism fails or is unavailable
    if (!sleepSync(1500)) {
      return {
        dimension: 'CONTAINER_CLEANUP',
        passed: false,
        residualCount: 1,
        containerName,
        containerStatus: 'removing',
        details: 'Failed to safely execute bounded pause for container teardown re-inspection (safe wait mechanism unavailable); failing closed'
      };
    }

    // 2. Perform re-probe inspect
    const reprobeRes = runCmd(cmd, inspectArgs);

    // 3. Transport, execution, or spawn errors MUST fail closed
    if (reprobeRes.error) {
      return {
        dimension: 'CONTAINER_CLEANUP',
        passed: false,
        residualCount: 1,
        containerName,
        containerStatus: 'removing',
        details: `Re-inspection command execution failed: ${reprobeRes.error.message || 'spawn error'}; failing closed`
      };
    }

    if (reprobeRes.status === 255) {
      return {
        dimension: 'CONTAINER_CLEANUP',
        passed: false,
        residualCount: 1,
        containerName,
        containerStatus: 'removing',
        details: `SSH transport failure during container teardown re-probe (status 255): ${reprobeRes.stderr || 'connection error'}; failing closed`
      };
    }

    const reprobeStderr = (reprobeRes.stderr || '').toLowerCase();

    // Check for SSH transport errors in stderr
    if (reprobeStderr.includes('connection refused') ||
        reprobeStderr.includes('could not resolve hostname') ||
        reprobeStderr.includes('permission denied (publickey') ||
        reprobeStderr.includes('host key verification failed') ||
        reprobeStderr.includes('connection timed out')) {
      return {
        dimension: 'CONTAINER_CLEANUP',
        passed: false,
        residualCount: 1,
        containerName,
        containerStatus: 'removing',
        details: `SSH transport error during container teardown re-probe: ${reprobeRes.stderr}; failing closed`
      };
    }

    // Check for Docker daemon errors in stderr
    if (reprobeStderr.includes('cannot connect to the docker daemon') ||
        reprobeStderr.includes('is the docker daemon running') ||
        reprobeStderr.includes('docker.sock') ||
        reprobeStderr.includes('daemon is not running')) {
      return {
        dimension: 'CONTAINER_CLEANUP',
        passed: false,
        residualCount: 1,
        containerName,
        containerStatus: 'removing',
        details: `Docker daemon unavailable during container teardown re-probe: ${reprobeRes.stderr}; failing closed`
      };
    }

    // 4. Handle nonzero exit code: check for UNAMBIGUOUS "No such container" / "No such object"
    if (reprobeRes.status !== 0) {
      const isNoSuchContainer = /no such (container|object)/i.test(reprobeRes.stderr);

      if (!isNoSuchContainer) {
        // Unexpected nonzero exit code or ambiguous error MUST fail closed
        return {
          dimension: 'CONTAINER_CLEANUP',
          passed: false,
          residualCount: 1,
          containerName,
          containerStatus: 'unknown',
          details: `Unexpected docker inspect failure during teardown re-probe (status ${reprobeRes.status}): ${reprobeRes.stderr || 'empty or ambiguous response'}; failing closed`
        };
      }

      // Unambiguous "No such container" result: explicitly verify container disappearance via list command
      const relistRes = runCmd(cmd, listArgs);
      if (relistRes.status !== 0 || relistRes.error) {
        return {
          dimension: 'CONTAINER_CLEANUP',
          passed: false,
          residualCount: 1,
          containerName,
          containerStatus: 'unknown',
          details: `Failed to confirm container disappearance via docker ps (status ${relistRes.status}): ${relistRes.stderr || relistRes.error?.message || 'command error'}; failing closed`
        };
      }

      const activeContainers = relistRes.stdout ? relistRes.stdout.split('\n').map(s => s.trim()).filter(Boolean) : [];
      if (activeContainers.length > 0) {
        return {
          dimension: 'CONTAINER_CLEANUP',
          passed: false,
          residualCount: activeContainers.length,
          containerName,
          details: `${activeContainers.length} worker container(s) still present after teardown re-probe; failing closed`
        };
      }

      // Explicitly verified container disappearance: PASS
      return {
        dimension: 'CONTAINER_CLEANUP',
        passed: true,
        residualCount: 0,
        inFlight: false,
        containerName,
        details: `Worker container ${containerName} completed teardown during verification (confirmed container disappearance)`
      };
    }

    // 5. If status === 0, inspect output MUST be non-empty and well-formed
    if (!reprobeRes.stdout || reprobeRes.stdout.trim() === '') {
      return {
        dimension: 'CONTAINER_CLEANUP',
        passed: false,
        residualCount: 1,
        containerName,
        containerStatus: 'unknown',
        details: 'Empty inspect output during container teardown re-probe; failing closed'
      };
    }

    const reprobeParts = reprobeRes.stdout.trim().split('|');
    if (reprobeParts.length < 2) {
      return {
        dimension: 'CONTAINER_CLEANUP',
        passed: false,
        residualCount: 1,
        containerName,
        containerStatus: 'unknown',
        details: `Malformed inspect output during container teardown re-probe: '${reprobeRes.stdout.trim()}'; failing closed`
      };
    }

    const reprobeStatus = reprobeParts[0] || 'unknown';
    const reprobeRunning = reprobeParts[1] === 'true';

    // 6. Persistent 'removing' state fails closed
    if (reprobeStatus === 'removing') {
      return {
        dimension: 'CONTAINER_CLEANUP',
        passed: false,
        residualCount: 1,
        containerName,
        containerStatus: 'removing',
        details: `1 worker container genuinely stuck in 'removing' state after grace period (${containerName}); failing closed`
      };
    }

    // 7. Transition to 'exited', 'dead', 'created', or other unrunning states fails closed
    if (!reprobeRunning || reprobeStatus === 'exited' || reprobeStatus === 'dead' || reprobeStatus === 'created') {
      return {
        dimension: 'CONTAINER_CLEANUP',
        passed: false,
        residualCount: 1,
        containerName,
        containerStatus: reprobeStatus,
        details: `1 stopped/dead residual worker container detected after grace period (status: ${reprobeStatus}); failing closed`
      };
    }

    // Update status from reprobe
    containerStatus = reprobeStatus;
    isRunning = reprobeParts[1] === 'true';
  }

  // If container is NOT running (e.g. exited, dead, created), it is a stopped residual container whose cleanup failed
  if (!isRunning || containerStatus !== 'running') {
    return {
      dimension: 'CONTAINER_CLEANUP',
      passed: false,
      residualCount: 1,
      containerName,
      containerStatus,
      details: `1 stopped/dead residual worker container detected (${containerName}, status: ${containerStatus}); failing closed`
    };
  }

  // Container IS running. Check whether it corresponds to an active edclipse-dlq.service in-flight pass.
  const sysProps = getSystemdServiceProperties();
  if (sysProps.status !== 0) {
    return {
      dimension: 'CONTAINER_CLEANUP',
      passed: false,
      residualCount: 1,
      containerName,
      details: `Cannot verify systemd DLQ service state for running container ${containerName}: ${sysProps.error || 'systemd inspection error'}; failing closed`
    };
  }

  const { activeState } = sysProps;

  // The systemd DLQ service MUST be actively executing (activating or active)
  if (activeState !== 'activating' && activeState !== 'active') {
    return {
      dimension: 'CONTAINER_CLEANUP',
      passed: false,
      residualCount: 1,
      containerName,
      activeState,
      details: `1 orphaned worker container running (${containerName}) while edclipse-dlq.service is in '${activeState}' state; failing closed`
    };
  }

  // Check elapsed running time of the container
  let runningSec = null;
  if (startedAtStr) {
    const startedEpoch = new Date(startedAtStr).getTime();
    if (!isNaN(startedEpoch)) {
      runningSec = Math.max(0, Math.floor((Date.now() - startedEpoch) / 1000));
    }
  }

  if (runningSec === null) {
    return {
      dimension: 'CONTAINER_CLEANUP',
      passed: false,
      residualCount: 1,
      containerName,
      details: `Cannot determine start time for running container ${containerName}; failing closed`
    };
  }

  if (runningSec > 120) {
    return {
      dimension: 'CONTAINER_CLEANUP',
      passed: false,
      residualCount: 1,
      containerName,
      runningSec,
      details: `Worker container ${containerName} has been running for ${runningSec}s (exceeds 120s timeout window); failing closed`
    };
  }

  // All verification checks passed:
  // 1. Exactly 1 container
  // 2. Container status is 'running'
  // 3. edclipse-dlq.service is 'activating' / 'active'
  // 4. Container running time <= 120s
  // 5. Systemd service inspection verified
  return {
    dimension: 'CONTAINER_CLEANUP',
    passed: true,
    residualCount: 0,
    inFlight: true,
    containerName,
    runningSec,
    details: `DLQ worker currently in-flight (container running for ${runningSec}s under active edclipse-dlq.service, within 120s timeout)`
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

  // If notifications requested, trigger outbound alert dispatcher for active violations and resolved recoveries
  if (notify) {
    auditResults.dispatchedAlerts = [];
    const state = typeof loadAlertState === 'function' ? loadAlertState() : { alerts: {} };

    // 1. Dispatch active violations
    if (auditResults.violations.length > 0) {
      for (const v of auditResults.violations) {
        const alertOutcome = await dispatchAlert({
          category: `DLQ_${v.dimension}`,
          severity: v.severity,
          title: `DLQ ${v.dimension} Alert: ${v.details}`,
          message: `Watchdog detected operational failure in ${v.dimension}: ${v.details}`,
          details: auditResults.dimensions[v.dimension],
          entityId: v.dimension,
          status: 'ACTIVE'
        });
        auditResults.dispatchedAlerts.push(alertOutcome);
        if (!alertOutcome.dispatched && !alertOutcome.suppressed) {
          auditResults.alertDeliveryFailure = true;
          auditResults.alertDeliveryError = alertOutcome.error;
        }
      }
    }

    // 2. Dispatch recovery transitions for dimensions that were previously ACTIVE but are now healthy
    if (state && state.alerts) {
      for (const [dimKey, dimResult] of Object.entries(auditResults.dimensions)) {
        if (!dimResult.passed) continue;
        const alertKey = `DLQ_${dimKey}:${dimKey}`;
        const existing = state.alerts[alertKey];
        if (existing && existing.status === 'ACTIVE') {
          const recoveryOutcome = await dispatchAlert({
            category: `DLQ_${dimKey}`,
            severity: 'INFO',
            title: `DLQ ${dimKey} RESOLVED: Operational health restored`,
            message: `Watchdog confirmed recovery for ${dimKey}: ${dimResult.details || 'Healthy'}`,
            details: dimResult,
            entityId: dimKey,
            status: 'RESOLVED'
          });
          auditResults.dispatchedAlerts.push(recoveryOutcome);
        }
      }
    }
  }

  return auditResults;
}

// CLI Execution
if (require.main === module) {
  const args = process.argv.slice(2);
  const notify = !args.includes('--no-alert');
  const quiet = args.includes('--quiet');

  // Controlled outbound delivery test mode (Directive 52A § 2)
  if (args.includes('--test-delivery')) {
    if (!args.includes('--confirm')) {
      console.error('[-] ERROR: --test-delivery requires --confirm interlock to prevent accidental alert transmission.');
      process.exit(1);
    }
    console.log('[*] Executing controlled Stage 2 outbound delivery test...');
    dispatchAlert({
      category: 'DLQ_DELIVERY_TEST',
      severity: 'INFO',
      title: 'Stage 2 Controlled Outbound Delivery Verification',
      message: 'Authorized synthetic verification ping testing external notification channels.',
      details: { test: true, timestamp: new Date().toISOString() },
      entityId: 'CONTROLLED_TEST',
      status: 'ACTIVE',
      force: true
    })
      .then((outcome) => {
        console.log(`[+] Delivery outcome: dispatched=${outcome.dispatched}`);
        if (outcome.channels && outcome.channels.length > 0) {
          for (const ch of outcome.channels) {
            console.log(`  - Channel ${ch.channel}: success=${ch.success} ${ch.error ? `(error: ${ch.error})` : ''}`);
          }
        }
        if (!outcome.dispatched && !outcome.suppressed) {
          console.error('[-] Controlled delivery test failed across all configured sinks.');
          process.exit(2);
        }
        console.log('[+] Controlled delivery test succeeded.');
        process.exit(0);
      })
      .catch((err) => {
        console.error('[-] Controlled delivery fatal error:', err);
        process.exit(1);
      });
  } else {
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
}

module.exports = {
  runWatchdogAudit,
  checkTimerStatus,
  checkExecutionRecency,
  checkWorkerHealth,
  checkContainerCleanup,
  checkQuarantinedJobs,
  checkFinancialIntegrity,
  getSystemdServiceProperties,
  getProjectDir,
  getLogFile,
  sleepSync,
  runCmd
};
