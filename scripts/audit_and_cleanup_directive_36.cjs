const { spawnSync } = require('child_process');

function runSsh(cmd, desc) {
  console.log(`[SSH: ${desc}] Running: ${cmd}`);
  const res = spawnSync('ssh', [
    '-o', 'BatchMode=yes',
    '-o', 'ConnectTimeout=10',
    '-o', 'StrictHostKeyChecking=no',
    'edclipse@169.58.74.10',
    cmd
  ], { 
    encoding: 'utf-8',
    timeout: 30000 // 30-second hard overall timeout
  });

  if (res.error) {
    console.error(`  [ERROR] ${res.error.message}`);
    return null;
  }
  console.log(`  [EXIT ${res.status}] STDOUT: ${res.stdout.trim()}`);
  if (res.stderr && res.stderr.trim()) console.log(`  STDERR: ${res.stderr.trim()}`);
  return res.stdout.trim();
}

console.log('=== DIRECTIVE 36 CLEANUP AND REPAIR AUDIT ===\n');

// 1. Check for any running processes related to test_runbook_mechanics_isolated
runSsh("pgrep -a -f 'test_runbook_mechanics_isolated' || echo 'NO_ORPHAN_TEST_PROCESSES'", "Check orphan test processes");

// 2. Check for any test containers
runSsh("docker ps -a --filter 'name=edclipse_worker_test' --format '{{.ID}} {{.Names}} {{.Status}}' || echo 'NONE'", "Check test containers");

// 3. Remove ONLY the specific test script if present
runSsh("[ -f /home/edclipse/Edclipse/scripts/test_runbook_mechanics_isolated.sh ] && rm -f /home/edclipse/Edclipse/scripts/test_runbook_mechanics_isolated.sh && echo 'REMOVED_TEST_SCRIPT' || echo 'ALREADY_ABSENT'", "Remove isolated test script");

// 4. Check for any test lock files
runSsh("ls -la /tmp/edclipse_test_*.lock 2>/dev/null || echo 'NO_TEST_LOCKS'", "Check test locks");

// 5. Verify production containers health and status
console.log('\n--- VERIFYING PRODUCTION CONTAINERS ---');
runSsh("docker ps --format '{{.ID}} {{.Names}} {{.Image}} {{.Status}}'", "Production containers status");

// 6. Verify production ingress health
console.log('\n--- VERIFYING PRODUCTION HEALTH ---');
runSsh("curl -f -sS http://127.0.0.1:3000/api/health || curl -f -sS https://edclipse.com/api/health", "Production health probe");

// 7. Verify DLQ worker dormancy
console.log('\n--- VERIFYING DLQ WORKER DORMANCY ---');
runSsh("pgrep -f run_dlq_worker || echo 'DLQ_WORKER_DORMANT'", "DLQ worker process check");
runSsh("systemctl status edclipse-dlq.timer 2>&1 || echo 'NO_SYSTEMD_TIMER'", "Systemd timer check");
