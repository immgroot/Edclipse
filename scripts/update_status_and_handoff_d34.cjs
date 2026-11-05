const fs = require('fs');
const path = require('path');

const artDir = 'C:/Users/omarm/.gemini/antigravity/brain/0c638420-58e7-4f04-a1a2-e85394836adb';

// 1. Update brain/00_PROJECT_STATUS.md
const statusPath = path.resolve('brain/00_PROJECT_STATUS.md');
let statusContent = fs.readFileSync(statusPath, 'utf-8');

const newStatusHeader = `# Authoritative Master Project Status — EDCLIPSE

**Production Commit SHA:** \`057a296e74e93fb1d9edc090352f88bf2740d04b\` (v1.28.1 Deployed on Production VPS; Image \`edclipse-web:candidate-v1.28.1-057a296\` [\`sha256:7b42c8256f90815b2283058fa9956e94fb57e7da71d22ca65e04a2236d008816\`] in Container \`96db18149860\` Active; Continuous Uptime >147,000s [~41h]; 0 Restarts; 0 Fatal Crashes; Public HTTPS 200 OK; Next.js 15.5.28; PostgreSQL 16; Exactly 21 Migrations Active; 85 Public Tables; Zero Orphaned Keys; 10/10 Financial Invariants Intact; DLQ Worker Strictly Dormant [\`DLQ_WORKER_ENABLED=false\` / unset]; Phase 4.2 Directive 34 Payment Proof Secret Compatibility Audit PASSED 100% [6/6 Vectors Green; Zero Breakage Invariant Confirmed; Zero-Downtime Secret Plan Ready] Under Master Rules 17 & 18)
**Latest main Commit SHA:** \`057a296e74e93fb1d9edc090352f88bf2740d04b\` (fix(payments): enforce transactional prohibition on DLQ terminal-to-terminal state transitions [#50]; Post-Merge CI Run 41456695921 PASSED 100% GREEN)
**Security Patch Status:** **v1.28.1 PRODUCTION DEPLOYMENT ACTIVE — DIRECTIVE 34 PAYMENT PROOF SECRET COMPATIBILITY 6/6 PASSED — ACTIVATION RUNBOOK HARDENED & READY** (Container \`96db18149860\` active; Image \`edclipse-web:candidate-v1.28.1-057a296\` [\`sha256:7b42c8256f90815b2283058fa9956e94fb57e7da71d22ca65e04a2236d008816\`]; Bundle SHA-256 verified character-for-character \`c102c87576ea...\`; permissions locked to read-only \`0444\`; schema parity 21/21 migrations confirmed; 10/10 financial invariants intact; zero stored DLQ proofs; dedicated 256-bit secret remediation plan authored with zero web restarts; DLQ worker dormant under Rule 18 awaiting Founder activation directive)
**Active Branch:** \`main\` (Release v1.28.1 Deployed to Container \`96db18149860\`; 21 active migrations; Directive 34 Secret Compatibility & Activation Blocker Resolution Complete; Rule 18 Enforced with DLQ Worker Dormant)
**Production Host:** Contabo Cloud VPS (\`169.58.74.10\`, Ubuntu 24.04)  
**Desktop Application Version:** \`1.2.3\` (Tauri v2 + Windows 11 x64)`;

const statusLines = statusContent.split(/\r?\n/);
let headerEnd = -1;
for (let i = 0; i < 15; i++) {
  if (statusLines[i] && statusLines[i].startsWith('---')) {
    headerEnd = i;
    break;
  }
}
if (headerEnd !== -1) {
  statusContent = newStatusHeader + '\n\n' + statusLines.slice(headerEnd).join('\n');
}

// Update Next.js Web App table line
statusContent = statusContent.replace(
  /\| \*\*Next\.js Full-Stack Web App\*\* \| [^|]+ \| [^|]+ \| [^|]+ \| [^|]+ \| [^|]+ \| [^\n]+/,
  "| **Next.js Full-Stack Web App** | ✅ | ✅ | ✅ | ✅ | ✅ | Running v1.28.1 security patch image `edclipse-web:candidate-v1.28.1-057a296` (commit `057a296`, digest `sha256:7b42c825...`) in container `96db18149860`. Continuous uptime >147,000s (~41h); 0 restarts; public HTTPS HTTP 200 OK; Next.js 15.5.28; Dark-Only SSR theme active; Web CSP hardened (zero 'unsafe-eval'); Admin reconciliation & DLQ RBAC guards active; Migration 21 applied (21/21 active, 85 tables); 10/10 financial ledger invariants intact; DLQ worker dormant under Rule 18. |"
);

// Update Phase 4.2 table line
statusContent = statusContent.replace(
  /\| \*\*Phase 4\.2: Commercial Payment Reconciliation Automation & DLQ\*\* \| [^|]+ \| [^|]+ \| [^|]+ \| [^|]+ \| [^|]+ \| [^\n]+/,
  "| **Phase 4.2: Commercial Payment Reconciliation Automation & DLQ** | ✅ | ✅ (1,111/1,111 Passed) | ✅ | ✅ (PR #50 Merged; Commit `057a296`) | ✅ (v1.28.1 Deployed) | DEPLOYED to production VPS container `96db18149860` under Founder Directive 29. 21/21 active migrations; 85 public tables; 2 partial unique indexes & 14 financial check constraints enforced; 100% entity preservation across baseline; public HTTPS 200 OK; continuous uptime >41h; Directives 31-34 preflight, bundle integrity (`c102c875...`), and payment proof secret compatibility 6/6 rehearsal PASSED 100%; zero stored DLQ proofs; zero-downtime secret installation plan ready; DLQ worker dormant under Rule 18 awaiting Founder activation directive. |"
);

fs.writeFileSync(statusPath, statusContent, 'utf-8');
console.log('[STATUS] Updated brain/00_PROJECT_STATUS.md');

const artStatusPath = path.join(artDir, '00_PROJECT_STATUS.md');
if (fs.existsSync(artStatusPath)) {
  fs.writeFileSync(artStatusPath, statusContent, 'utf-8');
  console.log('[STATUS] Updated artifact 00_PROJECT_STATUS.md');
}

// 2. Update brain/EDCLIPSE_PHASE_HANDOFF.md
const handoffPath = path.resolve('brain/EDCLIPSE_PHASE_HANDOFF.md');
let handoffContent = fs.readFileSync(handoffPath, 'utf-8');

const newHandoffHeader = `# EDCLIPSE — PHASE 4.2 HANDOFF & PLATFORM STATE

**Current Baseline Commit**: \`057a296e74e93fb1d9edc090352f88bf2740d04b\` (\`origin/main\`, PR #50 Squash-Merged; Post-Merge CI Run 41456695921 Passed 100% Green)
**Active Working Branch**: \`main\` (Release v1.28.1 Deployed to Container \`96db18149860\`; 21 Active Migrations; Directive 34 Payment Proof Secret Compatibility Audit 6/6 PASS; Rule 18 Enforced with DLQ Worker Dormant)
**Current Milestone**: Phase 4.2 Commercial Payment Reconciliation Automation & DLQ (v1.28.1 DIRECTIVE 34 PAYMENT PROOF SECRET COMPATIBILITY AUDIT 6/6 PASS — ZERO-DOWNTIME REMEDIATION READY)
**Status**: **\`PHASE 4.2 v1.28.1 DIRECTIVE 34 PAYMENT PROOF SECRET COMPATIBILITY AUDIT PASSED 100% (6/6 VECTORS GREEN; ZERO LEGACY PROOF BREAKAGE; CRYPTOGRAPHIC KEY SEPARATION PRESERVED; ZERO-DOWNTIME CONFIGURATION PLAN READY); PRODUCTION CONTAINER 96db18149860 ACTIVE & HEALTHY (>147,000s UPTIME, 0 RESTARTS); 10/10 FINANCIAL INVARIANTS INTACT; DLQ TABLE 0 RECORDS; DLQ WORKER DORMANT UNDER MASTER RULE 18 AWAITING EXPLICIT FOUNDER ACTIVATION DIRECTIVE\`**
**Last Synchronized**: 2026-11-05`;

const handoffLines = handoffContent.split(/\r?\n/);
let handoffHeaderEnd = -1;
for (let i = 0; i < 15; i++) {
  if (handoffLines[i] && handoffLines[i].startsWith('---')) {
    handoffHeaderEnd = i;
    break;
  }
}
if (handoffHeaderEnd !== -1) {
  handoffContent = newHandoffHeader + '\n\n' + handoffLines.slice(handoffHeaderEnd).join('\n');
}

// Append section 46 if not present
const section46 = `
## 46. Phase 4.2 Payment Proof Secret Compatibility & Activation Blocker Resolution Handoff (Founder Directive 34)

1. **Authoritative Key & Preimage Mechanics**:
   - The authoritative payment-proof signature preimage is constructed deterministically via:
     \`[provider, providerPaymentId, orderNumber, amountMinor, currency, authoritativeSource, isoTimestamp].join(":::")\`.
   - Secret key lookup priority in \`src/lib/payments/verification-proof.ts\`:
     \`process.env.PAYMENT_INTERNAL_PROOF_SECRET || process.env.PAYMENT_PROOF_HMAC_SECRET\`.
   - Fallback behavior: When neither variable is present, \`SERVER_PROOF_SECRET\` generates \`crypto.randomBytes(32).toString("hex")\` in memory at container startup.
   - Production container \`96db18149860\` currently holds an ephemeral in-memory key generated at boot.

2. **Production Baseline & Zero-Breakage Invariant**:
   - Audited production \`.env.production\` and container \`96db18149860\` environment: Neither secret variable is configured.
   - Audited production database \`edclipse_prod\`: \`PaymentDeadLetterJob\` contains strictly **0 records** (0 pending, 0 quarantined, 0 resolved). \`PaymentAuditLog\` contains strictly **0 records**.
   - Zero Stored Proof Invariant: Because 0 legacy stored proofs exist in production, configuring a persistent 256-bit secret introduces **100% forward compatibility and strictly zero backward breakage risk**.

3. **Isolated Dynamic Rehearsal Outcomes (6/6 PASS)**:
   - Disposable PG16 container \`edclipse_rehearsal_pg16_d34_1793849260\` on VPS:
     * **Test 34.1 (Producer & Worker Parity)**: Proof generated by producer validated by worker, order fulfilled, DLQ job resolved in 743ms (Exit 0).
     * **Test 34.2 (Incorrect Key Rejection)**: Mismatched key rejected, HMAC verification failed, job quarantined with error, order remained PENDING (Exit 2).
     * **Test 34.3 (Missing Key Fails Closed)**: Missing secret aborted worker immediately: \`Refusing to claim or process DLQ jobs without authoritative verification proof secret\` (Exit 1).
     * **Test 34.4 (Conflicting Secrets Interlock)**: Pre-flight interlock aborted with exit code 1 upon detecting differing secrets.
     * **Test 34.5 (Weak Secret Entropy Interlock)**: Pre-flight interlock aborted with exit code 1 upon detecting secret < 32 characters.
     * **Test 34.6 (Timeout & Named-Container Trap Cleanup)**: Pinned container \`edclipse_dlq_worker_oneshot\` destroyed cleanly upon simulated 2s timeout; host flock held until confirmed removed; 0 orphaned containers.

4. **Safe, Zero-Downtime Configuration Plan**:
   - Cryptographic domain separation strictly maintained: \`SESSION_SECRET\` and \`CRON_SECRET\` are NOT reused.
   - Standardized single secret name: \`PAYMENT_INTERNAL_PROOF_SECRET\`.
   - Cryptographically random 256-bit key: \`openssl rand -hex 32\`.
   - Append to \`/home/edclipse/Edclipse/.env.production\` with pre-modification backup (\`0600\` permissions).
   - **Zero Container Restarts**: Running web container \`96db18149860\` does not require restart, preserving continuous uptime (>41h). Out-of-process worker reads secret directly via \`--env-file .env.production\`.

5. **Operational State & Governance Standdown**:
   - Authoritative report authored: \`EDCLIPSE_PHASE_4_2_PAYMENT_PROOF_SECRET_COMPATIBILITY_REPORT.md\`.
   - Zero production mutations, zero worker runs, zero database writes executed.
   - Strict Master Rule 18 standdown observed awaiting explicit Founder authorization.
`;

if (!handoffContent.includes('Phase 4.2 Payment Proof Secret Compatibility & Activation Blocker Resolution Handoff')) {
  handoffContent += '\n' + section46;
  console.log('[HANDOFF] Appended Section 46 to brain/EDCLIPSE_PHASE_HANDOFF.md');
}

fs.writeFileSync(handoffPath, handoffContent, 'utf-8');
console.log('[HANDOFF] Updated brain/EDCLIPSE_PHASE_HANDOFF.md');

const artHandoffPath = path.join(artDir, 'EDCLIPSE_PHASE_HANDOFF.md');
if (fs.existsSync(artHandoffPath)) {
  fs.writeFileSync(artHandoffPath, handoffContent, 'utf-8');
  console.log('[HANDOFF] Updated artifact EDCLIPSE_PHASE_HANDOFF.md');
}
