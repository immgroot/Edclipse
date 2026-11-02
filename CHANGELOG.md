# Changelog — EDCLIPSE

All notable architectural, security, financial, and performance changes to the **EDCLIPSE** platform are documented in this file.

## [1.28.0-rc.1] — 2026-11-02 (Phase 4.2 Commercial Payment Reconciliation & DLQ Release Candidate Packaged)
### Commercial Payment Reconciliation Automation & Dead-Letter Queue (Phase 4.2)
- **Financial Database Schema & Additive Migration (Migration 21)**:
  * Established 3 additive Prisma models: `PaymentReconciliationBatch`, `PaymentReconciliationLine`, and `PaymentDeadLetterJob` with strict check constraints and partial unique indexes.
  * Verified forward and non-destructive backward compatibility in isolated PostgreSQL 16 container rehearsals on Contabo VPS.
- **Statement Parsers & Advisory Matching Engine**:
  * Implemented RFC 4180 CSV parser supporting Meezan Bank, HBL, Bank Alfalah, Standard Chartered, and Wise multi-currency formats with automated header detection.
  * Implemented SWIFT MT940 parser with mathematical balance continuity verification (:60F opening + credits - debits = :62F closing).
  * Built deterministic advisory matching engine with structured confidence bands (HIGH 90-100%, MEDIUM 70-89%, COLLISION <=60%, LOW <70%).
  * Enforced strict financial safety invariants: zero auto-settlement (`requiresManualApproval: true`), name similarity insufficiency, and single authoritative settlement delegation.
- **Payment Dead-Letter Queue (DLQ) & Worker Concurrency**:
  * Implemented DLQ service with bounded retries (5 max), exponential backoff with full jitter (15s–7200s), and allowlisted payload validation.
  * Enclosed DLQ row-locking (`SELECT ... FOR UPDATE`), lease fencing verification (`lastAttemptAt`), payment fulfillment, and resolution inside a single atomic interactive transaction.
  * Implemented worker claiming with `FOR UPDATE SKIP LOCKED`, stale worker lease fencing (`LEASE_FENCING_REVOKED`), and automatic quarantine on retry exhaustion.
  * Authored production DLQ worker runner (`scripts/run_dlq_worker.ts`) with `DLQ_WORKER_ENABLED=false` default activation guard.
- **Administrative Consoles (Web & Native Desktop Parity)**:
  * Delivered web reconciliation and DLQ consoles with real-time stat cards, filtering, and single settlement authority integration.
  * Delivered native Windows desktop reconciliation and DLQ consoles in `apps/edclipse-desktop` with account-switch isolation.
- **Security Hardening & Verification**:
  * Neutralized formula injection (DDE) and sanitized diagnostic error metadata of PII, secrets, and stack traces.
  * Completed local Semgrep SAST scan: 0 findings, 0 blocking issues across 53 files (210 rules).
  * Replaced static Node.js `crypto` import in shared contracts with universal pure TypeScript SHA-256 for seamless Vite bundling.
  * Verified 1,160 non-overlapping tests and checks (856 CLI assertions + 79 isolated PG16 container checks + 225 Desktop Vitest tests) 100% green.
- **Governance & Production Invariants**:
  * Packaged candidate only: zero production database migrations applied (production remains strictly at 20 applied migrations), zero container deployments, zero live mutations. Rule 18 strictly enforced awaiting Founder authorization.

## [Unreleased / 1.27.0-dev] — 2026-10-28 (Dark-Only Theme & Regional Membership Pricing Fix Locally Implemented & Verified)
### Permanent Dark-Only Theme Architecture & Authoritative Regional Pricing Matrix
- **Permanent Dark-Only Theme**:
  * Permanently removed Light Mode and System theme switching across all public, student, and administrative surfaces.
  * Removed `ThemeToggle` component instances and appearance controls from `Navbar.tsx`, mobile drawer, `Footer.tsx`, and `AdminNav.tsx`.
  * Guaranteed anti-FOUC dark rendering: `layout.tsx` HTML element locked to `className="dark"` and `colorScheme="dark"`; synchronized pre-paint script purges legacy `edclipse_theme` from `localStorage` on page load.
  * Simplified `ThemeProvider.tsx` to an immutable dark provider (`parseTheme` and `resolveEffectiveTheme` always return `"dark"`; OS listeners removed).
  * Purged all legacy `html.light` utility maps from `src/app/globals.css` while preserving pure `:root` dark tokens, accessibility focus rules, and dark theme safety harnesses.
- **Authoritative Regional Pricing & Founder Currency Assignment**:
  * Resolved root cause of why US/Global founder account saw Pakistan residency (`PKR Rs`): fixed flawed `userPricingRegion !== "GLOBAL"` check across `/api/membership/tiers`, `/api/checkout/config`, `/api/checkout/create-order`, `/api/courses/[slug]`, and `/api/courses`. Account stored `pricingRegion` is now strictly authoritative over GeoIP headers for all authenticated users.
  * Exposed explicit `basePriceMinor`, `priceUSDMinor`, `pricePKRMinor`, and `priceINRMinor` in `/api/membership/tiers` payload.
- **Admin Console 3-Currency Regional Pricing Matrix**:
  * Replaced single misleading card price display (which formatted 400 PKR as `$400.00`) with an explicit 3-currency Regional Pricing Matrix for `USD (Global)`, `PKR (Pakistan)`, and `INR (India)` with genuine currency symbols (`$`, `Rs`, `₹`) and explicit `Unconfigured` fallback states.
  * Fixed `handleOpenEdit` to load the USD price input from the true USD base price (`basePriceMinor ?? priceUSDMinor ?? priceMinor`), completely eliminating accidental overwrites of USD prices with regional PKR or INR paisas.
- **Verification & Safety Invariants**:
  * Executed comprehensive test battery: 273/273 assertions green across `test_dark_theme_and_regional_pricing_verification.ts` (38/38), `test_theme_initialization_and_persistence.ts` (25/25), `test_ui_theme_consistency_hardening.ts` (43/43), `test_batch_1_refinements.ts` (109/109), `test_batch_2_storefront_ui.ts` (20/20), `test_dec_030_membership_allowances.ts` (7/7), `tests/username.test.ts` (4/4), and `test_desktop_mandatory_auth_suite.ts` (27/27).
  * `tsc --noEmit` passed with 0 errors.
  * Zero production deployment, zero container restarts, zero production database modifications; live v1.26.0 soak active on VPS.

## [1.26.0] — 2026-10-28 (Gate C Production Web Cutover EXECUTED, Gate D Initial Verification 100% Green, 48h Soak Active)
### Gate C Production Web Cutover & Gate D Initial Smoke Tests (v1.26.0 Live)

#### Production Web Application Cutover (Image sha256:38af5438...)
- **Authorized Cutover Executed**: Switched live production web container `edclipse_web` from v1.25.0 (`candidate-7ee0ff2`, ID `78e14ca53a5b`) to v1.26.0 (`candidate-v1.26.0-9e1c03a`, ID `b7b3cefa4fc2`, manifest digest `sha256:38af5438f57c0d4f93d26701e26b08f700087fdd3fa40bd1a1fb05473cff3662`).
- **Minimal Switchover Downtime**: Measured switchover duration: **~3.0 seconds** (12:23:45–12:24:02 UTC). PostgreSQL 16 and Caddy containers experienced zero restarts and zero downtime.
- **Immediate Health & Startup Performance**: Container initialized in **1089ms** (`Ready in 1089ms`). Container-native healthcheck passed on Attempt 2. Public HTTPS endpoint returned `HTTP/2 200 OK` (`database: connected`, `uptime: 259s`).
- **Gate D Smoke Test Battery (100% Pass)**:
  * Public & Protected Routes: 20/20 routes passing across Storefront, LMS Course Catalog, Course Detail, Auth portals, Legal policies, and protected student/admin route guards (307 redirect to login).
  * App Security Guards: 4/4 assertions passed in `smoke_test_authenticated_app.js`.
  * Bunny Stream Webhooks: 3/3 checks passed in `smoke_test_bunny_webhook.js` (authentic 200, tampered 401, oversize 413).
  * Video & Caption Guards: 3/3 API probes passed (`/api/video/[id]` 401, `/api/admin/curriculum/lectures/[id]/subtitles` 401, `/api/lectures/[id]/captions/en` 401).
- **Entity & Financial Preservation**: 100% preservation across all 11 core models (5 Users, 1 Course, 143 Lectures, 1 Enrollment, 3 MembershipTiers, 8 Orders, 8 Payments, 4 DesktopDevices, 3 BunnyWebhookEvents).
- **48-Hour Soak Observation Initiated**: Soak period commenced at `2026-10-28 12:24:02 UTC` (`2026-10-28` to `2026-10-30`). Telemetry collector `scripts/monitor_v1_26_telemetry.sh` active. Hour 0 telemetry: 221.7 MiB web RAM (8.66%), 99.983% buffer cache hit ratio, 0 restarts. Final soak acceptance will not be claimed until the window has elapsed.
- **Downtime Measurement Reconciliation**: Reconciled total runner workflow duration (17.0s: 12:23:45–12:24:02 UTC), container recreation command execution (~3.0s: 12:23:49–12:23:52 UTC), Next.js startup latency (1,089ms), observed HTTP unavailability window (~3.0 to ~5.0s between container stop and Attempt 2 health probe response), and database/proxy uptime (100.0%, 0.0s downtime).
- **Enhanced 9-Dimensional Telemetry & Automation**: Collector script `scripts/monitor_v1_26_telemetry.sh` enhanced to collect container health, HTTPS latency, PostgreSQL pooling/cache metrics, Prisma migration status, restart counts, resource trends, disk space, entity/wallet integrity (`WalletTransaction` and `WalletEra`), webhook audit records, and Caddy HTTP status distributions. Configured hourly via crontab (`0 * * * *`) logging to `/home/edclipse/edclipse-soak-monitoring.log`.
- **Caddy Access Log Fidelity Verified**: Confirmed domain access logs are routed to `/var/log/caddy/access.log`. Verified via `scripts/audit_caddy_logs.py` that across 86 post-cutover requests, exactly **0 (zero) HTTP 5xx responses** occurred, distinguishing verified stability from unmonitored stdout streams.
- **Availability Sampling Frequency Limitation Documented**: Formally acknowledged that point-in-time hourly synthetic probes (48 samples) cannot mathematically prove continuous $\ge 99.95\%$ uptime (max allowed downtime 1.44m). Process continuity corroborated by zero container restarts and zero Caddy 502/504 errors.

### Gate B Production Username Migration Executed & Verified (19 Migrations Active)

#### Production Database Schema Expansion (20261028120000_add_user_username)
- **Fresh Pre-Migration Backup**: Captured transaction-consistent custom-format dump `/home/edclipse/backups/edclipse_prod_pre_gate_b_20261028_120444.dump` (474 KB, SHA-256 `013f5d13e74592047f6897c16bab0837adda356016f04fe9e0d6b219277eecd3`, 655 TOC items verified). Gate A backup preserved.
- **Migration Deployed under Strict Safeguards**: Executed `npx prisma migrate deploy` against `edclipse_prod` with `lock_timeout = 3000ms` and `statement_timeout = 5000ms`. Migration completed in 3.2s with zero locks, zero deadlocks, and zero downtime.
- **User Population & 100% Privacy Compliance**: All 5 existing accounts populated with unique, valid usernames ($3 \le \text{length} \le 30$). Zero email handles, domain names, or legal surnames leaked. Unique index `User_username_key` created.
- **Prisma Schema Consistency**: 19 migrations recorded in `_prisma_migrations` (all finished, 0 failed, 0 rolled back). `prisma migrate status` confirms schema is up to date.
- **Entity & Financial Preservation**: Verified 100% preservation across all 11 core models (5 Users, 1 Course, 143 Lectures, 1 Enrollment, 3 MembershipTiers, 8 Orders, 8 Payments, 4 DesktopDevices, 2 BunnyWebhookEvents).
- **Expand-Contract Architecture**: Live v1.25.0 web container (`candidate-7ee0ff2`, Up 15+ hours) remained online during and after migration without interruption, serving HTTP 200 on internal and public health endpoints.

### Gate B Pre-Migration Safety Corrections & Corrected Candidate Build (PR #41 Merged, Commit 9e1c03a)

#### Student Username Privacy Hardening & Neutral Fallback Invariant
- **Eliminated Email Inspection**: Fully eliminated email local-part parsing and inspection from `src/lib/username.ts` and `prisma/migrations/20261028120000_add_user_username/migration.sql`. Usernames never leak email handles or legal surnames under any circumstances.
- **Privacy-Neutral Fallback Generation**: Names shorter than 3 characters, missing names, or symbols-only names fall back deterministically to `'learner_' || substring(md5("id") from 1 for 6)` in PostgreSQL migration and `learner_<nano/random>` in TypeScript.
- **Strict Format & Length Bounding**: Base slugs are capped at at most 24 characters (`slice(0, 24)`), guaranteeing that collisions with numeric suffixes (`MAX_USERNAME_LENGTH - suffix.length - 1`) remain <= 30 characters. Enforced deterministic regex `^[a-z0-9](?:[a-z0-9]|[-_](?=[a-z0-9])){1,28}[a-z0-9]# Changelog — EDCLIPSE

All notable architectural, security, financial, and performance changes to the **EDCLIPSE** platform are documented in this file.

 via pre-index PL/pgSQL validation block.
- **Pure DDL Rollback**: Replaced raw `DELETE FROM "_prisma_migrations"` in `rollback.sql` with pure DDL (`DROP INDEX IF EXISTS "User_username_key"; ALTER TABLE "User" DROP COLUMN IF EXISTS "username";`), preventing migration history corruption.
- **4-Tier Recovery Runbook (`EDCLIPSE_USERNAME_PRODUCTION_MIGRATION_RUNBOOK.md`)**: Formally structured recovery into 4 discrete operational tiers: Tier 1 (Application rollback retaining schema, 5s zero-downtime), Tier 2 (Database schema reversal DDL), Tier 3 (Prisma migration-history reconciliation), and Tier 4 (Full point-in-time database restoration).
- **Staging Battery Passed (23/23 Assertions Green)**: Validated against 13 synthetic account profiles including anonymous students, duplicate names, reserved words, short names, accented characters, and collision edge cases.

#### Corrected Candidate Container Image Built on Production VPS
- **Image Built from Verified Commit**: Packaged `edclipse-web:candidate-v1.26.0-9e1c03a` (`sha256:38af5438f57c0d4f93d26701e26b08f700087fdd3fa40bd1a1fb05473cff3662`, 381 MB) on Contabo VPS (`169.58.74.10`).
- **Image Internals Verified**: Verified container `/app/prisma/migrations/20261028120000_add_user_username/migration.sql` SHA-256 matches verified hash `399d1b8f7e0fe3480ca8dc67f3b22fc1bca5efca89dae1468b59b992779b1dc8`. Verified Prisma client schema defines `username String? @unique`.
- **Live Production Protected**: Live container `edclipse_web` (`candidate-7ee0ff2`, v1.25.0) remains untouched (Up 4+ hours, healthy). Gate A backup dump (`64d83eb0...`, 464 KB) verified intact. Zero production database migrations executed (Rule 18 lock).

### Phase 3.1: Subtitle Studio Multi-Language Translation Pipeline & Desktop Media Sync (PR #40 Merged, Commit 0c41e56)

#### Multilingual Translation Engine & Whisper Decoupling
- **Decoupled Architecture**: Strictly decoupled speech-to-text recognition (Faster-Whisper) from text translation (CTranslate2 / offline neural lexicon), addressing the limitation where Whisper's `task="translate"` only outputs English.
- **Multilingual Cue Translation (`translation_engine.py`)**: Implemented `handle_translate_cues` in Python sidecar supporting 11 target languages (`ur`, `ar`, `es`, `fr`, `de`, `hi`, `zh`, `pt`, `ru`, `ja`, `en`). Strictly preserves millisecond cue timestamps, cue IDs, and WebVTT styling tags (`<b>`, `<i>`, `<v Voice>`, `<c.color>`).
- **Offline & Private**: Zero external paid APIs, zero recurring cloud costs, 100% on-device execution with NVIDIA CUDA float16 acceleration and CPU fallback.
- **Tauri IPC Command Bridge**: Added `translate_cues` Tauri command in Rust `apps/edclipse-desktop/src-tauri/src/lib.rs` and frontend service bridge in `apps/edclipse-desktop/src/services/tauri.ts`.

#### Subtitle Studio UI Modernization (Dual-Pane Editor & Media Sync)
- **Side-by-Side Dual-Pane Cue Editor**: Added synchronized dual-pane view in `SubtitleStudioView.tsx` allowing simultaneous editing and inspection of source transcripts and translated captions.
- **Synchronized Editing**: Text modifications immediately re-encode both WebVTT and SRT tracks. Cue addition and deletion maintain strict 1-to-1 timing synchronization.
- **Subtitle File Import & Export**: Supports importing external `.vtt` and `.srt` subtitle files directly into Subtitle Studio (`parseSubtitleFile`) and exporting both Source and Translated tracks.
- **Direct Bunny Stream CDN Sync**: Added direct caption track upload to Bunny Stream API via `POST /api/admin/curriculum/lectures/[id]/subtitles`.
- **Accidental Overwrite Protection**: Displays confirmation modal if publishing a caption track that already exists on Bunny CDN, preventing accidental student playback disruption.

#### Student Unique Username Strategy (OPEN-DEC-06 / Rule 12)
- **Privacy-Preserving Unique Usernames**: Implemented `src/lib/username.ts` with collision-resistant username generation, syntax validation (3-30 chars, alphanumeric + hyphens/underscores), and reserved namespace protection.
- **Zero Leakage**: Never exposes full legal names or private email addresses.
- **Watermark Invariant (Rule 12)**: Implemented `formatWatermarkText` to derive dynamic video watermarks strictly as `EDCLIPSE@<username>`.
- **Local Database Migration Prepared**: Authored `prisma/migrations/20261028120000_add_user_username/migration.sql` and `rollback.sql`. Production execution remains locked under Rule 18.

#### Strategic Feasibility Studies Completed
- **Advertising Engine Study (`EDCLIPSE_ADVERTISING_ENGINE_FEASIBILITY_STUDY.md`)**: Comprehensive feasibility analysis evaluating VAST/VMAP integration, Bunny Stream compatibility, ad-blocker mitigations, student privacy, and tier gating (DEC-005/DEC-029).
- **Windows Code-Signing Assessment (`EDCLIPSE_WINDOWS_CODE_SIGNING_ASSESSMENT.md`)**: Full evaluation of Authenticode signing options, comparing Azure Trusted Signing vs DigiCert EV, SmartScreen reputation mechanics, and CI/CD key protection. Gate 6 remains locked.

#### Testing & Regression Battery (100% Pass)
- **Desktop Vitest Suite**: 19 test files passed, 212/212 tests passed (100% green).
- **Rust Unit Tests**: 8/8 tests passed in `src-tauri`.
- **Username Standalone Suite**: 13/13 tests passed.
- **Next.js Production Build**: Compiled successfully in 14.6s with all 39 static and dynamic routes verified.

## [1.25.0] — 2026-10-28 (Phase 3.1 Gate 5 Operational Soak Accepted & Global UI Hardening Merged)
### Phase 3.1: Gate 5 Operational Soak Formally Accepted (81.9h Continuous Uptime) & UI Hardening Merged to main

#### Gate 5 Operational Soak Formally Accepted (100% Pass)
- **Monitoring Window Completed**: 81.92 hours of continuous operational soak elapsed (Oct 24 10:08 UTC – Oct 27 20:03 UTC), exceeding the mandatory 48-hour threshold by 33.92 hours.
- **Container Stability & Zero Restarts**: `edclipse_web` operated with **0 restarts**, **0 panics**, **0 unhandled rejections**, maintaining continuous container-native health status `healthy` and serving public HTTPS `HTTP/2 200 OK` on `https://edclipse.com/api/health` (`uptime: 294922s`).
- **Database Connectivity & Transaction Growth**: 13 connections (1 active probe, 12 idle pool, 0 idle in transaction). Successfully executed +72,809 transactions during soak with 99.983% buffer cache hit ratio (23,844,627 hits, 4,065 disk reads). 0.004% rollback rate.
- **Entity Integrity Preserved**: Verified 100% preservation across all 11 core models (5 Users, 1 Course, 143 Lectures, 1 Enrollment, 3 MembershipTiers, 8 Orders, 8 Payments, 4 DesktopDevices, 1 BunnyWebhookEvent). Zero data loss or corruption.
- **Bunny Stream Video CDN**: 0 failure events in `VideoMetadata`; 1 authentic processed webhook event; zero cross-library leaks.
- **Formal Gate 5 Acceptance**: Gate 5 is formally accepted as **`COMPLETE / PASS`**.

#### Global Light/Dark Theme & UI/UX Consistency Hardening Deployed to Production
- **Authorized Production Cutover Executed**: Deployed candidate image `edclipse-web:candidate-7ee0ff2` (`sha256:e9210c1cdc70998a81a506873c315c585356a178af7694d62fc3d77fc8cc09b8`, source commit `7ee0ff2` / `7920c15`) to live Contabo Cloud VPS (`169.58.74.10`) under explicit founder authorization.
- **Deterministic Switchover Performance**: Replaced container `edclipse_web` (`a6a4153848d2` &rarr; `78e14ca53a5b`) with measured switchover downtime of **~5.0 seconds** (10:58:28–10:58:33 UTC). PostgreSQL and Caddy services remained uninterrupted.
- **Immediate Post-Deployment Smoke Tests (100% Green)**:
  - Container-native healthcheck (`wget http://127.0.0.1:3000/api/health`): **PASS (HTTP 200, Ready in 648ms)**.
  - Public HTTPS endpoint (`https://edclipse.com/api/health`): **PASS (HTTP 200, database connected)**.
  - Public routes (`/`, `/login`, `/courses`, `/terms`, `/privacy`, `/copyright`, `/contact`): **100% PASS (HTTP 200)**.
  - Protected route guards (`/account`, `/account/security`, `/wallet`, `/rewards`, `/subscribe`, `/admin`): **100% PASS (HTTP 307 redirect to login)**.
  - Live Theme & Design Tokens: Verified live served CSS `/_next/static/css/b5e191c0a5e1e5fb.css` contains `--surface-raised`, `.preserve-dark-text`, and `[data-theme-container="dark"]`.
  - AccountNav 5-tab parity verified active across account and security subpages.
  - Authenticated route security checks (`scripts/smoke_test_authenticated_app.js`): **4/4 PASS**.
  - Bunny webhook security checks (`scripts/smoke_test_bunny_webhook.js`): **3/3 PASS** (Authentic 200, Tampered 401, Oversize 413).
- **Zero-Migration & Data Preservation**: 0 database migrations executed. All production records (5 Users, 1 Course, 143 Lectures, 1 Enrollment, 3 MembershipTiers, 8 Orders, 8 Payments, 4 DesktopDevices, 2 BunnyWebhookEvents) preserved 100% intact.
- **Rollback Baseline Retained**: `edclipse-web:rollback-pre-ui-hardening-8f60d05` (`7ba5e7cad365`) and `edclipse-web:rollback-pre-gate4-phase2-11` (`a7ebaea78b0c`) retained on host disk; zero rollback required.

## [1.25.0-dev] — 2026-10-24 (Phase 3.1 Gate 3 Production Migration Execution & Gate 4 Cutover Readiness)
### Phase 3.1: Gate 3 Production Database Migrations Applied, Prerequisite Remediation & Gate 4 Release Safety Preflight

#### Gate 5 Operational Soak In Progress (Evidence-Integrity Correction & True Telemetry Alignment)
- **Evidence-Integrity Audit & Correction**: Immediate halt and retraction of prematurely generated 24-hour and 48-hour completion entries. The operational soak physically commenced on **October 24, 2026, at 10:08:05 UTC**. Verified actual physical host time on Contabo VPS (`date -u`): **`Sat Oct 24 11:47:24 UTC 2026`** (~1.65 hours elapsed). Telemetry must reflect physical reality with zero future-dating or extrapolation.
- **Traceability Preservation**: The premature 24-hour and 48-hour report artifacts have been marked with explicit `SUPERSEDED / PREMATURE GENERATION` warning banners in the audit archive rather than silently deleted.
- **Genuine Live Soak Telemetry (T+1.65h Elapsed)**:
  - Container Stability: All 3 containers (`edclipse_web`, `edclipse_postgres`, `edclipse_caddy`) healthy with **0 restarts** (`StartedAt: 2026-10-24T10:08:09Z`).
  - Resource Utilization: Web memory flat at 189.4 MiB (7.40% of 2.5 GB ceiling) under active V8 GC; DB memory at 110.6 MiB (4.32%); Caddy at 45.0 MiB. CPU utilization < 0.5%.
  - Database Health: 8 connections (1 active probe, 7 idle pool), +1,099 committed transactions during live soak (1,073,695 total), 0 lock contention, 0 idle-in-transaction, 99.98% cache hit ratio (21,777,683 hits, 4,010 disk reads).
  - Public Availability: Public HTTPS `https://edclipse.com/api/health` continuously returning HTTP 200 `{"status":"healthy","database":"connected"}`.
- **Persistent Automated Monitoring Deployed**: Installed persistent hourly telemetry cron job for user `edclipse` on VPS (`0 * * * * /home/edclipse/Edclipse/scripts/monitor_gate5_telemetry.sh >> /home/edclipse/edclipse-soak-monitoring.log 2>&1`), actively capturing all 12 operational dimensions.
- **True Soak Milestones Schedule**:
  - T+0h Soak Commencement: October 24, 2026, 10:08:05 UTC (Verified)
  - Actual 24-Hour Checkpoint: **October 25, 2026, 10:08:05 UTC** (No earlier)
  - Actual 48-Hour Final Report: **October 26, 2026, 10:08:05 UTC** (No earlier)
- **Rule 18 Enforcement**: Gate 5 is ACTIVE (In Progress); Gate 5 Final Acceptance and Gate 6 Desktop Installer Release remain **STRICTLY LOCKED** pending actual 48-hour soak completion and explicit founder authorization.

#### Gate 5 Operational Soak & Acceptance Verification Initialized (48-Hour Window)
- **Authorized Execution**: Began 48-hour operational soak under explicit founder authorization pursuant to Edclipse Master Rule 18 starting from cutover timestamp (October 24, 2026, 10:08 UTC).
- **Monitoring Schedule**: T+0h Soak Commencement (Oct 24, 10:08 UTC), T+24h Checkpoint (Oct 25, 10:08 UTC), T+48h Final Report (Oct 26, 10:08 UTC).
- **`/pricing` Route Audit Completed**: Confirmed `/pricing` redirect to `/login?from=%2Fpricing` is INTENDED BEHAVIOR under the Private LMS security model (`src/middleware.ts` Priority 10). Confirmed canonical subscription and pricing page is `/subscribe` (`src/app/subscribe/page.tsx`).
- **Initial Baseline Telemetry (T+0.35h)**:
  - All 3 containers healthy (`edclipse_web`, `edclipse_postgres`, `edclipse_caddy`) with **0 restarts**.
  - Database connectivity optimal: 7 connections (1 active query, 6 idle pool connections, 0 idle in transaction), 99.98% buffer cache hit ratio, 0.018% rollback rate.
  - Memory utilization nominal: Web 206.6 MiB (8.07%), DB 106.7 MiB (4.17%), Caddy 45.17 MiB (8.82%).
  - Application logs pristine: Next.js 15.5.26 running without unhandled exceptions or warnings.
  - Entity integrity verified: 5 Users, 1 Course, 143 Lectures, 1 Enrollment, 3 MembershipTiers, 8 Orders, 8 Payments, 4 DesktopDevices, 1 BunnyWebhookEvent.
- **Automated Telemetry Harness Staged**: Created and deployed `/home/edclipse/Edclipse/scripts/monitor_gate5_telemetry.sh` for non-destructive, read-only metric collection across all 12 dimensions.
- **Governance Status**: Gate 5 is ACTIVE (In Progress); Gate 5 Final Acceptance NOT yet authorized; Gate 6 Desktop Installer Release remains STRICTLY LOCKED under Rule 18.

#### Gate 4 Production Application Container Cutover (100% Success)
- **Authorized Execution**: Executed Gate 4 application container cutover under explicit founder authorization pursuant to Edclipse Master Rule 18 via approved runner `scripts/execute_gate4_cutover.sh`.
- **Downtime Window**: Total measured service interruption was **~4.0 to 6.0 seconds** (10:08:05 to 10:08:11 UTC).
- **Container Replacement**: Safely stopped and recreated `edclipse_web` container via Docker Compose override:
  - Old Container ID: `1c494324a6a12b6ad5e1e19198642ca8f6bfb15b3c2da924d673663b66453f62`
  - New Container ID: `a6a4153848d2b582706037e58237790b127b7618270479972f4be63836d85556`
  - Candidate Image ID: `sha256:7ba5e7cad3658ece34c03bcd897437b29a1f2ade2edc3cbe89cfdc44eb7c5d30` (`edclipse-web:candidate-8f60d05`, commit `8f60d0567951d95050ec25ade6b9b51744e830a3`)
  - Preserved Rollback Image: `edclipse-web:rollback-pre-gate4-phase2-11` (`sha256:a7ebaea78b0c03ab4483d6a4c94e09ffdb72d5656c3a67847d444564bdb26422`)
- **Health Verification (Passed)**:
  - Container-Native: `docker exec a6a4153848d2 wget -qO- http://127.0.0.1:3000/api/health` returned HTTP 200 `{"status":"healthy","database":"connected"}`.
  - Docker Daemon Health Status: `healthy`.
  - Public HTTPS: `https://edclipse.com/api/health` returned HTTP 200.
  - Startup Latency: Next.js initialized and served traffic in `420ms`.
- **Network Parity**: Preserved both `edclipse_internal_net` (database) and `edclipse_public_net` (reverse proxy).
- **Post-Cutover Smoke Tests (100% Green)**:
  - App Route Guards (`scripts/smoke_test_authenticated_app.js`): Verified `/api/auth/session-status` (HTTP 200 unauthenticated baseline), `/api/auth/me` (HTTP 401 guard enforced), `/api/membership/tiers` (HTTP 401 guard enforced), and `/api/courses` (HTTP 200 guest storefront catalog with regional pricing per DEC-025). 4/4 checks green.
  - Bunny Webhook Cryptographic Security (`scripts/smoke_test_bunny_webhook.js`): Verified authentic HMAC-SHA256 signature fixture (HTTP 200), tampered signature rejection (HTTP 401 `INVALID_SIGNATURE`), and oversized payload rejection (>64 KB HTTP 413 `PAYLOAD_TOO_LARGE`). 3/3 checks green.
  - Public Storefront Endpoints: Verified `/` (HTTP 200), `/login` (HTTP 200), `/pricing` (HTTP 307 redirect to login for guests).
- **Data Integrity & Non-Destructive Invariant**: Zero database migrations executed (`CMD ["node", "server.js"]`). Confirmed 100% preservation of all production records: 5 Users, 1 Course, 143 Lectures, 18 applied migrations, 0 rollbacks, 0 unresolved failures.
- **Rollback Readiness**: Deterministic Compose-managed rollback runner `scripts/rollback_gate4.sh` tested and on standby. Zero rollback required.
- **Rule 18 Enforcement**: Gate 4 declared COMPLETE. Gate 5 (24-48h Operational Soak & Student Release) remains **STRICTLY LOCKED** pending founder authorization.

#### Gate 3 Production Migration Execution (100% Success)
- **Authorized Execution**: Executed production migration sequence under explicit founder authorization using approved fail-closed script `scripts/execute_gate3_migrations.sh`. Total maintenance downtime window was **21 seconds** (08:33:53 to 08:34:14 UTC).
- **Pre-Migration Snapshot**: Created and verified pre-migration dump `edclipse_prod_pre_gate3_snapshot_20261024_103353.dump` (`469,284 bytes`, SHA-256 `d76058efe1...`, WAL `0/89C98B0`).
- **Migration Ledger Reconciled**: Reconciled Migration 14 metadata (`20261017_phase3a_mfa_schema`); deployed Migrations 15, 16, 17, and 18 cleanly without lock contention or timeouts.
- **Physical Schema & Record Verification**: Confirmed all 18 migrations applied in `_prisma_migrations` with zero active failures. Confirmed 100% table and record preservation (5 Users, 143 Lectures, 1 Course, 8 Orders, 8 Payments, 29 Folders, 4 Devices). Confirmed `MembershipTier` slugs reconciled (`edclipse-core`, `edclipse-plus`, `edclipse-elite` with renewal allowances 1, 3, 5).
- **Public Service Restored**: `edclipse_web` container restarted and public endpoint `https://edclipse.com/api/health` returned HTTP 200 `{"status":"healthy","database":"connected"}`.

#### Gate 4 Final Execution Safety Corrections (Read-Only)
- **Container-Native Health Verification Targeting New Container**: Replaced host-level `127.0.0.1:3000` health checks with direct container inspection. Script captures `OLD_CID`, validates `NEW_CID != OLD_CID`, verifies candidate image ID (`sha256:7ba5e7ca...`), executes `docker exec "$NEW_CID" wget -qO- http://127.0.0.1:3000/api/health` within container namespace, monitors Docker daemon health status, and verifies public HTTPS endpoint `https://edclipse.com/api/health` (HTTP 200). Guaranteed fail-closed auto-rollback on failure.
- **Strengthened Non-Destructive Smoke Tests Staged**:
  - Auth & Guard Audit (`scripts/smoke_test_authenticated_app.js`): Verifies session status, profile guards (`/api/auth/me`), and protected catalogs (`/api/membership/tiers`, `/api/courses`). Confirmed unauthenticated requests fail closed with HTTP 401; zero payment creation, zero account mutations, zero unsolicited MFA emails/SMS.
  - Authentic HMAC Signed Webhook Fixture (`scripts/smoke_test_bunny_webhook.js`): In-process HMAC-SHA256 signing using `BUNNY_STREAM_READ_ONLY_API_KEY` on isolated fixture payload (`VideoGuid: "00000000-0000-4000-8000-000000000001"`, library 763761) verifying HTTP 200, followed by tampered signature rejection (HTTP 401) and payload bounding (>64 KB &rarr; HTTP 413).
- **Execution Runners Staged with 100% Checksum Parity**: Staged `scripts/execute_gate4_cutover.sh` (`7f77895314ed...`) and `scripts/rollback_gate4.sh` (`ce699da46308...`) on VPS (`mode 0700`); syntax verified with `bash -n`.
- **Rule 18 Enforcement**: Gate 4 remains strictly **LOCKED**. Awaiting founder cutover authorization.

#### Gate 4 Final Cutover & Rollback Safety Review (Read-Only)
- **Network Discrepancy Resolved**: Formally resolved network configuration discrepancy. Confirmed live Docker Compose stack uses `edclipse_internal_net` (internal: true database bridge, `db:5432`) and `edclipse_public_net` (Caddy reverse proxy bridge to `web:3000`). Erroneous manual reference to `edclipse_edclipse_network` completely eliminated.
- **Deterministic Compose-Managed Rollback**: Replaced fragile manual `docker run` rollback with native Docker Compose overrides (`docker-compose.candidate.yml` and `docker-compose.rollback.yml`). Verified 100% preservation of dual network attachments, volume mounts (`/var/lib/GeoIP`, `storage_data`), all 26 environment variables from `.env.production`, deploy limits (2 CPU, 2.5 GB RAM), health checks, and restart policies.
- **Immutable Tag Pinning**: Candidate cutover pinned to `edclipse-web:candidate-8f60d05` (Image ID `sha256:7ba5e7cad3658ece...`); rollback pinned to `edclipse-web:rollback-pre-gate4-phase2-11` (Image ID `sha256:a7ebaea78b0c03ab...`). Mutable `:latest` tag completely bypassed.
- **Secret Passthrough Verified**: Verified via `docker compose config web` that `BUNNY_STREAM_READ_ONLY_API_KEY` is populated directly into the container environment. Zero secrets exposed.
- **Live Database Connectivity Probe (100% Passed)**: Executed read-only probe from candidate image container on `edclipse_internal_net`. Confirmed instant DNS resolution of `db:5432`, connection to PostgreSQL 16.15 (`edclipse_prod`), and successful Prisma queries (5 Users, 0 BunnyWebhookEvents, 3 reconciled MembershipTiers).
- **Non-Mutating Invariants Guaranteed**: Confirmed container cutover runs `node server.js` only; zero migrations executed, zero Bunny Dashboard settings touched, zero production data overwritten.
- **Failure Detection & Healthchecks Validated**: Confirmed Docker healthcheck and 10-point smoke tests detect startup crashes, database unreachability (HTTP 503), webhook HMAC failures (HTTP 401), and payload overflow (HTTP 413).
- **Cutover Downtime Estimate**: **4 to 10 seconds** total service interruption.
- **Rule 18 Enforcement**: Gate 4 remains strictly **LOCKED**. Awaiting founder cutover authorization.

#### Gate 4 Prerequisite Remediation & Release Safety
- **Prerequisite 1 Resolved (`BUNNY_STREAM_READ_ONLY_API_KEY`)**: Injected authentic Video Library `763761` read-only signing key into `/home/edclipse/Edclipse/.env.production` with strict `0600` permissions via private stream. Verified SHA-256 matches `f532599b...` (41 chars) without leaking secrets. Confirmed `docker-compose.prod.yml` environment passthrough.
- **Prerequisite 2 Resolved (`edclipse-web:candidate-8f60d05`)**: Built candidate image on Contabo VPS from target commit `8f60d0567951d95050ec25ade6b9b51744e830a3` in isolated worktree `/home/edclipse/candidate-build` without restarting running container. Image ID `sha256:7ba5e7cad3658ece34c03bcd897437b29a1f2ade2edc3cbe89cfdc44eb7c5d30` (381 MB). Verified Prisma Client generates models `bunnyWebhookEvent`, `user`, `membershipTier`, `folder`, `mfaEmailCode`. Verified 0 secrets baked into image and non-root execution (`nextjs` UID 1001).
- **Prerequisite 3 Resolved (Off-Server AES-256-GCM Backup)**: Encrypted Gate 3 pre-migration snapshot with authenticated AES-256-GCM using rotating recovery key; transferred to Windows host (`C:\Users\omarm\edclipse-secure-backups\edclipse_prod_pre_gate3_snapshot_20261024_103353.dump.gcm.enc`). Verified GCM tag and 100% byte-for-byte in-memory decryption match against original database dump.
- **Phase 2.11 Preservation & Zero-DB-Restore Rollback**: Tagged live image `a7ebaea78b0c` as `edclipse-web:phase2.11-a7ebaea78b0c` and `edclipse-web:rollback-pre-gate4-phase2-11`. Documented explicit 10-second rollback runbook strictly forbidding automatic database restore.
- **Smoke Test Matrix Formulated**: Structured 10-point post-cutover verification suite into Category A (Automated Read-Only), Category B (Authenticated Manual), and Category C (Controlled Fixtures) with zero real payment or unsolicited message dispatches.
- **Rule 18 Enforcement**: Gate 4 remains strictly **LOCKED**. Awaiting founder cutover authorization.

## [1.25.0-dev] — 2026-10-23 (Phase 3.1 Gate 0 Forensic Verification & HB-04 Remediation)
### Phase 3.1: Gate 0 Live Host Inspection, Schema Evidence Verification, HB-04 Slug Remediation & Gate 1 Staging Architecture

#### Verified Live Evidence & Gate 0 Findings
- **Gate 0 Authorized Execution**: Established authorized read-only SSH session to Contabo VPS (`169.58.74.10`); conducted 10 non-mutating inspection tasks with zero production changes.
- **Running Image Identity Confirmed**: Verified container `edclipse_web` running image ID `a7ebaea78b0c` (digest `sha256:a7ebaea78b0c03ab4483d6a4c94e09ffdb72d5656c3a67847d444564bdb26422`, 376 MB), created Oct 17 16:00:25 UTC. Host git working tree confirmed 100% clean and detached at `9749deb` / `962cdc7`.
- **Docker Image Cache & Host Resources**: Confirmed rollback image `edclipse-web:rollback-pre-master-hotfix-v2-c14b3fc` (ID `2ecfbbf73bd1`) physically present in host cache. Verified **23 GB free disk space** (77% used) and **7.1 GB available RAM** with zero swap usage.
- **Migration 14 Schema Authenticated**: Executed read-only `information_schema` queries confirming all 8 User MFA columns, all 8 MfaEmailCode columns, CASCADE foreign key, and 3 indexes match `20261017_phase3a_mfa_schema/migration.sql` byte-for-byte. Confirmed `_prisma_migrations` contains exactly 13 rows.
- **Critical Discovery (HB-04 Slug Mismatch)**: Queried `MembershipTier` table directly; discovered live slugs are `edclipse-core`, `edclipse-plus`, and `edclipse-elite` (NOT `'core'`, `'plus'`, `'elite'`). Identified that Migration 16 backfill SQL would match 0 rows without slug aliasing.
- **Bunny Stream Environment Verification**: Confirmed presence of `BUNNY_STREAM_LIBRARY_ID` (8 chars), `BUNNY_STREAM_API_KEY` (43 chars), `BUNNY_STREAM_CDN_HOSTNAME` (27 chars), and `BUNNY_STREAM_TOKEN_AUTH_KEY` (36 chars); confirmed `BUNNY_STREAM_READ_ONLY_API_KEY` is completely UNSET/MISSING (Hard Blocker HB-01).
- **Backup Staleness Confirmed**: Verified most recent backup `edclipse_prod_pre_master_hotfix_v2_20261017_175046.dump` is 6 days old; confirmed fresh pre-deployment snapshot is mandatory.

#### HB-04 Remediation & Migration Immutability Strategy
- **Migration Immutability Preservation**: Migration 16 (`20261022200000_membership_tier_renewal_allowance`) is preserved byte-for-byte without modification to prevent checksum mismatch errors across environments.
- **Forward-Only Migration 18**: Authored `prisma/migrations/20261023210000_reconcile_membership_tier_slug_renewal_allowances/migration.sql` with aliased updates:
  - `edclipse-plus` / `plus` set to `renewalAllowance = 3` (DEC-007 / DEC-030).
  - `edclipse-elite` / `elite` set to `renewalAllowance = 5` (DEC-007 / DEC-030).
  - `edclipse-core` / `core` / `starter` set to `renewalAllowance = 1` (DEC-007 / DEC-030).
- **MembershipTier Consistency Audit**: Confirmed production Elite tier `courseAllowance = 0` is working as designed for an unlimited tier (`isUnlimited: true`, `accessMode: ALL_PUBLISHED_COURSES_INCLUDED`), where credits are not consumed and all published courses are unlocked directly.
- **Real PostgreSQL 16 Verification**:
  - `tests/test_hb04_slug_remediation_real_postgres.ts`: 20/20 assertions passed 100% green against real PostgreSQL 16 with exact observed production schema and slugs. Verified dual-slug support, renewal allowance backfill, initial allowance preservation, idempotency, and end-to-end early renewal lifecycle.
  - `tests/test_real_postgres_phase_2_11_membership_lifecycle.ts`: 89/89 assertions passed 100% green, confirming zero regressions across all 19 membership scenarios.

#### Gate 1 Staging Execution, Regional Pricing Audit & Option C Ratification
- **Founder Membership Decision (Option C Ratified)**: Formally confirmed Option C as provisional release baseline: Core preserved at 3 initial / 1 renewal; Plus preserved at 5 initial / 3 renewal; Elite unlimited-access preserved at $7.49 (Rs 1,499 / ₹519); quota-based Elite deferred to future milestone; all existing subscriber entitlements preserved.
- **Regional Pricing Forensic Audit**: Queried live Contabo VPS database (`edclipse_prod`); verified Global USD and Pakistan PKR catalog prices match DEC-030 baseline 100% to the cent and rupee (Core $2.49/Rs 400, Plus $3.99/Rs 699, Elite $7.49/Rs 1,499). Verified India INR prices reflect authorized purchasing-power-parity overrides (Core ₹139, Plus ₹243, Elite ₹519). Confirmed zero pricing drift.
- **Migration 18 Final Safety Review**: Verified strict chronological ordering (14 through 18), zero checksum invalidation for Migration 16, targeted `WHERE` clause scope preventing overwrite of unrelated tiers, and zero retroactive mutations to existing `SubscriptionPeriod` receipts or active student balances.
- **Gate 1 Safety Preflight & Local PG16 Execution**: `scripts/run_bunny_staging_verification.ts` audited and passed all 6 safety checks (including production library guard `libraryId !== '763761'`). Local integration suite `tests/test_real_postgres_phase_3_bunny_webhooks.ts` executed against real PostgreSQL 16: **43/43 assertions passed (100% GREEN)** across all 9 test groups.
- **Gate 1 Execution Report (PASS/UNVERIFIED Classification)**: Authored `EDCLIPSE_GATE_1_STAGING_EXECUTION_REPORT.md` classifying all 28 sub-tests. Safety preflight passed 6/6; local database tests passed 43/43; live provider calls classified as UNVERIFIED pending founder provisioning of `edclipse-staging` in Bunny Dashboard. Reported exact missing prerequisites.
- **Rule 18 Physical Gates**: Gate 0 verified. HB-04 resolved in development. Gate 1 local verification passed (43/43); live external tests unverified pending founder staging library provisioning. Release gates remain strictly **LOCKED / BLOCKED**. Stopped for Founder review.

#### Gate 1 Authentic Provider Verification & Live Bunny Stream Execution
- **Founder Directive & Library 763761 Clarification**: In accordance with founder clarification that Edclipse is pre-launch, `edclipse-staging` was discontinued. Library `763761` was authorized for Gate 1 live verification using exactly ONE disposable test video asset.
- **HB-01 Resolution**: Video Library Read-Only API Key (`BUNNY_STREAM_READ_ONLY_API_KEY`) was configured locally in `.env.staging.local` (43 chars).
- **Isolated Receiver & Tunnel**: Started isolated receiver on port 3055 (`scripts/run_isolated_bunny_webhook_receiver.ts`) exposing ONLY `POST /api/webhooks/bunny` (404 on all other routes/methods) with zero production DB connections and zero admin UI exposure. Bound via HTTPS tunnel (`https://afraid-rocks-move.loca.lt/api/webhooks/bunny`).
- **Disposable Video Lifecycle**:
  - Baseline video count verified: **143 videos**.
  - Created 1 disposable video: GUID `6561eaa1-5233-4860-a6e9-83ba8c1b060e` (Title: `[GATE-1-TEST-DISPOSABLE] Verification ...`).
  - Uploaded authentic playable 314 KB MP4 binary (`test-sample-video.mp4` with valid `ftyp`, `moov`, `mdat` atoms).
  - Bunny Stream cloud transcoded video through Status 0, 1, 2, 4, 3 (100% complete).
- **Authentic Bunny Webhook Delivery Ingestion (6 Events Verified 100% Green)**:
  - **Event 1 (Status 0 - Queued)**: Delivered with header `x-bunnystream-signature-version: v1`, `algorithm: hmac-sha256`, sig `cabac31c84f3...` &rarr; HMAC verified valid.
  - **Event 2 (Status 1 - Processing)**: Delivered &rarr; HMAC verified valid.
  - **Event 3 (Status 1 - Processing update)**: Delivered &rarr; HMAC verified valid.
  - **Event 4 (Status 2 - Encoding)**: Delivered &rarr; HMAC verified valid.
  - **Event 5 (Status 4 - Progressive Resolution)**: Delivered &rarr; HMAC verified valid.
  - **Event 6 (Status 3 - Encoding Finished)**: Delivered &rarr; HMAC verified valid.
- **100% Video Asset Preservation & Cleanup Verified**:
  - Disposable test video GUID `6561eaa1-5233-4860-a6e9-83ba8c1b060e` was deleted via Bunny Stream API (`DELETE /library/763761/videos/...`) returning HTTP 200.
  - Post-test library count verified via Bunny API: **exactly 143 videos** (100% match with baseline).
  - All 143 original video assets 100% preserved with zero mutations.
- **Gate 1 Status**: **`PASSED (AUTHENTIC PROVIDER VERIFIED)`**. All background tunnels and receiver daemons cleanly terminated.

#### Gate 2 Fresh Production Database Backup & Isolated Restore Dry-Run
- **Founder Authorization**: Under explicit founder directive, executed Gate 2 fresh pre-deployment snapshot and dry-run restore validation on Contabo Cloud VPS (`169.58.74.10`).
- **Fresh Production Snapshot Created**:
  - File: `/home/edclipse/edclipse-backups/edclipse_prod_gate2_snapshot_2026_10_23_18_0.dump`
  - Created: `2026-10-23 20:05:02 UTC`
  - Exact Size: **469,286 bytes** (459 KB)
  - Permissions: `-rw-------` (600, restricted to `edclipse` user outside web root and git)
  - SHA-256 Checksum: `ce38b3a0a6bb74f59aeb391f325b9b7383752d95834bc00cd2d5217395a59596`
- **Isolated Dry-Run Database Restore**:
  - Provisioned fresh temporary database: `edclipse_restore_dryrun_gate2`.
  - Executed `pg_restore -d edclipse_restore_dryrun_gate2 --no-owner --no-privileges` with zero errors.
- **100% Forensic Integrity Reconciliation**:
  - **Table Inventory**: Exactly 79 tables in production, exactly 79 tables restored (100% match).
  - **Row Counts (0 mismatches across all 79 tables)**:
    * `User`: 5
    * `Lecture`: 143
    * `MembershipTier`: 3
    * `Folder`: 29
    * `Course`: 1
    * `Enrollment`: 1
    * `Order`: 8
    * `Payment`: 8
    * `DesktopDevice`: 4
    * `_prisma_migrations`: 13
  - **Schema & Columns**: Verified Migration 14 physical schema (all 12 MFA columns on `User`, all 8 `MfaEmailCode` columns, indexes, and CASCADE foreign keys).
  - **Prisma Migrations**: Confirmed 13 historical migrations intact.
- **Clean Resource Decommission**: Temporary database `edclipse_restore_dryrun_gate2` dropped cleanly. Verified snapshot safely preserved in `/home/edclipse/edclipse-backups/`. Disk space verified at 23 GB free (77% used).
- **Gate 2 Status**: **`PASSED (100% RESTORABILITY VERIFIED)`**.

#### Gate 3 Final Pre-Migration Safety Review & Readiness Certification
- **Read-Only Scope**: Conducted exhaustive, non-mutating pre-migration audit on Contabo VPS (`169.58.74.10`) targeting `edclipse_prod`.
- **Migration 14 Physical Schema Match Authenticated**: Queried `information_schema.columns`, `pg_constraint`, and `pg_indexes`. Verified all 13 User MFA/TOTP columns, all 8 `MfaEmailCode` columns, foreign key CASCADE constraint, and 3 indexes match `20261017_phase3a_mfa_schema/migration.sql` byte-for-byte. Certified safe for `prisma migrate resolve --applied`.
- **Migrations 14–18 Checksum & Dependency Integrity**: Verified chronological ordering and SHA-256 hashes across all 5 migrations. Verified Migration 18 accurately backfills renewal allowances for production slugs (`edclipse-core` -> 1, `edclipse-plus` -> 3, `edclipse-elite` -> 5) alongside unprefixed aliases.
- **Elite Pricing Discrepancy Forensic Resolution**: Live production database query confirmed `edclipse-elite` is currently priced at **$7.49 USD** (`priceMinor: 749`), Rs 1,499.00 PKR (`pricePKRMinor: 149900`), and ₹519.00 INR (`priceINRMinor: 51900`), in 100% agreement with DEC-030 and Regional Pricing Audit. Traced "$24.99" mention to an errant draft assumption in an earlier reconciliation document. Zero production price mutation occurred or is required.
- **Gate 2 Snapshot Currentness Verified (0 Writes)**: Inspected `AuditLog`, `UserSession`, `Order`, and all 79 core tables. Confirmed **exactly 0 writes** have occurred since the Gate 2 snapshot. Latest DB activity remains `2026-10-17 16:20:06 UTC`. Snapshot is 100% fresh and byte-for-byte identical. SHA-256 `ce38b3a0a6bb74f59aeb391f325b9b7383752d95834bc00cd2d5217395a59596` verified.
- **Rollback Decoupling & Recovery SLA Realism**: Distinctly separated non-destructive application container rollback (`docker compose up -d edclipse_web:rollback-pre-master-hotfix-v2-c14b3fc` with 0 database changes) from destructive database snapshot restoration (`DROP DATABASE` + `pg_restore`). Formally eliminated unproven fixed-time recovery claims.
- **Decoupled Architecture & Bounded Execution Plan**: Prepared structured plan with `SET lock_timeout = '5s'`. Confirmed Gate 3 migrations will not restart or disrupt the active Phase 2.11 web container.
- **Gate 3 Status**: **`READ-ONLY REVIEW PASSED & READY FOR FOUNDER AUTHORIZATION`**. All physical release gates remain locked under Rule 18.

#### Gate 3 Final Execution Safety Corrections & Pre-Migration Verification
- **Prisma Connection-Level Timeouts Empirically Proven**: Configured URL options `options=-c%20lock_timeout%3D5000ms%20-c%20statement_timeout%3D30000ms` on `DATABASE_URL`. Empirically verified on live host: Prisma connection aborts with `ERROR: canceling statement due to lock timeout` during table lock contention and `ERROR: canceling statement due to statement timeout` during slow execution. Global PostgreSQL configuration (`postgresql.conf`, `ALTER ROLE`, `ALTER DATABASE`) remains 100% untouched.
- **Encrypted Backup & Key Isolation**: Encrypted verified Gate 2 snapshot using OpenSSL AES-256-CBC with PBKDF2 (`edclipse_prod_gate2_snapshot_2026_10_23_18_0.dump.enc`, 459 KB, SHA-256 `78c1512b33fadce56025ea604e8433c791cd2dfd562bd952cb0b7ac3dec79f94`, mode `0600`). Encryption key stored separately in `/home/edclipse/.backup_encryption.key` (mode `0400`, outside git and backups). Roundtrip in-stream decryption verified matching original SHA-256 (`ce38b3a0...`). Off-server transfer held awaiting explicit founder approval.
- **Database Immutability Reassessment & Fresh Snapshot Invariant**: Formally retracted high-watermark timestamps as proof of total database quiescence. Recorded PostgreSQL system WAL LSN (`0/7050408`) and committed transaction statistics. Established commitment to capture a fresh pre-migration snapshot immediately prior to Gate 3 execution to guarantee 100.0% zero delta.
- **Migration 14 Metadata Reconciliation Verified**: Executed `npx prisma migrate status` on live host; confirmed `20261017_phase3a_mfa_schema` is the sole pending migration. Verified `migrate resolve --applied` operates strictly on `_prisma_migrations` with zero DDL execution.
- **Migrations 15–18 Backward Compatibility & Fail-Safe Halting**: Verified all statements are 100% additive DDL and isolated DML. Running container ignores new columns and tables. Transactional boundaries guarantee that any failure rolls back immediately, leaves existing tables untouched, and halts the runner without executing subsequent migrations.
- **Gate 3 Safety Status**: **`ALL 5 FOUNDER SAFETY CORRECTIONS VERIFIED — AWAITING FOUNDER GATE 3 AUTHORIZATION`**.

#### Decision 1 Execution (Off-Server Encrypted Backup Transfer) & Final Gate 3 Corrections
- **Decision 1 Executed**: Transferred encrypted Gate 2 snapshot from VPS to secure local storage (`C:\Users\omarm\edclipse-secure-backups\edclipse_prod_gate2_snapshot_2026_10_23_18_0.dump.enc`, 469,312 bytes).
- **Cryptographic Checksum Verified**: Local SHA-256 computed as `78C1512B33FADCE56025EA604E8433C791CD2DFD562BD952CB0B7AC3DEC79F94`, matching VPS SHA-256 100% byte-for-byte. Verified stored outside Git, outside web root, and outside cloud sync. Original VPS backups preserved intact.
- **Zero-Exposure Key Preservation Guidance**: Preserved key at `/home/edclipse/.backup_encryption.key` (mode `0400`). Formulated clipboard-piping command (`ssh ... "cat ..." | Set-Clipboard`) allowing founder to transfer key directly into password vault with zero display in terminal, chat, or disk logs.
- **Transaction Boundaries & Explicit Isolation**: Audited SQL statements 15–18. Empirically verified on PostgreSQL 16 that Prisma 6.19.3 supports explicit `BEGIN; ... COMMIT;` blocks in `migration.sql` and cleanly rolls back on error. Wrapped Migration 18 explicitly in `BEGIN; ... COMMIT;`.
- **Zero Automatic Restorations Protocol**: Removed all automated `dropdb`/`pg_restore` steps from failure triage. Formally established that on any migration error, execution immediately stops, evidence is preserved, compatibility is checked, and explicit founder authorization is required prior to any destructive recovery.
- **Variable Downtime & Safe Container Restart**: Formally retracted fixed "under 20-second" downtime claims; downtime classified as variable. Added safe restart verification for `edclipse_web`: if migration aborts, verify schema backward-compatibility before starting `edclipse_web` and verify `/api/health` returns HTTP 200.
- **Host-Native Pre-Migration Backup Validation Script**: Installed and verified `/home/edclipse/Edclipse/scripts/create_pre_gate3_snapshot.sh` on the VPS host. Captures host-native timestamp, records WAL LSN before/after (`0/8128C60`), verifies size (`469,286 B`), validates `PGDMP` header, verifies 630 TOC items with `pg_restore -l`, and records SHA-256 (`93a48b6fde64...`).
- **Complete Production Database Writer Accounting**: Audited crontabs (0 writes), systemd timers (0 writers), Docker containers (3 total), and active connections (`pg_stat_activity`). Verified 100% of active client connections originate from `172.18.0.2` (`edclipse_web`). Stopping `edclipse_web` drops client connections to zero, guaranteeing total write quiescence.
- **Rule 18 Status**: **`ALL 6 FINAL FOUNDER CORRECTIONS IMPLEMENTED & VERIFIED — READY FOR FINAL GATE 3 SIGN-OFF`**.

#### Urgent Backup Encryption Key Rotation & Authenticated Encryption (AES-256-GCM)
- **Security Incident Remediation**: Following accidental exposure of the previous encryption key in a screenshot, authorized and executed immediate key rotation and re-encryption of the Gate 2 production database backup.
- **New 256-Bit Cryptographic Key Generated**: Generated a fresh 256-bit cryptographically secure key via `crypto.randomBytes(32)` on the VPS; saved to `/home/edclipse/.backup_encryption.key` (mode `0400`, owned by `edclipse`).
- **NIST-Standard Authenticated Encryption (AES-256-GCM)**: Re-encrypted the verified Gate 2 snapshot using AES-256-GCM (Galois/Counter Mode) with a 12-byte random IV and 16-byte GCM Authentication Tag.
  - File: `/home/edclipse/edclipse-backups/edclipse_prod_gate2_snapshot_2026_10_23_18_0.dump.gcm.enc`
  - Exact Size: **469,314 bytes** ($469,286\text{ ciphertext} + 12\text{ IV} + 16\text{ Auth Tag}$)
  - Checksum: `6aa05b9b7dffb27d39787a37c70fb8227ceeabd58d0d4d0af47bf562183b985f`
- **100% Cryptographic Verification & Tamper Resistance Proven**:
  - In-stream decryption matched the canonical Gate 2 database dump (`ce38b3a0...`) byte-for-byte (`469,286 bytes`).
  - Bit-level tampering test verified: altering 1 bit in ciphertext causes immediate engine rejection (`Unsupported state or unable to authenticate data`).
- **Off-Server Transfer & Local Verification**: Transferred `.dump.gcm.enc` to `C:\Users\omarm\edclipse-secure-backups\edclipse_prod_gate2_snapshot_2026_10_23_18_0.dump.gcm.enc`. Verified local SHA-256 matches VPS SHA-256 (`6AA05B9B...`) 100% byte-for-byte.
- **Zero Key Exposure**: New key was never displayed or logged in chat, logs, or console output. Silent transfer instructions provided for founder private key preservation.
- **Preservation & Cleanup Invariant**: Original unencrypted Gate 2 dump (`469,286 B`) preserved intact. Obsolete compromised files preserved pending explicit founder cleanup authorization.
- **Status**: **`KEY ROTATION & RE-ENCRYPTION COMPLETED — 100% INTEGRITY VERIFIED — ZERO EXPOSURE`**.

#### Obsolete Backup Cleanup & Gate 3 Final Readiness Certification
- **Authorized Obsolete Backup Cleanup**: Following founder verification that local recovery passed with 100% SHA-256 match, deleted ONLY the two obsolete backups encrypted under the compromised key:
  - VPS: `/home/edclipse/edclipse-backups/edclipse_prod_gate2_snapshot_2026_10_23_18_0.dump.enc` (Removed).
  - Windows: `C:\Users\omarm\edclipse-secure-backups\edclipse_prod_gate2_snapshot_2026_10_23_18_0.dump.enc` (Removed).
  - Confirmed 100% preservation of new `.dump.gcm.enc` backups, `backup_encryption.key`, and original unencrypted dump on both hosts.
- **Explicit BEGIN; and COMMIT; Transaction Protection (Migrations 15–18)**:
  - In strict compliance with founder directive to eliminate reliance on implicit transaction wrapping, explicitly wrapped Migrations 15, 16, 17, and 18 in `BEGIN; ... COMMIT;` blocks.
  - Verified on local and VPS host that none of the migrations contain non-transactional statements (`CONCURRENTLY`, `VACUUM`).
  - Synchronized updated migration SQL files to Contabo VPS host:
    * Migration 15: `ef0599759069431c9c6fd80ddccb3fd75d6ec6f081c1be93e57dcf5e766700aa` (`1,347 B`)
    * Migration 16: `2329975de2ee3501356e4b0e2fc84d650ba5ba20639f8b492b9ea11d62dae533` (`440 B`)
    * Migration 17: `5b21a16d022cd1a076ffab6fe87a517cd615723215644548ee58e0d990b7bc85` (`1,008 B`)
    * Migration 18: `9cd5a656dc2b2f1ad482878c65417d81a9bef3010afb17244ddb0f9dc8228ee4` (`1,244 B`)
  - Verified no applied migration history is rewritten (migrations 14–18 were never applied to production; `_prisma_migrations` contains exactly 13 rows).
- **Disposable Database End-to-End Migration & Rollback Test (100% Green)**:
  - Restored Gate 2 production backup into disposable database `edclipse_test_disposable_gate3` (79 tables, 13 migrations).
  - Probed transaction rollback behavior: intentional syntax error in a multi-statement transaction cleanly rolled back preceding table creation (`TestProbeTable` did NOT persist).
  - Executed Migration 14 metadata resolve: marked as applied with 0 DDL executed.
  - Executed Migrations 15–18 deploy: all 4 migrations applied cleanly. Total migrations: 18 (0 failed).
  - Verified all schema additions (3 indexes on `Folder`/`WorkspaceUploadJob`, `renewalAllowance` on `MembershipTier`, `BunnyWebhookEvent` table with 11 columns, and tier allowance reconciliation for core/plus/elite).
  - Verified 100% zero data loss across existing users (5), lectures (143), courses (1), orders (8), payments (8), folders (29), devices (4).
  - Dropped disposable database cleanly.
- **Migration 14 Metadata-Only Resolution Confirmed Justified**:
  - Confirmed all 13 User MFA columns, 8 MfaEmailCode columns, foreign key CASCADE, and 3 indexes already physically exist in the production database from Stage 3A. Running DDL would fail with `relation already exists`. `migrate resolve --applied` is mathematically and structurally verified.
- **Gate 3 Status**: **`RECOMMENDATION: GO FOR GATE 3 PRODUCTION MIGRATION — 100% VERIFIED WITH TEST EVIDENCE`**.

#### Gate 3 Execution Safety Finalization & Fail-Closed Runner
- **Corrected Post-Migration Verification Queries**:
  - Differentiated active/unresolved failed migrations from historically resolved rollbacks.
  - Active unresolved failure query: `SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL;` (Expected: 0).
  - Successful migration count: `SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;` (Expected: 18).
- **Fail-Closed Execution Script (`scripts/execute_gate3_migrations.sh`)**:
  - Installed and verified on Contabo VPS (`169.58.74.10`).
  - Safely parses `DATABASE_URL` directly from `/home/edclipse/Edclipse/.env.production` on host and injects `lock_timeout=5000ms` and `statement_timeout=30000ms` without printing credentials to logs or console.
  - Enforces `set -euo pipefail` and failure containment trap (`trap 'restore_container_on_failure $LINENO' ERR`): captures and preserves original command (`${BASH_COMMAND}`), line number, and exit code (`$?`); queries active `_prisma_migrations` state; restarts `edclipse_web`; polls `/api/health` for up to 30s; exits with original error status without automated database drops.
  - Validated Docker environment: `edclipse-prisma-runner:latest` (ID `5540fd8c...`), `--network edclipse_internal_net`, internal alias `db:5432`, and mounted directory `/home/edclipse/Edclipse/prisma:/app/prisma`.
#### Gate 3 Final Safety Patch: Truthful Recovery Reporting & Predefined Step Identifiers
- **Truthful Recovery Reporting**:
  - Implemented tracking of `docker start edclipse_web` exit status (`start_ok`) and subsequent `/api/health` polling (`health_ok`).
  - Reports `Status: RECOVERED` **only if both conditions succeed**.
  - Otherwise reports `Status: RECOVERY_FAILED`, issues immediate warning, preserves original migration failure details (`Step`, `Line`, `ExitStatus`), and exits with original exit code.
  - Strictly prohibits printing "Web container restored" without verified recovery.
- **Predefined Step Identifiers (Zero Command Logging)**:
  - Removed `$BASH_COMMAND` entirely from the ERR trap and diagnostic logging.
  - Bound predefined step names (`SCRIPT_INITIALIZATION`, `VALIDATE_ENV_FILE`, `PARSE_DATABASE_URL`, `STEP_1_ESTABLISH_WRITE_QUIESCENCE`, `STEP_2_PRE_MIGRATION_SNAPSHOT`, `STEP_3_RESOLVE_MIGRATION_14_METADATA`, `STEP_4_DEPLOY_MIGRATIONS_15_18`, `STEP_5_RESTART_WEB_CONTAINER`).
  - Trap binds `trap 'restore_container_on_failure "$?" "$LINENO" "$CURRENT_STEP"' ERR`.
  - Zero chance of leaking `DATABASE_URL`, shell commands containing secrets, or environment contents even under unexpected errors.
- **Isolated Non-Mutating Verification Battery**:
  - Executed 3-case test battery on Ubuntu 24.04 VPS:
    * Case 1 (Start OK + Health OK): Verified `Status: RECOVERED`, preserved exit code 42.
    * Case 2 (Start Fails): Verified `Status: RECOVERY_FAILED`, skipped healthcheck, preserved exit code 17, zero restored claim.
    * Case 3 (Start OK, Health Times Out): Verified `Status: RECOVERY_FAILED`, preserved exit code 99, zero restored claim.
- **Script Parity & SHA-256 Checksum**:
  - Synchronized `/home/edclipse/Edclipse/scripts/execute_gate3_migrations.sh` to Contabo VPS; verified identical SHA-256 `b696f20178faee2e681442a508a75b9b86de3311d53734d9c9e201648ce58bb6` and valid bash syntax (`bash -n` PASS).
- **Production Status**: Pristine (13 migrations applied, 0 unapplied DDL, zero mutations).
- **Final Verdict**: **`READY FOR FOUNDER AUTHORIZATION`**.

#### Gate 3 Production Migration Execution (100% Success)
- **Founder Explicit Authorization**: Executed under formal founder authorization for Gate 3 production database migrations on Contabo Cloud VPS (`169.58.74.10`, database `edclipse_prod`).
- **Pre-Flight Health & Migration State Confirmed**:
  - Confirmed 3 healthy containers, `/api/health` HTTP 200, exactly 13 applied migrations in `_prisma_migrations`, and script SHA-256 `b696f20178faee2e681442a508a75b9b86de3311d53734d9c9e201648ce58bb6`.
- **Write Quiescence Established**:
  - `edclipse_web` stopped at `08:33:53 UTC`; client database connections dropped to zero.
- **Fresh Pre-Migration Snapshot Created & Verified**:
  - Captured `/home/edclipse/edclipse-backups/edclipse_prod_pre_gate3_snapshot_20261024_103353.dump` (`469,284 bytes`, SHA-256 `d76058efe1037c09cfd891414b5a8977f55297a42f1ede3e059f23f6237f6572`).
  - Recorded PostgreSQL WAL LSN before: `0/89C98B0`, after: `0/89C98B0` (100% quiescent, 0 delta).
  - Validated `PGDMP` magic header and 630 TOC items with `pg_restore -l`.
- **Migration 14 Metadata Reconciliation**:
  - Executed `npx prisma migrate resolve --applied "20261017_phase3a_mfa_schema"` with zero DDL execution (physical schema equivalence verified across 12 MFA columns and `MfaEmailCode` table).
- **Migrations 15–18 Deployment**:
  - Deployed in atomic transactions with connection timeouts (`lock_timeout=5000ms`, `statement_timeout=30000ms`):
    * `20261018120000_desktop_workspace_foreign_key_indexes`
    * `20261022200000_membership_tier_renewal_allowance`
    * `20261023160000_phase_3_bunny_webhooks`
    * `20261023210000_reconcile_membership_tier_slug_renewal_allowances`
- **Service Restoration & Health Verification**:
  - Restarted existing Phase 2.11 `edclipse_web` container at `08:34:14 UTC` (Ready in 417ms).
  - Polled healthcheck: passed on attempt 1/6 (HTTP 200).
  - **Total measured maintenance window**: **21 seconds**.
- **Post-Migration Forensics & Data Preservation**:
  - Total successfully applied migrations: **18** (Expected: 18).
  - Active unresolved failed migrations: **0** (Expected: 0).
  - Full migration ledger verified across all 18 records.
  - `MembershipTier` renewal allowances verified: `edclipse-core` (1), `edclipse-plus` (3), `edclipse-elite` (5).
  - `BunnyWebhookEvent` table verified: 11 columns, 4 indexes, 0 initial rows.
  - Desktop indexes verified: `Folder_parentId_idx`, `WorkspaceUploadJob_targetFolderId_idx`, `WorkspaceUploadJob_assetId_idx`.
  - Data preservation verified 100%: 5 Users, 143 Lectures, 1 Course, 8 Orders, 8 Payments, 29 Folders, 4 Devices.
  - Public internet health verified: `https://edclipse.com/api/health` returns HTTP 200 `{"status":"healthy","database":"connected"}`.
- **Rule 18 Status**: **`GATE 3 PASSED & VERIFIED — GATE 4 APPLICATION CUTOVER STRICTLY LOCKED`**.

#### Gate 4 Readiness Audit & Cutover Governance (Read-Only)
- **Target Commit Inspection**: Confirmed target code commit `8f60d0567951d95050ec25ade6b9b51744e830a3` (`origin/main`, PR #39). Confirmed current running image `a7ebaea78b0c` (Phase 2.11). Verified image `8f60d05` is not yet built in VPS Docker cache.
- **Database Schema Alignment Verified**: Confirmed live PostgreSQL 16 schema (18 migrations) matches `prisma/schema.prisma` in commit `8f60d05` 100% (MFA columns, indexes, renewalAllowance, BunnyWebhookEvent).
- **Environment & Secrets Audit (Zero Leaks)**: Identified critical missing variable `BUNNY_STREAM_READ_ONLY_API_KEY` in production `.env.production` required for authentic HMAC webhook verification.
- **Subsystem & Video Playback Readiness**: Confirmed authentication, session concurrency, MFA, memberships, credits, payments, wallets, and caption streaming are structurally ready. Confirmed all 143 videos in Library 763761 are active and preserved.
- **Zero-Downtime Rollback Guarantee Proved**: Confirmed Phase 2.11 image (`a7ebaea78b0c`) is currently running cleanly on the newly migrated database, ensuring that an emergency rollback requires zero database alterations.
- **Gate 3 Snapshot Off-Server Status**: Confirmed Gate 3 pre-migration snapshot resides only on VPS. Recommended encrypting with AES-256-GCM and transferring to Windows host before cutover.
- **Post-Cutover Smoke Tests Defined**: Formulated automated 10-point post-cutover verification suite covering health, storefront, auth, MFA, credits, memberships, video, captions, webhook rejection, and webhook size bounding.
- **Gate 4 Verdict**: **`NO-GO (BLOCKED PENDING 3 FOUNDER PREREQUISITES)`**. Gate 4 remains strictly **LOCKED**.

## [1.24.0] — 2026-10-23 (Merged to `main` via PR #39, Commit `8f60d05`)
### Phase 3: Secure Bunny Stream Webhook Processing, Transcoding Synchronization & Multilingual Captions

#### Milestone Summary & Verification Evidence
- **Feature Branch**: `feat/bunny-stream-webhooks-transcoding-phase-3`
- **Merged Commit SHA**: `8f60d0567951d95050ec25ade6b9b51744e830a3` (Squash-merge of PR #39)
- **Pre-Merge Archive Tag**: `v1.24.0-phase3-bunny-webhooks-transcoding-verified` (`6340c63`)
- **Pre-Merge Archive Branch**: `archive/antigravity-phase-3-bunny-stream-webhooks-transcoding` (`6340c63`)
- **Post-Merge CI Run**: Run #39963079971 passed 100% GREEN on PostgreSQL 16 container
- **CodeRabbit Review**: 0 Critical, 0 Major findings. All review feedback addressed and verified clean.
- **Real PostgreSQL 16 Battery**: 43/43 assertions passed (100% GREEN) across 9 test groups (`tests/test_real_postgres_phase_3_bunny_webhooks.ts`).
- **Phase 2.11 Regression Suite**: 89/89 assertions passed (100% GREEN) on real PostgreSQL 16 (`tests/test_real_postgres_phase_2_11_membership_lifecycle.ts`).
- **Starter Concurrency Regression Suite**: 27/27 assertions passed (100% GREEN) on real PostgreSQL 16 (`tests/test_real_postgres_starter_concurrency.ts`).
- **Desktop Vitest Suite**: 193/193 tests passed (100% GREEN) across 17 test files (`apps/edclipse-desktop`).
- **TypeScript Typecheck**: 0 errors (`tsc --noEmit`).
- **Next.js Production Build**: 39/39 static & dynamic routes compiled cleanly (`npm run build`).
- **Rule 18 Physical Gates**: All 4 release gates remain strictly **LOCKED / BLOCKED** (0 Contabo VPS deployments, 0 production DB migrations, 0 Bunny Stream/Storage mutations, 0 desktop installer releases).

#### Architecture, Security & Financial Integrity
- **Cryptographic Webhook Ingestion & Invariant Hardening (`src/lib/bunny-webhook-service.ts`, `src/app/api/webhooks/bunny/route.ts`)**:
  - Implemented `verifyBunnyWebhookSignature` with HMAC-SHA256, constant-time `crypto.timingSafeEqual`, version/algorithm validation (`X-BunnyStream-Signature-Version: v1`, `X-BunnyStream-Signature-Algorithm: hmac-sha256`), and fail-closed security.
  - Dedicated rate limiting of 300 requests/minute per IP with `Retry-After` response headers, absorbing provider burst deliveries during multi-resolution transcoding.
  - Stream reading with running byte counter actively enforcing the 64 KB boundary on chunked transfer requests and rejecting oversized payloads with HTTP 413 `PAYLOAD_TOO_LARGE` prior to buffering.
  - Passes raw `Buffer` directly to webhook signature verification, preventing character encoding degradation (e.g. BOM dropping, replacement characters) from corrupting cryptographic HMAC calculations.
  - Removed unsupported legacy headers (`X-Bunny-Secret`, `Authorization: Bearer`) and completely eliminated the plaintext query secret (`?secret=`) fallback in strict compliance with the official Bunny Stream webhook specification (requiring cryptographic HMAC-SHA256 headers exclusively).
  - Sanitized logging: zero echoing of query parameters or sensitive payloads in server console/logs.
- **Idempotency, Concurrency & Multi-Resolution State Protection**:
  - PostgreSQL transaction-level advisory locking via `pg_advisory_xact_lock(hashtext(videoGuid))` inside `prisma.$transaction`, serializing concurrent deliveries for the same video entity.
  - Multi-resolution transcoding resilience: Status 4 (`ResolutionFinished`) events are excluded from premature payload-hash deduplication drops, enabling progressive resolution encoding notifications to update stored qualities.
  - Progressive resolution merging under transaction lock: `mergeResolutions` merges pre-lock snapshots with existing resolutions, preventing concurrent deliveries from overwriting newer resolution sets with older snapshots.
  - Comprehensive downstream update inspection: before acknowledging a repeated Status 4 event as duplicate, verifies prospective updates across lectures, assets, and workspace upload jobs (including `VERIFYING` to `COMPLETED` transitions, duration, thumbnail, storage size, and authoritative overrides).
  - Authoritative resolution replacement restricted exclusively to explicit caller overrides (`options.authoritativeOverride.availableResolutions`), ensuring incomplete Status 3 payloads never wipe out previously recorded qualities.
  - Double-checked in-transaction deduplication against `BunnyWebhookEvent` to guarantee zero duplicate mutations under concurrent bursts.
  - SHA-256 payload hash deduplication with a 10-minute sliding window acknowledging duplicates with HTTP 200 without mutations.
- **Monotonic State Transitions & Cross-Library Isolation**:
  - Strict cross-library isolation: webhooks for foreign libraries are rejected with HTTP 403 `LIBRARY_MISMATCH`. Database queries in `Lecture` and `Asset` strictly constrain updates to matching library IDs (`bunnyLibraryId`, `providerLibraryId`).
  - Monotonic anti-regression invariant: videos in `READY` or `PUBLISHED` status NEVER regress to `PROCESSING` or `UPLOADING` due to delayed or out-of-order events. Precedence ranking: `READY` (3) > `PROCESSING` (2) > `UPLOADING` (1).
  - Preserved playback on late failures: if Bunny reports a failure (status 5/8) on an already `READY` video, `READY` playback status is preserved to prevent disrupting active students, while capturing `videoMetadata.lastFailureEvent` and triggering a `BUNNY_STREAM_FAILURE_ON_READY_VIDEO` security audit alert.
- **Authoritative Transcoding Synchronization**:
  - Synchronizes duration, thumbnail, availableResolutions, and storageSize across `Lecture`, `Asset`, and `WorkspaceUploadJob` entities.
  - Status 3 (Finished) and Status 4 (Resolution finished) mark video `READY` for playback.
  - Status 0 (Queued), 1 (Processing), 2 (Encoding), 7 (Thumbnails) mark video `PROCESSING`. Status 6 marks `UPLOADING`.
  - Status 5 (Failed) and 8 (Presigned upload failed) mark unready video `FAILED`.
- **Student Multilingual Caption Delivery Endpoint (`src/app/api/lectures/[id]/captions/[srclang]/route.ts`)**:
  - Serves direct `text/vtt; charset=utf-8` caption streams for HTML5 `<track>` tags without HTTP 302 redirects.
  - Enforces user session authentication, course entitlement checks, and published lecture enforcement for non-staff.
  - Sanitizes all WebVTT cues through `parseAndValidateSubtitle` to strip XSS vectors (`<script>`, inline handlers, `<iframe>`) and enforce WebVTT formatting standards.
  - Supports direct streaming from Bunny Stream CDN and local attachment fallbacks via `getSafeAttachmentPath`.
- **Playback & Admin Subtitle Synchronization**:
  - Updated `src/lib/video-delivery.ts` (`resolveSecurePlaybackAuth`) to enrich playback with student-accessible multilingual caption tracks from `lecture.videoMetadata.captions`.
  - Updated `src/app/api/admin/curriculum/lectures/[id]/subtitles/route.ts` to synchronize `videoMetadata.captions` across all linked lectures under pessimistic row lock (`SELECT ... FOR UPDATE`).
- **Database Schema & Migration**:
  - Added `BunnyWebhookEvent` model with indexes on `(videoGuid, rawStatusCode)`, `payloadHash`, `status`, and `receivedAt`.
  - Generated migration `prisma/migrations/20261023160000_phase_3_bunny_webhooks/migration.sql`.

## [1.23.0] — 2026-10-23 (Squash-Merged into `main` — Commit `a666780`)
### Phase 2.11: Paid Membership Lifecycle, Allowance Management & Referral Automation (Squash-Merged into `main` — Commit `a666780`)

#### Milestone Preservation & Merge Evidence
- **PR #38 Squash-Merge SHA**: `a666780e74d0aa6e94cd47872905fce294cbe95b`
- **Archival Branch**: `archive/antigravity-phase-2-11-paid-memberships-referrals`
- **Annotated Tag**: `v1.23.0-phase2-11-memberships-referrals-verified` (referencing exact pre-merge commit `8907ee2c2ace232a1b9a72ec237dad08492b8e4e`)
- **Pre-Merge CI Run**: Run #39927762323 (100% GREEN)
- **Post-Merge CI Run**: Run #39932064099 on commit `a666780` (100% GREEN across all steps on PostgreSQL 16 container)
- **CodeRabbit Review**: All 6 review findings remediated; 0 unresolved findings remain.
- **Rule 18 Physical Gates**: All 4 physical release gates remain strictly **LOCKED / BLOCKED** (0 Contabo VPS deployments, 0 production DB migrations, 0 Bunny Stream/Storage mutations, 0 desktop installer releases).

#### Architecture, Security & Financial Integrity
- **Manual Subscription Renewal Engine (DEC-026)**:
  - Enforced strict manual-only renewal policy platform-wide (`assertManualRenewalAuthorization`). Automated recurring credit card charges or silent wallet balance debits are strictly prohibited and fail-closed.
  - Implemented Canonical Early Renewal Anchor (`brain/04_MEMBERSHIP_AND_DURATIONS.md` §4): when an active subscriber manually renews early for the same tier, their new subscription period starts at `activeSub.expiresAt` and extends by `tier.durationDays` (`expiresAt = activeSub.expiresAt + durationDays`), preserving 100% of unspent active days.
  - Plan switches to different tiers occur cleanly upon expiration.
- **Admin-Configurable Allowances & Non-Stacking Invariant (DEC-007 & DEC-030)**:
  - Extended `MembershipTier` schema with `renewalAllowance Int @default(1)` and generated database migration `20261022200000_membership_tier_renewal_allowance`.
  - Baseline Allowance Matrix: Starter (1/1), Core (2/1), Plus (5/3), Elite (8/5). Database-configured tier allowances dynamically override baseline defaults.
  - Non-Stacking Invariant: Unused allowance credits do NOT accumulate upon renewal or cycle transition. `User.freeCourseAllowance` is set directly to `renewalAllowance`.
  - Admin Membership Tiers Manager (`/admin/membership-tiers`) updated with separate initial and renewal allowance inputs and table display.
- **Referral Qualification Automation (`src/lib/referral-service.ts`)**:
  - Implemented authoritative qualification rule: `referralQualificationRule === "SUBSCRIPTION_PURCHASE"`.
  - Awards strictly +50 loyalty points via immutable `LoyaltyTransaction` (`REFERRAL_REWARD`) to qualifying referrers only after a referred learner's FIRST verified paid subscription purchase (`Core`, `Plus`, `Elite`, or paid `Offer`).
  - Strict Disqualifications: Free registration alone, email verification alone, individual course purchases, unpaid/failed/pending orders, ordinary subscription renewals, and self-referrals strictly award 0 referral points.
  - Automated Reversal Engine (`reverseReferralForSubscriptionRefund`): Refunded subscriptions automatically create an immutable negative `LoyaltyTransaction` (`REVERSAL`, -50 points), deduct points from referrer, and transition referral status to `REFUNDED`.
- **T-Minus-Three-Day Subscription Expiry Notifications**:
  - `checkAndSendPreExpiryNotification` & `dispatchAllSubscriptionExpiryNotifications`: Dispatches in-app notification and Sovereign Amethyst styled HTML email when active membership has <= 3 days remaining.
  - 24-Hour Idempotency: Guaranteed at most 1 notification per user within any rolling 24-hour window.
  - Scheduled batch route `/api/cron/subscription-expiry` with Bearer secret / staff authorization and standalone CLI runner `scripts/dispatch_subscription_expiry_notifications.ts`.
- **Real PostgreSQL 16 Battery (`tests/test_real_postgres_phase_2_11_membership_lifecycle.ts`)**:
  - 24 comprehensive test scenarios, **89/89 assertions passed 100% GREEN** against live PostgreSQL 16 database (expanded from 61 to 89 assertions covering repeated early renewals, partial credit usage, zero remaining credits during active period, allowance replacement at the renewal boundary, and concurrent early renewal requests under pessimistic row lock).
- **Early Renewal Allowance Hardening & Non-Stacking Invariants (DEC-007, DEC-026, DEC-030)**:
  - Hardened early renewal in `membership-purchase.ts`, `subscription-resolver.ts`, `fulfillment-service-5-0.ts`, and `enroll/route.ts`: active credits are preserved and NOT destroyed upon early renewal; future cycle credits cannot be spent before that period starts; students cannot exploit repeated early renewals to stockpile credits; renewal boundary cleanly applies renewal allowance (non-stacking).
- **CodeRabbit Review Hardening (6/6 Remediations Verified 100% Clean)**:
  - `src/lib/referral-service.ts`: Atomic conditional claim on referral status transition (`updateMany({ where: { id: referral.id, status: "QUALIFIED" }, data: { status: "REFUNDED" } })`) guaranteeing idempotent referral points reversal under concurrent refunds.
  - `prisma/migrations/20261022200000_membership_tier_renewal_allowance/migration.sql`: Added backfill statements for existing tiers (Plus: 3, Elite: 5, Core/Starter: 1) ensuring existing database tiers match the canonical baseline.
  - `src/app/admin/membership-tiers/page.tsx`: Added `renewalAllowance` persistence in the `canEditMetadata` edit branch.
  - `src/app/api/courses/[slug]/enroll/route.ts` & `src/app/api/admin/users/[id]/courses/route.ts`: Removed fallback selection of future inactive periods (`startedAt > now`), strictly preventing premature spending of future credits before cycle start.
  - `src/lib/email.ts`: Applied `escapeHtml` to interpolated `name`, `tierName`, and `safeUrl` attributes in the T-minus-3-day expiry email template.
  - `src/lib/membership-purchase.ts`: Updated `ACTIVE_SUBSCRIPTION_EXISTS` transaction error mapping to clarify that plan switches to different tiers occur upon expiration.
- **Verification & Rule 18 Invariant**:
  - TypeScript typecheck (`tsc --noEmit`): 0 errors.
  - Next.js production build (`pnpm run build`): 39/39 static routes compiled cleanly.
  - Desktop Vitest suite (`apps/edclipse-desktop`): 193/193 tests passed (17 test files).
  - Physical Release Gates: 100% LOCKED under Rule 18 (0 Contabo VPS deployments, 0 production DB migrations, 0 desktop installer releases).

## [1.22.0] — 2026-10-22 (Squash-Merged into `main` — Commit `97b9c91`)
### Phase 2.10: Fixed 1-Credit Redemption Engine, Starter 30-Day Rolling Lifecycle & Access Resolver (Squash-Merged into `main` — Commit `97b9c91`)

#### Milestone Preservation & Merge Evidence
- **PR #37 Squash-Merge SHA**: `97b9c91fa35f299c417ebc6981924d0407a4c9b8`
- **Archival Branch**: `archive/antigravity-phase-2-10-credit-engine-starter-lifecycle`
- **Annotated Tag**: `v1.22.0-phase2-10-credit-engine-verified` (referencing exact pre-merge commit `7a75418ef7c749270fa0cba7a30c5d39712caf69`)
- **Pre-Merge CI Runs**: Run #39825003385 & Run #39827217900 (100% GREEN)
- **Post-Merge CI Run**: Run #39828738959 (100% GREEN, 30/30 steps passed on PostgreSQL 16 container)
- **CodeRabbit Review**: All 4 review findings remediated; 0 unresolved review threads.
- **Rule 18 Physical Gates**: All 4 physical release gates remain strictly **LOCKED / BLOCKED** (0 Contabo VPS deployments, 0 production DB migrations, 0 Bunny Stream/Storage mutations, 0 desktop installer releases).
### Phase 2.9: Revised Read-Only Migration Reconciliation Assessment & Safe Runbook (Contabo VPS `169.58.74.10`)
- **Forensic Assessment & Safe Re-evaluation**:
  - Investigated all 15 migrations in `prisma/migrations/`. Confirmed migration 14 (`20261017_phase3a_mfa_schema`) DDL was physically applied during Master Hotfix v2 via idempotent SQL, but `_prisma_migrations` only records migrations 1–13.
  - **Clarified Mutation Boundary**: Reconciling via `prisma migrate resolve --applied "20261017_phase3a_mfa_schema"` inserts a single metadata record into `_prisma_migrations` (recording name, SHA-256 checksum, and applied timestamp); it does NOT execute DDL on user or course tables, but it DOES mutate production migration metadata.
  - **Decoupled Migration 15**: Deploying migration 15 (`20261018120000_desktop_workspace_foreign_key_indexes`) is a separate production DDL change requiring independent founder authorization, and is strictly excluded from the Stage 1 reconciliation step.
  - **Contingency Protocol Revision**: Direct SQL deletions from `_prisma_migrations` and in-place `pg_restore` over a running database are strictly removed from standard operational runbooks. Contingency protocol mandates traffic isolation, read-only investigation, and formal disaster recovery. Zero production mutations executed.

### Phase 2.10: Credit Redemption Engine, Starter 30-Day Rolling Lifecycle & Concurrency Hardening
- **Starter Lifecycle Execution Model**:
  - **Zero Background Daemons**: Explicitly verified that NO background cron job or scheduled worker mints credits. The lifecycle is strictly executed via two deterministic triggers:
    1. *Email Verification Hook*: Initial 1-credit grant stamped once upon token verification in `src/lib/tokens.ts`.
    2. *Server-Authoritative Lazy Evaluation*: Authenticated calls dynamically compute cycle state from `cycleAnchor` (`emailVerifiedAt` or last expired paid subscription).
  - **Inactivity Behavior (30, 60, 90 Days)**: `cyclesCompleted = Math.floor(elapsedMs / STARTER_CYCLE_MS)`. An inactive learner receives strictly 1 credit for their current cycle regardless of absence duration. Unused credits expire at cycle boundary; zero deferred backlog debt accumulates.
  - **Transactional Pre-Redemption Reconciliation**: Lazy evaluation runs inside `SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE` pessimistic row lock prior to enrollment upsert, preventing race conditions.
- **Canonical Business Decisions Codified**:
  - **DEC-002 (Fixed 1-Credit Course Redemption Invariant)**: Variable allowance pricing is strictly prohibited. Every credit-eligible unlock costs exactly 1 credit across all tiers (`allowanceCost = 1`).
  - **DEC-003 (Explicit Manual Confirmation)**: Redemption requires student's active manual click in confirmation modal; auto-spending or surprise renewals prohibited.
  - **DEC-004 (Starter Free Tier 30-Day Rolling Lifecycle)**: Non-stacking 1 credit grant on initial email verification, 1 credit per rolling 30-day interval ($30 \times 86,400$s), maximum balance capped at 1, cycle expiration for unspent credits, and permanent retention of student learning progress.
  - **DEC-027 (Starter Credit Pause Under Paid Membership)**: Starter credit issuance strictly pauses while user holds an active paid membership (Core, Plus, Elite); upon membership expiration, Starter issuance resumes with zero accumulated deferred backlog debt.
  - **DEC-028 (30-Day Redeemed Course Access Duration)**: Each redeemed credit grants strictly 30 full days of course access (`Enrollment.expiresAt = now + 30 days`), independent of underlying membership cycle length.
  - **DEC-029 (Ad-Exemption Invariant for Direct Cash Purchases)**: Direct cash/wallet purchases (`enrollmentType: "PAID"` or `"ADMIN_PAID"`) are 100% ad-exempt during valid access, even for learners on the free Starter tier.
  - **DEC-030 (Catalog Allowances Baseline)**: Starter 1/1, Core 2/1, Plus 5/3, Elite 8/5 with admin editability.
- **Real PostgreSQL 16 Concurrency & Entitlement Suite (`tests/test_real_postgres_starter_concurrency.ts`)**:
  - **27/27 assertions passed 100% GREEN** against live PostgreSQL 16 service:
    1. Simultaneous redemptions for different courses serialized under row-level pessimistic lock: exactly 1 succeeds, 1 rejected with `INSUFFICIENT_STARTER_CREDITS`, balance never overdrafted or negative.
    2. Duplicate requests & retries: idempotent, returns `alreadyEnrolled: true` with 0 deduction.
    3. Concurrent initial credit grants: 5 simultaneous calls strictly cap allowance at 1 (non-stacking).
    4. Concurrent cycle renewal and redemption: exactly 1 credit renewed and redeemed for cycle 2.
    5. Paid membership pause and resume (DEC-027): pauses issuance during active membership, resumes post-expiry with 0 accumulated debt.
    6. Expiry & reactivation: expired access blocks video playback (403), while notes, bookmarks, and progress records remain 100% preserved; reactivation restores access with fresh 30 days while retaining historical learning records.
    7. PostgreSQL WAL rollback: mid-transaction crash cleanly rolls back without orphaned rows or corrupted user balances.
- **Automated Verification & Test Battery**:
  - `tests/test_real_postgres_starter_concurrency.ts`: 27/27 real PostgreSQL integration tests passed 100% green.
  - `tests/test_phase_2_10_credit_engine.ts`: 15/15 test requirements passed 100% green.
  - `tests/test_dec_027_starter_credit_pause.ts`: 5/5 tests passed 100% green.
  - `tests/test_dec_029_ad_exemption.ts`: 5/5 tests passed 100% green.
  - Desktop Vitest: 17/17 test files passed, 193/193 tests 100% green.
  - TypeScript: `tsc --noEmit` passed with 0 errors.
  - Next.js Production Build: 39 static and dynamic routes compiled and optimized cleanly with 0 errors.
- **CodeRabbit Review Hardening**:
  - All 4 review findings fully remediated:
    1. `tests/test_real_postgres_starter_concurrency.ts`: Added strict `DATABASE_URL` localhost/test-db safety guard with explicit abort on Contabo production IP (`169.58.74.10`).
    2. `tests/test_real_postgres_starter_concurrency.ts`: Tracked `createdTierId` in Test 5 and ensured clean deletion during `finally` teardown.
    3. `src/lib/course-access-resolver.ts`: Verified that `preloaded.userRecord` requires `emailVerifiedAt`, `status`, and `freeCourseAllowance` to be defined before trusting preloaded context, falling back safely to full database projection if absent.
    4. `src/lib/course-access-resolver.ts`: Tied non-member `effectiveRemainingAllowance` strictly to `subState.allowance.remaining` from `getStarterCycleState`, eliminating drift between access resolver and enrollment route.
- **Rule 18 Physical Gates**:
  - All 4 physical release gates remain strictly **LOCKED / BLOCKED** (0 Contabo VPS deployments, 0 production DB migrations, 0 Bunny mutations, 0 desktop installer releases).

## [1.21.0] — 2026-10-22 (Squash-Merged into `main` — Commit `9cb6f28`)
### Phase 2.8 Batch 6: Sovereign Amethyst Windows Desktop Control Center Modernization (Squash-Merged into `main` — Commit `9cb6f28`)

#### Milestone Preservation & Merge Evidence
- **PR #36 Squash-Merge SHA**: `9cb6f28e29c64001abd3f95bccd65db91cd3a5a5`
- **Archival Branch**: `archive/antigravity-sovereign-amethyst-batch-6-windows-desktop`
- **Annotated Tag**: `v1.21.0-batch6-sovereign-amethyst-verified` (referencing exact pre-merge commit `620ddcb778203da166a04cbfc09bda281d9fe298`)
- **Pre-Merge CI Run**: Run #39781523624 (100% GREEN)
- **Post-Merge CI Run**: Run #39792338973 (100% GREEN, 51/51 steps passed on PostgreSQL 16 container)
- **CodeRabbit Review**: All 6 review findings remediated; 0 unresolved review threads.
- **Rule 18 Physical Gates**: All 4 physical release gates remain strictly **LOCKED / BLOCKED** (0 Contabo VPS deployments, 0 production DB migrations, 0 Bunny Stream/Storage mutations, 0 desktop installer releases).
- **Physical Verification Constraint**: Browser-based Vitest (193/193) and Linux CI passing does NOT prove Windows desktop installer readiness. Native Windows binary verification (MSI/NSIS packaging, Tauri IPC on Windows 11 x64, physical workstation GPU execution) remains strictly required before installer release.

#### Implemented & Locally Verified (All 21 Planned Views Across 5 Navigation Domains)
- **Frameless Windows 11 Desktop Shell & TitleBar (`src/components/TitleBar.tsx`)**:
  - Official Horizon E `DesktopSymbol` vector brand emblem and product mark.
  - Native frameless window controls (Minimize, Maximize/Restore, Close) bound to `@tauri-apps/api/window`.
  - Dynamic hardware telemetry badge (`CUDA float16` vs `CPU int8` fallback) reflecting real hardware state.
  - Live connection beacon (`ONLINE (WATCHDOG 60s)` / `SIMULATION` / `OFFLINE`).
  - Scoped Tauri 2.0 window capabilities in `src-tauri/capabilities/default.json` (`core:window:allow-minimize`, `core:window:allow-toggle-maximize`, `core:window:allow-close`, `core:window:allow-start-dragging`).
- **Sidebar & Desktop Navigation (`src/components/Sidebar.tsx`)**:
  - Sovereign Amethyst navigation items with active accent borders, badges, and tooltips.
  - Dynamic inference telemetry indicator and status pills.
  - Explicit `(Proposed)` badge for deferred `Students` directory.
- **Home & Activity Domain (3 Views)**:
  - **Overview (`src/views/OverviewView.tsx`)**: System health, active inference worker, queue KPIs, quick action cards, zero static fallbacks.
  - **Activity Stream (`src/views/ActivityView.tsx`)**: Dual-mode toggle (Live Stream & Forensic Ledger Table), search query filter, category filter pills (`ALL`, `SUBTITLES`, `SECURITY`, `SYNC`), in-memory buffer clear/restore.
  - **Local History (`src/views/LocalHistoryView.tsx`)**: Summary KPI cards, sanitized CSV export via `Blob` and `URL.createObjectURL` with formula injection prevention (`=`, `+`, `-`, `@`), dynamic CUDA metric predicate, and clear modal.
- **Content & Studio Domain (4 Views)**:
  - **Video Library (`src/views/VideoLibraryView.tsx`)**: Grid/table view modes, video preview modal with high-contrast text overlay (`text-white/80`), details modal, upload modal, Bunny CDN token integration.
  - **Course Workspace (`src/views/CourseWorkspaceView.tsx`)**: Scoped course switcher, folder hierarchy tree, asset explorer, resource uploader, inline status banners.
  - **Curriculum Editor (`src/views/CurriculumEditorView.tsx`)**: Course catalog cards, syllabus tree, lecture editor, subtitles tab, access & publish settings.
  - **Smart Course Importer (`src/views/SmartCourseImporterView.tsx`)**: TUS 1.0.0 dropzone, standby queue, byte-level chunk resume, natural numeric sort, Bunny deduplication.
- **Local AI Lab Domain (4 Views)**:
  - **Subtitle Studio (`src/views/SubtitleStudioView.tsx`)**: Simulated audio waveform preview, forensic watermark badge `EDCLIPSE@staff`, millisecond cue editor, drag-and-drop ingestion, zero-cloud privacy footer.
  - **Transcription Queue (`src/views/SubtitleQueueView.tsx`)**: KPI summary cards, batch transcription table, sequential local worker badge, stage filter pills.
  - **Model Manager (`src/views/ModelManagerView.tsx`)**: Canonical `~/.edclipse/models` path, memory footprint gauges, quantized model cards, ALL/INSTALLED/AVAILABLE filter pills, inspect modal, terminal command feedback.
  - **Hardware Status (`src/views/HardwareStatusView.tsx`)**: Dynamic GPU VRAM/compute gauge, CUDA warning state, CPU int8 fallback, neutral probing state.
- **Governance & Operations Domain (5 Views)**:
  - **Support Desk (`src/views/SupportDeskView.tsx`)**: Split-pane ticket triage, public replies, protected internal staff notes, SLA governance.
  - **Payments Ledger & Bank Accounts (`src/views/PaymentsLedgerView.tsx`)**: Multi-currency financial ledger (PKR, INR, USD), wire review queue, institutional bank rails, receipt modal.
  - **Staff Access Matrix (`src/views/AccessMatrixView.tsx`)**: Staff directory, 360 inspector, RBAC 4.0 capability evaluation DAG, trusted device inventory with privacy masking.
  - **Audit Log Explorer (`src/views/AuditLogExplorerView.tsx`)**: Forensic actor & target filter, structured diff drawer, student PII redaction engine (IPv4/IPv6, emails).
  - **Student Directory (`src/views/PlaceholderView.tsx`)**: Preserved as proposed; verified zero `/api/desktop/students` backend endpoints exist; delegates via authenticated SSO bridge to `/admin/users`.
  - **Platform Health Bridge (`src/views/AdminPortalBridgeView.tsx`)**: Dynamic service card, operational checklist, direct authenticated SSO bridge to `/admin/health`.
- **Desktop Settings & Identity Domain (3 Views)**:
  - **Staff Authentication (`src/views/StaffAuthView.tsx`)**: OAuth 2.0 PKCE loopback, MFA assurance, device registration, single-flight refresh mutex.
  - **Desktop Settings (`src/views/SettingsView.tsx`)**: Trimodal theme selector (light/dark/system), server connection health probe, local storage cache clear, developer tab.
  - **About & Architecture (`src/views/AboutView.tsx`)**: Desktop Control Center version (1.2.3), Tauri 2.0 runtime info, sovereign local AI architecture manifest.

#### Legacy Token Eradication & Hardening
- 0 instances of hardcoded `slate-*`, `zinc-*`, `gray-*`, or `stone-*` remain across the entire `apps/edclipse-desktop/src/` directory.
- Fixed TitleBar light-theme badge contrast (`emerald-900`, `amber-900`, `rose-900`, `purple-900`).
- Replaced semantic dark text on black video surfaces in `VideoPreviewModal.tsx` with fixed light text tokens.
- Fixed `Badge.tsx` and `DesktopLogo.tsx` semantic token conformance.
- Replaced hardcoded RTX 5080 text with neutral inference hardware label in `LockedWelcomeScreen.tsx`.

#### Verification & Test Battery
- **Automated Vitest Test Suite**: 193/193 tests passed 100% GREEN across 17 test files (added `batch-6-operational-views.test.tsx` with 14 assertions).
- **TypeScript Compilation**: `tsc --noEmit` passed with 0 errors.
- **Vite Production Build**: Compiled cleanly in 2.93s with 33 optimized chunks (2,033 modules transformed).
- **Visual Proofs**: 40 pixel-perfect screenshots captured across viewports, themes, modals, and edge states in `prototypes/phase-2-8-batch-6/screenshots/`.

---

## [1.20.0] — 2026-10-22 (Squash-Merged into `main` — Commit `262eea5`)
### Phase 2.8 Batch 5: Sovereign Amethyst Web Admin, Staff Console & RBAC Governance Modernization (Squash-Merged into `main` — Commit `262eea5`)

#### Milestone Preservation & Merge Evidence
- **PR #35 Squash-Merge SHA**: `262eea5c1c592ea07422f993391b484c42f6e9f3`
- **Archival Branch**: `archive/antigravity-sovereign-amethyst-batch-5-admin-staff-console`
- **Annotated Tag**: `v1.20.0-batch5-sovereign-amethyst-verified` (referencing exact pre-merge commit `5407111dc74c905ebfa4ef8b6b4afd2b7058cc16`)
- **Pre-Merge CI Run**: Run #39735261118 (100% GREEN, 29/29 steps passed)
- **Post-Merge CI Run**: Run #39736635631 (100% GREEN, 29/29 steps passed on PostgreSQL 16 container)
- **CodeRabbit Review**: All 24 review findings remediated; 0 unresolved review threads.
- **Rule 18 Physical Gates**: All 4 physical release gates remain strictly **LOCKED / BLOCKED** (0 Contabo VPS deployments, 0 production DB migrations, 0 Bunny Stream/Storage mutations, 0 desktop installer releases).

#### Implemented & Locally Verified (All 22 Administrative Routes Across 12 Domains)
- **Executive Operations Dashboard (`src/app/admin/page.tsx`)**:
  - Sovereign Amethyst dark/light dual canvas (`dark:bg-[#09090d]`, `bg-[#f9f8f6]`) and surface cards.
  - High-density KPI cards with velocity indicators, student enrollment trajectory, and recent platform activity feed.
  - Quick action shortcuts (Create Course, Verify Transfer, Review Ticket, Command Palette).
  - Bunny Stream CDN bandwidth and storage telemetry indicators.
- **Student Learning Progress Telemetry (`src/app/admin/progress/page.tsx`)**:
  - Filterable course completion and student velocity table with DEC-020 36-40px high-density rows (`h-10 / py-2 px-4`).
  - Monospace student IDs, completion percentages, last active timestamps, and lecture progress bars.
  - Reset student progress confirmation modal bound to authoritative backend API.
- **Course Catalog Management (`src/app/admin/courses/page.tsx`)**:
  - Course inventory table with publish status badges, pricing tags (PKR, INR, USD), and enrollment metrics.
  - Accessible modal dialogs for course creation, metadata edits, and category assignment.
  - Drag-and-drop course reordering integration (`/api/admin/courses/reorder`).
- **Curriculum Asset & Lecture Studio (`src/app/admin/content/page.tsx`)**:
  - Section and lecture syllabus tree with bulk-publish and bulk-unpublish controls.
  - Interactive Bunny Video Picker modal (`BunnyVideoPickerModal.tsx`) querying Bunny Stream Library 763761.
  - Lecture Subtitles Manager modal (`LectureSubtitlesModal.tsx`) for `WebVTT`/`SRT` track upload and inspection.
  - Lecture resource attachment uploader and download test controls.
- **Dynamic Homepage Shelf Reorder (`src/app/admin/homepage/page.tsx`)**:
  - Interactive shelf management studio with reorder controls and visibility toggles.
  - Audience targeting tags (All, Guests Only, Active Subscribers, Regional).
  - Draft preview mode and authoritative save binding (`/api/admin/homepage`).
- **Knowledgebase FAQ Administration (`src/app/admin/faq/page.tsx`)**:
  - Category-filtered FAQ table (Billing, Membership, Security, Video) with inline priority reordering.
  - Add/Edit FAQ modal with rich markdown preview and publication status toggles.
- **Specialized Learning Tracks (Decommissioned) (`src/app/admin/tracks/page.tsx`)**:
  - Formal decommissioning notice preserving architectural history without confusing platform operators.
  - Direct navigation bridge returning to Course Catalog (`/admin/courses`).
- **Multi-Rail Financial Ledger & Wire Verification (`src/app/admin/payments/page.tsx`)**:
  - Multi-rail order ledger (SafePay, Manual Bank Wire, NowPayments Crypto, Internal Wallet) with DEC-020 density.
  - Fixed regional billing residency enforcement: Pakistan PKR ₨, India INR ₹, Global USD $.
  - Bank Wire Verification drawer with proof-of-payment receipt viewer, amount reconciliation, and rejection reason prompt.
  - Pessimistic row-locking workflow (`POST /api/admin/payments/verify`) with atomic status transition.
  - Manual payment recording modal bound to authoritative student residency currency.
- **30-Day Membership Tiers & Quotas (`src/app/admin/membership-tiers/page.tsx`)**:
  - Server-authoritative tier configurations (Starter, Core, Plus, Elite, Unlimited) with 30-day quota allowances.
  - Regional pricing matrix cards (PKR, INR, USD) with zero client-side tier mutation.
  - Tier editing modal with validation against DEC-026, DEC-027, and DEC-030 rules.
- **Course Access Matrix (`src/app/admin/access-matrix/page.tsx`)**:
  - Interactive course-to-tier entitlement grid mapping tier access rights.
  - Visual differentiation between included tier access and individual credit redemption requirements.
  - Batch entitlement save controls bound to `/api/admin/access-matrix`.
- **Promotional Offers & Coupons (`src/app/admin/offers/page.tsx`)**:
  - Active promotional campaigns and coupon code table with redemption limits and expiration dates.
  - Create/Edit offer modal supporting percentage and fixed-amount discounts across regional currencies.
- **Loyalty Rewards & Ambassador Rules (`src/app/admin/rewards/page.tsx`)**:
  - Ambassador points rules engine, point-earning multipliers, and referral reward configurations.
  - Authoritative loyalty catalog editor for course credits and subscription discounts.
- **Student & Account Directory (`src/app/admin/users/page.tsx`)**:
  - Filterable directory (All, Active, Pending Review, Unverified, Suspended, Rejected) with fast search.
  - DEC-020 table rows displaying student avatar, email, residency, wallet balance, and registration date.
  - Batch selection controls and CSV export integration.
- **360 User Inspector (`src/app/admin/users/[id]/page.tsx`)**:
  - Comprehensive student inspector hero with verified residency badge, wallet balance, and subscription status.
  - Multi-tab panels: Enrolled Courses, Order History, Active Web Sessions (with masked IPs), Authorized Desktop Devices, and Security Audit Trail.
  - Account status mutation modal (Approve, Reject, Suspend, Reactivate) with mandatory audit reason.
  - Wallet adjustment modal (Credit/Debit) with pessimistic locking and tamper-evident audit logging.
  - Complimentary course enrollment modal (ad-exempt DEC-029).
- **RBAC Platform Team & Per-User Overrides (`src/app/admin/platform-team/page.tsx`)**:
  - Staff directory with system roles (`SUPER_ADMIN`, `ADMIN`, `SUPPORT_STAFF`, `CONTENT_CREATOR`, `BILLING_STAFF`).
  - Break-Glass emergency access status indicator with countdown timer and session revocation.
  - Custom Role Builder modal (`CustomRoleBuilderModal.tsx`) and Console Access Designer (`ConsoleAccessDesigner.tsx`).
  - Strict RBAC 4.0 capability gating: zero persona switching controls in production code.
- **Staff Support Console & SLA (`src/app/admin/support/page.tsx`)**:
  - Multi-agent support ticket queue with SLA indicators (Urgent, High, Normal, Low) and status tabs.
  - Two-pane ticket console with live message thread, staff reply composer (internal notes vs student messages), and attachment viewer.
  - SLA policy configuration modal (`SlaPolicyModal.tsx`) and expired attachment purge button.
- **Security Forensic Audit Log Explorer (`src/app/admin/audit/page.tsx`)**:
  - High-density forensic event log table with DEC-020 row height and monospace timestamps, actor IDs, IP addresses, and action types.
  - Event detail slide-over drawer displaying structured state diffs (`before` vs `after`) with field-level sensitive data redaction.
  - Actor filter, date range picker, and tamper-evident pagination.
- **One-Time Free Trial Review Queue (`src/app/admin/trial-reviews/page.tsx`)**:
  - Pending trial requests queue for student account verification.
  - 1-click Approve and Reject actions with automated email notification triggers.
- **Emergency Owner Claim Workflow (`src/app/admin/claim-owner/page.tsx`)**:
  - 3-step security verification wizard for emergency root platform ownership recovery.
  - Server-side environment key validation and break-glass logging.
- **System Health & Diagnostics (`src/app/admin/health/page.tsx`)**:
  - Real-time service connectivity cards (PostgreSQL 16, Caddy 2.8, Bunny Stream CDN, SafePay, NowPayments).
  - Database pool statistics, response latency gauges, and memory utilization monitors.
- **Regional Pricing & Site Settings (`src/app/admin/settings/page.tsx`)**:
  - Regional pricing matrix editor (PKR ₨, INR ₹, USD $) and minimum wallet top-up thresholds.
  - Platform maintenance mode toggle, email SMTP settings, and Bunny Stream CDN library configuration.
- **Feature Flags & Maintenance Mode (`src/app/admin/features/page.tsx`)**:
  - Granular feature flag toggles (Beta Features, SSO, Crypto Payments, Ad Placements) with audience scoping.
  - Global emergency maintenance mode toggle with customizable student-facing banner.

#### Shared Administrative Shell & Supporting Modals/Drawers
- Modernized `src/app/admin/layout.tsx` and `src/components/admin/AdminNav.tsx` with collapsible sidebar (72px to 260px), domain categorization, active route highlighting, and trimodal theme toggle.
- Command Palette (`CommandPalette.tsx`) with fuzzy navigation search across all 22 admin routes (`Ctrl+K` / `Cmd+K`).
- Sensitive action protection with `LockedControl.tsx`, `ApprovalCenter.tsx`, `BreakGlassBanner.tsx`, and `BranchCeilingModal.tsx`.
- Full modal suite: `BunnyBulkImportModal.tsx`, `BunnyVideoPickerModal.tsx`, `LectureSubtitlesModal.tsx`, `CustomRoleBuilderModal.tsx`, `ConsoleAccessDesigner.tsx`, `SlaPolicyModal.tsx`, `Staff360Drawer.tsx`, and `TeamArchiveModal.tsx`.

#### Automated Verification & Code Quality
- **TypeScript**: `npx tsc --noEmit` passed with **0 errors**.
- **Next.js Production Build**: `pnpm build` completed successfully in 6.4s; all 39 static and dynamic routes generated cleanly.
- **Comprehensive Batch 5 Regression Battery**: `tests/test_phase_2_8_batch_5_admin_staff_console_regression.ts` passed **40/40 assertions across 16 gates 100% green**.
- **Prior Regression Batteries**: Batch 3 (12/12 passed), Batch 4 (21/21 passed) — **Cumulative Phase 2.8: 281/281 passed**.
- **CodeRabbit Review Remediation**: Resolved all 24 review findings against main branch diff across color contrast, Tailwind variant prefixing, and production error boundary testing. Zero unresolved or blocking findings remain.
- **Rule 18 Physical Gates**: All 4 release gates remain **OPEN / BLOCKED**. Zero Contabo VPS deployments, zero production database migrations, zero desktop installer releases.

## [1.19.0] — 2026-10-22 (Squash-Merged into `main` — Commit `2a6990e`)
### Phase 2.8 Batch 4: Sovereign Amethyst Student Account, Digital Wallet, Rewards & Support/Legal Modernization

#### Implemented & Locally Verified (Student Account & Security)
- **Student Account & Profile (`src/app/account/page.tsx`)**:
  - Full-page Sovereign Amethyst layout with dual-theme (dark & light) support (`bg-stone-50 dark:bg-[#09090d]`, `bg-white dark:bg-[#12121a]`).
  - Verified institutional residency indicator (`PK (Pakistan)`, `IN (India)`, `GLOBAL`) and wallet currency tag.
  - 30-Day membership allowance card with renewal countdown (DEC-026 & DEC-027) and dedicated "No Expiry" label for Unlimited tier accounts.
  - Enrolled courses progress summary with real access status (`Access Active` / `Access Expired`) and direct continue-learning player jumps.
  - Contract Exception #1: Display name editing modal disabled with informative notice referencing institutional identity verification policy and linking to `/support`.
- **Account Security & Device Sessions (`src/app/account/security/page.tsx`)**:
  - Dual-theme Sovereign Amethyst security shield overview.
  - RFC 6238 TOTP two-factor enrollment with Step-Up verification modal.
  - Email OTP verification with cooldown countdown timer.
  - 64-bit single-use backup recovery codes with `.txt` export.
  - Device concurrency policy radio controls (Single vs Two Devices).
  - Active web sessions inventory from `GET /api/auth/sessions` with masked IPs (`182.185.xxx.xxx`) and remote termination modal (`DELETE /api/auth/sessions`).
  - Authorized desktop applications panel (`GET /api/auth/desktop-devices`) with remote revocation modal (`DELETE /api/auth/desktop-devices`).
  - 30-Day trusted browsers inventory with revocation controls.
  - Emergency Sign Out Everywhere modal revoking all other browser sessions and desktop applications while preserving current active browser session.

#### Implemented & Locally Verified (Wallet, Rewards, Support & Legal)
- **Digital Wallet & Transaction Ledger (`src/app/wallet/page.tsx`)**:
  - **Mandatory Billing Residency Rule**: Student wallet currency strictly locked to verified residency (Pakistan PKR ₨, India INR ₹, Global USD $); zero client currency switcher controls.
  - Pending top-up banner (`UNDER_REVIEW`) with atomic cancellation modal (`POST /api/wallet/topup/cancel`) enforcing single pending request invariant.
  - Top-up modal (`POST /api/wallet/topup`) supporting SafePay, manual bank wire, and NowPayments crypto with regional limits (PKR: ₨500–₨200,000; INR: ₹200–₹100,000; USD: $5–$1,000).
  - Authoritative transaction history ledger table bound to genuine backend records from `GET /api/wallet`. Zero prototype transactions or sample bank receipts in production.
- **Rewards, Loyalty & Referrals (`src/app/rewards/page.tsx`)**:
  - Loyalty balance hero and ambassador earning rules guide.
  - Personal referral code and link with 1-click copy toast notification.
  - Privacy-masked referrals table (`u***@***.com`).
  - Authoritative rewards redemption catalog strictly sourced from server catalog (`GET /api/loyalty`, Contract Exception #2) with active subscriber protection.
- **Student Support Desk (`src/app/support/page.tsx`)**:
  - Single unresolved ticket invariant alert banner.
  - Live threaded SSE message stream (`/api/support/[id]/events`) with adaptive polling fallback.
  - Staff vs student message bubble styling with verified staff badges.
  - Screenshot attachment viewer with data retention policy badge.
  - Reply composer with image upload preview and enlarged image modal.
  - New support ticket modal enforcing the single open ticket invariant.
- **Searchable FAQ & Rate-Limited Contact (`src/app/faq/page.tsx` & `src/app/contact/page.tsx`)**:
  - Category-filtered FAQ accordion (Billing, Membership, Security, Video) with accessible WAI-ARIA controls.
  - Rate-limited contact inquiry form with live 24-hour cooldown timer (`formatCooldown`).
  - Multi-channel support cards (Support Desk, Discord Community, Direct Email).
- **Legal Repositories (`src/app/terms/page.tsx`, `src/app/privacy/page.tsx`, `src/app/copyright/page.tsx`)**:
  - Full-page Sovereign Amethyst typography containers with dual-theme readability.
  - Contract Exception #4: 100% of approved legal clauses, wording, forensic watermarking notices (`EDCLIPSE@username`), wallet non-refundability terms, and DMCA notice procedures preserved verbatim.

#### Archival Preservation & Pull Request Closure
- **Archival Annotated Tag**: `v1.19.0-batch4-sovereign-amethyst-verified` (commit `d7f26a7774b02fe63b06b8ad51600d98c07d2729`).
- **Archival Branch**: `archive/antigravity-sovereign-amethyst-batch-4-account-wallet-rewards` (commit `d7f26a7774b02fe63b06b8ad51600d98c07d2729`).
- **Squash-Merged into `main`**: PR #34 (Commit `2a6990e94aefa6681ef90bd05f8d68c60298519d`).
- **Automated Verification**:
  - TypeScript typecheck: 0 errors (`tsc --noEmit`).
  - Next.js production build: 39/39 routes compiled cleanly with 0 errors (`next build`).
  - Cumulative Phase 2.8 Regression Assertions: **241/241 PASSED, 0 FAILED** (Batch 1: 109, Batch 2: 20, Batch 3: 12, Batch 4: 21, Financial & DEC: 29, Middleware: 50).
  - CodeRabbit CLI Review: 7/7 findings remediated across contrast, course access status, prototype navigation, and URL encoding.
  - GitHub Actions Pre-Merge CI Run #39719833279: **100% GREEN** on PostgreSQL 16 container.
  - GitHub Actions Post-Merge CI Run #39721471042: **100% GREEN** on PostgreSQL 16 container.
- **Rule 18 Governance Invariant**: Zero Contabo VPS deployments, zero database schema mutations, zero desktop installer publications. All 4 physical release gates remain OPEN.

## [1.18.0] — 2026-10-22 (Squash-Merged into `main` — Commit `2f5407b`)
### Phase 2.8 Batch 3: Sovereign Amethyst Learner Space Modernization (Stage 2: Local UI Implementation)

#### Implemented & Locally Verified (Workstream A — Authentication & Onboarding)
- **Learner Registration (`src/app/register/page.tsx`)**:
  - Modernized with Sovereign Amethyst tokens (`bg-stone-50 dark:bg-[#09090d]`, elevated card `bg-white dark:bg-[#12121a]`, borders `border-stone-200 dark:border-[#272732]`).
  - Integrated dynamic 4-segment password strength meter (Weak, Fair, Good, Sovereign Grade).
  - Explicit Registration Consent: `termsAgreed` strictly initialized to `false` with `required` checkbox enforcement and submit-button disabling until active student consent is provided.
  - Aligned Referral Code Messaging: replaced prototype bonus promise with accurate referral linking notice, preserving DEC-027 pause and DEC-030 baseline tier allowance protections.
  - Preserved `POST /api/auth/register` and seamless redirect to `/account-status`.
- **Account Verification & Status Center (`src/app/account-status/page.tsx`)**:
  - Implemented 4-stage lifecycle stepper (`Account Created` → `Email Verification` → `Admin Review` → `Platform Access`).
  - Modernized all 7 account states (`UNVERIFIED`, `PENDING`, `ACTIVE`, `REJECTED`, `SUSPENDED`, `DELETED`, `UNAUTHENTICATED`).
  - Preserved automatic query token verification, 60s cooldown resend timer, Discord admissions support card, and bounded 5s status polling.
- **Membership & Regional Pricing Tiers (`src/app/subscribe/page.tsx`)**:
  - Enforced the **Mandatory Billing Rule**: student payment currency is permanently locked to assigned billing residency (Pakistan PKR ₨, India INR ₹, Global USD $); eliminated all student currency switcher controls.
  - Dynamically consumed `initialAllowance`, `renewalAllowance`, `formattedPrice`, and `durationDays` from server-authoritative `/api/membership/tiers`.
  - Preserved single active plan identification, wallet checkout flow, multi-rail `CheckoutModal`, `ConfirmModal`, and order confirmation receipts.

#### Implemented & Locally Verified (Workstream B — Student Learning Space & Cinema Player)
- **My Learning Dashboard (`src/app/my-learning/page.tsx` & `src/app/StudentDashboardClient.tsx`)**:
  - Modernized with Welcome Hero, debounced live search with keyboard-navigable suggestions dropdown.
  - Continue Watching Hero card with last-watched lecture title and seek position resume.
  - Status filter tabs (All, In Progress, Completed, Not Started) and collapsible topic/category filter drawer.
  - Course cards with progress percentage and direct player link.
- **Personal Course Library (`src/app/my-learning/library/page.tsx` & `src/components/learning/PersonalLibraryClient.tsx`)**:
  - Dedicated enrolled library interface with search, status filtering, multi-option sorting (recent, title, progress), and paginated load more.
- **Cinema Learning Player (`src/app/learn/[slug]/[lectureId]/page.tsx` & `src/app/learn/[slug]/[lectureId]/LearnPlayerClient.tsx`)**:
  - Preserved permanent cinema stage, Bunny Stream video delivery, and drifting anti-piracy forensic watermark.
  - Modernized header navigation, ONE-WAY Mark Done button, lecture bookmarking toggle, Previous/Next navigation, and collapsible curriculum syllabus sidebar (`CourseSidebar.tsx`).
  - Overview tab with study materials attachment cards, in-app modal preview, and download links.
  - Integrated timestamped lecture note-taking (`LectureNotes.tsx`).
- **Revision Bookmarks (`src/app/bookmarks/page.tsx`)**:
  - Modernized bookmarked lectures gallery with timestamp deep links directly into the player.
- **Study Notes Notebook (`src/app/notes/page.tsx`)**:
  - Centralized study notes interface with course and lecture links, timestamp seek pills, note deletion, and Markdown styling.
- **Global Styles (`src/app/globals.css`)**:
  - Added `.btn-specular` highlight sheen animation utility.

#### Automated Verification Battery & CodeRabbit Remediation
- TypeScript typecheck (`npx tsc --noEmit`): Passed with **0 errors**.
- Next.js production build (`npm run build`): All 39 static and dynamic routes compiled successfully with **0 errors**.
- Focused Batch 3 Regression Battery (`tests/test_phase_2_8_batch_3_learner_space_regression.ts`): Passed **12/12 gates 100% green**.
- Middleware & Entitlement Suite (`tests/test_middleware_routing_dec_025.ts`): Passed **50/50 tests 100% green**.
- Starter Credit Pause Engine (`tests/test_dec_027_starter_credit_pause.ts`): Passed **5/5 tests 100% green**.
- Playwright Visual Proofs (`scripts/capture_batch_3_screenshots.ts`): Captured all 26 high-resolution viewports (320px–1920px).
- CodeRabbit Review Remediation: Resolved all 5 review recommendations (Elite 8/5 DEC-030 verification, dynamic residency badge fallback in `/subscribe`, password hint accuracy, environment-variable artifact paths, and project status table accuracy). Zero remaining blocking findings.
- GitHub Actions CI Run [#39655468564](https://github.com/immgroot/Edclipse/actions/runs/39655468564) passed **100% GREEN** on PostgreSQL 16 container across all 25 jobs.
- Draft Pull Request: [PR #33](https://github.com/immgroot/Edclipse/pull/33) opened on GitHub against `main`.
- Invariant Rule 18 hold strictly maintained: zero production migrations, zero VPS deployments, zero installer releases. All 4 physical release gates remain OPEN.

## [1.17.0] — 2026-10-21 (Squash-Merged into `main` — Commit `798d79c`)
### Phase 2.8 Batch 2: Sovereign Amethyst Storefront Modernization (DEC-025 Workstream A) & Business Policies (DEC-026 through DEC-030)

#### Implemented & Locally Verified (Workstream B — Business Policies DEC-026 through DEC-030)
- **Course Credit Redemption Duration (`DEC-028` — Commit `6b084c2`)**:
  - Eliminated membership cycle truncation bug in `src/app/api/courses/[slug]/enroll/route.ts`.
  - Redeemed credits grant strictly 30 full days of course access (`Enrollment.expiresAt = now + 30 days`) independent of membership expiration.
  - Course access remains fully active in `course-access-resolver.ts` and `auth-server.ts` after membership month ends, preserving all notes, bookmarks, and learning progress.
- **Starter Credit Issuance Pause & Resume (`DEC-027` — Commit `a985517`)**:
  - Created `src/lib/starter-tier.ts` to govern Starter tier credit lifecycle.
  - Pauses rolling Starter credit issuance while a qualifying paid subscription (Core, Plus, Elite) is active.
  - Invariant: Zero deferred credits accumulate during pause (no debt stacking).
  - Deterministic resume: post-expiry 30-day rolling cycle anchors to subscription expiration date without backlog stacking.
- **Admin-Configurable Tier Initial & Renewal Allowances (`DEC-030` — Commit `5c85ef7`)**:
  - Created `src/lib/membership-allowances.ts` establishing baseline catalog quotas: Starter (1/1), Core (2/1), Plus (5/3), Elite (8/5).
  - Wired into `membership-purchase.ts`, `fulfillment-service-5-0.ts`, and `api/membership/tiers/route.ts`.
  - Anti-exploit: Checks prior tier subscription records to grant renewal allowance (1/3/5) on re-subscription, preventing repeated initial bonus exploits.
- **Manual-Only Subscription Renewal Policy (`DEC-026` — Commit `023856e`)**:
  - Created `src/lib/membership-renewal.ts` establishing immutable `MANUAL_RENEWAL_ONLY` platform policy; rejects automated non-interactive debits.
  - Implemented idempotent `checkAndSendPreExpiryNotification` alert dispatching in-app notification when &le; 3 days remain.
  - Ensured student monetary wallet balance is never silently debited on subscription expiration.
- **Server-Authoritative Ad Exemption for Paid Purchases (`DEC-029` — Commit `a629746` + `4cd094a`)**:
  - Exposed `isAdExempt: boolean` in `video-delivery.ts` playback metadata and `courses/[slug]/route.ts` entitlement payload.
  - Directly purchased courses (cash, card, wire, or wallet) are 100% ad-free during valid access periods, even on Starter accounts.
- **Automated Verification Battery (100% green)**:
  - 180 unit and integration assertions passing across 8 hermetic suites:
    * `tests/test_dec_028_redemption_duration.ts`: 5/5 PASSED
    * `tests/test_dec_027_starter_credit_pause.ts`: 5/5 PASSED
    * `tests/test_dec_030_membership_allowances.ts`: 7/7 PASSED
    * `tests/test_dec_026_manual_renewal.ts`: 4/4 PASSED
    * `tests/test_dec_029_ad_exemption.ts`: 5/5 PASSED
    * `tests/test_batch_2_storefront_ui.ts`: 20/20 PASSED
    * `tests/test_batch_1_refinements.ts`: 109/109 PASSED
    * `tests/test_theme_initialization_and_persistence.ts`: 25/25 PASSED
  - Real Playwright Chromium E2E (`tests/test_storefront_playwright_e2e.ts`): 35/35 PASSED across 7 scenarios against running Next.js instance on port 3014.
  - Next.js production build: 39/39 routes compiled successfully with 0 errors.

- **Phase 2.8 Batch 2 Squash-Merged to `main` (Commit `798d79c`)**:
  - Exact pre-merge verified baseline preserved at immutable annotated tag `v1.17.0-batch2-sovereign-amethyst-verified` and dedicated branch `archive/antigravity-sovereign-amethyst-batch-2-storefront` at commit `d192c5f`.
  - Remote references verified on GitHub via `git ls-remote origin`.
  - PR #32 squash-merged into `main` at commit `798d79c`. Post-merge CI Run #130 passed 100% GREEN.
  - Draft PR [#32](https://github.com/immgroot/Edclipse/pull/32) updated from `feat/ui-phase-2-8-batch-2-storefront-design` against `main` at head commit `5f18377`.
  - GitHub Actions CI passed **100% GREEN** across all jobs including the real PostgreSQL 16 Credit Redemption Concurrency Battery (`scripts/test_credit_redemption_real_postgres_concurrency.ts`).
  - Pessimistic row locking (`SELECT FOR UPDATE`), idempotent duplicate resolution, and WAL rollback verified against real PostgreSQL 16 container.
  - Prioritized student status enforcement in `src/middleware.ts` ensuring non-active accounts (PENDING/SUSPENDED) are strictly restricted to `/account-status` and 403 on API routes.
  - Restricted course public API whitelist strictly to overview routes (`GET /api/courses` and `GET /api/courses/[slug]`), enforcing 401 on subroutes (`/enroll`, `/purchase`, `/trial`, `/reviews`, `/manage`, `/admin-edit`).
  - Added concurrency and pessimistic row locking verification suite (`tests/test_dec_028_concurrent_redemptions.ts`): 3/3 PASSED.
  - Added routing and security policy verification suite (`tests/test_middleware_routing_dec_025.ts`): 50/50 PASSED.
  - Harmonized Edclipse 7.0 Phase 1 test suite (`scripts/test_edclipse_7_0_phase_1.ts`) with DEC-025 storefront routing.
  - CodeRabbit automated PR review completed across all 51 changed files with **0 blocking findings**.
  - All 4 physical release gates remain OPEN under Invariant Rule 18.

#### Implemented & Locally Verified (Workstream A — Storefront UI Modernization)
- **Global Navigation (`src/components/Navbar.tsx`)**:
  - Upgraded navigation bar to trimodal Sovereign Amethyst styling (`bg-white/90 dark:bg-[#12121a]/90 backdrop-blur-md border-b border-stone-200 dark:border-[#272732]`).
  - Added direct link to `/courses` Catalog in main navigation with `Layers` icon.
  - Added unauthenticated visitor "Sign In" button linking to `/login`.
  - Modernized wallet balance pill, membership status chip, and mobile menu dropdown with high-contrast trimodal tokens.
- **Storefront Homepage (`src/app/page.tsx`, `DiscoveryStorefront.tsx`, `CourseCollectionSection.tsx`)**:
  - Upgraded canvas container to trimodal `bg-stone-50 dark:bg-[#09090d] text-stone-900 dark:text-zinc-100`.
  - Strictly enforced 8-course shelf limit (4 columns × 2 rows on desktop: `grid-cols-1 sm:grid-cols-2 lg:grid-cols-4`, `limit: 8`, `Math.min(limit, 8)`).
  - Upgraded course cards to approved Batch 1 `CourseCardBase` primitive (16:9 thumbnail, canonical Horizon E fallback vector mark, `PriceBadge`, and `MembershipChips`).
  - Modernized Hero slide carousel, category chips, topic filter pills, and search input with Sovereign Amethyst tokens.
- **Course Catalog (`src/app/courses/page.tsx`, `CourseCatalogClient.tsx`)**:
  - Upgraded canvas container to trimodal `bg-stone-50 dark:bg-[#09090d]`.
  - Added horizontal scrolling category pills and accessible search & filter controls.
  - Implemented accessible mobile filter drawer (`#catalog-mobile-filter-drawer`) with backdrop, focus trap, `Esc` key dismissal, and body scroll lock.
  - Rendered course catalog grid in 4 desktop columns using `CourseCardBase`.
  - Enhanced empty results state and trimodal pagination controls.
- **Course Overview Details (`src/app/courses/[slug]/page.tsx`, `CourseOverviewClient.tsx`)**:
  - Structured responsive 2:1 desktop layout with sticky pricing rail (`lg:sticky lg:top-24`) and stacked mobile pricing card (`order-first lg:order-none`).
  - Added Competencies & Learning Outcomes section.
  - Upgraded Curriculum Accordion with WAI-ARIA semantics (`aria-expanded`, `aria-controls`, `role="region"`).
  - Added genuine `FREE PREVIEW` badge with playable preview links for preview lectures, and `Locked` indicator for non-preview lectures.
  - Upgraded Verified Student Reviews & Ratings section, star breakdown bars, and review form with trimodal tokens.
- **Automated Verification & Build**:
  - Web & Desktop TypeScript: 0 errors (`npx tsc --noEmit`).
  - Batch 1 Refinements: 109/109 assertions passed (`tests/test_batch_1_refinements.ts`).
  - Theme Initialization & Persistence: 25/25 assertions passed (`tests/test_theme_initialization_and_persistence.ts`).
  - Batch 2 Storefront UI Integration: 20/20 assertions passed (`tests/test_batch_2_storefront_ui.ts`).
  - Production Build: Next.js clean build across all 39 static and dynamic routes.
  - Visual Proof: Captured all 20 Batch 2 visual proofs in `brain/screenshots/`.
- **Governance Invariant Hold**:
  - Stopped for founder review at Workstream A checkpoint before starting Workstream B (DEC-026 through DEC-030).
  - Zero VPS deployment, zero installer publication, release gates remain OPEN under Rule 18.

#### Added & Enhanced (Storefront Design Exploration & Business Architecture)
- **Sovereign Amethyst Storefront Prototype Studio (`prototypes/phase-2-8-batch-2/index.html`)**:
  - Implemented standalone interactive prototype studio for Homepage, Course Catalog, Course Detail, and Checkout modal.
  - Strict 8-course shelf limit (4×2 desktop grid, 2-col tablet, 1-col mobile) eliminating vertical scroll walls.
  - Top horizontal category and access filter pills, responsive card grid, and interactive pagination.
  - Accessible mobile catalog filter drawer (`#catalog-mobile-filter-drawer`) with keyboard `Esc` and backdrop click dismissal.
  - Interactive simulation toggles: Amethyst skeleton shimmer loading state and empty search results state.
  - Dedicated 3-ledger header: Course-Access Credits (Fixed 1-Credit Invariant), Monetary Wallet Balance, and Membership Status.
  - Regional pricing preview switcher (USD $, PKR Rs, INR ₹) illustrating geographic currency binding.
  - Captured 20 high-resolution visual proofs across desktop, tablet, mobile (375px/320px), drawer, PKR pricing, and skeleton states.
- **Founder Business Policy Confirmations (`DEC-026` through `DEC-030`)**:
  - `DEC-026` (`OPEN-DEC-01`): Manual subscription renewal only for initial release. No recurring auto-charges every 30 days. Pre-expiry notifications via existing notification channels. Zero silent wallet debits.
  - `DEC-027` (`OPEN-DEC-02`): Pause Starter credit issuance while active paid membership exists. Do not accumulate deferred credits. Resume deterministically post-expiry without disrupting existing course access or learning history.
  - `DEC-028` (`OPEN-DEC-03`): Course credit redemption grants strictly **30 full days** from timestamp of redemption (`Enrollment.expiresAt = now + 30d`), independent of membership cycle boundaries. Learning progress, notes, and bookmarks remain preserved post-expiry.
  - `DEC-029` (`OPEN-DEC-04`): Individually purchased courses are **100% ad-free** during valid access period, even on Starter accounts.
  - `DEC-030` (`OPEN-DEC-05`): Initial membership catalog configuration confirmed: Starter (Free, 1/1), Core ($2.49 / Rs 400, 2 initial / 1 renewal), Plus ($3.99 / Rs 699, 5 initial / 3 renewal), Elite ($7.49 / Rs 1,499, 8 initial / 5 renewal). Allowances are admin-configurable; no buyer currency toggles.
- **Codebase Forensic Audit & Implementation Roadmapping**:
  - Audited existing billing, enrollment, entitlement, and playback engines.
  - Discovered critical enrollment expiration discrepancy in `src/app/api/courses/[slug]/enroll/route.ts` (currently setting `expiresAt: activeSub.expiresAt` vs `DEC-028` 30-day requirement).
  - Traced additional allowances (1/3/5) to subsequent 30-day manual renewal allowances.
  - Updated Rule 17 documentation across 10 core specification files.
  - Maintained Invariant Rule 18 release hold: zero production routes modified; no merge to `main`; no VPS deployment; no desktop installer publication.

## [1.16.0-dev] — 2026-10-20 (Delivery Branch: `feat/ui-phase-2-8-batch-1-sovereign-amethyst`, PR #31)
### Phase 2.8 Batch 1: Sovereign Amethyst Shared UI Foundation & Foundational Primitives (DEC-024 / DEC-024.1)

#### Added & Enhanced (Shared UI Primitives & Design System Foundation)
- **Sovereign Amethyst Reusable UI Primitives (`src/components/ui/`)**:
  - `Button.tsx`: Full variant spectrum (`primary`, `secondary`, `outline`, `ghost`, `danger`, `brand-subtle`) across 4 sizes (`sm`, `md`, `lg`, `icon`). Light-mode primary tuned to deep Imperial Amethyst (`#6d28d9`, 7.10:1 contrast). Disabled states enforce readable labels (>= 3.0:1 contrast) with suppressed hover/shadow effects. Exported `getButtonClassName` for semantic `<Link>` integration without nested interactive `<button>` elements.
  - `Badge.tsx`: Added dedicated `variant="overlay"` (crisp white on dark backdrop with subtle blur) and `variant="overlay-brand"` (violet accent on dark backdrop) for media overlays.
  - `Card.tsx`: Compound architecture (`CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter`) with responsive padding and border styling across themes.
  - `Input.tsx` & `Textarea.tsx`: React 19 `useId()` integration for deterministic `htmlFor`/`id` linkage, `aria-invalid="true"`, `aria-describedby` error linkage, and error messages with `role="alert"`. Slate 500 (`#64748b`) placeholder satisfying WCAG 2.1 SC 1.4.3 Level AA Text Contrast.
  - `Select.tsx`: Accessible select primitive with custom chevron icon, deterministic label linkage, and error states.
  - `SearchInput.tsx`: Accessible search control with clear button (`aria-label="Clear search"`), focus restoration to input on clear click, WebKit cancel pseudo-element suppression, and custom keyboard interaction.
  - `Checkbox.tsx`: Controlled, uncontrolled (`defaultChecked`), and indeterminate state support with synchronized `internalChecked` and visual checkmark indicator.
  - `Radio.tsx`: Coordinated radio group synchronization architecture via module-level `radioGroupRegistry` (`registerRadio` & `notifyRadioGroup`), `innerRef.current.checked` DOM tracking, native DOM `change` event listener, and form `reset` listener restoring initial `defaultChecked`.
  - `Tabs.tsx`: WAI-ARIA tabset primitive with roving `tabIndex`, arrow navigation, disabled tab skipping, and home/end jump keys. Added compound `TabsContainer` context with matching `aria-controls` and `aria-labelledby` IDs.
  - `CourseCardBase.tsx`: Semantic `<article>` card with non-nested interactive structure (independent title and thumbnail links with accessible labels and visible focus rings). Reuses canonical `HorizonESymbol` vector mark from `@/components/brand/EdclipseLogo.tsx` for branded empty thumbnail artwork, with dynamic collision-free SVG pattern IDs (`card-grid-${cardInstanceId}`).
  - `EmptyState.tsx`: Reusable empty state component supporting icon, title, description, and action button slots.
  - `index.ts`: Central barrel export for all UI primitives.
- **Desktop Primitives & Design Token Harmonization (`apps/edclipse-desktop`)**:
  - Harmonized `Badge`, `Button`, `Card`, `Input`, `Select`, and `SearchInput` in `apps/edclipse-desktop/src/components/ui/` with web styling tokens.
  - Modernized `apps/edclipse-desktop/src/views/AboutView.tsx` with async clipboard copy (`await navigator.clipboard.writeText`) and unmount timer cleanup.
- **Controlled Representative Surface Integration**:
  - Web `/login`: Modernized form controls and primary CTA.
  - Web `/notes`: Integrated `Card`, `Badge`, `Button` (`getButtonClassName` on `<Link>`), and `EmptyState`.
  - Admin Navigation (`AdminNav.tsx`): Restyled staff identity on fixed dark sidebar to high-contrast `text-zinc-100` (>18:1 contrast) and appearance switcher to dark surface tokens.
- **Visual Verification & Test Batteries**:
  - Created interactive prototype studio in `prototypes/phase-2-8-batch-1/index.html` and captured 16 high-resolution visual proofs across studio, mobile (375px & 320px), and real app surfaces in both dark and light modes.
  - `tests/test_batch_1_refinements.ts`: 109/109 assertions passing (100% green).
  - Desktop Vitest battery: 15/15 files, 162/162 tests passing (100% green).
- **Merge & Governance**:
  - PR #31 squash-merged into `main` at commit `e46cfdd` under DEC-024 / DEC-024.1.
  - Post-merge GitHub Actions CI Run #39478067236 passed 100% green.
  - Rule 18 release hold active: no production deployment to Contabo VPS, no Windows desktop installer release, four physical release gates remain OPEN.

## [1.15.0-dev] — 2026-10-20 (Delivery Branch: `feat/brand-horizon-e-implementation`, PR #30)
### Phase 2.8: Official Horizon E Brand Identity & Zero-FOUC Trimodal Theme Pipeline (DEC-023)

#### Added & Enhanced (Brand Identity & Theming Infrastructure)
- **Official Horizon E Brand Identity (DEC-023)**:
  - Formally implemented founder-approved Concept 2 — Horizon E (Refined) across web and desktop platforms.
  - Generated pure-vector SVG master assets (10 files) with zero embedded bitmaps: standalone symbol (`dark`, `light`, `mono-black`, `mono-white`), horizontal lockups, stacked lockups, and app icon squircles.
  - Generated complete raster and ICO asset suite: multi-resolution `favicon.ico` (16, 32, 48, 128, 256), `icon.ico` for Windows desktop, Apple touch icon, PWA icons, maskable icons, and Open Graph card (`edclipse-og-preview.png`).
  - Implemented centralized, reusable `<EdclipseLogo />` (web) and `<DesktopLogo />` (desktop) supporting CSS-driven dark/light theme switching with 100% SSR hydration fidelity.
  - Replaced legacy amber sparkles desktop sidebar placeholder with official `DesktopSymbol` in `Sidebar.tsx` and `AboutView.tsx`.
- **Zero-FOUC Trimodal Theme Pipeline**:
  - Exported canonical resolution helpers `parseTheme`, `resolveEffectiveTheme`, and `applyThemeToDOM` from `src/components/theme/ThemeProvider.tsx`.
  - Synchronized inline pre-paint `<script>` in `src/app/layout.tsx` to match the canonical resolution policy across all 14 input/OS matrix combinations without hydration discrepancies.
  - Isolated system-mode media query listener on mount when explicit user theme preference is stored.
  - Resilient cross-tab storage synchronization safely normalizing cleared (`null`) and invalid storage values to `"system"`.
  - Upgraded input and textarea placeholder text color to `#64748b` (Slate 500), achieving 4.76:1 contrast on white canvas and satisfying WCAG 2.1 SC 1.4.3 Level AA Text Contrast.
- **Verification & Testing Suites**:
  - `tests/test_theme_initialization_and_persistence.ts`: 25 unit assertions validating pre-paint parity, disagreement matrix, mount listener isolation, cross-tab synchronization, and contrast mathematics.
  - `tests/test_theme_playwright_e2e.ts`: 26 real browser Playwright assertions validating fresh visits, zero dark-flash MutationObserver invariants, reload persistence, native multi-tab propagation, live OS theme changes, and computed placeholder contrast.

## [1.14.0-dev] — 2026-10-19 (Delivery Branch: `feat/desktop-admin-phase2-7-audit-explorer`)
### Phase 2.7: Native Security Audit Log Explorer (Read-Only Forensic Foundation)

#### Added & Enhanced (Read-Only Security Audit Infrastructure)
- **Shared Audit Contracts (`@edclipse/contracts/audit`)**:
  - Implemented `@edclipse/contracts/audit` exporting canonical DTOs: `AuditCategory`, `AuditLogSeverity`, `AuditCategoryDef`, `AuditLogActorDTO`, `AuditLogTargetResourceDTO`, `AuditLogDeviceDTO`, `AuditLogTargetUserDTO`, `AuditLogItemDTO`, `AuditLogDetailDTO`, `DesktopAuditLogsPagination`, `DesktopAuditLogsResponse`, `DesktopAuditLogDetailResponse`, `AuditLogFilterParams`, and `CANONICAL_AUDIT_CATEGORIES`.
  - Configured standalone subpath export `"./audit"` in `packages/contracts/package.json` and re-exported from `packages/contracts/src/index.ts`.
  - Re-exported audit contracts cleanly in `apps/edclipse-desktop/src/types/index.ts`.
- **Server-Side Forensic Helpers & Redaction Engine (`src/lib/audit/desktop-helpers.ts`)**:
  - Implemented `maskIpAddress`: All IP addresses are unconditionally masked to 2-octet subnets (`192.168.***.***`) for IPv4 and 2-group prefixes (`2001:0db8:***`) for IPv6 to preserve forensic subnet correlation while preventing exact host tracking.
  - Implemented `maskStudentEmail`: Obfuscates student emails (`a***@example.com`) unless caller holds `students.pii.view`.
  - Implemented `determineAuditSeverity`: Categorizes events into `CRITICAL`, `WARN`, `INFO` based on security risk profile.
  - Implemented `extractTargetResource`: Extracts target user, course, ticket, device, or system resource from structured metadata.
  - Implemented `extractStateDiff`: Analyzes metadata for prior and current states (`previousState`/`newState`, `before`/`after`, `oldValues`/`newValues`, `diff.from`/`diff.to` (or `diff.old`/`diff.new`), and scalar `from`/`to`) and returns structured previous/new state objects.
- **Audit Formatter Registration (`src/lib/audit/formatter.ts`)**:
  - Registered desktop security actions (`STAFF_DESKTOP_SSO_BRIDGE_REDEEMED`, `DESKTOP_DEVICE_REGISTERED`, `DESKTOP_DEVICE_REVOKED`, `DESKTOP_SESSION_REVOKED`, `STAFF_ALL_DEVICES_REVOKED`) in `ACTION_CATEGORY_MAP`, `getAuditCategoryForAction`, and `CATEGORY_PREFIX_MAP.SECURITY`.
- **Read-Only Desktop Server API Endpoints (`src/app/api/desktop/admin/audit-logs/`)**:
  - `GET /api/desktop/admin/audit-logs`: Bounded pagination (1-100/page), text search (action/metadata), category filter with aliases (`AUTH->SECURITY`, `RBAC->STAFF`, `COMMERCE->BILLING`), actor filter, target filter, date presets (`TODAY`, `7D`, `30D`, custom range), and severity filter. Granular capability gating requiring `security.audit.view` or SuperAdmin elevation. Fail-closed HTTP 500 (`INTERNAL_ERROR`) on database failures.
  - `GET /api/desktop/admin/audit-logs/[id]`: Full event inspector with Next.js 15 async route params `{ params: Promise<{ id: string }> }`. Resolves actor profile and target user details. Computes structured state diffs and provides sanitized raw metadata. Returns HTTP 404 for missing records and HTTP 500 on database failures.
  - Explicit HTTP 405 Method Not Allowed guards for `POST`, `PUT`, `PATCH`, `DELETE`.
- **Desktop Client Audit Service (`apps/edclipse-desktop/src/services/desktopAudit.ts`)**:
  - Native client API wrapper with Bearer token authentication, 401 token auto-refresh, device revocation handling, typed `AuditPermissionDeniedError` on 403, and mock data isolation preventing simulated fallbacks for real staff sessions.
- **Native Desktop Audit Log Explorer Console (`apps/edclipse-desktop/src/views/AuditLogExplorerView.tsx`)**:
  - High-performance native console: KPI cards (Total events, Critical count, Warnings count, Active filter), 300ms debounced search, severity toggle buttons, date preset filters, actor dropdown, and category filter pills with badges.
  - Interactive event stream table with formatted dates, actor chips, target resource badges, masked IPs, and severity tags.
  - Slide-out inspector drawer with copyable Event ID, structured `previousState` vs `newState` field diffs, and collapsible sanitized JSON viewer with copy button.
  - Isolated error state with retry button and seamless `PermissionDeniedState` integration.
  - SSO Web Bridge button (`launchAdminPortal("audit")`) for instant fallback to web admin console.
- **Desktop UI Routing & Navigation (`apps/edclipse-desktop/src/App.tsx` & `components/Sidebar.tsx`)**:
  - Wired `AuditLogExplorerView` into main routing table for `activeView === "audit"`.
  - Added `"Native"` badge (`badgeVariant: "brand"`) to Audit Logs sidebar item requiring `security.audit.view`.
  - Added `@edclipse/contracts` path alias to `apps/edclipse-desktop/vitest.config.ts`.
- **CodeRabbit Security & Resilience Remediations**:
  - *Database-Level Severity Filtering*: Exported `CRITICAL_SEVERITY_KEYWORDS` and `WARN_SEVERITY_KEYWORDS` and implemented `buildSeverityFilterWhere(severity)` in `src/lib/audit/desktop-helpers.ts`. Applied exact Prisma `where` predicate to database queries (`count` and `findMany`) before `skip`/`take` in `src/app/api/desktop/admin/audit-logs/route.ts`, ensuring 100% semantic equivalence with `determineAuditSeverity(action)` and eliminating pagination skew.
  - *Stale Request & Loading State Guards*: In `apps/edclipse-desktop/src/views/AuditLogExplorerView.tsx`, guarded `loadLogs` state updates and error handling with `listAbortControllerRef.current === controller`, guarded `handleSelectLog` detail updates with `detailAbortControllerRef.current === controller && res.log.id === item.id`, and added abort calls and selection resets on authenticated identity change (`session?.user?.id`).
  - *Session Preservation & Revocation Handling*: In `apps/edclipse-desktop/src/services/desktopAudit.ts`, preserved session credentials across transient non-auth network/server failures (`status !== 401 && status !== 403`), typed `AuditApiError(..., "NETWORK_ERROR")`, and added immediate `STAFF_REVOKED` and `DEVICE_REVOKED` session clearance on 401 retry responses.
  - *Device & Staff Revocation Parity on 403*: Enhanced `fetchDesktopAuditLogDetail` and `fetchDesktopAuditLogs` in `apps/edclipse-desktop/src/services/desktopAudit.ts` to detect authoritative `DEVICE_REVOKED` and `STAFF_REVOKED` in 403 responses, clearing secure sessions via `clearSecureSession()` and throwing `AuditDeviceRevokedError`. Added regression tests for ordinary capability denials, malformed 403 bodies, and 500 server errors.
  - *Adversarial Out-of-Order Race Condition Test*: In `apps/edclipse-desktop/src/test/audit-explorer.test.tsx`, wrapped late promise resolution inside `act` and flushed asynchronous microtask continuations before asserting state stability.
- **Privacy & PII Protection Remediations (Findings A & B Option 1 + PII Coverage Hardening)**:
  - *Student Name & Email Masking*: In `src/lib/audit/desktop-helpers.ts`, implemented `maskStudentName(name)` (`"Alice Wonderland"` -> `"A*** W***"`, single-word -> `"A***"`, missing/empty -> `"Student"`) and recursive `redactStudentPiiInMetadata(meta)` covering `email`, `studentEmail`, `targetUserEmail`, `deletedUserEmail`, `oldEmail`, `newEmail`, `customerEmail`, `payerEmail`, `deletedUserName`, `studentFullName`, `customerName`, and `payerName` for student-associated records when the viewer lacks `students.pii.view`.
  - *Free-Text Email Scanning & Serialized JSON Redaction*: Added `EMAIL_PATTERN` regex scanner replacing embedded student emails in free-text fields (`reason`, `notes`, `description`, etc.) with masked equivalents; safely parsed, redacted, and re-serialized JSON string values preserving exact `string` types without unexpected type mutability.
  - *Legitimate Non-Person Entity & Staff Identity Invariants*: Preserved non-person entity keys (`courseName`, `courseTitle`, `roleName`, `deletedUserRole`, `planName`, `tierName`, `offerName`, `capability`, `permission`, `branch`, `teamName`, etc.) and authoritative staff identity fields (`actingAdminEmail`, `actingAdminName`, `deletedByAdminEmail`, etc.) avoiding unrestricted regex-based staff exemptions.
  - *Deleted Student & Resource Label Parity*: Added `deletedUserId` resolution in `extractTargetResource` and expanded `(!isTargetStaff || !isStaffAction)` student PII gating across list (`route.ts`) and detail (`[id]/route.ts`) endpoints.
  - *Indirect Formatter & Target Resource Leakage Prevention*: In `src/app/api/desktop/admin/audit-logs/route.ts` and `src/app/api/desktop/admin/audit-logs/[id]/route.ts`, passed pre-sanitized `targetUser` (with masked email and masked name) into `extractTargetResource` and `formatAuditEvent`, preventing raw student emails/names from leaking into event titles, resource labels, or descriptions.
  - *Nested Metadata & State Diff Sanitization*: Applied `redactStudentPiiInMetadata` to `parsedMetadata` before computing `previousState` and `newState` diffs, ensuring nested student PII cannot be exposed via forensic state diffs.
  - *Closing TargetId Privacy Oracle*: In `src/app/api/desktop/admin/audit-logs/route.ts`, restricted target ID metadata matching to explicitly allowlisted target identifier keys. Unauthorized callers querying student emails/names via `targetId` receive 0 results, while legitimate `userId`, `courseId`, and order/ticket lookups are preserved.
  - *Free-Text Metadata Search Privacy Hardening*: Completely eliminated unrestricted raw metadata `contains` matching from general `search` and `targetIdFilter`. Removed free-text keys `ticketTitle` and `deviceLabel` from `SAFE_METADATA_SEARCH_KEYS`, excluding them entirely from metadata search predicates to eliminate student PII, IP address, and credential probing side-channels while preserving legitimate structured metadata searches (`courseTitle`, `courseName`, `orderNumber`, `planName`, `tierName`, `roleName`). Secrets (`secretApiKey`, `sessionToken`, `password`, `token`) and IP addresses (`ip`, `ipAddress`) remain strictly excluded.
  - *Extended Student-Name Masking Variants*: In `src/lib/audit/desktop-helpers.ts`, expanded candidate-name discovery and metadata masking regexes to recognize `firstName`, `lastName`, `displayName`, `givenName`, `familyName`, `surname`, and applicable student-prefixed variants (`studentFirstName`, `studentLastName`, etc.). Extended `STAFF_IDENTITY_NAME_EXACT_KEYS` with staff name variants and preserved non-person entity names.
  - *IP Extraction Order Parity (List vs Detail)*: In `src/app/api/desktop/admin/audit-logs/route.ts`, aligned list endpoint to capture `rawIp` from `parsedMetadata` prior to `redactTechnicalMetadata`, ensuring list and detail endpoints consistently supply identical 2-octet masked subnets (`192.168.***.***` / `2001:0db8:***`) to all authorized viewers while guaranteeing raw IPs never leak.
  - *Unified Category Classification & Query Parity*: In `src/lib/audit/formatter.ts`, established authoritative `CATEGORY_PRECEDENCE` array. Unified `getAuditCategoryForAction` and `getNonSystemCategoryRules` to iterate over `CATEGORY_PREFIX_MAP` in precedence order. Implemented `CATEGORY_EXCLUDED_PREFIXES_MAP` in `route.ts` to prevent lower-precedence categories from matching higher-precedence prefix subsets (e.g. `COURSE_PURCHASE_` vs `COURSE_`), ensuring complete parity between UI pill counts, query filters, and displayed event categories.
  - *UTC Date Boundary Invariance*: In `src/app/api/desktop/admin/audit-logs/route.ts`, updated date-only `endDate` parsing to use `parsedEnd.setUTCHours(23, 59, 59, 999)`, guaranteeing server-timezone-independent day-boundary filtering.
  - *Date Parameter Validation & Range Verification (Finding 2)*: In `src/app/api/desktop/admin/audit-logs/route.ts`, added strict ISO-8601 parsing and range validation for `startDate` and `endDate`. Returns explicit HTTP 400 `BAD_REQUEST` on invalid date formats or inverted ranges (`startDate > endDate`), preventing unhandled Prisma exceptions and false 500 server outages.
  - *KPI Scope Clarity (Finding 3)*: In `apps/edclipse-desktop/src/views/AuditLogExplorerView.tsx`, relabeled `"Critical Actions"` → `"Critical (this page)"` and `"Security Warnings"` → `"Warnings (this page)"` to ensure operators accurately understand page-local metric scope while retaining global `Authoritative Events` totals.
  - *Stabilize Session Callbacks & Account-Switch Safety*: In `AuditLogExplorerView.tsx`, stored `onSessionUpdate` and `onSessionRevoked` in stable refs (`onSessionUpdateRef`, `onSessionRevokedRef`), removing them from `loadLogs` and `handleSelectLog` dependency arrays. In `App.tsx`, wrapped `handleAuditSessionUpdate` and `handleAuthRevocation` in `useCallback(..., [])` reading `sessionRef.current`, discarding stale updates if `current.user?.id !== updated.user?.id`. Added regression tests verifying callback stability and lack of redundant re-fetches.
- **Automated Verification & Regressions**:
  - `scripts/test_edclipse_phase_2_7_audit_logs.ts`: 240/240 assertions passing across all 9 security gates (100% green).
  - `apps/edclipse-desktop/src/test/audit-explorer.test.tsx`: 17/17 Vitest tests passing.
  - `apps/edclipse-desktop/src/test/desktop-audit-service.test.ts`: 13/13 Vitest tests passing.
  - Full desktop Vitest battery: 144/144 tests passing across 14 test files.
  - Regression batteries: Phase 2.6 (68/68 pass), Phase 2.5 (9/9 pass), Phase 2.4 (8/8 pass), Phase 2.3 (19/19 pass), Phase 2.2 (28/28 pass), Phase 2.1 (130/130 pass).
  - TypeScript compilation: 0 errors in root (`npx tsc --noEmit`) and desktop workspaces (`npm --prefix apps/edclipse-desktop run build`).
  - Production builds: Next.js (37 routes) and Vite builds clean.
  - Semgrep SAST: 210 rules executed, 0 findings.
  - CodeRabbit CLI: All review findings resolved, 0 code vulnerabilities.
  - Preserved all 4 physical release-readiness gates.

---

## [1.14.0-docs] — 2026-10-20 (Documentation Branch: `docs/master-roadmap-reconciliation-2026-10-20`)
### Master Roadmap Reconciliation & Permanent Documentation Architecture

#### Added (Permanent Documentation Foundation & Governance)
- **Permanent UI/UX Design System Governance Rule 18 (`brain/00_MASTER_RULES.md`)**:
  - Mandated single unified premium design identity across website and Windows Desktop Control Center.
  - Required full Light Mode, Dark Mode, and System theme support with robust preference persistence.
  - Established canonical design governance across five planned documents (`EDCLIPSE_DESIGN_SYSTEM.md`, `EDCLIPSE_THEME_SPECIFICATION.md`, `EDCLIPSE_UI_UX_GUIDELINES.md`, `EDCLIPSE_SCREEN_INVENTORY.md`, `EDCLIPSE_DESIGN_DECISION_LOG.md`).
  - Mandated explicit founder approval of visual concepts prior to implementation and zero functional regression.
- **Confirmed Decision DEC-013 (`brain/EDCLIPSE_DECISION_REGISTER.md`)**:
  - Confirmed Universal Platform UI/UX Redesign as next major priority (`PLANNED` Phase 2.8) after Phase 2.7 merge and security checkpoint.
- **Master Product Plan (`brain/EDCLIPSE_MASTER_PRODUCT_PLAN.md`)**:
  - Established canonical single source of truth for business and product rules across student web, admin panel, and Windows Desktop Control Center.
  - Enforced fixed 1-credit per course unlock invariant; strictly non-stacking; manual student redemption; separate ledgers.
  - Formalized permanent Starter Free Tier (1 credit upon email verification, 1 credit per rolling 30-day cycle, max balance 1, cycle expiry, preserved progress, ads never award credits).
  - Aligned all paid memberships (Core, Plus, Elite) to standardized 30-day periods with admin-editable first-purchase and renewal allowances; 100% platform ad-free.
  - Formalized 5 course access modes: `FREE`, `PAID`, `CREDIT_ONLY`, `PAID_OR_CREDITS`, and independent `MEMBERSHIP_INCLUDED`.
  - Documented advertising specification: Starter display ads + YouTube-style lecture video ads (pre-roll + mid-roll at 50%, skippable after 5s; short non-skippable allowed).
- **Development Motion Log (`brain/00_DEVELOPMENT_MOTION_LOG.md`)**:
  - Created permanent chronological audit ledger tracking every phase (Phase 0 through Phase 2.7 and Systems 1–16) across Git branches, commits, PRs, test evidence, blockers, and next actions.
  - Standardized all capabilities under 10 authoritative platform lifecycle statuses: `PLANNED`, `IN PROGRESS`, `IMPLEMENTED`, `LOCALLY VERIFIED`, `PR OPEN`, `MERGED`, `DEPLOYED`, `PHYSICALLY VALIDATED`, `BLOCKED`, `SUPERSEDED`.
- **Platform Decision Register (`brain/EDCLIPSE_DECISION_REGISTER.md`)**:
  - Established audited decision log recording confirmed founder decisions (`DEC-001` through `DEC-012`), 8 open founder decisions (`OPEN-DEC-01` through `OPEN-DEC-08`), and preserved historical superseded models (`DEC-HIST-001` through `DEC-HIST-013`).
- **Portable Phase Handoff Protocol (`brain/EDCLIPSE_PHASE_HANDOFF.md`)**:
  - Created context-resilient handoff file for new chat sessions tracking active branches, PRs, verified test batteries, 4 unexecuted physical release gates, and inviolable negative constraints ("What NOT to do").
- **Mandatory Documentation Synchronization Rule 17 (`brain/00_MASTER_RULES.md`)**:
  - Added Rule 17 mandating full documentation synchronization and delivery of required artifacts (Master Roadmap, Motion Log, Product Plan, Decision Register, Handoff, technical specs, README, CHANGELOG) upon completion of every phase or approved feature.

#### Changed & Synchronized (Living Specifications Alignment)
- **Master Documentation Index (`brain/00_DOCUMENTATION_INDEX.md`)**: Indexed all new master continuity documents; updated baseline metadata.
- **Master Project Status (`brain/00_PROJECT_STATUS.md`)**: Synchronized Phase 2.7 native security audit explorer status (`LOCALLY VERIFIED / PR OPEN`); added Section 18 for Phase 2.7 and Section 19 for Roadmap Reconciliation milestone.
- **Unified Master Roadmap (`brain/01_UNIFIED_MASTER_ROADMAP.md`)**: Incorporated Phase 2.7 deliverables and reconciled master schedule with the 10 authoritative lifecycle statuses and 16 core systems.
- **Feature Inventory (`brain/02_FEATURE_IMPLEMENTATION_INVENTORY.md`)**: Reconciled status classifications across 16 domains; marked legacy 5-course allowance and 24-hr trial as `SUPERSEDED`.
- **Membership & Durations (`brain/04_MEMBERSHIP_AND_DURATIONS.md`)**: Marked 45-day subscription periods and 24-hr trial as `SUPERSEDED`; cross-referenced 30-day Starter/Core/Plus/Elite model.
- **Course Access & Enrollments (`brain/05_COURSE_ACCESS_AND_ENROLLMENTS.md`)**: Marked 5-free-course allowance as `SUPERSEDED`; documented 5 access modes and fixed 1-credit invariant.
- **Pricing & Paid Access (`brain/06_PRICING_AND_PAID_ACCESS.md`)**: Aligned membership tiers to 30-day durations and admin-editable allowances.
- **Testing & Release Status (`brain/13_TESTING_AND_RELEASE_STATUS.md`)**: Synchronized Git branch topology to reflect `main` at `1f175b9`, Phase 2.7 at `3c817d1`, and active documentation branch.
- **Security & Technical Debt Register (`brain/15_SECURITY_AND_TECHNICAL_DEBT_REGISTER.md`)**: Marked `TD-05` (Shared Contracts) as `RESOLVED (P2.3)`; recorded Phase 2.4–2.7 security protections (`SEC-2.4` through `SEC-2.7B`).
- **Storefront & Public README (`README.md`)**: Aligned tier descriptions to 30-day periods; linked to Master Product Plan and Documentation Index.

---

## [1.13.0-dev] — 2026-10-19 (Merged to `main` — PR #27, Merge Commit `0931b9e`)
### Phase 2.6: Native Staff Access Matrix & Remote Device Manager (Read-Only Foundation)

#### Added & Enhanced (Read-Only Governance Foundation)
- **Shared RBAC & Governance Contract Extensions (`packages/contracts/src/rbac/index.ts`)**:
  - Extended `@edclipse/contracts/rbac` with canonical DTOs: `StaffDirectoryItemDTO`, `StaffOverrideDTO`, `StaffTemporaryGrantDTO`, `DesktopDeviceItemDTO` (with nullable `lastSeenAt: string | null`), `EffectiveCapabilityItemDTO`, `StaffAccessProfileDTO`, `DesktopStaffDirectoryResponse`, `DesktopStaffDetailResponse`, `DesktopDevicesResponse`, `StaffDirectoryFilterParams`, and `DesktopDevicesFilterParams`.
  - Re-exported clean DTOs in `apps/edclipse-desktop/src/types/index.ts`.
- **Server-Side API Guard & Device Store Helper (`src/lib/desktop-auth.ts`)**:
  - Implemented `listDesktopDevices(filter)` supporting persistent `prisma.desktopDevice` queries with memory fallback for hermetic testing.
- **Read-Only Desktop Server API Endpoints (`src/app/api/desktop/admin/access-matrix/`)**:
  - `GET /api/desktop/admin/access-matrix/staff`: Paginated directory (1-100/page), text search (name/email), role, branch, and status filters. Computes active override counts, temporary elevation counts, and device counts. Enforces `staff.roster.view` / `commerce.matrix.view`. Synchronized 21 canonical staff roles across query and response via `STAFF_DIRECTORY_ROLES`.
  - `GET /api/desktop/admin/access-matrix/staff/[id]`: Full 360 profile inspection evaluating all 4,221 lines of RBAC 4.0 capability registry via `loadUserContext40` and `evaluateAllEffectiveCapabilities40`. Maps default role permissions vs explicit overrides vs temporary elevations vs branch ceilings. Next.js 15 async params `{ params: Promise<{ id: string }> }`. Preserves honest `null` `lastSeenAt` timestamps.
  - `GET /api/desktop/admin/access-matrix/devices`: Platform-wide or per-staff trusted device inventory with field-level privacy masking (IP redacted unless caller holds `staff.security.view`; device secrets and refresh token hashes omitted; honest `null` for unenrolled timestamps).
  - Explicit HTTP 405 Method Not Allowed guards for `POST`, `PATCH`, `DELETE`.
- **Desktop Client Access Matrix Service (`apps/edclipse-desktop/src/services/desktopAccessMatrix.ts`)**:
  - Native client API wrapper with Bearer token authentication, 401 token auto-refresh, device/staff revocation handling, typed `AccessMatrixPermissionDeniedError` on 403, and mock data isolation preventing simulated fallbacks for real staff sessions.
  - Safe error response handling protecting against null payloads and preserving session credentials on transient network/5xx refresh errors.
- **Native Desktop Access Matrix & Remote Device Manager Console (`apps/edclipse-desktop/src/views/AccessMatrixView.tsx`)**:
  - Multi-tab native console: Staff Directory table with live filtering/pagination; Staff 360 profile drawer with avatar, roles, and branch assignment; Grouped Capability Matrix with explicit override indicators; Remote Device Manager table with status badges and masking.
  - Stale request cancellation via `AbortController` and target ID verification preventing profile race conditions.
  - Account-switching effect clearing `isDenied` state to prevent privilege lockout when switching accounts.
  - Full date-and-time formatting for device activity (`toLocaleString()`) with honest "Never seen" display for null timestamps.
  - Neutral hardware telemetry placeholders ("Unknown OS", "Unknown", "version unknown") avoiding fabricated device versions.
  - Prominent "Read-Only Foundation (Phase 2.6)" badge, `MUTATIONS_DISABLED` warning banner, disabled mutation action buttons with explanatory tooltips, and "Open Web Access Matrix" SSO bridge fallback button.
- **Desktop UI Routing & Navigation (`apps/edclipse-desktop/src/App.tsx` & `components/Sidebar.tsx`)**:
  - Integrated `AccessMatrixView` into main content area for the `access-matrix` route.
  - Updated sidebar navigation with `"Native"` badge (`badgeVariant: "brand"`) requiring `staff.roster.view`.
- **Sensitive Mutations Architecture Proposal (`EDCLIPSE_PHASE_2_6_MUTATIONS_PLANNING_PROPOSAL.md`)**:
  - Proposed 4-Eyes dual-authorization workflow, `StaffMutationRequest` model, emergency break-glass procedure for claimed Founder with step-up MFA, PostgreSQL advisory locks (`pg_advisory_xact_lock`), and Phase 2.5 SSE telemetry dispatch (`notifyCapabilitiesUpdated`, `notifyDeviceRevocation`, `notifyStaffRevocation`).
  - Zero mutations enabled in Phase 2.6.
- **CodeRabbit Comprehensive Remediations**:
  - Remediated database failure masking in `src/lib/desktop-auth.ts` (`listDesktopDevices`): database query errors re-throw rather than silently returning `[]`.
  - Audited and removed inline error-swallowing `.catch()` handlers across all Phase 2.6 routes, ensuring database errors propagate to fail closed with sanitized HTTP 500 responses (`INTERNAL_ERROR`).
  - Stale staff profile request cancellation via `AbortController` and selection validation in `AccessMatrixView.tsx`.
  - Reset `isDenied` state on session identity change, enabling seamless transitions from unprivileged to privileged sessions.
  - Guarded null API response bodies in 401/403 handlers within `desktopAccessMatrix.ts`.
  - Nullable `lastSeenAt` schema contract and UI display ("Never seen"), eliminating false current timestamps for un-contacted devices.
  - Synchronized `STAFF_DIRECTORY_ROLES` parity between API route filter and client dropdown options.
  - Abortable engine re-evaluation and active-tab sync state button isolation.
  - Transient refresh failure session preservation in `desktopAuth.ts` and `desktopAccessMatrix.ts`.
  - Locked capability filter parity with presentation status badge counts.
- **Automated Verification & Regressions**:
  - `scripts/test_edclipse_phase_2_6_access_matrix.ts`: 68/68 assertions passing across all 9 security gates (100% green).
  - `apps/edclipse-desktop/src/test/access-matrix.test.tsx`: 13/13 Vitest tests passing (including stale race conditions, account switches, and null lastSeenAt).
  - Full desktop Vitest battery: 114/114 tests passing across all 12 test files.
  - Regression batteries: Phase 2.1 SSO (130/130 pass), Phase 2.2 Support Desk (28/28 pass), Phase 2.3 Contracts (19/19 pass), Phase 2.4 Payments (8/8 pass), Phase 2.5 Real-Time Revocation (9/9 pass).
  - Clean TypeScript compilation in root and desktop workspaces (`tsc --noEmit`).
  - Clean production builds: Vite and Next.js (37/37 routes compiled).
  - Semgrep SAST: 0 findings across 210 rules on 7 target security surfaces.
  - CodeRabbit CLI: 0 new findings across all 16 reviewed files (100% remediated).
  - GitHub Actions: Pre-merge CI Run #100 and Post-merge CI Run #101 (`0931b9e`) PASSED.
  - Preserved all 4 physical release-readiness gates.

---

## [1.12.0-dev] — 2026-10-19 (Merged to `main` — PR #26, Merge Commit `96f2a66`)
### Phase 2.5: Real-Time Session & Device Revocation Telemetry (Server-Sent Events)

#### Added & Enhanced (Real-Time Security Telemetry Foundation)
- **Shared Telemetry Contract Extensions (`packages/contracts/src/auth/index.ts`)**:
  - Defined canonical telemetry models: `DesktopTelemetryEventType`, `DesktopTelemetryEvent`, `DesktopEventStreamStatus`.
  - Re-exported in `apps/edclipse-desktop/src/types/index.ts`.
- **Centralized Desktop Event Hub (`src/lib/desktop-events.ts`)**:
  - Global event hub managing event publishing and subscribing with strict multi-user and multi-device isolation.
  - Dedicated event dispatchers: `notifyDeviceRevocation`, `notifyStaffRevocation`, `notifyAccountSuspended`, `notifySessionTerminated`, and `notifyCapabilitiesUpdated`.
- **Secure SSE Server Endpoint (`src/app/api/desktop/events/route.ts`)**:
  - Real-time `GET /api/desktop/events` with Bearer token authentication via `requireDesktopStaff`.
  - Zero secrets or tokens in query strings or URLs; non-cacheable headers (`Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no`).
  - Delivers immediate initial `CONNECTED` frame, safe 15-second heartbeat pings, and instant `< 1ms` in-process event pushes.
  - Secondary 2.5s DB reconciliation loop with non-overlapping `dbCheckInFlight` guard guaranteeing fail-closed security across out-of-process and direct DB changes.
- **Desktop Client Telemetry Service (`apps/edclipse-desktop/src/services/desktopEvents.ts`)**:
  - Fetch-based `ReadableStream` reader supporting Bearer auth, automatic 401 token renewal, silent connection watchdog (recovering via controller identity check), and bounded exponential reconnect backoff (1s-30s with jitter).
  - Immediate client lockout on confirmed revocation (`DEVICE_REVOKED`, `STAFF_REVOKED`, `ACCOUNT_SUSPENDED`, `SESSION_TERMINATED`), aborting in-flight requests and clearing secure sessions.
- **Tauri Application Integration & Race Prevention (`apps/edclipse-desktop/src/App.tsx` & `services/desktopAuth.ts`)**:
  - Implemented monotonic `sessionEpochRef` and live `sessionRef` in `App.tsx` to prevent stale closure snapshots and token refreshes from resurrecting revoked sessions.
  - Added session-scoped `cancelActiveSessionRefresh({ userId?: string })` in `desktopAuth.ts` with global monotonic epoch invalidation rejecting stale refreshes prior to disk storage.
  - Cleanly closes stream on logout and account switching; preserved existing 45s polling watchdog as a resilient fallback.
- **Automated Verification & Latency Benchmarks**:
  - `scripts/test_edclipse_phase_2_5_session_events.ts`: All 9/9 security and latency gates passed (100% green).
  - Measured in-process stream lockout latency: Min: 0.01 ms, Median (p50): 0.02 ms, p95: 0.08 ms, Worst (max): 0.08 ms (well below 500ms ceiling).
  - End-to-end loopback lockout: < 30 ms; DB reconciliation fallback: 2.5s; WAN latency to Contabo VPS (`169.58.74.10`) noted as pending live deployment.
  - Desktop Vitest: All 11/11 test files and 101/101 tests passed (including 18/18 in `events.test.tsx`).
  - Next.js production build: Clean across all 37 routes.
  - Desktop Vite build: Clean bundle in 2.05s.
  - Semgrep SAST: 0 findings across 210 rules.
  - CodeRabbit CLI: 0 findings across 13 reviewed files (all findings remediated).
  - GitHub Actions Post-Merge CI: Run #97 PASSED on `main`.
  - Merged via PR #26 (Merge Commit `96f2a6654a5444df402cada9a5b155667b62b65e`).

---

## [1.11.0-dev] — 2026-10-19 (Merged to `main` — PR #25, Merge Commit `c4cbc56`)
### Phase 2.4: Native Desktop Payments & Bank Accounts Console (Read-Only Foundation)

#### Added & Enhanced (Read-Only Financial Management Foundation)
- **Shared Financial Contract Layer Extensions (`packages/contracts/src/payments/index.ts`)**:
  - Extended `@edclipse/contracts/payments` with canonical DTOs: `PaymentAttemptDTO`, `PaymentLedgerOrderDTO`, `FinancialCurrencyTotalsDTO`, `PaymentLedgerSummaryDTO`, `PaymentLedgerFilterParams`, `WireTransferQueueItemDTO`, `DesktopPaymentOrdersResponse`, `PaymentOrderDetailResponse`, `WireQueueResponse`, `DesktopBankAccountsResponse`.
  - Re-exported clean DTOs in `apps/edclipse-desktop/src/types/index.ts`.
- **Read-Only Desktop Financial APIs (`src/app/api/desktop/admin/`)**:
  - `GET /api/desktop/admin/payments`: Bounded paginated order ledger query (1-100 per page) with status, payment method, currency, search, and date range filters; aggregates integer-minor metrics per currency (`PKR`, `USD`, `INR`) with zero cross-currency mixing.
  - `GET /api/desktop/admin/payments/[id]`: Detailed order inspector returning line items, settlement FX metadata, product/pricing region snapshot, customer identity, and full chronological payment attempts.
  - `GET /api/desktop/admin/payments/wire-queue`: Dedicated verification queue for manual wire transfer orders with status `UNDER_REVIEW`, sorted in FIFO order (oldest first).
  - `GET /api/desktop/admin/bank-accounts`: Institutional bank account inspection with capability-driven masking; masks `accountNumber` and `iban` with bullets unless the session holds `commerce.payments.edit_details` or SuperAdmin standing.
- **Desktop Financial Client Service (`apps/edclipse-desktop/src/services/desktopPayments.ts`)**:
  - Typed client API wrapper with Bearer token authentication, 401 token auto-refresh, device/staff revocation handling, typed `PaymentPermissionDeniedError` on 403, and simulated offline fallback.
- **Native Payments & Bank Accounts Console (`apps/edclipse-desktop/src/views/PaymentsLedgerView.tsx` & `BankAccountsView.tsx`)**:
  - Responsive multi-pane financial console featuring KPI summary cards by currency, status and method filters, order detail drawer, wire verification queue with deposit slip receipt preview modal, and institutional bank rails inspector.
  - Wired into `apps/edclipse-desktop/src/App.tsx`, replacing the placeholder bridge for the `payments` route with `"Native"` sidebar badge.
- **Sensitive Financial Mutations Architecture Proposal (`EDCLIPSE_PHASE_2_4_MUTATIONS_PLANNING_PROPOSAL.md`)**:
  - Designed future write-enabled financial mutations under strict 4-Eyes dual-authorization, transaction-level PostgreSQL advisory locks (`pg_advisory_xact_lock`), zero floating-point arithmetic, hardware-tied staff authentication, and immutable audit logging.
  - Verified zero mutation endpoints or database writes exist in Phase 2.4.
- **CodeRabbit Remediations & Security Hardening**:
  - *Historical Bank Snapshot Masking*: Applied `sanitizeBankSnapshot` across `GET /api/desktop/admin/payments`, `[id]`, and `wire-queue`; masks `accountNumber` and `iban` with bullets unless caller has `commerce.payments.edit_details` or SuperAdmin standing.
  - *Settlement Currency Bucketing*: Separated gross pricing currency (`o.currency`) and settlement currency (`o.settlementCurrency`), guaranteeing PKR, USD, and INR values are never mixed.
  - *Session Refresh Failure Isolation*: Isolated `clearSecureSession` strictly to refresh token rejection in `desktopPayments.ts`, preserving session on 403 or aborts.
  - *Mock Financial Data Isolation*: Restricted offline mock fallbacks in `desktopPayments.ts` to `session.isSimulated === true`.
  - *Search Debouncing & AbortController*: Added 300ms debounce, in-flight request cancellation, and `selectedOrderIdRef` stale-response isolation to `PaymentsLedgerView.tsx`.
  - *Backlog Count Accuracy*: Derived `WireQueueResponse.totalCount` via `prisma.paymentAttempt.count` query in parallel with `take: 100` findMany.
- **Automated Verification & Integrity Gates**:
  - `scripts/test_edclipse_phase_2_4_payments.ts`: All 8/8 security & financial integrity gates passed (100% green).
  - Desktop Vitest: All 10/10 test files and 83/83 tests passed (including 10/10 in `apps/edclipse-desktop/src/test/payments.test.tsx`).
  - Next.js production build: 36/36 routes compiled cleanly with 0 type errors.
  - Desktop Vite build: Clean production bundle in 1.96s with 0 errors.
  - Semgrep SAST: 0 findings across 10 scanned targets with 76 rules.
  - CodeRabbit CLI: 0 blocking issues.

---

## [1.10.0-dev] — 2026-10-19 (Merged to `main` — PR #24, Merge Commit `a169527`)
### Phase 2.2: Native Desktop Support Desk Console

#### Added & Enhanced (Native Desktop Administration & Support Console)
- **Shared Contract Layer Extensions (`packages/contracts/src/support/index.ts`)**:
  - Extended `@edclipse/contracts/support` with canonical DTOs and API envelopes: `SupportTicketDetailDTO`, `SupportTicketReplyDTO`, `SupportStaffAssignmentOption`, `SupportQueueFilterParams`, `SupportTicketReplyRequest`, `SupportTicketStatusUpdateRequest`.
  - Re-exported clean models in `apps/edclipse-desktop/src/types/index.ts`.
- **Secure Desktop Staff Support APIs (`src/app/api/desktop/admin/support/`)**:
  - `GET /api/desktop/admin/support`: Bounded queue query supporting pagination, status/priority/category/assignee filters, and text search; aggregates live status counts.
  - `GET /api/desktop/admin/support/[id]`: Full conversation detail query with strict internal note confidentiality filtering; completely scrubs `isInternalNote: true` items for staff without `support.ticket.internal_notes.view`.
  - `PATCH /api/desktop/admin/support/[id]`: Status, priority, and staff reassignment with granular RBAC checks (`support.ticket.reopen`, `support.ticket.resolve`, `support.ticket.priority.change`, `support.ticket.assign_agent`) and optimistic concurrency protection (`expectedPreviousAssigneeId`).
  - `POST /api/desktop/admin/support/[id]/reply`: Public staff replies and confidential internal notes; enforces rate limits and emits structured audit logs.
  - `GET /api/desktop/admin/support/staff`: Active staff list with active ticket workload counts.
- **Desktop Client Support Desk Service (`apps/edclipse-desktop/src/services/desktopSupportDesk.ts`)**:
  - Typed client service wrapping desktop support endpoints with token refresh and graceful error handling.
- **Native Desktop Support Desk View (`apps/edclipse-desktop/src/views/SupportDeskView.tsx`)**:
  - Responsive split-pane console featuring status tabs, search & filters, race condition protection (`activeTicketIdRef` + `AbortController`), student context banner, chronological message thread, reply & note composer, and web SSO portal launch fallback.
  - Lazy-loaded in `apps/edclipse-desktop/src/App.tsx`, replacing the Phase 2.1 placeholder bridge.
- **Automated Verification & Security Hardening**:
  - Remediated all CodeRabbit review findings: reloadNonce retry handling on unchanged ticket ID, scoped DOM test selectors with data-testid panes, 401/403 desktop API error parsing, strict platform staff assignee validation (`isPlatformStaffRole`), priority capability binding (`support.ticket.priority.change`), queue response sequence counter (`queueReqSeqRef`), atomic compare-and-swap (CAS) concurrency for assignee changes (`updateMany`), strict reopen enforcement (`support.ticket.reopen`), and resolution metadata cleanup.
  - Hardened secondary response confidentiality: filtered attachments count in queue `_count` and both messages & attachments count in `PATCH` response `_count` to prevent unauthorized staff from inferring internal note existence or note attachment counts.
  - `scripts/test_edclipse_phase_2_2_support_desk.ts`: 28/28 tests passing across 7 hermetic verification gates.
  - Desktop Vitest: 73/73 tests passing across 9 test files (including 11/11 in `apps/edclipse-desktop/src/test/support-desk.test.tsx`).
  - Next.js and Vite builds 100% clean (0 errors, 36/36 routes generated).
  - Semgrep SAST: 0 findings across 34 files with 89 rules.

---

## [1.9.0-dev] — 2026-10-18 (Merged to `main` — PR #23, Merge Commit `b52695f`)
### Phase 2.3: Shared Contract Layer (`@edclipse/contracts`)

#### Added & Enhanced (Canonical Shared Contract Layer)
- **Monorepo Contracts Package (`packages/contracts`)**:
  - Created `@edclipse/contracts` as a dedicated TypeScript package with domain subpaths: `./auth`, `./rbac`, `./curriculum`, `./video`, `./support`, `./payments`, `./common`.
  - Configured dual-resolution setup: path mapping in Next.js `tsconfig.json` and Vite `resolve.alias` + desktop `tsconfig.json`, preserving `pnpm install --frozen-lockfile` and `npm ci` with zero lockfile churn.
  - Configured standalone `tsc --build` declaration emission to `packages/contracts/dist/` (`.d.ts`, `.d.ts.map`, `.js`, `.js.map`).
- **SSO Contract Drift Correction & Authoritative API Parity**:
  - Standardized `SsoAccountInfo` (`userId`, `email`, `name`, `role`) and `SsoRedemptionResponse` in `@edclipse/contracts/auth` to precisely match the runtime behavior of `POST /api/auth/sso` across all 4 operational outcomes (direct verified session, cross-account switch confirmation, MFA verification challenge, and mandatory MFA enrollment).
  - Added `DesktopSsoDispatchRequest` and `DesktopSsoDispatchResponse` matching `POST /api/desktop/auth/sso`.
  - Maintained deprecated aliases (`currentUser`, `targetUser`) for backward compatibility.
- **Domain Contracts Standardized**:
  - `auth`: `SessionUser`, `DesktopSession`, `DesktopDeviceInfo`, `DesktopAuthState`, `StaffProfile`, `SsoAccountInfo`, `SsoRedemptionRequest`, `SsoRedemptionResponse`, `DesktopSsoDispatchRequest`, `DesktopSsoDispatchResponse`.
  - `rbac`: `CapabilityType`, `PresentationPolicy`, `CapabilitySensitivity`, `CapabilityDefinition`, `STAFF_ROLE_SET`, `isPlatformStaffRole`, `isSuperAdmin`, `isStaffBearingAccount`.
  - `curriculum`: `CurriculumCourseItem`, `CurriculumSectionItem`, `CurriculumLectureItem`, `UnifiedAssetItem`, `WorkspaceFolderItem`, `WorkspaceItem`, Smart Importer DTOs.
  - `video`: `VideoProcessingStatus`, `DesktopVideoItem`, `DesktopVideoUploadTicket`, `DesktopVideoUploadCompletion`, `ImporterQueueItem`, `ImporterQueueState`.
  - `support`: `SupportCategory`, `SupportStatus`, `SupportPriority`, `SupportSlaStatus`, `SupportTicketSummaryDTO`, `SupportQueueCounts` matching the `SupportConversation` database schema (Phase 2.2 foundation).
  - `payments`: `PaymentMethod`, `PaymentProvider`, `OrderStatus`, `BankAccountRecordDTO`, `PaymentLedgerRecordDTO`, `SUPPORTED_BANK_CURRENCIES` (Phase 2.4 foundation).
  - `common`: `ApiResponse<T>`, `ApiErrorResponse`, `PaginatedResult<T>`.
- **Non-Destructive Re-export Migration**:
  - `src/lib/types.ts`: Re-exported canonical auth, RBAC, and tag types from `@edclipse/contracts`, preserving 100% backward compatibility for all web consumers.
  - `apps/edclipse-desktop/src/types/index.ts`: Re-exported shared session, curriculum, video, workspace, and importer models from `@edclipse/contracts`, preserving local desktop UI & hardware types.
- **Automated Verification Battery (`scripts/test_edclipse_phase_2_3_contracts.ts`)**:
  - 19 automated tests across 8 verification gates passing 100% green.
  - All existing regression suites verified: Phase 2.1 SSO (130/130), Phase 2E Stabilization (50/50), Phase 2D Upload Refresh (21/21), Phase 2B Hardening (29/29), Desktop Vitest (62/62), Next.js production build (36/36 routes), Desktop Vite build (1.81s, 0 errors), Semgrep SAST scan (90 rules, 0 findings), CodeRabbit review (19 files, 0 findings).
  - Post-merge GitHub Actions CI (Run #86) verified successful on `main`.

---

## [1.8.0-dev] — 2026-10-18 (Merged to `main` — PR #22, Commit `bb2110a`)
### Phase 2.1: Interim Web Admin Single-Sign-On (SSO) Quick Bridge & Native Control Center Unification

#### Added & Enhanced (Single-Sign-On Bridge & Unified Administration)
- **High-Security Desktop SSO Ticket Service (`src/lib/desktop-auth.ts`)**:
  - Implemented `createDesktopSsoTicket()`: mints 256-bit entropy random tickets (`edc_sso_<64hex>`) with SHA-256 database hashing and strict 60-second time-to-live (TTL).
  - Reused existing PostgreSQL table `DesktopAuthCode` (`codeChallenge = "SSO_BRIDGE"`, `redirectUri = destination`), achieving zero schema migrations or table alterations.
  - Implemented `redeemDesktopSsoTicket()`: atomic check-and-mark-used pattern preventing replay attacks, enforcing active device status, validating active staff eligibility, and re-validating destination RBAC 4.0 capabilities at redemption time.
  - Implemented strict destination allowlisting (`isValidAdminDestination`): restricts destinations strictly to explicit allowed admin console paths without regex fallback, blocking open redirects, protocol-relative URIs (`//evil.com`), `javascript:`/`data:` schemes, external URLs, and unmapped paths.
  - Added deterministic destination capability mapping (`getRequiredCapabilityForDestination`): bounds `/admin/support` to `support.ticket.view`, `/admin/payments` to `commerce.payments.view`, `/admin/access-matrix` to `commerce.matrix.view`, `/admin/health` to `system.health.view`, and `/admin/audit` to `security.audit.view`.
- **Zero-Leakage Browser Handoff & Backend Endpoints (`src/app/auth/sso/redeem/page.tsx`, `src/app/api/auth/sso/route.ts`, `src/app/api/desktop/auth/sso/route.ts`)**:
  - `POST /api/desktop/auth/sso`: Authenticates desktop bearer token, applies rate limiting (`RATE_LIMIT_CONFIGS.login`), enforces destination allowlist and destination RBAC 4.0 capability, mints 60s ticket, and dispatches browser bridge path using client-side URL fragment (`/auth/sso/redeem#ticket=...`).
  - `/auth/sso/redeem`: Dedicated client-side handoff page that extracts ticket strictly from URL fragment (RFC 3986, never sent to server in GET requests), immediately scrubs ticket from URL and browser history via `history.replaceState`, executes frame-busting against clickjacking, and dispatches redemption via HTTP POST.
  - `POST /api/auth/sso`: Atomically redeems ticket received in JSON body (zero query parameters), signs authentic Next.js session token (`signSessionToken`) with `SessionUser` claims, sets secure HTTP-only `private_lms_session` cookie (SameSite=Lax), logs `STAFF_DESKTOP_SSO_BRIDGE_REDEEMED`, and returns authorized destination.
  - `GET /api/auth/sso`: Strictly disallowed (HTTP 405 / 303 redirect) to prevent credential leakage in browser URLs, navigation history, server access logs, or Referer headers.
- **Desktop Client SSO Service & Native UI Integration (`apps/edclipse-desktop`)**:
  - Created `apps/edclipse-desktop/src/services/desktopAdminSso.ts`: defines `ADMIN_PORTALS` registry, client-side capability checking, and browser dispatch service via Tauri shell.
  - Created `apps/edclipse-desktop/src/components/AdminQuickNav.tsx`: accessible dropdown in desktop `TitleBar` providing 1-click SSO jumping to Support Desk, Payments, Access Matrix, and System Health with live loading feedback.
  - Created `apps/edclipse-desktop/src/views/AdminPortalBridgeView.tsx`: dedicated bridge view with server capability checks (`CAPABILITY GRANTED` / `CAPABILITY REQUIRED`), security architecture explanation, and one-click launch button.
  - Updated `apps/edclipse-desktop/src/components/Sidebar.tsx`: added native navigation items under `PLATFORM MANAGEMENT` for Support Desk, Payments & Invoices, Access Matrix, and System Health.
  - Updated `apps/edclipse-desktop/src/App.tsx`: registered `"support"`, `"access-matrix"`, `"health"` views and added administration items to Global Quick Search (`Ctrl+K`).
- **Phase 2.1 Final SSO Security Hardening & Zero-Trust Verification**:
  - **Atomic Conditional DB Claim (`src/lib/desktop-auth.ts`)**: Every database-backed ticket requires conditional single-use claim (`count === 1`, `usedAt: null`). In-memory fallback strictly isolated to test/dev and NEVER bypasses a failed, missing, or throwing database claim (fails closed with `DATABASE_ERROR`). Added `claimTicket: false` non-destructive pre-validation option.
  - **Honest MFA & Session Assurance (`src/app/api/auth/sso/route.ts`)**: Fabricates zero MFA claims. Accounts requiring MFA (`policy.mfaConfigured` or `policy.status === "ENFORCED"`) are issued an authentic `mfaToken` (`signMfaChallengeToken`) and routed to the platform's supported MFA verification flow (`POST /api/auth/login/mfa`) unless the browser already holds an active, verified MFA session with matching `sessionVersion` for that exact user.
  - **Cross-Account Browser Handoff Defense (`src/app/api/auth/sso/route.ts`, `src/app/auth/sso/redeem/page.tsx`)**: Inspects existing browser session cookie. If the browser holds an active session for a different user account, prevents silent account substitution by presenting an interactive Account Switch Confirmation prompt displaying current and incoming user credentials before claiming the ticket.
  - **Public Page Middleware Whitelist (`src/middleware.ts`)**: Whitelisted `pathname === "/auth/sso/redeem"` in `isPublicPage` to ensure unauthenticated browsers can access the fragment landing page without premature redirect to `/login`.
- **Comprehensive Phase 2.1 Regression Test Suite (`scripts/test_edclipse_phase_2_1_sso.ts`)**:
  - 130 automated tests across 12 verification gates passing with 100% success rate:
    1. Ticket Generation Guard & Rate Limiting
    2. Destination Allowlisting & Open Redirect Defense
    3. Server-Side RBAC 4.0 Capability Enforcement
    4. Atomic Single-Use Redemption & Replay Protection (POST-only)
    5. Time-To-Live (60s TTL) Expiration Defense
    6. Device Revocation & Staff Suspension Invalidation
    7. Client-Side Capability Mapping & Architecture Invariants
    8. Redemption-Time RBAC Revalidation & Safe Browser Handoff
    9. Atomic Database Claim & Concurrency Race Condition Invariants (5 parallel simultaneous claims)
    10. Honest MFA & Session Assurance Invariants (MFA token challenge, established MFA preservation, sessionVersion validation)
    11. Cross-Account Browser Handoff Defense (confirmation prompt, account switch confirmation, clean handoff)
    12. Public Route Whitelist & Middleware Verification (source inspection & live Next.js middleware execution)

---

## [1.7.0-dev] — 2026-10-18
### Phase 2E: Desktop Stabilization, Real CUDA Hardware Verification & Sidecar Hardening

#### Added & Enhanced (Desktop Sidecar Hardening & GPU Acceleration)
- **Local AI Transcription Sidecar Diagnostic Fix (`apps/edclipse-desktop/sidecar/engine.py`)**:
  - Resolved `SITE_PACKAGES` `NameError` in `check_dependencies()` by dynamically querying `sys.prefix` Lib site-packages with fallback to local `SCRIPT_DIR/venv`.
  - Added explicit GPU model deallocation and garbage collection (`gc.collect()`) in the `transcribe_media` `finally` block to guarantee immediate release of VRAM allocations back to the host system.
  - Proved NVIDIA Blackwell RTX 5080 compatibility with CTranslate2 4.8.3, cuBLAS 12, and cuDNN 9 DLL execution without heavy PyTorch dependencies.
- **Physical Hardware CUDA Speech-to-Text Verification (`scripts/test_real_cuda_transcription.py`)**:
  - Implemented automated verification script executing actual neural transcription of `sample_spoken.wav` on physical local NVIDIA GeForce RTX 5080 GPU hardware.
  - Verified 3.44-second end-to-end transcription of 5.58s audio utilizing Faster-Whisper `tiny` with `float16` compute type on CUDA device.
  - Confirmed generation of timestamped cues, accurate English transcript (`"Welcome to the Ed Clips Desk Top Control Center and Local AI Subtitle Studio."`), and RFC-compliant WebVTT and SRT subtitle outputs.
  - Asserted GPU VRAM baseline tracking and confirmed VRAM release post-inference within driver runtime cache tolerance (+277 MB).
- **Comprehensive Phase 2E Stabilization Verification Suite (`scripts/test_edclipse_phase_2e_stabilization.ts`)**:
  - 50 automated tests across 8 verification gates passing with 100% success:
    1. Multi-User Queue Partitioning & Session Isolation
    2. Path Traversal Defense & Regex Sanitization
    3. Corrupted Queue Recovery & Atomic Write Preservation
    4. Secret Hygiene & IPC Field Whitelisting
    5. TUS Resumability, Proactive Refresh & 409 Replay Handling
    6. Natural Numeric Syllabus Sorting & Course Association Integrity
    7. Local RTX 5080 CUDA Whisper Sidecar Diagnostic Verification
- **GitHub Delivery & Merge (PR #21)**:
  - Merged into `main` at commit `72ae28af15ad8f7408a0b0e38d50ce6618e5eb13`.
  - Post-merge GitHub Actions CI run `39144938098` passed with 100% green status.
  - Zero unresolved review findings or security alerts across CodeRabbit and Semgrep.

#### Outstanding Desktop Release-Readiness Gates (Gated Behind Separate Founder Authorization)
- **Gate 1 — Real Bunny Stream Interrupted-Upload Recovery**: Resumption testing against live Bunny CDN using disposable test resources (strictly gated behind separate founder approval).
- **Gate 2 — Standalone Windows Packaged App Launch**: Validation of compiled installer binaries (`.msi` / `.exe`) under fresh Windows user profiles without dev dependencies.
- **Gate 3 — Physical Multi-Account Session Switching**: Live workstation queue switching across distinct instructor accounts asserting persistent standby queue isolation.
- **Gate 4 — Extended CUDA Stress & Multi-File Batching**: Extended transcription runs under multi-hour batch load with continuous VRAM telemetry on the RTX 5080.

---

## [1.6.0-dev] — 2026-10-18
### Phase 2D: Smart Importer Resiliency & Persistent Standby Queue

#### Added & Enhanced (Smart Importer Resiliency & Durability)
- **Native User-Partitioned Standby Queue (`apps/edclipse-desktop/src-tauri/src/lib.rs`, `apps/edclipse-desktop/src/services/tauri.ts`)**:
  - Implemented native JSON persistence in Tauri application data directory isolated strictly per authenticated user (`importer_queue_<userId>.json`).
  - Added strict user ID path traversal protection (`^[a-zA-Z0-9_\-]+$`, 1–128 characters) in Rust core, blocking arbitrary filesystem navigation.
  - Implemented atomic `.tmp` write, disk synchronization (`sync_all`), and rename pattern with safe retry logic to prevent corruption from abrupt shutdowns, antivirus file locks, or power failures.
  - Implemented automatic corruption recovery: unreadable or malformed queue files are safely renamed to timestamped backup files (`.corrupted.<timestamp>`) without data loss, initializing a clean empty queue.
  - Bound all queue persistence operations (`load_importer_queue`, `save_importer_queue`, `clear_importer_queue`) to Tauri runtime's verified session state, blocking cross-user spoofing.
  - Enforced strict property whitelisting in IPC serialization layer (`saveImporterQueue`), ensuring zero tokens, passwords, authorization headers, or sensitive secrets leak to disk.
- **Backend Secure Upload Ticket Refresh (`src/app/api/desktop/videos/upload/route.ts`)**:
  - Extended upload endpoint to accept `existingVideoId` parameter for resumable video imports.
  - Enforced capability guard `content.curriculum.video.upload` via `hasCapability()`.
  - Added server-side ownership verification against `STAFF_DESKTOP_VIDEO_UPLOAD_INITIATED` audit logs with administrative fallback for `ADMIN` and `SUPER_ADMIN` requiring verified database registration (`Lecture` or `Asset`) and course association match (`CROSS_COURSE_MISMATCH` check).
  - Added horizontal privilege escalation defense: unauthorized cross-user refresh attempts are rejected with HTTP 403 `UNAUTHORIZED_TICKET_REFRESH` and automatically logged to `SECURITY_UNAUTHORIZED_ACCESS` audit trail.
  - Added authoritative Bunny Stream lifecycle verification via `getBunnyVideoStatus`: returns HTTP 404 `VIDEO_NOT_FOUND` if deleted, HTTP 502 for upstream failures, and HTTP 409 `VIDEO_ALREADY_COMPLETED` if upload is already finished (`rawStatusCode >= 1 && rawStatusCode !== 6`), preventing corrupting re-upload attempts.
  - Implemented fresh SHA-256 presigned upload authorization generation with updated expiration timestamps and recorded `STAFF_DESKTOP_VIDEO_UPLOAD_RESUMED` audit events.
- **TUS 1.0.0 Resumable Transfer Protocol (`apps/edclipse-desktop/src/services/desktopTusUploader.ts`, `apps/edclipse-desktop/src/services/desktopVideo.ts`)**:
  - Implemented byte-offset resumption using HTTP `HEAD` probe against Bunny TUS endpoint.
  - Added proactive expiration checking (<60 seconds remaining) before `HEAD` probe and `PATCH` chunks, refreshing upload tickets transparently without resetting byte offsets.
  - Added reactive ticket refreshing on HTTP 401/403 responses during chunk transfer with finite retry budget (max 3 retries per chunk) and bounded exponential backoff.
- **Desktop Queue Manager Service (`apps/edclipse-desktop/src/services/desktopQueueManager.ts`)**:
  - Implemented bounded background worker pool hard-capped at 2 parallel uploads (`MAX_QUEUE_CONCURRENCY`).
  - Implemented exponential backoff with jitter (2s, 4s, 8s, 16s, 32s + 0–500ms) for transient network failures up to 5 attempts (`MAX_QUEUE_RETRIES`).
  - Added local file integrity checking (verifies file existence and exact byte length before upload).
  - Added network awareness: automatically pauses transfers when offline and resumes when connectivity is restored.
  - Added comprehensive item and queue controls: Pause, Resume, Retry, Cancel, Remove, Clear Completed.
- **Smart Importer UI Integration (`apps/edclipse-desktop/src/views/SmartCourseImporterView.tsx`)**:
  - Added top header Standby Queue toggle badge displaying active and total queue counts.
  - Decoupled queue panel render state to allow instructors to minimize/close the panel while background uploads continue unimpeded.
  - Added "Enqueue Unmatched Lectures to Queue" button in Actions card for batch importing unmatched syllabus lectures, correctly filtering out excluded sections.
  - Added collapsible Standby Queue panel rendering aggregate metrics (Total, Standby, Uploading, Completed, Failed, Paused, Overall Progress %) and per-item progress bars.
  - Added bi-directional scan synchronization: completed queue uploads automatically update scanned package lectures to `VERIFIED` with corresponding Bunny video IDs.

#### Added (Verification & Testing)
- **Phase 2D Backend Upload Refresh Regression Suite (`scripts/test_edclipse_phase_2d_upload_refresh.ts`)**:
  - 21 automated tests covering authentication guards, UUID format validation, path traversal defense, ownership verification, horizontal privilege escalation protection, admin fallback with DB verification, cross-course mismatch protection, Bunny lifecycle checks (404, 409, 200), audit logs, and backward compatibility (100% green).
- **Desktop Importer Queue Vitest Suite (`apps/edclipse-desktop/src/test/importer-queue.test.ts`)**:
  - 11 automated Vitest tests validating per-user queue isolation, secret hygiene, bounded concurrency, TUS byte-offset resumption, proactive ticket refresh, reactive 401/403 refresh with retry exhaustion and backoff, file size integrity checking, and 409 completed video handling (100% green).
- **Rust Tauri Core Unit Tests (`apps/edclipse-desktop/src-tauri/src/lib.rs`)**:
  - 8 automated unit tests validating regex user ID security, atomic write, disk sync, safe rename retry, corrupted backup recovery, session user authorization, and resource classification (8/8 tests passing).

---

## [1.5.0-dev] — 2026-10-18
### Phase 2C: Desktop Course Workspace Native UI/UX Parity

#### Added & Enhanced (Desktop Course Workspace Parity)
- **Course Workspace Switcher (`apps/edclipse-desktop/src/components/workspace/CourseWorkspaceSwitcher.tsx`)**:
  - Implemented desktop-native Course Workspace Switcher embedded directly in the workspace explorer header.
  - Automatically scopes the workspace to the active course's workspace while providing immediate 1-click switching back to the global Master Course Library.
  - Searchable course selector with debounced queries filtering by title and slug.
  - Paginated course catalog navigation ("Load More Courses") supporting arbitrarily large course catalogs without truncation or unbounded memory overhead.
  - Full keyboard accessibility with support for ArrowUp / ArrowDown navigation, Enter selection, and Escape dismissal.
- **Per-User Course Workspace Persistence (`apps/edclipse-desktop/src/App.tsx`)**:
  - Bound active course selection to the authenticated user ID (`edclipse_active_course_${session.user.id}`), eliminating cross-account state leakage when multiple staff or instructors share a machine.
  - Automatic graceful fallback to the Master Course Library when an account signs out, when switching users, or if a stored course ID is deleted or inaccessible.
- **Race Condition & Stale Request Protection (`apps/edclipse-desktop/src/views/CourseWorkspaceView.tsx`)**:
  - Integrated request sequence tracking (`initReqIdRef`, `treeReqIdRef`, `contentReqIdRef`) across workspace initialization, folder hierarchy tree traversal, and asset pagination.
  - In-flight responses from previous course or folder switches are safely discarded when an out-of-order response resolves, preventing UI desynchronization.
- **Dedicated In-View Operation Feedback Banner (`apps/edclipse-desktop/src/views/CourseWorkspaceView.tsx`)**:
  - Added structured, non-blocking operation feedback banners (Success, Error, Warning, Info) replacing intrusive browser alert popups.
  - Implemented explicit security guidance on HTTP 403 bulk video deletion failures: explains that deleting video assets requires `content.curriculum.video.delete_file` capability and confirms that "Zero assets were deleted. The entire batch was rejected atomically."
  - Auto-dismisses transient success notifications after 6 seconds with permanent manual dismissal (`X`).
- **Curriculum Editor Course Scoping Integration (`apps/edclipse-desktop/src/views/CurriculumEditorView.tsx`)**:
  - Enhanced the "Open Course Workspace" action in Curriculum Editor to forward `selectedCourse.id`, transitioning directly to the scoped workspace for that syllabus without requiring manual search.
- **Course-Scoped API Binding (`apps/edclipse-desktop/src/services/desktopWorkspace.ts`)**:
  - Extended `fetchWorkspace(session, courseId, options)` to forward `?courseId=...`, retrieving or creating the designated course-scoped workspace.

#### Added (Verification & Testing)
- **Desktop Course Workspace Test Suite (`apps/edclipse-desktop/src/test/workspace-switcher.test.tsx`)**:
  - 9 automated Vitest test cases validating default Master Library rendering, scoped course loading, dropdown selection, keyboard navigation, incremental catalog pagination, per-user storage isolation, HTTP 403 bulk video deletion feedback, and graceful fallback on deleted courses.
  - 100% test pass rate across desktop Vitest suite (44/44 passed across 7 test files).

---

## [1.4.0-dev] — 2026-10-18
### Phase 2B: Desktop API Hardening & Security Patching

#### Fixed & Hardened (Security — VULN-01)
- **Bulk Asset Deletion Authorization Invariant Hardening (`src/app/api/desktop/workspace/assets/bulk/route.ts`)**:
  - Eliminated authorization bypass where staff holding only `content.curriculum.attachments.delete` could bulk-delete `VIDEO` assets (which strictly require `content.curriculum.video.delete_file` on single-asset deletion).
  - Enforced atomic pre-flight audit of all target assets in the bulk deletion batch: if any target asset is of type `VIDEO`, the endpoint strictly verifies that the actor holds `content.curriculum.video.delete_file`.
  - Enforced atomic reject-all semantics for mixed batches: if an actor attempts to delete a mixed batch (e.g. 1 Document + 1 Video) without holding video deletion authority, the entire request fails immediately with HTTP 403 Forbidden and ZERO assets are deleted (eliminating partial deletion vulnerabilities).
  - Maintained full parity between bulk deletion and single asset deletion (`src/app/api/desktop/workspace/assets/[id]/route.ts`).

#### Optimized & Scaled (Performance — PERF-01)
- **Bounded Curriculum Retrieval & Course-Scoped Pagination (`src/app/api/desktop/workspace/lectures/route.ts`, `apps/edclipse-desktop/src/services/desktopWorkspace.ts`)**:
  - Eliminated unbounded multi-course curriculum retrieval (previously loaded every course, section, lecture, and asset in the database in a single query).
  - Added single-course scoped lookup fast-path (`GET /api/desktop/workspace/lectures?courseId=...`), querying only the targeted course and its curriculum hierarchy.
  - Added bounded pagination (`page`, `limit`) with default page size 50 and safe maximum clamped to 100.
  - Added keyword search filtering (`?search=...`) across course title and slug with deterministic ordering.
  - Added structured pagination metadata (`page`, `limit`, `totalCourses`, `totalPages`, `hasNextPage`, `hasPrevPage`).
  - Maintained 100% backward compatibility with desktop client contract (`associationsCount`, `resources`, `hasVideo`, `bunnyVideoId`).
  - Updated desktop client service `fetchCurriculumCourses` to support both string `courseId` parameter and structured `{ courseId?, page?, limit?, search? }` query options.

#### Improved & Hardened (Robustness — ROBUST-01)
- **Safe RFC-Compliant JSON Parsing & Error Handling (`src/lib/desktop-auth.ts`, `src/lib/workspace-service.ts`, Desktop API Routes)**:
  - Implemented `parseJsonBody<T>(req, options)` in `src/lib/desktop-auth.ts`, catching `SyntaxError` from malformed JSON payloads and returning RFC-compliant HTTP 400 Bad Request with `{ success: false, error: "INVALID_JSON" }` instead of unhandled HTTP 500 crashes.
  - Validated that parsed payloads are non-null objects, rejecting primitive JSON strings/numbers/booleans.
  - Supported `allowEmpty: true` on permissive mutation endpoints (`/sync-bunny`, `/device/revoke`), defaulting to `{}`.
  - Implemented `safeJsonParse<T>(value, fallback)` utility across `workspace-service.ts` and asset routes, safely recovering from corrupted database JSON metadata strings without crashing API handlers.
  - Hardened all 14 Desktop API mutation handlers with `parseJsonBody`:
    - `POST /api/desktop/workspace/assets/bulk`
    - `POST /api/desktop/workspace/assets`
    - `POST /api/desktop/workspace/assets/link`
    - `POST /api/desktop/workspace/folders`
    - `PATCH /api/desktop/workspace/folders/[id]`
    - `POST /api/desktop/workspace/sync-bunny`
    - `POST /api/desktop/curriculum`
    - `POST /api/desktop/courses/import`
    - `POST /api/desktop/videos/upload`
    - `PATCH /api/desktop/videos/upload`
    - `POST /api/desktop/device/revoke`
    - `POST /api/desktop/auth/token`
    - `POST /api/desktop/auth/refresh`
    - `POST /api/desktop/auth/authorize`

#### Added (Verification & Testing)
- **Phase 2B Hardening Test Suite (`scripts/test_edclipse_phase_2b_hardening.ts`)**:
  - Implemented 29 automated test cases covering Gate 1 (VULN-01 Bulk Deletion Invariants), Gate 2 (PERF-01 Bounded Lectures & Scoping), and Gate 3 (ROBUST-01 Safe JSON Parsing).
  - 100% test pass rate (29/29 passed, 0 failed).
  - Added hermetic in-memory mock fallback enabling offline execution without active PostgreSQL daemon.

---

## [1.3.2] — 2026-10-18
### Phase 1K: Controlled PR Merge, Main Synchronization & CI Verification

#### Merged & Synchronized
- Merged Pull Request #17 (`fix/ci-desktop-tauri-resolution`) into `main` at commit `fe81801`.
- Clean merge with zero conflicts and zero divergence; synchronized local `main` with `origin/main`.
- Verified GitHub Actions CI run `39103816654` passing completely across all 4 build, typecheck, unit test, and PostgreSQL integration jobs.

---

## [1.3.2-dev] — 2026-10-18
### Phase 1J: Desktop Workspace Foreign Key Index Repair & CI Verification

#### Fixed & Optimized
- **Leading-Column B-Tree Foreign Key Index Coverage (`prisma/schema.prisma`, migration `20261018120000_desktop_workspace_foreign_key_indexes`)**:
  - Resolved 3 unindexed foreign keys identified by the Edclipse 7.0 Phase 2 Database & Performance Optimization test suite (`scripts/test_edclipse_7_0_phase_2.ts` Gate 1 audit against `pg_constraint` and `pg_index`):
    - Added `@@index([parentId])` to `model Folder` (providing leading-column B-tree index coverage for the self-referential hierarchy foreign key; previously only covered as column 1 in composite index `[workspaceId, parentId]`).
    - Added `@@index([targetFolderId])` to `model WorkspaceUploadJob` (providing leading-column index for folder foreign key).
    - Added `@@index([assetId])` to `model WorkspaceUploadJob` (providing leading-column index for asset foreign key).
  - Created idempotent, 100% additive SQL migration `prisma/migrations/20261018120000_desktop_workspace_foreign_key_indexes/migration.sql` with `CREATE INDEX IF NOT EXISTS`.
  - Zero table alterations, column type changes, data mutations, or locking regressions. Formatted and validated cleanly with Prisma v6.19.3.

### Phase 1I: Private LMS Security Test Reconciliation & PR #17 Verification

#### Fixed & Reconciled
- **Private LMS Security Test Suite Reconciliation (`scripts/test_edclipse_7_0_phase_1.ts`)**:
  - Reconciled historical Edclipse 7.0 Test Suite 3 assertions with the authoritative v1.2.1 Private LMS security model (`src/middleware.ts`, commit `8d75866`).
  - Resolved outdated open storefront assumptions: verified that unauthenticated requests to `/`, `/courses`, `/courses/[slug]`, `/subscribe`, and `/faq` strictly redirect to `/login` (with destination preserved via `from=...`).
  - Corrected unauthenticated API assertions: verified that private catalog, discovery, settings, and course reviews endpoints (`/api/faq`, `/api/settings`, `/api/membership-comparison`, `/api/courses/search`, `/api/courses`, `/api/membership/tiers`, `/api/courses/[slug]/reviews`) strictly return HTTP 401 Unauthorized.
  - Reaffirmed and expanded public surface coverage: verified unauthenticated access permitted to legal, contact, and account recovery surfaces (`/terms`, `/privacy`, `/copyright`, `/contact`, `/admin/claim-owner`, `/auth/desktop-authorize`, `/auth/mfa/setup`, `/invite/*`, `/account-status`, `/pending-approval`, `/verify-email`, `/login`, `/register`, `/api/health`, `/api/contact`, `/api/admin/owner-claim/status`, `/api/desktop/capabilities`).
  - Added active authenticated learner verification for `/`, `/courses`, and `/api/courses`.
  - Expanded non-active learner restrictions (PENDING and SUSPENDED) and verified staff admin role routing to `/admin`.
  - Zero modifications to production application code or middleware; `src/middleware.ts` remained completely untouched.

### Phase 1F: GitHub CI Failure Repair & Workspace Dependency Synchronization

#### Fixed
- **GitHub Actions Clean-Install Dependency Resolution (`.github/workflows/payments-postgresql-integration.yml`)**:
  - Resolved build failure where clean GitHub Actions runners failed during `pnpm exec tsc --noEmit` with `TS2307: Cannot find module '@tauri-apps/api/core' or its corresponding type declarations` in desktop service files.
  - Root Cause: CI workflow executed `pnpm install --frozen-lockfile` at root without installing the workspace dependencies for `apps/edclipse-desktop` (which uses `package-lock.json`). When root `tsc --noEmit` traversed into `tests/test_d3_3_2_connection_fix_suite.ts` and followed imports into desktop services, module resolution failed because `apps/edclipse-desktop/node_modules` was absent on clean runners.
  - Fix: Updated the CI `Install dependencies` step to run `npm --prefix apps/edclipse-desktop ci` alongside `pnpm install --frozen-lockfile`, guaranteeing exact, immutable installation of desktop dependencies from `package-lock.json` on clean runners without modifying application code or suppressing TypeScript checks.

### Phase 1A: Safe Stabilization & Development Foundation

#### Added & Improved
- **Desktop Automated Unit & Component Test Suite (`apps/edclipse-desktop/src/test/*`)**:
  - Configured Vitest 5.0.5 and React Testing Library 16.3.3 for the Tauri desktop application with JSDOM.
  - Implemented 35 passing tests across 6 dedicated test suites:
    - `auth.test.ts`: RFC 7636 PKCE derivation, SHA-256 code challenge, persistent device ID generation, secure session load/save/clear.
    - `session.test.ts`: 200 OK verification, 401 automatic token renewal, device revocation failure handling, single-flight refresh mutex, offline network error preservation, logout request cancellation.
    - `http.test.ts`: JSON body auto-serialization, FormData header boundary handling, raw non-JSON response handling, global request cancellation (`abortAllDesktopRequests`).
    - `importer.test.ts`: DOS 8.3 short filename alias matching (`match83Alias`), stem/number mismatch rejection, multi-factor duplicate classification (`VERIFIED`, `PROBABLE`, `CONFLICT`, `UNMATCHED`).
    - `navigation.test.tsx`: Sidebar group rendering, view selection dispatch, course sub-menu collapsible toggle, authenticated vs unauthenticated staff pill states.
    - `loading-error.test.tsx`: Locked welcome screen, loading states during session validation, error banner rendering, browser authorization progress, cancellation handling.
- **Desktop Bundle Code-Splitting & Performance Optimization (`apps/edclipse-desktop/src/App.tsx`, `vite.config.ts`)**:
  - Refactored `App.tsx` view loading using `React.lazy()` with unified `<Suspense>` loading fallback.
  - Configured Rollup manual chunking separating `vendor-react` and `vendor-lucide`.
  - Reduced initial JavaScript entry bundle from 787.45 kB (194.16 kB gzip) to 126.02 kB (31.44 kB gzip) — an **84.0% reduction** in cold-boot entry size.
  - Completely eliminated Vite chunk size warning (>500 kB).
- **Architecture & Master Roadmap Reconciliation (`brain/*`)**:
  - Updated Master Roadmap Phase 2 & 3 with explicit requirement that the Desktop Control Center must ultimately provide full native functional coverage of the website Admin Panel (Support Desk, Payments, Staff & Permissions, Bank Accounts, Platform Audit Logs), with browser SSO deep-links designated strictly as an interim convenience.
  - Removed speculative multi-tenancy from the primary roadmap per Founder directive.
  - Synchronized `00_PROJECT_STATUS.md`, `01_UNIFIED_MASTER_ROADMAP.md`, `02_FEATURE_IMPLEMENTATION_INVENTORY.md`, `03_WEBSITE_DESKTOP_INTEGRATION_MATRIX.md`, `13_TESTING_AND_RELEASE_STATUS.md`, and `15_SECURITY_AND_TECHNICAL_DEBT_REGISTER.md`.

---

## [1.3.1] — 2026-10-17
### Master Authentication, MFA, Device Sessions & Desktop Security Hotfix v2

#### Added & Fixed
- **Desktop OAuth PKCE Stale-Cookie Recovery (`src/middleware.ts`, `src/app/login/page.tsx`)**:
  - Middleware checks `returnUrl`, `reauth=1`, and `reason` parameters on `/login` to bypass automatic `/account` redirects for logged-in sessions, eliminating infinite redirect loops when linking the Desktop Control Center.
- **Explicit Email OTP Dispatch Protection (`src/app/login/page.tsx`, `src/app/account/security/page.tsx`)**:
  - Eliminated automatic email dispatch on MFA challenge presentation, tab navigation, and settings modal load. Email dispatch occurs strictly upon explicit user click on "Send Code", with a 60-second cooldown.
- **RFC 6238 QR Code Reliability (`src/lib/qr-generator.ts`, `src/lib/mfa.ts`)**:
  - Adopted industry-standard QR generator with high-contrast SVG module rendering, quiet zone compliance, and validated bit-for-bit with real `jsQR` decoders.
- **Staff Multi-Session Policy (`src/lib/session.ts`, `src/app/api/auth/sessions/route.ts`)**:
  - Supported up to 5 concurrent workstation and browser sessions for Founder and platform staff. FIFO eviction only triggers when exceeding 5 active sessions. Student `SINGLE_DEVICE` and `TWO_DEVICES` enforcement preserved.
- **Authenticator App Step-Up Replacement (`src/lib/mfa-policy.ts`, `src/app/api/auth/mfa/setup/route.ts`)**:
  - Replacing an active Authenticator app requires fresh step-up authorization. Pending secrets remain isolated and do not overwrite the active secret until verification succeeds.
- **Staff Mandatory MFA Deactivation Block (`src/lib/mfa-policy.ts`, `src/app/account/security/page.tsx`)**:
  - Enforced policy preventing staff accounts from removing their last remaining active MFA method (`MFA_MANDATORY_CANNOT_DISABLE`). Disabling an MFA method is permitted only when an alternative active method remains.
- **Desktop Device Registry & Remote Web Revocation (`src/lib/desktop-auth.ts`, `src/app/api/auth/desktop-devices/route.ts`)**:
  - Added desktop device management to `/account/security`. Workstations can be remotely revoked by the user, immediately invalidating unexpired 15-minute access JWTs with HTTP 401 `DEVICE_REVOKED` and locking the desktop client.
  - Added `/api/auth/sessions/sign-out-everywhere` to revoke all active browser sessions (except the current session) and all desktop workstations simultaneously.

---

## [1.3.0] — 2026-10-17
### Edclipse Platform Two-Factor Authentication (Phase 3A & Phase 3B Website Integration)

#### Added
- **Two-Stage Authentication Flow (`src/app/api/auth/login/route.ts`, `src/app/api/auth/login/mfa/route.ts`)**:
  - Implemented secure two-stage login issuing short-lived (5m TTL) purpose-bound `mfa_challenge` tokens.
  - Dedicated `/api/auth/login/mfa` endpoint verifies TOTP, Email OTP, or 64-bit recovery codes before issuing full authenticated sessions with `mfaVerified: true`.
- **Role-Based MFA Policy Engine (`src/lib/mfa-policy.ts`)**:
  - Founder and Administrator: Mandatory MFA with safe 14-day enrollment grace period (zero immediate lockout).
  - Platform Staff: Mandatory MFA after 14-day enrollment grace period.
  - Students: Strictly optional (never forced, zero disruption to registration or payments).
  - Staff Final Method Protection: Prevents staff accounts subject to mandatory MFA from disabling their final active 2FA method (`CANNOT_DISABLE_FINAL_MFA`).
- **Sandboxed Setup Token Architecture (`src/lib/tokens.ts`)**:
  - Staff accounts post-deadline receive a 15-minute restricted `mfa_setup_required` token redirecting to `/account/security?setup=mandatory`.
  - Blocks access to administrative and desktop control APIs until MFA enrollment and verification succeed.
- **Email OTP Engine (`src/lib/mfa-email.ts`, `src/app/api/auth/mfa/send-email-otp/route.ts`)**:
  - 6-digit CSPRNG integer with HMAC-SHA256 verification against server-held secret (`MFA_HMAC_SECRET`).
  - Atomic database verification and single-use consumption (`updateMany` with `where: { usedAt: null }`).
  - 60-second per-code cooldown and cross-challenge generation quota (max 5 per 15 min).
  - Integrated branded dark-mode email delivery (`src/lib/email.ts`) with development mock store.
- **Authenticator App (TOTP) Security (`src/lib/mfa.ts`, `src/lib/mfa-crypto.ts`, `src/app/api/auth/mfa/setup/route.ts`, `src/app/api/auth/mfa/enable/route.ts`)**:
  - RFC 6238 TOTP engine with monotonic counter replay defense (`totpLastUsedCounter`).
  - AES-256-GCM envelope encryption at rest (`enc:v1:<iv>:<tag>:<ciphertext>`) for secrets.
  - Interactive QR code enrollment matrix and manual key entry.
- **64-Bit Cryptographic Recovery Codes (`src/lib/mfa-recovery.ts`, `src/app/api/auth/mfa/recovery-codes/route.ts`)**:
  - Upgraded recovery codes to 64-bit CSPRNG entropy ($2^{64} \approx 1.84 \times 10^{19}$) in `XXXX-XXXX-XXXX-XXXX` format.
  - Salted bcrypt storage at rest; plaintext displayed strictly once.
  - Single-use atomic consumption and rate-limiting (max 5 attempts per 15 min).
  - Preserved backward compatibility for legacy 32-bit codes.
- **Account Security Center (`src/app/account/security/page.tsx`)**:
  - Unified management dashboard for Students and Staff.
  - Dynamic 14-day staff enrollment deadline countdown banner.
  - Individual activation and deactivation for TOTP and Email OTP.
  - Preferred method selector and recovery code viewer/regenerator with TXT download.
- **Desktop OAuth PKCE MFA Assurance (`src/app/auth/desktop-authorize/page.tsx`, `src/app/api/desktop/auth/authorize/route.ts`)**:
  - Enforced `mfaVerified: true` requirement before approving desktop authorization for staff.
  - Prevents pre-MFA browser sessions from silently bypassing mandatory Two-Factor Authentication.

---

## [1.2.3] — 2026-10-17
### Edclipse Desktop Control Center v1.2.3 Mandatory Staff Authentication & Security Hardening

#### Added
- **Mandatory Staff Authentication Gate (`apps/edclipse-desktop/src/components/auth/LockedWelcomeScreen.tsx`)**:
  - Implemented `LockedWelcomeScreen` preventing unauthenticated access to the Desktop Control Center.
  - Requires server-verified authentication before mounting the main application view hierarchy.
  - Interactive PKCE browser consent workflow with up to 90s timeout, copyable link fallback, and cancellation.
  - Displays environment targeting, version badge (`v1.2.3`), and hardware accelerator status (RTX 5080 CUDA).
- **Native Command Invocation Boundary Hardening (`apps/edclipse-desktop/src-tauri/src/lib.rs`)**:
  - Implemented `check_command_auth` native guard backed by atomic `AppState.is_authenticated`.
  - Protected privileged Tauri commands (`transcribe_media`, `export_subtitles`, `load_history`, `add_history_entry`, `clear_history`, `load_subtitle_queue`, `save_subtitle_queue`, `clear_subtitle_queue`, `pick_course_folder`, `scan_course_directory`) against unauthenticated invocation (`DESKTOP_AUTH_REQUIRED`).
  - Added `set_app_auth_state` IPC command synchronizing native and frontend authentication states.
- **Server-Authoritative Session Validation (`apps/edclipse-desktop/src/services/desktopAuth.ts`)**:
  - Added `validateDesktopSession` verifying saved sessions against `GET /api/desktop/me`.
  - Graceful offline tolerance: network disconnects and server 5xx errors preserve local session credentials without locking out offline local workflow.
  - Automatic single-flight token refresh on 401 response; invalid or revoked sessions purge credentials safely.
- **Window Focus / Resume from Sleep Watchdog (`apps/edclipse-desktop/src/App.tsx`)**:
  - Revalidates session credentials with server upon window focus or resume from OS sleep.
  - Instantly halts running neural transcription jobs (`cancelTranscription("active")`) and in-flight HTTP requests if revocation is detected.
- **Explicit Sign-Out Workflow (`apps/edclipse-desktop/src/components/TitleBar.tsx`, `apps/edclipse-desktop/src/App.tsx`)**:
  - Added explicit Sign Out button to desktop TitleBar triggering server-side revocation (`POST /api/desktop/auth/logout`), clearing disk session, resetting native command authorization, and returning to `LockedWelcomeScreen`.
- **Authoritative Version Single Source of Truth (`apps/edclipse-desktop/src/version.ts`)**:
  - Established `src/version.ts` as the single authoritative version source across the desktop codebase.
  - Synchronized `package.json`, `Cargo.toml`, and `tauri.conf.json` to `1.2.3`.
  - Bound version identifiers dynamically in `AboutView.tsx`, `SettingsView.tsx`, `TitleBar.tsx`, and `LockedWelcomeScreen.tsx`.

---

## [1.2.2] — 2026-10-17
### Edclipse Platform & Desktop Control Center v1.2.2 Authentication & Session Stabilization

#### Added
- **Multi-Session Concurrency for Platform Staff (`src/lib/session.ts`)**:
  - Implemented 5-session rolling window FIFO concurrency for platform staff (`FOUNDER`, `ADMINISTRATOR`, etc.).
  - Prunes oldest session on 6th concurrent login, preventing session eviction loops across multiple workstations.
  - Strictly preserves single-session enforcement (`SINGLE_DEVICE`) for students.
- **Single-Flight Refresh Mutex (`apps/edclipse-desktop/src/services/desktopAuth.ts`)**:
  - Implemented `activeRefreshPromise` single-flight mutex preventing concurrent refresh token rotation collisions.
  - Collapses concurrent 401s across background threads into a single HTTP rotation request.
- **Proactive Session Watchdog (`apps/edclipse-desktop/src/App.tsx`)**:
  - Implemented 45-second lifecycle timer refreshing near-expiry access tokens ($< 2$ minutes) while app is active.
- **Truth-in-UI Header Evaluation (`apps/edclipse-desktop/src/components/TitleBar.tsx`)**:
  - Added real-time token expiration evaluation with amber "Session Expired" badge and click-to-reconnect handler.
- **Dedicated Connectivity Probe Target (`apps/edclipse-desktop/src-tauri/src/lib.rs`, `apps/edclipse-desktop/src/views/SettingsView.tsx`)**:
  - Pinned Tauri ping probe to lightweight `/api/desktop/me`.
  - Added automatic token refresh and retry on `AUTHENTICATION_REQUIRED` in Settings view.

#### Changed
- **Server-Authoritative Desktop Consent (`src/app/auth/desktop-authorize/page.tsx`)**:
  - Replaced client-side JWT extraction with `requireActiveUser()`.
  - Added automatic dead session cookie purge (`cookieStore.delete(SESSION_COOKIE_NAME)`) before login redirect to eliminate circular redirect loops.
- **Session Version Decoupling for Staff (`src/app/api/auth/login/route.ts`)**:
  - Decoupled routine staff website logins from `sessionVersion` increments, enabling concurrent website and desktop sessions.
  - Retained strict `sessionVersion` incrementing for students and global security revocations.
- **Open-Redirect Hardening (`src/app/login/page.tsx`, `src/middleware.ts`)**:
  - Added `!returnUrl.includes("\\")` to prevent WHATWG URL parser backslash protocol-relative open-redirect bypasses.
- **SessionMonitor Route Exemption (`src/components/SessionMonitor.tsx`)**:
  - Added `/auth/desktop-authorize` to `PUBLIC_ROUTES` to eliminate modal popup overlay during OAuth authorization.

---

## [1.2.1] — 2026-10-17
### Edclipse Desktop Control Center v1.2.1 Forensic Fixes & Backend Optimization

#### Added
- **High-Performance Bulk Subtitle Endpoint (`src/app/api/desktop/curriculum/subtitles/bulk/route.ts`)**:
  - Replaces 143 failing serial HTTP requests with a single server-side roundtrip.
  - Protected with `requireDesktopStaff(req, "content.curriculum.view")` and IP-based rate limiting.
  - Queries PostgreSQL canonical `TRANSCRIPT` asset associations in a single query.
  - Aggregates remote Bunny Stream video caption tracks via batch pagination (2 pages for 143 videos).
  - Returns unified `captionsMap` keyed by `lectureId` and summary coverage metrics.
  - Safely converts PostgreSQL `BigInt` file sizes (`la.asset.fileSize`) to standard numbers for JSON serialization.
- **Dual-Layer Subtitle Recognition (`apps/edclipse-desktop/src/components/curriculum/CurriculumSubtitlesTab.tsx`)**:
  - Implemented `checkLectureHasSubtitles()` inspecting both remote Bunny captions and local `TRANSCRIPT` assets (.vtt / .srt).
  - Guarantees instant 100% course subtitle coverage recognition (143/143).
- **Built-in Sample Audio Bundle (`apps/edclipse-desktop/src-tauri/src/lib.rs`, `apps/edclipse-desktop/src/services/tauri.ts`)**:
  - Bundled `sample_spoken.wav` in Tauri resources and registered in `tauri.conf.json`.
  - Added `get_sample_audio_path` Tauri command with 4-tier path resolution (resource dir, executable ancestors, working directory, and dev paths).
  - Wired into `SubtitleStudioView.tsx` so "Load Sample Audio" works seamlessly in both development and packaged production installations.

#### Changed
- **Automatic OAuth 2.0 PKCE Token Refresh (`apps/edclipse-desktop/src/services/desktopWorkspace.ts`)**:
  - Routed bulk subtitle requests through central `workspaceRequest` wrapper.
  - Transparently handles HTTP 401 expiration, executes `refreshDesktopSession()`, and retries requests without user disruption.
- **Curriculum & Lecture Publication Status Synchronization (`src/app/api/desktop/workspace/lectures/route.ts`, `apps/edclipse-desktop/src/views/CurriculumEditorView.tsx`)**:
  - Added `status: true` and `description: true` to Course query selector.
  - Added `status: true` to Section query selector.
  - Added `status: true` and `duration: true` to Lecture query selector.
  - Mapped lecture resource associations (`asset.role`, `asset.title`, `asset.fileName`, `asset.fileSize`).
  - Added `description?: string | null` and `resources?: any[]` to `CurriculumCourseItem`.
  - Strongly typed `selectedCourse` in `CurriculumEditorView` to preserve live PostgreSQL statuses without defaulting to `DRAFT`.
- **Settings Ping Server Authentication Header (`apps/edclipse-desktop/src/views/SettingsView.tsx`, `apps/edclipse-desktop/src/App.tsx`)**:
  - Wired `session.accessToken` into `checkServerConnectivity` call so authenticated sessions report `CONNECTED` (green badge) instead of `AUTH REQUIRED`.
- **Bunny Stream Video Client Batch Caption Exposure (`src/lib/bunny.ts`)**:
  - Added `captions?: BunnyCaptionItem[]` to `BunnyVideoItem` interface.
  - Mapped `captions` array during bulk video listing.
- **Roadmap Synchronization (`apps/edclipse-desktop/src/views/RoadmapView.tsx`)**:
  - Updated Phase D2.5 and Phase D3 to `COMPLETED & STABILIZED`.
  - Marked Phase D4 as `NEXT MILESTONE`.

---

## [7.0.0-phase.3] — 2026-10-13
### Edclipse 7.0 Phase 3: Secure Bunny Stream Delivery & Direct CDN Offloading

#### Added
- **Cryptographic Bunny Stream Token Engine (`src/lib/bunny.ts`)**:
  - Implemented official SHA-256 Embed View token generation and verification: `SHA256(SecurityKey + VideoID + Expiration)`.
  - Implemented official BunnyCDN Token Authentication V2 (HMAC-SHA256) directory tokens with `token_path=/{videoId}/` so authorization cascades seamlessly from `playlist.m3u8` to child `.ts` chunks without individual chunk signing requests.
  - Implemented multi-quality signed direct MP4 fallbacks (1080p, 720p, 480p, 360p) and adaptive signed HLS URLs.
  - Enforced strict fail-closed token validation with timing-safe comparison and expiration enforcement.
  - Guaranteed absolute server secret non-disclosure: signing keys and internal API tokens are never exposed in public configuration or client responses.
- **Server-Authoritative Playback Authorization Service (`src/lib/video-delivery.ts`)**:
  - Centralized 5-point playback authorization validating active session, account standing (`ACTIVE` only; `PENDING`, `SUSPENDED`, `REJECTED` denied), published lifecycle (drafts hidden from students), course entitlement (`checkLectureEntitlement`), and platform staff preview authorization (`ADMIN`, `SUPER_ADMIN`, `PLATFORM_ADMIN`, `courses.view`).
  - Integrated entitlement-protected WebVTT subtitle track resolution (`/api/attachments/[id]?vtt=true`).
  - Enforced formal retirement of legacy Google Drive video provider with HTTP 410 Gone (`PROVIDER_RETIRED`).
- **Player.js PostMessage Integration & Graceful Token Recovery (`src/components/player/VideoPlayer.tsx`)**:
  - Bound `iframeRef` and implemented bidirectional Player.js `window.postMessage` communication with Bunny Stream iframe.
  - Replaced substring origin checks with exact trusted origin validation (`TRUSTED_BUNNY_PLAYER_ORIGINS`: `https://iframe.mediadelivery.net` and `https://player.mediadelivery.net`).
  - Added strict iframe window identity check (`event.source === iframeRef.current.contentWindow`) to reject messages from unrelated windows or stale iframes.
  - Targeted postMessage commands to exact `event.origin` rather than insecure wildcard `*`.
  - Handled `ready` event to automatically seek to `savedPosition` for seamless playback resume.
  - Handled `timeupdate` events to track student progress and enforce one-way 90% auto-completion.
  - Handled `ended` event to mark lecture completed and advance autoplay to the next lecture.
  - Added graceful token expiration recovery overlay with single-click "Refresh Player" button to renew signed playback without losing student state.
- **Fail-Closed Playback & Timing-Safe Verification (`src/lib/bunny.ts`, `src/lib/video-delivery.ts`)**:
  - Removed regular string comparison fallback in `verifyBunnyEmbedToken`; enforced 64-char hex validation, finite expiration, and exclusive `crypto.timingSafeEqual`.
  - Enforced fail-closed behavior across all Bunny token generators: missing `BUNNY_STREAM_TOKEN_AUTH_KEY` returns `isSigned: false` and empty URLs.
  - Configured `resolveSecurePlaybackAuth` to return HTTP 500 (`STREAM_SIGNING_NOT_CONFIGURED`) when signing keys are absent, prohibiting unsigned playback (`UNSIGNED_PLAYBACK_PROHIBITED`).
  - Sanitized direct provider URLs to reject unsafe protocols (`javascript:`, `data:`, `file:`) with HTTP 400 (`UNSAFE_DIRECT_URL`).
- **Automated Phase 3 Regression & Integration Test Suite (`scripts/test_edclipse_7_0_phase_3.ts`, `scripts/run_phase3_qa.ps1`)**:
  - 123 automated test assertions covering cryptographic signing, negative token format validation, fail-closed signing, persona authorization matrix, direct CDN offloading, token probe tamper resistance, Player.js contracts, forged message rejection, and financial invariants.

#### Changed
- **Zero Next.js Application Server Proxying & Direct CDN Delivery**:
  - `src/app/api/video/[lectureId]/route.ts`: Purged Next.js `fetch(sourceUrl)` buffering and `new NextResponse(remoteRes.body)` chunk streaming. Redirects (307) directly to signed Bunny CDN HLS/MP4 streams, completely offloading Range requests, chunk buffering, and multi-gigabyte media bandwidth to Bunny CDN edge.
  - `src/app/api/embed/[lectureId]/route.ts`: Upgraded from unsigned 307 redirect to authorized, signed embed URL generation with tamper/probe token inspection and fallback JSON metadata mode.

---

## [7.0.0-phase.2] — 2026-10-13
### Edclipse 7.0 Phase 2: Database, Query, API & Performance Optimization

#### Added
- **100% Foreign Key & Composite B-Tree Index Coverage (`20261013120000_edclipse_7_0_phase_2_performance_indexes`)**:
  - Audited all relational foreign keys and hot filter/sort query paths across `prisma/schema.prisma`.
  - Added 42 B-Tree indexes (all 32 previously unindexed foreign keys + 10 high-selectivity composite indexes) with `SET lock_timeout = '5s';` protection.
  - Verified 0 unindexed foreign keys remain in the PostgreSQL 16 `public` schema (`93/93` foreign keys indexed).
- **Lightweight Enrolled Course Counter (`countUserEnrolledCourses`)**:
  - Added `countUserEnrolledCourses(userId, preloadedUser, preloadedActiveSubscription)` in `src/lib/auth-server.ts` so `/api/auth/me` computes `enrolledCourseCount` via targeted `COUNT(*)` queries instead of hydrating the full course catalog and lecture tree.
- **Automated Phase 2 Verification & Benchmark Suites**:
  - Added `scripts/test_edclipse_7_0_phase_2.ts` (80 assertions verifying index catalog coverage, DB-level pagination, tie-breaker ordering, narrow projections, single-pass auth, concurrent `createServerSession` row locking, one-way progress upsert, and admin user payload sanitization).
  - Added `scripts/benchmark_phase2.ts` measuring SQL query counts, SQL execution times, wall-clock latencies, payload sizes, heap deltas, and PostgreSQL 16 `EXPLAIN (ANALYZE, BUFFERS)` plans across Small and Large datasets.

#### Changed
- **Database-Level Course Catalog Pagination & N+1 Elimination (`src/lib/auth-server.ts`, `src/app/api/courses/route.ts`, `src/app/api/auth/me/route.ts`)**:
  - Pushed `skip` and `take` pagination directly to PostgreSQL in `getPaginatedUserCourseEntitlements` and `getUserCourseEntitlements` with deterministic tie-breaker ordering (`[{ sortOrder: "asc" }, { id: "asc" }]`).
  - Replaced `lectures: true` in catalog queries with narrow column projections (`select: { id: true, title: true, duration: true, sortOrder: true, status: true }`), eliminating multi-megabyte `Lecture.description` and `Lecture.videoMetadata` transfers on catalog pages.
  - Scoped `Enrollment` and `Progress` queries to the current page's course IDs (`courseId: { in: pageCourseIds }`) and pre-grouped `lastWatched` lectures in an $O(1)$ `Map<courseId, Progress>` lookup.
  - Reduced `GET /api/auth/me` from **19 SQL queries (64.33ms)** to **5 SQL queries (2.62ms)** (**-95.9% latency**).
  - Reduced `GET /api/courses?page=1&limit=12` wall-clock latency from **73.99ms to 13.64ms** (**-81.6%**) and SQL execution time from **26ms to 2ms** (**-92.3%**).
- **Single-Pass Authentication & Transactional Session Locking (`src/lib/session.ts`, `src/lib/auth-server.ts`)**:
  - `validateServerSession` now loads `include: { user: true }` in a single join, and `requireAuthenticatedUser` reuses `val.session.user` directly, reducing authentication from **3 SQL queries to 2 SQL queries** per request while preserving `sessionVersion`, revocation, and account status checks.
  - `createServerSession` now executes inside `prisma.$transaction` with `SELECT id, "devicePolicy" FROM "User" WHERE id = ${userId} FOR UPDATE` row-level locking to serialize concurrent logins and prevent active session count races.
- **Course Detail, Progress, Wallet, Notifications & Admin Users API Optimization**:
  - `GET /api/courses/[slug]`: Reused `resolveCourseAccess` with preloaded `course`, `siteSettings`, `fxConfig`, and `userRecord`, eliminated the duplicate `checkCourseEntitlement` call, and parallelized `progress.findMany` + `bookmark.findMany`, reducing queries from **30 to 14** (**-53.3%**) and latency from **18.11ms to 7.18ms** (**-60.4%**).
  - `POST /api/progress`: Added direct active enrollment fast-path in `checkCourseEntitlement` (**10 -> 1 query**) and enforced the one-way `completed: true` invariant directly inside a single `prisma.progress.upsert` without a pre-read `findUnique`, reducing queries from **15 to 6** (**-60%**).
  - `GET /api/wallet`: Moved `getUserSubscriptionAndAllowance(user.id, user)` into the main `Promise.all` batch and forwarded preloaded user context (**16 -> 12-13 queries**).
  - `GET /api/notifications`: Parallelized `notification.findMany` and `notification.count` in `Promise.all` (**5 -> 4 queries**).
  - `GET /api/admin/users` & `loadUserContext40`: Parallelized the 4 RBAC permission queries in `loadUserContext40`, reused `auth.context` via `explainCapability40` across all 4 capability checks in `/api/admin/users` (**31 -> 10 queries**, **-67.7%**), and added explicit safe field projection excluding `passwordHash`, `mfaSecret`, `mfaPendingSecret`, and `mfaRecoveryCodes`.
- **Production Rollback Safety Policy (`docs/PRODUCTION_DEPLOYMENT_RUNBOOK.md`)**:
  - Explicitly prohibited destructive historical database dump restoration (`restore_db.sh`, `pg_restore --clean`, `DROP SCHEMA public CASCADE`) during routine application rollbacks.
  - Documented Application-Only Rollback (`edclipse-web:rollback-*` container swap) vs. Restricted Catastrophic Disaster Recovery requiring explicit written Founder authorization.

---

## [7.0.0-phase.1] — 2026-10-12
### Edclipse 7.0 Phase 1: Security & Financial Integrity Hardening (PR #14)

#### Added
- **PostgreSQL Non-Negative Wallet Balance Constraint (`20261013000000_payments_wallet_non_negative_balance_constraint`)**:
  - Enforced `ALTER TABLE "User" ADD CONSTRAINT "user_wallet_balance_non_negative" CHECK ("walletBalanceMinor" >= 0)` with `SET lock_timeout = '5s';`.
- **Authoritative Session Secret Resolver (`src/lib/session-secret.ts`)**:
  - Enforced a minimum 32-character `SESSION_SECRET` / `NEXTAUTH_SECRET` requirement that fails closed in production and purged all hardcoded fallback secrets.
- **Automated Phase 1 Security & Concurrency Test Suite (`scripts/test_edclipse_7_0_phase_1.ts`)**:
  - 129 assertions covering webhook HMAC verification, middleware route guards, wallet concurrency, secret validation, and guest video metadata masking.

#### Fixed
- **Webhook Ingress & Middleware Allowlist (`src/middleware.ts`)**:
  - Allowed external payment webhooks (`/api/webhooks/nowpayments`, `/api/webhooks/safepay`) to reach their route handlers without interactive student session cookies while preserving strict HMAC signature verification and replay protection.
  - Replaced broad `/api/courses/*` prefix matching with an explicit public endpoint allowlist (`GET /api/courses`, `GET /api/courses/search`, `GET /api/courses/[slug]`, `GET /api/courses/[slug]/reviews`).
- **Guest & Unenrolled Video Metadata Masking (`src/app/api/courses/[slug]/route.ts`)**:
  - Strictly masked `bunnyVideoId`, `videoUrl`, `embedUrl`, `videoMetadata`, `videoProvider`, `hasBunnySource`, `defaultProvider`, and `attachments` for unauthenticated guests and unenrolled students.
- **Wallet Concurrency & Atomic Conditional Decrements (`src/lib/wallet-service.ts`, `src/lib/payments/wallet-ledger.ts`)**:
  - Enforced `SELECT ... FOR UPDATE` row-level locks, atomic conditional balance decrements, and active `walletEraId` linkage across all wallet debit/credit operations.

---

## [5.3.2] — 2026-10-12
### Payments 5.3.2: Server-Authoritative Regional Pricing & Cross-Currency Bank Settlement (PR #13)

#### Added
- **Cross-Currency Bank Settlement Engine (`src/lib/payments/fx.ts`)**:
  - Enabled students to settle orders into any active bank account (USD, PKR, INR) using 64-bit integer micro exchange rates (`fxRateMicros`) and half-up rounding without substituting destination country discount prices.
  - Added quote expiration (`quoteExpiresAt`, `409 FX_QUOTE_EXPIRED`) and `UNDER_REVIEW` attempt immutability.
- **Admin Exchange Rate Governance & Audit History (`20261011120000_payments_5_3_2_fx_controls_and_audit`)**:
  - Added `FxRateHistory` table and `SiteSetting` FX override controls (`fxAutoProviderEnabled`, `fxManualOverridePKR`, `fxManualOverrideINR`, `fxQuoteDurationMinutes`).
- **Network-Verified GeoIP Trust Boundary (`src/lib/geo.ts`)**:
  - Restricted GeoIP header trust to verified Cloudflare CIDRs or matching `CLOUDFLARE_ORIGIN_SECRET`, failing closed to `GLOBAL` (USD) against header spoofing.
