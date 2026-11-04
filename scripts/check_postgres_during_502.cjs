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

console.log('=== VERIFYING POSTGRESQL LOGS DURING THE 5 EVENTS ===\n');

const windows = [
  { event: 1, start: '2026-11-04T02:49:40Z', end: '2026-11-04T02:50:10Z' },
  { event: 2, start: '2026-11-04T08:32:15Z', end: '2026-11-04T08:32:45Z' },
  { event: 3, start: '2026-11-04T08:47:05Z', end: '2026-11-04T08:47:35Z' },
  { event: 4, start: '2026-11-04T15:01:10Z', end: '2026-11-04T15:01:40Z' },
  { event: 5, start: '2026-11-04T15:18:40Z', end: '2026-11-04T15:19:10Z' },
];

for (const w of windows) {
  const logs = runHost(`docker logs --since ${w.start} --until ${w.end} edclipse_postgres 2>&1`);
  console.log(`Event ${w.event} Window [${w.start} to ${w.end}]:`);
  console.log(`  Postgres Log Output: ${logs ? logs.trim() : '(ZERO LOGS / COMPLETELY SILENT)'}\n`);
}
