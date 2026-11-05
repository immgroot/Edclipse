const fs = require('fs');
const { spawnSync } = require('child_process');

const files = [
  'scripts/run_dlq_oneshot.sh',
  'scripts/dist/run_dlq_worker.cjs',
  'scripts/systemd/edclipse-dlq.service',
  'scripts/systemd/edclipse-dlq.timer'
];

for (const file of files) {
  const content = fs.readFileSync(file);
  const target = `/home/edclipse/Edclipse/${file}`;
  console.log(`Syncing ${file} -> ${target} (${content.length} bytes)...`);
  // If target exists and is read-only, make writable before overwrite, then restore read-only
  spawnSync('ssh', [
    '-o', 'BatchMode=yes',
    '-o', 'ConnectTimeout=10',
    '-o', 'StrictHostKeyChecking=no',
    'edclipse@169.58.74.10',
    `chmod 0644 ${target} 2>/dev/null || true`
  ]);
  const res = spawnSync('ssh', [
    '-o', 'BatchMode=yes',
    '-o', 'ConnectTimeout=10',
    '-o', 'StrictHostKeyChecking=no',
    'edclipse@169.58.74.10',
    `cat > ${target} && chmod ${file.endsWith('.cjs') ? '0444' : '0755'} ${target}`
  ], { input: content, timeout: 30000 });
  if (res.status === 0) {
    console.log(`  [OK] Synced ${file}`);
  } else {
    console.error(`  [FAIL] Failed to sync ${file}:`, res.stderr);
    process.exit(1);
  }
}

console.log('\nVerifying remote checksums on VPS:');
const checkRes = spawnSync('ssh', [
  '-o', 'BatchMode=yes',
  '-o', 'ConnectTimeout=10',
  '-o', 'StrictHostKeyChecking=no',
  'edclipse@169.58.74.10',
  'cd /home/edclipse/Edclipse && sha256sum scripts/run_dlq_oneshot.sh scripts/dist/run_dlq_worker.cjs'
], { encoding: 'utf-8', timeout: 30000 });
console.log(checkRes.stdout);
