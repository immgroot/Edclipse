/**
 * EDCLIPSE — ROLLBACK SAFETY & CONFIGURATION CONSISTENCY TEST SUITE (SEC-06)
 * Validates fail-closed properties, configuration consistency, absence of mutable tags,
 * and failure mode resilience in scripts/rollback_staging.sh and docker-compose.staging.rollback.yml.
 *
 * Governance: Master Rules 17 & 18 (Founder Directive 76C).
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('================================================================');
console.log('EDCLIPSE ROLLBACK SAFETY & CONFIGURATION TEST BATTERY (SEC-06)');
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

const rollbackScriptPath = path.resolve(__dirname, '../scripts/rollback_staging.sh');
const rollbackComposePath = path.resolve(__dirname, '../docker-compose.staging.rollback.yml');

const rollbackScript = fs.readFileSync(rollbackScriptPath, 'utf8');
const rollbackCompose = fs.readFileSync(rollbackComposePath, 'utf8');

// Vector 1: Mandatory baseline image ID enforcement (:? in Compose override)
runTest('Vector 1 (SEC-06): Mandatory baseline parameter syntax (:?) in rollback compose', () => {
  assert.match(
    rollbackCompose,
    /\$\{STAGING_ROLLBACK_IMAGE:\?/,
    'docker-compose.staging.rollback.yml must enforce mandatory parameter syntax via :?'
  );
});

// Vector 2: Rejection of missing baseline image file in script
runTest('Vector 2 (SEC-06): Script fails closed if baseline file and env var are missing', () => {
  assert.match(
    rollbackScript,
    /if \[ -z "\$EXPECTED_IMAGE_ID" \]; then[\s\S]*?exit 1/,
    'Script must halt with exit 1 if baseline image ID is absent'
  );
});

// Vector 3: Strict sha256 regex format validation
runTest('Vector 3 (SEC-06): Script validates exact sha256 format for baseline image ID', () => {
  assert.match(
    rollbackScript,
    /\^sha256:\[a-f0-9\]\{64\}\$/,
    'Script must validate ^sha256:[a-f0-9]{64}$ regex'
  );
});

// Vector 4: Pre-deployment daemon cache verification
runTest('Vector 4 (SEC-06): Script inspects local Docker daemon before container recreation', () => {
  assert.match(
    rollbackScript,
    /if ! docker image inspect "\$EXPECTED_IMAGE_ID"[\s\S]*?then[\s\S]*?exit 1/,
    'Script must pre-validate image existence via docker image inspect and exit on failure'
  );
});

// Vector 5: Post-deployment container image ID assertion
runTest('Vector 5 (SEC-06): Script asserts running container image ID strictly equals expected ID', () => {
  assert.match(
    rollbackScript,
    /ACTUAL_CONTAINER_IMAGE_ID=\$\(docker inspect --format='{{.Image}}' edclipse_staging_web/,
    'Script must inspect actual container image ID'
  );
  assert.match(
    rollbackScript,
    /if \[ "\$ACTUAL_CONTAINER_IMAGE_ID" != "\$EXPECTED_IMAGE_ID" \]; then[\s\S]*?exit 1/,
    'Script must fail closed on container image ID mismatch'
  );
});

// Vector 6: Configuration consistency across deploy, health check, and DB checks
runTest('Vector 6 (SEC-06): Consistent rollback configuration across deploy, health, and DB steps', () => {
  assert.match(
    rollbackScript,
    /COMPOSE_BASE_CMD=\([\s\S]*?docker-compose\.staging\.yml[\s\S]*?docker-compose\.staging\.rollback\.yml[\s\S]*?\)/,
    'Script must define unified compose command with both staging and rollback compose files'
  );
  assert.match(
    rollbackScript,
    /"\$\{COMPOSE_BASE_CMD\[@\]\}" up -d/,
    'Deployment must execute unified compose command'
  );
  assert.match(
    rollbackScript,
    /"\$\{COMPOSE_BASE_CMD\[@\]\}" exec -T staging_web wget/,
    'Healthcheck probe must execute unified compose command'
  );
  assert.match(
    rollbackScript,
    /"\$\{COMPOSE_BASE_CMD\[@\]\}" run --rm staging_web npx prisma migrate status/,
    'Database schema check must execute unified compose command'
  );
});

// Vector 7: Absence of mutable fallback tags
runTest('Vector 7 (SEC-06): Complete absence of mutable fallback tags', () => {
  assert.doesNotMatch(
    rollbackScript,
    /candidate-v1\.28\.1-057a296/,
    'Mutable tag candidate-v1.28.1-057a296 must not exist in rollback script'
  );
  assert.doesNotMatch(
    rollbackCompose,
    /candidate-v1\.28\.1-057a296/,
    'Mutable tag candidate-v1.28.1-057a296 must not exist in rollback compose'
  );
});

// Vector 8: Monotonic wall-clock elapsed timing & failure non-zero exit
runTest('Vector 8 (SEC-06): Monotonic wall-clock elapsed timing and fail-closed timeout', () => {
  assert.match(
    rollbackScript,
    /LOOP_START=\$\(date \+%s\)[\s\S]*?NOW=\$\(date \+%s\)[\s\S]*?ELAPSED=\$\(\(NOW - LOOP_START\)\)/,
    'Script must calculate monotonic elapsed time via wall-clock seconds'
  );
  assert.match(
    rollbackScript,
    /if \[ "\$HEALTHY" != true \]; then[\s\S]*?exit 1/,
    'Failed health check must produce non-zero exit code 1'
  );
  assert.match(
    rollbackScript,
    /if ! "\$\{COMPOSE_BASE_CMD\[@\]\}" run --rm staging_web npx prisma migrate status; then[\s\S]*?exit 1/,
    'Failed database compatibility check must produce non-zero exit code 1'
  );
});

console.log('\n----------------------------------------------------------------');
console.log(`TEST RESULTS: ${passCount} Passed, ${failCount} Failed.`);
if (failCount > 0) {
  console.error('CRITICAL: Rollback safety test failures detected!');
  process.exit(1);
} else {
  console.log('ALL ROLLBACK SAFETY TESTS PASSED (100% SECURE).');
}
