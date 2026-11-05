const fs = require('fs');
const path = require('path');

const artDir = 'C:/Users/omarm/.gemini/antigravity/brain/0c638420-58e7-4f04-a1a2-e85394836adb';

// 1. Update brain/00_PROJECT_STATUS.md
const statusPath = path.resolve('brain/00_PROJECT_STATUS.md');
let statusContent = fs.readFileSync(statusPath, 'utf-8');

const newStatusHeader = `# Authoritative Master Project Status — EDCLIPSE

**Production Commit SHA:** \`057a296e74e93fb1d9edc090352f88bf2740d04b\` (v1.28.1 Deployed on Production VPS; Image \`edclipse-web:candidate-v1.28.1-057a296\` [\`sha256:7b42c8256f90815b2283058fa9956e94fb57e7da71d22ca65e04a2236d008816\`] in Container \`96db18149860\` Active; Continuous Uptime >151,000s [~42h]; 0 Restarts; 0 Fatal Crashes; Public HTTPS 200 OK; Next.js 15.5.28; PostgreSQL 16; Exactly 21 Migrations Active; 85 Public Tables; Zero Orphaned Keys; 10/10 Financial Invariants Intact; DLQ Worker Strictly Dormant [\`DLQ_WORKER_ENABLED=false\` / unset]; Phase 4.2 Directive 35 Key Synchronization & Coordinated Activation Audit PASSED 100% [686 Columns Audited; Zero Legacy Proof Breakage; 10-Stage Rollout Plan Ready] Under Master Rules 17 & 18)
**Latest main Commit SHA:** \`057a296e74e93fb1d9edc090352f88bf2740d04b\` (fix(payments): enforce transactional prohibition on DLQ terminal-to-terminal state transitions [#50]; Post-Merge CI Run 41456695921 PASSED 100% GREEN)
**Security Patch Status:** **v1.28.1 PRODUCTION DEPLOYMENT ACTIVE — DIRECTIVE 35 KEY SYNCHRONIZATION AUDIT 100% COMPLETE — 10-STAGE COORDINATED ROLLOUT PLAN READY** (Container \`96db18149860\` active; Image \`edclipse-web:candidate-v1.28.1-057a296\` [\`sha256:7b42c8256f90815b2283058fa9956e94fb57e7da71d22ca65e04a2236d008816\`]; Bundle SHA-256 verified character-for-character \`c102c87576ea...\`; permissions locked to read-only \`0444\`; schema parity 21/21 migrations confirmed; 10/10 financial invariants intact; 686 text/json columns audited with 0 legacy proofs; environment immutability verified; web container recreation procedure drafted with ~2s switchover impact; DLQ worker dormant under Rule 18 awaiting Founder authorization)
**Active Branch:** \`main\` (Release v1.28.1 Deployed to Container \`96db18149860\`; 21 active migrations; Directive 35 Key Synchronization & Coordinated Rollout Complete; Rule 18 Enforced with DLQ Worker Dormant)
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

// Update Phase 4.2 table line
statusContent = statusContent.replace(
  /\| \*\*Phase 4\.2: Commercial Payment Reconciliation Automation & DLQ\*\* \| [^|]+ \| [^|]+ \| [^|]+ \| [^|]+ \| [^|]+ \| [^\n]+/,
  "| **Phase 4.2: Commercial Payment Reconciliation Automation & DLQ** | ✅ | ✅ (1,111/1,111 Passed) | ✅ | ✅ (PR #50 Merged; Commit `057a296`) | ✅ (v1.28.1 Deployed) | DEPLOYED to production VPS container `96db18149860` under Founder Directive 29. 21/21 active migrations; 85 public tables; 2 partial unique indexes & 14 financial check constraints enforced; 100% entity preservation across baseline; public HTTPS 200 OK; continuous uptime >42h; Directives 31-35 preflight, bundle integrity (`c102c875...`), and payment proof key synchronization 100% PASSED (686 columns audited; 0 legacy proofs; environment immutability confirmed; 10-stage coordinated rollout procedure ready); DLQ worker dormant under Rule 18 awaiting Founder activation directive. |"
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
**Active Working Branch**: \`main\` (Release v1.28.1 Deployed to Container \`96db18149860\`; 21 Active Migrations; Directive 35 Key Synchronization Audit 100% Complete; Rule 18 Enforced with DLQ Worker Dormant)
**Current Milestone**: Phase 4.2 Commercial Payment Reconciliation Automation & DLQ (v1.28.1 DIRECTIVE 35 KEY SYNCHRONIZATION AUDIT 100% PASS — 10-STAGE COORDINATED ROLLOUT PLAN READY)
**Status**: **\`PHASE 4.2 v1.28.1 DIRECTIVE 35 KEY SYNCHRONIZATION AUDIT PASSED 100% (686 DB COLUMNS AUDITED WITH 0 PROOFS; PROCESS ENVIRONMENT IMMUTABILITY VERIFIED; WEB RECREATION IMPACT ~2s DOWNTIME IDENTIFIED; 10-STAGE COORDINATED ACTIVATION RUNBOOK HARDENED); PRODUCTION CONTAINER 96db18149860 ACTIVE & HEALTHY (>151,000s UPTIME, 0 RESTARTS); 10/10 FINANCIAL INVARIANTS INTACT; DLQ TABLE 0 RECORDS; DLQ WORKER DORMANT UNDER MASTER RULE 18 AWAITING EXPLICIT FOUNDER ACTIVATION DIRECTIVE\`**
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

// Append section 47 if not present
const section47 = `
## 47. Phase 4.2 Final Key Synchronization & Coordinated Production Rollout Handoff (Founder Directive 35)

1. **Active Signing Key & Environment Immutability**:
   - Confirmed \`SERVER_PROOF_SECRET\` is evaluated at module startup. Container \`96db18149860\` currently holds an ephemeral in-memory key generated at boot.
   - In Linux/Docker, editing \`.env.production\` on the host does NOT alter \`process.env\` in a running container.
   - Web container recreation (\`docker compose ... up -d --no-deps web\`) is mandatory for the web process to adopt the persistent canonical key and prevent split-brain verification failures.
   - Uptime impact: resets 42h continuous uptime counter and introduces ~1.8 to 2.5 seconds switchover downtime. Caddy TLS termination remains uninterrupted.

2. **Exhaustive Historical Proof Audit (686 Columns Scanned)**:
   - Scanned all 686 text, varchar, json, and jsonb columns across all 85 tables in production database \`edclipse_prod\`.
   - Strictly **0 rows** contain \`proofSignature\` or \`paymentProofHmac\`.
   - All 10 \`PaymentWebhookEvent\` records have empty payloads (\`{}\`).
   - Both \`PaymentAttempt\` records contain only bank quote metadata without proof signatures.
   - All 8 \`Payment\` and 8 \`Order\` records contain zero proofs.
   - Verdict: 100% unencumbered forward compatibility; zero historical proof breakage risk.

3. **Canonical Key Synchronization Specification**:
   - Standardized on \`PAYMENT_INTERNAL_PROOF_SECRET\` (256-bit CSPRNG hex secret via \`openssl rand -hex 32\`).
   - Parity verified in \`tests/test_directive_35_parity.cjs\` (3/3 unit tests passed).

4. **10-Stage Coordinated Production Rollout Runbook**:
   - Stage 1: Final production financial & health baseline (10/10 invariants green).
   - Stage 2: Secure persistent secret generation and timestamped backup (\`0600\`).
   - Stage 3: Web application secret injection and syntax validation (\`docker compose config\`).
   - Stage 4: Controlled web container recreation (\`docker compose ... up -d --no-deps web\`).
   - Stage 5: Post-deployment health, TLS, and payment-proof compatibility verification.
   - Stage 6: Worker bundle checksum verification (\`c102c87576ea...\`, mode \`0444\`).
   - Stage 7: Controlled DLQ one-shot execution with batch size 5 (\`--batch-size 5\`, \`--strict\`).
   - Stage 8: Strict exit-code checking, bounded 60s timeout, and named-container cleanup trap.
   - Stage 9: Post-execution financial invariant verification (10-point battery).
   - Stage 10: Worker dormancy confirmation and rollback procedures.

5. **Operational State & Master Rule 18 Standdown**:
   - Authoritative report authored: \`EDCLIPSE_PHASE_4_2_KEY_SYNCHRONIZATION_AND_COORDINATED_ACTIVATION_REPORT.md\`.
   - Zero production secrets provisioned, zero containers recreated, zero worker runs initiated, and zero database mutations performed.
   - Engineering stands down awaiting explicit Founder authorization under Master Rule 18.
`;

if (!handoffContent.includes('Phase 4.2 Final Key Synchronization & Coordinated Production Rollout Handoff')) {
  handoffContent += '\n' + section47;
  console.log('[HANDOFF] Appended Section 47 to brain/EDCLIPSE_PHASE_HANDOFF.md');
}

fs.writeFileSync(handoffPath, handoffContent, 'utf-8');
console.log('[HANDOFF] Updated brain/EDCLIPSE_PHASE_HANDOFF.md');

const artHandoffPath = path.join(artDir, 'EDCLIPSE_PHASE_HANDOFF.md');
if (fs.existsSync(artHandoffPath)) {
  fs.writeFileSync(artHandoffPath, handoffContent, 'utf-8');
  console.log('[HANDOFF] Updated artifact EDCLIPSE_PHASE_HANDOFF.md');
}
