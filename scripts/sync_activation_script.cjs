const fs = require('fs');
const { spawnSync } = require('child_process');

const content = fs.readFileSync('scripts/execute_coordinated_activation_v1_28_1.sh', 'utf-8').replace(/\r\n/g, '\n');
const target = '/home/edclipse/Edclipse/scripts/execute_coordinated_activation_v1_28_1.sh';

console.log('Syncing execute_coordinated_activation_v1_28_1.sh to VPS...');
let res = spawnSync('ssh', [
  '-o', 'BatchMode=yes',
  '-o', 'ConnectTimeout=10',
  '-o', 'StrictHostKeyChecking=no',
  'edclipse@169.58.74.10',
  `cat > ${target} && chmod +x ${target}`
], { input: content, encoding: 'utf-8', timeout: 15000 });

if (res.status === 0) {
  console.log('[OK] Successfully synced activation script to VPS');
} else {
  console.error('[FAIL] Failed to sync:', res.stderr || res.error);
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
