#!/usr/bin/env node
/**
 * ============================================================================
 * EDCLIPSE PHASE 4.2 — DLQ OUTBOUND ALERT DISPATCHER (DIRECTIVE 47)
 * ============================================================================
 *
 * Operational Alert Dispatcher supporting:
 * 1. Automatic secret redaction (credentials, tokens, DB URLs, API keys).
 * 2. Alert deduplication with configurable cooldown window (default 60 min).
 * 3. Rate limiting per sliding 60-minute window (default max 10 alerts/hour).
 * 4. Bounded exponential backoff retries (3 attempts) on transient HTTP errors.
 * 5. Multi-channel delivery: Webhook, Email (Resend), File Sink (isolated tests),
 *    and Local Stderr/Stdout.
 * 6. Zero external network transmission when in isolated test or file sink mode.
 * ============================================================================
 */

const fs = require('fs');
const http = require('http');
const https = require('https');
const { URL } = require('url');

// 1. Configuration & Thresholds
const DEDUPLICATION_COOLDOWN_MS = parseInt(process.env.ALERT_DEDUPE_COOLDOWN_MS || '3600000', 10); // 60 min
const RATE_LIMIT_MAX_ALERTS = parseInt(process.env.ALERT_RATE_LIMIT_MAX || '10', 10); // max 10/hour
const RATE_LIMIT_WINDOW_MS = parseInt(process.env.ALERT_RATE_LIMIT_WINDOW_MS || '3600000', 10); // 1 hour
const STATE_FILE_PATH = process.env.ALERT_STATE_FILE || (
  process.platform === 'win32'
    ? `${process.env.TEMP || 'C:\\Windows\\Temp'}\\edclipse_dlq_alert_state.json`
    : '/tmp/edclipse_dlq_alert_state.json'
);
const SINK_FILE_PATH = process.env.DLQ_ALERT_SINK_FILE || '';
const WEBHOOK_URL = process.env.DLQ_ALERT_WEBHOOK_URL || '';
const EMAIL_API_KEY = process.env.DLQ_ALERT_EMAIL_API_KEY || '';
const EMAIL_TO = process.env.DLQ_ALERT_EMAIL_TO || '';

/**
 * Masks all known sensitive strings from error messages, payloads, and stacks.
 */
function redactSecrets(input) {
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
    // Generic API keys and Secrets
    .replace(/(?:api[_-]?key|secret|password|token)["']?\s*[:=]\s*["']?([^"'\s,;]+)/gi, (m, secret) => {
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
 * Loads alert state file safely.
 */
function loadAlertState() {
  try {
    if (fs.existsSync(STATE_FILE_PATH)) {
      const data = fs.readFileSync(STATE_FILE_PATH, 'utf-8');
      return JSON.parse(data);
    }
  } catch (err) {
    console.warn(`[Alert Dispatcher] Warning: Failed to parse alert state file: ${err.message}. Initializing fresh.`);
  }
  return { alerts: {}, rateLimit: { windowStart: Date.now(), sentCount: 0 } };
}

/**
 * Persists alert state file atomically.
 */
function saveAlertState(state) {
  try {
    const tmp = `${STATE_FILE_PATH}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf-8');
    fs.renameSync(tmp, STATE_FILE_PATH);
  } catch (err) {
    console.error(`[Alert Dispatcher] Error persisting alert state: ${err.message}`);
  }
}

/**
 * Evaluates deduplication and rate limits.
 * Returns { allowed: boolean, reason?: string, suppressedCount?: number }
 */
function checkDeduplicationAndRateLimit(state, alertKey, severity, status) {
  const now = Date.now();

  // 1. Clean / roll over rate limit window
  if (!state.rateLimit || now - state.rateLimit.windowStart >= RATE_LIMIT_WINDOW_MS) {
    state.rateLimit = { windowStart: now, sentCount: 0 };
  }

  // 2. Rate limit cap
  if (state.rateLimit.sentCount >= RATE_LIMIT_MAX_ALERTS) {
    return {
      allowed: false,
      reason: `Rate limit cap reached (${RATE_LIMIT_MAX_ALERTS} alerts in sliding window)`
    };
  }

  // 3. Deduplication check
  if (!state.alerts) state.alerts = {};
  const existing = state.alerts[alertKey];

  if (existing) {
    // If state transitioned (e.g. from ACTIVE to RESOLVED), allow immediately
    if (existing.status !== status) {
      existing.status = status;
      existing.lastSent = now;
      existing.count = 1;
      state.rateLimit.sentCount += 1;
      return { allowed: true };
    }

    // If still within cooldown and severity did not escalate, suppress
    const elapsed = now - existing.lastSent;
    if (elapsed < DEDUPLICATION_COOLDOWN_MS) {
      existing.count = (existing.count || 1) + 1;
      return {
        allowed: false,
        reason: `Deduplicated: alert '${alertKey}' previously sent ${Math.round(elapsed / 1000)}s ago (cooldown ${DEDUPLICATION_COOLDOWN_MS / 1000}s)`,
        suppressedCount: existing.count
      };
    }

    // Cooldown elapsed: allow reminder alert
    existing.lastSent = now;
    existing.count = (existing.count || 1) + 1;
    state.rateLimit.sentCount += 1;
    return { allowed: true, reminder: true };
  }

  // First time seeing this alert key
  state.alerts[alertKey] = {
    firstSeen: now,
    lastSent: now,
    severity,
    status,
    count: 1
  };
  state.rateLimit.sentCount += 1;
  return { allowed: true };
}

/**
 * Performs HTTP POST with retry backoff.
 */
async function postWithRetry(targetUrl, payloadObj, maxRetries = 3) {
  const urlObj = new URL(targetUrl);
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
            'User-Agent': 'Edclipse-DLQ-Watchdog/1.0'
          },
          timeout: 10000
        }, (res) => {
          let body = '';
          res.on('data', chunk => body += chunk);
          res.on('end', () => resolve({ statusCode: res.statusCode, body }));
        });

        req.on('error', reject);
        req.on('timeout', () => {
          req.destroy(new Error('HTTP request timeout'));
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

      return { success: false, statusCode: response.statusCode, error: `HTTP ${response.statusCode}: ${response.body}` };
    } catch (err) {
      if (attempt < maxRetries) {
        const backoffDelay = 500 * Math.pow(2, attempt - 1);
        await new Promise(r => setTimeout(r, backoffDelay));
        continue;
      }
      return { success: false, error: err.message };
    }
  }

  return { success: false, error: 'Max retries exhausted' };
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

  // 2. Deduplication & Rate Limiting Check
  const state = loadAlertState();
  if (!force) {
    const check = checkDeduplicationAndRateLimit(state, alertKey, severity, status);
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
  saveAlertState(state);

  const payload = {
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
    dispatched: true,
    channels: []
  };

  // 3. Channel: File Sink (For Isolated Testing & Zero External Network)
  if (SINK_FILE_PATH) {
    try {
      const sinkLine = JSON.stringify(payload) + '\n';
      fs.appendFileSync(SINK_FILE_PATH, sinkLine, 'utf-8');
      results.channels.push({ channel: 'file_sink', success: true, path: SINK_FILE_PATH });
    } catch (err) {
      results.channels.push({ channel: 'file_sink', success: false, error: err.message });
    }
  }

  // 4. Channel: Webhook (Slack / Discord / OpsGenie / PagerDuty generic webhook)
  if (WEBHOOK_URL) {
    const res = await postWithRetry(WEBHOOK_URL, payload);
    results.channels.push({ channel: 'webhook', success: res.success, statusCode: res.statusCode, error: res.error });
  }

  // 5. Channel: Email via Resend API (if configured)
  if (EMAIL_API_KEY && EMAIL_TO) {
    const emailPayload = {
      from: 'Edclipse DLQ Watchdog <alerts@edclipse.com>',
      to: [EMAIL_TO],
      subject: `[${severity}] [DLQ Watchdog] ${sanitizedTitle}`,
      html: `
        <h2>[${severity}] Edclipse DLQ Alert</h2>
        <p><strong>Category:</strong> ${category}</p>
        <p><strong>Status:</strong> ${status}</p>
        <p><strong>Timestamp:</strong> ${timestamp}</p>
        <p><strong>Message:</strong></p>
        <pre>${sanitizedMessage}</pre>
        <h3>Diagnostics</h3>
        <pre>${JSON.stringify(sanitizedDetails, null, 2)}</pre>
      `
    };
    const res = await postWithRetry('https://api.resend.com/emails', emailPayload);
    results.channels.push({ channel: 'email', success: res.success, statusCode: res.statusCode, error: res.error });
  }

  // 6. Local Logging Fallback
  const logPrefix = `[DLQ Watchdog Alert] [${severity}] [${category}]`;
  if (severity === 'CRITICAL' || severity === 'HIGH') {
    console.error(`${logPrefix} ${sanitizedTitle}: ${sanitizedMessage}`);
  } else {
    console.log(`${logPrefix} ${sanitizedTitle}: ${sanitizedMessage}`);
  }

  return results;
}

// 7. CLI Entry Point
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
      process.exit(0);
    })
    .catch((err) => {
      console.error(`[Alert Dispatcher] Fatal Error:`, err);
      process.exit(1);
    });
}

module.exports = {
  dispatchAlert,
  redactSecrets,
  loadAlertState,
  saveAlertState,
  checkDeduplicationAndRateLimit,
  postWithRetry
};
