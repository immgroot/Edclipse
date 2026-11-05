const fs = require('fs');
const path = require('path');

const motionLogPath = path.resolve('brain/00_DEVELOPMENT_MOTION_LOG.md');
const artifactMotionLogPath = 'C:/Users/omarm/.gemini/antigravity/brain/0c638420-58e7-4f04-a1a2-e85394836adb/00_DEVELOPMENT_MOTION_LOG.md';

const motion50 = `
---

### Phase 4.2 Motion 50: Final Coordinated Production Activation Runbook Hardening & Rollback Verification (Founder Directive 36)
- **Scope & Objectives**: Perform runbook hardening, Docker Compose secret-injection verification, and isolated rollback testing under Founder Directive 36; investigate and eliminate SSH task hang via bounded timeouts (\`BatchMode=yes\`, \`ConnectTimeout=10\`, 15-30s hard timeout); audit production VPS to confirm zero orphan processes, zero test containers, and 100% untouched production baseline; verify that Docker Compose injects \`PAYMENT_INTERNAL_PROOF_SECRET\` via \`env_file: - .env.production\` into \`edclipse_web\` without YAML modifications; formulate a safe, non-disclosing SHA-256 fingerprint verification method; execute isolated unit and VPS shell tests for pre-traffic rollback, post-traffic key preservation, bounded 30s healthchecks, and exit-code propagation; engineer a single, hardened 10-stage executable production rollout runbook; author authoritative report \`EDCLIPSE_PHASE_4_2_COORDINATED_ACTIVATION_RUNBOOK_HARDENING_REPORT.md\`; synchronize governance ledger; and enforce strict standdown under Master Rule 18 with zero production mutations.
- **Target Surfaces**: Contabo VPS (\`169.58.74.10\`), \`docker-compose.prod.yml\`, \`edclipse_web\` (\`96db18149860\`), \`scripts/dist/run_dlq_worker.cjs\`.
- **Git Branch**: \`main\` (synchronized with \`origin/main\`)
- **Active Production Release**: \`v1.28.1\` (\`057a296e74e93fb1d9edc090352f88bf2740d04b\`)
- **Active Container**: \`96db18149860\` (\`edclipse-web:candidate-v1.28.1-057a296\`, digest \`sha256:7b42c8256f90815b2283058fa9956e94fb57e7da71d22ca65e04a2236d008816\`)
- **Continuous Web Uptime**: **43+ hours continuous (0 restarts, 0 crashes, healthy)**
- **Action Summary**:
  1. **SSH Task Hang Investigated & Remediation Enforced (Directive 36 § 4 & § 8)**:
     - Diagnosed interactive pseudo-terminal hang in PowerShell on Windows; cancelled stalled task; verified all subsequent SSH commands enforce \`BatchMode=yes\`, \`ConnectTimeout=10\`, and hard execution timeouts (15–30s).
     - Confirmed production baseline is 100% untouched (container \`96db18149860\` Up 43 hours, PostgreSQL 16 healthy, Caddy healthy, 10/10 financial invariants green).
  2. **Docker Compose Secret Injection Verified (Directive 36 § 1)**:
     - Confirmed \`docker-compose.prod.yml\` service \`web\` reads \`env_file: - .env.production\`.
     - Executed \`docker compose config\` on VPS: verified all variables from \`.env.production\` inline into \`web.environment\`. Appending \`PAYMENT_INTERNAL_PROOF_SECRET\` to \`.env.production\` injects into \`edclipse_web\` upon recreation with zero YAML edits.
     - Worker receives identical secret via \`docker run --env-file\`.
  3. **Non-Disclosing Secret Parity Protocol Engineered (Directive 36 § 1)**:
     - Verified SHA-256 fingerprint matching protocol (\`printf "%s" "$SECRET" | sha256sum | awk '{print $1}'\`), comparing web container and worker fingerprints character-for-character without logging or disclosing plaintext secret bytes.
  4. **Isolated Rollback & Interlock Battery Passed (Directive 36 § 3 & § 4)**:
     - Node.js suite (\`scripts/test_directive_36_rollback_and_interlocks.cjs\`): Test 36.1 (Fingerprint Parity: PASS), Test 36.2 (Pre-Traffic Rollback: PASS), Test 36.3 (Post-Traffic Key Preservation: PASS), Test 36.4 (Bounded 30s Timeout: PASS).
     - VPS shell suite (\`scripts/test_runbook_mechanics_isolated.sh\`): Test A (Exit 0 propagation: PASS), Test B (Exit 2 propagation: PASS), Test C (Timeout 124 & trap container cleanup, 0 orphans: PASS), Test D (Safe fingerprinting: PASS).
  5. **Hardened 10-Stage Executable Runbook Formulated (Directive 36 § 2)**:
     - All commands bounded by documented timeouts (15s–60s); flock single-instance lock; \`trap cleanup_worker EXIT INT TERM\` container destruction; strict exit code preservation; traffic-drain check.
  6. **Living Documentation & Master Rule 18 Standdown (Directive 36 § 5 & Restrictions)**:
     - Authored \`EDCLIPSE_PHASE_4_2_COORDINATED_ACTIVATION_RUNBOOK_HARDENING_REPORT.md\`.
     - Zero production secrets provisioned, zero containers recreated, zero worker runs executed. Engineering stands down awaiting explicit Founder authorization.
- **Status**: **DIRECTIVE 36 RUNBOOK HARDENING COMPLETE — DOCKER COMPOSE SECRET INJECTION VERIFIED — 8/8 ISOLATED TESTS PASSED (100% GREEN) — DUAL-BOUNDARY ROLLBACK VERIFIED — HARDENED 10-STAGE RUNBOOK READY — CONDITIONAL GO RECOMMENDED — STRICT STANDDOWN UNDER MASTER RULE 18**
`;

let content = fs.readFileSync(motionLogPath, 'utf-8');
if (!content.includes('Phase 4.2 Motion 50: Final Coordinated Production Activation Runbook Hardening')) {
  fs.appendFileSync(motionLogPath, motion50, 'utf-8');
  console.log('[MOTION] Appended Motion 50 to brain/00_DEVELOPMENT_MOTION_LOG.md');
} else {
  console.log('[MOTION] Motion 50 already present in brain/00_DEVELOPMENT_MOTION_LOG.md');
}

if (fs.existsSync(artifactMotionLogPath)) {
  let artContent = fs.readFileSync(artifactMotionLogPath, 'utf-8');
  if (!artContent.includes('Phase 4.2 Motion 50: Final Coordinated Production Activation Runbook Hardening')) {
    fs.appendFileSync(artifactMotionLogPath, motion50, 'utf-8');
    console.log('[MOTION] Appended Motion 50 to artifact 00_DEVELOPMENT_MOTION_LOG.md');
  }
}
