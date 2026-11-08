/**
 * EDCLIPSE — STAGING DATABASE PRIVILEGE SEPARATION SETUP
 * Purpose: Creates and configures the unprivileged runtime role (edclipse_staging_app)
 * and enforces strict privilege boundaries on _edclipse_environment_marker.
 *
 * Governance: Master Rules 17 & 18 (Founder Directives 76C, 77, 78G.1 - SEC-07).
 */

const { Client } = require('pg');

async function setupDatabaseRoles() {
  console.log('=== EDCLIPSE STAGING DATABASE PRIVILEGE SEPARATION SETUP ===');

  const adminUrl = process.env.ADMIN_DATABASE_URL || process.env.DATABASE_URL;
  if (!adminUrl) {
    throw new Error('ADMIN_DATABASE_URL or DATABASE_URL required.');
  }

  const appPassword = process.env.STAGING_APP_PASSWORD || 'staging_app_secret_test_pass_123';
  const appUser = process.env.STAGING_APP_USER || 'edclipse_staging_app';

  const client = new Client({ connectionString: adminUrl });
  await client.connect();

  try {
    const currentDbRes = await client.query('SELECT current_database(), current_user, inet_server_addr()::text as server_ip');
    const { current_database, current_user, server_ip } = currentDbRes.rows[0];
    console.log(`[PRIVILEGE SETUP] Connected as '${current_user}' to '${current_database}' on IP: ${server_ip || 'local-socket'}`);

    if (server_ip === '169.58.74.10') {
      throw new Error('[FATAL] Connected to production VPS IP 169.58.74.10! Aborting role modification.');
    }

    // 1. Create or update the unprivileged runtime role
    console.log(`[PRIVILEGE SETUP] Creating / asserting unprivileged application role '${appUser}'...`);
    await client.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${appUser}') THEN
          CREATE ROLE ${appUser} WITH LOGIN PASSWORD '${appPassword}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
        ELSE
          ALTER ROLE ${appUser} WITH NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
        END IF;
      END
      $$;
    `);

    // 2. Grant connection and schema usage
    await client.query(`GRANT CONNECT ON DATABASE "${current_database}" TO ${appUser};`);
    await client.query(`GRANT USAGE ON SCHEMA public TO ${appUser};`);

    // 3. Grant CRUD on normal application tables
    console.log('[PRIVILEGE SETUP] Granting application table permissions to runtime role...');
    await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${appUser};`);
    await client.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${appUser};`);

    // 4. Default privileges for future migrations
    await client.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${appUser};`);
    await client.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ${appUser};`);

    // 5. Hard boundary: Protect _edclipse_environment_marker
    console.log('[PRIVILEGE SETUP] Enforcing strict SELECT-only boundary on _edclipse_environment_marker...');
    await client.query(`REVOKE ALL ON TABLE _edclipse_environment_marker FROM PUBLIC;`);
    await client.query(`REVOKE ALL ON TABLE _edclipse_environment_marker FROM ${appUser};`);
    await client.query(`GRANT SELECT ON TABLE _edclipse_environment_marker TO ${appUser};`);

    console.log('[PRIVILEGE SETUP SUCCESS] Application role configured with least-privilege boundary.');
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

module.exports = { setupDatabaseRoles };
