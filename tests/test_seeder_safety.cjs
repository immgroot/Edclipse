/**
 * EDCLIPSE — SEEDER & DATABASE IDENTITY SAFETY TEST SUITE (SEC-03, SEC-05, SEC-07)
 * Tests positive staging identity verification, database marker fail-closed invariants,
 * localhost tunnel protections, and negative failure modes.
 *
 * Governance: Master Rules 17 & 18 (Founder Directives 76B, 76C, 77).
 */

const assert = require('assert');
const { validateStagingIdentity, verifyDatabaseMarker } = require('../scripts/seed_staging_data.cjs');
const { validateBootstrapPreflight } = require('../scripts/init_staging_db_marker.cjs');

console.log('================================================================');
console.log('EDCLIPSE SEEDER & DATABASE IDENTITY SAFETY TEST BATTERY (SEC-07)');
console.log('================================================================\n');

let passCount = 0;
let failCount = 0;

function runTest(name, fn) {
  try {
    fn();
    console.log(`[PASS] ${name}`);
    passCount++;
  } catch (err) {
    console.error(`[FAIL] ${name}: ${err.message}`);
    failCount++;
  }
}

async function runAsyncTest(name, fn) {
  try {
    await fn();
    console.log(`[PASS] ${name}`);
    passCount++;
  } catch (err) {
    console.error(`[FAIL] ${name}: ${err.message}`);
    failCount++;
  }
}

// -----------------------------------------------------------------------------
// PART 1: Preflight Configuration & Whitelist Vectors (SEC-03 & SEC-07)
// -----------------------------------------------------------------------------

// Vector 1: Missing EDCLIPSE_ENVIRONMENT
runTest('Vector 1 (Neg): Missing EDCLIPSE_ENVIRONMENT fails closed', () => {
  const env = { STAGING_ALLOW_SEED: 'true' };
  const dbUrl = 'postgresql://edclipse_staging_user:pass@staging_db:5432/edclipse_staging_db';
  assert.throws(() => validateStagingIdentity(dbUrl, env), /Invalid EDCLIPSE_ENVIRONMENT/);
});

// Vector 2: Production environment marker
runTest('Vector 2 (Neg): EDCLIPSE_ENVIRONMENT=production fails closed', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'production', STAGING_ALLOW_SEED: 'true' };
  const dbUrl = 'postgresql://edclipse_staging_user:pass@staging_db:5432/edclipse_staging_db';
  assert.throws(() => validateStagingIdentity(dbUrl, env), /Invalid EDCLIPSE_ENVIRONMENT/);
});

// Vector 3: Missing STAGING_ALLOW_SEED confirmation
runTest('Vector 3 (Neg): Missing STAGING_ALLOW_SEED confirmation fails closed', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'staging' };
  const dbUrl = 'postgresql://edclipse_staging_user:pass@staging_db:5432/edclipse_staging_db';
  assert.throws(() => validateStagingIdentity(dbUrl, env), /Missing STAGING_ALLOW_SEED/);
});

// Vector 4: STAGING_ALLOW_SEED=false
runTest('Vector 4 (Neg): STAGING_ALLOW_SEED=false fails closed', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'staging', STAGING_ALLOW_SEED: 'false' };
  const dbUrl = 'postgresql://edclipse_staging_user:pass@staging_db:5432/edclipse_staging_db';
  assert.throws(() => validateStagingIdentity(dbUrl, env), /Missing STAGING_ALLOW_SEED/);
});

// Vector 5: Missing DATABASE_URL
runTest('Vector 5 (Neg): Missing DATABASE_URL fails closed', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'staging', STAGING_ALLOW_SEED: 'true' };
  assert.throws(() => validateStagingIdentity('', env), /Missing or invalid DATABASE_URL/);
});

// Vector 6: Malformed DATABASE_URL
runTest('Vector 6 (Neg): Malformed DATABASE_URL fails closed', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'staging', STAGING_ALLOW_SEED: 'true' };
  assert.throws(() => validateStagingIdentity('not_a_valid_url', env), /not a valid URL/);
});

// Vector 7: Production IP in host (169.58.74.10)
runTest('Vector 7 (Neg): Production IP in host is rejected', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'staging', STAGING_ALLOW_SEED: 'true' };
  const dbUrl = 'postgresql://edclipse_staging_user:pass@169.58.74.10:5432/edclipse_staging_db';
  assert.throws(() => validateStagingIdentity(dbUrl, env), /is NOT an approved staging host/);
});

// Vector 8: Arbitrary external host in host (db.edclipse.com)
runTest('Vector 8 (Neg): Arbitrary external host is rejected', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'staging', STAGING_ALLOW_SEED: 'true' };
  const dbUrl = 'postgresql://edclipse_staging_user:pass@db.edclipse.com:5432/edclipse_staging_db';
  assert.throws(() => validateStagingIdentity(dbUrl, env), /is NOT an approved staging host/);
});

// Vector 9: Production DB name (edclipse_prod)
runTest('Vector 9 (Neg): Production DB name is rejected even on staging_db host', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'staging', STAGING_ALLOW_SEED: 'true' };
  const dbUrl = 'postgresql://edclipse_staging_user:pass@staging_db:5432/edclipse_prod';
  assert.throws(() => validateStagingIdentity(dbUrl, env), /is NOT an approved staging database/);
});

// Vector 10: Arbitrary DB name (public, app, postgres)
runTest('Vector 10 (Neg): Unapproved DB name is rejected', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'staging', STAGING_ALLOW_SEED: 'true' };
  const dbUrl = 'postgresql://edclipse_staging_user:pass@staging_db:5432/postgres';
  assert.throws(() => validateStagingIdentity(dbUrl, env), /is NOT an approved staging database/);
});

// Vector 11: Valid staging container connection
runTest('Vector 11 (Pos): Valid staging_db container URL passes preflight', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'staging', STAGING_ALLOW_SEED: 'true' };
  const dbUrl = 'postgresql://edclipse_staging_user:secret@staging_db:5432/edclipse_staging_db';
  const res = validateStagingIdentity(dbUrl, env);
  assert.strictEqual(res.hostname, 'staging_db');
  assert.strictEqual(res.dbName, 'edclipse_staging_db');
});

// Vector 12a: Unauthenticated localhost tunnel rejected (SEC-07)
runTest('Vector 12a (Neg): Unauthenticated localhost tunnel rejected without flag or token (SEC-07)', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'staging', STAGING_ALLOW_SEED: 'true' };
  const dbUrl = 'postgresql://edclipse_staging_user:secret@127.0.0.1:5432/edclipse_staging_test';
  assert.throws(() => validateStagingIdentity(dbUrl, env), /Arbitrary localhost tunnels cannot serve as proof/);
});

// Vector 12b: Authenticated localhost tunnel connection accepted
runTest('Vector 12b (Pos): Authenticated 127.0.0.1 tunnel URL passes preflight with confirmation flag', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'staging', STAGING_ALLOW_SEED: 'true', STAGING_ALLOW_LOCAL_TUNNEL: 'true' };
  const dbUrl = 'postgresql://edclipse_staging_user:secret@127.0.0.1:5432/edclipse_staging_test';
  const res = validateStagingIdentity(dbUrl, env);
  assert.strictEqual(res.hostname, '127.0.0.1');
  assert.strictEqual(res.dbName, 'edclipse_staging_test');
});

// -----------------------------------------------------------------------------
// PART 2: Database Marker & Localhost Tunneling Invariants (SEC-05 & SEC-07)
// -----------------------------------------------------------------------------

function createMockPrisma({ tableExists = true, rows = [], executeCalls = [] } = {}) {
  return {
    async $queryRawUnsafe(sql) {
      if (sql.includes('to_regclass')) {
        return [{ table_exists: tableExists ? 'public._edclipse_environment_marker' : null }];
      }
      if (sql.includes('FROM _edclipse_environment_marker')) {
        return rows;
      }
      throw new Error(`Unexpected query: ${sql}`);
    },
    async $executeRawUnsafe(sql, ...params) {
      executeCalls.push({ sql, params });
      return 1;
    }
  };
}

(async () => {
  // Vector 13: Missing Database Marker Table
  await runAsyncTest('Vector 13 (Neg): Missing database marker table fails closed (SEC-05)', async () => {
    const mockPrisma = createMockPrisma({ tableExists: false });
    await assert.rejects(
      async () => verifyDatabaseMarker(mockPrisma, 'edclipse_staging_db'),
      /Environment marker table '_edclipse_environment_marker' DOES NOT EXIST!/
    );
  });

  // Vector 14: Production Environment Marker
  await runAsyncTest('Vector 14 (Neg): Production environment marker fails closed (SEC-05)', async () => {
    const mockPrisma = createMockPrisma({
      tableExists: true,
      rows: [{ marker_key: 'system_environment', environment: 'production', database_name: 'edclipse_staging_db' }]
    });
    await assert.rejects(
      async () => verifyDatabaseMarker(mockPrisma, 'edclipse_staging_db'),
      /Contradictory or non-staging environment marker detected: 'production'/
    );
  });

  // Vector 15: Empty Marker Table
  await runAsyncTest('Vector 15 (Neg): Empty marker table fails closed (SEC-05)', async () => {
    const mockPrisma = createMockPrisma({ tableExists: true, rows: [] });
    await assert.rejects(
      async () => verifyDatabaseMarker(mockPrisma, 'edclipse_staging_db'),
      /Environment marker table '_edclipse_environment_marker' is EMPTY!/
    );
  });

  // Vector 16: Malformed Marker (Missing system_environment key)
  await runAsyncTest('Vector 16 (Neg): Missing system_environment key fails closed (SEC-05)', async () => {
    const mockPrisma = createMockPrisma({
      tableExists: true,
      rows: [{ marker_key: 'other_marker', environment: 'staging', database_name: 'edclipse_staging_db' }]
    });
    await assert.rejects(
      async () => verifyDatabaseMarker(mockPrisma, 'edclipse_staging_db'),
      /Missing.*'system_environment' record in '_edclipse_environment_marker'/
    );
  });

  // Vector 17: Contradictory Multi-Row Markers
  await runAsyncTest('Vector 17 (Neg): Contradictory multi-row markers fail closed (SEC-05)', async () => {
    const mockPrisma = createMockPrisma({
      tableExists: true,
      rows: [
        { marker_key: 'system_environment', environment: 'staging', database_name: 'edclipse_staging_db' },
        { marker_key: 'cluster_role', environment: 'production', database_name: 'edclipse_staging_db' }
      ]
    });
    await assert.rejects(
      async () => verifyDatabaseMarker(mockPrisma, 'edclipse_staging_db'),
      /Contradictory or non-staging environment marker detected/
    );
  });

  // Vector 18: Localhost Tunnel With Untrusted DB Name (Name Mismatch)
  await runAsyncTest('Vector 18 (Neg): Localhost tunnel with mismatched DB identity fails closed (SEC-05)', async () => {
    const mockPrisma = createMockPrisma({
      tableExists: true,
      rows: [{ marker_key: 'system_environment', environment: 'staging', database_name: 'edclipse_staging_db' }]
    });
    await assert.rejects(
      async () => verifyDatabaseMarker(mockPrisma, 'edclipse_staging_test'),
      /Database name mismatch! Marker records 'edclipse_staging_db', but active database is 'edclipse_staging_test'/
    );
  });

  // Vector 19: Valid Staging Marker
  await runAsyncTest('Vector 19 (Pos): Valid staging database marker passes verification (SEC-05)', async () => {
    const mockPrisma = createMockPrisma({
      tableExists: true,
      rows: [{ marker_key: 'system_environment', environment: 'staging', database_name: 'edclipse_staging_db' }]
    });
    const res = await verifyDatabaseMarker(mockPrisma, 'edclipse_staging_db');
    assert.strictEqual(res.verified, true);
    assert.strictEqual(res.environment, 'staging');
    assert.strictEqual(res.databaseName, 'edclipse_staging_db');
  });

  // Vector 20: Seeder Zero-DDL / Zero-Write Invariant Assertion
  await runAsyncTest('Vector 20 (Pos): Seeder performs ZERO DDL / writes on marker table (SEC-05)', async () => {
    const executeCalls = [];
    const mockPrisma = createMockPrisma({
      tableExists: true,
      rows: [{ marker_key: 'system_environment', environment: 'staging', database_name: 'edclipse_staging_db' }],
      executeCalls
    });
    await verifyDatabaseMarker(mockPrisma, 'edclipse_staging_db');
    assert.strictEqual(executeCalls.length, 0, 'Seeder must perform ZERO write or DDL operations on marker table');
  });

  // Vector 21: Dedicated Bootstrap Preflight Authorization Check
  runTest('Vector 21 (Pos): Dedicated bootstrap preflight requires explicit flags & Founder authorization', () => {
    const dbUrl = 'postgresql://user:pass@staging_db:5432/edclipse_staging_db';
    assert.throws(
      () => validateBootstrapPreflight(dbUrl, { EDCLIPSE_ENVIRONMENT: 'staging' }),
      /Missing STAGING_ALLOW_MARKER_INIT confirmation flag/
    );
    const validEnv = {
      EDCLIPSE_ENVIRONMENT: 'staging',
      STAGING_ALLOW_MARKER_INIT: 'true',
      FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH: 'DIRECTIVE_77_APPROVED'
    };
    const res = validateBootstrapPreflight(dbUrl, validEnv);
    assert.strictEqual(res.verified, true);
  });

  console.log('\n----------------------------------------------------------------');
  console.log(`TEST RESULTS: ${passCount} Passed, ${failCount} Failed.`);
  if (failCount > 0) {
    console.error('CRITICAL: Seeder & database identity safety test failures detected!');
    process.exit(1);
  } else {
    console.log('ALL SEEDER & DATABASE IDENTITY SAFETY TESTS PASSED (100% SECURE).');
  }
})();
