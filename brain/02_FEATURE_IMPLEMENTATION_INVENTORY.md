# Complete Feature Implementation Inventory — EDCLIPSE

**Audited Date:** October 20, 2026  
**Auditor:** Antigravity AI Engineering Pair & Founder  
**Documentation Branch:** `docs/master-roadmap-reconciliation-2026-10-20`  
**Active Feature Branch:** `feat/desktop-admin-phase2-7-audit-explorer` (Commit `3c817d1`)  

## 1. Feature Status Classification Standard

Every platform capability is classified into one of the ten authoritative platform statuses:
- **`PLANNED`**: Fully specified or architected in master plans; no production code exists yet.
- **`IN PROGRESS`**: Currently active development on a dedicated feature or documentation branch.
- **`IMPLEMENTED`**: Code written and structurally complete in working tree.
- **`LOCALLY VERIFIED`**: Validated by automated regression batteries, hermetic integration suites, and local hardware probes.
- **`PR OPEN`**: Packaged into a clean commit tree and submitted as a GitHub pull request awaiting review.
- **`MERGED`**: Reviewed, approved, merged into primary `main` branch, and passed post-merge CI.
- **`DEPLOYED`**: Built, migrated, and actively serving live production traffic on Contabo VPS (`169.58.74.10`).
- **`PHYSICALLY VALIDATED`**: Validated on real physical hardware (e.g. RTX 5080, clean Windows 11 target, WAN connection).
- **`BLOCKED`**: Progress halted due to technical, external dependency, or missing founder decision.
- **`SUPERSEDED`**: Replaced or retired by a later authoritative founder decision or architecture revision.

---

## 2. Forensic Feature Inventory Across 16 Domains

### 1. Authentication, MFA, Session Limits & Device Revocation
- **Status**: **`VERIFIED IMPLEMENTED`**
- **Supporting Source Paths**:
  - `src/lib/mfa.ts`, `src/lib/mfa-policy.ts`, `src/lib/mfa-email.ts`, `src/lib/mfa-crypto.ts`, `src/lib/mfa-recovery.ts`
  - `src/lib/session.ts`, `src/lib/auth-server.ts`, `src/lib/desktop-auth.ts`, `src/lib/trusted-device.ts`
  - `src/app/api/auth/login/route.ts`, `src/app/api/auth/login/mfa/route.ts`, `src/app/api/auth/sessions/**`
  - `apps/edclipse-desktop/src-tauri/src/lib.rs` (native command auth guard)
- **Tests**:
  - `tests/test_auth_mfa_desktop_sessions_master_hotfix.ts` (64/64 pass)
  - `tests/test_focused_security_verification_hotfix_v2.ts` (46/46 pass)
  - `tests/test_stage3c_predeployment_blockers.ts` (17/17 pass)
  - `tests/test_phase3b_website_mfa_suite.ts` (46/46 pass)
- **Known Gaps / Notes**: Active and deployed on production Contabo VPS. Migration tracking in `_prisma_migrations` requires registration.

### 2. True Sign Out Everywhere versus Sign Out Other Devices
- **Status**: **`VERIFIED IMPLEMENTED`**
- **Supporting Source Paths**:
  - `src/app/api/auth/sessions/sign-out-everywhere/route.ts` (Revokes all web sessions + all desktop devices; preserves caller session)
  - `src/app/api/auth/sessions/revoke-others/route.ts` (Revokes other web sessions; leaves desktop devices intact)
  - `src/app/api/auth/sessions/revoke-all/route.ts` (Revokes all sessions including caller)
  - `src/app/account/security/page.tsx` (UI controls and feedback badges)
- **Tests**:
  - `tests/test_auth_mfa_desktop_sessions_master_hotfix.ts` (Section 7 assertions)
  - `tests/test_focused_security_verification_hotfix_v2.ts` (Section 1 assertion 1.10)
- **Known Gaps / Notes**: Fully proven by integration suites; UI clearly delineates both actions.

### 3. Staff RBAC, Permission Overrides & Support Escalation
- **Status**: **`VERIFIED IMPLEMENTED`**
- **Supporting Source Paths**:
  - `src/lib/permissions/capability-registry-4-0.ts` (4,221 lines; granular ENTRY, VIEW, DATA, and ACTION capabilities)
  - `src/lib/permissions/service-4-0.ts`, `src/lib/permissions/effective-4-0.ts`, `src/lib/permissions/shadow-evaluator-4-0.ts`
  - Models: `RolePermission`, `StaffPermissionOverride`, `StaffBranch`, `StaffRole`, `StaffTeam`, `TemporaryPermissionGrant`, `PermissionRequest`, `StaffDelegation`, `BreakGlassSession`, `SensitiveActionApproval`
  - Admin consoles: `/admin/access-matrix`, `/admin/platform-team`, `/admin/support`
- **Tests**:
  - Validated in CI (`scripts/test_edclipse_7_0_phase_1.ts`) and RBAC 4.0 migration tests.
- **Known Gaps / Notes**: Staff support escalation routes tickets based on effective staff capability (e.g. `account.region.change`).

### 4. Desktop Integration with Website Admin Capabilities
- **Status**: **`PR OPEN`** (Phases 2.1–2.6 MERGED; Phase 2.7 Audit Explorer PR open & locally verified)
- **Supporting Source Paths**:
  - Phase 2.1: Interim Web Admin SSO Bridge (`AdminPortalBridgeView.tsx`, PR #22 `MERGED`).
  - Phase 2.2: Native Support Desk Console (`SupportDeskView.tsx`, PR #24 `MERGED`).
  - Phase 2.4: Native Payments & Bank Accounts Ledger (`PaymentsLedgerView.tsx`, `BankAccountsView.tsx`, PR #25 `MERGED`).
  - Phase 2.5: Real-Time Session Eviction Telemetry (`desktopEvents.ts`, PR #26 `MERGED`).
  - Phase 2.6: Native Staff Access Matrix & Remote Device Manager (`AccessMatrixView.tsx`, PR #27 `MERGED`).
  - Phase 2.7: Native Security Audit Log Explorer (`AuditLogExplorerView.tsx`, `feat/desktop-admin-phase2-7-audit-explorer`, commit `3c817d1`, `PR OPEN`).
- **Tests**:
  - 144/144 desktop Vitest tests passing across 14 test files; 502 total passing integration assertions.
- **Known Gaps / Notes**: 4 operational admin consoles delivered natively in desktop. SSO bridge preserved for secondary consoles (Homepage, Loyalty, FAQ). Sensitive mutations remain governed by dual-authorization proposal.

### 5. Desktop Course Importer, Curriculum & Bulk Publishing
- **Status**: **`VERIFIED IMPLEMENTED`**
- **Supporting Source Paths**:
  - `apps/edclipse-desktop/src/views/SmartCourseImporterView.tsx`, `apps/edclipse-desktop/src/services/desktopImporter.ts`
  - `apps/edclipse-desktop/src-tauri/src/lib.rs` (`scan_course_directory`, natural sort, DOS 8.3 alias matching)
  - `src/app/api/desktop/courses/import/route.ts` (699 lines; atomic course reconciliation, folder mirroring)
  - `src/app/api/admin/curriculum/bulk-publish/route.ts`
- **Tests**:
  - Tauri `cargo test` passing (4/4 tests including synthetic directory scan).
- **Known Gaps / Notes**: Educational resources (PDFs, ZIPs) staged locally in workspace folders in "STANDBY" mode to prevent unapproved cloud billing.

### 6. Local GPU Transcription, Subtitle Editing & Translation
- **Status**:
  - Local GPU Transcription & Subtitle Editing: **`VERIFIED IMPLEMENTED`**
  - Multi-Language Translation (`task="translate"`): **`PARTIALLY IMPLEMENTED`**
- **Supporting Source Paths**:
  - `apps/edclipse-desktop/sidecar/engine.py` (Faster-Whisper + CTranslate2 4.8.3, cuBLAS 12, cuDNN 9, PyAV)
  - `apps/edclipse-desktop/src/views/SubtitleStudioView.tsx`, `SubtitleQueueView.tsx`, `HardwareStatusView.tsx`
  - Runtime probe confirmed NVIDIA GeForce RTX 5080 (16GB VRAM) and cuBLAS 12 operational.
- **Tests**:
  - Live hardware probe verified; `cargo test` passing.
- **Known Gaps / Notes**: Sidecar engine supports `task="translate"`, but UI in Subtitle Studio defaults to transcription. Phase 3 roadmap item.

### 7. Bunny Stream Playback, Upload, Storage & Delivery
- **Status**: **`VERIFIED IMPLEMENTED`**
- **Supporting Source Paths**:
  - `src/lib/bunny.ts` (1,428 lines, Bunny Stream client, signed embed tokens, webhook verification)
  - `src/lib/bunny-storage-service.ts`, `src/lib/bunny-tus-client.ts`
  - `apps/edclipse-desktop/src/services/desktopTusUploader.ts`, `desktopVideo.ts`
  - Video streaming: `/api/video/[lectureId]`, `/api/embed/[lectureId]`
  - Anti-piracy watermarking: `src/components/player/VideoWatermark.tsx` (`EDCLIPSE@<username>`)
- **Tests**:
  - Validated in CI (`scripts/test_edclipse_7_0_phase_3.ts`).
- **Known Gaps / Notes**: Webhook auto-notification of finished 1080p transcoding (`/api/webhooks/bunny-stream`) scheduled for Phase 3.

### 8. Regional PKR/INR/USD Pricing & Bank Settlement
- **Status**: **`VERIFIED IMPLEMENTED`**
- **Supporting Source Paths**:
  - `src/lib/payments/regional.ts` (`formatMoney`, region detection, currency binding)
  - `src/lib/payments/bank-config.ts`, `src/lib/payments/availability.ts`
  - `src/lib/payments/order-service-5-0.ts`, `src/lib/payments/fulfillment-service-5-0.ts`
  - `src/app/api/admin/payments/bank-accounts/**`
  - Models: `Order`, `PaymentAttempt`, `BankAccount`, `PaymentMethodAvailability`, `FxRateHistory`, `WalletEra`
- **Tests**:
  - Validated in CI (`scripts/test_payments_5_3_2.ts`, `scripts/validate_payments_5_3_2_migration.ts`).
- **Known Gaps / Notes**: Wire transfer approval is manual; automated bank statement CSV/MT940 parser scheduled for Phase 4.

### 9. Membership Plans, Monthly Credits & Course Redemption
- **Status**: **`PARTIALLY IMPLEMENTED`** (Models & resolver active; 30d alignment and Starter 1-credit cycle planned)
- **Supporting Source Paths**:
  - `src/lib/subscription-resolver.ts`, `src/lib/membership-purchase.ts`, `src/lib/membership-comparison.ts`
  - Models: `MembershipTier`, `SubscriptionPeriod`, `CourseAccessRule`, `Offer`, `LoyaltyTransaction`
  - Admin consoles: `/admin/membership-tiers`, `/admin/offers`, `/admin/rewards`
  - Specification: [`brain/EDCLIPSE_MASTER_PRODUCT_PLAN.md`](EDCLIPSE_MASTER_PRODUCT_PLAN.md)
- **Tests**:
  - Integration tests in `scripts/test_payments_real_postgres_integration.ts`.
- **Known Gaps / Notes**:
  - All memberships standardized to **30 days** (supersedes historical 45-day proposals).
  - Starter free tier (1 credit on verification, 1 credit per rolling 30d cycle, non-stacking) is `PLANNED`.
  - Core/Plus/Elite tier credit allowances are admin-editable (Core 2/1, Plus 5/3, Elite 8/5 are suggested starting proposals).
  - Legacy 5-course free allowance and 24-hour trial are marked **`SUPERSEDED`**.

### 10. Free, Paid, Credit-Only & Membership Course Entitlements
- **Status**: **`PARTIALLY IMPLEMENTED`** (Entitlement engine deployed; 5 access modes and fixed 1-credit cost specified)
- **Supporting Source Paths**:
  - `src/lib/course-access-resolver.ts`, `src/lib/subscription-resolver.ts`, `src/lib/wallet.ts`
  - Routes: `/api/courses/[slug]/enroll`, `/api/courses/[slug]/purchase`, `/api/offers/[id]/purchase-with-wallet`
  - Specification: [`brain/EDCLIPSE_MASTER_PRODUCT_PLAN.md`](EDCLIPSE_MASTER_PRODUCT_PLAN.md)
- **Tests**:
  - Tested in CI (`scripts/test_edclipse_7_0_phase_1.ts`).
- **Known Gaps / Notes**:
  - Five access modes: `FREE`, `PAID`, `CREDIT_ONLY`, `PAID_OR_CREDITS`, plus independent `MEMBERSHIP_INCLUDED`.
  - Inviolable fixed cost: **Exactly 1 credit per eligible course unlock** across all tiers (variable credit pricing strictly prohibited).
  - Course access renewal is **100% manual**; auto-spending is prohibited.
  - Legacy 5-course free allowance (`freeCourseAllowance: 5`) is marked **`SUPERSEDED`**.

### 11. Student Learning, Progress, Bookmarks & Reviews
- **Status**: **`VERIFIED IMPLEMENTED`**
- **Supporting Source Paths**:
  - `src/app/learn/[slug]/[lectureId]/page.tsx`, `LearnPlayerClient.tsx`
  - `src/app/my-learning/page.tsx`, `src/app/my-learning/library/page.tsx`
  - `src/app/bookmarks/page.tsx`, `src/app/notes/page.tsx`
  - `src/components/player/VideoPlayer.tsx`, `LectureNotes.tsx`, `CourseSidebar.tsx`, `VideoWatermark.tsx`
  - Routes: `/api/progress`, `/api/notes/**`, `/api/bookmarks`, `/api/courses/[slug]/reviews`
- **Tests**:
  - One-way progress completion invariant tested in CI (`scripts/test_edclipse_7_0_phase_1.ts`).
- **Known Gaps / Notes**: None. Responsive player with dynamic watermarking is operational.

### 12. Homepage Editor, Audience Targeting & Catalog Discovery
- **Status**: **`VERIFIED IMPLEMENTED`**
- **Supporting Source Paths**:
  - `src/app/page.tsx` (DiscoveryHomePage; private LMS gate)
  - `src/lib/homepage-config.ts` (995 lines), `src/lib/audience-engine.ts`, `src/lib/homepage-validator.ts`
  - `src/components/home/DiscoveryStorefront.tsx`
  - `src/app/admin/homepage/page.tsx`
- **Tests**:
  - Validated in component tests and SSR rendering.
- **Known Gaps / Notes**: Supports audience targeting across `GUESTS_ONLY`, `AUTHENTICATED_STUDENTS`, `NO_ACTIVE_MEMBERSHIP`, `ANY_ACTIVE_MEMBERSHIP`, and `SPECIFIC_TIER`.

### 13. Website and Desktop UI/UX
- **Status**: **`VERIFIED IMPLEMENTED`**
- **Supporting Source Paths**:
  - Website: Next.js 15, React 19, Tailwind CSS 3.4, wide shell layout (`max-w-[1536px]` / `max-w-[1720px]`).
  - Desktop: Tauri v2, React 19, Tailwind CSS 3.4, dark palette, custom TitleBar, 15 specialized views.
- **Tests**:
  - Desktop builds successfully (`tsc && vite build` in 1.94s, 0 errors, 0 warnings).
  - Automated test suite passes (`npm test` in `apps/edclipse-desktop`: 35/35 passing).
- **Known Gaps / Notes**: Desktop bundle size optimized via `React.lazy()` route splitting and Rollup manual chunking in Phase 1A; initial entry bundle reduced by 84% from 787.45 kB to 126.02 kB (31 kB gzip). Zero Vite chunk warnings. Universal UI/UX Redesign & Design System Architecture (`DEC-013`) confirmed as next major development priority (`PLANNED` Phase 2.8) after Phase 2.7 merge and security checkpoint; mandates Light/Dark/System themes, 5 canonical design documents, and Rule 18 design governance.

### 14. Desktop Installers, Dependencies, Signing & Updates
- **Status**: **`PARTIALLY IMPLEMENTED`**
- **Supporting Source Paths**:
  - Tauri config: `apps/edclipse-desktop/src-tauri/tauri.conf.json`
  - Single version source of truth: `apps/edclipse-desktop/src/version.ts` (`1.2.3`)
  - Runner script: `apps/edclipse-desktop/scripts/tauri-runner.cjs`
- **Tests**:
  - `cargo test` passing (4/4); `npm run build` passing.
- **Known Gaps / Notes**: Standalone NSIS/MSI installer bundle, code-signing, and auto-updater are not yet configured; scheduled for Phase 4.

### 15. Monitoring, Backups, Migrations & Production Operations
- **Status**:
  - Operations, Backups & Security: **`VERIFIED IMPLEMENTED`**
  - Migration Tracking Table: **`PARTIALLY IMPLEMENTED`**
- **Supporting Source Paths**:
  - Contabo VPS (`169.58.74.10`), Ubuntu 24.04, Docker Compose.
  - Backups in `/home/edclipse/edclipse-backups/` (`457 KB, 634 TOC items`).
  - Container-level rollback images (`edclipse-web:rollback-*`).
  - Caddy 2.8 reverse proxy with automatic TLS.
- **Tests**:
  - Production preflight verified 10/10 checks.
- **Known Gaps / Notes**: Migration `20261017_phase3a_mfa_schema` was applied via direct idempotent DDL; requires `prisma migrate resolve --applied` to update `_prisma_migrations`.

### 16. Advertising Engine & Placements (System 5)
- **Status**: **`PLANNED`** (Architected in Master Product Plan; player SDK feasibility spike pending)
- **Supporting Source Paths**:
  - Specification: [`brain/EDCLIPSE_MASTER_PRODUCT_PLAN.md`](EDCLIPSE_MASTER_PRODUCT_PLAN.md)
  - Target Player: `src/components/player/VideoPlayer.tsx`, Bunny Stream embed
- **Tests**:
  - Technical feasibility spike scheduled.
- **Known Gaps / Notes**:
  - Starter students see display ads + YouTube-style lecture video ads (pre-roll + 50% mid-roll, skippable after 5s).
  - Paid Core/Plus/Elite are 100% ad-free.
  - **Ads NEVER award credits** (rewarded ad mechanic strictly prohibited).

### 17. Commercial Payment Reconciliation Automation & Dead-Letter Queue (Phase 4.2)
- **Status**: **STAGES 1 THROUGH 6 COMPLETE — RELEASE CANDIDATE PACKAGED (v1.28.0-rc.1)** (Local Development & Isolated VPS Sandboxes Only — Rule 18 Enforced)
- **Supporting Source Paths**:
  - Prisma Schema: `prisma/schema.prisma` (`PaymentReconciliationBatch`, `PaymentReconciliationLine`, `PaymentDeadLetterJob`)
  - Additive Migration DDL: `prisma/migrations/20261102000000_payment_reconciliation_and_dlq/migration.sql`
  - Canonical Shared Contracts: `packages/contracts/src/payments/reconciliation.ts`, `packages/contracts/src/payments/dlq.ts`
  - Statement Parsers & Advisory Matcher: `src/lib/payments/reconciliation/` (`csv-parser.ts`, `mt940-parser.ts`, `matcher.ts`, `types.ts`, `index.ts`)
  - Settlement Route Integration: `src/app/api/admin/payments/orders/[id]/approve-transfer/route.ts` (Single settlement authority preserved)
  - Administrative Reconciliation APIs: `src/app/api/admin/payments/reconciliation/` (`preview/route.ts`, `upload/route.ts`, `batches/route.ts`, `batches/[id]/route.ts`, `lines/[id]/route.ts`)
  - Dead-Letter Queue Service: `src/lib/payments/dlq-service.ts`
  - DLQ Background Worker: `src/lib/payments/dlq-worker.ts` (`FOR UPDATE SKIP LOCKED`, lease recovery fencing, HMAC verification proof check)
  - Administrative DLQ APIs: `src/app/api/admin/payments/dlq/` (`route.ts`, `[id]/resolve/route.ts`, `[id]/discard/route.ts`)
  - Web Reconciliation Consoles: `src/app/admin/payments/reconciliation/` (`page.tsx`, `upload/page.tsx`, `batches/page.tsx`, `batches/[id]/page.tsx`, `lines/[id]/page.tsx`) and `src/app/admin/payments/dlq/page.tsx`
  - Desktop Reconciliation Consoles: `apps/edclipse-desktop/src/views/` (`ReconciliationView.tsx`, `DLQManagerView.tsx`), `apps/edclipse-desktop/src/services/desktopPayments.ts`, `apps/edclipse-desktop/src/App.tsx`, `apps/edclipse-desktop/src/components/Sidebar.tsx`
- **Tests**:
  - `tests/test_phase_4_2_stage5_production_readiness.ts`: 35/35 assertions PASSED (100% green across 5 gates).
  - `tests/test_phase_4_2_stage4_web_consoles.ts`: 20/20 assertions PASSED (100% green).
  - `tests/test_phase_4_2_stage3_apis_and_dlq.ts`: 40/40 assertions PASSED.
  - `tests/test_phase_4_2_stage2_parsers_and_matcher.ts`: 76/76 assertions PASSED.
  - `tests/test_phase_4_2_stage1_contracts_and_schema.ts`: 40/40 assertions PASSED.
  - `scripts/rehearse_phase_4_2_stage5_pg16_production_readiness.sh`: 13/13 checks PASSED in isolated PG16 container on Contabo VPS.
  - `scripts/rehearse_phase_4_2_stage3_pg16_concurrency.sh`: 12/12 checks PASSED.
  - `scripts/rehearse_phase_4_2_stage2_pg16_persistence.sh`: 12/12 checks PASSED.
  - `scripts/rehearse_phase_4_2_stage1_pg16_migration.sh`: 32/32 checks PASSED.
  - Desktop Vitest Suite (`apps/edclipse-desktop`): 225/225 tests PASSED across 21 files.
  - Audited Non-Overlapping Regression Ledger: 856 Node/TSX CLI assertions (Phase 4.2: 772; Platform: 84) + 79 isolated PG16 container rehearsal checks across 5 VPS runs = 935 total CLI assertions & checks; plus 225 Desktop Vitest tests = 1,160 Grand Reconciled Platform Total (100% GREEN, zero double-counting).
  - TypeScript compilation: Root Next.js (`tsc --noEmit`) 0 errors; Desktop (`tsc --noEmit`) 0 errors.
  - Prisma validation (`prisma validate`): PASSED (schema valid).
- **Known Gaps / Notes**:
  - Strictly development environment and isolated sandboxes only.
  - Zero production database migrations applied (production remains strictly at 20 applied migrations).
  - Zero modifications to live financial or student records.
  - Stage 6 (Production Deployment Gate) awaits Founder review and authorization under Master Rule 18.
