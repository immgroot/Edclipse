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
  sanitizeMentions,
  resolveEffectiveAlertState,
  validateDestinationUrl,
  isInternalOrUnsafeHost,
  validateEmailRecipient,
  validateEmailApiKey,
  formatWebhookPayload,
  formatDiscordPayload,
  DIMENSION_METADATA,
  resolveDimensionKey,
  formatTechnicalDetails,
  truncateField,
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

  // --------------------------------------------------------------------------
  // SECTION 9: DISCORD ALERT REDESIGN & EMBED FIELD INVARIANTS (DIRECTIVE 54)
  // --------------------------------------------------------------------------
  console.log('\n--- Section 9: Discord Alert Redesign & Embed Field Invariants ---');

  const testDiscordWebhook = 'https://discord.com/api/webhooks/999888777/mock-token-xyz';

  // 9.1: SUCCESS / INFO Visual State (Green #2ECC71 = 3066993)
  const deliveryTestPayload = formatWebhookPayload(testDiscordWebhook, {
    category: 'DLQ_DELIVERY_TEST',
    severity: 'INFO',
    title: 'Stage 2 Controlled Outbound Delivery Verification',
    message: 'Authorized synthetic verification ping testing external notification channels.',
    details: { test: true },
    entityId: 'CONTROLLED_TEST',
    status: 'ACTIVE'
  });
  assert('Delivery test produces Green color (3066993)', deliveryTestPayload.embeds[0].color === 3066993);
  assert('Delivery test title is "🟢 Monitoring Connection Verified"', deliveryTestPayload.embeds[0].title === '🟢 Monitoring Connection Verified');
  assert('Delivery test status field is 🟢 VERIFIED', deliveryTestPayload.embeds[0].fields.some(f => f.name === 'Status' && f.value.includes('VERIFIED')));
  assert('Delivery test status is NOT 🔴 ACTIVE', !deliveryTestPayload.embeds[0].fields.some(f => f.name === 'Status' && f.value.includes('ACTIVE')));
  assert('Delivery test Action Required is "None required. Outbound notification connectivity verified."', deliveryTestPayload.embeds[0].fields.some(f => f.name === 'Action Required' && f.value.includes('None required')));
  assert('Delivery test content push banner is present', deliveryTestPayload.content.includes('[INFO] Monitoring Connection Verified'));

  // 9.2: Recovery / RESOLVED State (Green #2ECC71 = 3066993)
  const recoveryPayload = formatWebhookPayload(testDiscordWebhook, {
    category: 'DLQ_WORKER_HEALTH',
    severity: 'INFO',
    title: 'DLQ WORKER_HEALTH RESOLVED: Operational health restored',
    message: 'Watchdog confirmed recovery for WORKER_HEALTH: Worker healthy',
    details: { dimension: 'WORKER_HEALTH', passed: true, details: 'Worker healthy (exit 0)' },
    entityId: 'WORKER_HEALTH',
    status: 'RESOLVED'
  });
  assert('Resolved alert produces Green color (3066993)', recoveryPayload.embeds[0].color === 3066993);
  assert('Resolved alert title contains Operational Recovery Confirmed', recoveryPayload.embeds[0].title.includes('Operational Recovery Confirmed'));
  assert('Resolved alert status field is 🟢 RESOLVED', recoveryPayload.embeds[0].fields.some(f => f.name === 'Status' && f.value.includes('RESOLVED')));
  assert('Resolved alert Action Required is None', recoveryPayload.embeds[0].fields.some(f => f.name === 'Action Required' && f.value.includes('None required')));

  // 9.3: WARNING Visual State (Amber #F59E0B = 16096779)
  const warningPayload = formatWebhookPayload(testDiscordWebhook, {
    category: 'DLQ_EXECUTION_RECENCY',
    severity: 'WARNING',
    title: 'DLQ EXECUTION_RECENCY Alert: Last execution 1250s ago',
    message: 'Watchdog detected operational failure in EXECUTION_RECENCY: Last execution 1250s ago',
    details: { dimension: 'EXECUTION_RECENCY', passed: false, details: 'Last execution 1250s ago' },
    entityId: 'EXECUTION_RECENCY',
    status: 'ACTIVE'
  });
  assert('Warning alert produces Amber color (16096779)', warningPayload.embeds[0].color === 16096779);
  assert('Warning alert title contains 🟡 Warning:', warningPayload.embeds[0].title.startsWith('🟡 Warning:'));
  assert('Warning alert severity badge is 🟡 WARNING', warningPayload.embeds[0].fields.some(f => f.name === 'Severity' && f.value.includes('WARNING')));
  assert('Warning alert has Recommended Investigation heading', warningPayload.embeds[0].fields.some(f => f.name === 'Recommended Investigation'));

  // 9.4: CRITICAL Visual State (Red #ED4245 = 15548997)
  const criticalPayload = formatWebhookPayload(testDiscordWebhook, {
    category: 'DLQ_TIMER_STATUS',
    severity: 'CRITICAL',
    title: 'DLQ TIMER_STATUS Alert: Timer state abnormal: active=inactive, enabled=disabled',
    message: 'Watchdog detected operational failure in TIMER_STATUS: Timer state abnormal',
    details: { dimension: 'TIMER_STATUS', passed: false, active: 'inactive', enabled: 'disabled' },
    entityId: 'TIMER_STATUS',
    status: 'ACTIVE'
  });
  assert('Critical alert produces Red color (15548997)', criticalPayload.embeds[0].color === 15548997);
  assert('Critical alert title contains 🔴 Incident:', criticalPayload.embeds[0].title.startsWith('🔴 Incident:'));
  assert('Critical alert severity badge is 🔴 CRITICAL', criticalPayload.embeds[0].fields.some(f => f.name === 'Severity' && f.value.includes('CRITICAL')));
  assert('Critical alert has Immediate Recommended Action heading', criticalPayload.embeds[0].fields.some(f => f.name === 'Immediate Recommended Action'));
  assert('Critical alert includes verified Operational Impact', criticalPayload.embeds[0].fields.some(f => f.name === 'Operational Impact' && f.value.length > 0));

  // 9.5: Deterministic Dimension Mapping Across All 6 Dimensions
  const allDimensions = [
    { dim: 'TIMER_STATUS', comp: 'edclipse-dlq.timer', tool: 'systemctl' },
    { dim: 'EXECUTION_RECENCY', comp: 'Schedule', tool: 'dlq_worker.log' },
    { dim: 'WORKER_HEALTH', comp: 'edclipse-dlq.service', tool: 'journalctl' },
    { dim: 'CONTAINER_CLEANUP', comp: 'Container', tool: 'docker' },
    { dim: 'QUARANTINED_JOBS', comp: 'Quarantined', tool: 'dlq_recovery' },
    { dim: 'FINANCIAL_INTEGRITY', comp: 'Ledger', tool: 'verify_financial_integrity' }
  ];

  for (const item of allDimensions) {
    const p = formatWebhookPayload(testDiscordWebhook, {
      category: `DLQ_${item.dim}`,
      severity: 'CRITICAL',
      title: `DLQ ${item.dim} Failure`,
      message: `Operational failure in ${item.dim}`,
      details: { dimension: item.dim, passed: false, error: 'Synthetic fault' },
      entityId: item.dim,
      status: 'ACTIVE'
    });
    const embed = p.embeds[0];
    assert(`Dimension ${item.dim} mapped to component (${item.comp})`, embed.fields.some(f => f.name === 'Affected Component' && f.value.includes(item.comp)));
    assert(`Dimension ${item.dim} recommends actionable command (${item.tool})`, embed.fields.some(f => f.value.includes(item.tool)));
  }

  // 9.6: Truncation and Discord Limit Compliance
  const giantString = 'A'.repeat(5000);
  const giantTitle = 'T'.repeat(300);
  const giantPayload = formatWebhookPayload(testDiscordWebhook, {
    category: 'DLQ_WORKER_HEALTH',
    severity: 'CRITICAL',
    title: giantTitle,
    message: giantString,
    details: { hugeData: giantString },
    entityId: 'WORKER_HEALTH',
    status: 'ACTIVE'
  });
  const giantEmbed = giantPayload.embeds[0];
  assert('Title truncated to <= 256 chars', giantEmbed.title.length <= 256);
  assert('Description truncated to <= 4096 chars', giantEmbed.description.length <= 4096);
  assert('Every field name <= 256 chars', giantEmbed.fields.every(f => f.name.length <= 256));
  assert('Every field value <= 1024 chars', giantEmbed.fields.every(f => f.value.length <= 1024));
  assert('Field count <= 25', giantEmbed.fields.length <= 25);
  assert('Footer text <= 2048 chars', giantEmbed.footer.text.length <= 2048);

  let totalChars = giantEmbed.title.length + giantEmbed.description.length + (giantEmbed.footer.text ? giantEmbed.footer.text.length : 0);
  for (const f of giantEmbed.fields) totalChars += f.name.length + f.value.length;
  assert(`Total embed characters (${totalChars}) well below Discord 6000 limit`, totalChars < 6000);

  // 9.7: Secret Redaction Across Every Embed Element
  const sensitiveSecret = 'https://discord.com/api/webhooks/111222333/my_super_secret_webhook_token';
  const dbPassword = 'postgres://admin:superSecretDbPass123@169.58.74.10:5432/edclipse_prod';
  const apiKey = 're_live_secret_api_key_1234567890';
  const panCard = '4111 2222 3333 4444';

  const secretPayload = formatWebhookPayload(testDiscordWebhook, {
    category: 'DLQ_FINANCIAL_INTEGRITY',
    severity: 'CRITICAL',
    title: `Discrepancy with key ${apiKey}`,
    message: `Database error at ${dbPassword} with PAN ${panCard}`,
    details: {
      webhook: sensitiveSecret,
      db: dbPassword,
      key: apiKey,
      card: panCard
    },
    entityId: 'FINANCIAL_INTEGRITY',
    status: 'ACTIVE'
  });
  const secEmbed = secretPayload.embeds[0];
  assert('Webhook token redacted from embed details', !JSON.stringify(secEmbed).includes('my_super_secret_webhook_token'));
  assert('Database password redacted from embed', !JSON.stringify(secEmbed).includes('superSecretDbPass123'));
  assert('Resend API key redacted from embed', !JSON.stringify(secEmbed).includes('re_live_secret_api_key_1234567890'));
  assert('PAN redacted from embed', !JSON.stringify(secEmbed).includes('4111 2222 3333 4444'));
  assert('Secret redaction applied to content push banner', !secretPayload.content.includes('re_live_secret_api_key_1234567890'));

  // 9.8: Missing or Malformed Diagnostic Data (Fail-Closed)
  const malformedPayload1 = formatWebhookPayload(testDiscordWebhook, {
    category: 'DLQ_TIMER_STATUS',
    severity: 'CRITICAL',
    title: 'No details alert',
    message: 'Message without details',
    details: null,
    status: 'ACTIVE'
  });
  assert('Null details handled without throwing', malformedPayload1.embeds[0].fields.length > 0);

  const unknownCategoryPayload = formatWebhookPayload(testDiscordWebhook, {
    category: 'UNKNOWN_CUSTOM_CATEGORY',
    severity: 'CRITICAL',
    title: 'Custom failure',
    message: 'Unknown failure event',
    details: 'arbitrary plain string error',
    status: 'ACTIVE'
  });
  assert('Unknown category defaults cleanly to Watchdog Anomaly', unknownCategoryPayload.embeds[0].title.includes('Incident: Custom failure'));
  assert('Unknown category provides fallback investigation steps', unknownCategoryPayload.embeds[0].fields.some(f => f.value.includes('tail -n 100')));

  // 9.9: Backward Compatibility with Existing Payloads
  const slackPayload = formatWebhookPayload('https://hooks.slack.com/services/T/B/X', {
    category: 'DLQ_TIMER_STATUS',
    severity: 'CRITICAL',
    title: 'Timer failed',
    message: 'Timer inactive'
  });
  assert('Slack formatting backward compatible (attachments layout)', Array.isArray(slackPayload.attachments));

  const genericPayload = formatWebhookPayload('https://custom.monitoring.com/api', {
    category: 'DLQ_TIMER_STATUS',
    severity: 'CRITICAL',
    title: 'Timer failed',
    message: 'Timer inactive'
  });
  assert('Generic webhook formatting backward compatible (raw payload)', genericPayload.category === 'DLQ_TIMER_STATUS');

  // --------------------------------------------------------------------------
  // SECTION 10: DIRECTIVE 54A OPERATIONAL SAFETY & ACCURACY INVARIANTS
  // --------------------------------------------------------------------------
  console.log('\n--- Section 10: Directive 54A Operational Safety & Status Invariants ---');

  // 10.1: Successful Delivery Test Status (🟢 VERIFIED)
  const dtSuccess = formatWebhookPayload(testDiscordWebhook, {
    category: 'DLQ_DELIVERY_TEST',
    severity: 'INFO',
    title: 'Stage 2 Controlled Outbound Delivery Verification',
    message: 'Authorized synthetic verification ping',
    status: 'ACTIVE'
  });
  assert('Successful delivery test displays 🟢 VERIFIED status', dtSuccess.embeds[0].fields.some(f => f.name === 'Status' && f.value === '🟢 VERIFIED'));
  assert('Successful delivery test color is Green (3066993)', dtSuccess.embeds[0].color === 3066993);

  // 10.2: Confirmed Recovery Status (🟢 RESOLVED)
  const recovEvent = formatWebhookPayload(testDiscordWebhook, {
    category: 'DLQ_TIMER_STATUS',
    severity: 'INFO',
    title: 'DLQ TIMER_STATUS RESOLVED: Operational health restored',
    message: 'Watchdog confirmed recovery for TIMER_STATUS',
    details: { dimension: 'TIMER_STATUS', passed: true },
    status: 'RESOLVED'
  });
  assert('Confirmed recovery displays 🟢 RESOLVED status', recovEvent.embeds[0].fields.some(f => f.name === 'Status' && f.value === '🟢 RESOLVED'));
  assert('Confirmed recovery Action Required reflects passing threshold without claiming total health', recovEvent.embeds[0].fields.some(f => f.name === 'Action Required' && f.value.includes('passing threshold') && !f.value.includes('System confirmed healthy')));

  // 10.3: Active Incidents Status (🔴 ACTIVE / 🟡 ACTIVE)
  const activeCrit = formatWebhookPayload(testDiscordWebhook, {
    category: 'DLQ_TIMER_STATUS',
    severity: 'CRITICAL',
    title: 'Timer failed',
    message: 'Timer inactive',
    status: 'ACTIVE'
  });
  assert('Active critical incident displays 🔴 ACTIVE status', activeCrit.embeds[0].fields.some(f => f.name === 'Status' && f.value === '🔴 ACTIVE'));

  const activeWarn = formatWebhookPayload(testDiscordWebhook, {
    category: 'DLQ_EXECUTION_RECENCY',
    severity: 'WARNING',
    title: 'Recency warning',
    message: 'Recency exceeded',
    status: 'ACTIVE'
  });
  assert('Active warning incident displays 🟡 ACTIVE status', activeWarn.embeds[0].fields.some(f => f.name === 'Status' && f.value === '🟡 ACTIVE'));

  // 10.4: Errored Recovery Fails Closed (Never Represented as Successful)
  const falseRecovery = formatWebhookPayload(testDiscordWebhook, {
    category: 'DLQ_WORKER_HEALTH',
    severity: 'CRITICAL',
    title: 'Fake recovery',
    message: 'Failed worker claiming resolved',
    details: { dimension: 'WORKER_HEALTH', passed: false, exitCode: 1 },
    status: 'RESOLVED'
  });
  assert('Failed check with RESOLVED status fails closed and is NOT marked 🟢 RESOLVED', !falseRecovery.embeds[0].fields.some(f => f.name === 'Status' && f.value === '🟢 RESOLVED'));
  assert('Failed check with RESOLVED status has Red color (15548997)', falseRecovery.embeds[0].color === 15548997);
  assert('Failed check with RESOLVED status is marked 🔴 ACTIVE', falseRecovery.embeds[0].fields.some(f => f.name === 'Status' && f.value === '🔴 ACTIVE'));

  // 10.5: Failed Delivery Test Fails Closed
  const failedDeliveryTest = formatWebhookPayload(testDiscordWebhook, {
    category: 'DLQ_DELIVERY_TEST',
    severity: 'CRITICAL',
    title: 'Stage 2 Controlled Outbound Delivery Verification',
    message: 'Webhook endpoint returned HTTP 500',
    details: { passed: false, error: 'HTTP 500' },
    status: 'FAILED'
  });
  assert('Failed delivery test displays 🔴 TEST FAILED status', failedDeliveryTest.embeds[0].fields.some(f => f.name === 'Status' && f.value === '🔴 TEST FAILED'));
  assert('Failed delivery test color is Red (15548997)', failedDeliveryTest.embeds[0].color === 15548997);
  assert('Failed delivery test title is 🔴 Incident: Outbound Delivery Test Failed', failedDeliveryTest.embeds[0].title.includes('Delivery Test Failed'));

  // 10.6: Generic INFO Does NOT Claim Total System Health
  const genericInfo = formatWebhookPayload(testDiscordWebhook, {
    category: 'SYSTEM_MAINTENANCE_NOTICE',
    severity: 'INFO',
    title: 'Scheduled Maintenance Notice',
    message: 'Routine informational notice',
    status: 'ACTIVE'
  });
  assert('Generic INFO displays ℹ️ INFORMATIONAL status', genericInfo.embeds[0].fields.some(f => f.name === 'Status' && f.value === 'ℹ️ INFORMATIONAL'));
  assert('Generic INFO does NOT assert "System confirmed healthy"', !genericInfo.embeds[0].fields.some(f => f.value && f.value.includes('System confirmed healthy')));
  assert('Generic INFO Action Required is operator awareness', genericInfo.embeds[0].fields.some(f => f.name === 'Action Required' && f.value.includes('Informational notice for operator awareness')));

  // 10.7: Audit Metadata - Elimination of Unsupported Operational Claims
  const tsMeta = DIMENSION_METADATA.TIMER_STATUS;
  assert('TIMER_STATUS does NOT claim direct real-time payments are unaffected', !tsMeta.operationalImpact.includes('Direct real-time payments are unaffected'));
  assert('TIMER_STATUS does NOT claim automatic retries halted in title', !tsMeta.incidentTitle.includes('Automatic Retries Halted'));
  assert('TIMER_STATUS notes real-time payment availability is not verified by this dimension', tsMeta.operationalImpact.includes('Real-time payment processing availability is not verified by this dimension'));

  const fiMeta = DIMENSION_METADATA.FINANCIAL_INTEGRITY;
  assert('FINANCIAL_INTEGRITY does NOT claim automatic reconciliation is halted', !fiMeta.operationalImpact.includes('Automatic reconciliation is halted'));
  assert('FINANCIAL_INTEGRITY states downstream reconciliation state is unverified', fiMeta.operationalImpact.includes('Downstream reconciliation state is unverified'));

  const qjMeta = DIMENSION_METADATA.QUARANTINED_JOBS;
  assert('QUARANTINED_JOBS does NOT claim student course access is definitely delayed', !qjMeta.operationalImpact.includes('Student course access may be delayed until resolved'));
  assert('QUARANTINED_JOBS does NOT claim all dead-letter jobs resolved in recovery impact', !qjMeta.recoveryImpact.includes('All dead-letter jobs resolved'));

  const erMeta = DIMENSION_METADATA.EXECUTION_RECENCY;
  assert('EXECUTION_RECENCY uses conditional language ("may be delayed")', erMeta.operationalImpact.includes('may be delayed'));

  // 10.8: Audit Metadata - Safe Operational Guidance (No Disruptive Commands)
  for (const [key, meta] of Object.entries(DIMENSION_METADATA)) {
    const actionsJoined = (meta.recommendedActions || []).join(' ');
    assert(`Dimension ${key} does NOT recommend docker rm -f`, !actionsJoined.includes('docker rm -f'));
    assert(`Dimension ${key} does NOT recommend systemctl enable --now`, !actionsJoined.includes('systemctl enable --now'));
    assert(`Dimension ${key} does NOT recommend ungated DLQ replay`, !actionsJoined.includes('Replay authorized jobs using recovery CLI with founder authorization'));
    assert(`Dimension ${key} does NOT contain SQL queries exposing customer data`, !actionsJoined.includes('SELECT * FROM "Order"'));
  }

  // --------------------------------------------------------------------------
  // SECTION 11: DIRECTIVE 54B FAIL-CLOSED CORRECTIONS FOR INFO SEVERITY
  // --------------------------------------------------------------------------
  console.log('\n--- Section 11: Directive 54B Fail-Closed Corrections for INFO Severity ---');

  // 11.1: INFO + failed details (passed === false)
  const infoFailedDetails = formatWebhookPayload(testDiscordWebhook, {
    category: 'DLQ_WORKER_HEALTH',
    severity: 'INFO',
    title: 'Worker check routine',
    message: 'Worker health evaluation',
    details: { dimension: 'WORKER_HEALTH', passed: false, exitCode: 1 },
    status: 'ACTIVE'
  });
  assert('INFO + failed details renders Red color (15548997)', infoFailedDetails.embeds[0].color === 15548997);
  assert('INFO + failed details renders 🔴 Incident title', infoFailedDetails.embeds[0].title.startsWith('🔴 Incident:'));
  assert('INFO + failed details renders 🔴 CRITICAL severity field', infoFailedDetails.embeds[0].fields.some(f => f.name === 'Severity' && f.value === '🔴 CRITICAL'));
  assert('INFO + failed details renders 🔴 ACTIVE status field', infoFailedDetails.embeds[0].fields.some(f => f.name === 'Status' && f.value === '🔴 ACTIVE'));
  assert('INFO + failed details renders [CRITICAL] in notification banner', infoFailedDetails.content.includes('[CRITICAL]'));
  assert('INFO + failed details renders Immediate Recommended Action', infoFailedDetails.embeds[0].fields.some(f => f.name === 'Immediate Recommended Action'));

  // 11.2: INFO + FAILED status
  const infoFailedStatus = formatWebhookPayload(testDiscordWebhook, {
    category: 'DLQ_TIMER_STATUS',
    severity: 'INFO',
    title: 'Timer routine check',
    message: 'Timer unit failed',
    status: 'FAILED'
  });
  assert('INFO + FAILED status renders Red color (15548997)', infoFailedStatus.embeds[0].color === 15548997);
  assert('INFO + FAILED status renders 🔴 Incident title', infoFailedStatus.embeds[0].title.startsWith('🔴 Incident:'));
  assert('INFO + FAILED status renders 🔴 CRITICAL severity field', infoFailedStatus.embeds[0].fields.some(f => f.name === 'Severity' && f.value === '🔴 CRITICAL'));
  assert('INFO + FAILED status renders 🔴 ACTIVE status field', infoFailedStatus.embeds[0].fields.some(f => f.name === 'Status' && f.value === '🔴 ACTIVE'));
  assert('INFO + FAILED status renders [CRITICAL] in notification banner', infoFailedStatus.content.includes('[CRITICAL]'));

  // 11.3: INFO + nonempty error
  const infoError = formatWebhookPayload(testDiscordWebhook, {
    category: 'DLQ_FINANCIAL_INTEGRITY',
    severity: 'INFO',
    title: 'Financial audit routine',
    message: 'Database query timeout',
    error: 'Postgres connection timeout at pool checkout',
    status: 'ACTIVE'
  });
  assert('INFO + error renders Red color (15548997)', infoError.embeds[0].color === 15548997);
  assert('INFO + error renders 🔴 Incident title', infoError.embeds[0].title.startsWith('🔴 Incident:'));
  assert('INFO + error renders 🔴 CRITICAL severity field', infoError.embeds[0].fields.some(f => f.name === 'Severity' && f.value === '🔴 CRITICAL'));
  assert('INFO + error renders 🔴 ACTIVE status field', infoError.embeds[0].fields.some(f => f.name === 'Status' && f.value === '🔴 ACTIVE'));
  assert('INFO + error renders [CRITICAL] in notification banner', infoError.content.includes('[CRITICAL]'));

  const infoDetailsError = formatWebhookPayload(testDiscordWebhook, {
    category: 'DLQ_CONTAINER_CLEANUP',
    severity: 'INFO',
    title: 'Container routine inspection',
    message: 'Inspection error',
    details: { error: 'Docker daemon socket unreachable' },
    status: 'ACTIVE'
  });
  assert('INFO + details.error renders Red color (15548997)', infoDetailsError.embeds[0].color === 15548997);
  assert('INFO + details.error renders 🔴 CRITICAL severity field', infoDetailsError.embeds[0].fields.some(f => f.name === 'Severity' && f.value === '🔴 CRITICAL'));
  assert('INFO + details.error renders [CRITICAL] in notification banner', infoDetailsError.content.includes('[CRITICAL]'));

  // 11.4: Failed recovery events
  const failedRecoveryWithDetails = formatWebhookPayload(testDiscordWebhook, {
    category: 'DLQ_TIMER_STATUS',
    severity: 'INFO',
    title: 'Timer recovery ping',
    message: 'Attempted recovery verification failed',
    details: { dimension: 'TIMER_STATUS', passed: false, active: 'inactive' },
    status: 'RESOLVED'
  });
  assert('Failed recovery (passed:false) renders Red color (15548997)', failedRecoveryWithDetails.embeds[0].color === 15548997);
  assert('Failed recovery (passed:false) renders 🔴 Incident title', failedRecoveryWithDetails.embeds[0].title.startsWith('🔴 Incident:'));
  assert('Failed recovery (passed:false) renders 🔴 CRITICAL severity field', failedRecoveryWithDetails.embeds[0].fields.some(f => f.name === 'Severity' && f.value === '🔴 CRITICAL'));
  assert('Failed recovery (passed:false) renders 🔴 ACTIVE status field (NOT RESOLVED)', failedRecoveryWithDetails.embeds[0].fields.some(f => f.name === 'Status' && f.value === '🔴 ACTIVE'));
  assert('Failed recovery (passed:false) renders [CRITICAL] in notification banner', failedRecoveryWithDetails.content.includes('[CRITICAL]'));

  const failedRecoveryWithError = formatWebhookPayload(testDiscordWebhook, {
    category: 'DLQ_EXECUTION_RECENCY',
    severity: 'INFO',
    title: 'Recency recovery ping',
    message: 'Log read failure during recovery',
    error: 'ENOENT dlq_worker.log missing',
    status: 'RESOLVED'
  });
  assert('Failed recovery (error) renders Red color (15548997)', failedRecoveryWithError.embeds[0].color === 15548997);
  assert('Failed recovery (error) renders 🔴 ACTIVE status field (NOT RESOLVED)', failedRecoveryWithError.embeds[0].fields.some(f => f.name === 'Status' && f.value === '🔴 ACTIVE'));
  assert('Failed recovery (error) renders [CRITICAL] in notification banner', failedRecoveryWithError.content.includes('[CRITICAL]'));

  // 11.5: Failed delivery test with INFO severity
  const failedDeliveryTestInfo = formatWebhookPayload(testDiscordWebhook, {
    category: 'DLQ_DELIVERY_TEST',
    severity: 'INFO',
    title: 'Stage 2 Controlled Outbound Delivery Verification',
    message: 'Webhook error',
    error: 'Webhook HTTP 500 error',
    status: 'FAILED'
  });
  assert('Failed delivery test with INFO severity renders Red color (15548997)', failedDeliveryTestInfo.embeds[0].color === 15548997);
  assert('Failed delivery test with INFO severity renders 🔴 TEST FAILED status', failedDeliveryTestInfo.embeds[0].fields.some(f => f.name === 'Status' && f.value === '🔴 TEST FAILED'));
  assert('Failed delivery test with INFO severity renders [CRITICAL] in notification banner', failedDeliveryTestInfo.content.includes('[CRITICAL]'));

  // --- Section 12: Directive 54D Alert State Consistency & Discord Security Hardening ---
  console.log('\n--- Section 12: Directive 54D Alert State Consistency & Discord Security Hardening ---');

  // 12.1: Discord allowed_mentions security contract
  const discordPayload = formatWebhookPayload(testDiscordWebhook, {
    category: 'DLQ_WORKER_HEALTH',
    severity: 'CRITICAL',
    title: 'Worker crash alert',
    message: 'Worker died unexpectedly',
    status: 'ACTIVE'
  });
  assert('Discord webhook payload contains allowed_mentions object', Boolean(discordPayload.allowed_mentions));
  assert('Discord webhook allowed_mentions.parse is an empty array', Array.isArray(discordPayload.allowed_mentions.parse) && discordPayload.allowed_mentions.parse.length === 0);

  // 12.2: Mention defanging unit tests (zero-width space insertion)
  assert('@everyone is defanged', sanitizeMentions('Hello @everyone test') === 'Hello @\u200beveryone test');
  assert('@EVERYONE (case-insensitive) is defanged', sanitizeMentions('Alert @EVERYONE!') === 'Alert @\u200beveryone!');
  assert('@here is defanged', sanitizeMentions('Notice @here check') === 'Notice @\u200bhere check');
  assert('@HERE (case-insensitive) is defanged', sanitizeMentions('Attention @HERE') === 'Attention @\u200bhere');
  assert('User mention <@123456789> is defanged', sanitizeMentions('Ping <@123456789>') === 'Ping <@\u200b123456789>');
  assert('Nickname user mention <@!123456789> is defanged', sanitizeMentions('Ping <@!123456789>') === 'Ping <@\u200b123456789>');
  assert('Role mention <@&987654321> is defanged', sanitizeMentions('Notify <@&987654321>') === 'Notify <@\u200b&987654321>');

  // 12.3: Mention defanging across Discord payload elements
  const mentionInjectedPayload = formatWebhookPayload(testDiscordWebhook, {
    category: 'DLQ_CUSTOM_MONITOR',
    severity: 'CRITICAL',
    title: 'Timer failed @everyone',
    message: 'Check service <@123456789> immediately @here',
    details: { note: 'Role ping <@&987654321>' },
    status: 'ACTIVE'
  });
  assert('Discord push banner defangs @everyone', mentionInjectedPayload.content.includes('@\u200beveryone') && !mentionInjectedPayload.content.includes('@everyone'));
  assert('Discord embed title defangs @everyone', mentionInjectedPayload.embeds[0].title.includes('@\u200beveryone') && !mentionInjectedPayload.embeds[0].title.includes('@everyone'));
  assert('Discord embed description defangs @here and user mentions',
    mentionInjectedPayload.embeds[0].description.includes('@\u200bhere') &&
    mentionInjectedPayload.embeds[0].description.includes('<@\u200b123456789>') &&
    !mentionInjectedPayload.embeds[0].description.includes('@here') &&
    !mentionInjectedPayload.embeds[0].description.includes('<@123456789>')
  );
  const technicalField = mentionInjectedPayload.embeds[0].fields.find(f => f.name === 'Technical Details');
  assert('Discord embed technical details defangs role mentions',
    technicalField && technicalField.value.includes('<@\u200b&987654321>') && !technicalField.value.includes('<@&987654321>')
  );

  // 12.4: sanitizeMentions edge case safety
  assert('sanitizeMentions handles null safely', sanitizeMentions(null) === '');
  assert('sanitizeMentions handles undefined safely', sanitizeMentions(undefined) === '');
  assert('sanitizeMentions handles numbers safely', sanitizeMentions(12345) === '12345');
  assert('sanitizeMentions handles objects safely', sanitizeMentions({ text: '@everyone' }).includes('@\u200beveryone'));

  // 12.5: Canonical Alert State Resolution unit tests
  const failClosedStateNull = resolveEffectiveAlertState(null);
  assert('Null payload fails closed to CRITICAL severity', failClosedStateNull.effectiveSeverity === 'CRITICAL');
  assert('Null payload fails closed to ACTIVE status', failClosedStateNull.effectiveStatus === 'ACTIVE');

  // Promoted INFO with failed details
  const statePromotedFailed = resolveEffectiveAlertState({
    severity: 'INFO',
    status: 'ACTIVE',
    details: { passed: false }
  });
  assert('INFO with passed:false promotes to CRITICAL', statePromotedFailed.effectiveSeverity === 'CRITICAL');
  assert('INFO with passed:false has ACTIVE status', statePromotedFailed.effectiveStatus === 'ACTIVE');

  // Contradictory recovery: RESOLVED with CRITICAL
  const stateContradictoryCritical = resolveEffectiveAlertState({
    severity: 'CRITICAL',
    status: 'RESOLVED',
    details: { passed: true }
  });
  assert('Contradictory recovery (RESOLVED + CRITICAL) sets isContradictoryRecovery: true', stateContradictoryCritical.isContradictoryRecovery === true);
  assert('Contradictory recovery (RESOLVED + CRITICAL) fails closed to CRITICAL', stateContradictoryCritical.effectiveSeverity === 'CRITICAL');
  assert('Contradictory recovery (RESOLVED + CRITICAL) fails closed to ACTIVE', stateContradictoryCritical.effectiveStatus === 'ACTIVE');
  assert('Contradictory recovery (RESOLVED + CRITICAL) is NOT resolved', stateContradictoryCritical.isResolved === false);

  // Contradictory recovery: RESOLVED with HIGH
  const stateContradictoryHigh = resolveEffectiveAlertState({
    severity: 'HIGH',
    status: 'RESOLVED'
  });
  assert('Contradictory recovery (RESOLVED + HIGH) sets isContradictoryRecovery: true', stateContradictoryHigh.isContradictoryRecovery === true);
  assert('Contradictory recovery (RESOLVED + HIGH) fails closed to CRITICAL', stateContradictoryHigh.effectiveSeverity === 'CRITICAL');
  assert('Contradictory recovery (RESOLVED + HIGH) fails closed to ACTIVE', stateContradictoryHigh.effectiveStatus === 'ACTIVE');

  // Contradictory recovery: RESOLVED with failing details
  const stateContradictoryFailedDetails = resolveEffectiveAlertState({
    severity: 'INFO',
    status: 'RESOLVED',
    details: { passed: false, error: 'Database locked' }
  });
  assert('Contradictory recovery (RESOLVED + error) sets isContradictoryRecovery: true', stateContradictoryFailedDetails.isContradictoryRecovery === true);
  assert('Contradictory recovery (RESOLVED + error) fails closed to CRITICAL', stateContradictoryFailedDetails.effectiveSeverity === 'CRITICAL');
  assert('Contradictory recovery (RESOLVED + error) fails closed to ACTIVE', stateContradictoryFailedDetails.effectiveStatus === 'ACTIVE');

  // Legitimate recovery: clean RESOLVED with INFO
  const stateLegitRecovery = resolveEffectiveAlertState({
    severity: 'INFO',
    status: 'RESOLVED',
    details: { passed: true }
  });
  assert('Legitimate recovery sets isResolved: true', stateLegitRecovery.isResolved === true);
  assert('Legitimate recovery sets isContradictoryRecovery: false', stateLegitRecovery.isContradictoryRecovery === false);
  assert('Legitimate recovery has INFO severity', stateLegitRecovery.effectiveSeverity === 'INFO');
  assert('Legitimate recovery has RESOLVED status', stateLegitRecovery.effectiveStatus === 'RESOLVED');

  // Delivery test states
  const stateDeliverySuccess = resolveEffectiveAlertState({
    category: 'DLQ_DELIVERY_TEST',
    severity: 'INFO',
    status: 'ACTIVE',
    details: { passed: true }
  });
  assert('Delivery test success has VERIFIED status', stateDeliverySuccess.effectiveStatus === 'VERIFIED');
  assert('Delivery test success has INFO severity', stateDeliverySuccess.effectiveSeverity === 'INFO');

  const stateDeliveryFailed = resolveEffectiveAlertState({
    category: 'DLQ_DELIVERY_TEST',
    severity: 'INFO',
    status: 'FAILED',
    details: { passed: false }
  });
  assert('Delivery test failure has FAILED status', stateDeliveryFailed.effectiveStatus === 'FAILED');
  assert('Delivery test failure has CRITICAL severity', stateDeliveryFailed.effectiveSeverity === 'CRITICAL');

  // 12.6: End-to-end dispatchAlert canonical consistency and persistence
  const s12Dir = path.resolve(testDir, 's12_consistency');
  fs.mkdirSync(s12Dir, { recursive: true });
  const s12StateFile = path.resolve(s12Dir, 'alert_state.json');
  const s12SinkFile = path.resolve(s12Dir, 'alert_sink.jsonl');

  process.env.ALERT_STATE_FILE = s12StateFile;
  process.env.DLQ_ALERT_STATE_FILE = s12StateFile;
  process.env.DLQ_ALERT_SINK_FILE = s12SinkFile;
  delete process.env.DLQ_ALERT_WEBHOOK_URL;
  delete process.env.DLQ_ALERT_EMAIL_API_KEY;
  delete process.env.DLQ_ALERT_EMAIL_TO;

  // 12.6.1: Initial ACTIVE alert
  const initialActive = await dispatchAlert({
    category: 'DLQ_CONTRADICTORY_TEST',
    severity: 'CRITICAL',
    title: 'Initial failure',
    message: 'System is broken',
    entityId: 'test_node_1',
    status: 'ACTIVE'
  });
  assert('Initial active alert dispatched successfully', initialActive.dispatched === true);
  assert('Initial active alert result status is ACTIVE', initialActive.status === 'ACTIVE');
  assert('Initial active alert result severity is CRITICAL', initialActive.severity === 'CRITICAL');

  let s12State = JSON.parse(fs.readFileSync(s12StateFile, 'utf-8'));
  const testAlertKey = 'DLQ_CONTRADICTORY_TEST:test_node_1';
  assert('State file records initial alert as ACTIVE', s12State.alerts[testAlertKey].status === 'ACTIVE');

  // 12.6.2: Contradictory recovery dispatch attempt (status: RESOLVED + severity: CRITICAL)
  // Because effectiveStatus is ACTIVE (not RESOLVED), it matches existing state and is suppressed by cooldown
  const suppressedContradictory = await dispatchAlert({
    category: 'DLQ_CONTRADICTORY_TEST',
    severity: 'CRITICAL',
    title: 'Fake recovery @everyone',
    message: 'Claiming resolved but severity is CRITICAL',
    entityId: 'test_node_1',
    status: 'RESOLVED'
  });
  assert('Contradictory recovery does NOT bypass cooldown as a transition', suppressedContradictory.suppressed === true);
  assert('Contradictory recovery was suppressed due to deduplication cooldown', suppressedContradictory.reason.includes('Deduplicated'));

  // Verify state file was NOT corrupted to RESOLVED
  s12State = JSON.parse(fs.readFileSync(s12StateFile, 'utf-8'));
  assert('State file remains ACTIVE after contradictory recovery attempt', s12State.alerts[testAlertKey].status === 'ACTIVE');

  // 12.6.3: Forced contradictory recovery dispatch
  const forcedContradictory = await dispatchAlert({
    category: 'DLQ_CONTRADICTORY_TEST',
    severity: 'CRITICAL',
    title: 'Forced contradictory recovery @everyone',
    message: 'Claiming resolved under force but severity is CRITICAL',
    entityId: 'test_node_1',
    status: 'RESOLVED',
    force: true
  });
  assert('Forced contradictory recovery dispatched', forcedContradictory.dispatched === true);
  assert('Forced contradictory recovery result severity is canonical CRITICAL', forcedContradictory.severity === 'CRITICAL');
  assert('Forced contradictory recovery result status is canonical ACTIVE (NOT RESOLVED)', forcedContradictory.status === 'ACTIVE');

  // Verify state file persisted canonical status
  s12State = JSON.parse(fs.readFileSync(s12StateFile, 'utf-8'));
  assert('State file records ACTIVE status after forced contradictory recovery (never RESOLVED)', s12State.alerts[testAlertKey].status === 'ACTIVE');
  assert('State file records CRITICAL severity after forced contradictory recovery', s12State.alerts[testAlertKey].severity === 'CRITICAL');

  // Verify sink file payload content
  const sinkLines = fs.readFileSync(s12SinkFile, 'utf-8').trim().split('\n').map(l => JSON.parse(l));
  const lastSinkPayload = sinkLines[sinkLines.length - 1];
  assert('Sink file payload records canonical status ACTIVE', lastSinkPayload.status === 'ACTIVE');
  assert('Sink file payload records canonical severity CRITICAL', lastSinkPayload.severity === 'CRITICAL');
  assert('Sink file payload canonical object is present', Boolean(lastSinkPayload.canonical));
  assert('Sink file payload canonical.isContradictoryRecovery is true', lastSinkPayload.canonical.isContradictoryRecovery === true);

  // 12.6.4: Legitimate recovery transitions cleanly
  const legitRecovery = await dispatchAlert({
    category: 'DLQ_CONTRADICTORY_TEST',
    severity: 'INFO',
    title: 'Clean recovery verified',
    message: 'System fully recovered and all tests pass',
    entityId: 'test_node_1',
    status: 'RESOLVED'
  });
  assert('Legitimate clean recovery dispatched successfully (transition bypass)', legitRecovery.dispatched === true);
  assert('Legitimate clean recovery result status is RESOLVED', legitRecovery.status === 'RESOLVED');
  assert('Legitimate clean recovery result severity is INFO', legitRecovery.severity === 'INFO');

  s12State = JSON.parse(fs.readFileSync(s12StateFile, 'utf-8'));
  assert('State file cleanly transitions to RESOLVED on legitimate recovery', s12State.alerts[testAlertKey].status === 'RESOLVED');
  assert('State file records INFO severity on legitimate recovery', s12State.alerts[testAlertKey].severity === 'INFO');

  // 12.6.5: Delivery failure tracking records canonical state
  // Temporarily configure invalid sink to simulate delivery failure
  delete process.env.DLQ_ALERT_SINK_FILE;
  process.env.DLQ_ALERT_WEBHOOK_URL = 'ftp://invalid-protocol.edclipse.test/webhook'; // Immediate validation rejection
  const deliveryFailureResult = await dispatchAlert({
    category: 'DLQ_FAIL_SINK_TEST',
    severity: 'CRITICAL',
    title: 'Fail sink test',
    message: 'Delivery should fail',
    entityId: 'sink_fail_node',
    status: 'RESOLVED', // Contradictory recovery!
    force: true
  });
  assert('Alert with failing sink returns dispatched: false', deliveryFailureResult.dispatched === false);
  s12State = JSON.parse(fs.readFileSync(s12StateFile, 'utf-8'));
  assert('Delivery failure recorded in state.deliveryFailures', Array.isArray(s12State.deliveryFailures) && s12State.deliveryFailures.length > 0);
  const recordedFailure = s12State.deliveryFailures[s12State.deliveryFailures.length - 1];
  assert('Recorded delivery failure status is canonical ACTIVE (NOT RESOLVED)', recordedFailure.status === 'ACTIVE');
  assert('Recorded delivery failure severity is canonical CRITICAL', recordedFailure.severity === 'CRITICAL');

  // Restore env
  delete process.env.ALERT_STATE_FILE;
  delete process.env.DLQ_ALERT_STATE_FILE;
  delete process.env.DLQ_ALERT_SINK_FILE;
  delete process.env.DLQ_ALERT_WEBHOOK_URL;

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
