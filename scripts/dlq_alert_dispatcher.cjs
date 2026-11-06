#!/usr/bin/env node
/**
 * ============================================================================
 * EDCLIPSE PHASE 4.2 — DLQ OUTBOUND ALERT DISPATCHER (DIRECTIVE 47A REMEDIATED)
 * ============================================================================
 *
 * Operational Alert Dispatcher supporting:
 * 1. Automatic secret redaction (credentials, tokens, DB URIs, API keys, PANs)
 *    applied across all titles, messages, diagnostics, headers, and error traces.
 * 2. Two-phase delivery confirmation: Alert state is committed and cooldown is
 *    consumed ONLY after at least one configured sink confirms successful delivery.
 * 3. Rate limiting per sliding 60-minute window (default max 10 alerts/hour).
 * 4. Bounded exponential backoff retries (3 attempts) on transient HTTP errors.
 * 5. Destination validation: Enforces HTTPS for all external destinations
 *    (plain HTTP permitted strictly for localhost in test mode).
 * 6. Provider-specific webhook formatting (Slack, Discord, and Generic JSON).
 * 7. Secure state persistence with restrictive 0600 permissions.
 * ============================================================================
 */

const fs = require('fs');
const http = require('http');
const https = require('https');
const { URL } = require('url');

// Configuration & Thresholds
const DEDUPLICATION_COOLDOWN_MS = parseInt(process.env.ALERT_DEDUPE_COOLDOWN_MS || '3600000', 10); // 60 min
const RATE_LIMIT_MAX_ALERTS = parseInt(process.env.ALERT_RATE_LIMIT_MAX || '10', 10); // max 10/hour
const RATE_LIMIT_WINDOW_MS = parseInt(process.env.ALERT_RATE_LIMIT_WINDOW_MS || '3600000', 10); // 1 hour
function getStateFilePath() {
  return process.env.ALERT_STATE_FILE || (
    process.platform === 'win32'
      ? `${process.env.TEMP || 'C:\\Windows\\Temp'}\\edclipse_dlq_alert_state.json`
      : '/tmp/edclipse_dlq_alert_state.json'
  );
}
function getSinkFilePath() { return process.env.DLQ_ALERT_SINK_FILE || ''; }
function getWebhookUrl() { return process.env.DLQ_ALERT_WEBHOOK_URL || ''; }
function getEmailApiKey() { return process.env.DLQ_ALERT_EMAIL_API_KEY || ''; }
function getEmailTo() { return process.env.DLQ_ALERT_EMAIL_TO || ''; }
function isTestEnv() {
  return process.env.NODE_ENV === 'test' ||
    Boolean(process.env.DLQ_ALERT_SINK_FILE) ||
    Boolean(process.env.RESEND_API_URL) ||
    Boolean(process.env.DLQ_TEST_ENV);
}

/**
 * Masks all known sensitive strings from error messages, payloads, and stacks.
 */
function redactSecrets(input) {
  if (input === null || input === undefined) return '';
  if (typeof input !== 'string') {
    try {
      input = JSON.stringify(input);
    } catch {
      input = String(input);
    }
  }

  return input
    // Database connection strings: postgres://user:password@host...
    .replace(/(postgres(?:ql)?:\/\/[^:]+:)([^@]+)(@)/gi, '$1[REDACTED]$3')
    // Bearer tokens: Bearer abc123...
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/-]+=*/gi, '$1[REDACTED]')
    // Discord webhook URL tokens: https://discord.com/api/webhooks/<id>/<token>
    .replace(/(https?:\/\/discord(?:app)?\.com\/api\/webhooks\/\d+\/)[A-Za-z0-9_-]+/gi, '$1[REDACTED_WEBHOOK_TOKEN]')
    // Slack webhook URL tokens: https://hooks.slack.com/services/<T>/<B>/<X>
    .replace(/(https?:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9_]+\/[A-Za-z0-9_]+\/)[A-Za-z0-9_]+/gi, '$1[REDACTED_WEBHOOK_TOKEN]')
    // URL query string secrets: ?token=..., &api_key=...
    .replace(/([?&](?:token|key|api_key|secret|password|access_token|auth)=)[^&\s"'`]+/gi, '$1[REDACTED]')
    // Generic API keys and Secrets in key-value format
    .replace(/(?:api[_-]?key|secret|password|token)["']?\s*[:=]\s*["']?([^"'\s,;&]+)/gi, (m, secret) => {
      return m.replace(secret, '[REDACTED]');
    })
    // Resend / Stripe / Safepay style keys: re_123..., sec_123...
    .replace(/\b(re_[A-Za-z0-9_]{16,}|sec_[A-Za-z0-9_]{16,}|safepay_[A-Za-z0-9_]{16,})\b/gi, '[REDACTED]')
    // Private keys
    .replace(/-----BEGIN[ A-Z0-9_-]+PRIVATE KEY-----[^-]+-----END[ A-Z0-9_-]+PRIVATE KEY-----/g, '[REDACTED_PRIVATE_KEY]')
    // Credit card / PAN patterns (13-19 digits)
    .replace(/\b(?:\d{4}[ -]?){3,4}\d{1,4}\b/g, '[REDACTED_PAN]');
}

/**
 * Checks whether an IP or hostname belongs to a private / internal / link-local / loopback range.
 */
function isInternalOrUnsafeHost(hostname) {
  if (!hostname || typeof hostname !== 'string') return true;
  const host = hostname.toLowerCase().trim();

  // Loopback
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.startsWith('127.')) {
    return true;
  }
  // Unspecified
  if (host === '0.0.0.0' || host === '::') {
    return true;
  }
  // Link-local / Cloud metadata (169.254.0.0/16)
  if (host === '169.254.169.254' || host.startsWith('169.254.') || host.startsWith('fe80:')) {
    return true;
  }
  // RFC 1918 Private IPv4
  // 10.0.0.0/8
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) {
    return true;
  }
  // 172.16.0.0/12 (172.16.0.0 – 172.31.255.255)
  const m172 = host.match(/^172\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
  if (m172) {
    const octet = parseInt(m172[1], 10);
    if (octet >= 16 && octet <= 31) return true;
  }
  // 192.168.0.0/16
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host)) {
    return true;
  }
  // Common local/internal suffixes
  if (host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.localhost')) {
    return true;
  }

  return false;
}

/**
 * Validates email recipient address(es).
 * Supports single email or comma-separated list of valid emails.
 */
function validateEmailRecipient(emailStr) {
  if (!emailStr || typeof emailStr !== 'string') {
    return { valid: false, error: 'Empty or invalid email recipient string' };
  }

  const emails = emailStr.split(',').map(e => e.trim()).filter(Boolean);
  if (emails.length === 0) {
    return { valid: false, error: 'No email recipients found' };
  }

  const emailRegex = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
  for (const email of emails) {
    if (!emailRegex.test(email)) {
      return { valid: false, error: `Invalid email recipient format: '${email}'` };
    }
  }

  return { valid: true, recipients: emails };
}

/**
 * Validates email API key format (e.g., Resend API key).
 */
function validateEmailApiKey(apiKey) {
  if (!apiKey || typeof apiKey !== 'string') {
    return { valid: false, error: 'Empty or invalid API key' };
  }
  const trimmed = apiKey.trim();
  if (trimmed.length < 10) {
    return { valid: false, error: 'API key is too short (minimum 10 characters)' };
  }
  if (/[\r\n\t\s]/.test(trimmed)) {
    return { valid: false, error: 'API key contains invalid whitespace or control characters' };
  }
  return { valid: true, apiKey: trimmed };
}

/**
 * Validates destination URL security using structured URL parsing.
 * Rejects:
 * - Empty or malformed URLs
 * - Embedded credentials (username / password)
 * - Insecure protocols (must use HTTPS; HTTP allowed strictly for localhost in test env)
 * - Unsafe, internal, loopback, or cloud-metadata destinations in production (SSRF prevention)
 */
function validateDestinationUrl(urlStr) {
  if (!urlStr || typeof urlStr !== 'string') {
    return { valid: false, error: 'Empty or invalid URL string' };
  }

  let parsed;
  try {
    parsed = new URL(urlStr);
  } catch (err) {
    return { valid: false, error: `Malformed URL: ${err.message}` };
  }

  // 1. Embedded credentials check
  if (parsed.username || parsed.password) {
    return { valid: false, error: 'Embedded credentials in destination URL are prohibited' };
  }

  // 2. Protocol check
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, error: `Unsupported protocol '${parsed.protocol}'. Must use HTTPS.` };
  }

  // 3. HTTP rejection
  if (parsed.protocol === 'http:') {
    const isLocalhost = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '::1';
    if (isTestEnv() && isLocalhost) {
      return { valid: true, parsed };
    }
    return { valid: false, error: 'Insecure HTTP destination rejected. All production webhooks must use HTTPS.' };
  }

  // 4. Hostname check
  if (!parsed.hostname) {
    return { valid: false, error: 'URL is missing a valid hostname' };
  }

  // 5. SSRF / Unsafe destination check for HTTPS in production
  if (!isTestEnv()) {
    if (isInternalOrUnsafeHost(parsed.hostname)) {
      return { valid: false, error: `Unsafe or internal destination hostname '${parsed.hostname}' rejected` };
    }
  }

  return { valid: true, parsed };
}

/**
 * Loads alert state safely.
 */
function loadAlertState() {
  const stateFilePath = getStateFilePath();
  try {
    if (fs.existsSync(stateFilePath)) {
      const data = fs.readFileSync(stateFilePath, 'utf-8');
      const parsed = JSON.parse(data);
      if (parsed && typeof parsed === 'object') {
        return {
          alerts: parsed.alerts || {},
          rateLimit: parsed.rateLimit || { windowStart: Date.now(), sentCount: 0 },
          deliveryFailures: parsed.deliveryFailures || []
        };
      }
    }
  } catch (err) {
    console.warn(`[Alert Dispatcher] Warning: Failed to parse alert state file: ${err.message}. Reinitializing.`);
  }
  return { alerts: {}, rateLimit: { windowStart: Date.now(), sentCount: 0 }, deliveryFailures: [] };
}

/**
 * Persists alert state atomically with restrictive permissions (0600).
 */
function saveAlertState(state) {
  const stateFilePath = getStateFilePath();
  try {
    const tmp = `${stateFilePath}.tmp.${process.pid}.${Date.now()}`;
    const data = JSON.stringify(state, null, 2);
    // Write temporary file with 0600 mode
    fs.writeFileSync(tmp, data, { encoding: 'utf-8', mode: 0o600 });
    fs.renameSync(tmp, stateFilePath);
    if (process.platform !== 'win32') {
      try { fs.chmodSync(stateFilePath, 0o600); } catch {}
    }
  } catch (err) {
    console.error(`[Alert Dispatcher] Error persisting alert state: ${err.message}`);
  }
}

/**
 * Phase 1: Evaluates deduplication and rate limits without committing state.
 */
function evaluateAlertAllowance(state, alertKey, severity, status) {
  const now = Date.now();

  // 1. Clean / roll over rate limit window
  if (!state.rateLimit || now - state.rateLimit.windowStart >= RATE_LIMIT_WINDOW_MS) {
    state.rateLimit = { windowStart: now, sentCount: 0 };
  }

  // 2. Rate limit cap
  if (state.rateLimit.sentCount >= RATE_LIMIT_MAX_ALERTS) {
    return {
      allowed: false,
      reason: `Rate limit cap reached (${RATE_LIMIT_MAX_ALERTS} alerts in sliding 60m window)`
    };
  }

  // 3. Deduplication check
  const existing = state.alerts[alertKey];
  if (existing) {
    // If state transitioned (e.g. from ACTIVE to RESOLVED), allow immediately
    if (existing.status !== status) {
      return { allowed: true, isTransition: true };
    }

    // If still within cooldown, suppress
    const elapsed = now - existing.lastSent;
    if (elapsed < DEDUPLICATION_COOLDOWN_MS) {
      existing.suppressedCount = (existing.suppressedCount || 0) + 1;
      return {
        allowed: false,
        reason: `Deduplicated: alert '${alertKey}' previously sent ${Math.round(elapsed / 1000)}s ago (cooldown ${DEDUPLICATION_COOLDOWN_MS / 1000}s)`,
        suppressedCount: existing.suppressedCount
      };
    }

    // Cooldown elapsed: allow reminder
    return { allowed: true, isReminder: true };
  }

  return { allowed: true, isNew: true };
}

/**
 * Phase 2: Commits successful delivery to alert state.
 */
function commitSuccessfulDelivery(state, alertKey, severity, status) {
  const now = Date.now();

  if (!state.rateLimit || now - state.rateLimit.windowStart >= RATE_LIMIT_WINDOW_MS) {
    state.rateLimit = { windowStart: now, sentCount: 0 };
  }
  state.rateLimit.sentCount += 1;

  const existing = state.alerts[alertKey];
  if (existing) {
    existing.status = status;
    existing.lastSent = now;
    existing.severity = severity;
    existing.suppressedCount = 0;
    existing.sentCount = (existing.sentCount || 1) + 1;
  } else {
    state.alerts[alertKey] = {
      firstSeen: now,
      lastSent: now,
      severity,
      status,
      sentCount: 1,
      suppressedCount: 0
    };
  }
  saveAlertState(state);
}

/**
 * Safely escapes HTML special characters to prevent HTML injection in email templates.
 */
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Performs HTTP POST with retry backoff (3 attempts).
 */
async function postWithRetry(targetUrl, payloadObj, maxRetries = 3, extraHeaders = {}) {
  const validation = validateDestinationUrl(targetUrl);
  if (!validation.valid) {
    return { success: false, error: validation.error };
  }

  const urlObj = validation.parsed;
  const isHttps = urlObj.protocol === 'https:';
  const client = isHttps ? https : http;
  const payloadStr = JSON.stringify(payloadObj);

  let attempt = 0;
  while (attempt < maxRetries) {
    attempt++;
    try {
      const response = await new Promise((resolve, reject) => {
        const req = client.request(urlObj, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(payloadStr),
            'User-Agent': 'Edclipse-DLQ-Watchdog/1.0',
            ...extraHeaders
          },
          timeout: 10000
        }, (res) => {
          let body = '';
          res.on('data', chunk => body += chunk);
          res.on('end', () => resolve({ statusCode: res.statusCode, body }));
        });

        req.on('error', reject);
        req.on('timeout', () => {
          req.destroy(new Error('HTTP connection timeout (10s)'));
        });

        req.write(payloadStr);
        req.end();
      });

      if (response.statusCode >= 200 && response.statusCode < 300) {
        return { success: true, statusCode: response.statusCode };
      }

      // Retryable HTTP codes: 429 (Rate Limit) or 5xx (Server Error)
      if (response.statusCode === 429 || response.statusCode >= 500) {
        if (attempt < maxRetries) {
          const backoffDelay = 500 * Math.pow(2, attempt - 1);
          await new Promise(r => setTimeout(r, backoffDelay));
          continue;
        }
      }

      const sanitizedBody = redactSecrets(response.body);
      return { success: false, statusCode: response.statusCode, error: `HTTP ${response.statusCode}: ${sanitizedBody}` };
    } catch (err) {
      if (attempt < maxRetries) {
        const backoffDelay = 500 * Math.pow(2, attempt - 1);
        await new Promise(r => setTimeout(r, backoffDelay));
        continue;
      }
      return { success: false, error: redactSecrets(err.message) };
    }
  }

  return { success: false, error: 'Max retries exhausted' };
}

/**
 * Formats payload according to destination provider.
 */
function formatWebhookPayload(targetUrl, payload) {
  const urlLower = targetUrl.toLowerCase();

  // Slack Webhook format
  if (urlLower.includes('hooks.slack.com')) {
    const color = payload.severity === 'CRITICAL' ? '#d9534f' : payload.severity === 'HIGH' ? '#f0ad4e' : '#5bc0de';
    return {
      text: `[${payload.severity}] ${payload.title}`,
      attachments: [{
        color,
        title: payload.title,
        text: payload.message,
        fields: [
          { title: 'Category', value: payload.category, short: true },
          { title: 'Status', value: payload.status, short: true },
          { title: 'Environment', value: payload.environment, short: true },
          { title: 'Timestamp', value: payload.timestamp, short: true }
        ],
        footer: 'Edclipse DLQ Watchdog'
      }]
    };
  }

  // Discord Webhook format
  if (urlLower.includes('discord.com/api/webhooks')) {
    const color = payload.severity === 'CRITICAL' ? 14369871 : payload.severity === 'HIGH' ? 15772494 : 6013150;
    return {
      content: `**[${payload.severity}] ${payload.title}**`,
      embeds: [{
        title: payload.title,
        description: payload.message,
        color,
        fields: [
          { name: 'Category', value: payload.category, inline: true },
          { name: 'Status', value: payload.status, inline: true },
          { name: 'Timestamp', value: payload.timestamp, inline: true }
        ],
        footer: { text: `Environment: ${payload.environment}` }
      }]
    };
  }

  // Generic JSON format
  return payload;
}

/**
 * Dispatches an alert through configured sinks.
 */
async function dispatchAlert(options) {
  const {
    category = 'GENERAL_ALERT',
    severity = 'WARNING', // 'INFO' | 'WARNING' | 'HIGH' | 'CRITICAL'
    title,
    message,
    details = {},
    entityId = 'system',
    status = 'ACTIVE', // 'ACTIVE' | 'RESOLVED'
    force = false
  } = options;

  if (!title || !message) {
    throw new Error('Alert title and message are required.');
  }

  // 1. Redact all secrets in message, title, and details
  const sanitizedTitle = redactSecrets(title);
  const sanitizedMessage = redactSecrets(message);
  let sanitizedDetails = {};
  try {
    sanitizedDetails = JSON.parse(redactSecrets(JSON.stringify(details)));
  } catch {
    sanitizedDetails = { raw: redactSecrets(String(details)) };
  }

  const alertKey = `${category}:${entityId}`;
  const timestamp = new Date().toISOString();

  // 2. Phase 1: Deduplication & Rate Limiting Check
  const state = loadAlertState();
  if (!force) {
    const check = evaluateAlertAllowance(state, alertKey, severity, status);
    if (!check.allowed) {
      console.log(`[Alert Dispatcher] Alert suppressed: ${check.reason}`);
      saveAlertState(state);
      return {
        dispatched: false,
        suppressed: true,
        reason: check.reason,
        suppressedCount: check.suppressedCount
      };
    }
  }

  const rawPayload = {
    alertKey,
    category,
    severity,
    status,
    title: sanitizedTitle,
    message: sanitizedMessage,
    details: sanitizedDetails,
    timestamp,
    environment: process.env.NODE_ENV || 'production'
  };

  const results = {
    dispatched: false,
    alertKey,
    status,
    severity,
    channels: []
  };

  let anySinkSucceeded = false;
  const configuredSinks = [];
  const sinkFilePath = getSinkFilePath();
  const webhookUrl = getWebhookUrl();
  const emailApiKey = getEmailApiKey();
  const emailTo = getEmailTo();

  // 3. Channel: File Sink (For Isolated Testing & Zero External Network)
  if (sinkFilePath) {
    configuredSinks.push('file_sink');
    try {
      const sinkLine = JSON.stringify(rawPayload) + '\n';
      fs.appendFileSync(sinkFilePath, sinkLine, 'utf-8');
      results.channels.push({ channel: 'file_sink', success: true, path: sinkFilePath });
      anySinkSucceeded = true;
    } catch (err) {
      results.channels.push({ channel: 'file_sink', success: false, error: redactSecrets(err.message) });
    }
  }

  // 4. Channel: Webhook
  if (webhookUrl) {
    configuredSinks.push('webhook');
    const formattedPayload = formatWebhookPayload(webhookUrl, rawPayload);
    const res = await postWithRetry(webhookUrl, formattedPayload);
    results.channels.push({ channel: 'webhook', success: res.success, statusCode: res.statusCode, error: res.error });
    if (res.success) anySinkSucceeded = true;
  }

  // 5. Channel: Email via Resend API
  if (emailApiKey || emailTo) {
    configuredSinks.push('email');
    const keyVal = validateEmailApiKey(emailApiKey);
    const toVal = validateEmailRecipient(emailTo);

    if (!keyVal.valid) {
      results.channels.push({ channel: 'email', success: false, error: keyVal.error });
    } else if (!toVal.valid) {
      results.channels.push({ channel: 'email', success: false, error: toVal.error });
    } else {
      const emailPayload = {
        from: 'Edclipse DLQ Watchdog <alerts@edclipse.com>',
        to: toVal.recipients,
        subject: `[${severity}] [DLQ Watchdog] ${sanitizedTitle}`,
        html: `
          <h2>[${escapeHtml(severity)}] Edclipse DLQ Alert</h2>
          <p><strong>Category:</strong> ${escapeHtml(category)}</p>
          <p><strong>Status:</strong> ${escapeHtml(status)}</p>
          <p><strong>Timestamp:</strong> ${escapeHtml(timestamp)}</p>
          <p><strong>Message:</strong></p>
          <pre>${escapeHtml(sanitizedMessage)}</pre>
          <h3>Diagnostics</h3>
          <pre>${escapeHtml(JSON.stringify(sanitizedDetails, null, 2))}</pre>
        `
      };
      const resendHeaders = {
        'Authorization': `Bearer ${keyVal.apiKey}`
      };
      const resendUrl = process.env.RESEND_API_URL || 'https://api.resend.com/emails';
      const res = await postWithRetry(resendUrl, emailPayload, 3, resendHeaders);
      results.channels.push({ channel: 'email', success: res.success, statusCode: res.statusCode, error: res.error });
      if (res.success) anySinkSucceeded = true;
    }
  }

  // 6. Local Logging Fallback
  const logPrefix = `[DLQ Watchdog Alert] [${severity}] [${category}]`;
  if (severity === 'CRITICAL' || severity === 'HIGH') {
    console.error(`${logPrefix} ${sanitizedTitle}: ${sanitizedMessage}`);
  } else {
    console.log(`${logPrefix} ${sanitizedTitle}: ${sanitizedMessage}`);
  }

  // Directive 47B Safety Invariant: Fail closed if no external notification channels are configured
  if (configuredSinks.length === 0) {
    console.warn(`[Alert Dispatcher] WARNING: No external notification channels configured (DLQ_ALERT_WEBHOOK_URL, DLQ_ALERT_EMAIL_API_KEY/TO, or DLQ_ALERT_SINK_FILE required). Failing closed.`);
    results.dispatched = false;
    results.delivered = false;
    results.configured = false;
    results.error = 'No external notification channels configured';
    return results;
  }

  // 7. Phase 2: Commit Delivery Confirmation ONLY if a sink succeeded
  if (anySinkSucceeded) {
    commitSuccessfulDelivery(state, alertKey, severity, status);
    results.dispatched = true;
    results.delivered = true;
  } else {
    // Delivery failed! Record failure in state WITHOUT consuming cooldown
    console.error(`[Alert Dispatcher] CRITICAL: All configured notification sinks failed to deliver alert '${alertKey}'. Delivery cooldown NOT consumed.`);
    if (!state.deliveryFailures) state.deliveryFailures = [];
    state.deliveryFailures.push({
      alertKey,
      severity,
      attemptedAt: timestamp,
      channels: results.channels
    });
    // Keep last 50 failures max
    if (state.deliveryFailures.length > 50) state.deliveryFailures.shift();
    saveAlertState(state);
    results.dispatched = false;
    results.delivered = false;
    results.error = 'All notification sinks failed';
  }

  return results;
}

// CLI Entry Point
if (require.main === module) {
  const args = process.argv.slice(2);
  const getArg = (flag) => {
    const idx = args.indexOf(flag);
    return idx !== -1 && args[idx + 1] ? args[idx + 1] : null;
  };

  const category = getArg('--category') || 'MANUAL_TEST_ALERT';
  const severity = getArg('--severity') || 'WARNING';
  const title = getArg('--title') || 'Test DLQ Alert Title';
  const message = getArg('--message') || 'Test DLQ Alert Message';
  const entityId = getArg('--entity') || 'system';
  const status = getArg('--status') || 'ACTIVE';
  const force = args.includes('--force');

  dispatchAlert({ category, severity, title, message, entityId, status, force })
    .then((res) => {
      console.log(`[Alert Dispatcher] Result:`, JSON.stringify(res, null, 2));
      process.exit(res.dispatched ? 0 : 1);
    })
    .catch((err) => {
      console.error(`[Alert Dispatcher] Fatal Error:`, err);
      process.exit(1);
    });
}

module.exports = {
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
  escapeHtml,
  getSinkFilePath,
  getWebhookUrl,
  getEmailApiKey,
  getEmailTo,
  isTestEnv
};
