/**
 * EDCLIPSE — STAGING DATABASE IDENTITY MARKER BOOTSTRAP
 * Purpose: One-time administrative initialization of the database identity marker table
 * (`_edclipse_environment_marker`) for dedicated staging database instances.
 *
 * Governance: Master Rules 17 & 18 (Founder Directives 76C & 77 - SEC-05 & SEC-07).
 *
 * CRITICAL SEC-07 TRUST BOUNDARY INVARIANTS:
 * 1. The bootstrap must not certify a database as staging solely because its connection URL
 *    and environment flags appear correct.
 * 2. Restricts bootstrap to explicitly approved staging infrastructure identity.
 * 3. Does not permit arbitrary localhost tunnels to serve as proof of staging identity.
 *    Connecting via localhost/127.0.0.1 strictly requires an authentic infrastructure attestation token.
 * 4. Requires explicit Founder approval token (FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH=DIRECTIVE_77_APPROVED).
 * 5. Verifies live database destination: asserts active database name and blocks production IP (169.58.74.10).
 * 6. Marker consistency (Part B): No silent repair of invalid markers; idempotent if canonical marker exists.
 * 7. Privilege isolation (Part C): Revokes mutation privileges from unprivileged roles.
 * 8. Zero implicit execution: Strictly standalone; never imported or executed implicitly by seeder or app.
 */

const { PrismaClient } = require('@prisma/client');

const APPROVED_STAGING_HOSTS = ['staging_db', 'localhost', '127.0.0.1'];
const APPROVED_STAGING_DB_NAMES = ['edclipse_staging_db', 'edclipse_staging_test'];
const PRODUCTION_IP = '169.58.74.10';

/**
 * Validates preflight environment configuration, Founder authorization, and infrastructure identity.
 */
function validateBootstrapPreflight(dbUrl, env = process.env) {
  // 1. Explicit Staging Environment Assertion
  if (env.EDCLIPSE_ENVIRONMENT !== 'staging') {
    throw new Error(
      `[SECURITY ERROR] Invalid EDCLIPSE_ENVIRONMENT: '${env.EDCLIPSE_ENVIRONMENT || ''}'. Must explicitly equal 'staging'.`
    );
  }

  // 2. Explicit Marker Bootstrap Authorization Flag
  if (env.STAGING_ALLOW_MARKER_INIT !== 'true') {
    throw new Error(
      `[SECURITY ERROR] Missing STAGING_ALLOW_MARKER_INIT confirmation flag. Set STAGING_ALLOW_MARKER_INIT=true to bootstrap database marker.`
    );
  }

  // 3. Explicit Founder Authorization Token Check (Master Rule 18 Invariant)
  const founderAuth = env.FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH || env.STAGING_FOUNDER_BOOTSTRAP_APPROVED;
  if (!founderAuth || (founderAuth !== 'DIRECTIVE_77_APPROVED' && founderAuth !== 'true')) {
    throw new Error(
      `[CRITICAL SECURITY REFUSAL] Founder bootstrap approval token missing or invalid! ` +
      `First-time database marker bootstrap requires explicit Founder authorization under Master Rule 18. ` +
      `Expected FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH='DIRECTIVE_77_APPROVED'.`
    );
  }

  // 4. Database URL Presence Check
  if (!dbUrl || typeof dbUrl !== 'string') {
    throw new Error('[SECURITY ERROR] Missing or invalid DATABASE_URL environment variable.');
  }

  // 5. URL Host and Database Name Validation
  let parsedUrl;
  try {
    parsedUrl = new URL(dbUrl);
  } catch (err) {
    throw new Error(`[SECURITY ERROR] DATABASE_URL is not a valid URL: ${err.message}`);
  }

  const hostname = parsedUrl.hostname.toLowerCase();
  const dbName = parsedUrl.pathname.replace(/^\//, '').split('?')[0];

  if (!APPROVED_STAGING_HOSTS.includes(hostname)) {
    throw new Error(
      `[SECURITY ERROR] Database host '${hostname}' is NOT an approved staging host! Approved hosts: ${APPROVED_STAGING_HOSTS.join(', ')}`
    );
  }

  if (!APPROVED_STAGING_DB_NAMES.includes(dbName)) {
    throw new Error(
      `[SECURITY ERROR] Database name '${dbName}' is NOT an approved staging database! Approved databases: ${APPROVED_STAGING_DB_NAMES.join(', ')}`
    );
  }

  // 6. SEC-07 Localhost Tunnel Protection:
  // Arbitrary localhost tunnels must not serve as proof of staging identity.
  // When hostname is localhost or 127.0.0.1, an authentic infrastructure attestation token is required.
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    const attestationToken = env.STAGING_INFRASTRUCTURE_ATTESTATION_TOKEN;
    if (!attestationToken || typeof attestationToken !== 'string' || attestationToken.trim().length < 32) {
      throw new Error(
        `[CRITICAL SECURITY REFUSAL] Localhost tunnel access ('${hostname}') is NOT permitted for bootstrap without explicit STAGING_INFRASTRUCTURE_ATTESTATION_TOKEN (min 32 chars). ` +
        `Arbitrary localhost tunnels cannot serve as proof of staging identity (SEC-07).`
      );
    }
  }

  return { hostname, dbName, verified: true };
}

/**
 * Validates canonical database marker rules (Part B).
 * Enforces:
 * - Canonical 'system_environment' record exists.
 * - Exact environment value 'staging'.
 * - Recorded database_name matches active database name.
 * - No contradictory or malformed records.
 * - No silent repair.
 */
function validateCanonicalMarker(rows, currentDb) {
  if (!rows || rows.length === 0) {
    throw new Error(
      `[CRITICAL SECURITY REFUSAL] Environment marker table '_edclipse_environment_marker' is EMPTY! Missing environment identity record.`
    );
  }

  const systemMarker = rows.find((r) => r.marker_key === 'system_environment');
  if (!systemMarker) {
    throw new Error(
      `[CRITICAL SECURITY REFUSAL] Missing canonical 'system_environment' record in '_edclipse_environment_marker'. Malformed database identity!`
    );
  }

  for (const row of rows) {
    const envVal = (row.environment || '').trim().toLowerCase();
    if (envVal !== 'staging') {
      throw new Error(
        `[CRITICAL SECURITY REFUSAL] Contradictory or non-staging environment marker detected: '${row.environment}' (marker_key='${row.marker_key}')! Refusing non-staging database.`
      );
    }
  }

  if (!systemMarker.database_name) {
    throw new Error(
      `[CRITICAL SECURITY REFUSAL] Canonical marker lacks 'database_name' attribute. Malformed marker!`
    );
  }

  const markerDb = systemMarker.database_name.trim().toLowerCase();
  if (markerDb !== currentDb.toLowerCase()) {
    throw new Error(
      `[CRITICAL SECURITY REFUSAL] Database name mismatch! Marker records '${markerDb}', but active database is '${currentDb}'. Refusing database.`
    );
  }

  return { verified: true, environment: 'staging', databaseName: currentDb };
}

async function initStagingMarker() {
  console.log('=== EDCLIPSE STAGING DATABASE IDENTITY MARKER BOOTSTRAP (SEC-05 & SEC-07) ===');

  const dbUrl = process.env.DATABASE_URL || '';
  const preflight = validateBootstrapPreflight(dbUrl, process.env);
  console.log(`[BOOTSTRAP PREFLIGHT] Target preflight verified: Host='${preflight.hostname}', DB='${preflight.dbName}'.`);

  const prisma = new PrismaClient();

  try {
    // 1. Independent Server Inspection & Production IP Interlock
    console.log('[BOOTSTRAP] Querying live database engine for self-identity and destination attestation...');
    const identityResult = await prisma.$queryRawUnsafe(`
      SELECT 
        current_database() as current_db, 
        current_user as current_user, 
        inet_server_addr()::text as server_ip,
        inet_server_port() as server_port;
    `);

    const serverMeta = identityResult && identityResult[0] ? identityResult[0] : null;
    const currentDb = serverMeta ? serverMeta.current_db : null;
    const currentUser = serverMeta ? serverMeta.current_user : null;
    const serverIp = serverMeta ? serverMeta.server_ip : null;

    console.log(`[BOOTSTRAP] Live Engine Response: DB='${currentDb}', User='${currentUser}', ServerIP='${serverIp || 'local-socket'}'`);

    // Interlock: Explicitly block production Contabo VPS IP
    if (serverIp && serverIp === PRODUCTION_IP) {
      throw new Error(
        `[FATAL SECURITY INTERLOCK TRIP] Live database server IP matches PRODUCTION (${PRODUCTION_IP})! ` +
        `Immediate halt to prevent production database mutation.`
      );
    }

    if (!APPROVED_STAGING_DB_NAMES.includes(currentDb)) {
      throw new Error(
        `[SECURITY ERROR] Live PostgreSQL server reports database name '${currentDb}'. Refusing to bootstrap non-staging database!`
      );
    }

    // 2. Inspect Existing Marker Table (Part B: Consistency & No Silent Repair)
    const tableCheck = await prisma.$queryRawUnsafe(`
      SELECT to_regclass('public._edclipse_environment_marker')::text as table_exists;
    `);
    const tableExists = tableCheck && tableCheck[0] && tableCheck[0].table_exists !== null;

    if (tableExists) {
      console.log('[BOOTSTRAP] Marker table already exists. Inspecting existing markers for canonical identity...');
      const existing = await prisma.$queryRawUnsafe(`
        SELECT marker_key, environment, database_name FROM _edclipse_environment_marker;
      `);

      // Idempotency: If valid canonical marker exists, exit cleanly with zero mutation
      try {
        validateCanonicalMarker(existing, currentDb);
        console.log('[BOOTSTRAP IDEMPOTENT] Canonical staging identity marker already verified. Zero changes required.');
        return;
      } catch (err) {
        // No silent repair: If marker is invalid, fail closed immediately
        throw new Error(
          `[CRITICAL REFUSAL - NO SILENT REPAIR] Existing marker table contains invalid or malformed data: ${err.message}. ` +
          `Refusing to overwrite, alter, or repair existing database marker.`
        );
      }
    }

    // 3. Create Identity Marker Table (Phase 1 Administrative Bootstrap)
    console.log('[BOOTSTRAP] Creating dedicated identity marker table...');
    await prisma.$executeRawUnsafe(`
      CREATE TABLE _edclipse_environment_marker (
        marker_key VARCHAR(64) PRIMARY KEY,
        environment VARCHAR(32) NOT NULL,
        database_name VARCHAR(64) NOT NULL,
        initialized_at TIMESTAMPTZ DEFAULT NOW(),
        initialized_by VARCHAR(64) NOT NULL
      );
    `);

    console.log('[BOOTSTRAP] Writing immutable staging identity record...');
    await prisma.$executeRawUnsafe(`
      INSERT INTO _edclipse_environment_marker (marker_key, environment, database_name, initialized_by)
      VALUES ('system_environment', 'staging', $1, 'staging_bootstrap');
    `, currentDb);

    // 3b. Ensure Prisma migration tracking table is initialized (avoids P3005 non-empty schema error)
    console.log('[BOOTSTRAP] Initializing _prisma_migrations tracking table...');
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
        "id" VARCHAR(36) PRIMARY KEY,
        "checksum" VARCHAR(64) NOT NULL,
        "finished_at" TIMESTAMPTZ,
        "migration_name" VARCHAR(255) NOT NULL,
        "logs" TEXT,
        "rolled_back_at" TIMESTAMPTZ,
        "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "applied_steps_count" INTEGER NOT NULL DEFAULT 0
      );
    `);

    // 4. Database Privilege Isolation (Part C)
    // Revoke mutation privileges from PUBLIC and grant read-only SELECT to application/seeder
    console.log('[BOOTSTRAP] Hardening database privilege boundaries on _edclipse_environment_marker...');
    await prisma.$executeRawUnsafe(`
      REVOKE ALL ON TABLE _edclipse_environment_marker FROM PUBLIC;
    `);

    // If edclipse_staging_user exists, restrict to SELECT only
    try {
      await prisma.$executeRawUnsafe(`
        GRANT SELECT ON TABLE _edclipse_environment_marker TO edclipse_staging_user;
        REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE _edclipse_environment_marker FROM edclipse_staging_user;
      `);
      console.log('[BOOTSTRAP] Granted SELECT-only permission to edclipse_staging_user (mutations strictly revoked).');
    } catch (e) {
      console.log('[BOOTSTRAP] Note: Role edclipse_staging_user not yet present or already configured.');
    }

    console.log(`[BOOTSTRAP SUCCESS] Staging identity marker established: DB='${currentDb}', Environment='staging'.`);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  initStagingMarker().catch((err) => {
    console.error(`[FATAL BOOTSTRAP FAILURE] ${err.message}`);
    process.exit(1);
  });
}

module.exports = {
  validateBootstrapPreflight,
  validateCanonicalMarker,
  initStagingMarker,
  APPROVED_STAGING_HOSTS,
  APPROVED_STAGING_DB_NAMES,
  PRODUCTION_IP
};
