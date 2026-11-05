const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

function runSsh(cmd, input = null, timeoutMs = 60000) {
  const args = [
    '-o', 'BatchMode=yes',
    '-o', 'ConnectTimeout=10',
    '-o', 'StrictHostKeyChecking=no',
    'edclipse@169.58.74.10',
    cmd
  ];
  return spawnSync('ssh', args, { input, encoding: 'utf-8', timeout: timeoutMs });
}

async function main() {
  console.log('--- Step 1: Read local test script and runner ---');
  const runnerContent = fs.readFileSync(path.join(__dirname, 'run_dlq_oneshot.sh'), 'utf8');
  const testContent = fs.readFileSync(path.join(__dirname, '..', 'tests', 'test_dlq_runner_fault_injection.sh'), 'utf8');

  console.log('--- Step 2: Create remote isolated test directory ---');
  const mkRes = runSsh('mktemp -d /tmp/edclipse_dlq_eval_XXXXXX');
  if (mkRes.status !== 0) {
    console.error('Failed to create remote temp dir:', mkRes.stderr);
    process.exit(1);
  }
  const remoteDir = mkRes.stdout.trim();
  console.log(`Remote isolated directory: ${remoteDir}`);

  try {
    console.log('--- Step 3: Transfer runner and test suite to isolated directory ---');
    const uploadRunner = runSsh(`cat > ${remoteDir}/run_dlq_oneshot.sh`, runnerContent);
    if (uploadRunner.status !== 0) {
      throw new Error(`Failed to upload runner: ${uploadRunner.stderr}`);
    }

    const uploadTest = runSsh(`cat > ${remoteDir}/test_dlq_runner_fault_injection.sh`, testContent);
    if (uploadTest.status !== 0) {
      throw new Error(`Failed to upload test script: ${uploadTest.stderr}`);
    }

    runSsh(`chmod +x ${remoteDir}/run_dlq_oneshot.sh ${remoteDir}/test_dlq_runner_fault_injection.sh`);

    console.log('--- Step 4: Execute isolated fault-injection test suite ---');
    const testExec = runSsh(
      `RUNNER_SCRIPT=${remoteDir}/run_dlq_oneshot.sh bash ${remoteDir}/test_dlq_runner_fault_injection.sh`,
      null,
      120000
    );

    console.log('TEST STDOUT:\n', testExec.stdout);
    if (testExec.stderr) {
      console.log('TEST STDERR:\n', testExec.stderr);
    }
    console.log(`TEST EXIT CODE: ${testExec.status}`);

    if (testExec.status !== 0) {
      process.exitCode = 1;
    }
  } finally {
    console.log(`--- Step 5: Clean up isolated remote directory ${remoteDir} ---`);
    runSsh(`rm -rf ${remoteDir}`);
    console.log('Cleanup completed.');
  }
}

main().catch(err => {
  console.error('Test runner failure:', err);
  process.exit(1);
});
