const { spawnSync } = require('child_process');

function runHost(cmd) {
  const result = spawnSync('ssh', [
    '-o', 'StrictHostKeyChecking=no',
    '-o', 'BatchMode=yes',
    'edclipse@169.58.74.10',
    cmd
  ], { encoding: 'utf-8', timeout: 30000 });
  return result.stdout ? result.stdout.trim() : result.stderr;
}

console.log('=== FORENSIC DEEP-DIVE INTO THE 5 CADDY 502 EVENTS ===\n');

// 1. Get exact logs for the 5 events from caddy
const caddy502s = runHost(`docker logs --since 2026-11-03T10:24:35Z edclipse_caddy 2>&1 | grep -E '"status":5[0-9]{2}'`);
console.log('Caddy 502 Raw JSON Entries:');
console.log(caddy502s);

// Parse the entries
const lines = caddy502s.split('\n').filter(Boolean);
for (let i = 0; i < lines.length; i++) {
  try {
    const entry = JSON.parse(lines[i]);
    const ts = new Date(entry.ts * 1000).toISOString();
    console.log(`\nEvent ${i+1}:`);
    console.log(`  Timestamp (UTC): ${ts}`);
    console.log(`  Remote IP: ${entry.request.remote_ip}`);
    console.log(`  Method / URI: ${entry.request.method} ${entry.request.uri}`);
    console.log(`  Host: ${entry.request.host}`);
    console.log(`  Headers:`, JSON.stringify(entry.request.headers));
    console.log(`  Error Message: ${entry.msg}`);
    console.log(`  Error Trace: ${entry.err_trace}`);
    console.log(`  Duration: ${entry.duration}s`);
  } catch (e) {
    console.log(`  Parse error: ${e.message}`);
  }
}
