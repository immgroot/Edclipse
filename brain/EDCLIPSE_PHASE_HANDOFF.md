# EDCLIPSE — PHASE 2.8 HANDOFF & PLATFORM STATE

**Current Baseline Commit**: `a666780e74d0aa6e94cd47872905fce294cbe95b` (`origin/main`)  
**Active Working Branch**: `feat/bunny-stream-webhooks-transcoding-phase-3` (Draft PR)  
**Current Milestone**: Phase 3 Bunny Stream Webhook Ingestion, Transcoding Sync & Multilingual Captions  
**Status**: **`PHASE 3 IMPLEMENTED & VERIFIED ON BRANCH; 35/35 REAL PG16 TESTS GREEN; 0 CODERABBIT CRITICAL/MAJOR FINDINGS; DRAFT PR PREPARED; RULE 18 GATES LOCKED`**
**Last Synchronized**: 2026-10-23  

---

## 1. Executive Summary & Current Platform State

1. **PR #30 (DEC-023: Official Horizon E Branding) is MERGED into `main`**:
   - Squash merge commit on `main`: `cda3feb` / `2d3ca42`.
   - Post-merge CI Run #39447953148 passed 100% green.
   - 25/25 theme unit, 26/26 Playwright E2E, 144/144 Vitest, 46/46 security assertions passed.
   - Official Horizon E brand identity preserved 100% intact.

2. **Phase 2.8 Batch 1 Implemented, Refined, & Hardened (DEC-024 & DEC-024.1)**:
   - Branch: `feat/ui-phase-2-8-batch-1-sovereign-amethyst` (Merged to `main` via PR #31, commit `e46cfdd`).
   - Implemented centralized, accessible, reusable UI primitives in `src/components/ui/`.
   - 109/109 refinement assertions passed, 162/162 desktop vitest passed, 25/25 theme tests passed.

3. **Phase 2.8 Batch 2 Sovereign Amethyst Storefront Modernization (Workstream A) & Business Policies (Workstream B) SQUASH-MERGED TO MAIN (DEC-025 to DEC-030)**:
   - PR #32 squash-merged into `main` at commit `798d79c`. Post-merge CI Run #130 passed 100% GREEN.
   - Exact pre-merge baseline preserved at immutable tag `v1.17.0-batch2-sovereign-amethyst-verified` (`d192c5f`) and branch `archive/antigravity-sovereign-amethyst-batch-2-storefront`.
   - Verified real PostgreSQL 16 concurrency battery (`scripts/test_credit_redemption_real_postgres_concurrency.ts`).

4. **Phase 2.8 Batch 3 SQUASH-MERGED TO MAIN (PR #33, Commit `2f5407b`)**:
   - Deliverables: Registration consent gating, 4-stage lifecycle stepper, 7 account states, strict regional billing residency currency locking (PKR, INR, USD; zero student currency switchers), Continue Watching hero, personal library with multi-sort, cinema learning player with Bunny Stream delivery and drifting forensic watermark, and centralized notes/bookmarks notebooks.
   - Pre-merge baseline archived at annotated tag `v1.18.0-batch3-sovereign-amethyst-verified` and branch `archive/antigravity-sovereign-amethyst-batch-3-learner-space` (`c040196`).
   - Post-merge GitHub Actions CI Run #39661067451 passed 100% GREEN across all 25 jobs on PostgreSQL 16 container.

5. **Phase 2.8 Batch 4 SQUASH-MERGED TO MAIN (PR #34, Commit `2a6990e`)**:
   - Deliverables: Full-page Sovereign Amethyst Student Account overview, verified residency & currency tags, 30-day membership allowance card (DEC-026/027), course progress summary with access status indicators, disabled display name editing modal linking to support (Contract Exception #1), Account Security shield with RFC 6238 TOTP, Email OTP, 64-bit backup recovery codes, device concurrency controls, active web sessions inventory with masked IPs, authorized desktop applications panel, trusted browsers, and Sign Out Everywhere modal revoking other browser sessions and desktop applications while preserving current session.
   - Digital Wallet under the Mandatory Billing Residency Rule (PKR ₨, INR ₹, USD $; zero student currency switcher), pending top-up banner with atomic cancellation, top-up modal with regional bounds, transaction ledger bound to genuine backend records (zero prototype data), loyalty rewards catalog strictly server-authoritative (`GET /api/loyalty`, Exception #2) with subscription lockout, support desk with single active ticket invariant, live SSE telemetry, data retention badge, searchable FAQ accordion, rate-limited 24h contact form, and 100% verbatim legal policy repositories (`/terms`, `/privacy`, `/copyright`, Exception #4).
   - Pre-merge baseline archived at annotated tag `v1.19.0-batch4-sovereign-amethyst-verified` and branch `archive/antigravity-sovereign-amethyst-batch-4-account-wallet-rewards` referencing commit `d7f26a7774b02fe63b06b8ad51600d98c07d2729`.
   - Pre-merge GitHub Actions CI Run #39719833279 passed 100% GREEN.
   - Post-merge GitHub Actions CI Run #39721471042 on commit `2a6990e` passed 100% GREEN across all 29 jobs on PostgreSQL 16 container.
   - All 19 CodeRabbit review findings remediated; 0 blocking issues remain.

6. **Phase 2.8 Batch 5 SQUASH-MERGED TO MAIN (PR #35, Commit `262eea5c1c592ea07422f993391b484c42f6e9f3`)**:
   - Deliverables: Complete modernization of all 22 administrative and staff routes to Sovereign Amethyst UI.
     * Executive Admin Dashboard (`/admin`)
     * Student Learning Progress Telemetry (`/admin/progress`)
     * Course Catalog Management (`/admin/courses`)
     * Curriculum Asset & Lecture Studio (`/admin/content`)
     * Dynamic Homepage Shelf Reorder (`/admin/homepage`)
     * Knowledgebase FAQ Administration (`/admin/faq`)
     * Platform Feature Flags & Kill Switches (`/admin/features`)
     * Student & Account Directory (`/admin/users`)
     * User 360 Detail & Per-User Overrides (`/admin/users/[id]`)
     * Staff Support Desk & Ticket Escalations (`/admin/support`)
     * Multi-Rail Financial Ledger & Wire Verification (`/admin/payments`)
     * 30-Day Membership Tiers & Quotas (`/admin/membership-tiers`)
     * Promotional Offers & Coupons (`/admin/offers`)
     * Loyalty Rewards & Ambassador Rules (`/admin/rewards`)
     * Platform Health, Telemetry & Diagnostics (`/admin/health`)
     * Platform Team & RBAC Management (`/admin/platform-team`)
     * Staff Access Matrix & Device Manager (`/admin/access-matrix`)
     * Security Audit Log Explorer (`/admin/audit`)
     * Platform Settings & Regional Pricing (`/admin/settings`)
     * Specialized Learning Tracks (Decommissioned Notice) (`/admin/tracks`)
     * Trial Reviews & Refund Appeals Queue (`/admin/trial-reviews`)
     * Emergency Owner Claim Workflow (`/admin/claim-owner`)
   - Architecture & Invariants:
     * RBAC 4.0 fail-closed route guards via `checkDirectUrlAccess40` and `<LockedPageShell>`.
     * Precedence DAG: Permanent Invariants $\rightarrow$ User DENY $\rightarrow$ User ALLOW (with prerequisite validation) $\rightarrow$ Role Defaults.
     * Sensitive audit diff redaction (passwords, secrets, MFA tokens) and student email/IP masking.
     * VOIDED payment immutability (HTTP 400 on mutation attempts).
     * Strict regional pricing residency (PKR, INR, USD; zero client-side arbitrage).
   - Milestone Archival:
     * Pre-merge baseline commit: `5407111dc74c905ebfa4ef8b6b4afd2b7058cc16`.
     * Archival branch: `archive/antigravity-sovereign-amethyst-batch-5-admin-staff-console`.
     * Annotated tag: `v1.20.0-batch5-sovereign-amethyst-verified`.
     * Pre-merge CI Run #39735261118: 100% GREEN (29/29 steps).
     * Post-merge CI Run #39736635631 on `main`: 100% GREEN (29/29 steps on PostgreSQL 16 container).
     * CodeRabbit review: all 24 findings remediated, 0 unresolved threads.
     * Cumulative test battery: 281/281 assertions PASSED (40/40 Batch 5 gates).

7. **Phase 2.8 Batch 6 Stage 1 Completed (Windows Desktop Control Center Modernization)**:
   - Target Application: `apps/edclipse-desktop` (Tauri 2.0 / Vite 6 / React 19 / TypeScript 5.7 / Rust Core).
   - Core Domains & Deliverables:
     * Interactive Prototype Studio: `prototypes/phase-2-8-batch-6/index.html` (171 KB, complete Sovereign Amethyst desktop experience covering all 21 views across 5 navigation domains).
     * Visual Proof Battery: 40 pixel-perfect high-resolution screenshots generated in `prototypes/phase-2-8-batch-6/screenshots/` and conversation artifacts directory.
     * Architectural View Classification: 20 existing functional views in `apps/edclipse-desktop/src/views/` + 1 proposed view (`StudentsView.tsx`, fully designed in prototype, deferred from production code until Stage 2).
     * Desktop API & Tauri IPC Contract Matrix: Complete mapping of `/api/desktop/*` routes and Tauri Rust IPC commands (`get_gpu_info`, `init_model`, `transcribe_file`, `save_credentials`, etc.).
     * RBAC 4.0 & Security Bounds: Persistent 60-second watchdog (`/api/desktop/me`), real-time SSE telemetry (`/api/desktop/events`), read-only platform operations, SSO bridge to web admin (`launchAdminPortal`), and offline/revocation fallback states.
     * Automated Pre-flight Verification: All 15 test files, **162/162 Vitest tests passed 100% green** in 14.90s.
     * Zero Production Mutations: Zero files in `apps/edclipse-desktop/src/*` modified during Stage 1.

8. **Phase 2.8 Batch 6 Stage 2 Completed (Windows Desktop Control Center Modernization)**:
   - Target Application: `apps/edclipse-desktop` (Tauri 2.0 / Vite 6 / React 19 / TypeScript 5.7 / Rust Core).
   - Core Domains & Deliverables:
     * Desktop Shell Primitives: `TitleBar.tsx` modernized to frameless Windows 11 with `DesktopSymbol`, dynamic hardware telemetry (`CUDA float16` vs `CPU int8` fallback), live connection beacon (`ONLINE (WATCHDOG 60s)` / `SIMULATION` / `OFFLINE`), and native frameless window controls (Minimize, Maximize, Close).
     * Navigation: `Sidebar.tsx` modernized with Sovereign Amethyst styling (`border-brand/30`), dynamic inference badges (`RTX` / `CUDA` / `CPU`), and explicit `(Proposed)` status for `Students`.
     * Admin Portals & SSO: `AdminQuickNav.tsx` modernized to Sovereign Amethyst semantic tokens with 1-click SSO bridge delegation to Web Admin portals (`/admin/users`, `/admin/support`, `/admin/payments`, `/admin/rbac`, `/admin/health`, `/admin/audit`).
     * Proposed Students View: In strict compliance with Requirement 6, confirmed zero `/api/desktop/students` backend endpoints exist; deliberately kept `StudentsView` as a documented proposal rendered through `PlaceholderView.tsx` with authenticated SSO launch to `/admin/users`.
     * Access Matrix & Governance: `AccessMatrixView.tsx` completely modernized from legacy `slate-*` hardcoded classes to Sovereign Amethyst semantic tokens (`app`, `surface`, `surface-elevated`, `border-border-base`, `content-primary`, `content-secondary`, `content-muted`), preserving all 4.0 capability resolution engine logic, personal overrides, and trusted workstation device telemetry.
     * System Hardware: `HardwareStatusView.tsx` and `OverviewView.tsx` modernized with dynamic GPU and CPU fallback telemetry.
     * Test Battery: Expanded from 162 to **172/172 Vitest tests passing 100% GREEN** with `batch-6-desktop-ui.test.tsx`.
     * Production Build: `vite build` completed cleanly in 5.75s with 2,020 modules transformed and zero TypeScript errors (`tsc --noEmit`).

9. **Phase 2.8 Batch 6 Stage 3 Completed (Final Security Review, Implementation Coverage Audit, CodeRabbit Remediation & Test Expansion)**:
   - Target Application: `apps/edclipse-desktop` (Tauri 2.0 / Vite 6 / React 19 / TypeScript 5.7 / Rust Core).
   - Core Verification & Audit Outcomes:
     * 21-View Implementation Coverage Audit: 5 views + shell primitives Fully Modernized, 15 views operating as Functional Operational Baseline within modernized shell, 1 view Proposed/Deferred (`StudentsView.tsx`).
     * Tauri Native Security Audit: Verified minimal permissions in `src-tauri/capabilities/default.json` (`core:default`, `core:window:allow-minimize`, `core:window:allow-toggle-maximize`, `core:window:allow-close`, `core:window:allow-start-dragging`). Zero filesystem, process execution, or shell privilege expansion.
     * Authentication & RBAC 4.0: Single-flight refresh mutex with epoch tracking prevents session resurrection. Fail-closed locked screens on token expiry or remote revocation (`DEVICE_REVOKED`, `STAFF_REVOKED`, `ACCOUNT_SUSPENDED`, `SESSION_TERMINATED`). 60s connection watchdog with 35s silent-heartbeat abort and exponential reconnect.
     * CodeRabbit Review: Executed against `origin/main...HEAD`. Remediated all 5 findings across the diff (`LockedWelcomeScreen` Tailwind class syntax, `AccessMatrixView` back button light-theme contrast, `HardwareStatusView` unverified/probing telemetry, `capture_batch_6_screenshots.js` artifact path handling, `OverviewView` CPU thread/type inference). Fresh CodeRabbit review completed with **0 findings**.
     * Automated Test Suite: Expanded to **179/179 Vitest tests passing 100% GREEN** across 16 test files in 14.45s.
     * Production Build & Typecheck: `tsc --noEmit` passed with 0 errors; Vite production build compiled in 1.99s (2,020 modules transformed).

10. **Phase 2.8 Batch 6 SQUASH-MERGED TO MAIN (PR #36, Commit `9cb6f28`)**:
    - Deliverables: Complete modernization of all 21 Windows Desktop views across 5 navigation domains.
      * Frameless Windows 11 Desktop Shell & TitleBar with native window controls (`core:window:allow-minimize`, `core:window:allow-toggle-maximize`, `core:window:allow-close`, `core:window:allow-start-dragging`).
      * 20 fully modernized operational views using Sovereign Amethyst semantic design tokens (`app`, `surface`, `surface-elevated`, `border-border-base`, `content-primary`, `content-secondary`, `content-muted`).
      * 0 instances of hardcoded legacy color tokens remain (`slate-*`, `zinc-*`, `gray-*`, `stone-*`).
      * StudentsView preserved as proposed design delegating via authenticated SSO bridge to `/admin/users` (0 unsupported desktop student APIs invented).
      * Dynamic hardware telemetry: real-time GPU compute status, unverified CUDA warning state, CPU int8 quantization fallback, and probing state.
      * Safe sanitized CSV export via `Blob` and `URL.createObjectURL` with formula injection defense.
    - Milestone Archival:
      * Pre-merge baseline commit: `620ddcb778203da166a04cbfc09bda281d9fe298`.
      * Archival branch: `archive/antigravity-sovereign-amethyst-batch-6-windows-desktop`.
      * Annotated tag: `v1.21.0-batch6-sovereign-amethyst-verified`.
      * Pre-merge CI Run #39781523624: 100% GREEN.
      * Post-merge CI Run #39792338973 on `main`: 100% GREEN across 51 steps on PostgreSQL 16 container.
      * CodeRabbit review: all 6 findings resolved, 0 unresolved threads.
      * Test battery: 17/17 test files, 193/193 desktop Vitest tests passed 100% GREEN.
      * Production build: Vite compiled in 2.93s with 33 optimized chunks (2,033 modules transformed, 0 TypeScript errors).
      * Visual proofs: 40 pixel-perfect screenshots preserved across viewports, themes, modals, and edge states.

11. **Rule 18 Boundaries & Stop Condition**:
    - Baseline branch: `main` (Commit `9cb6f28e29c64001abd3f95bccd65db91cd3a5a5`).
    - Working branch: `main` (synchronized with `origin/main`).
    - Gate 1: Production VPS Deployment (`169.58.74.10`) — **LOCKED / BLOCKED** (0 deployments).
    - Gate 2: Production Database Schema Migrations / DDL — **LOCKED / BLOCKED** (0 mutations).
    - Gate 3: Production Bunny Storage & Stream CDN — **LOCKED / BLOCKED** (0 mutations).
    - Gate 4: Desktop Standalone Installer Publishing (NSIS/MSI) — **LOCKED / BLOCKED** (0 publications).
    - Dual-Track Isolation: Codex workspace `E:\AI Ideas\Edclipse-Codex-UI` strictly preserved untouched and unread (0 reads, 0 writes).

16. **Phase 2.11 Final Founder Hardening & Verification Pass (PR #38)**:
    - **Early Renewal & Non-Stacking Hardening**:
      * Reconciled early renewal mechanics against DEC-007, DEC-026, DEC-030 and `04_MEMBERSHIP_AND_DURATIONS.md`.
      * Preserved active period credits: early renewal extends duration from `activeSub.expiresAt`, but does not wipe out or reduce the student's active credits on `User`.
      * Precluded premature future credit spending: credits granted for future periods cannot be spent before that period starts (`startedAt > now`).
      * Prevented credit accumulation: repeated early renewals chain chronologically without stacking credits into the active period.
      * Boundary activation: when clock crosses renewal boundary (`now >= nextPeriod.startedAt`), the renewal allowance cleanly replaces the previous balance.
    - **PostgreSQL 16 Battery**: 24 scenarios, **89/89 assertions passed 100% GREEN**.
    - **CodeRabbit Review**: Remediated finding on `fulfillment-service-5-0.ts` (`isSamePlanRenewal` branch guard).
    - **Desktop Vitest & Next.js Build**: 193/193 desktop tests passing; 39/39 static routes generated cleanly.
    - **Production Scheduling Runbook**: Complete operational runbook prepared for Contabo VPS (HTTP cron endpoint and systemd service/timer).
    - **Rule 18 Hold**: Release gates 1–4 remain strictly LOCKED. PR #38 in Draft state awaiting founder authorization.
    - Physical Verification Invariant: Passing browser-based Vitest and Linux container CI does not constitute Windows installer release qualification. Native Windows binary packaging (MSI/NSIS), runtime Tauri IPC, and physical workstation GPU validation (RTX 5080) remain mandatory release gates.
    - Stop condition strictly enforced: Batch 6 squash-merged and verified, post-merge CI green, complete living documentation synchronized, and comprehensive roadmap audit completed. Stopped awaiting explicit founder authorization for the next development phase.

12. **Phase 2.9 Revised Read-Only Migration Reconciliation Assessment & Staged Runbook**:
    - Target: Contabo Cloud VPS (`169.58.74.10`) PostgreSQL 16 metadata.
    - Forensics: Confirmed migration 14 (`20261017_phase3a_mfa_schema`) DDL was physically applied via Hotfix v2 direct idempotent SQL, but `_prisma_migrations` only records migrations 1–13.
    - Reconciled Strategy:
      * Stage 1: Running `prisma migrate resolve --applied "20261017_phase3a_mfa_schema"` mutates migration metadata only (inserts SHA-256 checksum and applied timestamp), changing tracking state without executing DDL.
      * Stage 2: Migration 15 deployment (`20261018120000_desktop_workspace_foreign_key_indexes`) decoupled as a distinct production change requiring separate founder authorization.
      * Safety Protocol: Direct in-place SQL deletes from `_prisma_migrations` and blind `pg_restore` over running database removed from ordinary runbook. Zero database mutations executed.

13. **Phase 2.10 Credit Redemption & Starter Lifecycle Engine Hardened & Real PostgreSQL Verified**:
    - Target: `src/lib/starter-lifecycle.ts`, `src/lib/course-access-resolver.ts`, `src/lib/subscription-resolver.ts`, `src/lib/tokens.ts`, `src/app/api/courses/[slug]/enroll/route.ts`.
    - Lifecycle Execution Model:
      * Zero background automation / no cron daemons.
      * Initial credit stamped once on email verification hook.
      * Rolling 30-day window ($30 \times 86,400$s) evaluated lazily and server-authoritatively on authenticated requests.
      * Inactivity (30, 60, 90 days) caps balance strictly at 1 credit (zero deferred backlog accumulation).
      * Lazy issuance reconciled under pessimistic row-level lock (`SELECT ... FOR UPDATE`) before redemption.
    - Codified Business Rules:
      * **DEC-002**: Fixed 1-Credit Course Redemption Invariant. Every credit-eligible unlock costs strictly 1 credit across all tiers.
      * **DEC-003**: Mandatory explicit manual confirmation by student in confirmation modal.
      * **DEC-004**: Starter Free Tier rolling 30-day lifecycle, initial credit grant on email verification, max 1 credit, non-stacking, learning progress retention.
      * **DEC-027**: Starter credit issuance strictly paused during active paid membership (Core, Plus, Elite); resumes post-expiry with 0 deferred backlog debt.
      * **DEC-028**: Redeemed course access duration is strictly 30 days from timestamp of redemption (`Enrollment.expiresAt = now + 30 days`), independent of underlying membership cycle duration.
      * **DEC-029**: Direct cash/wallet purchases are 100% ad-exempt during valid access, even for users on the free Starter tier.
      * 5 Course Access Modes: `FREE`, `PAID`, `CREDIT_ONLY`, `PAID_OR_CREDITS`, `MEMBERSHIP_INCLUDED`.
    - Real PostgreSQL 16 Concurrency Battery (`tests/test_real_postgres_starter_concurrency.ts`):
      * **27/27 assertions passed 100% green** against live PostgreSQL 16 database covering simultaneous spends, duplicate retries, concurrent initial grants, cycle renewal, paid membership pause/resume, entitlement expiry/reactivation, and WAL rollback.
    - Automated Test Verification:
      * `tests/test_phase_2_10_credit_engine.ts`: 15/15 passed 100% green.
      * `tests/test_dec_027_starter_credit_pause.ts`: 5/5 passed 100% green.
      * `tests/test_dec_029_ad_exemption.ts`: 5/5 passed 100% green.
      * Desktop Vitest: 17/17 test files passed, 193/193 tests 100% green.
      * `tsc --noEmit`: 0 errors.
      * Next.js build: 39 static and dynamic routes compiled and optimized cleanly with 0 errors.
    - CodeRabbit Review: Remediated all findings locally; zero unresolved findings.

14. **Phase 2.10 PR #37 Squash-Merged to Main & Pre-Merge Archival Verified**:
    - Pre-Merge Baseline Commit: `7a75418ef7c749270fa0cba7a30c5d39712caf69`.
    - Immutable Pre-Merge Archival References:
      * Archive Branch: `archive/antigravity-phase-2-10-credit-engine-starter-lifecycle`
      * Annotated Tag: `v1.22.0-phase2-10-credit-engine-verified`
      * Both pointers dereference to exact commit `7a75418ef7c749270fa0cba7a30c5d39712caf69`.
    - Squash-Merge Commit on `main`: **`97b9c91fa35f299c417ebc6981924d0407a4c9b8`**.
    - Post-Merge GitHub Actions CI:
      * Run ID: [Run #39828738959](https://github.com/immgroot/Edclipse/actions/runs/39828738959)
      * Result: **100% GREEN across all 30 jobs on PostgreSQL 16 container**.
      * All 27 real PostgreSQL concurrency assertions, 15 credit engine tests, 5 pause tests, 5 ad-exemption tests, 193 desktop Vitest tests, Next.js build, and TypeScript checks passed.
    - Status: Production release gates remain **100% LOCKED** (0 deployments, 0 production migrations, 0 CDN writes, 0 desktop installer releases).

15. **Phase 2.11 Architectural Assessment & Scope Breakdown (Paid Membership Lifecycle, Allowance Management & Referral Automation)**:
    - Target: Paid memberships (`Core`, `Plus`, `Elite`), manual renewal engine (DEC-026), dynamic allowance configuration (DEC-007 / DEC-030), and referral qualification rules.
    - Verified Referral Qualification Rule: In `src/lib/faq-defaults.ts`, `src/app/admin/rewards/page.tsx`, and `src/app/api/admin/loyalty/settings/route.ts`, the rule is strictly `referralQualificationRule: "SUBSCRIPTION_PURCHASE"`. Referral points (+50 pts) qualify **only** after the referred user completes a verified paid subscription purchase (`Core`, `Plus`, `Elite`). Free registrations or course purchases award 0 referral points.
    - Manual Renewal Invariant (DEC-026): Zero silent recurring charges. Subscriptions expire cleanly at `expiresAt`. Students must click to manually renew. Pre-expiry notifications dispatched at $T - 3$ days.
    - Allowance Architecture:
      * Initial Grant on Tier Purchase: Core 2, Plus 5, Elite 8 (admin-configurable).
      * Manual Renewal Allowance Grant: Core 1, Plus 3, Elite 5 (admin-configurable).
      * Strict Non-Stacking: Unused credits do not roll over or accumulate across renewals.
    - Entitlement Transitions:
      * Access duration for redeemed courses is strictly 30 days (`Enrollment.expiresAt = now + 30 days`), independent of membership duration.
      * On subscription expiry without renewal: user reverts to Starter tier, active courses remain accessible until their respective 30-day `expiresAt`, after which playback fails with HTTP 403 while preserving notes, progress, and bookmarks.
    - Dual-Track Isolation: Codex workspace `E:\AI Ideas\Edclipse-Codex-UI` strictly preserved untouched and unread (0 reads, 0 writes).

16. **Phase 2.11 Final Founder Hardening & Verification Pass (PR #38)**:
    - **Early Renewal & Non-Stacking Hardening**:
      * Reconciled early renewal mechanics against DEC-007, DEC-026, DEC-030 and `04_MEMBERSHIP_AND_DURATIONS.md`.
      * Preserved active period credits: early renewal extends duration from `activeSub.expiresAt`, but does not wipe out or reduce the student's active credits on `User`.
      * Precluded premature future credit spending: credits granted for future periods cannot be spent before that period starts (`startedAt > now`).
      * Prevented credit accumulation: repeated early renewals chain chronologically without stacking credits into the active period.
      * Boundary activation: when clock crosses renewal boundary (`now >= nextPeriod.startedAt`), the renewal allowance cleanly replaces the previous balance.
    - **PostgreSQL 16 Battery**: 24 scenarios, **89/89 assertions passed 100% GREEN**.
    - **CodeRabbit Review**: Remediated finding on `fulfillment-service-5-0.ts` (`isSamePlanRenewal` branch guard).
    - **Desktop Vitest & Next.js Build**: 193/193 desktop tests passing; 39/39 static routes generated cleanly.
    - **Production Scheduling Runbook**: Complete operational runbook prepared for Contabo VPS (HTTP cron endpoint and systemd service/timer).
    - **Rule 18 Hold**: Release gates 1–4 remain strictly LOCKED. PR #38 in Draft state awaiting founder authorization.

17. **Phase 3 Final Security & Provider-Compatibility Hardening (Bunny Stream Webhooks, Transcoding Sync & Multilingual Captions)**:
    - **Feature Branch**: `feat/bunny-stream-webhooks-transcoding-phase-3` (Draft PR #39)
    - **Webhook Security & Provider Verification**:
      * Official Bunny Stream contract verified: HMAC-SHA256 signature (`X-BunnyStream-Signature`), Version `v1`, Algorithm `hmac-sha256`, signed with Video Library Read-Only API Key (`BUNNY_STREAM_READ_ONLY_API_KEY`).
      * Unsupported headers eliminated (`X-Bunny-Secret`, `Authorization: Bearer`) and query secret (`?secret=`) fallback completely removed in strict compliance with official Bunny Stream specification (requiring cryptographic HMAC-SHA256 headers exclusively). Zero plaintext secrets accepted.
      * Dedicated 300 req/min rate limit with standard `Retry-After` headers to protect against denial of service during multi-resolution bursts.
      * Strict 64 KB pre-read and post-read body length validation returning HTTP 413 `PAYLOAD_TOO_LARGE`.
      * Cross-library isolation: Foreign library events rejected with HTTP 403 `LIBRARY_MISMATCH`. Database queries strictly constrained by library ID.
    - **Idempotency, Advisory Locking & Anti-Regression**:
      * Transaction-level PostgreSQL advisory locks (`pg_advisory_xact_lock(hashtext(videoGuid))`) and double-checked in-transaction deduplication, completely eliminating race conditions.
      * Monotonic state invariant: videos in `READY` status never regress to `PROCESSING` or `UPLOADING`.
      * Late failure visibility: failures arriving on `READY` videos preserve `READY` playback while recording `lastFailureEvent` in metadata and triggering `BUNNY_STREAM_FAILURE_ON_READY_VIDEO` audit alerts.
    - **Multilingual Caption Security**:
      * WebVTT cues validated and sanitized through `parseAndValidateSubtitle` to strip XSS vectors (`<script>`, inline handlers, `<iframe>`).
      * Direct inline WebVTT streaming (`text/vtt; charset=utf-8`) eliminating HTTP 302 redirects for local attachments.
      * Non-staff access strictly requires published lecture status.
      * Outbound attachment fetches restricted to HTTPS on configured Bunny CDN hostnames with 5-second timeouts and size caps.
    - **Verification Battery**:
      * 43/43 real PostgreSQL 16 assertions passed (`tests/test_real_postgres_phase_3_bunny_webhooks.ts`) with test DB safety guards.
      * 89/89 Phase 2.11 regression assertions passed on real PostgreSQL 16.
      * 27/27 Starter concurrency regression assertions passed on real PostgreSQL 16.
      * 193/193 desktop Vitest tests passed.
      * Next.js build: 39/39 routes compiled cleanly; 0 TypeScript errors.
      * CodeRabbit review: 0 Critical, 0 Major, 0 unresolved Minor findings.
    - **Rule 18 Hold**: Release gates 1–4 remain strictly LOCKED. Draft PR #39 remains in Draft state.
