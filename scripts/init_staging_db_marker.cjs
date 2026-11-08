/**
 * EDCLIPSE — STAGING DATABASE IDENTITY MARKER BOOTSTRAP
 * Purpose: One-time administrative initialization of the database identity marker table
 * (`_edclipse_environment_marker`) for dedicated staging database instances.
 *
 * Governance: Master Rules 17 & 18 (Founder Directive 76C - SEC-05 Database Identity Must Fail Closed).
 *
 * CRITICAL SAFETY RULES:
 * 1. This script is strictly standalone. It must NEVER be imported or invoked implicitly by the seeder.
 * 2. It requires explicit, deliberate environment variables (EDCLIPSE_ENVIRONMENT=staging AND STAGING_ALLOW_MARKER_INIT=true).
 * 3. It validates that the host and database name strictly belong to approved staging whitelists.
 * 4. It queries the live PostgreSQL engine (`SELECT current_database()`) to verify database identity.
 * 5. It will NEVER overwrite an existing non-staging marker (fails closed if any non-staging marker exists).
 * 6. Once initialized, the marker is read-only for application and seeder runtimes.
 */

const { PrismaClient } = require('@prisma/client');

const APPROVED_STAGING_HOSTS = ['staging_db', 'localhost', '127.0.0.1'];
const APPROVED_STAGING_DB_NAMES = ['edclipse_staging_db', 'edclipse_staging_test'];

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

  // 3. Database URL Presence Check
  if (!dbUrl || typeof dbUrl !== 'string') {
    throw new Error('[SECURITY ERROR] Missing or invalid DATABASE_URL environment variable.');
  }

  // 4. URL Host and Database Name Validation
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

  return { hostname, dbName, verified: true };
}

async function initStagingMarker() {
  console.log('=== EDCLIPSE STAGING DATABASE IDENTITY MARKER BOOTSTRAP (SEC-05) ===');

  const dbUrl = process.env.DATABASE_URL || '';
  const preflight = validateBootstrapPreflight(dbUrl, process.env);
  console.log(`[BOOTSTRAP PREFLIGHT] Target verified: Host='${preflight.hostname}', DB='${preflight.dbName}'.`);

  const prisma = new PrismaClient();

  try {
    // Verify live engine identity
    console.log('[BOOTSTRAP] Querying live database engine for self-identity...');
    const result = await prisma.$queryRawUnsafe('SELECT current_database() as current_db');
    const currentDb = result && result[0] ? result[0].current_db : null;

    if (!APPROVED_STAGING_DB_NAMES.includes(currentDb)) {
      throw new Error(
        `[SECURITY ERROR] Live PostgreSQL server reports database name '${currentDb}'. Refusing to bootstrap non-staging database!`
      );
    }
    console.log(`[BOOTSTRAP] Live engine confirmed database: '${currentDb}'`);

    // Check if table already exists
    const tableCheck = await prisma.$queryRawUnsafe(`
      SELECT to_regclass('public._edclipse_environment_marker') as table_exists;
    `);
    const tableExists = tableCheck && tableCheck[0] && tableCheck[0].table_exists !== null;

    if (tableExists) {
      console.log('[BOOTSTRAP] Marker table already exists. Inspecting existing markers...');
      const existing = await prisma.$queryRawUnsafe(`
        SELECT marker_key, environment, database_name FROM _edclipse_environment_marker;
      `);

      if (existing && existing.length > 0) {
        for (const row of existing) {
          if (row.environment !== 'staging') {
            throw new Error(
              `[CRITICAL SECURITY REFUSAL] Existing marker table contains non-staging environment '${row.environment}'! Refusing to overwrite or bootstrap.`
            );
          }
        }
        console.log('[BOOTSTRAP] Existing valid staging marker confirmed. Zero changes required.');
        return;
      }
    } else {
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
    }

    console.log('[BOOTSTRAP] Writing immutable staging identity record...');
    await prisma.$executeRawUnsafe(`
      INSERT INTO _edclipse_environment_marker (marker_key, environment, database_name, initialized_by)
      VALUES ('system_environment', 'staging', $1, 'staging_bootstrap')
      ON CONFLICT (marker_key) DO UPDATE
      SET environment = 'staging', database_name = $1
      WHERE _edclipse_environment_marker.environment = 'staging';
    `, currentDb);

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
  initStagingMarker,
  APPROVED_STAGING_HOSTS,
  APPROVED_STAGING_DB_NAMES
};
