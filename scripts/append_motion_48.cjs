const fs = require('fs');
const path = require('path');

const motionLogPath = path.resolve('brain/00_DEVELOPMENT_MOTION_LOG.md');
const artifactMotionLogPath = 'C:/Users/omarm/.gemini/antigravity/brain/0c638420-58e7-4f04-a1a2-e85394836adb/00_DEVELOPMENT_MOTION_LOG.md';

const motion48 = `
---

### Phase 4.2 Motion 48: Payment Proof Secret Compatibility & DLQ Activation Blocker Resolution (Founder Directive 34)
- **Scope & Objectives**: Perform strict read-only audit and isolated dynamic rehearsal under Founder Directive 34 to resolve the missing production payment-proof HMAC secret blocker, establish cryptographic compatibility between proof generation and verification, and formulate a zero-downtime activation-ready configuration plan; trace the complete payment-proof lifecycle (preimage construction, HMAC signing, storage, verification, and DLQ worker processing); inspect production configuration surfaces (\`.env.production\`, docker-compose environment blocks, running container \`96db18149860\`, worker runtime environment); identify the authoritative signing key and root cause of the missing secret; execute a 6-scenario isolated dynamic rehearsal in a disposable PostgreSQL 16 container verifying producer/worker parity, mismatched key rejection (exit 2 quarantine), missing key fail-closed (exit 1 abort), conflicting secrets interlock, weak secret entropy interlock, and bounded timeout with named-container cleanup trap; formulate a safe, non-destructive secret configuration plan (strictly rejecting reuse of \`SESSION_SECRET\` or \`CRON_SECRET\` to preserve cryptographic domain separation; dedicated 256-bit hex key installation with mode \`0600\`; zero web container restarts required); review activation timeout and locking mechanics; author authoritative report \`EDCLIPSE_PHASE_4_2_PAYMENT_PROOF_SECRET_COMPATIBILITY_REPORT.md\`; synchronize governance ledger; and enforce strict standdown under Master Rule 18 with zero production mutations.
- **Target Surfaces**: Contabo VPS (\`169.58.74.10\`), \`scripts/dist/run_dlq_worker.cjs\`, \`edclipse-web:candidate-v1.28.1-057a296\`, \`edclipse_prod\`, \`.env.production\`, disposable PG16 testbed (\`edclipse_rehearsal_pg16_d34_1793849260\`).
- **Git Branch**: \`main\` (synchronized with \`origin/main\`)
- **Active Production Release**: \`v1.28.1\` (\`057a296e74e93fb1d9edc090352f88bf2740d04b\`)
- **Active Container**: \`96db18149860\` (\`edclipse-web:candidate-v1.28.1-057a296\`, digest \`sha256:7b42c8256f90815b2283058fa9956e94fb57e7da71d22ca65e04a2236d008816\`)
- **Continuous Web Uptime**: **41+ hours continuous (0 restarts, 0 crashes, healthy)**
- **Action Summary**:
  1. **Authoritative Signing Key Traced (Directive 34 § 1)**:
     - Full code audit traced across \`src/lib/payments/verification-proof.ts\`, \`webhook-service-5-0.ts\`, \`fulfillment-service-5-0.ts\`, \`approve-transfer/route.ts\`, and \`dlq-worker.ts\`.
     - Canonical Preimage: \`[provider, providerPaymentId, orderNumber, amountMinor, currency, authoritativeSource, isoTimestamp].join(":::")\`.
     - HMAC Secret Resolution: \`process.env.PAYMENT_INTERNAL_PROOF_SECRET || process.env.PAYMENT_PROOF_HMAC_SECRET\`.
     - Deployed Fallback Behavior: When neither variable is present, \`SERVER_PROOF_SECRET\` generates \`crypto.randomBytes(32).toString("hex")\` in memory at boot. Zero plaintext secrets exposed or logged.
  2. **Production Configuration Audited (Directive 34 § 2)**:
     - Inspected \`/home/edclipse/Edclipse/.env.production\` (mode \`0600\`): Neither \`PAYMENT_PROOF_HMAC_SECRET\` nor \`PAYMENT_INTERNAL_PROOF_SECRET\` is defined.
     - Inspected running web container \`96db18149860\`: Neither variable is injected. Container operates on boot-generated ephemeral in-memory key.
     - Production Database Audit: \`PaymentDeadLetterJob\` table contains strictly **0 records** (0 pending, 0 quarantined, 0 resolved). \`PaymentAuditLog\` contains strictly **0 records**.
     - Zero Breakage Invariant: Because 0 legacy stored proofs exist in production, provisioning a canonical persistent secret introduces **100% forward compatibility and strictly zero backward breakage**.
  3. **Isolated Dynamic Proof Compatibility Rehearsal Executed (Directive 34 § 3)**:
     - Executed 6 dynamic test scenarios in isolated disposable PostgreSQL 16 container (\`edclipse_rehearsal_pg16_d34_1793849260\`) on VPS:
       * **Test 34.1 (Producer & Worker Parity)**: PASS (Proof signed by canonical producer secret validated by worker; order fulfilled; DLQ job resolved in 743ms; exit code 0).
       * **Test 34.2 (Incorrect Key Rejection)**: PASS (Mismatched secret rejected; HMAC validation failed; job quarantined with error; exit code 2; order remained PENDING).
       * **Test 34.3 (Missing Key Fails Closed)**: PASS (Unset secret aborted worker immediately with code 1: \`Refusing to claim or process DLQ jobs without authoritative verification proof secret\`).
       * **Test 34.4 (Conflicting Secrets Interlock)**: PASS (Pre-flight interlock detected divergent secrets and aborted with code 1 before worker execution).
       * **Test 34.5 (Weak Secret Entropy Interlock)**: PASS (Pre-flight interlock rejected secret < 32 characters and aborted with code 1).
       * **Test 34.6 (Timeout & Named-Container Trap Cleanup)**: PASS (Simulated 2s execution timeout; \`trap\` caught signal; stopped and removed named container \`edclipse_dlq_worker_oneshot\`; host flock released only after zero containers remaining; 0 orphaned containers verified).
     - **Rehearsal Verdict: 6/6 PASSED (100% Green).**
  4. **Safe Configuration Remediation Plan Formulated (Directive 34 § 4)**:
     - Reusing \`SESSION_SECRET\` or \`CRON_SECRET\` strictly rejected to preserve cryptographic key separation and prevent cross-domain attack vectors.
     - Standardized single authoritative secret name: \`PAYMENT_INTERNAL_PROOF_SECRET\`.
     - Generation via cryptographic CSPRNG: \`openssl rand -hex 32\` (256-bit entropy).
     - Non-destructive append to \`/home/edclipse/Edclipse/.env.production\` with pre-modification timestamped backup (\`0600\` permissions enforced).
     - **Zero Downtime / Zero Web Restarts**: Because worker runs out-of-process via \`docker run --env-file .env.production\`, it reads the persistent secret directly. The active web container (\`96db18149860\`) requires no restart, preserving 41+ hours continuous uptime.
  5. **Activation Runbook Hardened (Directive 34 § 5)**:
     - Integrated pinned container name \`--name edclipse_dlq_worker_oneshot\`.
     - Replaced naive host timeout with atomic shell trap: \`trap 'docker rm -f edclipse_dlq_worker_oneshot >/dev/null 2>&1 || true' EXIT INT TERM\`.
     - Guaranteed host flock (\`/tmp/edclipse_dlq_worker.lock\`) is held until container removal is confirmed.
  6. **Living Documentation & Master Rule 18 Standdown (Directive 34 § 6)**:
     - Authored authoritative report \`EDCLIPSE_PHASE_4_2_PAYMENT_PROOF_SECRET_COMPATIBILITY_REPORT.md\`.
     - Synchronized documentation to VPS \`/home/edclipse/Edclipse/brain/\` and root.
     - Strictly zero production worker executions, zero database writes, and zero configuration changes executed. Engineering stands down awaiting explicit Founder authorization.
- **Status**: **DIRECTIVE 34 PAYMENT PROOF SECRET COMPATIBILITY AUDIT COMPLETE — 6/6 ISOLATED TESTS PASSED 100% — AUTHORITATIVE KEY SOURCE IDENTIFIED — ZERO-BREAKAGE INVARIANT CONFIRMED — ZERO-DOWNTIME REMEDIATION PLAN READY — CONDITIONAL GO RECOMMENDED — STRICT STANDDOWN UNDER MASTER RULE 18**
`;

let content = fs.readFileSync(motionLogPath, 'utf-8');
if (!content.includes('Phase 4.2 Motion 48: Payment Proof Secret Compatibility')) {
  fs.appendFileSync(motionLogPath, motion48, 'utf-8');
  console.log('[MOTION] Appended Motion 48 to brain/00_DEVELOPMENT_MOTION_LOG.md');
} else {
  console.log('[MOTION] Motion 48 already present in brain/00_DEVELOPMENT_MOTION_LOG.md');
}

if (fs.existsSync(artifactMotionLogPath)) {
  let artContent = fs.readFileSync(artifactMotionLogPath, 'utf-8');
  if (!artContent.includes('Phase 4.2 Motion 48: Payment Proof Secret Compatibility')) {
    fs.appendFileSync(artifactMotionLogPath, motion48, 'utf-8');
    console.log('[MOTION] Appended Motion 48 to artifact 00_DEVELOPMENT_MOTION_LOG.md');
  }
}
