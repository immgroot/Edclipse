/**
 * EDCLIPSE PHASE 4.2 — STAGE 2 ACTIVATION CREDENTIAL VALIDATION REGRESSION BATTERY
 * Directive 56A Fail-Closed Validation Remediation Test Suite
 *
 * Verifies:
 * 1. Normal success for single-channel (webhook only, email only) and dual-channel.
 * 2. Strict rejection of invalid destinations (embedded creds, HTTP, SSRF, invalid email/key).
 * 3. Strict fail-closed rejection of unexpected Node exceptions and missing modules.
 * 4. Strict requirement for the explicit VALID_DESTINATIONS: marker.
 * 5. Rejection of marker when both channels are false.
 * 6. Zero secret leakage across all diagnostic outputs.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawnSync } = require('child_process');

let passCount = 0;
let failCount = 0;

function assert(desc, condition, details = '') {
  if (condition) {
    console.log(`  [PASS] ${desc}`);
    passCount++;
  } else {
    console.error(`  [FAIL] ${desc} ${details ? '(' + details + ')' : ''}`);
    failCount++;
  }
}

function assertEqual(desc, actual, expected) {
  assert(desc, actual === expected, `expected: '${expected}', got: '${actual}'`);
}

function assertContains(desc, str, substr) {
  assert(desc, typeof str === 'string' && str.includes(substr), `expected to contain '${substr}', got: '${str}'`);
}

function assertNotContains(desc, str, substr) {
  assert(desc, typeof str === 'string' && !str.includes(substr), `expected NOT to contain '${substr}', got: '${str}'`);
}

const REPO_ROOT = path.resolve(__dirname, '..');
const DISPATCHER_SCRIPT = path.join(REPO_ROOT, 'scripts', 'dlq_alert_dispatcher.cjs');
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'edclipse_val_test_'));

function runValidationSnippet(envContent, customDispatcher = DISPATCHER_SCRIPT) {
  const envFile = path.join(tempDir, `test_env_${Date.now()}_${Math.random().toString(36).slice(2)}.env`);
  fs.writeFileSync(envFile, envContent, { mode: 0o600 });

  const nodeCode = `
    const fs = require('fs');
    const path = require('path');
    const dispatcherPath = path.resolve(process.env.DISPATCHER_SCRIPT);
    const { validateDestinationUrl, validateEmailRecipient, validateEmailApiKey } = require(dispatcherPath);

    try {
      const envPath = path.resolve(process.env.ENV_FILE);
      const content = fs.readFileSync(envPath, 'utf-8');
      const lines = content.split('\\n');
      let webhook = '', emailKey = '', emailTo = '';
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        if (line.startsWith('DLQ_ALERT_WEBHOOK_URL=')) webhook = line.slice(22).trim().replace(/^['\\"]|['\\"]$/g, '');
        if (line.startsWith('DLQ_ALERT_EMAIL_API_KEY=')) emailKey = line.slice(24).trim().replace(/^['\\"]|['\\"]$/g, '');
        if (line.startsWith('DLQ_ALERT_EMAIL_TO=')) emailTo = line.slice(19).trim().replace(/^['\\"]|['\\"]$/g, '');
      }

      let hasWebhook = false;
      let hasEmail = false;

      if (webhook) {
        const v = validateDestinationUrl(webhook);
        if (!v.valid) {
          console.error('DESTINATION_ERROR: Webhook URL validation failed: ' + v.error);
          process.exit(10);
        }
        hasWebhook = true;
      }

      if (emailKey || emailTo) {
        const vKey = validateEmailApiKey(emailKey);
        if (!vKey.valid) {
          console.error('DESTINATION_ERROR: Email API key validation failed: ' + vKey.error);
          process.exit(11);
        }
        const vTo = validateEmailRecipient(emailTo);
        if (!vTo.valid) {
          console.error('DESTINATION_ERROR: Email recipient validation failed: ' + vTo.error);
          process.exit(12);
        }
        hasEmail = true;
      }

      if (!hasWebhook && !hasEmail) {
        console.error('DESTINATION_ERROR: No outbound notification channels configured');
        process.exit(13);
      }

      console.log('VALID_DESTINATIONS: webhook=' + hasWebhook + ' email=' + hasEmail);
    } catch (err) {
      console.error('DESTINATION_ERROR: Unexpected validation exception: ' + (err && err.name ? err.name : 'Error'));
      process.exit(14);
    }
  `;

  const res = spawnSync(process.execPath, ['-e', nodeCode], {
    env: {
      ...process.env,
      DISPATCHER_SCRIPT: customDispatcher,
      ENV_FILE: envFile
    },
    encoding: 'utf-8'
  });

  return {
    status: res.status,
    stdout: res.stdout || '',
    stderr: res.stderr || '',
    combined: (res.stdout || '') + (res.stderr || '')
  };
}

/**
 * Simulates the exact bash interpretation logic from scripts/activate_dlq_watchdog_stage2.sh
 */
function simulateBashGate(output, exitCode) {
  const STRUCTURED_CHECK_EXIT = exitCode;
  const STRUCTURED_CHECK_OUTPUT = output;

  if (STRUCTURED_CHECK_EXIT !== 0) {
    if (STRUCTURED_CHECK_OUTPUT.includes('DESTINATION_ERROR:')) {
      const line = STRUCTURED_CHECK_OUTPUT.split('\n').find(l => l.includes('DESTINATION_ERROR:'));
      return { pass: false, exitCode: 1, error: line.trim() };
    } else {
      let diag = '';
      if (STRUCTURED_CHECK_OUTPUT.includes('Cannot find module')) {
        diag = 'Dispatcher script or required dependency missing.';
      }
      return { pass: false, exitCode: 1, error: `Structured credential validation failed with exit code ${STRUCTURED_CHECK_EXIT}. ${diag}` };
    }
  }

  const lines = STRUCTURED_CHECK_OUTPUT.split('\n');
  const markerLine = lines.find(l => l.startsWith('VALID_DESTINATIONS:'));
  if (!markerLine) {
    return { pass: false, exitCode: 1, error: 'Structured credential validation succeeded without emitting required VALID_DESTINATIONS marker!' };
  }

  let hasWebhook = false;
  let hasEmail = false;
  if (markerLine.includes('webhook=true')) hasWebhook = true;
  if (markerLine.includes('email=true')) hasEmail = true;

  if (!hasWebhook && !hasEmail) {
    return { pass: false, exitCode: 1, error: 'Structured credential validation completed without any active outbound destinations!' };
  }

  return {
    pass: true,
    exitCode: 0,
    hasWebhook,
    hasEmail,
    message: `Structured destinations validated: Webhook=${hasWebhook}, Email=${hasEmail}.`
  };
}

console.log('==============================================================================');
console.log('EDCLIPSE PHASE 4.2 — STAGE 2 ACTIVATION VALIDATION REGRESSION BATTERY (56A)');
console.log('==============================================================================');

// --- Section 1: Normal Success Scenarios ---
console.log('\n--- Section 1: Normal Destination Success Scenarios ---');

{
  // 1.1 Webhook only
  const env = 'DLQ_ALERT_WEBHOOK_URL=https://discord.com/api/webhooks/12345/abcdef\n';
  const res = runValidationSnippet(env);
  assertEqual('1.1: Webhook-only snippet exits 0', res.status, 0);
  assertContains('1.1: Webhook-only snippet emits VALID_DESTINATIONS', res.stdout, 'VALID_DESTINATIONS: webhook=true email=false');
  const gate = simulateBashGate(res.combined, res.status);
  assertEqual('1.1: Bash gate passes for webhook-only', gate.pass, true);
  assertEqual('1.1: Webhook channel detected as true', gate.hasWebhook, true);
  assertEqual('1.1: Email channel detected as false', gate.hasEmail, false);
}

{
  // 1.2 Email only
  const env = 'DLQ_ALERT_EMAIL_API_KEY=re_1234567890abcdef\nDLQ_ALERT_EMAIL_TO=alerts@edclipse.com\n';
  const res = runValidationSnippet(env);
  assertEqual('1.2: Email-only snippet exits 0', res.status, 0);
  assertContains('1.2: Email-only snippet emits VALID_DESTINATIONS', res.stdout, 'VALID_DESTINATIONS: webhook=false email=true');
  const gate = simulateBashGate(res.combined, res.status);
  assertEqual('1.2: Bash gate passes for email-only', gate.pass, true);
  assertEqual('1.2: Webhook channel detected as false', gate.hasWebhook, false);
  assertEqual('1.2: Email channel detected as true', gate.hasEmail, true);
}

{
  // 1.3 Dual channels (both webhook and email)
  const env = 'DLQ_ALERT_WEBHOOK_URL=https://discord.com/api/webhooks/12345/abcdef\nDLQ_ALERT_EMAIL_API_KEY=re_1234567890abcdef\nDLQ_ALERT_EMAIL_TO=alerts@edclipse.com\n';
  const res = runValidationSnippet(env);
  assertEqual('1.3: Dual-channel snippet exits 0', res.status, 0);
  assertContains('1.3: Dual-channel snippet emits VALID_DESTINATIONS', res.stdout, 'VALID_DESTINATIONS: webhook=true email=true');
  const gate = simulateBashGate(res.combined, res.status);
  assertEqual('1.3: Bash gate passes for dual channels', gate.pass, true);
  assertEqual('1.3: Webhook channel detected as true', gate.hasWebhook, true);
  assertEqual('1.3: Email channel detected as true', gate.hasEmail, true);
}

{
  // 1.4 Quoted values in env file
  const env = 'DLQ_ALERT_WEBHOOK_URL="https://discord.com/api/webhooks/12345/abcdef"\nDLQ_ALERT_EMAIL_API_KEY=\'re_1234567890abcdef\'\nDLQ_ALERT_EMAIL_TO="alerts@edclipse.com"\n';
  const res = runValidationSnippet(env);
  assertEqual('1.4: Quoted env values exit 0', res.status, 0);
  const gate = simulateBashGate(res.combined, res.status);
  assertEqual('1.4: Bash gate passes for quoted env values', gate.pass, true);
}

{
  // 1.5 Comments and empty lines
  const env = '# Comment line\n\nDLQ_ALERT_WEBHOOK_URL=https://discord.com/api/webhooks/12345/abcdef\n\n# Another comment\n';
  const res = runValidationSnippet(env);
  assertEqual('1.5: Env with comments and blanks exits 0', res.status, 0);
  const gate = simulateBashGate(res.combined, res.status);
  assertEqual('1.5: Bash gate passes for env with comments', gate.pass, true);
}

// --- Section 2: Invalid Destination Rejection ---
console.log('\n--- Section 2: Invalid Destination Rejection (Fail-Closed) ---');

{
  // 2.1 Embedded credentials in webhook URL
  const secretPass = 'supersecretpass123';
  const env = `DLQ_ALERT_WEBHOOK_URL=https://admin:${secretPass}@discord.com/api/webhooks/123/abc\n`;
  const res = runValidationSnippet(env);
  assertEqual('2.1: Embedded credentials exits 10', res.status, 10);
  assertContains('2.1: Reports embedded credentials error', res.stderr, 'Embedded credentials in destination URL are prohibited');
  const gate = simulateBashGate(res.combined, res.status);
  assertEqual('2.1: Bash gate rejects embedded credentials', gate.pass, false);
  assertNotContains('2.1: Secret password is not exposed in error output', gate.error, secretPass);
}

{
  // 2.2 Plain HTTP protocol
  const env = 'DLQ_ALERT_WEBHOOK_URL=http://discord.com/api/webhooks/123/abc\n';
  const res = runValidationSnippet(env);
  assertEqual('2.2: Plain HTTP exits 10', res.status, 10);
  assertContains('2.2: Reports HTTPS requirement', res.stderr, 'must use HTTPS');
  const gate = simulateBashGate(res.combined, res.status);
  assertEqual('2.2: Bash gate rejects plain HTTP', gate.pass, false);
}

{
  // 2.3 Cloud metadata SSRF
  const env = 'DLQ_ALERT_WEBHOOK_URL=https://169.254.169.254/latest/meta-data\n';
  const res = runValidationSnippet(env);
  assertEqual('2.3: Cloud metadata SSRF exits 10', res.status, 10);
  assertContains('2.3: Reports SSRF rejection', res.stderr, 'Unsafe or internal destination hostname');
  const gate = simulateBashGate(res.combined, res.status);
  assertEqual('2.3: Bash gate rejects SSRF metadata', gate.pass, false);
}

{
  // 2.4 Loopback SSRF
  const env = 'DLQ_ALERT_WEBHOOK_URL=https://127.0.0.1:8080/alerts\n';
  const res = runValidationSnippet(env);
  assertEqual('2.4: Loopback SSRF exits 10', res.status, 10);
  assertContains('2.4: Reports Loopback rejection', res.stderr, 'Unsafe or internal destination hostname');
  const gate = simulateBashGate(res.combined, res.status);
  assertEqual('2.4: Bash gate rejects SSRF loopback', gate.pass, false);
}

{
  // 2.5 Malformed URL
  const env = 'DLQ_ALERT_WEBHOOK_URL=not-a-valid-url\n';
  const res = runValidationSnippet(env);
  assertEqual('2.5: Malformed URL exits 10', res.status, 10);
  assertContains('2.5: Reports malformed URL error', res.stderr, 'Malformed URL');
  const gate = simulateBashGate(res.combined, res.status);
  assertEqual('2.5: Bash gate rejects malformed URL', gate.pass, false);
}

{
  // 2.6 Email API key too short
  const env = 'DLQ_ALERT_EMAIL_API_KEY=re_123\nDLQ_ALERT_EMAIL_TO=alerts@edclipse.com\n';
  const res = runValidationSnippet(env);
  assertEqual('2.6: Short API key exits 11', res.status, 11);
  assertContains('2.6: Reports API key too short', res.stderr, 'API key is too short');
  const gate = simulateBashGate(res.combined, res.status);
  assertEqual('2.6: Bash gate rejects short API key', gate.pass, false);
}

{
  // 2.7 Email API key with invalid whitespace
  const env = 'DLQ_ALERT_EMAIL_API_KEY=re_12345 67890abcdef\nDLQ_ALERT_EMAIL_TO=alerts@edclipse.com\n';
  const res = runValidationSnippet(env);
  assertEqual('2.7: Whitespace in API key exits 11', res.status, 11);
  assertContains('2.7: Reports whitespace in API key', res.stderr, 'API key contains invalid whitespace');
  const gate = simulateBashGate(res.combined, res.status);
  assertEqual('2.7: Bash gate rejects whitespace in API key', gate.pass, false);
}

{
  // 2.8 Invalid email recipient format
  const env = 'DLQ_ALERT_EMAIL_API_KEY=re_1234567890abcdef\nDLQ_ALERT_EMAIL_TO=invalid-email-address\n';
  const res = runValidationSnippet(env);
  assertEqual('2.8: Invalid email format exits 12', res.status, 12);
  assertContains('2.8: Reports invalid email format', res.stderr, 'Email recipient validation failed');
  const gate = simulateBashGate(res.combined, res.status);
  assertEqual('2.8: Bash gate rejects invalid email recipient', gate.pass, false);
}

{
  // 2.9 Empty email recipient
  const env = 'DLQ_ALERT_EMAIL_API_KEY=re_1234567890abcdef\nDLQ_ALERT_EMAIL_TO=\n';
  const res = runValidationSnippet(env);
  assertEqual('2.9: Empty recipient exits 12', res.status, 12);
  assertContains('2.9: Reports empty recipient error', res.stderr, 'Email recipient validation failed');
  const gate = simulateBashGate(res.combined, res.status);
  assertEqual('2.9: Bash gate rejects empty email recipient', gate.pass, false);
}

{
  // 2.10 Recipient provided but API key missing
  const env = 'DLQ_ALERT_EMAIL_TO=alerts@edclipse.com\n';
  const res = runValidationSnippet(env);
  assertEqual('2.10: Recipient without API key exits 11', res.status, 11);
  assertContains('2.10: Reports missing API key', res.stderr, 'Email API key validation failed');
  const gate = simulateBashGate(res.combined, res.status);
  assertEqual('2.10: Bash gate rejects recipient without API key', gate.pass, false);
}

{
  // 2.11 Missing all channels
  const env = '# No channels defined\nALERT_COOLDOWN=3600\n';
  const res = runValidationSnippet(env);
  assertEqual('2.11: No channels exits 13', res.status, 13);
  assertContains('2.11: Reports no channels configured', res.stderr, 'No outbound notification channels configured');
  const gate = simulateBashGate(res.combined, res.status);
  assertEqual('2.11: Bash gate rejects zero configured channels', gate.pass, false);
}

// --- Section 3: Unexpected Exceptions & Import Failures ---
console.log('\n--- Section 3: Unexpected Exceptions & Missing Modules ---');

{
  // 3.1 Missing dispatcher module (require failure)
  const nonexistentDispatcher = path.join(tempDir, 'nonexistent_dispatcher.cjs');
  const env = 'DLQ_ALERT_WEBHOOK_URL=https://discord.com/api/webhooks/123/abc\n';
  const res = runValidationSnippet(env, nonexistentDispatcher);
  assert('3.1: Missing dispatcher module exits nonzero', res.status !== 0, `status: ${res.status}`);
  const gate = simulateBashGate(res.combined, res.status);
  assertEqual('3.1: Bash gate rejects missing dispatcher module', gate.pass, false);
  assertContains('3.1: Reports module missing diagnostic', gate.error, 'missing');
}

{
  // 3.2 Injected runtime exception in validator function (exit 14)
  const corruptDispatcher = path.join(tempDir, 'corrupt_dispatcher.cjs');
  fs.writeFileSync(corruptDispatcher, `
    module.exports = {
      validateDestinationUrl: () => { throw new TypeError("Simulated internal parser crash"); },
      validateEmailRecipient: () => ({ valid: true, recipients: [] }),
      validateEmailApiKey: () => ({ valid: true, apiKey: 'test' })
    };
  `, { mode: 0o600 });
  const env = 'DLQ_ALERT_WEBHOOK_URL=https://discord.com/api/webhooks/123/abc\n';
  const res = runValidationSnippet(env, corruptDispatcher);
  assertEqual('3.2: Runtime exception inside parser exits 14', res.status, 14);
  assertContains('3.2: Reports unexpected validation exception', res.stderr, 'Unexpected validation exception: TypeError');
  const gate = simulateBashGate(res.combined, res.status);
  assertEqual('3.2: Bash gate rejects unexpected exception', gate.pass, false);
  assertContains('3.2: Error mentions validation exception', gate.error, 'Unexpected validation exception');
}

// --- Section 4: Success Marker & State Integrity ---
console.log('\n--- Section 4: Success Marker & Channel Integrity ---');

{
  // 4.1 Missing VALID_DESTINATIONS marker when process exits 0
  const fakeOutput = 'Some random log output without marker\nDone.\n';
  const gate = simulateBashGate(fakeOutput, 0);
  assertEqual('4.1: Missing marker fails closed', gate.pass, false);
  assertContains('4.1: Reports missing VALID_DESTINATIONS marker', gate.error, 'without emitting required VALID_DESTINATIONS marker');
}

{
  // 4.2 Marker emitted but both channels false
  const fakeOutput = 'VALID_DESTINATIONS: webhook=false email=false\n';
  const gate = simulateBashGate(fakeOutput, 0);
  assertEqual('4.2: Marker with both false fails closed', gate.pass, false);
  assertContains('4.2: Reports zero active destinations error', gate.error, 'without any active outbound destinations');
}

// --- Section 5: Secret Redaction & Zero Leakage ---
console.log('\n--- Section 5: Secret Redaction & Zero Leakage ---');

{
  // 5.1 Real Discord webhook URL token
  const webhookToken = 'SUPER_SECRET_DISCORD_WEBHOOK_TOKEN_12345';
  const env = `DLQ_ALERT_WEBHOOK_URL=https://admin:badpass@discord.com/api/webhooks/12345/${webhookToken}\n`;
  const res = runValidationSnippet(env);
  const gate = simulateBashGate(res.combined, res.status);
  assertNotContains('5.1: Webhook token is not exposed in gate error', gate.error, webhookToken);
  assertNotContains('5.1: Embedded password is not exposed in gate error', gate.error, 'badpass');
}

{
  // 5.2 Resend API key secret
  const apiKeySecret = 're_SECRET_KEY_PORTION_9876543210';
  const env = `DLQ_ALERT_EMAIL_API_KEY=${apiKeySecret}\nDLQ_ALERT_EMAIL_TO=invalid_addr\n`;
  const res = runValidationSnippet(env);
  const gate = simulateBashGate(res.combined, res.status);
  assertNotContains('5.2: API key is not exposed in gate error', gate.error, apiKeySecret);
}

// Clean up temp directory
try {
  fs.rmSync(tempDir, { recursive: true, force: true });
} catch (_) {}

console.log('\n==============================================================================');
console.log(`ACTIVATION CREDENTIAL VALIDATION BATTERY: ${passCount} PASSED, ${failCount} FAILED`);
console.log('==============================================================================');

if (failCount > 0) {
  process.exit(1);
} else {
  process.exit(0);
}
