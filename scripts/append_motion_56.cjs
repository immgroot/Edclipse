const fs = require('fs');

// 1. Append Motion 56 to brain/00_DEVELOPMENT_MOTION_LOG.md
const motionLogPath = 'brain/00_DEVELOPMENT_MOTION_LOG.md';
let motionLog = fs.readFileSync(motionLogPath, 'utf-8');

const motion56 = `

---

### Phase 4.2 Motion 56: Final DLQ Canary Readiness & Operational Safety (Founder Directive 41)
- **Scope & Objectives**: Fulfill Founder Directive 41 by implementing four final safeguards for the scheduled runner ahead of production canary execution; enforce strict bundle pinning by accepting solely the authorized production worker bundle SHA-256 (\`c7d3ec3e938dbed99fd81bb439007879f5fa0fdb5358a4a937706932d5c14299\`) and failing closed (exit 1) on any mismatch; enforce cleanup exit-code integrity so that cleanup failures in EXIT and signal traps force exit code 1 (overriding worker exit 0) and verify named container absence via \`docker inspect\`; unify deployment and worker flock mutex to \`/var/lock/edclipse_dlq_worker.lock\` (descriptor 200) without unlinking; stage a repeatable 5-stage production canary procedure using \`--canary\` CLI flag without mutating \`.env.production\`; expand isolated fault-injection test suite \`tests/test_dlq_runner_fault_injection.sh\` to 12 test vectors (35 assertions) and execute with 100% pass on Contabo VPS; confirm script and bundle cryptographic parity between Git and VPS; author authoritative report \`EDCLIPSE_PHASE_4_2_DLQ_CANARY_READINESS_REPORT.md\`; and enforce strict Master Rule 18 execution freeze.
- **Target Surfaces**: \`scripts/run_dlq_oneshot.sh\`, \`scripts/dist/run_dlq_worker.cjs\`, \`/var/lock/edclipse_dlq_worker.lock\`, \`tests/test_dlq_runner_fault_injection.sh\`, \`EDCLIPSE_PHASE_4_2_DLQ_CANARY_READINESS_REPORT.md\`.
- **Git Branch**: \`main\`
- **Active Production Release**: \`v1.28.1\` (\`057a296e74e93fb1d9edc090352f88bf2740d04b\`)
- **Active Web Container**: \`77a2b87c1ebe\` (\`edclipse-web:candidate-v1.28.1-057a296\`, Up healthy, 0 restarts, uptime >2h)
- **Authorized Worker Bundle Checksum**: \`c7d3ec3e938dbed99fd81bb439007879f5fa0fdb5358a4a937706932d5c14299\` (mode \`0444\`)
- **Hardened Runner Script Checksum**: \`f33b6541eb558cab3c91ad474e7e43f88ef488847e0dd4afb7938f7513a438aa\` (mode \`0755\`)
- **Action Summary**:
  1. **Strict Bundle Pinning (Directive 41 § 1)**:
     - Set \`AUTHORIZED_BUNDLE_HASH="c7d3ec3e938dbed99fd81bb439007879f5fa0fdb5358a4a937706932d5c14299"\` in \`scripts/run_dlq_oneshot.sh\`.
     - Completely removed legacy fallback hashes (including \`0bb661...\`).
     - Script fails closed with exit code 1 on any discrepancy.
  2. **Cleanup Exit-Code Integrity & Container Absence (Directive 41 § 2)**:
     - In \`cleanup_worker()\`, added explicit check: if \`CLEANUP_STATUS != 0\`, logs alert and issues explicit \`exit 1\`.
     - In bash, calling \`exit 1\` within an EXIT trap overrides previous \`exit 0\` from the body of the script, guaranteeing that cleanup failures can never return exit code 0.
     - Authored mock-Docker test vector (Vector 12) simulating clean worker run with stuck container: verified runner forces exit code 1 and reports \`OPERATIONAL FAILURE\`.
  3. **Lock Consistency & Mutual Exclusion (Directive 41 § 3)**:
     - Updated default lock file to \`/var/lock/edclipse_dlq_worker.lock\` (with \`/tmp/edclipse_dlq_worker.lock\` fallback if permissions require).
     - Aligned with activation script descriptor 200, preventing any overlap between deployment mutations and worker executions.
     - Guaranteed that lock file is never unlinked or deleted.
  4. **Canary Invocation via CLI Flag (Directive 41 § 4)**:
     - Implemented \`--canary\` CLI flag in \`scripts/run_dlq_oneshot.sh\`.
     - Dynamically sets \`DLQ_ENABLED="true"\` in runner memory and passes \`-e DLQ_WORKER_ENABLED=true\` into the Docker container without modifying \`.env.production\` on disk.
     - Preserved dormancy for recurring scheduled runs.
  5. **Automated Testing Battery (138 / 138 Assertions Green)**:
     - \`tests/test_dlq_runner_fault_injection.sh\` (12 test vectors on Contabo VPS): **35/35 assertions PASSED (100% green)**.
     - \`tests/test_dlq_worker_remediation.ts\`: **62/62 PASSED (100% green)**.
     - \`tests/test_dlq_terminal_state_protection.ts\`: **41/41 PASSED (100% green)**.
     - Total: 138/138 automated tests passing across VPS and local runners. Zero residual containers.
  6. **Cryptographic Parity & Dormancy Verified on VPS**:
     - Verified character-for-character SHA-256 parity between Git and VPS: runner (\`f33b6541...\`), bundle (\`c7d3ec3e...\`, mode \`0444\`).
     - Verified scheduling units (\`edclipse-dlq.service\`, \`edclipse-dlq.timer\`) remain strictly uninstalled from \`/etc/systemd/system/\`.
  7. **Financial & Operational Invariants Intact**:
     - 10/10 financial ledger invariants confirmed intact (8 Orders, 2 PaymentAttempts, 1 Enrollment, 5 Users, 0 DLQ jobs).
     - Web container \`77a2b87c1ebe\` continuously healthy, 0 restarts, 0 5xx responses.
     - Authoritative report authored: \`EDCLIPSE_PHASE_4_2_DLQ_CANARY_READINESS_REPORT.md\`.
     - Master Rule 18 execution freeze strictly re-engaged; standing down awaiting Founder authorization before canary execution.
- **Authoritative Report**: \`EDCLIPSE_PHASE_4_2_DLQ_CANARY_READINESS_REPORT.md\`
- **Status**: **DLQ CANARY READINESS COMPLETE — 138/138 AUTOMATED TESTS PASSED (100% GREEN) — BUNDLE PINNED STRICTLY — CLEANUP EXIT CODE 1 ENFORCED — LOCK MUTEX UNIFIED — SYSTEMD UNITS DORMANT — CONDITIONAL GO FOR PRODUCTION CANARY — STRICT STANDDOWN UNDER MASTER RULE 18**
`;

fs.writeFileSync(motionLogPath, motionLog.trimEnd() + motion56 + '\n', 'utf-8');
console.log('Updated motion log.');

// 2. Append Section 46 to brain/00_PROJECT_STATUS.md
const statusPath = 'brain/00_PROJECT_STATUS.md';
let statusContent = fs.readFileSync(statusPath, 'utf-8');

const section46 = `

## 46. Phase 4.2 DLQ Canary Readiness & Operational Safety (Directive 41)

1. **Four Final Safety Corrections Implemented**:
   - **Strict Bundle Pinning**: Configured \`AUTHORIZED_BUNDLE_HASH="c7d3ec3e938dbed99fd81bb439007879f5fa0fdb5358a4a937706932d5c14299"\` in \`scripts/run_dlq_oneshot.sh\`. Removed legacy fallback hashes (including \`0bb661...\`). Mismatches fail closed immediately with exit code 1.
   - **Cleanup Exit-Code Integrity**: Added explicit \`exit 1\` in \`cleanup_worker()\` if \`CLEANUP_STATUS != 0\`. In bash, an explicit \`exit 1\` inside an EXIT/signal trap overrides a previous \`exit 0\`, guaranteeing that cleanup failures can never return code 0. Residual containers are treated as operational failures.
   - **Lock Mutex Consistency**: Defaulted lock path to \`/var/lock/edclipse_dlq_worker.lock\` (descriptor 200), unifying deployment activations and recurring DLQ worker runs under one mutex. File is strictly preserved and never unlinked.
   - **Production Canary Preparation**: Supported \`--canary\` CLI flag to pass \`DLQ_WORKER_ENABLED=true\` into the runner and container without modifying \`.env.production\`. Bounded 5-stage canary protocol established.
2. **Automated Testing & Fault-Injection Results (138 / 138 Green)**:
   - \`tests/test_dlq_runner_fault_injection.sh\` expanded to 12 vectors (35 assertions) and executed on Contabo VPS: **35/35 assertions PASSED (100% green)**.
   - Regression suites: \`tests/test_dlq_worker_remediation.ts\` (62/62 PASSED), \`tests/test_dlq_terminal_state_protection.ts\` (41/41 PASSED). Total: 138/138 passing.
3. **Cryptographic Parity & Dormancy Verified on VPS**:
   - Runner SHA-256: \`f33b6541eb558cab3c91ad474e7e43f88ef488847e0dd4afb7938f7513a438aa\` (mode \`0755\`).
   - Bundle SHA-256: \`c7d3ec3e938dbed99fd81bb439007879f5fa0fdb5358a4a937706932d5c14299\` (mode \`0444\`).
   - Scheduling units (\`edclipse-dlq.service\`, \`edclipse-dlq.timer\`) remain strictly dormant and uninstalled from \`/etc/systemd/system/\`.
4. **Production Health & Financial Invariants**:
   - Production web container \`77a2b87c1ebe\` continuously healthy, 0 restarts, 0 5xx responses.
   - 10/10 financial ledger invariants confirmed intact (8 Orders, 2 PaymentAttempts, 1 Enrollment, 5 Users, 0 DLQ jobs).
5. **Operational Standdown & Recommendation**:
   - Web Service: **GO** (Healthy, active production).
   - Production Canary Pass: **CONDITIONAL GO (READY FOR CANARY EXECUTION)**. Awaiting explicit Founder authorization under Master Rule 18 before running \`run_dlq_oneshot.sh --canary\`.
   - Recurring DLQ Automation: **STRICT STANDDOWN**. A clean canary pass does NOT authorize recurring systemd timer activation.
`;

fs.writeFileSync(statusPath, statusContent.trimEnd() + section46 + '\n', 'utf-8');
console.log('Updated project status.');

// 3. Append Section 54 to brain/EDCLIPSE_PHASE_HANDOFF.md
const handoffPath = 'brain/EDCLIPSE_PHASE_HANDOFF.md';
let handoffContent = fs.readFileSync(handoffPath, 'utf-8');

const section54 = `

## 54. Phase 4.2 DLQ Canary Readiness & Operational Safety Handoff (Directive 41)

1. **Remediation & Hardening Summary**:
   - Bundle Pinning: Hardcoded \`AUTHORIZED_BUNDLE_HASH="c7d3ec3e938dbed99fd81bb439007879f5fa0fdb5358a4a937706932d5c14299"\`. Legacy hashes rejected; mismatch fails closed with exit code 1.
   - Cleanup Exit Integrity: In \`cleanup_worker()\`, \`CLEANUP_STATUS != 0\` forces \`exit 1\` in bash EXIT trap, ensuring exit code 0 is never returned on residual container or removal failure. Verified by isolated mock-Docker fault injection (Vector 12).
   - Unified Mutex: \`/var/lock/edclipse_dlq_worker.lock\` on descriptor 200 unifies deployment runbook and DLQ runner. Inode is preserved; unlinking strictly prohibited.
   - Canary Invocation: \`scripts/run_dlq_oneshot.sh --canary\` executes a single isolated pass with \`DLQ_WORKER_ENABLED=true\` in-process without touching \`.env.production\`.
2. **Automated Test Results (138 / 138 Assertions Green)**:
   - \`tests/test_dlq_runner_fault_injection.sh\` (12 vectors, 35 assertions on Contabo VPS): 35/35 PASSED (100% green).
   - \`tests/test_dlq_worker_remediation.ts\`: 62/62 PASSED (100% green).
   - \`tests/test_dlq_terminal_state_protection.ts\`: 41/41 PASSED (100% green).
   - Total: 138/138 automated test assertions passing. Zero residual containers.
3. **Cryptographic Parity & Dormancy Verified on VPS**:
   - Runner script SHA-256: \`f33b6541eb558cab3c91ad474e7e43f88ef488847e0dd4afb7938f7513a438aa\` (mode \`0755\`).
   - Worker bundle SHA-256: \`c7d3ec3e938dbed99fd81bb439007879f5fa0fdb5358a4a937706932d5c14299\` (mode \`0444\`).
   - Units \`edclipse-dlq.service\` and \`edclipse-dlq.timer\` strictly uninstalled from \`/etc/systemd/system/\`.
4. **Security & Financial Ledger Invariants**:
   - Web container \`77a2b87c1ebe\` Up healthy, 0 restarts, 0 5xx responses.
   - Financial ledger: 10/10 invariants preserved intact (8 Orders, 2 PaymentAttempts, 1 Enrollment, 5 Users, 0 DLQ jobs).
   - Zero database mutations occurred during testing.
5. **Master Rule 18 Operational Standdown**:
   - Zero production executions authorized.
   - Production canary execution requires explicit Founder approval.
   - Recurring automation remains strictly blocked.
`;

fs.writeFileSync(handoffPath, handoffContent.trimEnd() + section54 + '\n', 'utf-8');
console.log('Updated phase handoff.');
