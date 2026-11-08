const { spawnSync } = require('child_process');
const fs = require('fs');

function testScript(relPath) {
  const content = fs.readFileSync(relPath, 'utf-8');
  const res = spawnSync('ssh', [
    '-o', 'StrictHostKeyChecking=no',
    '-o', 'BatchMode=yes',
    'edclipse@169.58.74.10',
    'bash -n'
  ], { input: content, encoding: 'utf-8', timeout: 15000 });
  
  if (res.status === 0) {
    console.log(`[PASS] ${relPath}: Valid bash syntax.`);
  } else {
    console.error(`[FAIL] ${relPath}: Syntax error!`, res.stderr);
  }
}

testScript('scripts/provision_host_swapfile.sh');
testScript('scripts/rollback_host_swapfile.sh');
testScript('scripts/emergency_staging_stop.sh');
testScript('scripts/rollback_staging.sh');
