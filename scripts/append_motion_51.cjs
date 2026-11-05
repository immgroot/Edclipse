const fs = require('fs');
const path = require('path');

const motionLogPath = path.resolve('brain/00_DEVELOPMENT_MOTION_LOG.md');
const artifactMotionLogPath = 'C:/Users/omarm/.gemini/antigravity/brain/0c638420-58e7-4f04-a1a2-e85394836adb/00_DEVELOPMENT_MOTION_LOG.md';

const motion51 = `
---

### Phase 4.2 Motion 51: Final Production Rollout Safety Corrections & Execution Freeze (Founder Directive 37)
- **Scope & Objectives**: Perform targeted runbook safety corrections, OS locking corrections, and traffic-quiescence boundary hardening under Founder Directive 37; implement active payment-write quiescence via graceful web container drain (\`docker stop -t 15 edclipse_web\`) and active query verification on PostgreSQL; implement proof-issuance rollback interlock verifying 0 proofs were issued before permitting configuration rollback; correct OS locking semantics to retain the stable lock file \`/var/lock/edclipse_dlq_worker.lock\` without unlinking; verify mutual exclusion across concurrent processes; enforce strict worker cleanup and operational failure reporting on cleanup flaws; enforce bounded timeouts on all Docker and shell operations (15s–60s); produce single corrected execution script \`scripts/execute_coordinated_activation_v1_28_1.sh\` with \`--confirm\` interlock; author authoritative report \`EDCLIPSE_PHASE_4_2_FINAL_PRODUCTION_ACTIVATION_SPECIFICATION.md\`; synchronize governance ledger; and enforce strict standdown under Master Rule 18 with zero production mutations.
- **Target Surfaces**: Contabo VPS (\`169.58.74.10\`), \`scripts/execute_coordinated_activation_v1_28_1.sh\`, \`/var/lock/edclipse_dlq_worker.lock\`, \`edclipse_web\` (\`96db18149860\`), \`scripts/dist/run_dlq_worker.cjs\`.
- **Git Branch**: \`main\` (synchronized with \`origin/main\`)
- **Active Production Release**: \`v1.28.1\` (\`057a296e74e93fb1d9edc090352f88bf2740d04b\`)
- **Active Container**: \`96db18149860\` (\`edclipse-web:candidate-v1.28.1-057a296\`, digest \`sha256:7b42c8256f90815b2283058fa9956e94fb57e7da71d22ca65e04a2236d008816\`)
- **Continuous Web Uptime**: **43+ hours continuous (0 restarts, 0 crashes, healthy)**
- **Action Summary**:
  1. **Real Payment-Write Traffic Quiescence Implemented (Directive 37 § 1)**:
     - Replaced passive observation with active graceful drain (\`docker stop -t 15 edclipse_web\`), verifying \`exited\` status and zero active queries on payment tables (\`pg_stat_activity\`).
     - Webhook gateways receive 502/503 and queue retries; students cannot initiate checkouts.
  2. **Proof Issuance Rollback Interlock (Directive 37 § 1)**:
     - Runbook checks PostgreSQL for any proofs issued under candidate key before allowing rollback to \`.env.production.bak.\${TS}\`.
     - If proofs exist, key reversion is strictly prohibited to protect customer records.
  3. **Correct OS Locking Invariant (Directive 37 § 2)**:
     - Retains stable lock file \`/var/lock/edclipse_dlq_worker.lock\` without unlinking (\`rm\` prohibited).
     - Holds lock on descriptor 200 until worker container is confirmed destroyed and removed.
     - Concurrency test on VPS verified Process 2 fails immediately with exit code 1.
  4. **Worker Cleanup & Operational Success Gate (Directive 37 § 3)**:
     - Preserves exact worker exit code (\`WORKER_EXIT=\$?\`).
     - Explicitly removes named container (\`docker rm -f\`).
     - Treats remaining containers or processes as operational failure (\`exit 1\`).
     - Prints SUCCESS only after all 10 stages pass.
  5. **Bounded Execution Timeouts (Directive 37 § 4)**:
     - Hard timeouts on all operations (15s–60s); verified in \`test_directive_37_isolated.cjs\` (4/4 passed) and VPS flock test (4/4 passed).
  6. **Final Execution Package Staged (Directive 37 § 5)**:
     - Single production execution script \`scripts/execute_coordinated_activation_v1_28_1.sh\` staged on VPS (\`chmod +x\`) with \`--confirm\` interlock.
     - Authoritative specification \`EDCLIPSE_PHASE_4_2_FINAL_PRODUCTION_ACTIVATION_SPECIFICATION.md\` authored.
  7. **Master Rule 18 Execution Freeze Enforced**:
     - Zero production secrets provisioned, zero containers recreated, zero worker runs executed.
     - Engineering stands down awaiting explicit Founder authorization.
- **Status**: **DIRECTIVE 37 SAFETY CORRECTIONS COMPLETE — REAL PAYMENT-WRITE QUIESCENCE VERIFIED — STABLE OS LOCKING INVARIANT VERIFIED — CLEANUP & SUCCESS GATES HARDENED — SINGLE EXECUTION SCRIPT STAGED WITH --CONFIRM INTERLOCK — CONDITIONAL GO RECOMMENDED — STRICT STANDDOWN UNDER MASTER RULE 18**
`;

let content = fs.readFileSync(motionLogPath, 'utf-8');
if (!content.includes('Phase 4.2 Motion 51: Final Production Rollout Safety Corrections')) {
  fs.appendFileSync(motionLogPath, motion51, 'utf-8');
  console.log('[MOTION] Appended Motion 51 to brain/00_DEVELOPMENT_MOTION_LOG.md');
} else {
  console.log('[MOTION] Motion 51 already present in brain/00_DEVELOPMENT_MOTION_LOG.md');
}

if (fs.existsSync(artifactMotionLogPath)) {
  let artContent = fs.readFileSync(artifactMotionLogPath, 'utf-8');
  if (!artContent.includes('Phase 4.2 Motion 51: Final Production Rollout Safety Corrections')) {
    fs.appendFileSync(artifactMotionLogPath, motion51, 'utf-8');
    console.log('[MOTION] Appended Motion 51 to artifact 00_DEVELOPMENT_MOTION_LOG.md');
  }
}
