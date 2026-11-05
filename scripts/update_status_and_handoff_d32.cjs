const fs = require('fs');

// 1. Update 00_PROJECT_STATUS.md
const statusFiles = [
  'brain/00_PROJECT_STATUS.md',
  'C:/Users/omarm/.gemini/antigravity/brain/0c638420-58e7-4f04-a1a2-e85394836adb/00_PROJECT_STATUS.md'
];

statusFiles.forEach(file => {
  if (fs.existsSync(file)) {
    let content = fs.readFileSync(file, 'utf8');
    
    // Update header lines
    content = content.replace(
      /\*\*Production Commit SHA:\*\* .*/,
      '**Production Commit SHA:** `057a296e74e93fb1d9edc090352f88bf2740d04b` (v1.28.1 Deployed on Production VPS; Image `edclipse-web:candidate-v1.28.1-057a296` [`sha256:7b42c8256f90815b2283058fa9956e94fb57e7da71d22ca65e04a2236d008816`] in Container `96db18149860` Active; Continuous Uptime >144,000s [~40h]; 0 Restarts; 0 Fatal Crashes; Public HTTPS 200 OK; Next.js 15.5.28; PostgreSQL 16; Exactly 21 Migrations Active; 85 Public Tables; Zero Orphaned Keys; 10/10 Financial Invariants Intact; DLQ Worker Strictly Dormant [`DLQ_WORKER_ENABLED=false` / unset]; Phase 4.2 Directive 32 DLQ One-Shot Runtime Verification & Isolated Rehearsal PASSED 100% [7/7 Tests Green] Under Master Rules 17 & 18)'
    );

    content = content.replace(
      /\*\*Security Patch Status:\*\* .*/,
      '**Security Patch Status:** **v1.28.1 PRODUCTION DEPLOYMENT ACTIVE — DIRECTIVE 32 DLQ RUNTIME VERIFICATION & ISOLATED REHEARSAL 7/7 PASSED — ACTIVATION RUNBOOK REMEDIATED & HARDENED** (Container `96db18149860` active; Image `edclipse-web:candidate-v1.28.1-057a296` [`sha256:7b42c8256f90815b2283058fa9956e94fb57e7da71d22ca65e04a2236d008816`]; Next.js standalone entrypoint remediated via precompiled runner bundle `scripts/dist/run_dlq_worker.cjs`; Docker network resolved to `edclipse_internal_net`; secrets passed via `--env-file` `0600`; 7/7 isolated dynamic rehearsal tests passed 100% green on PG16; HTTP 502 events forensically reconciled; DLQ worker dormant under Rule 18 awaiting Founder activation directive)'
    );

    content = content.replace(
      /\*\*Active Branch:\*\* .*/,
      '**Active Branch:** `main` (Release v1.28.1 Deployed to Container `96db18149860`; 21 active migrations; Directive 32 Runtime Verification & Isolated Rehearsal Complete; Rule 18 Enforced with DLQ Worker Dormant)'
    );

    fs.writeFileSync(file, content, 'utf8');
    console.log('[OK] Updated ' + file);
  }
});

// 2. Update EDCLIPSE_PHASE_HANDOFF.md
const handoffFiles = [
  'brain/EDCLIPSE_PHASE_HANDOFF.md',
  'C:/Users/omarm/.gemini/antigravity/brain/0c638420-58e7-4f04-a1a2-e85394836adb/EDCLIPSE_PHASE_HANDOFF.md'
];

handoffFiles.forEach(file => {
  if (fs.existsSync(file)) {
    let content = fs.readFileSync(file, 'utf8');

    content = content.replace(
      /\*\*Active Working Branch\*\*: .*/,
      '**Active Working Branch**: `main` (Release v1.28.1 Deployed to Container `96db18149860`; 21 Active Migrations; Directive 32 Runtime Verification & Isolated Rehearsal 7/7 PASS; Rule 18 Enforced with DLQ Worker Dormant)'
    );

    content = content.replace(
      /\*\*Current Milestone\*\*: .*/,
      '**Current Milestone**: Phase 4.2 Commercial Payment Reconciliation Automation & DLQ (v1.28.1 DIRECTIVE 32 DLQ RUNTIME VERIFICATION & ISOLATED REHEARSAL 7/7 PASS — ACTIVATION RUNBOOK HARDENED)'
    );

    content = content.replace(
      /\*\*Status\*\*: .*/,
      '**Status**: **`PHASE 4.2 v1.28.1 DIRECTIVE 32 DLQ RUNTIME VERIFICATION & ISOLATED REHEARSAL PASSED 100% (7/7 TESTS GREEN IN DISPOSABLE PG16 CONTAINER); RUNBOOK HARDENED & REMEDIATED; PRODUCTION CONTAINER 96db18149860 ACTIVE & HEALTHY (>144,000s UPTIME); 0 RESTARTS; 0 APPLICATION ERRORS; 10/10 FINANCIAL INVARIANTS INTACT; HTTP 502 FORENSIC RECONCILIATION COMPLETE; DLQ WORKER DORMANT UNDER MASTER RULE 18 AWAITING EXPLICIT FOUNDER ACTIVATION DIRECTIVE`**'
    );

    content = content.replace(
      /\*\*Last Synchronized\*\*: .*/,
      '**Last Synchronized**: 2026-11-05'
    );

    fs.writeFileSync(file, content, 'utf8');
    console.log('[OK] Updated ' + file);
  }
});
