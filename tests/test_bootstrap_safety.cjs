/**
 * EDCLIPSE — ADMINISTRATIVE BOOTSTRAP TRUST & SAFETY TEST SUITE (SEC-07)
 * Tests administrative bootstrap preflight authorization, Founder approval token validation,
 * infrastructure attestation for localhost tunnels, live destination checks,
 * idempotency on valid existing markers, and strict refusal of malformed/non-staging markers
 * with ZERO silent repair.
 *
 * Governance: Master Rules 17 & 18 (Founder Directives 77 & 78G.3).
 */

const assert = require('assert');
const {
  validateBootstrapPreflight,
  validateCanonicalMarker,
  APPROVED_STAGING_HOSTS,
  APPROVED_STAGING_DB_NAMES
} = require('../scripts/init_staging_db_marker.cjs');
const {
  validateBaselinePreflight
} = require('../scripts/init_staging_baseline.cjs');

console.log('================================================================');
console.log('EDCLIPSE BOOTSTRAP TRUST & SAFETY TEST BATTERY (SEC-07 & 78G.3)');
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
// PART 1: Preflight Authorization & SEC-07 Attestation Vectors (Marker Bootstrap)
// -----------------------------------------------------------------------------

// Vector 1: Missing EDCLIPSE_ENVIRONMENT
runTest('Vector 1 (Neg): Missing EDCLIPSE_ENVIRONMENT fails closed', () => {
  const env = { STAGING_ALLOW_MARKER_INIT: 'true', FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH: 'DIRECTIVE_77_APPROVED' };
  const dbUrl = 'postgresql://user:pass@staging_db:5432/edclipse_staging_db';
  assert.throws(() => validateBootstrapPreflight(dbUrl, env), /Invalid EDCLIPSE_ENVIRONMENT/);
});

// Vector 2a: Missing STAGING_ALLOW_MARKER_INIT
runTest('Vector 2a (Neg): Missing STAGING_ALLOW_MARKER_INIT fails closed', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'staging', FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH: 'DIRECTIVE_77_APPROVED' };
  const dbUrl = 'postgresql://user:pass@staging_db:5432/edclipse_staging_db';
  assert.throws(() => validateBootstrapPreflight(dbUrl, env), /Missing STAGING_ALLOW_MARKER_INIT/);
});

// Vector 2b: STAGING_ALLOW_MARKER_INIT != true fails closed
runTest('Vector 2b (Neg): STAGING_ALLOW_MARKER_INIT=false fails closed', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'staging', STAGING_ALLOW_MARKER_INIT: 'false', FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH: 'DIRECTIVE_77_APPROVED' };
  const dbUrl = 'postgresql://user:pass@staging_db:5432/edclipse_staging_db';
  assert.throws(() => validateBootstrapPreflight(dbUrl, env), /Missing STAGING_ALLOW_MARKER_INIT/);
});

// Vector 3: Missing Founder approval token (Master Rule 18 Invariant)
runTest('Vector 3 (Neg): Missing Founder approval token fails closed (SEC-07)', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'staging', STAGING_ALLOW_MARKER_INIT: 'true' };
  const dbUrl = 'postgresql://user:pass@staging_db:5432/edclipse_staging_db';
  assert.throws(() => validateBootstrapPreflight(dbUrl, env), /Founder bootstrap approval token missing or invalid/);
});

// Vector 4a: Invalid Founder approval token string
runTest('Vector 4a (Neg): Invalid Founder approval token fails closed (SEC-07)', () => {
  const env = {
    EDCLIPSE_ENVIRONMENT: 'staging',
    STAGING_ALLOW_MARKER_INIT: 'true',
    FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH: 'INVALID_TOKEN_UNAUTHORIZED'
  };
  const dbUrl = 'postgresql://user:pass@staging_db:5432/edclipse_staging_db';
  assert.throws(() => validateBootstrapPreflight(dbUrl, env), /Founder bootstrap approval token missing or invalid/);
});

// Vector 4b: Generic boolean string 'true' rejected as token
runTest('Vector 4b (Neg): Generic boolean string "true" rejected as Founder token (SEC-07)', () => {
  const env = {
    EDCLIPSE_ENVIRONMENT: 'staging',
    STAGING_ALLOW_MARKER_INIT: 'true',
    FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH: 'true'
  };
  const dbUrl = 'postgresql://user:pass@staging_db:5432/edclipse_staging_db';
  assert.throws(() => validateBootstrapPreflight(dbUrl, env), /Founder bootstrap approval token missing or invalid/);
});

// Vector 4c: Deprecated legacy variable STAGING_FOUNDER_BOOTSTRAP_APPROVED alone fails closed
runTest('Vector 4c (Neg): Deprecated STAGING_FOUNDER_BOOTSTRAP_APPROVED rejected without token', () => {
  const env = {
    EDCLIPSE_ENVIRONMENT: 'staging',
    STAGING_ALLOW_MARKER_INIT: 'true',
    STAGING_FOUNDER_BOOTSTRAP_APPROVED: 'DIRECTIVE_77_APPROVED'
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

// -----------------------------------------------------------------------------
// PART 3: Phase 0 Baseline Preflight Authorization Vectors (Directive 78G.3)
// -----------------------------------------------------------------------------

// Vector 16: Baseline preflight rejects missing EDCLIPSE_ENVIRONMENT
runTest('Vector 16 (Neg): Baseline preflight rejects missing EDCLIPSE_ENVIRONMENT', () => {
  const env = { FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH: 'DIRECTIVE_77_APPROVED', DATABASE_URL: 'postgresql://u:p@staging_db:5432/edclipse_staging_db' };
  assert.throws(() => validateBaselinePreflight(env), /EDCLIPSE_ENVIRONMENT must be 'staging'/);
});

// Vector 17: Baseline preflight rejects missing Founder token
runTest('Vector 17 (Neg): Baseline preflight rejects missing Founder token', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'staging', DATABASE_URL: 'postgresql://u:p@staging_db:5432/edclipse_staging_db' };
  assert.throws(() => validateBaselinePreflight(env), /Founder authorization missing or invalid/);
});

// Vector 18: Baseline preflight rejects invalid Founder token
runTest('Vector 18 (Neg): Baseline preflight rejects invalid Founder token', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'staging', FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH: 'UNAUTHORIZED_TOKEN', DATABASE_URL: 'postgresql://u:p@staging_db:5432/edclipse_staging_db' };
  assert.throws(() => validateBaselinePreflight(env), /Founder authorization missing or invalid/);
});

// Vector 19: Baseline preflight rejects boolean "true" as Founder token
runTest('Vector 19 (Neg): Baseline preflight rejects boolean "true" as token', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'staging', FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH: 'true', DATABASE_URL: 'postgresql://u:p@staging_db:5432/edclipse_staging_db' };
  assert.throws(() => validateBaselinePreflight(env), /Founder authorization missing or invalid/);
});

// Vector 20: Baseline preflight rejects missing database URL
runTest('Vector 20 (Neg): Baseline preflight rejects missing database URL', () => {
  const env = { EDCLIPSE_ENVIRONMENT: 'staging', FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH: 'DIRECTIVE_77_APPROVED' };
  assert.throws(() => validateBaselinePreflight(env), /ADMIN_DATABASE_URL or DATABASE_URL is required/);
});

// Vector 21: Baseline preflight passes with exact Founder token and admin URL
runTest('Vector 21 (Pos): Baseline preflight passes with exact Founder token', () => {
  const env = {
    EDCLIPSE_ENVIRONMENT: 'staging',
    FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH: 'DIRECTIVE_77_APPROVED',
    ADMIN_DATABASE_URL: 'postgresql://postgres:pass@staging_db:5432/edclipse_staging_db'
  };
  const res = validateBaselinePreflight(env);
  assert.strictEqual(res.verified, true);
  assert.strictEqual(res.adminUrl, 'postgresql://postgres:pass@staging_db:5432/edclipse_staging_db');
});

console.log('\n----------------------------------------------------------------');
console.log(`TEST RESULTS: ${passCount} Passed, ${failCount} Failed.`);
if (failCount > 0) {
  console.error('CRITICAL: Bootstrap safety test failures detected!');
  process.exit(1);
} else {
  console.log('ALL BOOTSTRAP TRUST & SAFETY TESTS PASSED (100% SECURE).');
}
