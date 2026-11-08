/**
 * EDCLIPSE — SEEDER SAFETY & POSITIVE IDENTITY TEST SUITE (SEC-03)
 * Tests positive staging identity verification and negative failure modes:
 * production URLs, wrong markers, missing confirmations, unauthorized hosts/DBs.
 *
 * Governance: Master Rules 17 & 18.
 */

const assert = require('assert');
const { validateStagingIdentity } = require('../scripts/seed_staging_data.cjs');

console.log('================================================================');
console.log('EDCLIPSE SEEDER POSITIVE STAGING IDENTITY TEST BATTERY (SEC-03)');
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

// Vector 1: Missing EDCLIPSE_ENVIRONMENT
runTest('Negative 1: Missing EDCLIPSE_ENVIRONMENT fails closed', () => {
  const env = { STAGING_ALLOW_SEED: 'true' };
  const dbUrl = 'postgresql://edclipse_staging_user:pass@staging_db:5432/edclipse_staging_db';
  assert.throws(() => validateStagingIdentity(dbUrl, env), /Invalid EDCLIPSE_ENVIRONMENT/);
});

// Vector 2: Production environment marker
runTest('Negative 2: EDCLIPSE_ENVIRONMENT=production fails closed', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'production', STAGING_ALLOW_SEED: 'true' };
  const dbUrl = 'postgresql://edclipse_staging_user:pass@staging_db:5432/edclipse_staging_db';
  assert.throws(() => validateStagingIdentity(dbUrl, env), /Invalid EDCLIPSE_ENVIRONMENT/);
});

// Vector 3: Missing STAGING_ALLOW_SEED confirmation
runTest('Negative 3: Missing STAGING_ALLOW_SEED confirmation fails closed', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'staging' };
  const dbUrl = 'postgresql://edclipse_staging_user:pass@staging_db:5432/edclipse_staging_db';
  assert.throws(() => validateStagingIdentity(dbUrl, env), /Missing STAGING_ALLOW_SEED/);
});

// Vector 4: STAGING_ALLOW_SEED=false
runTest('Negative 4: STAGING_ALLOW_SEED=false fails closed', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'staging', STAGING_ALLOW_SEED: 'false' };
  const dbUrl = 'postgresql://edclipse_staging_user:pass@staging_db:5432/edclipse_staging_db';
  assert.throws(() => validateStagingIdentity(dbUrl, env), /Missing STAGING_ALLOW_SEED/);
});

// Vector 5: Missing DATABASE_URL
runTest('Negative 5: Missing DATABASE_URL fails closed', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'staging', STAGING_ALLOW_SEED: 'true' };
  assert.throws(() => validateStagingIdentity('', env), /Missing or invalid DATABASE_URL/);
});

// Vector 6: Malformed DATABASE_URL
runTest('Negative 6: Malformed DATABASE_URL fails closed', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'staging', STAGING_ALLOW_SEED: 'true' };
  assert.throws(() => validateStagingIdentity('not_a_valid_url', env), /not a valid URL/);
});

// Vector 7: Production IP in host (169.58.74.10)
runTest('Negative 7: Production IP in host is rejected', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'staging', STAGING_ALLOW_SEED: 'true' };
  const dbUrl = 'postgresql://edclipse_staging_user:pass@169.58.74.10:5432/edclipse_staging_db';
  assert.throws(() => validateStagingIdentity(dbUrl, env), /is NOT an approved staging host/);
});

// Vector 8: Arbitrary external host in host (db.edclipse.com)
runTest('Negative 8: Arbitrary external host is rejected', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'staging', STAGING_ALLOW_SEED: 'true' };
  const dbUrl = 'postgresql://edclipse_staging_user:pass@db.edclipse.com:5432/edclipse_staging_db';
  assert.throws(() => validateStagingIdentity(dbUrl, env), /is NOT an approved staging host/);
});

// Vector 9: Production DB name (edclipse_prod)
runTest('Negative 9: Production DB name is rejected even on staging_db host', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'staging', STAGING_ALLOW_SEED: 'true' };
  const dbUrl = 'postgresql://edclipse_staging_user:pass@staging_db:5432/edclipse_prod';
  assert.throws(() => validateStagingIdentity(dbUrl, env), /is NOT an approved staging database/);
});

// Vector 10: Arbitrary DB name (public, app, edclipse)
runTest('Negative 10: Unapproved DB name is rejected', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'staging', STAGING_ALLOW_SEED: 'true' };
  const dbUrl = 'postgresql://edclipse_staging_user:pass@staging_db:5432/postgres';
  assert.throws(() => validateStagingIdentity(dbUrl, env), /is NOT an approved staging database/);
});

// Vector 11: Valid staging container connection
runTest('Positive 11: Valid staging_db container URL passes validation', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'staging', STAGING_ALLOW_SEED: 'true' };
  const dbUrl = 'postgresql://edclipse_staging_user:pass@staging_db:5432/edclipse_staging_db?schema=public';
  const result = validateStagingIdentity(dbUrl, env);
  assert.strictEqual(result.hostname, 'staging_db');
  assert.strictEqual(result.dbName, 'edclipse_staging_db');
  assert.strictEqual(result.verified, true);
});

// Vector 12: Valid local tunnel connection
runTest('Positive 12: Valid 127.0.0.1 tunnel URL passes validation', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'staging', STAGING_ALLOW_SEED: 'true' };
  const dbUrl = 'postgresql://edclipse_staging_user:pass@127.0.0.1:5432/edclipse_staging_db';
  const result = validateStagingIdentity(dbUrl, env);
  assert.strictEqual(result.hostname, '127.0.0.1');
  assert.strictEqual(result.dbName, 'edclipse_staging_db');
  assert.strictEqual(result.verified, true);
});

console.log(`\nTEST RESULTS: ${passCount} Passed, ${failCount} Failed.`);
if (failCount > 0) {
  process.exit(1);
} else {
  console.log('ALL SEEDER SAFETY TESTS PASSED (100% SECURE).');
}
