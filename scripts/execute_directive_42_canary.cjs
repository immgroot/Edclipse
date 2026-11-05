const { spawnSync } = require('child_process');
const fs = require('fs');

const VPS_HOST = '169.58.74.10';
const VPS_USER = 'edclipse';
const EXPECTED_BUNDLE_HASH = 'c7d3ec3e938dbed99fd81bb439007879f5fa0fdb5358a4a937706932d5c14299';
const EXPECTED_KEY_FINGERPRINT = 'ebc02fdc1b054f28eca19eab5afe429338de6d2168c549ab70728ab9cabd626c';
const EXPECTED_LOCK_PATH = '/var/lock/edclipse_dlq_worker.lock';

function sshRun(cmd, timeoutMs = 30000) {
  const res = spawnSync('ssh', [
    '-o', 'BatchMode=yes',
    '-o', 'ConnectTimeout=10',
    '-o', 'StrictHostKeyChecking=no',
    `${VPS_USER}@${VPS_HOST}`,
    cmd
  ], { encoding: 'utf-8', timeout: timeoutMs });
  return {
    status: res.status,
    stdout: res.stdout ? res.stdout.trim() : '',
    stderr: res.stderr ? res.stderr.trim() : '',
    error: res.error
  };
}

console.log('======================================================================');
console.log('EDCLIPSE CLASSIC — FOUNDER DIRECTIVE 42 CANARY HARNESS');
console.log('======================================================================\n');

const mode = process.argv[2] || '--preflight-only';
console.log(`Execution Mode: ${mode}\n`);

// -----------------------------------------------------------------------------
// STEP 1: MANDATORY PREFLIGHT
// -----------------------------------------------------------------------------
console.log('--- 1. MANDATORY PREFLIGHT CHECKS ---');

// 1.1 Public HTTPS Health
const publicHealth = sshRun('curl -sI https://edclipse.com/api/health | head -n 1');
console.log(`[PREFLIGHT 1.1] Public HTTPS: ${publicHealth.stdout}`);
if (!publicHealth.stdout.includes('200')) {
  console.error('FATAL: Public health check failed!');
  process.exit(1);
}

// 1.2 Internal Health
const internalHealth = sshRun('docker exec edclipse_caddy wget -qO- http://web:3000/api/health');
console.log(`[PREFLIGHT 1.2] Internal Health: ${internalHealth.stdout}`);
if (!internalHealth.stdout.includes('"status":"healthy"') || !internalHealth.stdout.includes('"database":"connected"')) {
  console.error('FATAL: Internal health check failed!');
  process.exit(1);
}

// 1.3 Web Container Status & Restarts
const containerStatus = sshRun("docker inspect edclipse_web --format 'ID: {{.ID}} | Image: {{.Config.Image}} | Status: {{.State.Status}} | Restarts: {{.RestartCount}} | StartedAt: {{.State.StartedAt}}'");
console.log(`[PREFLIGHT 1.3] Container Status: ${containerStatus.stdout}`);
if (!containerStatus.stdout.includes('Status: running') || !containerStatus.stdout.includes('Restarts: 0')) {
  console.error('FATAL: Container not running or restart count > 0!');
  process.exit(1);
}

// 1.4 PostgreSQL 16 & Migration Count
const migrationCheck = sshRun('docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -c "SELECT count(*) FROM \\"_prisma_migrations\\" WHERE \\"finished_at\\" IS NOT NULL AND \\"rolled_back_at\\" IS NULL;"');
console.log(`[PREFLIGHT 1.4] Active Migrations: ${migrationCheck.stdout}`);
if (migrationCheck.stdout !== '21') {
  console.error(`FATAL: Migration count is not 21 (got: ${migrationCheck.stdout})!`);
  process.exit(1);
}

// 1.5 DLQ Worker Bundle Checksum & Permissions
const bundleCheck = sshRun('sha256sum /home/edclipse/Edclipse/scripts/dist/run_dlq_worker.cjs; stat -c "%a" /home/edclipse/Edclipse/scripts/dist/run_dlq_worker.cjs');
const [actualBundleHash, bundlePerms] = bundleCheck.stdout.split('\n').map(s => s.trim().split(' ')[0]);
console.log(`[PREFLIGHT 1.5] Bundle Hash: ${actualBundleHash} | Perms: ${bundlePerms}`);
if (actualBundleHash !== EXPECTED_BUNDLE_HASH) {
  console.error(`FATAL: Worker bundle checksum mismatch! Expected ${EXPECTED_BUNDLE_HASH}, got ${actualBundleHash}`);
  process.exit(1);
}
if (bundlePerms !== '444') {
  console.error(`FATAL: Worker bundle permissions are not 0444 (got: ${bundlePerms})`);
  process.exit(1);
}

// 1.6 Exact Lock File Path & Writability (Strictly No /tmp Fallback)
const lockCheck = sshRun(`[ -w "${EXPECTED_LOCK_PATH}" ] && echo "LOCK_WRITABLE" || echo "LOCK_FAIL"; [ -w "/var/lock" ] && echo "DIR_WRITABLE" || echo "DIR_FAIL"`);
console.log(`[PREFLIGHT 1.6] Lock Check:\n${lockCheck.stdout}`);
if (!lockCheck.stdout.includes('LOCK_WRITABLE') || !lockCheck.stdout.includes('DIR_WRITABLE')) {
  console.error(`FATAL: Lock file ${EXPECTED_LOCK_PATH} or directory is not writable! Fallback to /tmp prohibited.`);
  process.exit(1);
}

// 1.7 Production Signing Key Fingerprint (Non-disclosing parity check)
const hostKeyFp = sshRun('grep "^PAYMENT_INTERNAL_PROOF_SECRET=" /home/edclipse/Edclipse/.env.production | cut -d= -f2- | tr -d "\\r\\n\\"" | sha256sum | awk "{print \\$1}"');
const containerKeyFp = sshRun('docker exec edclipse_web sh -c \'printf "%s" "$PAYMENT_INTERNAL_PROOF_SECRET" | sha256sum | awk "{print \\$1}"\'');
console.log(`[PREFLIGHT 1.7] Host Secret Fingerprint:      ${hostKeyFp.stdout}`);
console.log(`[PREFLIGHT 1.7] Container Secret Fingerprint: ${containerKeyFp.stdout}`);
if (hostKeyFp.stdout !== EXPECTED_KEY_FINGERPRINT || containerKeyFp.stdout !== EXPECTED_KEY_FINGERPRINT) {
  console.error('FATAL: Secret fingerprint mismatch against expected or container!');
  process.exit(1);
}

// 1.8 Residual Containers or Processes
const orphanCheck = sshRun('docker ps -a --filter "name=edclipse_dlq_worker" -q; pgrep -f "[r]un_dlq_worker.cjs" || true; pgrep -f "[r]un_dlq_oneshot.sh" || true');
console.log(`[PREFLIGHT 1.8] Residual Containers/Processes: "${orphanCheck.stdout}"`);
if (orphanCheck.stdout.length > 0) {
  console.error('FATAL: Residual worker containers or processes detected!');
  process.exit(1);
}

// 1.9 Systemd Units Dormancy
const unitCheck = sshRun('ls -la /etc/systemd/system/edclipse-dlq* 2>&1 || true; systemctl list-unit-files "edclipse-dlq*" 2>/dev/null || true');
console.log(`[PREFLIGHT 1.9] Systemd Unit State:\n${unitCheck.stdout}`);
if (unitCheck.stdout.includes('edclipse-dlq.service') || unitCheck.stdout.includes('edclipse-dlq.timer')) {
  console.error('FATAL: DLQ systemd units are installed in /etc/systemd/system/!');
  process.exit(1);
}

// 1.10 Environment File Checksum (Pre-run)
const preEnvMd5 = sshRun('md5sum /home/edclipse/Edclipse/.env.production | awk "{print \\$1}"');
console.log(`[PREFLIGHT 1.10] Pre-run .env.production MD5: ${preEnvMd5.stdout}`);

console.log('\n>>> PREFLIGHT VERIFICATION COMPLETE: ALL 10 GATES PASSED (100% GREEN) <<<\n');

if (mode !== '--execute') {
  console.log('Run with --execute to perform authorized canary run.');
  process.exit(0);
}

// -----------------------------------------------------------------------------
// STEP 2: AUTHORIZED CANARY EXECUTION
// -----------------------------------------------------------------------------
console.log('======================================================================');
console.log('--- 2. EXECUTING AUTHORIZED DLQ CANARY PASS ---');
console.log('======================================================================\n');

const startTime = new Date().toISOString();
console.log(`[CANARY EXECUTION] Initiating canary at: ${startTime}`);
console.log('Command: /home/edclipse/Edclipse/scripts/run_dlq_oneshot.sh --canary\n');

const execRes = sshRun('/home/edclipse/Edclipse/scripts/run_dlq_oneshot.sh --canary', 120000);
const endTime = new Date().toISOString();

console.log('--- CANARY RUNNER STDOUT ---');
console.log(execRes.stdout);
console.log('--- CANARY RUNNER STDERR ---');
console.log(execRes.stderr);
console.log(`--- EXIT STATUS: ${execRes.status} ---`);

// -----------------------------------------------------------------------------
// STEP 3: POST-EXECUTION VERIFICATION
// -----------------------------------------------------------------------------
console.log('\n======================================================================');
console.log('--- 3. POST-EXECUTION VERIFICATION ---');
console.log('======================================================================\n');

// 3.1 Worker Exit Code & Cleanup Status
const cleanRunRegex = /Worker Exit Code: (\d+) \| Cleanup Status: (\d+)/;
const match = execRes.stdout.match(cleanRunRegex);
const workerExitCode = match ? match[1] : 'unknown';
const cleanupStatus = match ? match[2] : 'unknown';
console.log(`[POST-CHECK 3.1] Parsed Worker Exit Code: ${workerExitCode} | Cleanup Status: ${cleanupStatus}`);

if (execRes.status !== 0 || workerExitCode !== '0' || cleanupStatus !== '0') {
  console.error(`FATAL: Canary execution failure! Runner status=${execRes.status}, WorkerExit=${workerExitCode}, Cleanup=${cleanupStatus}`);
  process.exit(1);
}

// 3.2 Container & Process Absence
const postOrphanCheck = sshRun('docker ps -a --filter "name=edclipse_dlq_worker" -q; pgrep -f "[r]un_dlq_worker.cjs" || true; pgrep -f "[r]un_dlq_oneshot.sh" || true');
console.log(`[POST-CHECK 3.2] Post-Execution Residuals: "${postOrphanCheck.stdout}"`);
if (postOrphanCheck.stdout.length > 0) {
  console.error('FATAL: Residual worker container or process found post-execution!');
  process.exit(1);
}

// 3.3 Environment File Immutability
const postEnvMd5 = sshRun('md5sum /home/edclipse/Edclipse/.env.production | awk "{print \\$1}"');
console.log(`[POST-CHECK 3.3] Post-run .env.production MD5: ${postEnvMd5.stdout} (Pre-run: ${preEnvMd5.stdout})`);
if (postEnvMd5.stdout !== preEnvMd5.stdout) {
  console.error('FATAL: .env.production was modified during canary run!');
  process.exit(1);
}

// 3.4 Web Container Continuity & Zero Restarts
const postContainerStatus = sshRun("docker inspect edclipse_web --format 'Status: {{.State.Status}} | Restarts: {{.RestartCount}} | StartedAt: {{.State.StartedAt}}'");
console.log(`[POST-CHECK 3.4] Web Container Status: ${postContainerStatus.stdout}`);
if (!postContainerStatus.stdout.includes('Status: running') || !postContainerStatus.stdout.includes('Restarts: 0')) {
  console.error('FATAL: Web container interrupted or restarted!');
  process.exit(1);
}

// 3.5 Public & Internal Health
const postPublicHealth = sshRun('curl -sI https://edclipse.com/api/health | head -n 1');
const postInternalHealth = sshRun('docker exec edclipse_caddy wget -qO- http://web:3000/api/health');
console.log(`[POST-CHECK 3.5] Public Health:   ${postPublicHealth.stdout}`);
console.log(`[POST-CHECK 3.5] Internal Health: ${postInternalHealth.stdout}`);
if (!postPublicHealth.stdout.includes('200') || !postInternalHealth.stdout.includes('"status":"healthy"')) {
  console.error('FATAL: Post-canary health check failed!');
  process.exit(1);
}

// 3.6 Signing Key Fingerprint Preservation
const postKeyFp = sshRun('grep "^PAYMENT_INTERNAL_PROOF_SECRET=" /home/edclipse/Edclipse/.env.production | cut -d= -f2- | tr -d "\\r\\n\\"" | sha256sum | awk "{print \\$1}"');
console.log(`[POST-CHECK 3.6] Signing Key Fingerprint: ${postKeyFp.stdout}`);
if (postKeyFp.stdout !== EXPECTED_KEY_FINGERPRINT) {
  console.error('FATAL: Signing key was rotated or altered!');
  process.exit(1);
}

// 3.7 Systemd Units Dormancy
const postUnitCheck = sshRun('ls -la /etc/systemd/system/edclipse-dlq* 2>&1 || true; systemctl list-unit-files "edclipse-dlq*" 2>/dev/null || true');
if (postUnitCheck.stdout.includes('edclipse-dlq.service') || postUnitCheck.stdout.includes('edclipse-dlq.timer')) {
  console.error('FATAL: DLQ systemd units were unexpectedly installed or activated!');
  process.exit(1);
}
console.log('[POST-CHECK 3.7] Systemd Dormancy: Confirmed inactive and uninstalled');

// 3.8 Financial Invariants Audit
console.log('\n[POST-CHECK 3.8] Verifying 10 Financial Invariants Post-Canary:');
const finRes = spawnSync('node', ['scripts/verify_financial_integrity.cjs'], { encoding: 'utf-8', timeout: 60000 });
console.log(finRes.stdout);
if (finRes.status !== 0) {
  console.error('FATAL: Financial integrity suite failed post-canary!');
  process.exit(1);
}

// 3.9 Caddy Access Log Audit (Check 5xx since canary start)
const caddyAudit = sshRun(`docker logs --since "${startTime}" edclipse_caddy 2>&1 | grep -iE 'HTTP/[0-9.]+ 5[0-9]{2}' || true`);
console.log(`[POST-CHECK 3.9] Caddy 5xx Errors during canary window: "${caddyAudit.stdout}"`);
if (caddyAudit.stdout.length > 0) {
  console.error(`FATAL: Caddy 5xx errors detected during canary: ${caddyAudit.stdout}`);
  process.exit(1);
}

console.log('\n======================================================================');
console.log('>>> AUTHORIZED PRODUCTION DLQ CANARY SUCCESSFULLY COMPLETED <<<');
console.log('======================================================================\n');
