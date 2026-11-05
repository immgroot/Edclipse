const fs = require('fs');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const localContent = fs.readFileSync('scripts/execute_coordinated_activation_v1_28_1.sh', 'utf-8').replace(/\r\n/g, '\n');
const localHash = crypto.createHash('sha256').update(localContent).digest('hex');
const target = '/home/edclipse/Edclipse/scripts/execute_coordinated_activation_v1_28_1.sh';

console.log(`Local script SHA-256: ${localHash}`);
console.log('Syncing execute_coordinated_activation_v1_28_1.sh to VPS...');

let res = spawnSync('ssh', [
  '-o', 'BatchMode=yes',
  '-o', 'ConnectTimeout=10',
  '-o', 'StrictHostKeyChecking=no',
  'edclipse@169.58.74.10',
  `cat > ${target} && chmod +x ${target}`
], { input: localContent, encoding: 'utf-8', timeout: 15000 });

if (res.status === 0) {
  console.log('[OK] Successfully synced activation script to VPS');
} else {
  console.error('[FAIL] Failed to sync:', res.stderr || res.error);
  process.exit(1);
}

// Compute remote SHA-256
res = spawnSync('ssh', [
  '-o', 'BatchMode=yes',
  '-o', 'ConnectTimeout=10',
  '-o', 'StrictHostKeyChecking=no',
  'edclipse@169.58.74.10',
  `sha256sum ${target}`
], { encoding: 'utf-8', timeout: 15000 });

const remoteHash = (res.stdout || '').trim().split(/\s+/)[0];
console.log(`Remote script SHA-256: ${remoteHash}`);

if (localHash === remoteHash) {
  console.log(`[PARITY VERIFIED] Local and VPS script SHA-256 match 100% character-for-character!`);
} else {
  console.error(`[HASH MISMATCH] Local ${localHash} != Remote ${remoteHash}`);
  process.exit(1);
}

// Test running without --confirm on VPS to verify safe exit 1 usage output
console.log('Testing script usage interlock on VPS (running without --confirm)...');
res = spawnSync('ssh', [
  '-o', 'BatchMode=yes',
  '-o', 'ConnectTimeout=10',
  '-o', 'StrictHostKeyChecking=no',
  'edclipse@169.58.74.10',
  `bash ${target}`
], { encoding: 'utf-8', timeout: 15000 });

console.log('STDOUT:\n', res.stdout.trim());
console.log('STDERR:\n', res.stderr.trim());
console.log('EXIT CODE (must be 1):', res.status);

if (res.status !== 1) {
  console.error('Usage interlock failed! Expected exit code 1');
  process.exit(1);
}
