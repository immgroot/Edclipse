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

console.log('=== VERIFYING WEB CONTAINER LOGS DURING AND ACROSS THE 5 EVENTS ===\n');

const windows = [
  { event: 1, start: '2026-11-04T02:49:40Z', end: '2026-11-04T02:50:10Z' },
  { event: 2, start: '2026-11-04T08:32:15Z', end: '2026-11-04T08:32:45Z' },
  { event: 3, start: '2026-11-04T08:47:05Z', end: '2026-11-04T08:47:35Z' },
  { event: 4, start: '2026-11-04T15:01:10Z', end: '2026-11-04T15:01:40Z' },
  { event: 5, start: '2026-11-04T15:18:40Z', end: '2026-11-04T15:19:10Z' },
];

for (const w of windows) {
  const logs = runHost(`docker logs --since ${w.start} --until ${w.end} edclipse_web 2>&1`);
  console.log(`Event ${w.event} Window [${w.start} to ${w.end}]:`);
  console.log(`  Web Container Log Output: ${logs ? logs.trim() : '(ZERO LOGS / COMPLETELY SILENT)'}\n`);
}

console.log('--- Search web container logs across the ENTIRE container lifetime for exploit strings ---');
console.log('Grep "Next-Action":', runHost(`docker logs edclipse_web 2>&1 | grep -i "Next-Action" || echo "Zero occurrences found"`));
console.log('Grep "bissa":', runHost(`docker logs edclipse_web 2>&1 | grep -i "bissa" || echo "Zero occurrences found"`));
console.log('Grep "aiohttp":', runHost(`docker logs edclipse_web 2>&1 | grep -i "aiohttp" || echo "Zero occurrences found"`));
console.log('Grep "chunk":', runHost(`docker logs edclipse_web 2>&1 | grep -i "chunk" || echo "Zero occurrences found"`));
console.log('Grep "502":', runHost(`docker logs edclipse_web 2>&1 | grep -i "502" || echo "Zero occurrences found"`));
