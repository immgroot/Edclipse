const { spawnSync } = require('child_process');

console.log('=== EDCLIPSE PRODUCTION COORDINATED ACTIVATION V1.28.1 ===');
console.log('Founder Authorization: GRANTED');
console.log('Script: /home/edclipse/Edclipse/scripts/execute_coordinated_activation_v1_28_1.sh --confirm');
console.log('Target VPS: 169.58.74.10 (Ubuntu 24.04)\n');

const startTime = Date.now();

const res = spawnSync('ssh', [
  '-o', 'BatchMode=yes',
  '-o', 'ConnectTimeout=15',
  '-o', 'StrictHostKeyChecking=no',
  'edclipse@169.58.74.10',
  '/home/edclipse/Edclipse/scripts/execute_coordinated_activation_v1_28_1.sh --confirm'
], {
  encoding: 'utf-8',
  timeout: 120000 // 2-minute hard timeout
});

const durationMs = Date.now() - startTime;

console.log('--- EXECUTION STDOUT ---');
console.log(res.stdout || '(no stdout)');

console.log('--- EXECUTION STDERR ---');
console.log(res.stderr || '(no stderr)');

console.log(`\nExecution finished in ${(durationMs / 1000).toFixed(2)}s`);
console.log(`Exit Code: ${res.status}`);

if (res.status === 0) {
  console.log('\n[ACTIVATION SUCCESS] Production activation rollout passed 100%!');
} else {
  console.error(`\n[ACTIVATION FAILED] Production activation aborted or failed with exit code ${res.status}`);
  process.exit(res.status || 1);
}
