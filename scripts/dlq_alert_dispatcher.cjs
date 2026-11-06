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
  return process.env.ALERT_STATE_FILE || process.env.DLQ_ALERT_STATE_FILE || (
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
 * Sanitizes untrusted user/system text to prevent accidental or malicious Discord mentions.
 * Defangs @everyone, @here, user mentions (<@123>, <@!123>), and role mentions (<@&123>)
 * by inserting a zero-width space (\u200b).
 */
function sanitizeMentions(input) {
  if (input === null || input === undefined) return '';
  if (typeof input !== 'string') {
    try {
      input = JSON.stringify(input);
    } catch {
      input = String(input);
    }
  }
  return input
    .replace(/@everyone/gi, '@\u200beveryone')
    .replace(/@here/gi, '@\u200bhere')
    .replace(/<@!?(\d+)>/g, '<@\u200b$1>')
    .replace(/<@&(\d+)>/g, '<@\u200b&$1>');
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
 * Deterministic metadata and operational guidance for DLQ watchdog dimensions.
 * Strictly rule-based (no external LLMs or dynamic inference).
 */
const DIMENSION_METADATA = {
  TIMER_STATUS: {
    component: 'DLQ Background Timer (edclipse-dlq.timer)',
    service: 'edclipse-dlq.timer',
    problemTitle: 'Scheduled DLQ Queue Timer Inactive or Disabled',
    incidentTitle: 'DLQ Timer Inactive — Scheduled Triggers Suspended',
    explanation: 'The systemd timer governing scheduled DLQ background worker execution (edclipse-dlq.timer) is inactive or disabled.',
    recoveryExplanation: 'The systemd timer unit (edclipse-dlq.timer) is confirmed active and enabled. Scheduled timer triggers are armed in systemd.',
    operationalImpact: 'Observed: Background DLQ timer is down. Potential impact: If webhook retries are pending, their scheduled execution will not trigger automatically until the timer is restored. Real-time payment processing availability is not verified by this dimension.',
    recoveryImpact: 'Scheduled background trigger armed. Downstream worker execution recency is evaluated separately.',
    recommendedActions: [
      'Inspect timer unit status: systemctl status edclipse-dlq.timer',
      'Review recent timer journal logs: journalctl -u edclipse-dlq.timer -n 50 --no-pager',
      'Verify systemd timer schedules: systemctl list-timers edclipse-dlq.timer',
      'If remediation is required, consult the approved runbook under separate founder authorization.'
    ]
  },
  EXECUTION_RECENCY: {
    component: 'DLQ Execution Schedule & Recency',
    service: 'edclipse-dlq.timer / dlq_worker',
    problemTitle: 'DLQ Worker Execution Threshold Exceeded',
    incidentTitle: 'DLQ Worker Execution Stalled (>20m Since Last Completion)',
    explanation: 'The DLQ worker has not logged a completed execution marker within the configured 20-minute threshold. The worker may be delayed, aborted, or failing prior to logging completion.',
    recoveryExplanation: 'A completed execution marker was observed in dlq_worker.log within the 20-minute threshold window.',
    operationalImpact: 'Observed: DLQ worker run recency threshold exceeded. Potential impact: If pending dead-letter jobs exist, their processing may be delayed. Queue depth and payment state require independent inspection.',
    recoveryImpact: 'Worker completion observed within 20-minute threshold. Queue clearance is evaluated separately.',
    recommendedActions: [
      'Check DLQ service status: systemctl status edclipse-dlq.service',
      'Inspect worker execution log: tail -n 100 /home/edclipse/Edclipse/logs/dlq_worker.log',
      'Verify active timer triggers: systemctl list-timers edclipse-dlq.timer'
    ]
  },
  WORKER_HEALTH: {
    component: 'DLQ Worker Process (edclipse-dlq.service)',
    service: 'edclipse-dlq.service',
    problemTitle: 'DLQ Worker Service Abnormal Termination',
    incidentTitle: 'DLQ Worker Terminated with Non-Zero Exit Status',
    explanation: 'The systemd service edclipse-dlq.service exited with a non-zero status code or an abnormal systemd result state during its most recent invocation.',
    recoveryExplanation: 'The DLQ worker service completed its most recent execution with exit status 0 (Result=success).',
    operationalImpact: 'Observed: Worker process failure during last invocation. Potential impact: If jobs were being processed, the active queue pass was interrupted. Job retry states and database connectivity require verification.',
    recoveryImpact: 'Most recent worker invocation completed with exit status 0. Subsequent queue passes will evaluate pending jobs.',
    recommendedActions: [
      'Inspect failure journal logs: journalctl -u edclipse-dlq.service -n 100 --no-pager',
      'Review worker log output: tail -n 100 /home/edclipse/Edclipse/logs/dlq_worker.log',
      'Verify container dependencies via read-only inspection: docker ps -a --filter name=edclipse_dlq'
    ]
  },
  CONTAINER_CLEANUP: {
    component: 'Docker Ephemeral Container Lifecycle',
    service: 'docker / edclipse_dlq',
    problemTitle: 'Residual Ephemeral DLQ Container Detected',
    incidentTitle: 'DLQ Ephemeral Container Not Removed Post-Execution',
    explanation: 'One or more Docker containers matching the DLQ worker naming filter were detected in stopped, exited, or dead state outside of an active execution window.',
    recoveryExplanation: 'Host Docker inspection confirmed 0 residual or uncollected DLQ worker containers.',
    operationalImpact: 'Observed: Uncollected container on host. Potential impact: Accumulation of residual containers could consume Docker namespace resources and disk space over time. Core web service is not immediately affected.',
    recoveryImpact: 'No residual worker containers detected on Docker host.',
    recommendedActions: [
      'Inspect container list (read-only): docker ps -a --filter name=edclipse_dlq',
      'Inspect container state: docker inspect <container_id> --format "{{.State.Status}} (ExitCode: {{.State.ExitCode}})"',
      'If container removal is necessary, follow the approved maintenance runbook under separate founder authorization. Do not execute disruptive removals directly.'
    ]
  },
  QUARANTINED_JOBS: {
    component: 'Quarantined DLQ Jobs Ledger',
    service: 'PostgreSQL / DLQJob',
    problemTitle: 'DLQ Jobs Quarantined After Exhausting Retries',
    incidentTitle: 'Dead-Letter Webhook Jobs Quarantined (Max Retries Exceeded)',
    explanation: 'One or more dead-letter jobs reached status EXHAUSTED_QUARANTINED in the PaymentDeadLetterJob table after exhausting automated retry attempts.',
    recoveryExplanation: 'Zero jobs currently hold status EXHAUSTED_QUARANTINED in the PaymentDeadLetterJob table.',
    operationalImpact: 'Observed: Quarantined jobs detected in database. Potential impact: Webhook events that exhausted retries require manual inspection. Specific student enrollment or payment effect is unknown until payloads are audited.',
    recoveryImpact: 'No jobs currently in EXHAUSTED_QUARANTINED state. Existing resolved or pending jobs remain governed by their respective lifecycles.',
    recommendedActions: [
      'List quarantined jobs (read-only): node scripts/dlq_recovery.cjs --list-quarantined',
      'Inspect job error details and metadata in read-only audit view.',
      'Do not replay or mutate jobs without separate founder authorization and an approved runbook under Master Rule 18.'
    ]
  },
  FINANCIAL_INTEGRITY: {
    component: 'Double-Entry Ledger & Enrollment Immutability',
    service: 'PostgreSQL / Orders & Ledger',
    problemTitle: 'Financial Integrity Assertion Discrepancy',
    incidentTitle: 'Financial Ledger / Enrollment Invariant Discrepancy',
    explanation: 'Automated invariant verification in verify_financial_integrity.cjs detected a discrepancy or failed to complete across one or more checks.',
    recoveryExplanation: 'All 10 financial invariant checks in verify_financial_integrity.cjs completed with passing status on the live database.',
    operationalImpact: 'Observed: Invariant verification failure. Potential impact: Discrepancy detected in ledger balances, settled lines, or enrollment consistency. Business and payment status require immediate read-only audit. Downstream reconciliation state is unverified.',
    recoveryImpact: 'All 10 automated financial integrity assertions verified passing. Continuous transaction consistency requires ongoing observation.',
    recommendedActions: [
      'Execute diagnostic check in read-only mode: node scripts/verify_financial_integrity.cjs',
      'Review invariant check breakdown and discrepancy details from diagnostic output.',
      'Engage Master Rule 18 standdown immediately. Zero database writes, schema changes, or payment mutations without explicit founder authorization.'
    ]
  },
  DLQ_DELIVERY_TEST: {
    component: 'Watchdog Outbound Alert Subsystem',
    service: 'dlq_alert_dispatcher',
    problemTitle: 'Monitoring Outbound Delivery Test',
    incidentTitle: 'Monitoring Connection Verified',
    explanation: 'Authorized synthetic operational ping testing outbound webhook delivery from the EDCLIPSE DLQ Watchdog to Discord.',
    recoveryExplanation: 'Monitoring delivery test verified.',
    operationalImpact: 'None. Synthetic delivery test verified outbound connectivity.',
    recoveryImpact: 'None. Outbound connectivity established.',
    recommendedActions: [
      'None required. Outbound notification connectivity verified.'
    ]
  }
};

/**
 * Truncates string to maxLen and appends truncation indicator if exceeded.
 */
function truncateField(str, maxLen = 1024) {
  if (str === null || str === undefined) return '';
  const s = String(str).trim();
  if (s.length <= maxLen) return s;
  return s.slice(0, maxLen - 16) + '... [truncated]';
}

/**
 * Formats technical diagnostic details into a clean markdown block.
 */
function formatTechnicalDetails(details) {
  if (!details) return '';
  let str = '';
  if (typeof details === 'string') {
    str = details.trim();
  } else if (typeof details === 'object') {
    const lines = [];
    if (details.dimension) lines.push(`Dimension: ${details.dimension}`);
    if (details.passed !== undefined) lines.push(`Check Passed: ${details.passed}`);
    if (details.details && typeof details.details === 'string') lines.push(`Details: ${details.details}`);
    if (details.error) lines.push(`Error: ${details.error}`);
    if (details.exitCode !== undefined) lines.push(`Exit Code: ${details.exitCode}`);
    if (details.serviceResult) lines.push(`Service Result: ${details.serviceResult}`);
    if (details.invocationId) lines.push(`Invocation ID: ${details.invocationId}`);
    if (details.active !== undefined && details.enabled !== undefined) {
      lines.push(`State: active=${details.active}, enabled=${details.enabled}`);
    }
    if (details.quarantinedCount !== undefined) lines.push(`Quarantined Count: ${details.quarantinedCount}`);
    if (details.residualContainers !== undefined) lines.push(`Residual Containers: ${details.residualContainers}`);
    if (details.inFlight) lines.push(`In-Flight: true`);
    if (lines.length > 0) {
      str = lines.join('\n');
    } else {
      try {
        str = JSON.stringify(details, null, 2);
      } catch {
        str = String(details);
      }
    }
  } else {
    str = String(details).trim();
  }

  str = redactSecrets(sanitizeMentions(str.trim()));
  if (!str || str === '{}') return '';

  const maxContentLen = 950;
  if (str.length > maxContentLen) {
    str = str.slice(0, maxContentLen - 16) + '\n... [truncated]';
  }
  return '```yaml\n' + str + '\n```';
}

/**
 * Resolves dimension key from category or entityId.
 */
function resolveDimensionKey(category, entityId) {
  const cat = (category || '').toUpperCase().trim();
  const ent = (entityId || '').toUpperCase().trim();

  const keys = [
    'TIMER_STATUS',
    'EXECUTION_RECENCY',
    'WORKER_HEALTH',
    'CONTAINER_CLEANUP',
    'QUARANTINED_JOBS',
    'FINANCIAL_INTEGRITY',
    'DLQ_DELIVERY_TEST'
  ];

  for (const k of keys) {
    if (cat === k || cat === `DLQ_${k}` || ent === k || ent === `DLQ_${k}`) {
      return k;
    }
  }
  return null;
}

/**
 * Resolves the canonical, validated effective alert state.
 * Enforces fail-closed invariants across severity, status, visual presentation,
 * deduplication, and persistence.
 *
 * Invariants:
 * 1. Any explicitly failed check (passed: false, status: FAILED/ERROR, error present)
 *    is promoted to an active failure (CRITICAL if INFO/CRITICAL/HIGH; WARNING if WARNING).
 * 2. Contradictory recoveries (status: RESOLVED with CRITICAL/HIGH severity or failed details)
 *    fail closed to ACTIVE failure (never RESOLVED).
 * 3. Successful delivery tests render as VERIFIED; failed delivery tests as TEST FAILED.
 * 4. Legitimate recoveries (RESOLVED + passing details + no errors + non-critical)
 *    render as RESOLVED with INFO severity.
 */
function resolveEffectiveAlertState(payload) {
  if (!payload || typeof payload !== 'object') {
    return {
      isDeliveryTest: false,
      isDeliveryTestSuccess: false,
      isDeliveryTestFailed: false,
      isResolved: false,
      hasFailedDetails: true,
      isContradictoryRecovery: false,
      visualState: 'CRITICAL',
      color: 15548997,
      effectiveSeverity: 'CRITICAL',
      effectiveStatus: 'ACTIVE'
    };
  }

  const isDeliveryTest = Boolean(
    payload.category === 'DLQ_DELIVERY_TEST' ||
    payload.title === 'Stage 2 Controlled Outbound Delivery Verification'
  );

  const rawSeverity = (typeof payload.severity === 'string' ? payload.severity.trim().toUpperCase() : 'WARNING');
  const validSeverities = ['INFO', 'WARNING', 'HIGH', 'CRITICAL'];
  const normalizedSeverity = validSeverities.includes(rawSeverity) ? rawSeverity : 'WARNING';

  const rawStatus = (typeof payload.status === 'string' ? payload.status.trim().toUpperCase() : 'ACTIVE');
  const normalizedStatus = (rawStatus === 'RESOLVED') ? 'RESOLVED' : (rawStatus === 'FAILED' || rawStatus === 'ERROR') ? 'FAILED' : 'ACTIVE';

  // Explicitly failed health checks or error states must never be represented as successful or informational
  const hasFailedDetails = Boolean(
    normalizedStatus === 'FAILED' ||
    (payload.details && typeof payload.details === 'object' && (
      payload.details.passed === false ||
      payload.details.status === 'FAILED' ||
      payload.details.status === 'ERROR'
    )) ||
    (payload.details && typeof payload.details === 'object' && Boolean(payload.details.error)) ||
    (typeof payload.error === 'string' && payload.error.trim().length > 0) ||
    (payload.error && typeof payload.error !== 'string')
  );

  // Contradictory recovery: claim of RESOLVED accompanied by CRITICAL/HIGH severity or failed evidence
  const isContradictoryRecovery = Boolean(
    normalizedStatus === 'RESOLVED' && (
      normalizedSeverity === 'CRITICAL' ||
      normalizedSeverity === 'HIGH' ||
      hasFailedDetails
    )
  );

  const isDeliveryTestSuccess = isDeliveryTest && !hasFailedDetails && normalizedSeverity !== 'CRITICAL' && normalizedSeverity !== 'HIGH';
  const isDeliveryTestFailed = isDeliveryTest && (hasFailedDetails || normalizedSeverity === 'CRITICAL' || normalizedSeverity === 'HIGH');

  // Recovery must be explicitly RESOLVED, free of failed details, free of contradictions, and not a delivery test
  const isResolved = normalizedStatus === 'RESOLVED' && !hasFailedDetails && !isContradictoryRecovery && !isDeliveryTest;

  // Visual State & Effective Severity & Effective Status Determination
  let visualState = 'WARNING';
  let color = 16096779; // Amber (0xF59E0B)
  let effectiveSeverity = normalizedSeverity;
  let effectiveStatus = normalizedStatus;

  if (hasFailedDetails || isContradictoryRecovery) {
    effectiveStatus = isDeliveryTest ? 'FAILED' : 'ACTIVE';
    if (normalizedSeverity === 'WARNING' && !isContradictoryRecovery) {
      visualState = 'WARNING';
      color = 16096779; // Amber (0xF59E0B)
      effectiveSeverity = 'WARNING';
    } else {
      visualState = 'CRITICAL';
      color = 15548997; // Red (0xED4245)
      effectiveSeverity = 'CRITICAL';
    }
  } else if (isDeliveryTestSuccess) {
    visualState = 'SUCCESS';
    color = 3066993; // Green (0x2ECC71)
    effectiveSeverity = 'INFO';
    effectiveStatus = 'VERIFIED';
  } else if (isResolved) {
    visualState = 'SUCCESS';
    color = 3066993; // Green (0x2ECC71)
    effectiveSeverity = 'INFO';
    effectiveStatus = 'RESOLVED';
  } else if (normalizedSeverity === 'CRITICAL' || normalizedSeverity === 'HIGH' || isDeliveryTestFailed) {
    visualState = 'CRITICAL';
    color = 15548997; // Red (0xED4245)
    effectiveSeverity = 'CRITICAL';
    effectiveStatus = isDeliveryTest ? 'FAILED' : 'ACTIVE';
  } else if (normalizedSeverity === 'INFO') {
    visualState = 'INFO';
    color = 3066993; // Green (0x2ECC71)
    effectiveSeverity = 'INFO';
    effectiveStatus = 'ACTIVE';
  }

  return {
    isDeliveryTest,
    isDeliveryTestSuccess,
    isDeliveryTestFailed,
    isResolved,
    hasFailedDetails,
    isContradictoryRecovery,
    visualState,
    color,
    effectiveSeverity,
    effectiveStatus
  };
}

/**
 * Formats rich native Discord embed with high visual polish, clear operational hierarchy,
 * and deterministic guidance across all 6 dimensions.
 */
function formatDiscordPayload(payload) {
  const canonical = (payload && payload.canonical) ? payload.canonical : resolveEffectiveAlertState(payload);
  const {
    isDeliveryTest,
    isDeliveryTestSuccess,
    isDeliveryTestFailed,
    isResolved,
    visualState,
    color,
    effectiveSeverity,
    effectiveStatus
  } = canonical;

  const dimKey = resolveDimensionKey(payload.category, payload.entityId);
  const meta = dimKey ? DIMENSION_METADATA[dimKey] : null;

  // Determine Title
  let embedTitle = '';
  if (isDeliveryTestSuccess) {
    embedTitle = '🟢 Monitoring Connection Verified';
  } else if (isDeliveryTestFailed) {
    embedTitle = '🔴 Incident: Outbound Delivery Test Failed';
  } else if (isResolved) {
    const comp = meta ? meta.component : (payload.entityId || payload.category || 'DLQ Component');
    embedTitle = `🟢 ${comp}: Operational Recovery Confirmed`;
  } else if (visualState === 'CRITICAL') {
    embedTitle = meta ? `🔴 Incident: ${meta.incidentTitle}` : `🔴 Incident: ${payload.title || 'Operational Watchdog Failure'}`;
  } else if (visualState === 'WARNING') {
    embedTitle = meta ? `🟡 Warning: ${meta.problemTitle}` : `🟡 Warning: ${payload.title || 'Operational Watchdog Anomaly'}`;
  } else {
    embedTitle = `🟢 Info: ${payload.title || 'Operational Notification'}`;
  }

  // Determine Description (Human explanation)
  let description = '';
  if (isDeliveryTestSuccess) {
    description = meta ? meta.explanation : 'Authorized synthetic operational ping testing outbound webhook delivery from the EDCLIPSE DLQ Watchdog to Discord.';
  } else if (isDeliveryTestFailed) {
    description = 'Synthetic operational delivery test encountered an error or failed to verify outbound connectivity.';
  } else if (isResolved) {
    description = meta ? meta.recoveryExplanation : (payload.message || 'Operational check returned to passing threshold.');
  } else if (meta) {
    description = meta.explanation;
  } else {
    description = payload.message || 'Watchdog detected an operational anomaly.';
  }

  // Component Name
  const componentName = meta ? meta.component : (payload.entityId || payload.category || 'DLQ Operational Watchdog Subsystem');

  // Operational Impact (Separate observed facts from potential consequences)
  let operationalImpact = '';
  if (isDeliveryTestSuccess) {
    operationalImpact = meta ? meta.operationalImpact : 'None. Synthetic operational test verified outbound connectivity.';
  } else if (isDeliveryTestFailed) {
    operationalImpact = 'Synthetic test failure. External alerting delivery pipeline requires inspection.';
  } else if (isResolved) {
    operationalImpact = meta ? meta.recoveryImpact : 'Monitored health check returned to passing threshold.';
  } else if (meta) {
    operationalImpact = meta.operationalImpact;
  } else {
    operationalImpact = 'Unverified operational state. Review diagnostic output to assess potential impact.';
  }

  // Action Required / Recommended Investigation / Immediate Recommended Action
  let actionHeading = 'Action Required';
  let actionValue = 'None required.';
  if (isDeliveryTestSuccess) {
    actionHeading = 'Action Required';
    actionValue = 'None required. Outbound notification connectivity verified.';
  } else if (isDeliveryTestFailed) {
    actionHeading = 'Immediate Recommended Action';
    actionValue = '1. Inspect outbound alert dispatcher logs: `tail -n 100 /home/edclipse/Edclipse/logs/dlq_watchdog.log`\n2. Verify webhook URL configuration and network egress.';
  } else if (isResolved) {
    actionHeading = 'Action Required';
    actionValue = 'None required. Monitored health check returned to passing threshold.';
  } else if (visualState === 'CRITICAL') {
    actionHeading = 'Immediate Recommended Action';
    actionValue = meta
      ? meta.recommendedActions.map((a, i) => `${i + 1}. ${a}`).join('\n')
      : '1. Inspect watchdog logs (read-only): `tail -n 100 /home/edclipse/Edclipse/logs/dlq_watchdog.log`\n2. Check systemd unit status: `systemctl status edclipse-dlq-watchdog.service`\n3. Read-only diagnostic investigation only. Any remediation requires separate founder authorization.';
  } else if (visualState === 'WARNING') {
    actionHeading = 'Recommended Investigation';
    actionValue = meta
      ? meta.recommendedActions.map((a, i) => `${i + 1}. ${a}`).join('\n')
      : '1. Inspect watchdog logs (read-only): `tail -n 100 /home/edclipse/Edclipse/logs/dlq_watchdog.log`\n2. Consult approved runbook under founder authorization.';
  } else {
    actionHeading = 'Action Required';
    actionValue = 'None required. Informational notice for operator awareness.';
  }

  // Technical Details
  const technicalDetails = formatTechnicalDetails(payload.details || payload.message);

  // Status and Severity Badges
  // Consistency Invariants:
  // - Successful delivery test: 🟢 VERIFIED
  // - Failed delivery test: 🔴 TEST FAILED
  // - Confirmed recovery: 🟢 RESOLVED
  // - Active critical incident: 🔴 ACTIVE
  // - Active warning incident: 🟡 ACTIVE
  // - Generic informational: ℹ️ INFORMATIONAL
  let statusBadge = '🔴 ACTIVE';
  if (isDeliveryTestSuccess) {
    statusBadge = '🟢 VERIFIED';
  } else if (isDeliveryTestFailed) {
    statusBadge = '🔴 TEST FAILED';
  } else if (isResolved) {
    statusBadge = '🟢 RESOLVED';
  } else if (visualState === 'CRITICAL') {
    statusBadge = '🔴 ACTIVE';
  } else if (visualState === 'WARNING') {
    statusBadge = '🟡 ACTIVE';
  } else {
    statusBadge = 'ℹ️ INFORMATIONAL';
  }

  const severityBadge = visualState === 'CRITICAL' ? '🔴 CRITICAL' : visualState === 'WARNING' ? '🟡 WARNING' : '🟢 INFO';

  // Construct Fields
  const fields = [
    {
      name: 'Affected Component',
      value: truncateField(componentName, 256),
      inline: true
    },
    {
      name: 'Severity',
      value: truncateField(severityBadge, 256),
      inline: true
    },
    {
      name: 'Status',
      value: truncateField(statusBadge, 256),
      inline: true
    }
  ];

  if (operationalImpact) {
    fields.push({
      name: 'Operational Impact',
      value: truncateField(operationalImpact, 1024),
      inline: false
    });
  }

  if (technicalDetails) {
    fields.push({
      name: 'Technical Details',
      value: truncateField(technicalDetails, 1024),
      inline: false
    });
  }

  fields.push({
    name: truncateField(actionHeading, 256),
    value: truncateField(actionValue, 1024),
    inline: false
  });

  const environment = payload.environment || process.env.NODE_ENV || 'production';
  const serviceName = meta ? meta.service : 'dlq_watchdog';
  const incidentId = payload.entityId || payload.category || 'GEN_01';

  // Secret redaction and mention sanitization across every field and element
  const embed = {
    title: redactSecrets(sanitizeMentions(truncateField(embedTitle, 256))),
    description: redactSecrets(sanitizeMentions(truncateField(description, 4096))),
    color,
    author: {
      name: 'EDCLIPSE Production Operations',
      icon_url: 'https://edclipse.com/favicon.ico'
    },
    fields: fields.map(f => ({
      name: redactSecrets(sanitizeMentions(f.name)),
      value: redactSecrets(sanitizeMentions(f.value)),
      inline: Boolean(f.inline)
    })),
    footer: {
      text: redactSecrets(sanitizeMentions(truncateField(`Environment: ${environment} • Service: ${serviceName} • Incident ID: ${incidentId}`, 2048)))
    },
    timestamp: payload.timestamp || new Date().toISOString()
  };

  const pushBanner = redactSecrets(sanitizeMentions(truncateField(`**[${effectiveSeverity}] ${embedTitle.replace(/^[🟢🟡🔴]\s*/u, '')}**`, 2000)));

  return {
    content: pushBanner,
    embeds: [embed],
    allowed_mentions: {
      parse: []
    }
  };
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

  // Discord Webhook format (Redesigned native rich embeds)
  if (urlLower.includes('discord.com/api/webhooks') || urlLower.includes('discordapp.com/api/webhooks')) {
    return formatDiscordPayload(payload);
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

  // Directive 54D: Canonical Alert State Resolution
  const canonicalState = resolveEffectiveAlertState({
    category,
    severity,
    title: sanitizedTitle,
    message: sanitizedMessage,
    details: sanitizedDetails,
    entityId,
    status
  });
  const effectiveSeverity = canonicalState.effectiveSeverity;
  const effectiveStatus = canonicalState.effectiveStatus;

  // 2. Phase 1: Deduplication & Rate Limiting Check
  const state = loadAlertState();
  if (!force) {
    const check = evaluateAlertAllowance(state, alertKey, effectiveSeverity, effectiveStatus);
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
    severity: effectiveSeverity,
    status: effectiveStatus,
    title: sanitizedTitle,
    message: sanitizedMessage,
    details: sanitizedDetails,
    timestamp,
    environment: process.env.NODE_ENV || 'production',
    canonical: canonicalState
  };

  const results = {
    dispatched: false,
    alertKey,
    status: effectiveStatus,
    severity: effectiveSeverity,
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
        subject: `[${effectiveSeverity}] [DLQ Watchdog] ${sanitizedTitle}`,
        html: `
          <h2>[${escapeHtml(effectiveSeverity)}] Edclipse DLQ Alert</h2>
          <p><strong>Category:</strong> ${escapeHtml(category)}</p>
          <p><strong>Status:</strong> ${escapeHtml(effectiveStatus)}</p>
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
  const logPrefix = `[DLQ Watchdog Alert] [${effectiveSeverity}] [${category}]`;
  if (effectiveSeverity === 'CRITICAL' || effectiveSeverity === 'HIGH') {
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
    commitSuccessfulDelivery(state, alertKey, effectiveSeverity, effectiveStatus);
    results.dispatched = true;
    results.delivered = true;
  } else {
    // Delivery failed! Record failure in state WITHOUT consuming cooldown
    console.error(`[Alert Dispatcher] CRITICAL: All configured notification sinks failed to deliver alert '${alertKey}'. Delivery cooldown NOT consumed.`);
    if (!state.deliveryFailures) state.deliveryFailures = [];
    state.deliveryFailures.push({
      alertKey,
      severity: effectiveSeverity,
      status: effectiveStatus,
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
  escapeHtml,
  getSinkFilePath,
  getWebhookUrl,
  getEmailApiKey,
  getEmailTo,
  isTestEnv
};
