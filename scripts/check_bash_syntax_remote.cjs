const { spawnSync } = require('child_process');
const fs = require('fs');

const scripts = [
  'scripts/provision_host_swapfile.sh',
  'scripts/rollback_host_swapfile.sh',
  'scripts/emergency_staging_stop.sh',
  'scripts/rollback_staging.sh',
  'scripts/run_staging_tools.sh'
];

for (const script of scripts) {
  const content = fs.readFileSync(script, 'utf8').replace(/\r\n/g, '\n');
  const res = spawnSync('ssh', [
    '-o', 'BatchMode=yes',
    'edclipse@169.58.74.10',
    'bash -n'
  ], { input: content, encoding: 'utf-8', timeout: 10000 });

  if (res.status === 0) {
    console.log(`[PASS] ${script}: Valid bash syntax.`);
  } else {
    console.error(`[FAIL] ${script}: Syntax error:`, res.stderr);
    process.exit(1);
  }
}
