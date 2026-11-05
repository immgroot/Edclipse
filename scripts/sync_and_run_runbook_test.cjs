const fs = require('fs');
const { spawnSync } = require('child_process');

const content = fs.readFileSync('scripts/test_runbook_mechanics_isolated.sh', 'utf-8').replace(/\r\n/g, '\n');
const target = '/home/edclipse/Edclipse/scripts/test_runbook_mechanics_isolated.sh';

console.log('Syncing test script to VPS...');
let res = spawnSync('ssh', [
  '-o', 'StrictHostKeyChecking=no',
  'edclipse@169.58.74.10',
  `cat > ${target} && chmod +x ${target}`
], { input: content, encoding: 'utf-8' });

if (res.status !== 0) {
  console.error('Failed to sync:', res.stderr);
  process.exit(1);
}

console.log('Executing test_runbook_mechanics_isolated.sh on VPS...');
res = spawnSync('ssh', [
  '-o', 'StrictHostKeyChecking=no',
  'edclipse@169.58.74.10',
  'bash /home/edclipse/Edclipse/scripts/test_runbook_mechanics_isolated.sh'
], { encoding: 'utf-8' });

console.log('STDOUT:\n', res.stdout);
console.log('STDERR:\n', res.stderr);
console.log('EXIT CODE:', res.status);
