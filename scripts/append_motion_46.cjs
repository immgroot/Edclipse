const fs = require('fs');

const motionText = `

---

### Phase 4.2 Motion 46: DLQ One-Shot Runtime Verification, Isolated Rehearsal & Activation Runbook Remediation (Founder Directive 32)
- **Scope & Objectives**: Address and resolve all execution risks identified in the Directive 31 production activation runbook under Founder Directive 32; inspect immutable production image \`edclipse-web:candidate-v1.28.1-057a296\` (\`sha256:7b42c8256f90815b2283058fa9956e94fb57e7da71d22ca65e04a2236d008816\`) to diagnose \`require("./src/lib/payments/dlq-worker")\` failure; compile self-contained CommonJS worker runner bundle (\`scripts/dist/run_dlq_worker.cjs\`) with zero image mutations; correct Docker network naming from \`edclipse-internal\` to active bridge \`edclipse_internal_net\`; enforce zero-leakage credentials via \`--env-file\` (\`chmod 600\`); resolve missing secret keys (\`PAYMENT_PROOF_HMAC_SECRET\` / \`PAYMENT_INTERNAL_PROOF_SECRET\`); execute comprehensive isolated dynamic rehearsal in disposable PostgreSQL 16 container (\`postgres:16-alpine\`) covering 7 test scenarios (empty queue, populated queue, strict exit code 2, single-instance flock, abrupt SIGKILL rollback, expired lease recovery, graceful SIGTERM daemon shutdown); forensically reconcile the five HTTP 502 events across Caddy proxy, Next.js framework, and PostgreSQL layers; prepare corrected production activation runbook; author authoritative report \`EDCLIPSE_PHASE_4_2_DLQ_RUNTIME_VERIFICATION_REPORT.md\`; and enforce strict Master Rule 18 standdown.
- **Target Surfaces**: Contabo VPS (\`169.58.74.10\`), \`edclipse-web:candidate-v1.28.1-057a296\`, \`edclipse_internal_net\`, \`scripts/dist/run_dlq_worker.cjs\`, \`brain/\` governance ledger.
- **Git Branch**: \`main\` (synchronized with \`origin/main\`)
- **Active Production Release**: \`v1.28.1\` (\`057a296e74e93fb1d9edc090352f88bf2740d04b\`)
- **Active Container**: \`96db18149860\` (\`edclipse-web:candidate-v1.28.1-057a296\`, digest \`sha256:7b42c8256f90815b2283058fa9956e94fb57e7da71d22ca65e04a2236d008816\`)
- **Action Summary**:
  1. **Image Runtime Compatibility Remediated (Directive 32 § 1)**:
     - Diagnosed that Next.js standalone container builds compile route code into \`.next/standalone/server.js\` and omit \`/app/src\`, causing \`require("./src/lib/payments/dlq-worker")\` to throw \`MODULE_NOT_FOUND\`.
     - Preserved image immutability by compiling \`scripts/run_dlq_worker.ts\` via \`esbuild\` into \`scripts/dist/run_dlq_worker.cjs\`, embedding all internal source logic and pure JS modules (\`bcryptjs\`, \`clsx\`, \`jose\`, \`@edclipse/contracts\`) and externalizing only \`@prisma/client\`.
     - Verified read-only volume mount (\`-v ...:/app/run_dlq_worker.cjs:ro\`) into the candidate container executes natively on Node v22.23.3, loading container \`@prisma/client\` and executing all transactions with zero image rebuilding or layer modification.
  2. **Database & Secrets Configuration Hardened (Directive 32 § 2)**:
     - Corrected Docker network parameter to active production bridge \`edclipse_internal_net\`; verified hostname \`db\` resolves to PostgreSQL container (\`172.20.0.2\`).
     - Replaced command-line argument credential passing with \`--env-file\` (\`chmod 600\`), completely eliminating secrets from process tables (\`ps aux\`) and command-line inspect logs.
     - Resolved missing HMAC secrets by updating \`verification-proof.ts\` and \`run_dlq_worker.ts\` to accept either \`PAYMENT_PROOF_HMAC_SECRET\` or \`PAYMENT_INTERNAL_PROOF_SECRET\`, enforcing fail-closed checks, and adding an explicit pre-flight verification step in the activation runbook.
  3. **Isolated Rehearsal in Disposable PostgreSQL 16 (Directive 32 § 3)**:
     - Applied full 105 KB platform DDL (\`scripts/full_schema.sql\`) to disposable PostgreSQL 16 container.
     - Executed all 7 automated test suites:
       * Test 1 (Empty Queue): PASS (claimed=0, resolved=0, exit code 0).
       * Test 2 (Populated Queue): PASS (claimed=1, resolved=1, Order FULFILLED, Enrollment active, DLQ job RESOLVED in single transaction).
       * Test 3 (Failure Handling & Strict Mode): PASS (failed/quarantined job exits with code 2 [STRICT_FAILURE], preventing misleading success).
       * Test 4 (Single-Instance flock): PASS (lock contention aborts concurrent worker with exit code 49).
       * Test 5 (Abrupt SIGKILL Rollback): PASS (severed socket triggers automatic transaction abort; Order remains PENDING with zero partial writes).
       * Test 6 (Expired Lease Recovery): PASS (worker reclaims expired PROCESSING job and completes fulfillment).
       * Test 7 (Graceful SIGTERM Shutdown): PASS (SIGTERM triggers clean exit 0 with all resources flushed).
     - Overall rehearsal battery: 7/7 PASSED (100% GREEN).
  4. **Forensic Reconciliation of HTTP 502 Events (Directive 32 § 4)**:
     - Reconciled technical documentation across Caddy reverse proxy, Next.js framework router, and PostgreSQL database layers.
     - Confirmed requests reached Next.js framework router, which rejected malformed \`Next-Action: x\` headers (\`failed-to-find-server-action\`), while Caddy concurrently encountered chunk framing errors (\`invalid byte in chunk length\`) and returned HTTP 502 to the client.
     - Confirmed zero application business logic executed, 0 database queries executed, 0 locks held, and 0 crashes occurred.
  5. **Production Activation Runbook Corrected (Directive 32 § 5)**:
     - Compiled fully hardened runbook using verified launch method, single-instance flock, strict exit codes, pre/post financial checks, and explicit abort criteria.
  6. **Living Documentation & Governance Synchronization (Directive 32 § 6)**:
     - Authored \`EDCLIPSE_PHASE_4_2_DLQ_RUNTIME_VERIFICATION_REPORT.md\`.
     - Appended Motion 46 to \`00_DEVELOPMENT_MOTION_LOG.md\`.
     - Updated \`00_PROJECT_STATUS.md\` and \`EDCLIPSE_PHASE_HANDOFF.md\`.
     - Mirrored all governance docs to VPS \`/home/edclipse/Edclipse/\` via \`scripts/sync_brain_docs_to_vps.cjs\`.
  7. **Master Rule 18 Compliance & Standdown (Directive 32 § 7)**:
     - Zero production worker processes executed.
     - Zero production containers restarted or modified.
     - Zero database records mutated.
     - Production web container \`96db18149860\` continuous uptime: 40+ hours healthy.
     - Engineering stands down awaiting explicit Founder authorization.
- **Status**: **DLQ RUNTIME VERIFICATION COMPLETE — ISOLATED REHEARSAL 7/7 PASSED (100% GREEN) — RUNBOOK REMEDIATED & HARDENED — CONDITIONAL GO RECOMMENDED — STRICT STANDDOWN UNDER MASTER RULE 18**
`;

const targets = [
  'brain/00_DEVELOPMENT_MOTION_LOG.md',
  'C:/Users/omarm/.gemini/antigravity/brain/0c638420-58e7-4f04-a1a2-e85394836adb/00_DEVELOPMENT_MOTION_LOG.md'
];

targets.forEach(t => {
  if (fs.existsSync(t)) {
    fs.appendFileSync(t, motionText, 'utf8');
    console.log('[OK] Appended Motion 46 to ' + t);
  }
});
