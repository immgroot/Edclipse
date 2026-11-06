#!/usr/bin/env node
/**
 * ==============================================================================
 * EDCLIPSE PHASE 4.2 — DLQ WATCHDOG STAGE 2 ALERT DISPATCHER TEST BATTERY
 * ==============================================================================
 * Comprehensive isolated test suite covering:
 * 1. Deep Secret Redaction (Discord tokens, Slack tokens, query params, PANs, keys)
 * 2. Alert Recovery Transitions (ACTIVE -> RESOLVED immediate dispatch bypass)
 * 3. HTTP Delivery Contracts (500 retry backoff, 429 rate limit, 401 non-retryable)
 * 4. Rate Limiting sliding window (10/hr cap, rollover reset)
 * 5. Two-Phase Delivery Confirmation (cooldown unconsumed on dead sinks)
 * 6. Atomic State Persistence & Restrictive 0600 Permissions
 * 7. End-to-End Watchdog Integration with Simulated Outbound Sinks
 * ==============================================================================
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const {
  dispatchAlert,
  redactSecrets,
  validateDestinationUrl,
  isInternalOrUnsafeHost,
  validateEmailRecipient,
  validateEmailApiKey,
  formatWebhookPayload,
  loadAlertState,
  saveAlertState,
  evaluateAlertAllowance,
  commitSuccessfulDelivery,
  postWithRetry,
  escapeHtml
} = require('../scripts/dlq_alert_dispatcher.cjs');
const { runWatchdogAudit } = require('../scripts/dlq_watchdog.cjs');

let passedTests = 0;
let failedTests = 0;

function assert(description, condition) {
  if (condition) {
    passedTests++;
    console.log(`  [PASS] ${description}`);
  } else {
    failedTests++;
    console.error(`  [FAIL] ${description}`);
  }
}

async function runStage2TestSuite() {
  console.log('\n==============================================================================');
  console.log('EDCLIPSE PHASE 4.2 — STAGE 2 ALERT DISPATCHER COMPREHENSIVE TEST SUITE');
  console.log('==============================================================================\n');

  const testDir = path.resolve('./temp_test_stage2_alert');
  if (!fs.existsSync(testDir)) fs.mkdirSync(testDir, { recursive: true });

  const stateFile = path.join(testDir, 'test_alert_state.json');
  const sinkFile = path.join(testDir, 'test_sink.jsonl');

  process.env.ALERT_STATE_FILE = stateFile;
  process.env.ALERT_DEDUPE_COOLDOWN_MS = '3600000'; // 1 hour
  process.env.ALERT_RATE_LIMIT_MAX = '10';
  process.env.ALERT_RATE_LIMIT_WINDOW_MS = '3600000';
  process.env.DLQ_TEST_ENV = '1';

  // --------------------------------------------------------------------------
  // SECTION 1: DEEP SECRET REDACTION
  // --------------------------------------------------------------------------
  console.log('--- Section 1: Deep Secret Redaction ---');

  // Discord webhook token
  const discordUrl = 'https://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz_0123456789-ABCDEF';
  const redactedDiscord = redactSecrets(`Error notifying ${discordUrl} endpoint`);
  assert('Discord webhook token redacted', !redactedDiscord.includes('abcdefghijklmnopqrstuvwxyz') && redactedDiscord.includes('[REDACTED_WEBHOOK_TOKEN]'));

  // Slack webhook token
  const slackUrl = 'https://hooks.slack.com/services/T00000000/B00000000/XXXXXXXXXXXXXXXXXXXXXXXX';
  const redactedSlack = redactSecrets(`Failed connecting to ${slackUrl}`);
  assert('Slack webhook token redacted', !redactedSlack.includes('XXXXXXXXXXXXXXXXXXXXXXXX') && redactedSlack.includes('[REDACTED_WEBHOOK_TOKEN]'));

  // URL query parameter secrets
  const queryUrl = 'https://api.example.com/v1/notify?token=super_secret_token_123&api_key=my_api_key_456&env=prod';
  const redactedQuery = redactSecrets(queryUrl);
  assert('Query parameter token redacted', !redactedQuery.includes('super_secret_token_123') && redactedQuery.includes('token=[REDACTED]'));
  assert('Query parameter api_key redacted', !redactedQuery.includes('my_api_key_456') && redactedQuery.includes('api_key=[REDACTED]'));
  assert('Non-secret query parameter preserved', redactedQuery.includes('env=prod'));

  // Database password
  const dbUri = 'postgresql://edclipse_admin:SuperSecretPassword123!@10.0.0.5:5432/edclipse_prod';
  const redactedDb = redactSecrets(dbUri);
  assert('PostgreSQL database credentials redacted', !redactedDb.includes('SuperSecretPassword123!') && redactedDb.includes('[REDACTED]'));

  // Resend API key
  const resendKey = 're_1234567890abcdef1234567890';
  const redactedResend = redactSecrets(`Using API key ${resendKey}`);
  assert('Resend API key redacted', !redactedResend.includes(resendKey) && redactedResend.includes('[REDACTED]'));

  // Credit card PAN
  const pan = '4111 2222 3333 4444';
  const redactedPan = redactSecrets(`Card number: ${pan}`);
  assert('PAN redacted', !redactedPan.includes(pan) && redactedPan.includes('[REDACTED_PAN]'));

  // --------------------------------------------------------------------------
  // SECTION 2: ALERT RECOVERY TRANSITIONS (ACTIVE -> RESOLVED)
  // --------------------------------------------------------------------------
  console.log('\n--- Section 2: Alert Recovery Transitions (ACTIVE -> RESOLVED) ---');

  if (fs.existsSync(stateFile)) fs.unlinkSync(stateFile);
  if (fs.existsSync(sinkFile)) fs.unlinkSync(sinkFile);
  process.env.DLQ_ALERT_SINK_FILE = sinkFile;

  // 1. Send initial ACTIVE alert
  const activeRes = await dispatchAlert({
    category: 'DLQ_WORKER_HEALTH',
    severity: 'CRITICAL',
    title: 'Worker failure',
    message: 'Worker exit code 1',
    entityId: 'WORKER_HEALTH',
    status: 'ACTIVE'
  });
  assert('Initial ACTIVE alert dispatched', activeRes.dispatched === true);

  // 2. Immediate duplicate ACTIVE alert should be SUPPRESSED by cooldown
  const dupRes = await dispatchAlert({
    category: 'DLQ_WORKER_HEALTH',
    severity: 'CRITICAL',
    title: 'Worker failure',
    message: 'Worker exit code 1',
    entityId: 'WORKER_HEALTH',
    status: 'ACTIVE'
  });
  assert('Duplicate ACTIVE alert suppressed by cooldown', dupRes.dispatched === false && dupRes.suppressed === true);

  // 3. RESOLVED recovery alert should be ALLOWED IMMEDIATELY (transition bypasses cooldown)
  const resolveRes = await dispatchAlert({
    category: 'DLQ_WORKER_HEALTH',
    severity: 'INFO',
    title: 'Worker recovered',
    message: 'Worker exit code 0',
    entityId: 'WORKER_HEALTH',
    status: 'RESOLVED'
  });
  assert('RESOLVED recovery alert allowed immediately (transition bypass)', resolveRes.dispatched === true);

  // 4. State should now record RESOLVED
  const stateAfterResolve = loadAlertState();
  const alertEntry = stateAfterResolve.alerts['DLQ_WORKER_HEALTH:WORKER_HEALTH'];
  assert('State transitioned to RESOLVED', alertEntry && alertEntry.status === 'RESOLVED');

  // 5. Subsequent duplicate RESOLVED alert should be SUPPRESSED (no recovery spam)
  const dupResolveRes = await dispatchAlert({
    category: 'DLQ_WORKER_HEALTH',
    severity: 'INFO',
    title: 'Worker recovered again',
    message: 'Worker exit code 0',
    entityId: 'WORKER_HEALTH',
    status: 'RESOLVED'
  });
  assert('Duplicate RESOLVED alert suppressed (anti-spam)', dupResolveRes.dispatched === false && dupResolveRes.suppressed === true);

  // --------------------------------------------------------------------------
  // SECTION 3: HTTP DELIVERY CONTRACTS & RETRY BACKOFF (MOCK SERVER)
  // --------------------------------------------------------------------------
  console.log('\n--- Section 3: HTTP Delivery Contracts & Retry Backoff ---');

  delete process.env.DLQ_ALERT_SINK_FILE;
  let mockServerRequests = [];
  let mockResponseStatus = 200;
  let mockResponseBody = '{"ok":true}';

  const mockServer = http.createServer((req, res) => {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      mockServerRequests.push({ method: req.method, url: req.url, headers: req.headers, body });
      res.writeHead(mockResponseStatus, { 'Content-Type': 'application/json' });
      res.end(mockResponseBody);
    });
  });

  await new Promise(resolve => mockServer.listen(0, '127.0.0.1', resolve));
  const serverPort = mockServer.address().port;
  const mockWebhookUrl = `http://127.0.0.1:${serverPort}/webhook`;
  process.env.DLQ_ALERT_WEBHOOK_URL = mockWebhookUrl;

  // Test 3.1: Successful 200 OK delivery
  mockServerRequests = [];
  mockResponseStatus = 200;
  mockResponseBody = '{"success":true}';
  const okRes = await dispatchAlert({
    category: 'DLQ_HTTP_TEST',
    severity: 'WARNING',
    title: 'Test HTTP 200',
    message: 'Testing clean HTTP delivery',
    entityId: 'http_200'
  });
  assert('HTTP 200 delivery succeeded', okRes.dispatched === true && okRes.delivered === true);
  assert('Mock server received 1 request', mockServerRequests.length === 1);

  // Test 3.2: HTTP 500 Server Error triggers 3 retries and fails closed
  mockServerRequests = [];
  mockResponseStatus = 500;
  mockResponseBody = '{"error":"Internal Server Error"}';
  const retry500Res = await dispatchAlert({
    category: 'DLQ_HTTP_TEST_500',
    severity: 'CRITICAL',
    title: 'Test HTTP 500 Retry',
    message: 'Testing retry backoff on 500',
    entityId: 'http_500'
  });
  assert('HTTP 500 delivery fails closed', retry500Res.dispatched === false);
  assert('HTTP 500 triggered exactly 3 attempts (1 initial + 2 retries)', mockServerRequests.length === 3);
  assert('Cooldown NOT consumed on 500 failure', loadAlertState().alerts['DLQ_HTTP_TEST_500:http_500'] === undefined);

  // Test 3.3: HTTP 429 Rate Limit triggers 3 retries and fails closed
  mockServerRequests = [];
  mockResponseStatus = 429;
  mockResponseBody = '{"error":"Too Many Requests"}';
  const retry429Res = await dispatchAlert({
    category: 'DLQ_HTTP_TEST_429',
    severity: 'HIGH',
    title: 'Test HTTP 429 Retry',
    message: 'Testing retry backoff on 429',
    entityId: 'http_429'
  });
  assert('HTTP 429 delivery fails closed', retry429Res.dispatched === false);
  assert('HTTP 429 triggered exactly 3 attempts', mockServerRequests.length === 3);

  // Test 3.4: HTTP 401 Unauthorized fails immediately WITHOUT retries (non-retryable client error)
  mockServerRequests = [];
  mockResponseStatus = 401;
  mockResponseBody = '{"error":"Invalid credentials"}';
  const noRetry401Res = await dispatchAlert({
    category: 'DLQ_HTTP_TEST_401',
    severity: 'CRITICAL',
    title: 'Test HTTP 401 Non-Retry',
    message: 'Testing immediate failure on 401',
    entityId: 'http_401'
  });
  assert('HTTP 401 fails closed', noRetry401Res.dispatched === false);
  assert('HTTP 401 made only 1 attempt (no wasted retries)', mockServerRequests.length === 1);

  // --------------------------------------------------------------------------
  // SECTION 4: SLIDING WINDOW RATE LIMITING (10 ALERTS / HOUR)
  // --------------------------------------------------------------------------
  console.log('\n--- Section 4: Sliding Window Rate Limiting ---');

  if (fs.existsSync(stateFile)) fs.unlinkSync(stateFile);
  mockResponseStatus = 200;
  mockResponseBody = '{"ok":true}';

  // Dispatch 10 distinct alerts (hitting cap)
  for (let i = 1; i <= 10; i++) {
    const res = await dispatchAlert({
      category: 'DLQ_RATE_TEST',
      severity: 'WARNING',
      title: `Rate Alert ${i}`,
      message: `Alert number ${i}`,
      entityId: `rate_${i}`
    });
    if (!res.dispatched) {
      console.error(`Alert ${i} was unexpectedly suppressed!`);
    }
  }

  const rateState = loadAlertState();
  assert('Rate limit counter reached 10', rateState.rateLimit.sentCount === 10);

  // 11th alert must be rejected by rate limiter
  const capRes = await dispatchAlert({
    category: 'DLQ_RATE_TEST',
    severity: 'CRITICAL',
    title: 'Rate Alert 11',
    message: 'Alert number 11 (exceeds cap)',
    entityId: 'rate_11'
  });
  assert('11th alert rejected by sliding window rate limiter', capRes.dispatched === false && capRes.suppressed === true);
  assert('Suppression reason mentions rate limit cap', capRes.reason.includes('Rate limit cap reached'));

  // Rollover simulation: simulate window start was 61 minutes ago
  rateState.rateLimit.windowStart = Date.now() - 3660000;
  saveAlertState(rateState);

  // Now alert should be allowed after window rollover
  const rolloverRes = await dispatchAlert({
    category: 'DLQ_RATE_TEST',
    severity: 'CRITICAL',
    title: 'Rate Alert 12',
    message: 'Alert after window rollover',
    entityId: 'rate_12'
  });
  assert('Alert allowed after sliding window rollover', rolloverRes.dispatched === true);
  assert('Rate limit counter reset to 1', loadAlertState().rateLimit.sentCount === 1);

  // --------------------------------------------------------------------------
  // SECTION 5: ATOMIC STATE PERSISTENCE & 0600 PERMISSIONS
  // --------------------------------------------------------------------------
  console.log('\n--- Section 5: Atomic State Persistence & Permissions ---');

  const testState = {
    alerts: { 'TEST:key': { status: 'ACTIVE', lastSent: Date.now() } },
    rateLimit: { windowStart: Date.now(), sentCount: 1 },
    deliveryFailures: []
  };
  saveAlertState(testState);

  assert('State file exists on disk', fs.existsSync(stateFile));
  const readBack = loadAlertState();
  assert('State loaded cleanly from disk', readBack.alerts['TEST:key'] !== undefined);

  if (process.platform !== 'win32') {
    const stat = fs.statSync(stateFile);
    const mode = (stat.mode & 0o777).toString(8);
    assert(`State file permissions are 0600 (actual: 0${mode})`, mode === '600');
  }

  // --------------------------------------------------------------------------
  // SECTION 6: END-TO-END WATCHDOG INTEGRATION (RECOVERY FLOW)
  // --------------------------------------------------------------------------
  console.log('\n--- Section 6: End-to-End Watchdog Integration (Recovery Flow) ---');

  // Set up mock violations
  process.env.MOCK_TIMER_STATUS = 'disabled';
  process.env.MOCK_TIMER_ACTIVE = 'inactive';
  process.env.MOCK_LAST_RUN_AGE_SEC = '300';
  process.env.MOCK_WORKER_EXIT = '0';
  process.env.MOCK_RESIDUAL_CONTAINERS = '0';
  process.env.MOCK_QUARANTINED_COUNT = '0';
  process.env.MOCK_FINANCIAL_ERRORS = '';

  mockServerRequests = [];
  mockResponseStatus = 200;

  // Run watchdog with notify: true -> should dispatch active violation alert
  const auditFailRes = await runWatchdogAudit({ notify: true, quiet: true });
  assert('Watchdog audit detected violations', auditFailRes.violations.length > 0);
  assert('Dispatched active violation alert', auditFailRes.dispatchedAlerts && auditFailRes.dispatchedAlerts.some(a => a.dispatched));

  // Now clear the violation: timer becomes active and enabled
  process.env.MOCK_TIMER_STATUS = 'enabled';
  process.env.MOCK_TIMER_ACTIVE = 'active';

  mockServerRequests = [];
  const auditRecoverRes = await runWatchdogAudit({ notify: true, quiet: true });
  assert('Watchdog audit is now HEALTHY', auditRecoverRes.overallHealth === 'HEALTHY');
  assert('Dispatched recovery alert for TIMER_STATUS', auditRecoverRes.dispatchedAlerts && auditRecoverRes.dispatchedAlerts.some(a => a.dispatched && a.status === 'RESOLVED'));

  // Run watchdog with --no-alert (Stage 1 mode) -> must dispatch ZERO alerts
  mockServerRequests = [];
  process.env.MOCK_TIMER_STATUS = 'disabled'; // Introduce failure again
  process.env.MOCK_TIMER_ACTIVE = 'inactive';
  const auditNoAlertRes = await runWatchdogAudit({ notify: false, quiet: true });
  assert('Watchdog with notify:false dispatched zero alerts', !auditNoAlertRes.dispatchedAlerts || auditNoAlertRes.dispatchedAlerts.length === 0);
  assert('Mock server received zero requests when notify:false', mockServerRequests.length === 0);

  // Clean up mock server
  await new Promise(resolve => mockServer.close(resolve));
  delete process.env.DLQ_ALERT_WEBHOOK_URL;
  delete process.env.MOCK_TIMER_STATUS;
  delete process.env.MOCK_TIMER_ACTIVE;
  delete process.env.DLQ_TEST_ENV;

  // --------------------------------------------------------------------------
  // SECTION 7: STRUCTURED DESTINATION & CREDENTIAL VALIDATION (DIRECTIVE 52A § 3)
  // --------------------------------------------------------------------------
  console.log('\n--- Section 7: Structured Destination & Credential Security ---');

  // Test 7.1: Valid HTTPS URL
  const vValidHttps = validateDestinationUrl('https://discord.com/api/webhooks/123/abc');
  assert('Valid HTTPS URL accepted', vValidHttps.valid === true);

  // Test 7.2: Malformed URL rejected
  const vMalformed = validateDestinationUrl('not-a-valid-url');
  assert('Malformed URL rejected', vMalformed.valid === false && vMalformed.error.includes('Malformed URL'));

  // Test 7.3: Embedded credentials rejected
  const vEmbedded = validateDestinationUrl('https://admin:supersecret@discord.com/api/webhooks/123/abc');
  assert('Embedded credentials in destination URL rejected', vEmbedded.valid === false && vEmbedded.error.includes('Embedded credentials'));

  // Test 7.4: Insecure HTTP rejected in production mode
  delete process.env.DLQ_TEST_ENV;
  delete process.env.NODE_ENV;
  const vInsecureHttp = validateDestinationUrl('http://webhook.example.com/alerts');
  assert('Insecure HTTP destination rejected in production mode', vInsecureHttp.valid === false && vInsecureHttp.error.includes('Insecure HTTP'));

  // Test 7.5: Unsupported schemes rejected
  const vFtp = validateDestinationUrl('ftp://example.com/alerts');
  assert('Unsupported FTP protocol rejected', vFtp.valid === false && vFtp.error.includes('Unsupported protocol'));
  const vFile = validateDestinationUrl('file:///etc/passwd');
  assert('Unsupported file scheme rejected', vFile.valid === false && vFile.error.includes('Unsupported protocol'));

  // Test 7.6: Internal / Loopback / Cloud-metadata SSRF destinations rejected in production mode
  const vLoopback = validateDestinationUrl('https://127.0.0.1:8080/webhook');
  assert('Loopback IP 127.0.0.1 rejected in production mode', vLoopback.valid === false && vLoopback.error.includes('Unsafe or internal'));

  const vLocalhost = validateDestinationUrl('https://localhost:8080/webhook');
  assert('Localhost hostname rejected in production mode', vLocalhost.valid === false && vLocalhost.error.includes('Unsafe or internal'));

  const vMetadata = validateDestinationUrl('https://169.254.169.254/latest/meta-data');
  assert('Cloud metadata IP 169.254.169.254 rejected in production mode', vMetadata.valid === false && vMetadata.error.includes('Unsafe or internal'));

  const vPrivate10 = validateDestinationUrl('https://10.0.0.5:8443/webhook');
  assert('RFC 1918 10.0.0.0/8 rejected in production mode', vPrivate10.valid === false && vPrivate10.error.includes('Unsafe or internal'));

  const vPrivate172 = validateDestinationUrl('https://172.20.0.5:8443/webhook');
  assert('RFC 1918 172.16.0.0/12 rejected in production mode', vPrivate172.valid === false && vPrivate172.error.includes('Unsafe or internal'));

  const vPrivate192 = validateDestinationUrl('https://192.168.1.50:8443/webhook');
  assert('RFC 1918 192.168.0.0/16 rejected in production mode', vPrivate192.valid === false && vPrivate192.error.includes('Unsafe or internal'));

  const vZero = validateDestinationUrl('https://0.0.0.0/webhook');
  assert('Unspecified IP 0.0.0.0 rejected in production mode', vZero.valid === false && vZero.error.includes('Unsafe or internal'));

  // Test 7.7: Email recipient validation
  const vEmailValidSingle = validateEmailRecipient('alerts@edclipse.com');
  assert('Valid single email recipient accepted', vEmailValidSingle.valid === true && vEmailValidSingle.recipients.length === 1);

  const vEmailValidMulti = validateEmailRecipient('alerts@edclipse.com, ops-lead@edclipse.org');
  assert('Valid comma-separated email recipients accepted', vEmailValidMulti.valid === true && vEmailValidMulti.recipients.length === 2);

  const vEmailInvalid1 = validateEmailRecipient('not-an-email');
  assert('Invalid email string rejected', vEmailInvalid1.valid === false && vEmailInvalid1.error.includes('Invalid email'));

  const vEmailInvalid2 = validateEmailRecipient('user@');
  assert('Incomplete email address rejected', vEmailInvalid2.valid === false);

  const vEmailEmpty = validateEmailRecipient('');
  assert('Empty email string rejected', vEmailEmpty.valid === false);

  // Test 7.8: Email API key validation
  const vKeyValid = validateEmailApiKey('re_1234567890abcdef');
  assert('Valid Resend API key accepted', vKeyValid.valid === true);

  const vKeyShort = validateEmailApiKey('re_123');
  assert('Short API key (< 10 chars) rejected', vKeyShort.valid === false && vKeyShort.error.includes('too short'));

  const vKeyWhitespace = validateEmailApiKey('re_123456\n7890abcdef');
  assert('API key with newline/whitespace rejected', vKeyWhitespace.valid === false && vKeyWhitespace.error.includes('invalid whitespace'));

  // --------------------------------------------------------------------------
  // SECTION 8: REDIRECTION NON-FOLLOWING SSRF PROTECTION
  // --------------------------------------------------------------------------
  console.log('\n--- Section 8: HTTP Redirection Non-Following SSRF Protection ---');

  process.env.DLQ_TEST_ENV = '1';
  let redirectServerHitCount = 0;

  const redirectServer = http.createServer((req, res) => {
    redirectServerHitCount++;
    if (req.url === '/redirect') {
      res.writeHead(302, { 'Location': 'http://127.0.0.1:3000/internal-admin' });
      res.end('Redirecting');
    } else {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"internal":true}');
    }
  });

  await new Promise(resolve => redirectServer.listen(0, '127.0.0.1', resolve));
  const redirPort = redirectServer.address().port;
  const redirUrl = `http://127.0.0.1:${redirPort}/redirect`;

  const redirResult = await postWithRetry(redirUrl, { test: true }, 1);
  assert('HTTP 302 redirect is NOT followed (prevents open-redirect SSRF)', redirResult.success === false);
  assert('HTTP 302 reported as non-2xx error', redirResult.error.includes('HTTP 302'));
  assert('Redirect server hit only once (target location never requested)', redirectServerHitCount === 1);

  await new Promise(resolve => redirectServer.close(resolve));

  // Clean test dir
  try {
    fs.rmSync(testDir, { recursive: true, force: true });
  } catch {}

  console.log('\n==============================================================================');
  console.log(`STAGE 2 TEST BATTERY SUMMARY: ${passedTests} PASSED, ${failedTests} FAILED`);
  console.log('==============================================================================\n');

  if (failedTests > 0) {
    process.exit(1);
  }
}

if (require.main === module) {
  runStage2TestSuite().catch(err => {
    console.error('Test suite failed:', err);
    process.exit(1);
  });
}

module.exports = { runStage2TestSuite };
