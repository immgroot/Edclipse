const fs = require('fs');
const { spawnSync } = require('child_process');

const content = fs.readFileSync('scripts/test_cleanup_and_exit_code_bash.sh', 'utf-8').replace(/\r\n/g, '\n');
const res = spawnSync('ssh', [
  '-o', 'BatchMode=yes',
  '-o', 'ConnectTimeout=10',
  '-o', 'StrictHostKeyChecking=no',
  'edclipse@169.58.74.10',
  'cat > /tmp/test_cleanup_and_exit_code_bash.sh && bash /tmp/test_cleanup_and_exit_code_bash.sh && rm -f /tmp/test_cleanup_and_exit_code_bash.sh'
], { input: content, encoding: 'utf-8', timeout: 15000 });

console.log('STDOUT:\n', res.stdout);
if (res.stderr) console.log('STDERR:\n', res.stderr);
console.log('Exit Code:', res.status);
