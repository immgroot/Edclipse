/**
 * EDCLIPSE — ADMINISTRATIVE BOOTSTRAP TRUST & SAFETY TEST SUITE (SEC-07)
 * Tests administrative bootstrap preflight authorization, Founder approval token validation,
 * infrastructure attestation for localhost tunnels, live destination checks,
 * idempotency on valid existing markers, and strict refusal of malformed/non-staging markers
 * with ZERO silent repair.
 *
 * Governance: Master Rules 17 & 18 (Founder Directive 77).
 */

const assert = require('assert');
const {
  validateBootstrapPreflight,
  validateCanonicalMarker,
  APPROVED_STAGING_HOSTS,
  APPROVED_STAGING_DB_NAMES
} = require('../scripts/init_staging_db_marker.cjs');

console.log('================================================================');
console.log('EDCLIPSE BOOTSTRAP TRUST & SAFETY TEST BATTERY (SEC-07)');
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

// -----------------------------------------------------------------------------
// PART 1: Preflight Authorization & SEC-07 Attestation Vectors
// -----------------------------------------------------------------------------

// Vector 1: Missing EDCLIPSE_ENVIRONMENT
runTest('Vector 1 (Neg): Missing EDCLIPSE_ENVIRONMENT fails closed', () => {
  const env = { STAGING_ALLOW_MARKER_INIT: 'true', FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH: 'DIRECTIVE_77_APPROVED' };
  const dbUrl = 'postgresql://user:pass@staging_db:5432/edclipse_staging_db';
  assert.throws(() => validateBootstrapPreflight(dbUrl, env), /Invalid EDCLIPSE_ENVIRONMENT/);
});

// Vector 2: Missing STAGING_ALLOW_MARKER_INIT
runTest('Vector 2 (Neg): Missing STAGING_ALLOW_MARKER_INIT fails closed', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'staging', FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH: 'DIRECTIVE_77_APPROVED' };
  const dbUrl = 'postgresql://user:pass@staging_db:5432/edclipse_staging_db';
  assert.throws(() => validateBootstrapPreflight(dbUrl, env), /Missing STAGING_ALLOW_MARKER_INIT/);
});

// Vector 3: Missing Founder approval token (Master Rule 18 Invariant)
runTest('Vector 3 (Neg): Missing Founder approval token fails closed (SEC-07)', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'staging', STAGING_ALLOW_MARKER_INIT: 'true' };
  const dbUrl = 'postgresql://user:pass@staging_db:5432/edclipse_staging_db';
  assert.throws(() => validateBootstrapPreflight(dbUrl, env), /Founder bootstrap approval token missing or invalid/);
});

// Vector 4: Invalid Founder approval token
runTest('Vector 4 (Neg): Invalid Founder approval token fails closed (SEC-07)', () => {
  const env = {
    EDCLIPSE_ENVIRONMENT: 'staging',
    STAGING_ALLOW_MARKER_INIT: 'true',
    FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH: 'INVALID_TOKEN_UNAUTHORIZED'
  };
  const dbUrl = 'postgresql://user:pass@staging_db:5432/edclipse_staging_db';
  assert.throws(() => validateBootstrapPreflight(dbUrl, env), /Founder bootstrap approval token missing or invalid/);
});

// Vector 5: Localhost tunnel without infrastructure attestation token (SEC-07)
runTest('Vector 5 (Neg): Localhost tunnel without attestation token fails closed (SEC-07)', () => {
  const env = {
    EDCLIPSE_ENVIRONMENT: 'staging',
    STAGING_ALLOW_MARKER_INIT: 'true',
    FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH: 'DIRECTIVE_77_APPROVED'
  };
  const dbUrl = 'postgresql://user:pass@localhost:5432/edclipse_staging_db';
  assert.throws(() => validateBootstrapPreflight(dbUrl, env), /Localhost tunnel access \('localhost'\) is NOT permitted/);
});

// Vector 6: 127.0.0.1 tunnel with insufficient length attestation token (<32 chars)
runTest('Vector 6 (Neg): 127.0.0.1 tunnel with short attestation token fails closed (SEC-07)', () => {
  const env = {
    EDCLIPSE_ENVIRONMENT: 'staging',
    STAGING_ALLOW_MARKER_INIT: 'true',
    FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH: 'DIRECTIVE_77_APPROVED',
    STAGING_INFRASTRUCTURE_ATTESTATION_TOKEN: 'short_token'
  };
  const dbUrl = 'postgresql://user:pass@127.0.0.1:5432/edclipse_staging_db';
  assert.throws(() => validateBootstrapPreflight(dbUrl, env), /Localhost tunnel access \('127.0.0.1'\) is NOT permitted/);
});

// Vector 7: Production host IP in URL is rejected
runTest('Vector 7 (Neg): Production IP 169.58.74.10 in URL is rejected', () => {
  const env = {
    EDCLIPSE_ENVIRONMENT: 'staging',
    STAGING_ALLOW_MARKER_INIT: 'true',
    FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH: 'DIRECTIVE_77_APPROVED'
  };
  const dbUrl = 'postgresql://user:pass@169.58.74.10:5432/edclipse_staging_db';
  assert.throws(() => validateBootstrapPreflight(dbUrl, env), /is NOT an approved staging host/);
});

// Vector 8: Production database name in URL is rejected
runTest('Vector 8 (Neg): Production database name edclipse_prod is rejected', () => {
  const env = {
    EDCLIPSE_ENVIRONMENT: 'staging',
    STAGING_ALLOW_MARKER_INIT: 'true',
    FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH: 'DIRECTIVE_77_APPROVED'
  };
  const dbUrl = 'postgresql://user:pass@staging_db:5432/edclipse_prod';
  assert.throws(() => validateBootstrapPreflight(dbUrl, env), /is NOT an approved staging database/);
});

// Vector 9: Valid staging_db container preflight passes
runTest('Vector 9 (Pos): Valid container preflight passes with Founder token', () => {
  const env = {
    EDCLIPSE_ENVIRONMENT: 'staging',
    STAGING_ALLOW_MARKER_INIT: 'true',
    FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH: 'DIRECTIVE_77_APPROVED'
  };
  const dbUrl = 'postgresql://user:pass@staging_db:5432/edclipse_staging_db';
  const res = validateBootstrapPreflight(dbUrl, env);
  assert.strictEqual(res.hostname, 'staging_db');
  assert.strictEqual(res.dbName, 'edclipse_staging_db');
  assert.strictEqual(res.verified, true);
});

// Vector 10: Valid localhost tunnel passes WITH valid 32+ char attestation token
runTest('Vector 10 (Pos): Localhost tunnel passes with authentic attestation token', () => {
  const env = {
    EDCLIPSE_ENVIRONMENT: 'staging',
    STAGING_ALLOW_MARKER_INIT: 'true',
    FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH: 'DIRECTIVE_77_APPROVED',
    STAGING_INFRASTRUCTURE_ATTESTATION_TOKEN: 'STAGING_ATTESTATION_TOKEN_HEX_64_CHARACTERS_AUTHENTIC_2026'
  };
  const dbUrl = 'postgresql://user:pass@localhost:5432/edclipse_staging_db';
  const res = validateBootstrapPreflight(dbUrl, env);
  assert.strictEqual(res.hostname, 'localhost');
  assert.strictEqual(res.verified, true);
});

// -----------------------------------------------------------------------------
// PART 2: Canonical Marker Consistency & No Silent Repair (Part B)
// -----------------------------------------------------------------------------

// Vector 11: Existing valid canonical marker passes idempotently
runTest('Vector 11 (Pos): Existing valid canonical marker is idempotent (Part B)', () => {
  const rows = [
    { marker_key: 'system_environment', environment: 'staging', database_name: 'edclipse_staging_db' }
  ];
  const res = validateCanonicalMarker(rows, 'edclipse_staging_db');
  assert.strictEqual(res.verified, true);
  assert.strictEqual(res.environment, 'staging');
  assert.strictEqual(res.databaseName, 'edclipse_staging_db');
});

// Vector 12: Existing non-staging marker fails closed (Zero Silent Repair)
runTest('Vector 12 (Neg): Existing non-staging marker fails closed without repair (Part B)', () => {
  const rows = [
    { marker_key: 'system_environment', environment: 'production', database_name: 'edclipse_staging_db' }
  ];
  assert.throws(
    () => validateCanonicalMarker(rows, 'edclipse_staging_db'),
    /Contradictory or non-staging environment marker detected: 'production'/
  );
});

// Vector 13: Existing marker with database name mismatch fails closed
runTest('Vector 13 (Neg): Existing marker with mismatched DB name fails closed without repair', () => {
  const rows = [
    { marker_key: 'system_environment', environment: 'staging', database_name: 'edclipse_staging_db' }
  ];
  assert.throws(
    () => validateCanonicalMarker(rows, 'edclipse_staging_test'),
    /Database name mismatch! Marker records 'edclipse_staging_db', but active database is 'edclipse_staging_test'/
  );
});

// Vector 14: Existing marker lacking database_name attribute fails closed
runTest('Vector 14 (Neg): Marker lacking database_name attribute fails closed', () => {
  const rows = [
    { marker_key: 'system_environment', environment: 'staging' }
  ];
  assert.throws(
    () => validateCanonicalMarker(rows, 'edclipse_staging_db'),
    /Canonical marker lacks 'database_name' attribute/
  );
});

// Vector 15: Existing empty marker table fails closed
runTest('Vector 15 (Neg): Empty marker table fails closed without silent creation', () => {
  assert.throws(
    () => validateCanonicalMarker([], 'edclipse_staging_db'),
    /Environment marker table '_edclipse_environment_marker' is EMPTY!/
  );
});

console.log('\n----------------------------------------------------------------');
console.log(`TEST RESULTS: ${passCount} Passed, ${failCount} Failed.`);
if (failCount > 0) {
  console.error('CRITICAL: Bootstrap safety test failures detected!');
  process.exit(1);
} else {
  console.log('ALL BOOTSTRAP TRUST & SAFETY TESTS PASSED (100% SECURE).');
}
