const fs = require('fs');
const path = require('path');
const sinkFile = path.resolve('./temp_sink_test.log');
const stateFile = path.resolve('./temp_state_test.json');

if (fs.existsSync(sinkFile)) fs.unlinkSync(sinkFile);
if (fs.existsSync(stateFile)) fs.unlinkSync(stateFile);

process.env.DLQ_ALERT_SINK_FILE = sinkFile;
process.env.ALERT_STATE_FILE = stateFile;
process.env.ALERT_DEDUPE_COOLDOWN_MS = '5000';
process.env.ALERT_RATE_LIMIT_MAX = '3';

const { dispatchAlert, redactSecrets } = require('../scripts/dlq_alert_dispatcher.cjs');

async function run() {
  console.log('Testing Secret Redaction:');
  const redacted = redactSecrets('Bearer eyJhbGciOiJIUzI1NiIsIn... postgresql://admin:p@ssword!@db:5432/prod key=sec_1234567890abcdef123456');
  if (redacted.includes('p@ssword') || redacted.includes('sec_1234567890abcdef123456')) {
    console.error('FAIL: Secrets not redacted properly:', redacted);
    process.exit(1);
  }
  console.log('  [PASS] Secret redaction verified.');

  console.log('Testing Deduplication & Sinks:');
  const r1 = await dispatchAlert({ category: 'TEST_CAT', severity: 'HIGH', title: 'First Alert', message: 'Hello token=secret123', entityId: 'job-1' });
  if (!r1.dispatched) {
    console.error('FAIL: r1 not dispatched');
    process.exit(1);
  }

  // Duplicate within cooldown
  const r2 = await dispatchAlert({ category: 'TEST_CAT', severity: 'HIGH', title: 'Duplicate Alert', message: 'Hello again', entityId: 'job-1' });
  if (r2.dispatched || !r2.suppressed) {
    console.error('FAIL: r2 was not suppressed for deduplication');
    process.exit(1);
  }
  console.log('  [PASS] Alert deduplication within cooldown verified.');

  // Different entity
  const r3 = await dispatchAlert({ category: 'TEST_CAT', severity: 'HIGH', title: 'Job 2 Alert', message: 'Job 2 fail', entityId: 'job-2' });
  if (!r3.dispatched) {
    console.error('FAIL: r3 not dispatched');
    process.exit(1);
  }

  // Third entity (reaches limit 3)
  const r4 = await dispatchAlert({ category: 'TEST_CAT', severity: 'HIGH', title: 'Job 3 Alert', message: 'Job 3 fail', entityId: 'job-3' });
  if (!r4.dispatched) {
    console.error('FAIL: r4 not dispatched');
    process.exit(1);
  }

  // Fourth entity (exceeds rate limit max 3)
  const r5 = await dispatchAlert({ category: 'TEST_CAT', severity: 'HIGH', title: 'Job 4 Alert', message: 'Job 4 fail', entityId: 'job-4' });
  if (r5.dispatched) {
    console.error('FAIL: r5 was not blocked by rate limit');
    process.exit(1);
  }
  console.log('  [PASS] Alert rate limiting verified.');

  const sinkContent = fs.readFileSync(sinkFile, 'utf-8');
  const lines = sinkContent.trim().split('\n');
  if (lines.length !== 3) {
    console.error(`FAIL: Expected 3 lines in sink, got ${lines.length}`);
    process.exit(1);
  }
  console.log('  [PASS] File sink recorded exactly 3 dispatched alerts.');

  fs.unlinkSync(sinkFile);
  fs.unlinkSync(stateFile);
  console.log('ALL ALERT DISPATCHER ISOLATED TESTS PASSED (100% GREEN).');
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
