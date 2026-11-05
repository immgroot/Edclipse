const { spawnSync } = require('child_process');

console.log('Testing SSH connectivity with BatchMode=yes, ConnectTimeout=10, timeout=30000ms...');
const startTime = Date.now();

try {
  const res = spawnSync('ssh', [
    '-o', 'BatchMode=yes',
    '-o', 'ConnectTimeout=10',
    '-o', 'StrictHostKeyChecking=no',
    'edclipse@169.58.74.10',
    'uptime'
  ], { 
    encoding: 'utf-8',
    timeout: 30000 // 30-second hard overall timeout
  });

  const durationMs = Date.now() - startTime;
  console.log(`SSH completed in ${durationMs}ms`);
  console.log('Exit code:', res.status);
  console.log('STDOUT:\n', res.stdout);
  console.log('STDERR:\n', res.stderr);
  if (res.error) {
    console.error('Error:', res.error);
  }
} catch (err) {
  console.error('Exception caught:', err);
}
