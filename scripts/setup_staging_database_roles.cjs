/**
 * EDCLIPSE — STAGING DATABASE PRIVILEGE SEPARATION SETUP
 * Purpose: Creates and configures the unprivileged runtime role (edclipse_staging_app)
 * and enforces strict privilege boundaries on _edclipse_environment_marker.
 *
 * Governance: Master Rules 17 & 18 (Founder Directives 76C, 77, 78G.1, 78G.2 - SEC-07).
 */

const { Client } = require('pg');

const APPROVED_STAGING_DB_NAMES = ['edclipse_staging_db', 'edclipse_staging_test'];
const PRODUCTION_IP = '169.58.74.10';
const VALID_IDENTIFIER_REGEX = /^[a-zA-Z_][a-zA-Z0-9_]{2,62}$/;

/**
 * Validates identifier for safe SQL usage.
 */
function sanitizeIdentifier(ident, name) {
  if (!ident || typeof ident !== 'string' || !VALID_IDENTIFIER_REGEX.test(ident)) {
    throw new Error(`[CRITICAL SECURITY REFUSAL] Invalid or hostile SQL identifier for ${name}: '${ident}'. Must match ^[a-zA-Z_][a-zA-Z0-9_]{2,62}$`);
  }
  return `"${ident.replace(/"/g, '""')}"`;
}

/**
 * Escapes single quotes for SQL string literals.
 */
function escapeLiteral(str) {
  if (typeof str !== 'string') {
    throw new Error('[SECURITY ERROR] Expected string literal for SQL escaping.');
  }
  return str.replace(/'/g, "''");
}

async function setupDatabaseRoles() {
  console.log('=== EDCLIPSE STAGING DATABASE PRIVILEGE SEPARATION SETUP (SEC-07) ===');

  // 1. Explicit Environment Check
  if (process.env.EDCLIPSE_ENVIRONMENT !== 'staging') {
    throw new Error(`[SECURITY ERROR] EDCLIPSE_ENVIRONMENT must explicitly be 'staging'. Got: '${process.env.EDCLIPSE_ENVIRONMENT || ''}'`);
  }

  // 2. Database Connection URL Verification
  const adminUrl = process.env.ADMIN_DATABASE_URL || process.env.DATABASE_URL;
  if (!adminUrl) {
    throw new Error('[SECURITY ERROR] ADMIN_DATABASE_URL or DATABASE_URL required.');
  }

  // 3. Strict Credential Invariants (Fail-Closed, Zero Hardcoded Fallbacks)
  const appPassword = (process.env.STAGING_APP_PASSWORD || '').trim();
  if (!appPassword || appPassword.length < 16) {
    throw new Error(
      '[CRITICAL SECURITY REFUSAL] STAGING_APP_PASSWORD is missing, empty, or shorter than 16 characters! ' +
      'Hardcoded fallback passwords are strictly forbidden under Master Rule 18.'
    );
  }

  const rawAppUser = (process.env.STAGING_APP_USER || 'edclipse_staging_app').trim();
  const quotedAppUser = sanitizeIdentifier(rawAppUser, 'STAGING_APP_USER');
  const escapedPassword = escapeLiteral(appPassword);

  const client = new Client({ connectionString: adminUrl });
  await client.connect();

  try {
    // 4. Live Server Identity & Production Interlock Check
    const currentDbRes = await client.query('SELECT current_database(), current_user, inet_server_addr()::text as server_ip');
    const { current_database, current_user, server_ip } = currentDbRes.rows[0];
    console.log(`[PRIVILEGE SETUP] Connected as '${current_user}' to '${current_database}' on IP: ${server_ip || 'local-socket'}`);

    if (server_ip === PRODUCTION_IP) {
      throw new Error(`[FATAL SECURITY INTERLOCK TRIP] Connected to production VPS IP ${PRODUCTION_IP}! Aborting immediately.`);
    }

    if (!APPROVED_STAGING_DB_NAMES.includes(current_database)) {
      throw new Error(`[SECURITY ERROR] Database '${current_database}' is NOT an approved staging database! Approved: ${APPROVED_STAGING_DB_NAMES.join(', ')}`);
    }

    const quotedDb = sanitizeIdentifier(current_database, 'current_database');

    // 5. Create or update the unprivileged runtime role safely
    console.log(`[PRIVILEGE SETUP] Configuring unprivileged application role ${quotedAppUser}...`);
    await client.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${escapeLiteral(rawAppUser)}') THEN
          CREATE ROLE ${quotedAppUser} WITH LOGIN PASSWORD '${escapedPassword}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
        ELSE
          ALTER ROLE ${quotedAppUser} WITH LOGIN PASSWORD '${escapedPassword}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
        END IF;
      END
      $$;
    `);

    // 6. Grant connection and schema usage
    await client.query(`GRANT CONNECT ON DATABASE ${quotedDb} TO ${quotedAppUser};`);
    await client.query(`GRANT USAGE ON SCHEMA public TO ${quotedAppUser};`);

    // 7. Grant CRUD on normal application tables
    console.log('[PRIVILEGE SETUP] Granting application table permissions to runtime role...');
    await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${quotedAppUser};`);
    await client.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${quotedAppUser};`);

    // 8. Default privileges for future migrations
    await client.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${quotedAppUser};`);
    await client.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ${quotedAppUser};`);

    // 9. Hard boundary: Protect _edclipse_environment_marker (SELECT-only)
    console.log('[PRIVILEGE SETUP] Enforcing strict SELECT-only boundary on _edclipse_environment_marker...');
    await client.query(`REVOKE ALL ON TABLE _edclipse_environment_marker FROM PUBLIC;`);
    await client.query(`REVOKE ALL ON TABLE _edclipse_environment_marker FROM ${quotedAppUser};`);
    await client.query(`GRANT SELECT ON TABLE _edclipse_environment_marker TO ${quotedAppUser};`);

    console.log(`[PRIVILEGE SETUP SUCCESS] Role ${quotedAppUser} configured with least-privilege boundary.`);
  } finally {
    await client.end();
  }
}

if (require.main === module) {
  setupDatabaseRoles().catch(err => {
    console.error(`[PRIVILEGE SETUP ERROR] ${err.message}`);
    process.exit(1);
  });
}

module.exports = { setupDatabaseRoles, sanitizeIdentifier, escapeLiteral };
