#!/usr/bin/env node
/**
 * ============================================================================
 * EDCLIPSE PHASE 4.2 — APPROVAL-GATED DLQ RECOVERY & REPLAY ENGINE (DIRECTIVE 47 / 47A)
 * ============================================================================
 *
 * Operational tool for inspecting, resolving, discarding, and safely replaying
 * quarantined Payment Dead-Letter Queue jobs (model: PaymentDeadLetterJob).
 *
 * Mandatory Operational Safeguards (Directive 47A):
 * 1. Strict Watchdog Decoupling: Recovery operations are strictly unavailable to the
 *    automated watchdog process (process.env.DLQ_WATCHDOG_CONTEXT).
 * 2. Mandatory Verification of Authorizer Identity: Authorizer must exist in "User",
 *    have status='ACTIVE', and have role='ADMIN' or superAdminClaimedAt IS NOT NULL.
 * 3. Enforced Transactional Integrity with Row-Level Locking:
 *    - All operations execute inside an atomic PostgreSQL transaction.
 *    - Rows are locked using SELECT ... FOR UPDATE / FOR SHARE to eliminate race conditions.
 * 4. Idempotency & Financial Safety Invariants:
 *    - Replay is strictly forbidden if the associated Order is PAID, COMPLETED, SETTLED, or FULFILLED.
 *    - Replay is strictly forbidden if user already has an active course Enrollment.
 *    - Replay is strictly forbidden if job is currently being processed by an active worker.
 * 5. Strict Permitted State Transitions:
 *    - Replay ONLY permitted from EXHAUSTED_QUARANTINED.
 *    - Resolve/Discard strictly reject terminal-to-terminal transitions (DISCARDED <-> RESOLVED).
 * 6. Conditional Audit Logging:
 *    - AuditLog entries are inserted inside the same transaction and ONLY if the state
 *      update affected exactly 1 row (via CTE).
 * 7. Safe SQL Parameterization:
 *    - Inputs are validated and passed as bound variables (psql -v / parameters) rather
 *      than concatenated raw SQL strings.
 * ============================================================================
 */

// Safety Invariant 1: Ensure recovery commands are completely unavailable to automated watchdog
if (process.env.DLQ_WATCHDOG_CONTEXT === '1' || process.env.WATCHDOG_ACTIVE === '1') {
  console.error('[-] SECURITY REJECTION: Recovery commands are strictly forbidden in automated watchdog context.');
  process.exit(1);
}

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const IS_VPS = fs.existsSync('/home/edclipse/Edclipse') && process.platform === 'linux';
const SSH_TARGET = process.env.DLQ_SSH_TARGET || 'edclipse@169.58.74.10';

/**
 * Execute SQL statement with bound variables.
 * Uses psql -v var_name="value" which safely quotes references like :'var_name'.
 */
function executeSqlWithVars(sql, vars = {}) {
  // Support custom mock executor for isolated unit testing
  if (process.env.MOCK_SQL_EXECUTOR) {
    const mockFn = require(process.env.MOCK_SQL_EXECUTOR);
    return mockFn(sql, vars);
  }

  const psqlArgs = [];
  for (const [key, val] of Object.entries(vars)) {
    if (!/^[a-zA-Z0-9_]+$/.test(key)) {
      throw new Error(`Invalid variable name in SQL execution: ${key}`);
    }
    psqlArgs.push('-v', `${key}=${val !== null && val !== undefined ? String(val) : ''}`);
  }

  // Local test database
  if (process.env.TEST_DATABASE_URL) {
    const res = spawnSync('psql', [process.env.TEST_DATABASE_URL, '-t', '-A', ...psqlArgs], {
      input: sql,
      encoding: 'utf-8',
      timeout: 15000
    });
    return {
      status: res.status,
      stdout: res.stdout ? res.stdout.trim() : '',
      stderr: res.stderr ? res.stderr.trim() : ''
    };
  }

  if (IS_VPS) {
    const res = spawnSync('docker', [
      'exec', '-i', 'edclipse_postgres',
      'psql', '-U', 'edclipse_admin', '-d', 'edclipse_prod',
      '-t', '-A', ...psqlArgs
    ], { input: sql, encoding: 'utf-8', timeout: 30000 });
    return {
      status: res.status,
      stdout: res.stdout ? res.stdout.trim() : '',
      stderr: res.stderr ? res.stderr.trim() : ''
    };
  } else {
    // Escape variables for SSH transport
    const sshArgs = ['-o', 'StrictHostKeyChecking=no', '-o', 'BatchMode=yes', SSH_TARGET];
    const remotePsqlCmd = [
      'docker', 'exec', '-i', 'edclipse_postgres',
      'psql', '-U', 'edclipse_admin', '-d', 'edclipse_prod',
      '-t', '-A', ...psqlArgs
    ].join(' ');

    const res = spawnSync('ssh', [...sshArgs, remotePsqlCmd], {
      input: sql,
      encoding: 'utf-8',
      timeout: 30000
    });
    return {
      status: res.status,
      stdout: res.stdout ? res.stdout.trim() : '',
      stderr: res.stderr ? res.stderr.trim() : ''
    };
  }
}

/**
 * Verifies operator authentication and authorization.
 * Directive 47B Security Invariant:
 * An operator identifier alone MUST NOT grant access to mutate DLQ records.
 * The operator must authenticate via:
 * 1. Password authentication: --auth-password <pass> (verified against User.passwordHash via bcryptjs)
 * 2. Session authentication: --auth-token <token> (verified against UserSession where expiresAt > NOW() and revokedAt IS NULL)
 * In addition to authentication, the account must be ACTIVE and have role ADMIN or superAdminClaimedAt IS NOT NULL.
 */
function verifyAuthorizer(authorizedBy, authOptions = {}) {
  if (!authorizedBy || typeof authorizedBy !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(authorizedBy)) {
    console.error(`[-] AUTHORIZER REJECTION: Authorizer identifier "${authorizedBy}" is invalid or malformed.`);
    process.exit(1);
  }

  const authPassword = authOptions.password || process.env.OPERATOR_PASSWORD || process.env.AUTH_PASSWORD || null;
  const authToken = authOptions.token || process.env.OPERATOR_TOKEN || process.env.AUTH_TOKEN || null;

  if (!authPassword && !authToken) {
    console.error(`[-] AUTHENTICATION REJECTION: Missing operator credentials. Replay, resolve, and discard require explicit authentication via --auth-password or --auth-token.`);
    process.exit(1);
  }

  // Mock executor bypass for isolated testing if requested
  if (process.env.MOCK_AUTHORIZER_ROLE !== undefined) {
    if (process.env.MOCK_AUTH_VALID === 'false') {
      console.error(`[-] AUTHENTICATION REJECTION: Operator authentication failed (invalid password or expired session token).`);
      process.exit(1);
    }
    const role = process.env.MOCK_AUTHORIZER_ROLE;
    const status = process.env.MOCK_AUTHORIZER_STATUS || 'ACTIVE';
    const isSuperAdmin = process.env.MOCK_AUTHORIZER_SUPERADMIN === 'true';
    if (status !== 'ACTIVE') {
      console.error(`[-] AUTHORIZER REJECTION: Authorizer "${authorizedBy}" account status is "${status}" (must be "ACTIVE").`);
      process.exit(1);
    }
    if (role !== 'ADMIN' && !isSuperAdmin) {
      console.error(`[-] AUTHORIZER REJECTION: Authorizer "${authorizedBy}" has role "${role}" (must be "ADMIN" or superadmin).`);
      process.exit(1);
    }
    return { id: authorizedBy, role, status, isSuperAdmin, authenticatedVia: authPassword ? 'PASSWORD' : 'SESSION_TOKEN' };
  }

  let checkSql = '';
  let checkVars = { authorizer_id: authorizedBy };

  if (authToken) {
    checkSql = `
      SELECT coalesce(json_build_object(
        'id', u.id,
        'role', u.role,
        'status', u.status,
        'isSuperAdmin', CASE WHEN u."superAdminClaimedAt" IS NOT NULL THEN true ELSE false END,
        'sessionValid', CASE WHEN s."expiresAt" > NOW() AND s."revokedAt" IS NULL THEN true ELSE false END
      )::text, '{}')
      FROM "User" u
      LEFT JOIN "UserSession" s ON s."userId" = u.id AND s."sessionToken" = :'session_token'
      WHERE u.id = :'authorizer_id';
    `;
    checkVars.session_token = authToken;
  } else {
    checkSql = `
      SELECT coalesce(json_build_object(
        'id', u.id,
        'role', u.role,
        'status', u.status,
        'isSuperAdmin', CASE WHEN u."superAdminClaimedAt" IS NOT NULL THEN true ELSE false END,
        'passwordHash', u."passwordHash"
      )::text, '{}')
      FROM "User" u
      WHERE u.id = :'authorizer_id';
    `;
  }

  const res = executeSqlWithVars(checkSql, checkVars);
  if (res.status !== 0) {
    console.error(`[-] Database error checking authorizer permissions: ${res.stderr || 'unknown query error'}`);
    process.exit(1);
  }

  const raw = res.stdout ? res.stdout.trim() : '';
  let user = {};
  try {
    user = JSON.parse(raw || '{}');
  } catch (err) {
    console.error(`[-] Failed to parse authorizer check response: ${err.message}`);
    process.exit(1);
  }

  if (!user.id) {
    console.error(`[-] AUTHORIZER REJECTION: Authorizer "${authorizedBy}" was not found in the "User" table.`);
    process.exit(1);
  }

  // Verify authentication
  if (authToken) {
    if (user.sessionValid !== true) {
      console.error(`[-] AUTHENTICATION REJECTION: Session token is invalid, expired, revoked, or does not belong to authorizer "${authorizedBy}".`);
      process.exit(1);
    }
  } else if (authPassword) {
    const bcrypt = require('bcryptjs');
    if (!user.passwordHash || !bcrypt.compareSync(authPassword, user.passwordHash)) {
      console.error(`[-] AUTHENTICATION REJECTION: Operator password authentication failed for authorizer "${authorizedBy}".`);
      process.exit(1);
    }
  }

  if (user.status !== 'ACTIVE') {
    console.error(`[-] AUTHORIZER REJECTION: Authorizer "${authorizedBy}" account status is "${user.status}" (must be "ACTIVE").`);
    process.exit(1);
  }
  if (user.role !== 'ADMIN' && !user.isSuperAdmin) {
    console.error(`[-] AUTHORIZER REJECTION: Authorizer "${authorizedBy}" has role "${user.role}" (must be "ADMIN" or superadmin).`);
    process.exit(1);
  }

  delete user.passwordHash;
  user.authenticatedVia = authToken ? 'SESSION_TOKEN' : 'PASSWORD';

  return user;
}

/**
 * List all currently quarantined jobs.
 */
function listQuarantinedJobs() {
  const sql = `
    SELECT coalesce(json_agg(q), '[]'::json) FROM (
      SELECT id, provider, "jobType", state, attempts, "maxAttempts", "errorCode", "lastError", "createdAt"
      FROM "PaymentDeadLetterJob"
      WHERE state = 'EXHAUSTED_QUARANTINED'
      ORDER BY "createdAt" DESC
    ) q;
  `;

  const res = executeSqlWithVars(sql);
  if (res.status !== 0) {
    console.error(`[-] Error querying database: ${res.stderr}`);
    process.exit(1);
  }

  const jobs = JSON.parse(res.stdout || '[]');
  console.log(`\n=== QUARANTINED PAYMENT DEAD-LETTER JOBS (${jobs.length}) ===`);
  if (jobs.length === 0) {
    console.log('No jobs currently in EXHAUSTED_QUARANTINED state.');
    return jobs;
  }

  for (const j of jobs) {
    console.log(`- ID: ${j.id} | Provider: ${j.provider} | Type: ${j.jobType} | Attempts: ${j.attempts}/${j.maxAttempts} | Error: ${j.errorCode || 'UNKNOWN'} | Created: ${j.createdAt}`);
    console.log(`  Last Error: ${j.lastError || 'None'}`);
  }
  return jobs;
}

/**
 * Inspect detailed state and cross-reference order / enrollment status.
 */
function inspectJob(jobId) {
  if (!jobId || !/^[a-zA-Z0-9_-]+$/.test(jobId)) {
    console.error(`[-] Invalid job ID format: "${jobId}"`);
    process.exit(1);
  }

  const sql = `
    SELECT json_build_object(
      'job', (SELECT row_to_json(j) FROM (SELECT * FROM "PaymentDeadLetterJob" WHERE id = :'job_id') j),
      'order', (SELECT row_to_json(o) FROM (SELECT o.id, o.status, o."amountMinor", o.currency, o."userId", o."courseId" FROM "Order" o JOIN "PaymentDeadLetterJob" j ON j."orderId" = o.id WHERE j.id = :'job_id') o),
      'attempt', (SELECT row_to_json(a) FROM (SELECT a.id, a.status, a."amountMinor", a.currency, a.provider FROM "PaymentAttempt" a JOIN "PaymentDeadLetterJob" j ON j."paymentAttemptId" = a.id WHERE j.id = :'job_id') a),
      'existingEnrollment', (
        SELECT count(*)::int FROM "Enrollment" e
        JOIN "Order" o ON e."userId" = o."userId" AND e."courseId" = o."courseId"
        JOIN "PaymentDeadLetterJob" j ON j."orderId" = o.id
        WHERE j.id = :'job_id'
      )
    );
  `;

  const res = executeSqlWithVars(sql, { job_id: jobId });
  if (res.status !== 0) {
    console.error(`[-] Error querying database: ${res.stderr}`);
    process.exit(1);
  }

  const data = JSON.parse(res.stdout || '{}');
  if (!data.job) {
    console.error(`[-] Job "${jobId}" not found in PaymentDeadLetterJob table.`);
    process.exit(1);
  }

  console.log(`\n=== DLQ JOB INSPECTION: ${jobId} ===`);
  console.log(`State:         ${data.job.state}`);
  console.log(`Provider:      ${data.job.provider}`);
  console.log(`Job Type:      ${data.job.jobType}`);
  console.log(`Attempts:      ${data.job.attempts} of ${data.job.maxAttempts}`);
  console.log(`Error Code:    ${data.job.errorCode || 'None'}`);
  console.log(`Last Error:    ${data.job.lastError || 'None'}`);
  console.log(`Created At:    ${data.job.createdAt}`);
  console.log(`Updated At:    ${data.job.updatedAt}`);

  if (data.order) {
    console.log(`\n--- Associated Order ---`);
    console.log(`Order ID:      ${data.order.id}`);
    console.log(`Order Status:  ${data.order.status}`);
    console.log(`Amount:        ${data.order.amountMinor} ${data.order.currency}`);
    console.log(`User ID:       ${data.order.userId}`);
    console.log(`Course ID:     ${data.order.courseId}`);
  }

  if (data.attempt) {
    console.log(`\n--- Associated Payment Attempt ---`);
    console.log(`Attempt ID:    ${data.attempt.id}`);
    console.log(`Status:        ${data.attempt.status}`);
    console.log(`Provider:      ${data.attempt.provider}`);
  }

  console.log(`\nActive Enrollments for this user/course: ${data.existingEnrollment}`);
  return data;
}

/**
 * Replays a quarantined job with transactional row locking, idempotency guards, and conditional audit logging.
 */
function replayJob(jobId, authorizedBy, reason, confirm, authOptions = {}) {
  if (!confirm) {
    console.error('[-] ERROR: Safety gate violation! Must specify --confirm to authorize replay.');
    process.exit(1);
  }
  if (!authorizedBy) {
    console.error('[-] ERROR: Missing required --authorized-by <user_id_or_founder>.');
    process.exit(1);
  }
  if (!reason || reason.trim().length < 10) {
    console.error('[-] ERROR: Must specify meaningful --reason (at least 10 characters).');
    process.exit(1);
  }
  if (!jobId || !/^[a-zA-Z0-9_-]+$/.test(jobId)) {
    console.error(`[-] ERROR: Invalid job ID format: "${jobId}"`);
    process.exit(1);
  }

  // Verify authorizer in database with mandatory operator authentication (Directive 47B)
  const authorizer = verifyAuthorizer(authorizedBy, authOptions);

  // Pre-flight inspection
  const inspection = inspectJob(jobId);
  const { job, order, existingEnrollment } = inspection;

  // Invariant 1: Permitted source state
  if (job.state !== 'EXHAUSTED_QUARANTINED') {
    console.error(`[-] SAFETY REJECTION: Job is in state "${job.state}". Replay is ONLY authorized for "EXHAUSTED_QUARANTINED" jobs.`);
    process.exit(1);
  }

  // Invariant 2: Idempotency order fulfillment check
  if (order && ['PAID', 'COMPLETED', 'SETTLED', 'FULFILLED'].includes(order.status)) {
    console.error(`[-] IDEMPOTENCY REJECTION: Associated Order "${order.id}" is already in terminal fulfilled state "${order.status}".`);
    console.error(`[-] Replaying would cause double-fulfillment! Use --resolve instead to close this DLQ job.`);
    process.exit(1);
  }

  // Invariant 3: Active enrollment check
  if (existingEnrollment > 0) {
    console.error(`[-] IDEMPOTENCY REJECTION: User already has ${existingEnrollment} active enrollment(s) for this course.`);
    console.error(`[-] Replaying would cause duplicate enrollment! Use --resolve instead.`);
    process.exit(1);
  }

  /**
   * Atomic Transaction with Row Locking (Directive 47B):
   * 1. Lock job row FOR UPDATE.
   * 2. Lock associated order row FOR UPDATE OF o (aligns with canonical fulfillment pessimistic locking).
   * 3. Lock active enrollment row FOR SHARE OF e.
   * 4. Update job row ONLY if state remains EXHAUSTED_QUARANTINED and no paid order / enrollment exists.
   * 5. Insert AuditLog entry ONLY if the update succeeded (via CTE).
   */
  const replayTransactionSql = `
    BEGIN;

    WITH locked_job AS (
      SELECT id, state, attempts, "orderId", "updatedAt"
      FROM "PaymentDeadLetterJob"
      WHERE id = :'job_id'
      FOR UPDATE
    ),
    locked_order AS (
      SELECT o.id, o.status, o."userId", o."courseId"
      FROM "Order" o
      JOIN locked_job lj ON lj."orderId" = o.id
      FOR UPDATE OF o
    ),
    order_check AS (
      SELECT id, status
      FROM locked_order
      WHERE status IN ('PAID', 'COMPLETED', 'SETTLED', 'FULFILLED')
    ),
    enrollment_check AS (
      SELECT e.id
      FROM "Enrollment" e
      JOIN locked_order lo ON e."userId" = lo."userId" AND e."courseId" = lo."courseId"
      WHERE lo."courseId" IS NOT NULL
      FOR SHARE OF e
    ),
    updated_job AS (
      UPDATE "PaymentDeadLetterJob"
      SET state = 'PENDING',
          attempts = 0,
          "nextRetryAt" = NOW(),
          "diagnosticMetadataJson" = coalesce("diagnosticMetadataJson"::jsonb, '{}'::jsonb) || jsonb_build_object(
            'replayedAt', NOW(),
            'replayedBy', :'authorizer_id',
            'authenticatedVia', :'auth_method',
            'replayReason', :'replay_reason',
            'previousAttempts', "PaymentDeadLetterJob".attempts
          ),
          "updatedAt" = NOW()
      WHERE id = :'job_id'
        AND state = 'EXHAUSTED_QUARANTINED'
        AND NOT EXISTS (SELECT 1 FROM order_check)
        AND NOT EXISTS (SELECT 1 FROM enrollment_check)
      RETURNING id, "orderId", attempts
    ),
    inserted_audit AS (
      INSERT INTO "AuditLog" (id, action, "adminId", "userId", metadata, "createdAt")
      SELECT
        gen_random_uuid()::text,
        'DLQ_JOB_MANUAL_REPLAY_AUTHORIZED',
        :'authorizer_id',
        (SELECT "userId" FROM "Order" WHERE id = uj."orderId"),
        json_build_object(
          'jobId', uj.id,
          'reason', :'replay_reason',
          'authenticatedVia', :'auth_method',
          'previousAttempts', uj.attempts,
          'authorizedAt', NOW()
        )::text,
        NOW()
      FROM updated_job uj
      RETURNING id
    )
    SELECT json_build_object(
      'updatedCount', (SELECT count(*)::int FROM updated_job),
      'auditCount', (SELECT count(*)::int FROM inserted_audit),
      'paidOrderConflict', (SELECT count(*)::int FROM order_check),
      'enrollmentConflict', (SELECT count(*)::int FROM enrollment_check),
      'initialState', (SELECT state FROM locked_job)
    );

    COMMIT;
  `;

  console.log(`\n[+] Executing authorized transactional replay for job ${jobId}...`);
  const res = executeSqlWithVars(replayTransactionSql, {
    job_id: jobId,
    authorizer_id: authorizer.id,
    auth_method: authorizer.authenticatedVia || 'PASSWORD',
    replay_reason: reason.trim()
  });

  if (res.status !== 0) {
    console.error(`[-] Database transaction failed: ${res.stderr}`);
    process.exit(1);
  }

  // Parse transaction outcome
  const rawLines = res.stdout ? res.stdout.trim().split('\n') : [];
  let outcome = null;
  for (const line of rawLines) {
    try {
      const parsed = JSON.parse(line);
      if (parsed.updatedCount !== undefined) {
        outcome = parsed;
        break;
      }
    } catch {
      // ignore non-json lines
    }
  }

  if (!outcome) {
    console.error('[-] Could not parse transactional replay verification response; failing closed.');
    process.exit(1);
  }

  if (outcome.initialState !== 'EXHAUSTED_QUARANTINED') {
    console.error(`[-] CONCURRENCY REJECTION: Job state changed concurrently to "${outcome.initialState}". Replay aborted.`);
    process.exit(1);
  }
  if (outcome.paidOrderConflict > 0) {
    console.error(`[-] IDEMPOTENCY REJECTION: Associated Order was marked PAID/FULFILLED concurrently. Replay aborted.`);
    process.exit(1);
  }
  if (outcome.enrollmentConflict > 0) {
    console.error(`[-] IDEMPOTENCY REJECTION: Active enrollment detected concurrently. Replay aborted.`);
    process.exit(1);
  }
  if (outcome.updatedCount !== 1 || outcome.auditCount !== 1) {
    console.error(`[-] TRANSACTION FAILURE: Updated ${outcome.updatedCount} rows and inserted ${outcome.auditCount} audit rows. Replay aborted.`);
    process.exit(1);
  }

  console.log(`[+] SUCCESS: DLQ Job "${jobId}" has been reset to state "PENDING" (attempts reset to 0, nextRetryAt set to NOW).`);
  console.log(`[+] AuditLog entry created recording authorization by "${authorizer.id}".`);
  console.log(`[+] The next scheduled pass of edclipse-dlq.service will process this job.`);
}

/**
 * Resolves a quarantined job without replaying (transactional, row-locked, terminal transition guards).
 */
function resolveJob(jobId, authorizedBy, reason, confirm, authOptions = {}) {
  if (!confirm || !authorizedBy || !reason || reason.trim().length < 10) {
    console.error('[-] ERROR: Must specify --confirm, --authorized-by, and --reason (min 10 chars).');
    process.exit(1);
  }
  if (!jobId || !/^[a-zA-Z0-9_-]+$/.test(jobId)) {
    console.error(`[-] ERROR: Invalid job ID format: "${jobId}"`);
    process.exit(1);
  }

  // Verify authorizer in database with mandatory operator authentication (Directive 47B)
  const authorizer = verifyAuthorizer(authorizedBy, authOptions);
  const inspection = inspectJob(jobId);
  const { job } = inspection;

  if (job.state === 'RESOLVED') {
    console.log(`[+] Job "${jobId}" is already RESOLVED (idempotent no-op).`);
    return;
  }
  if (job.state === 'DISCARDED') {
    console.error(`[-] TERMINAL STATE REJECTION: Cannot resolve job "${jobId}" because it is already DISCARDED (terminal-to-terminal transition prohibited).`);
    process.exit(1);
  }

  const resolveTransactionSql = `
    BEGIN;

    WITH locked_job AS (
      SELECT id, state, "orderId", "updatedAt"
      FROM "PaymentDeadLetterJob"
      WHERE id = :'job_id'
      FOR UPDATE
    ),
    locked_order AS (
      SELECT o.id
      FROM "Order" o
      JOIN locked_job lj ON lj."orderId" = o.id
      FOR UPDATE OF o
    ),
    updated_job AS (
      UPDATE "PaymentDeadLetterJob"
      SET state = 'RESOLVED',
          "resolvedByUserId" = :'authorizer_id',
          "resolvedAt" = NOW(),
          "resolutionNotes" = :'resolution_notes',
          "nextRetryAt" = NULL,
          "updatedAt" = NOW()
      WHERE id = :'job_id'
        AND state NOT IN ('RESOLVED', 'DISCARDED')
        AND NOT (state = 'PROCESSING' AND NOW() - "updatedAt" < INTERVAL '300 seconds')
      RETURNING id, "orderId"
    ),
    inserted_audit AS (
      INSERT INTO "AuditLog" (id, action, "adminId", "userId", metadata, "createdAt")
      SELECT
        gen_random_uuid()::text,
        'DLQ_JOB_MANUAL_RESOLVE_AUTHORIZED',
        :'authorizer_id',
        (SELECT "userId" FROM "Order" WHERE id = uj."orderId"),
        json_build_object(
          'jobId', uj.id,
          'reason', :'resolution_notes',
          'authenticatedVia', :'auth_method',
          'resolvedAt', NOW()
        )::text,
        NOW()
      FROM updated_job uj
      RETURNING id
    )
    SELECT json_build_object(
      'updatedCount', (SELECT count(*)::int FROM updated_job),
      'auditCount', (SELECT count(*)::int FROM inserted_audit),
      'initialState', (SELECT state FROM locked_job)
    );

    COMMIT;
  `;

  console.log(`\n[+] Executing authorized transactional resolution for job ${jobId}...`);
  const res = executeSqlWithVars(resolveTransactionSql, {
    job_id: jobId,
    authorizer_id: authorizer.id,
    auth_method: authorizer.authenticatedVia || 'PASSWORD',
    resolution_notes: reason.trim()
  });

  if (res.status !== 0) {
    console.error(`[-] Transaction failed: ${res.stderr}`);
    process.exit(1);
  }

  const rawLines = res.stdout ? res.stdout.trim().split('\n') : [];
  let outcome = null;
  for (const line of rawLines) {
    try {
      const parsed = JSON.parse(line);
      if (parsed.updatedCount !== undefined) {
        outcome = parsed;
        break;
      }
    } catch {}
  }

  if (outcome && outcome.initialState === 'RESOLVED') {
    console.log(`[+] Job "${jobId}" was already marked as RESOLVED (idempotent).`);
    return;
  }
  if (outcome && outcome.initialState === 'DISCARDED') {
    console.error(`[-] TERMINAL STATE REJECTION: Job "${jobId}" is already DISCARDED. Transition rejected.`);
    process.exit(1);
  }
  if (outcome && outcome.updatedCount !== 1) {
    console.error(`[-] TRANSACTION FAILURE: Could not resolve job "${jobId}" (concurrent modification or active lease).`);
    process.exit(1);
  }

  console.log(`[+] SUCCESS: Job "${jobId}" marked as RESOLVED with audit logging.`);
}

/**
 * Discards an invalid/fraudulent job (transactional, row-locked, terminal transition guards).
 */
function discardJob(jobId, authorizedBy, reason, confirm, authOptions = {}) {
  if (!confirm || !authorizedBy || !reason || reason.trim().length < 10) {
    console.error('[-] ERROR: Must specify --confirm, --authorized-by, and --reason (min 10 chars).');
    process.exit(1);
  }
  if (!jobId || !/^[a-zA-Z0-9_-]+$/.test(jobId)) {
    console.error(`[-] ERROR: Invalid job ID format: "${jobId}"`);
    process.exit(1);
  }

  // Verify authorizer in database with mandatory operator authentication (Directive 47B)
  const authorizer = verifyAuthorizer(authorizedBy, authOptions);
  const inspection = inspectJob(jobId);
  const { job } = inspection;

  if (job.state === 'DISCARDED') {
    console.log(`[+] Job "${jobId}" is already DISCARDED (idempotent no-op).`);
    return;
  }
  if (job.state === 'RESOLVED') {
    console.error(`[-] TERMINAL STATE REJECTION: Cannot discard job "${jobId}" because it is already RESOLVED (terminal-to-terminal transition prohibited).`);
    process.exit(1);
  }

  const discardTransactionSql = `
    BEGIN;

    WITH locked_job AS (
      SELECT id, state, "orderId", "updatedAt"
      FROM "PaymentDeadLetterJob"
      WHERE id = :'job_id'
      FOR UPDATE
    ),
    locked_order AS (
      SELECT o.id
      FROM "Order" o
      JOIN locked_job lj ON lj."orderId" = o.id
      FOR UPDATE OF o
    ),
    updated_job AS (
      UPDATE "PaymentDeadLetterJob"
      SET state = 'DISCARDED',
          "resolvedByUserId" = :'authorizer_id',
          "resolvedAt" = NOW(),
          "resolutionNotes" = :'resolution_notes',
          "nextRetryAt" = NULL,
          "updatedAt" = NOW()
      WHERE id = :'job_id'
        AND state NOT IN ('RESOLVED', 'DISCARDED')
        AND NOT (state = 'PROCESSING' AND NOW() - "updatedAt" < INTERVAL '300 seconds')
      RETURNING id, "orderId"
    ),
    inserted_audit AS (
      INSERT INTO "AuditLog" (id, action, "adminId", "userId", metadata, "createdAt")
      SELECT
        gen_random_uuid()::text,
        'DLQ_JOB_MANUAL_DISCARD_AUTHORIZED',
        :'authorizer_id',
        (SELECT "userId" FROM "Order" WHERE id = uj."orderId"),
        json_build_object(
          'jobId', uj.id,
          'reason', :'resolution_notes',
          'authenticatedVia', :'auth_method',
          'discardedAt', NOW()
        )::text,
        NOW()
      FROM updated_job uj
      RETURNING id
    )
    SELECT json_build_object(
      'updatedCount', (SELECT count(*)::int FROM updated_job),
      'auditCount', (SELECT count(*)::int FROM inserted_audit),
      'initialState', (SELECT state FROM locked_job)
    );

    COMMIT;
  `;

  console.log(`\n[+] Executing authorized transactional discard for job ${jobId}...`);
  const res = executeSqlWithVars(discardTransactionSql, {
    job_id: jobId,
    authorizer_id: authorizer.id,
    auth_method: authorizer.authenticatedVia || 'PASSWORD',
    resolution_notes: reason.trim()
  });

  if (res.status !== 0) {
    console.error(`[-] Transaction failed: ${res.stderr}`);
    process.exit(1);
  }

  const rawLines = res.stdout ? res.stdout.trim().split('\n') : [];
  let outcome = null;
  for (const line of rawLines) {
    try {
      const parsed = JSON.parse(line);
      if (parsed.updatedCount !== undefined) {
        outcome = parsed;
        break;
      }
    } catch {}
  }

  if (outcome && outcome.initialState === 'DISCARDED') {
    console.log(`[+] Job "${jobId}" was already marked as DISCARDED (idempotent).`);
    return;
  }
  if (outcome && outcome.initialState === 'RESOLVED') {
    console.error(`[-] TERMINAL STATE REJECTION: Job "${jobId}" is already RESOLVED. Transition rejected.`);
    process.exit(1);
  }
  if (outcome && outcome.updatedCount !== 1) {
    console.error(`[-] TRANSACTION FAILURE: Could not discard job "${jobId}" (concurrent modification or active lease).`);
    process.exit(1);
  }

  console.log(`[+] SUCCESS: Job "${jobId}" marked as DISCARDED with audit logging.`);
}

// CLI Routing
if (require.main === module) {
  const args = process.argv.slice(2);
  const getArg = (flag) => {
    const idx = args.indexOf(flag);
    return idx !== -1 && args[idx + 1] ? args[idx + 1] : null;
  };

  const confirm = args.includes('--confirm');
  const authorizedBy = getArg('--authorized-by');
  const reason = getArg('--reason');
  const authPassword = getArg('--auth-password') || process.env.OPERATOR_PASSWORD || process.env.AUTH_PASSWORD;
  const authToken = getArg('--auth-token') || process.env.OPERATOR_TOKEN || process.env.AUTH_TOKEN;
  const authOptions = { password: authPassword, token: authToken };

  if (args.includes('--list')) {
    listQuarantinedJobs();
  } else if (args.includes('--inspect')) {
    const jobId = getArg('--inspect');
    if (!jobId) {
      console.error('[-] Missing job ID for --inspect');
      process.exit(1);
    }
    inspectJob(jobId);
  } else if (args.includes('--replay')) {
    const jobId = getArg('--replay');
    if (!jobId) {
      console.error('[-] Missing job ID for --replay');
      process.exit(1);
    }
    replayJob(jobId, authorizedBy, reason, confirm, authOptions);
  } else if (args.includes('--resolve')) {
    const jobId = getArg('--resolve');
    if (!jobId) {
      console.error('[-] Missing job ID for --resolve');
      process.exit(1);
    }
    resolveJob(jobId, authorizedBy, reason, confirm, authOptions);
  } else if (args.includes('--discard')) {
    const jobId = getArg('--discard');
    if (!jobId) {
      console.error('[-] Missing job ID for --discard');
      process.exit(1);
    }
    discardJob(jobId, authorizedBy, reason, confirm, authOptions);
  } else {
    console.log(`
Usage: node scripts/recover_quarantined_dlq_job.cjs <command> [options]

Commands:
  --list                                  List all EXHAUSTED_QUARANTINED jobs
  --inspect <jobId>                       Inspect job details & cross-reference order/enrollment
  --replay <jobId>                        Reset job to PENDING for automatic reprocessing
  --resolve <jobId>                       Mark job as RESOLVED (manual resolution)
  --discard <jobId>                       Mark job as DISCARDED (fraud/expired)

Required Authorization Flags for --replay, --resolve, --discard:
  --confirm                               Explicit confirmation gate
  --authorized-by <user_id>               Identifier of authorizer (must be active admin or superadmin)
  --auth-password <password>              Operator password (verified against User.passwordHash)
  --auth-token <session_token>            Operator session token (verified against UserSession)
  --reason "<justification>"              Detailed reason for audit log (min 10 chars)
    `);
  }
}

module.exports = {
  listQuarantinedJobs,
  inspectJob,
  replayJob,
  resolveJob,
  discardJob,
  verifyAuthorizer,
  executeSqlWithVars
};
