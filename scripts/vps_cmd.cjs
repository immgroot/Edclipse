const { spawnSync } = require('child_process');

function runOnVPS(command) {
  console.log(`[VPS EXEC] ${command}`);
  const result = spawnSync('ssh', [
    '-o', 'StrictHostKeyChecking=no',
    '-o', 'BatchMode=yes',
    'edclipse@169.58.74.10',
    command
  ], { encoding: 'utf-8', timeout: 600000 });

  if (result.stdout) console.log(result.stdout.trim());
  if (result.stderr) console.error(`[STDERR] ${result.stderr.trim()}`);
  if (result.error) console.error(`[ERROR] ${result.error.message}`);
  return result;
}

const cmd = process.argv.slice(2).join(' ');
if (!cmd) {
  console.log('Usage: node scripts/vps_cmd.cjs "<command>"');
  process.exit(1);
}

const res = runOnVPS(cmd);
process.exit(res.status || 0);
