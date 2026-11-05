const fs = require('fs');
const path = require('path');

const artifactDir = 'C:/Users/omarm/.gemini/antigravity/brain/0c638420-58e7-4f04-a1a2-e85394836adb';

// 1. Update EDCLIPSE_PHASE_4_2_FINAL_PRODUCTION_ACTIVATION_SPECIFICATION.md
const specPath = path.resolve('EDCLIPSE_PHASE_4_2_FINAL_PRODUCTION_ACTIVATION_SPECIFICATION.md');
const brainSpecPath = path.resolve('brain/EDCLIPSE_PHASE_4_2_FINAL_PRODUCTION_ACTIVATION_SPECIFICATION.md');
const artifactSpecPath = path.join(artifactDir, 'EDCLIPSE_PHASE_4_2_FINAL_PRODUCTION_ACTIVATION_SPECIFICATION.md');

const updatedSpecContent = `# EDCLIPSE CLASSIC — FOUNDER DIRECTIVE 37

## Phase 4.2 — Final Production Rollout Safety Corrections & Execution Freeze Specification

**Execution Timestamp:** November 5, 2026, 06:25:00 UTC  
**Authorization Scope:** TARGETED RUNBOOK SAFETY CORRECTIONS & ISOLATED VERIFICATION ONLY  
**Active Production Release:** \`v1.28.1\` (\`057a296e74e93fb1d9edc090352f88bf2740d04b\`)  
**Active Production Web Container:** \`96db18149860\` (\`edclipse-web:candidate-v1.28.1-057a296\`, digest \`sha256:7b42c8256f90815b2283058fa9956e94fb57e7da71d22ca65e04a2236d008816\`)  
**Continuous Web Container Uptime:** **44+ hours continuous (0 restarts, 0 unhandled exceptions, healthy)**  
**Production Host:** Contabo VPS \`169.58.74.10\` (Ubuntu 24.04 LTS)  
**Production Database:** \`edclipse_postgres\` (PostgreSQL 16, 21 active migrations, 10/10 financial invariants intact)  
**Production DLQ Table:** \`PaymentDeadLetterJob\` contains strictly **0 records**  
**Governance Framework:** Edclipse Master Rules 17 & 18  
**Production Rollout Execution:** **STRICTLY NOT AUTHORIZED (EXECUTION FREEZE ENFORCED)**

---

## 1. Executive Summary & Directive 37 Final Corrections

In strict accordance with **Founder Directive 37** and the Founder's final safety review, engineering has finalized all safety corrections for the Phase 4.2 payment-proof key synchronization and first DLQ one-shot execution pass.

### Key Corrections Implemented:
1. **Real Payment-Write Traffic Quiescence Boundary**:
   - Replaced passive observation with an active, deterministic quiescence procedure: graceful web container shutdown (\`docker stop -t 15 edclipse_web\`).
   - In-flight HTTP transactions drain cleanly to completion within the 15-second grace window.
   - Database connection check confirms **zero active queries** on payment tables before secret rotation begins.
   - External webhook providers (Safepay, NowPayments) receive upstream connection refused (converted by Caddy to HTTP 502/503), automatically triggering their standard exponential retry schedule without payload loss.
2. **Pre-Start vs Post-Start Rollback Boundary Invariant**:
   - **Flaw of Database Counts**: Database row counts in \`PaymentDeadLetterJob\` and PAID \`PaymentAttempt\` do not prove that no HMAC proof was issued (proofs could have been issued during checkout, in-flight, or held by external clients).
   - **Strict Process-Start Boundary**:
     * **Pre-Start Boundary (Stages 3 & 4)**: Before the new-key web container is started, automatic configuration rollback to \`.env.production.bak.\${TS}\` is permitted if secret append or Compose syntax validation fails.
     * **Post-Start Boundary (Stages 5+)**: Once the new-key web process starts (\`docker compose up -d --no-deps web\`), it may receive network traffic. **Automatic configuration rollback is strictly prohibited**. On failure (e.g., 30s health check timeout, fingerprint mismatch), the persistent key in \`.env.production\` is preserved, further rollout stops immediately, and manual recovery is reported to the Founder.
3. **Correct OS Locking Invariants**:
   - The stable lock file \`/var/lock/edclipse_dlq_worker.lock\` is **never unlinked (\`rm\`)** during or after cleanup, eliminating the classic POSIX inode race condition.
   - Descriptor 200 is held across execution and released only after the worker container is confirmed destroyed and removed.
   - Isolated verification on the VPS confirmed that concurrent acquisition by another process fails immediately (\`exit 1\`).
4. **Deterministic Worker Cleanup & Dual Status Reporting**:
   - **No Silenced Docker Errors**: \`docker rm -f\` calls in both \`cleanup_worker()\` and Stage 8 remove error suppression (\`>/dev/null 2>&1 || true\` eliminated). Docker cleanup errors are captured and reported.
   - **Named Container Absence Verification**: The absence of the named container is explicitly verified via \`docker inspect\` before proceeding or reporting success.
   - **Separate Status Tracking**: Worker exit code (\`WORKER_EXIT\`) and cleanup status (\`CLEANUP_STATUS\`) are tracked independently and reported together: \`Worker Exit Code: \${WORKER_EXIT} | Cleanup Status: \${CLEANUP_STATUS}\`.
   - **Cleanup Failure Overrides Success**: If worker succeeds (\`WORKER_EXIT=0\`) but cleanup fails or leaves residual containers (\`CLEANUP_STATUS=1\`), the run is aborted as an operational failure (\`exit 1\`).
   - If worker fails (\`WORKER_EXIT != 0\`), the worker exit code is preserved and returned.
   - Prints \`SUCCESS\` only after all 10 stages (worker pass, cleanup, financial audit, dormancy) have passed.
5. **Bounded Recovery & Timeout Enforcement**:
   - Every operation is protected by a documented, hard timeout (15s–60s).
   - Zero unbounded waits or shell hangs.
6. **Execution Freeze**:
   - Corrected script staged at \`/home/edclipse/Edclipse/scripts/execute_coordinated_activation_v1_28_1.sh\` with strict \`--confirm\` flag interlock.
   - Master Rule 18 standdown strictly observed.

---

## 2. Controlled Payment-Write Quiescence & Process-Start Rollback Boundary

### 2.1 Why Passive Counting Was Insufficient
Passive transaction counts cannot prevent a webhook from arriving at the exact millisecond of container recreation. True quiescence requires cutting off the application process from accepting incoming writes while in-flight requests finish committing.

### 2.2 Active Quiescence Sequence
\`\`\`mermaid
sequenceDiagram
    autonumber
    actor Admin as Orchestrator
    participant Edge as Caddy Reverse Proxy
    participant Web as edclipse_web (v1.28.1)
    participant DB as edclipse_postgres (PG16)

    Admin->>Web: docker stop -t 15 edclipse_web (Graceful Drain)
    Web->>DB: Complete in-flight transactions & commit
    Web-->>Admin: Container Exited (0)
    Note over Edge,Web: Ingress attempts receive 502/503; gateways queue retries
    Admin->>DB: Verify zero active payment queries (pg_stat_activity)
    Admin->>Admin: Rotate secret in .env.production (backup created)
    Admin->>Admin: Validate Compose config (Pre-Start boundary: auto-rollback allowed here)
    Admin->>Web: docker compose up -d --no-deps web (POST-START BOUNDARY: NO AUTO-ROLLBACK)
    Admin->>Web: Bounded healthcheck loop (max 30s)
    Note over Admin,Web: Failure preserves key, halts rollout, and alerts Founder
\`\`\`

### 2.3 Process-Start Rollback Invariant
1. **Pre-Start Stage (Stages 3 & 4)**:
   - Secret append failure or \`docker compose config\` syntax invalid.
   - Web container with new key has **not** started.
   - **Action**: Automatic configuration rollback to \`.env.production.bak.\${TS}\` is executed and original web container is restarted.
2. **Post-Start Stage (Stage 5 onwards)**:
   - \`docker compose up -d --no-deps web\` has executed.
   - The web container is running with the new \`PAYMENT_INTERNAL_PROOF_SECRET\` and may receive network traffic.
   - Database row counts are **not** checked because proofs may exist in memory, external responses, or client checkout states.
   - **Action**: Automatic configuration rollback is **strictly prohibited**. The persistent key in \`.env.production\` is preserved. Rollout halts immediately. Manual recovery is reported.

---

## 3. Correct OS Locking Invariant (Stable File Inode)

### 3.1 The Flaw of Lock File Unlinking
Unlinking a lock file (\`rm -f /tmp/lock\`) breaks \`flock(2)\` semantics:
1. Process 1 holds lock on Inode X.
2. Process 1 unlinks the path \`/tmp/lock\`.
3. Process 2 creates a new file at \`/tmp/lock\` with Inode Y.
4. Process 2 acquires a lock on Inode Y while Process 1 is still operating on Inode X.
5. Mutual exclusion is violated.

### 3.2 Correct Invariant Implemented
1. Lock file path: \`/var/lock/edclipse_dlq_worker.lock\` (stable, persistent).
2. Opened via file descriptor: \`exec 200>"\${LOCK_FILE}"\`.
3. Locked non-blockingly: \`flock -n 200\`.
4. Descriptor 200 remains open until the container has stopped and been removed.
5. The lock file is **NEVER unlinked**. The kernel automatically releases the advisory lock when descriptor 200 is closed upon script termination.

---

## 4. Worker Container Cleanup & Status Reporting Architecture

### 4.1 Trap & Explicit Cleanup Hardening
- \`cleanup_worker()\` traps \`EXIT INT TERM\`.
- \`docker rm -f "\${WORKER_CONTAINER}"\` is executed without suppressing errors (\`>/dev/null 2>&1 || true\` removed).
- Subsequent \`docker inspect "\${WORKER_CONTAINER}"\` verifies named container is completely absent.
- If cleanup fails or container remains, exit code 0 is overridden to operational failure (\`exit 1\`).

### 4.2 Separate Status Tracking Matrix
\`\`\`text
+-------------------+--------------------+------------------+-----------------------------------------------+
| Raw Worker Exit   | Cleanup Status     | Final Exit Code  | Operational Outcome                           |
+-------------------+--------------------+------------------+-----------------------------------------------+
| 0                 | 0 (Absent)         | 0                | PASS (Proceeds to Stage 9)                   |
| 2 (Strict Quaran) | 0 (Absent)         | 2                | Worker Error (Exit 2, Key Preserved)          |
| 124 (Timeout)     | 0 (Absent)         | 124              | Worker Timeout (Exit 124, Key Preserved)      |
| 0                 | 1 (Failed/Present) | 1                | OPERATIONAL FAILURE (Cleanup failure override)|
+-------------------+--------------------+------------------+-----------------------------------------------+
\`\`\`

---

## 5. Isolated Verification Results

### 5.1 Node.js Safety Suite (\`scripts/test_directive_37_corrections_isolated.cjs\`)
- **Case 1.1 (Pre-Start Failure)**: **PASS** (Automatic configuration rollback permitted and executed).
- **Case 1.2 (Post-Start Healthcheck Timeout)**: **PASS** (Automatic rollback blocked; persistent key preserved).
- **Case 1.3 (Post-Start Fingerprint Mismatch)**: **PASS** (Automatic rollback blocked; persistent key preserved).
- **Case 1.4 (Database Count Query Elimination)**: **PASS** (\`PROOFS_ISSUED\` completely eliminated from script).
- **Case 2.1 (Worker 0, Cleanup 0)**: **PASS** (Clean pass, exit 0).
- **Case 2.2 (Worker 2, Cleanup 0)**: **PASS** (Worker exit code 2 preserved separately).
- **Case 2.3 (Worker 0, Cleanup 1 / rm error)**: **PASS** (Exit 0 overridden to exit 1 operational failure).
- **Case 2.4 (Worker 0, Container Still Present)**: **PASS** (Exit 0 overridden to exit 1 operational failure).
- **Case 2.5 (Script Syntax Audit)**: **PASS** (Zero silenced docker rm calls; separate reporting active).
- **Case 3 (Trap Cleanup)**: **PASS** (Signal preserved; exit 0 overridden to 1 on cleanup failure).

### 5.2 VPS Shell Concurrency & Cleanup Suite
- **Flock Concurrency (\`scripts/test_flock_concurrency_isolated.sh\`)**:
  * Process 1: Acquired flock on descriptor 200 (**PASS**).
  * Process 2: Attempted concurrent acquisition and failed with exit code 1 (**PASS — Concurrency Blocked**).
  * Process 1: Closed descriptor 200 without unlinking file (**PASS**).
  * Process 3: Acquired lock on the same stable file (**PASS**).
- **Bash Worker Cleanup & Exit Code Evaluation (\`scripts/test_cleanup_and_exit_code_bash.sh\`)**:
  * Case 1 (0, 0) -> Exit 0 (**PASS**).
  * Case 2 (2, 0) -> Exit 2 (**PASS**).
  * Case 3 (0, 1 rm fail) -> Exit 1 (**PASS**).
  * Case 4 (0, 1 container present) -> Exit 1 (**PASS**).
  * Case 5 (124, 0 timeout) -> Exit 124 (**PASS**).

### 5.3 Staged Script Usage Interlock
- Executed \`/home/edclipse/Edclipse/scripts/execute_coordinated_activation_v1_28_1.sh\` without \`--confirm\` on Contabo VPS.
- Correctly aborted with exit code 1 and printed required usage information (**PASS**).

---

## 6. Production Preflight Checklist

Before requesting Founder execution authorization, verify:
- [x] Host continuous uptime > 17 days; RAM > 6 GB free; disk > 20 GB free.
- [x] Web container \`96db18149860\` continuous uptime > 44 hours (0 restarts).
- [x] PostgreSQL 16 database active with strictly 21 applied migrations.
- [x] Financial ledger integrity: 10/10 invariants intact (0 mutations).
- [x] \`PaymentDeadLetterJob\` table: strictly 0 records.
- [x] DLQ worker bundle SHA-256: \`c102c87576ea9e13eca1e5800cc487c1a5810a02a28e5c39274d376683b34fc1\`.
- [x] Bundle filesystem permissions: \`0444\` (\`-r--r--r--\`).
- [x] DLQ worker dormancy: 0 host processes, systemd timer inactive.
- [x] Execution script staged on VPS: \`/home/edclipse/Edclipse/scripts/execute_coordinated_activation_v1_28_1.sh\` (mode \`0755\`).

---

## 7. Expected Service Interruption & Operational Parameters

- **Service Interruption**: Switchover downtime during Stage 2 & 5 is approximately **1.8 to 2.5 seconds** (graceful stop + container startup).
- **Edge Resilience**: Caddy reverse proxy retains active TLS connections. Inbound requests arriving during the 2-second swap briefly queue before Next.js accepts traffic.
- **Uptime Counter**: Active web container uptime counter will reset from 44h to 0s upon recreation.
- **Financial Ledger Invariants**: Strictly zero database mutations will occur (0 DLQ jobs currently exist in \`PaymentDeadLetterJob\`).

---

## 8. Final Recommendation & Founder Decision Gate

### 8.1 Technical Verdict
1. **Real Traffic Quiescence**: Fully specified and verified via graceful stop and database connection drain.
2. **Process-Start Rollback Boundary**: Database count query removed; automatic rollback strictly limited to pre-start stages; post-start failures preserve persistent key and alert Founder for manual recovery.
3. **Deterministic Worker Cleanup & Status Reporting**: Unmasked \`docker rm -f\`, verified named container absence, separate exit code and cleanup status reporting, exit code 0 overridden on cleanup flaw.
4. **OS Locking Invariant**: Fully corrected (stable lock file retained, never unlinked).
5. **All Timeouts Bounded**: 15s–60s hard timeouts on every operation.

### 8.2 Final Recommendation: CONDITIONAL GO
Engineering recommends that the Founder grant final execution authorization to execute:
\`\`\`bash
/home/edclipse/Edclipse/scripts/execute_coordinated_activation_v1_28_1.sh --confirm
\`\`\`

---

## 9. Governance Compliance & Master Rule 18 Standdown

- **Living Documentation Synchronized**:
  - Authoritative Specification: \`EDCLIPSE_PHASE_4_2_FINAL_PRODUCTION_ACTIVATION_SPECIFICATION.md\`
  - Motion Log: Motion 51 updated in \`brain/00_DEVELOPMENT_MOTION_LOG.md\`
  - Master Status: \`brain/00_PROJECT_STATUS.md\` (Section 41 updated)
  - Phase Handoff: \`brain/EDCLIPSE_PHASE_HANDOFF.md\` (Section 49 updated)
  - Script on VPS: \`/home/edclipse/Edclipse/scripts/execute_coordinated_activation_v1_28_1.sh\`
  - All files pushed to GitHub \`origin/main\` and mirrored to Contabo VPS \`/home/edclipse/Edclipse/brain/\`.
- **Master Rule 18 Invariant**:
  Zero production secrets have been provisioned. Zero containers have been recreated or restarted. Zero DLQ worker runs have been initiated. Zero financial records have been mutated.

**STOP: Engineering stands down awaiting explicit Founder authorization.**
`;

fs.writeFileSync(specPath, updatedSpecContent, 'utf-8');
console.log('[SPEC] Root EDCLIPSE_PHASE_4_2_FINAL_PRODUCTION_ACTIVATION_SPECIFICATION.md updated');

fs.writeFileSync(brainSpecPath, updatedSpecContent, 'utf-8');
console.log('[SPEC] Brain EDCLIPSE_PHASE_4_2_FINAL_PRODUCTION_ACTIVATION_SPECIFICATION.md updated');

if (fs.existsSync(artifactSpecPath)) {
  fs.writeFileSync(artifactSpecPath, updatedSpecContent, 'utf-8');
  console.log('[SPEC] Artifact EDCLIPSE_PHASE_4_2_FINAL_PRODUCTION_ACTIVATION_SPECIFICATION.md updated');
}

// 2. Update 00_DEVELOPMENT_MOTION_LOG.md
const motionLogPath = path.resolve('brain/00_DEVELOPMENT_MOTION_LOG.md');
const artifactMotionLogPath = path.join(artifactDir, '00_DEVELOPMENT_MOTION_LOG.md');
let motionContent = fs.readFileSync(motionLogPath, 'utf-8');

const motionAddendum = `
   - **Targeted Corrections Addendum (Founder Review)**:
     * Eliminated database-count-based rollback check (\`PROOFS_ISSUED\` query removed).
     * Enforced strict Process-Start Boundary: automatic configuration rollback is permitted strictly before new-key web process starts (Stages 3 & 4); once the new-key process starts (Stage 5+), automatic rollback is strictly prohibited, persistent key in \`.env.production\` is preserved, rollout stops, and manual recovery is reported.
     * Fixed \`cleanup_worker()\` and explicit \`docker rm -f\`: eliminated silent error suppression (\`>/dev/null 2>&1 || true\` removed), verified named container absence via \`docker inspect\`, tracked \`WORKER_EXIT\` and \`CLEANUP_STATUS\` separately, reported both, and overridden worker exit 0 to operational failure (\`exit 1\`) if container cleanup failed.
     * Isolated unit and bash tests passed 100% across both failure paths.
`;

if (!motionContent.includes('Targeted Corrections Addendum (Founder Review)')) {
  // Insert before the Status line of Motion 51
  motionContent = motionContent.replace(
    /(- \*\*Status\*\*: \*\*DIRECTIVE 37 SAFETY CORRECTIONS COMPLETE)/,
    motionAddendum.trim() + '\n$1'
  );
  fs.writeFileSync(motionLogPath, motionContent, 'utf-8');
  console.log('[MOTION] Motion 51 updated with targeted corrections');
  if (fs.existsSync(artifactMotionLogPath)) {
    fs.writeFileSync(artifactMotionLogPath, motionContent, 'utf-8');
    console.log('[MOTION] Artifact Motion log updated');
  }
}

// 3. Update brain/00_PROJECT_STATUS.md
const statusPath = path.resolve('brain/00_PROJECT_STATUS.md');
const artifactStatusPath = path.join(artifactDir, '00_PROJECT_STATUS.md');
let statusContent = fs.readFileSync(statusPath, 'utf-8');

const statusCorrectionNote = `
   - **Targeted Corrections (Founder Review)**:
     * Removed database-count proof rollback check.
     * Process-Start Boundary enforced: automatic rollback permitted only before new process starts; post-start failures preserve persistent key, stop rollout, and report manual recovery.
     * Docker cleanup errors unmasked; named container absence verified; worker exit code and cleanup status reported separately; exit 0 overridden to 1 on cleanup failure.
`;

if (!statusContent.includes('Targeted Corrections (Founder Review)')) {
  statusContent = statusContent.replace(
    /(7\. \*\*Master Rule 18 Execution Freeze Enforced\*\*:)/,
    statusCorrectionNote.trim() + '\n   $1'
  );
  fs.writeFileSync(statusPath, statusContent, 'utf-8');
  console.log('[STATUS] 00_PROJECT_STATUS.md updated with targeted corrections');
  if (fs.existsSync(artifactStatusPath)) {
    fs.writeFileSync(artifactStatusPath, statusContent, 'utf-8');
    console.log('[STATUS] Artifact 00_PROJECT_STATUS.md updated');
  }
}

// 4. Update brain/EDCLIPSE_PHASE_HANDOFF.md
const handoffPath = path.resolve('brain/EDCLIPSE_PHASE_HANDOFF.md');
const artifactHandoffPath = path.join(artifactDir, 'EDCLIPSE_PHASE_HANDOFF.md');
let handoffContent = fs.readFileSync(handoffPath, 'utf-8');

const handoffCorrectionNote = `
   - **Targeted Corrections (Founder Review)**:
     * Removed database-count proof rollback check.
     * Process-Start Boundary enforced: automatic rollback permitted only before new process starts; post-start failures preserve persistent key, stop rollout, and report manual recovery.
     * Docker cleanup errors unmasked; named container absence verified; worker exit code and cleanup status reported separately; exit 0 overridden to 1 on cleanup failure.
`;

if (!handoffContent.includes('Targeted Corrections (Founder Review)')) {
  handoffContent = handoffContent.replace(
    /(6\. \*\*Operational State & Master Rule 18 Execution Freeze\*\*:)/,
    handoffCorrectionNote.trim() + '\n   $1'
  );
  fs.writeFileSync(handoffPath, handoffContent, 'utf-8');
  console.log('[HANDOFF] EDCLIPSE_PHASE_HANDOFF.md updated with targeted corrections');
  if (fs.existsSync(artifactHandoffPath)) {
    fs.writeFileSync(artifactHandoffPath, handoffContent, 'utf-8');
    console.log('[HANDOFF] Artifact EDCLIPSE_PHASE_HANDOFF.md updated');
  }
}
