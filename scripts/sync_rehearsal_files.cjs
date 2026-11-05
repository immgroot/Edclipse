const fs = require('fs');
const { spawnSync } = require('child_process');

function syncFile(localPath, remotePath) {
  const content = fs.readFileSync(localPath, 'utf-8');
  console.log(`Syncing ${localPath} -> ${remotePath} (${content.length} bytes)...`);
  const res = spawnSync('ssh', [
    '-o', 'StrictHostKeyChecking=no',
    'edclipse@169.58.74.10',
    `cat > ${remotePath}`
  ], { input: content, encoding: 'utf-8' });
  if (res.status === 0) {
    console.log(`[OK] Synced ${localPath}`);
  } else {
    console.error(`[FAIL] Sync failed: ${res.stderr}`);
    process.exit(1);
  }
}

syncFile('scripts/dist/run_dlq_worker.cjs', '/home/edclipse/Edclipse/scripts/dist/run_dlq_worker.cjs');
syncFile('scripts/rehearse_directive_32_isolated.sh', '/home/edclipse/Edclipse/scripts/rehearse_directive_32_isolated.sh');
