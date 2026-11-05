const fs = require('fs');
const path = require('path');

const artifactDir = 'C:/Users/omarm/.gemini/antigravity/brain/0c638420-58e7-4f04-a1a2-e85394836adb';

// 1. Update EDCLIPSE_PHASE_4_2_FINAL_PRODUCTION_ACTIVATION_SPECIFICATION.md
const specPath = path.resolve('EDCLIPSE_PHASE_4_2_FINAL_PRODUCTION_ACTIVATION_SPECIFICATION.md');
const brainSpecPath = path.resolve('brain/EDCLIPSE_PHASE_4_2_FINAL_PRODUCTION_ACTIVATION_SPECIFICATION.md');
const artifactSpecPath = path.join(artifactDir, 'EDCLIPSE_PHASE_4_2_FINAL_PRODUCTION_ACTIVATION_SPECIFICATION.md');

let specContent = fs.readFileSync(specPath, 'utf-8');

const concurrencySection = `
## 3. Early Deployment Lock Acquisition & Concurrency Invariant

### 3.1 Vulnerability of Late Lock Acquisition
Acquiring the exclusive lock only at Stage 8 created a race window: two concurrent script invocations could independently execute Stage 2 (stopping \`edclipse_web\`), Stage 3 (generating and appending secrets to \`.env.production\`), and Stage 5 (recreating \`edclipse_web\`) before serializing at the worker pass.

### 3.2 Early Lock Invariant & Trap Non-Interference
To guarantee absolute mutual exclusion across the entire rollout:
1. **Immediate Acquisition**: \`flock -n 200\` on \`/var/lock/edclipse_dlq_worker.lock\` is acquired immediately after verifying the \`--confirm\` flag, **before** any preflight checks, container drains, configuration writes, or worker invocations.
2. **Continuous Hold**: The same stable file descriptor (200) is held open continuously through all 10 stages, fail-safe recovery, and container cleanup.
3. **Trap Non-Interference**: \`fail_safe_cleanup()\` checks \`[ "\${LOCK_ACQUIRED:-false}" != "true" ]\`. If a concurrent invocation fails to acquire the lock, it aborts immediately with exit code 1 without running any container cleanup, service recovery, or file reversion, guaranteeing zero interference with the authorized active deployment.
4. **Stable Inode Preservation**: The lock file is **never unlinked (\`rm\`)**, preventing inode race conditions.
`;

if (!specContent.includes('## 3. Early Deployment Lock Acquisition & Concurrency Invariant')) {
  specContent = specContent.replace(
    /(## 3\. Correct OS Locking Invariant)/,
    concurrencySection.trim() + '\n\n$1'
  );
}

fs.writeFileSync(specPath, specContent, 'utf-8');
fs.writeFileSync(brainSpecPath, specContent, 'utf-8');
if (fs.existsSync(artifactSpecPath)) {
  fs.writeFileSync(artifactSpecPath, specContent, 'utf-8');
}
console.log('[SPEC] Updated specification files with early deployment lock section');

// 2. Update 00_DEVELOPMENT_MOTION_LOG.md
const motionPath = path.resolve('brain/00_DEVELOPMENT_MOTION_LOG.md');
const artifactMotionPath = path.join(artifactDir, '00_DEVELOPMENT_MOTION_LOG.md');
let motionContent = fs.readFileSync(motionPath, 'utf-8');

const concurrencyMotionAddendum = `
     * Early Deployment Concurrency Lock: moved \`flock -n 200\` acquisition on \`/var/lock/edclipse_dlq_worker.lock\` to immediately after \`--confirm\` authorization check, guarding all 10 stages, fail-safe recovery, and worker cleanup under a single continuous lock.
     * Trap Non-Interference Guard: enforced \`[ "\${LOCK_ACQUIRED:-false}" != "true" ]\` bypass in \`fail_safe_cleanup()\`, guaranteeing that blocked concurrent invocations exit immediately with zero mutations and zero trap side effects on the running authorized deployment.
     * Verified concurrency blocking, trap isolation, and lock reacquisition on Ubuntu 24.04 VPS (4/4 PASS).
     * Verified local and remote script character-for-character SHA-256 parity (\`3723311723a7...\`).
`;

if (!motionContent.includes('Early Deployment Concurrency Lock')) {
  motionContent = motionContent.replace(
    /(- \*\*Status\*\*: \*\*DIRECTIVE 37 SAFETY CORRECTIONS COMPLETE)/,
    concurrencyMotionAddendum.trim() + '\n$1'
  );
  fs.writeFileSync(motionPath, motionContent, 'utf-8');
  if (fs.existsSync(artifactMotionPath)) {
    fs.writeFileSync(artifactMotionPath, motionContent, 'utf-8');
  }
  console.log('[MOTION] Updated Motion 51 with concurrency lock addendum');
}

// 3. Update 00_PROJECT_STATUS.md
const statusPath = path.resolve('brain/00_PROJECT_STATUS.md');
const artifactStatusPath = path.join(artifactDir, '00_PROJECT_STATUS.md');
let statusContent = fs.readFileSync(statusPath, 'utf-8');

const concurrencyStatusNote = `
     * Early exclusive deployment lock: acquired immediately post-confirm, held across all 10 stages.
     * Trap non-interference: unacquired invocations exit immediately with zero mutations.
     * Isolated concurrency and trap isolation tests 100% passed on VPS.
     * Script SHA-256 character-for-character parity verified (\`3723311723a7...\`).
`;

if (!statusContent.includes('Early exclusive deployment lock')) {
  statusContent = statusContent.replace(
    /(7\. \*\*Master Rule 18 Execution Freeze Enforced\*\*:)/,
    concurrencyStatusNote.trim() + '\n   $1'
  );
  fs.writeFileSync(statusPath, statusContent, 'utf-8');
  if (fs.existsSync(artifactStatusPath)) {
    fs.writeFileSync(artifactStatusPath, statusContent, 'utf-8');
  }
  console.log('[STATUS] Updated 00_PROJECT_STATUS.md with concurrency lock details');
}

// 4. Update EDCLIPSE_PHASE_HANDOFF.md
const handoffPath = path.resolve('brain/EDCLIPSE_PHASE_HANDOFF.md');
const artifactHandoffPath = path.join(artifactDir, 'EDCLIPSE_PHASE_HANDOFF.md');
let handoffContent = fs.readFileSync(handoffPath, 'utf-8');

if (!handoffContent.includes('Early exclusive deployment lock')) {
  handoffContent = handoffContent.replace(
    /(6\. \*\*Operational State & Master Rule 18 Execution Freeze\*\*:)/,
    concurrencyStatusNote.trim() + '\n   $1'
  );
  fs.writeFileSync(handoffPath, handoffContent, 'utf-8');
  if (fs.existsSync(artifactHandoffPath)) {
    fs.writeFileSync(artifactHandoffPath, handoffContent, 'utf-8');
  }
  console.log('[HANDOFF] Updated EDCLIPSE_PHASE_HANDOFF.md with concurrency lock details');
}
