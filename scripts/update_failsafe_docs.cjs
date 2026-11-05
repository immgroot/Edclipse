const fs = require('fs');
const path = require('path');

const artifactDir = 'C:/Users/omarm/.gemini/antigravity/brain/0c638420-58e7-4f04-a1a2-e85394836adb';

// 1. Update EDCLIPSE_PHASE_4_2_FINAL_PRODUCTION_ACTIVATION_SPECIFICATION.md
const specPath = path.resolve('EDCLIPSE_PHASE_4_2_FINAL_PRODUCTION_ACTIVATION_SPECIFICATION.md');
const brainSpecPath = path.resolve('brain/EDCLIPSE_PHASE_4_2_FINAL_PRODUCTION_ACTIVATION_SPECIFICATION.md');
const artifactSpecPath = path.join(artifactDir, 'EDCLIPSE_PHASE_4_2_FINAL_PRODUCTION_ACTIVATION_SPECIFICATION.md');

let specContent = fs.readFileSync(specPath, 'utf-8');

const failsafeSection = `
## 2. Fail-Safe Recovery Mechanism & Process-Start Boundary Architecture

### 2.1 The Pre-Start Offline Risk & Remediation
Stopping \`edclipse_web\` in Stage 2 drains active writes, but an unexpected failure before Stage 5 (database query timeout, backup failure, entropy generation failure, or Compose syntax error) could leave production offline if unhandled. 

To eliminate this vulnerability, the runbook establishes an authoritative fail-safe state machine:
- \`WEB_STOPPED\`: Tracked as \`true\` as soon as \`docker stop\` is initiated in Stage 2.
- \`CONFIG_BACKUP_EXISTS\`: Tracked as \`true\` once \`cp -p .env.production .env.production.bak.\${TS}\` succeeds.
- \`NEW_PROCESS_STARTED\`: Tracked as \`false\` through Stages 1–4, and transitions to \`true\` immediately when \`docker compose up -d web\` runs in Stage 5.
- \`DEPLOY_SUCCESS\`: Set to \`true\` only upon successful completion of all 10 stages.

### 2.2 Dual-Boundary Recovery Logic (\`fail_safe_cleanup\`)
\`\`\`text
+------------------------+---------------------+-------------------+---------------------------------------------------------------+
| Failure Phase          | WEB_STOPPED         | NEW_PROCESS_STARTED| Automatic Recovery Behavior                                   |
+------------------------+---------------------+-------------------+---------------------------------------------------------------+
| Pre-Quiescence (Stg 1) | false               | false             | No-op on web service; abort with exit 1                       |
| Quiescence (Stage 2)   | true                | false             | Recover previous web container (no config restore); exit 1    |
| Config Append (Stage 3)| true                | false             | Restore original .env.production; recover web container; exit 1|
| Compose Check (Stage 4)| true                | false             | Restore original .env.production; recover web container; exit 1|
| Post-Start (Stage 5+)  | true                | true              | Key PRESERVED; automatic rollback PROHIBITED; alert Founder   |
| Normal Success (Stg 10)| true                | true              | DEPLOY_SUCCESS=true; No recovery triggered; exit 0            |
+------------------------+---------------------+-------------------+---------------------------------------------------------------+
\`\`\`

### 2.3 Non-Interference Invariants
1. **Deployment Preservation**: \`fail_safe_cleanup()\` checks \`[ "\${DEPLOY_SUCCESS}" = "true" ] && [ \${code} -eq 0 ]\`. Clean runs exit 0 immediately without touching containers or configuration.
2. **Post-Start Key Protection**: Once \`NEW_PROCESS_STARTED=true\`, automatic rollback is permanently disabled. In the event of post-start failure, the persistent key is retained in \`.env.production\` to avoid corrupting authentic customer proofs.
3. **Worker Trap Safety**: \`WORKER_CONTAINER\` cleanup executes without swallowing errors and verifies container absence via \`docker inspect\`.
`;

if (!specContent.includes('## 2. Fail-Safe Recovery Mechanism & Process-Start Boundary Architecture')) {
  specContent = specContent.replace(
    /(## 2\. Controlled Payment-Write Quiescence & Process-Start Rollback Boundary)/,
    failsafeSection.trim() + '\n\n$1'
  );
}

fs.writeFileSync(specPath, specContent, 'utf-8');
fs.writeFileSync(brainSpecPath, specContent, 'utf-8');
if (fs.existsSync(artifactSpecPath)) {
  fs.writeFileSync(artifactSpecPath, specContent, 'utf-8');
}
console.log('[SPEC] Updated specification files with fail-safe recovery section');

// 2. Update 00_DEVELOPMENT_MOTION_LOG.md
const motionPath = path.resolve('brain/00_DEVELOPMENT_MOTION_LOG.md');
const artifactMotionPath = path.join(artifactDir, '00_DEVELOPMENT_MOTION_LOG.md');
let motionContent = fs.readFileSync(motionPath, 'utf-8');

const failsafeMotionAddendum = `
     * Implemented authoritative fail-safe state machine (\`fail_safe_cleanup()\`): tracks \`WEB_STOPPED\`, \`NEW_PROCESS_STARTED\`, \`CONFIG_BACKUP_EXISTS\`, and \`DEPLOY_SUCCESS\`.
     * Pre-start failure recovery: automatic restoration of original \`.env.production\` (if backup exists) and recovery of previous healthy web container (\`docker compose up -d web\`) for any failure before Stage 5, guaranteeing production is never left offline.
     * Post-start failure safety: once new process starts (\`NEW_PROCESS_STARTED=true\`), automatic key reversion is strictly prohibited, persistent key is preserved, and manual recovery is reported.
     * Verified all 4 pre-start failure paths (database check failure, backup failure, secret generation failure, Compose validation failure) and post-start invariants via isolated fault-injection battery on Ubuntu 24.04 VPS (6/6 PASS).
     * Verified character-for-character SHA-256 parity between local and VPS script (\`d2aa8fadd472...\`).
`;

if (!motionContent.includes('Implemented authoritative fail-safe state machine')) {
  motionContent = motionContent.replace(
    /(- \*\*Status\*\*: \*\*DIRECTIVE 37 SAFETY CORRECTIONS COMPLETE)/,
    failsafeMotionAddendum.trim() + '\n$1'
  );
  fs.writeFileSync(motionPath, motionContent, 'utf-8');
  if (fs.existsSync(artifactMotionPath)) {
    fs.writeFileSync(artifactMotionPath, motionContent, 'utf-8');
  }
  console.log('[MOTION] Updated Motion 51 with fail-safe recovery addendum');
}

// 3. Update 00_PROJECT_STATUS.md
const statusPath = path.resolve('brain/00_PROJECT_STATUS.md');
const artifactStatusPath = path.join(artifactDir, '00_PROJECT_STATUS.md');
let statusContent = fs.readFileSync(statusPath, 'utf-8');

const failsafeStatusNote = `
     * Fail-safe state machine implemented: \`WEB_STOPPED\`, \`NEW_PROCESS_STARTED\`, \`CONFIG_BACKUP_EXISTS\`, \`DEPLOY_SUCCESS\` tracked.
     * Pre-start failures automatically restore previous healthy web container (and restore backup env if modified), preventing production from remaining offline.
     * Post-start failures strictly preserve persistent key and alert Founder for manual recovery.
     * Isolated fault-injection tests (database check failure, backup failure, secret append failure, Compose validation failure) 100% passed on VPS.
     * Script SHA-256 character-for-character parity verified (\`d2aa8fadd472...\`).
`;

if (!statusContent.includes('Fail-safe state machine implemented')) {
  statusContent = statusContent.replace(
    /(7\. \*\*Master Rule 18 Execution Freeze Enforced\*\*:)/,
    failsafeStatusNote.trim() + '\n   $1'
  );
  fs.writeFileSync(statusPath, statusContent, 'utf-8');
  if (fs.existsSync(artifactStatusPath)) {
    fs.writeFileSync(artifactStatusPath, statusContent, 'utf-8');
  }
  console.log('[STATUS] Updated 00_PROJECT_STATUS.md with fail-safe recovery details');
}

// 4. Update EDCLIPSE_PHASE_HANDOFF.md
const handoffPath = path.resolve('brain/EDCLIPSE_PHASE_HANDOFF.md');
const artifactHandoffPath = path.join(artifactDir, 'EDCLIPSE_PHASE_HANDOFF.md');
let handoffContent = fs.readFileSync(handoffPath, 'utf-8');

if (!handoffContent.includes('Fail-safe state machine implemented')) {
  handoffContent = handoffContent.replace(
    /(6\. \*\*Operational State & Master Rule 18 Execution Freeze\*\*:)/,
    failsafeStatusNote.trim() + '\n   $1'
  );
  fs.writeFileSync(handoffPath, handoffContent, 'utf-8');
  if (fs.existsSync(artifactHandoffPath)) {
    fs.writeFileSync(artifactHandoffPath, handoffContent, 'utf-8');
  }
  console.log('[HANDOFF] Updated EDCLIPSE_PHASE_HANDOFF.md with fail-safe recovery details');
}
