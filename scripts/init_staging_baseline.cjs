/**
 * EDCLIPSE — STAGING BASELINE SCHEMA INITIALIZATION
 * Purpose: One-time materialization of the historical Phase 0 baseline schema
 * (47 tables) on fresh PostgreSQL instances before Prisma migrations 1..21 deploy.
 *
 * Governance: Master Rules 17 & 18 (Founder Directives 76C, 77, 78G.2 - SEC-07).
 */

const fs = require('fs');
const path = require('path');
let Client;
function getPgClient() {
  if (!Client) {
    Client = require('pg').Client;
  }
  return Client;
}

const APPROVED_STAGING_DB_NAMES = ['edclipse_staging_db', 'edclipse_staging_test'];
const PRODUCTION_IP = '169.58.74.10';

/**
 * Validates preflight environment configuration and strict Founder authorization token.
 * Rejects missing tokens, invalid tokens, boolean 'true', and unapproved execution contexts.
 */
function validateBaselinePreflight(env = process.env) {
  if (env.EDCLIPSE_ENVIRONMENT !== 'staging') {
    throw new Error(`[SECURITY ERROR] EDCLIPSE_ENVIRONMENT must be 'staging'. Got: '${env.EDCLIPSE_ENVIRONMENT || ''}'`);
  }

  const founderAuth = env.FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH;
  if (!founderAuth || founderAuth !== 'DIRECTIVE_77_APPROVED') {
    throw new Error('[CRITICAL SECURITY ERROR] Founder authorization missing or invalid. Expected FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH=DIRECTIVE_77_APPROVED');
  }

  const adminUrl = env.ADMIN_DATABASE_URL || env.DATABASE_URL;
  if (!adminUrl) {
    throw new Error('[SECURITY ERROR] ADMIN_DATABASE_URL or DATABASE_URL is required.');
  }

  return { verified: true, adminUrl };
}

async function initStagingBaseline() {
  console.log('=== EDCLIPSE STAGING BASELINE SCHEMA INITIALIZATION ===');

  const { adminUrl } = validateBaselinePreflight(process.env);

  const PgClient = getPgClient();
  const client = new PgClient({ connectionString: adminUrl });
  await client.connect();

  try {
    // 2. Query engine identity and verify SEC-07 boundaries
    const idRes = await client.query('SELECT current_database(), current_user, inet_server_addr()::text as server_ip');
    const { current_database, current_user, server_ip } = idRes.rows[0];

    console.log(`[BASELINE PREFLIGHT] Connected as '${current_user}' to '${current_database}' on IP: ${server_ip || 'local-socket'}`);

    if (server_ip === PRODUCTION_IP) {
      throw new Error(`[FATAL SECURITY INTERLOCK] Server IP matches PRODUCTION (${PRODUCTION_IP})! Aborting immediately.`);
    }

    if (!APPROVED_STAGING_DB_NAMES.includes(current_database)) {
      throw new Error(`[SECURITY ERROR] Database '${current_database}' is NOT an approved staging database! Approved: ${APPROVED_STAGING_DB_NAMES.join(', ')}`);
    }

    // 3. Idempotency Check: Does "User" already exist?
    const tableCheck = await client.query(`
      SELECT to_regclass('public."User"')::text as user_table;
    `);

    if (tableCheck.rows[0] && tableCheck.rows[0].user_table !== null) {
      console.log('[BASELINE IDEMPOTENT] Phase 0 baseline schema already initialized. Skipping SQL DDL execution.');
      return;
    }

    // 4. Load and apply baseline_schema.sql
    const baselineFile = path.join(__dirname, 'baseline_schema.sql');
    if (!fs.existsSync(baselineFile)) {
      throw new Error(`[FATAL] Baseline schema file not found at ${baselineFile}`);
    }

    console.log('[BASELINE] Fresh database detected. Materializing Phase 0 baseline schema...');
    const ddl = fs.readFileSync(baselineFile, 'utf-8');
    await client.query(ddl);

    // 5. Initialize standard Prisma migration tracking table
    console.log('[BASELINE] Initializing Prisma migration tracking table (_prisma_migrations)...');
    await client.query(`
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

    console.log('[BASELINE SUCCESS] Phase 0 baseline materialized with 0 applied migrations (ready for Prisma migrate deploy).');
  } finally {
    await client.end();
  }
}

if (require.main === module) {
  initStagingBaseline().catch(err => {
    console.error(`[FATAL BASELINE ERROR] ${err.message}`);
    process.exit(1);
  });
}

module.exports = {
  initStagingBaseline,
  validateBaselinePreflight,
  APPROVED_STAGING_DB_NAMES,
  PRODUCTION_IP
};
