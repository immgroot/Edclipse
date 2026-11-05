const fs = require('fs');
const { spawnSync } = require('child_process');

const content = fs.readFileSync('scripts/dist/run_dlq_worker.cjs', 'utf-8');
console.log('Syncing scripts/dist/run_dlq_worker.cjs to VPS (size:', content.length, 'bytes)...');

spawnSync('ssh', [
  '-o', 'StrictHostKeyChecking=no',
  'edclipse@169.58.74.10',
  'mkdir -p /home/edclipse/Edclipse/scripts/dist'
]);

const res = spawnSync('ssh', [
  '-o', 'StrictHostKeyChecking=no',
  'edclipse@169.58.74.10',
  'cat > /home/edclipse/Edclipse/scripts/dist/run_dlq_worker.cjs'
], { input: content, encoding: 'utf-8' });

if (res.status === 0) {
  console.log('[OK] Successfully synced scripts/dist/run_dlq_worker.cjs to VPS');
} else {
  console.error('[FAIL] Sync failed:', res.stderr);
}
