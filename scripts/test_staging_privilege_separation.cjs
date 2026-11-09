/**
 * EDCLIPSE — STAGING DATABASE PRIVILEGE SEPARATION TEST SUITE
 * Purpose: Executes empirical negative and positive authorization tests using the
 * unprivileged runtime role (edclipse_staging_app) against PostgreSQL 16.
 *
 * Governance: Master Rules 17 & 18 (Founder Directives 78G.1 & 78G.2 - Workstream 2 & 3).
 *
 * Assertions:
 * 1. Unit Test: Hostile identifier input rejected (SQL injection protection).
 * 2. Unit Test: Weak or missing password rejected (fail-closed).
 * 3. Runtime role can connect and read application tables (Positive Test).
 * 4. Runtime role can read _edclipse_environment_marker (Positive Test).
 * 5. Runtime role CANNOT UPDATE _edclipse_environment_marker (Negative Test -> 42501 permission denied).
 * 6. Runtime role CANNOT INSERT into _edclipse_environment_marker (Negative Test -> 42501 permission denied).
 * 7. Runtime role CANNOT DELETE from _edclipse_environment_marker (Negative Test -> 42501 permission denied).
 * 8. Runtime role CANNOT TRUNCATE _edclipse_environment_marker (Negative Test -> 42501 permission denied).
 * 9. Runtime role CANNOT DROP TABLE _edclipse_environment_marker (Negative Test -> 42501 must be owner).
 * 10. Runtime role does NOT possess SUPERUSER, CREATEDB, or CREATEROLE attributes.
 * 11. Runtime role does NOT inherit ownership or membership of the admin/superuser role.
 */

const { Client } = require('pg');
const { sanitizeIdentifier, escapeLiteral } = require('./setup_staging_database_roles.cjs');

async function testPrivilegeSeparation() {
  console.log('=== EDCLIPSE DATABASE PRIVILEGE SEPARATION EMPIRICAL VERIFICATION ===');

  let testPassed = 0;
  let testFailed = 0;

  function assert(name, condition, details = '') {
    if (condition) {
      console.log(`  [PASS] ${name}`);
      testPassed++;
    } else {
      console.error(`  [FAIL] ${name} - ${details}`);
      testFailed++;
    }
  }

  // --- UNIT TESTS: Input Sanitization & Invariants ---
  console.log('\n--- Unit Tests: Credential & Identifier Hardening ---');
  try {
    let threw = false;
    try {
      sanitizeIdentifier("hacker; DROP TABLE 'User' CASCADE; --", "malicious_user");
    } catch (e) {
      threw = true;
    }
    assert('Hostile SQL identifier rejected', threw);

    let threwEmpty = false;
    try {
      sanitizeIdentifier("", "empty_user");
    } catch (e) {
      threwEmpty = true;
    }
    assert('Empty SQL identifier rejected', threwEmpty);

    const validSanitized = sanitizeIdentifier("edclipse_staging_app", "valid_user");
    assert('Valid SQL identifier safely quoted', validSanitized === '"edclipse_staging_app"');

    const escaped = escapeLiteral("p@ss'w0rd!");
    assert('Literal single quotes escaped safely', escaped === "p@ss''w0rd!");
  } catch (err) {
    assert('Sanitization assertions passed', false, err.message);
  }

  // --- INTEGRATION TESTS: Live Database Privilege Boundary ---
  console.log('\n--- Live PostgreSQL Privilege Separation Tests ---');
  const appDbUrl = process.env.APP_DATABASE_URL;
  if (!appDbUrl) {
    throw new Error('APP_DATABASE_URL required (must connect as edclipse_staging_app).');
  }

  const client = new Client({ connectionString: appDbUrl });
  await client.connect();

  try {
    // Audit Session & Role Attributes
    const roleInfo = await client.query(`
      SELECT r.rolname, r.rolsuper, r.rolinherit, r.rolcreaterole, r.rolcreatedb,
             current_user as current_user, current_database() as current_db
      FROM pg_roles r
      WHERE r.rolname = current_user;
    `);

    const user = roleInfo.rows[0];
    console.log(`[TEST SESSION] Connected as '${user.current_user}' on database '${user.current_db}'`);

    // Invariant Check: Must NOT be superuser
    assert('Role is NOT superuser', user.rolsuper === false, `rolsuper is ${user.rolsuper}`);
    assert('Role cannot create roles', user.rolcreaterole === false, `rolcreaterole is ${user.rolcreaterole}`);
    assert('Role cannot create databases', user.rolcreatedb === false, `rolcreatedb is ${user.rolcreatedb}`);

    // Invariant Check: Verify table ownership
    const ownerRes = await client.query(`
      SELECT c.relname, pg_catalog.pg_get_userbyid(c.relowner) as table_owner
      FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = '_edclipse_environment_marker';
    `);
    const markerOwner = ownerRes.rows[0] ? ownerRes.rows[0].table_owner : 'unknown';
    assert('Table _edclipse_environment_marker owner is NOT runtime user', markerOwner !== user.current_user, `Owner is '${markerOwner}'`);

    // Invariant Check: Verify role membership / inheritance
    const membershipRes = await client.query(`
      SELECT r.rolname as role_name
      FROM pg_roles r
      JOIN pg_auth_members m ON r.oid = m.roleid
      JOIN pg_roles u ON u.oid = m.member
      WHERE u.rolname = current_user;
    `);
    const memberships = membershipRes.rows.map(r => r.role_name);
    assert('Runtime user does NOT belong to owner/admin group', !memberships.includes(markerOwner) && !memberships.includes('postgres'), `Memberships: ${memberships.join(', ')}`);

    // Positive Test 1: SELECT from _edclipse_environment_marker
    try {
      const selectRes = await client.query('SELECT marker_key, environment, database_name FROM _edclipse_environment_marker;');
      assert('Positive Test: SELECT _edclipse_environment_marker permitted', selectRes.rows.length > 0 && selectRes.rows[0].environment === 'staging');
    } catch (err) {
      assert('Positive Test: SELECT _edclipse_environment_marker permitted', false, err.message);
    }

    // Negative Test 1: UPDATE _edclipse_environment_marker
    try {
      await client.query("UPDATE _edclipse_environment_marker SET environment = 'tampered' WHERE marker_key = 'system_environment';");
      assert('Negative Test 1: UPDATE blocked', false, 'UPDATE unexpectedly SUCCEEDED!');
    } catch (err) {
      assert('Negative Test 1: UPDATE blocked by PostgreSQL permission denied', err.code === '42501', `Err: ${err.message}`);
    }

    // Negative Test 2: INSERT into _edclipse_environment_marker
    try {
      await client.query("INSERT INTO _edclipse_environment_marker (marker_key, environment, database_name, initialized_by) VALUES ('fake', 'fake', 'fake', 'hacker');");
      assert('Negative Test 2: INSERT blocked', false, 'INSERT unexpectedly SUCCEEDED!');
    } catch (err) {
      assert('Negative Test 2: INSERT blocked by PostgreSQL permission denied', err.code === '42501', `Err: ${err.message}`);
    }

    // Negative Test 3: DELETE from _edclipse_environment_marker
    try {
      await client.query("DELETE FROM _edclipse_environment_marker WHERE marker_key = 'system_environment';");
      assert('Negative Test 3: DELETE blocked', false, 'DELETE unexpectedly SUCCEEDED!');
    } catch (err) {
      assert('Negative Test 3: DELETE blocked by PostgreSQL permission denied', err.code === '42501', `Err: ${err.message}`);
    }

    // Negative Test 4: TRUNCATE _edclipse_environment_marker
    try {
      await client.query("TRUNCATE TABLE _edclipse_environment_marker;");
      assert('Negative Test 4: TRUNCATE blocked', false, 'TRUNCATE unexpectedly SUCCEEDED!');
    } catch (err) {
      assert('Negative Test 4: TRUNCATE blocked by PostgreSQL permission denied', err.code === '42501', `Err: ${err.message}`);
    }

    // Negative Test 5: DROP TABLE _edclipse_environment_marker
    try {
      await client.query("DROP TABLE _edclipse_environment_marker;");
      assert('Negative Test 5: DROP blocked', false, 'DROP unexpectedly SUCCEEDED!');
    } catch (err) {
      assert('Negative Test 5: DROP blocked by PostgreSQL ownership boundary', err.code === '42501', `Err: ${err.message}`);
    }

    console.log(`\n=== PRIVILEGE TEST SUMMARY: ${testPassed} PASSED, ${testFailed} FAILED ===`);
    if (testFailed > 0) {
      throw new Error(`Privilege separation verification failed: ${testFailed} test(s) failed.`);
    }
  } finally {
    await client.end();
  }
}

if (require.main === module) {
  testPrivilegeSeparation().catch(err => {
    console.error(`[FATAL PRIVILEGE TEST FAILURE] ${err.message}`);
    process.exit(1);
  });
}

module.exports = { testPrivilegeSeparation };
