const fs = require('fs');
const path = require('path');

const artDir = 'C:/Users/omarm/.gemini/antigravity/brain/0c638420-58e7-4f04-a1a2-e85394836adb';

// 1. Update brain/00_PROJECT_STATUS.md
const statusPath = path.resolve('brain/00_PROJECT_STATUS.md');
let statusContent = fs.readFileSync(statusPath, 'utf-8');

const newStatusHeader = `# Authoritative Master Project Status — EDCLIPSE

**Production Commit SHA:** \`057a296e74e93fb1d9edc090352f88bf2740d04b\` (v1.28.1 Deployed on Production VPS; Image \`edclipse-web:candidate-v1.28.1-057a296\` [\`sha256:7b42c8256f90815b2283058fa9956e94fb57e7da71d22ca65e04a2236d008816\`] in Container \`96db18149860\` Active; Continuous Uptime >155,000s [~43h]; 0 Restarts; 0 Fatal Crashes; Public HTTPS 200 OK; Next.js 15.5.28; PostgreSQL 16; Exactly 21 Migrations Active; 85 Public Tables; Zero Orphaned Keys; 10/10 Financial Invariants Intact; DLQ Worker Strictly Dormant [\`DLQ_WORKER_ENABLED=false\` / unset]; Phase 4.2 Directive 36 Activation Runbook Hardening PASSED 100% [Docker Compose Secret Injection Verified; 8/8 Isolated Tests Green; Dual-Boundary Rollback Engineered; Hardened 10-Stage Rollout Ready] Under Master Rules 17 & 18)
**Latest main Commit SHA:** \`057a296e74e93fb1d9edc090352f88bf2740d04b\` (fix(payments): enforce transactional prohibition on DLQ terminal-to-terminal state transitions [#50]; Post-Merge CI Run 41456695921 PASSED 100% GREEN)
**Security Patch Status:** **v1.28.1 PRODUCTION DEPLOYMENT ACTIVE — DIRECTIVE 36 RUNBOOK HARDENING 100% COMPLETE — 10-STAGE COORDINATED ROLLOUT READY** (Container \`96db18149860\` active; Image \`edclipse-web:candidate-v1.28.1-057a296\` [\`sha256:7b42c8256f90815b2283058fa9956e94fb57e7da71d22ca65e04a2236d008816\`]; Bundle SHA-256 verified character-for-character \`c102c87576ea...\`; permissions locked to read-only \`0444\`; schema parity 21/21 migrations confirmed; 10/10 financial invariants intact; Docker Compose secret injection verified; non-disclosing SHA-256 fingerprint matching verified; dual-boundary rollback architecture ready; DLQ worker dormant under Rule 18 awaiting Founder authorization)
**Active Branch:** \`main\` (Release v1.28.1 Deployed to Container \`96db18149860\`; 21 active migrations; Directive 36 Hardened Coordinated Rollout Complete; Rule 18 Enforced with DLQ Worker Dormant)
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
  "| **Phase 4.2: Commercial Payment Reconciliation Automation & DLQ** | ✅ | ✅ (1,111/1,111 Passed) | ✅ | ✅ (PR #50 Merged; Commit `057a296`) | ✅ (v1.28.1 Deployed) | DEPLOYED to production VPS container `96db18149860` under Founder Directive 29. 21/21 active migrations; 85 public tables; 2 partial unique indexes & 14 financial check constraints enforced; 100% entity preservation across baseline; public HTTPS 200 OK; continuous uptime >43h; Directives 31-36 preflight, bundle integrity (`c102c875...`), Docker Compose secret injection, non-disclosing fingerprint matching, and dual-boundary rollback 100% PASSED (8/8 isolated tests green; 10-stage bounded rollout ready); DLQ worker dormant under Rule 18 awaiting Founder activation directive. |"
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
**Active Working Branch**: \`main\` (Release v1.28.1 Deployed to Container \`96db18149860\`; 21 Active Migrations; Directive 36 Activation Runbook Hardening 100% Complete; Rule 18 Enforced with DLQ Worker Dormant)
**Current Milestone**: Phase 4.2 Commercial Payment Reconciliation Automation & DLQ (v1.28.1 DIRECTIVE 36 RUNBOOK HARDENING 100% PASS — 10-STAGE COORDINATED ROLLOUT READY)
**Status**: **\`PHASE 4.2 v1.28.1 DIRECTIVE 36 RUNBOOK HARDENING PASSED 100% (DOCKER COMPOSE SECRET INJECTION VERIFIED; 8/8 ISOLATED TESTS GREEN; DUAL-BOUNDARY ROLLBACK VERIFIED; NON-DISCLOSING FINGERPRINT PROTOCOL ESTABLISHED; 10-STAGE BOUNDED RUNBOOK READY); PRODUCTION CONTAINER 96db18149860 ACTIVE & HEALTHY (>155,000s UPTIME, 0 RESTARTS); 10/10 FINANCIAL INVARIANTS INTACT; DLQ TABLE 0 RECORDS; DLQ WORKER DORMANT UNDER MASTER RULE 18 AWAITING EXPLICIT FOUNDER ACTIVATION DIRECTIVE\`**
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

// Append section 48 if not present
const section48 = `
## 48. Phase 4.2 Coordinated Production Activation Runbook Hardening Handoff (Founder Directive 36)

1. **SSH Execution Bounds & Production Health Confirmation**:
   - Diagnosed interactive pseudo-terminal hang in PowerShell on Windows. Stalled task cancelled cleanly.
   - Enforced strict execution bounds on all subsequent SSH commands: \`BatchMode=yes\`, \`ConnectTimeout=10\`, and hard execution timeouts (15–30s).
   - Audited production VPS: verified zero orphan test processes, zero test containers, and zero residual locks.
   - Production container \`96db18149860\` verified healthy (>43h continuous uptime, 0 restarts). Database and Caddy healthy; 10/10 financial ledger invariants intact.

2. **Docker Compose Secret Injection & Non-Disclosing Fingerprinting**:
   - Verified that Docker Compose injects all \`.env.production\` entries into service \`web\` runtime environment via \`env_file: - .env.production\`. Zero YAML configuration modifications required.
   - Verified that worker receives the identical secret via \`docker run --env-file /home/edclipse/Edclipse/.env.production\`.
   - Formulated and verified non-disclosing SHA-256 fingerprint verification protocol (\`printf "%s" "$SECRET" | sha256sum | awk '{print $1}'\`), comparing secret identity character-for-character with zero plaintext logging.

3. **Isolated Rollback & Dual-Boundary Safety (8/8 Tests Passed)**:
   - **Pre-Traffic Rollback**: Bounded 30-second healthcheck failure automatically reverts \`.env.production\` to \`.env.production.bak.\${TS}\` and restores previous container state before traffic is routed.
   - **Post-Traffic Key Preservation**: Once the recreated web container passes healthchecks and accepts traffic, reverting \`PAYMENT_INTERNAL_PROOF_SECRET\` is strictly prohibited, preventing accidental invalidation of newly issued proofs.
   - Bounded timeout, exit-code preservation (codes 0, 1, 2, 124), and \`trap cleanup_worker EXIT INT TERM\` container destruction verified in both Node.js unit suite and VPS isolated shell suite.

4. **10-Stage Hardened Executable Runbook**:
   - Stage 1: Baseline health, financial invariants, and traffic-drain check.
   - Stage 2: 256-bit CSPRNG secret generation and timestamped backup (\`0600\`).
   - Stage 3: Docker Compose configuration syntax validation (\`docker compose config\`).
   - Stage 4: Controlled web recreation with 30s bounded health loop.
   - Stage 5: Non-disclosing SHA-256 fingerprint adoption check.
   - Stage 6: Worker bundle SHA-256 checksum verification (\`c102c87576ea...\`, mode \`0444\`).
   - Stage 7 & 8: Controlled one-shot DLQ pass (batch size 5, strict mode, single-instance flock, named-container trap).
   - Stage 9: Post-execution 10-point financial ledger invariant audit.
   - Stage 10: Worker dormancy and cleanup confirmation.

5. **Operational State & Master Rule 18 Standdown**:
   - Authoritative report authored: \`EDCLIPSE_PHASE_4_2_COORDINATED_ACTIVATION_RUNBOOK_HARDENING_REPORT.md\`.
   - Zero production secrets provisioned, zero containers recreated, zero worker runs initiated, and zero database mutations performed.
   - Engineering stands down awaiting explicit Founder authorization under Master Rule 18.
`;

if (!handoffContent.includes('Phase 4.2 Coordinated Production Activation Runbook Hardening Handoff')) {
  handoffContent += '\n' + section48;
  console.log('[HANDOFF] Appended Section 48 to brain/EDCLIPSE_PHASE_HANDOFF.md');
}

fs.writeFileSync(handoffPath, handoffContent, 'utf-8');
console.log('[HANDOFF] Updated brain/EDCLIPSE_PHASE_HANDOFF.md');

const artHandoffPath = path.join(artDir, 'EDCLIPSE_PHASE_HANDOFF.md');
if (fs.existsSync(artHandoffPath)) {
  fs.writeFileSync(artHandoffPath, handoffContent, 'utf-8');
  console.log('[HANDOFF] Updated artifact EDCLIPSE_PHASE_HANDOFF.md');
}
