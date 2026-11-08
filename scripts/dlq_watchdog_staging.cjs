/**
 * EDCLIPSE — STAGING DLQ WATCHDOG
 * Purpose: Monitors the staging DLQ worker, staging database, and staging containers.
 * Strictly decoupled from the live production VPS and production Discord alerts.
 *
 * Governance: Master Rules 17 & 18.
 */

const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const STAGING_WEBHOOK_URL = process.env.DLQ_ALERT_WEBHOOK_URL || '';
const STAGING_SINK_FILE = process.env.DLQ_ALERT_SINK_FILE || path.join(__dirname, '..', 'logs', 'staging_alerts.json');

function runCheck() {
  console.log('[STAGING WATCHDOG] Executing staging health evaluation...');

  const checks = {
    webContainer: false,
    dbContainer: false,
    caddyContainer: false,
    timestamp: new Date().toISOString(),
  };

  try {
    const psOutput = execSync('docker ps --format "{{.Names}}\t{{.Status}}"', { encoding: 'utf8' });
    checks.webContainer = psOutput.includes('edclipse_staging_web') && psOutput.includes('Up');
    checks.dbContainer = psOutput.includes('edclipse_staging_postgres') && psOutput.includes('Up');
    checks.caddyContainer = psOutput.includes('edclipse_staging_caddy') && psOutput.includes('Up');

    console.log(`[STAGING WATCHDOG] Status: Web=${checks.webContainer}, DB=${checks.dbContainer}, Caddy=${checks.caddyContainer}`);
  } catch (err) {
    console.error('[STAGING WATCHDOG] Docker check failed:', err.message);
  }

  // Record to sink
  try {
    fs.mkdirSync(path.dirname(STAGING_SINK_FILE), { recursive: true });
    fs.appendFileSync(STAGING_SINK_FILE, JSON.stringify(checks) + '\n', 'utf8');
  } catch (e) {
    console.warn('[STAGING WATCHDOG] Could not append to sink file:', e.message);
  }

  return checks;
}

if (require.main === module) {
  runCheck();
}

module.exports = { runCheck };
