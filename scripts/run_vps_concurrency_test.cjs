const fs = require('fs');
const { spawnSync } = require('child_process');

const content = fs.readFileSync('scripts/test_deployment_concurrency_isolated.sh', 'utf-8').replace(/\r\n/g, '\n');
const res = spawnSync('ssh', [
  '-o', 'BatchMode=yes',
  '-o', 'ConnectTimeout=10',
  '-o', 'StrictHostKeyChecking=no',
  'edclipse@169.58.74.10',
  'cat > /tmp/test_deployment_concurrency_isolated.sh && bash /tmp/test_deployment_concurrency_isolated.sh && rm -f /tmp/test_deployment_concurrency_isolated.sh'
], { input: content, encoding: 'utf-8', timeout: 20000 });

console.log('STDOUT:\n', res.stdout);
if (res.stderr) console.log('STDERR:\n', res.stderr);
console.log('Exit Code:', res.status);
