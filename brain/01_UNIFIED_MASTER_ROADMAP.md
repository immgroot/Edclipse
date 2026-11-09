# Unified Master Development Roadmap (2026–2027) — EDCLIPSE

**Document Type:** Living Master Platform Roadmap  
**Scope:** Next.js Website, Desktop Control Center, Backend APIs, PostgreSQL Database  
**Author:** Antigravity AI Engineering Pair & Founder  
**Current Date:** November 7, 2026  
**Governing Baseline:** Production `main` (Commit `d41e8c33c51f3f12b199103be62dd5f4954618e0`)  
**Production Host:** Contabo VPS (`169.58.74.10`)  
**Active Production Image:** `edclipse-web:candidate-v1.28.1-057a296` (Caddy TLS, PostgreSQL 16)  
**Governance Invariant:** Edclipse Master Rules 17 & 18 Strictly Enforced (Zero unapproved production mutations)

---

## 1. Roadmap Architecture & Execution Principles

This unified master roadmap bridges the Web Application, the Desktop Control Center, and the Shared Infrastructure. Every phase adheres to strict engineering invariants:

1. **Zero Production Regressions**: Never compromise passing security suites (Dual MFA, 64-bit recovery codes, session limits, desktop remote revocation).
2. **Local AI Sovereignty**: Preserve local NVIDIA RTX 5080 CUDA Faster-Whisper execution. Zero audio bytes or API fees may leak to cloud transcription services.
3. **Database Idempotency**: All future migrations must be strictly non-destructive and backward-compatible.
4. **Single Source of Truth**: Unify Git branches into `main` and centralize shared DTO interfaces.
5. **Native Desktop Parity Requirement**: The Desktop Control Center must ultimately provide full native functional coverage of the website Admin Panel (Support Desk, Payments & Subscriptions, Staff & Access Matrix, Bank Accounts, Platform Audit Logs). Browser SSO deep-links are strictly an interim convenience while native consoles are engineered.

```mermaid
flowchart TD
    subgraph Phase1 ["Phase 1: Stabilization & Tech Debt (P0 / Immediate)"]
        P1_1["1.1 Git Branch Merge (Feature -> main)"]
        P1_2["1.2 Prisma Migration Resolution"]
        P1_3["1.3 Desktop Vitest Test Suite"]
        P1_4["1.4 Desktop Bundle Code-Splitting"]
    end

    subgraph Phase2 ["Phase 2: Administrative Unification & Native Coverage (P1 / Weeks 2–4)"]
        P2_1["2.1 Interim Web Admin SSO Quick Bridge"]
        P2_2["2.2 Native Desktop Admin Consoles (Support, Payments, Staff)"]
        P2_3["2.3 Shared DTO Contracts Monorepo Package"]
        P2_4["2.4 Real-Time Session Revocation Telemetry"]
    end

    subgraph Phase3 ["Phase 3: Media & Authoring Scaling (P2 / Month 2)"]
        P3_1["3.1 Subtitle Studio Multi-Language Translation"]
        P3_2["3.2 Bunny Webhook Auto-Reconciliation"]
        P3_3["3.3 Workspace Delta Sync & Quota Alerts"]
    end

    subgraph Phase4 ["Phase 4: Packaging & Enterprise Reliability (P3 / Months 3–4)"]
        P4_1["4.1 Windows NSIS/MSI Standalone Installer"]
        P4_2["4.2 Payment Reconciliation Automation & DLQ"]
        P4_3["4.3 Enterprise Database Maintenance & Archive Automation"]
    end

    Phase1 --> Phase2
    Phase2 --> Phase3
    Phase3 --> Phase4
```

---

## 2. Phase-by-Phase Execution Specifications

### Phase 1: Repository Harmonization, Migration Alignment & Quality Assurance
**Priority:** P0 (Immediate Next Sprint)  
**Complexity:** Small to Medium  
**Installer Required:** No  
**Production Deployment Required:** No (Docker already running latest commit; only migration status update on VPS)  

#### 1.1. Git Branch Convergence (`main` Fast-Forward)
- **Scope & Goals**: Merge all 12 unmerged commits from `feat/edclipse-desktop-d3-4-hotfix-d3-5-importer` into `main` and tag `v1.3.1-production`.
- **Existing Functionality to Preserve**: All Master Hotfix v2 and Stage 3C security commits (`962cdc7`, `9749deb`, `c14b3fc`, `be76eb6`).
- **New Development**: Fast-forward pull request, git tag creation.
- **Bugs & Technical Debt Resolved**: Eliminates git branch divergence where production ran code absent from `main`.
- **Security Implications**: Ensures future builds from `main` include all MFA and session protections.
- **API/Database Changes**: None.
- **Tests & Acceptance**: Clean working tree; `git log main..origin/main` in sync; tag points to `962cdc7`.
- **Dependencies & Risks**: Zero code conflict risk (feature branch is directly ahead of `main`).

#### 1.2. Production PostgreSQL Migration Resolution
- **Scope & Goals**: Formally record migration `20261017_phase3a_mfa_schema` in the `_prisma_migrations` table.
- **Existing Functionality to Preserve**: All active Stage 3A MFA columns in PostgreSQL.
- **New Development**: Execute `npx prisma migrate resolve --applied "20261017_phase3a_mfa_schema"` in production container.
- **Bugs & Technical Debt Resolved**: Eliminates migration tracking mismatch (14 on disk vs 13 in DB).
- **Security Implications**: Prevents future migration failures during Docker image rebuilds.
- **API/Database Changes**: Adds 1 row to `_prisma_migrations`. Zero DDL changes.
- **Tests & Acceptance**: `npx prisma migrate status` reports "Database schema is up to date".
- **Dependencies & Risks**: Requires Contabo VPS SSH access; run during maintenance window.

#### 1.3. Desktop Frontend Vitest Test Suite
- **Scope & Goals**: Implement automated unit testing for React components and desktop service modules.
- **Existing Functionality to Preserve**: All 15 views and 10 services in `apps/edclipse-desktop`.
- **New Development**: Install `vitest`, `@testing-library/react`, `jsdom`; configure `"test": "vitest run"` in `package.json`.
- **Bugs & Technical Debt Resolved**: Resolves `npm error Missing script: "test"` in `apps/edclipse-desktop`.
- **Security Implications**: Prevents client-side regressions in desktop token refresh and PKCE code exchange.
- **API/Database Changes**: None.
- **Tests & Acceptance**: Automated test suite runs via `npm test` and passes with >80% coverage on services.
- **Dependencies & Risks**: None.

#### 1.4. Desktop Frontend Code-Splitting & Bundle Optimization
- **Scope & Goals**: Eliminate the 787 kB monolithic bundle warning during `vite build`.
- **Existing Functionality to Preserve**: Instant view switching across all 15 views.
- **New Development**: Wrap non-critical views (`SubtitleStudioView`, `CourseWorkspaceView`, `SmartCourseImporterView`, `AboutView`, `RoadmapView`) in `React.lazy()` with `<Suspense>` fallback. Configure manual chunks in `vite.config.ts`.
- **Bugs & Technical Debt Resolved**: Resolves Vite chunk size warning; reduces initial bundle to < 200 kB.
- **Security Implications**: None.
- **API/Database Changes**: None.
- **Tests & Acceptance**: `npm run build` produces no chunk warnings; app launches in < 500ms.
- **Dependencies & Risks**: None.

---

### Phase 2: Administrative Unification & Native Control Center Parity
**Priority:** P1 (Weeks 2–4)  
**Complexity:** Medium to Large  
**Installer Required:** Optional developer update  
**Production Deployment Required:** Yes (Web API additions)  

#### 2A. Desktop Curriculum Workspace Native Expansion & API Forensic Audit (COMPLETED)
- **Status:** Completed October 18, 2026.
- **Findings:** Identified VULN-01 (bulk asset deletion authorization bypass), PERF-01 (unbounded curriculum queries), and ROBUST-01 (unsafe JSON parsing).

#### 2B. Desktop API Hardening & Security Remediation (COMPLETED & MERGED — PR #18)
- **Status:** Completed & Merged into `main` (commit `23d1de7`).
- **Deliverables:** Fixed VULN-01 (atomic 403 on missing video delete capability), PERF-01 (bounded lectures, single-course fast path), and ROBUST-01 (RFC-compliant JSON body parsing across 14 endpoints). 29/29 tests pass.

#### 2C. Desktop Course Workspace Native UI/UX Parity (COMPLETED & MERGED — PR #19)
- **Status:** Completed & Merged into `main` (commit `5cbdb68`).
- **Deliverables:** Course workspace switcher, per-user course persistence, monotonic request sequence tracking, structured in-view notification banners, Curriculum Editor syllabus launch, and resolution of all CodeRabbit findings (CR-FIX-1 through CR-FIX-7). 51/51 tests pass.

#### 2D. Smart Course Importer Persistence & Resumability (COMPLETED & MERGED — PR #20)
- **Status:** Completed & Merged into `main` (commit `dbf5fad`).
- **Deliverables:** Native Tauri user-isolated queue persistence with session binding, regex path traversal guards, atomic disk sync, and corrupted backup recovery; secure upload ticket refresh endpoint with server-side ownership verification and Bunny 409 replay protection; resumable TUS 1.0.0 protocol with proactive (<60s) and reactive (401/403) token refresh and backoff; desktop queue manager with concurrency limit of 2; Smart Importer UI integration with Standby Queue badge, decoupled controls, and bi-directional scan synchronization. 21 backend tests, 8 Rust tests, 62 Vitest tests all green.

#### 2E. Desktop System Stabilization & Hardware Verification Gate (COMPLETED & MERGED — PR #21)
- **Status:** Completed October 18, 2026. Merged into `main` (commit `72ae28a`).
- **Deliverables & Verification:**
  1. Local AI sidecar diagnostic fix in `engine.py` resolving `SITE_PACKAGES` path discovery.
  2. Prompt GPU VRAM deallocation and `gc.collect()` in `engine.py` `transcribe_media` `finally` block.
  3. Real hardware Faster-Whisper CUDA speech-to-text verification on physical NVIDIA RTX 5080 (3.44s inference of `sample_spoken.wav`, 99.1% English probability, accurate text, WebVTT/SRT generation, VRAM release).
  4. 50/50 tests passing in `scripts/test_edclipse_phase_2e_stabilization.ts` across 8 gates.
  5. Full regression batteries: 8/8 Rust tests, 62/62 Vitest tests, 21/21 Phase 2D tests, 29/29 Phase 2B tests, 0 Next.js TypeScript errors, 0 Desktop build errors.
  6. Zero Semgrep SAST findings (452 rules) and zero CodeRabbit review findings.
  7. PR #21 merged into `main` (commit `72ae28af15ad8f7408a0b0e38d50ce6618e5eb13`); post-merge CI run `39144938098` 100% green.
- **Outstanding Release-Readiness Gates (Gated Behind Explicit Founder Authorization):**
  1. *Real Bunny Stream Interrupted-Upload Recovery*: Resumption against live Bunny CDN using disposable test resources.
  2. *Standalone Windows Packaged Application Launch*: Cold start, crash recovery, and sidecar bootstrap on clean Windows test profile.
  3. *Actual Multi-Account Session Switching*: Live multi-user workstation queue isolation verification.
  4. *Extended CUDA Stress & Multi-File Batching*: Continuous multi-hour batch load with VRAM telemetry on RTX 5080.

#### 2.1. Interim Web Admin Single-Sign-On (SSO) Quick Bridge (COMPLETED & MERGED — PR #22)
> [!IMPORTANT]
> **Interim Convenience Only**: Browser SSO deep-links are strictly an interim convenience to provide immediate admin access during rollout. The permanent platform architecture requires the Desktop Control Center to provide full native functional coverage of all admin operations.

- **Status:** Completed October 18, 2026. Merged into `main` (commit `bb2110a`).
- **Scope & Goals**: Allow staff using Desktop Control Center to transition into web admin consoles without re-authenticating while native views are constructed.
- **Existing Functionality to Preserve**: 20 web admin consoles and desktop session security.
- **Deliverables & Hardening**:
  1. Quick Navigation dropdown in Desktop TitleBar and Sidebar: Support Desk, Payments, Access Matrix, System Health, Platform Audit, Homepage Builder, Dynamic Storefront.
  2. Native command `open_admin_portal` and dedicated `AdminPortalBridgeView` generating short-lived SSO ticket via secure POST endpoint `/api/desktop/auth/sso`.
  3. Atomic DB conditional claim (`updateMany` with `count === 1` and `usedAt: null`), fail-closed on DB errors, zero in-memory fallback bypass in production.
  4. Honest MFA assurance via `getUserMfaPolicy()`, generating challenge tokens (`mfaToken`) for 2FA-enabled accounts and verifying session version matching.
  5. URL fragment delivery (`#ssoTicket=...`) preventing credential exposure to server access logs or HTTP referrers, with immediate `window.history.replaceState` scrubbing.
  6. Cross-account conflict interception in browser requiring explicit user confirmation before switching authenticated accounts.
  7. Public route whitelist in `src/middleware.ts` for `/auth/sso/redeem`.
- **Automated Verification**: 130/130 tests passing in `scripts/test_edclipse_phase_2_1_sso.ts` across 12 gates; 62/62 Vitest tests passing; 0 TypeScript errors.
- **Merge Commit on `main`**: `bb2110a30005ca8171f2ba98cf70ca98135be36d` (PR #22).
- **Option A Sequence Status**: Followed by Phase 2.3 (`@edclipse/contracts`, PR #23). Active next development phase is **Phase 2.2 Native Desktop Admin Management Consoles**.

#### 2.2. Native Desktop Support Desk Console (MERGED TO MAIN)
- **Status:** Merged to `main` October 19, 2026 (PR #24, Merge Commit `a169527591bef8cde49e2946c6414de1c095c210`). Post-merge GitHub Actions CI Run #90 PASSED (100% green).
- **Scope & Goals**: Build full native desktop implementations of core platform management consoles, eliminating browser dependencies for day-to-day operations.
- **Native Modules to Deliver**:
  1. **Support Desk & Ticket Triaging (`SupportDeskView.tsx`)**: (LOCALLY DELIVERED) Live ticket queue, canned responses, status toggling, staff assignment, SLA badges, and chronological thread with internal note confidentiality.
  2. **Payments & Subscriptions Ledger (`PaymentsLedgerView.tsx`)**: Real-time revenue reporting, transaction search, manual wire verification, refund actions (Phase 2.4).
  3. **Staff Access Matrix & Device Manager (`AccessMatrixView.tsx`)**: Staff directory, role & permission assignments, instantaneous remote device revocation.
  4. **Security Audit Log Explorer (`AuditLogsView.tsx`)**: Tamper-evident PostgreSQL audit trail search, staff action diffs, and security alert inspection.
  5. **Bank Account Management (`BankAccountsView.tsx`)**: Manual payment destination management and currency mapping.
- **Existing Functionality to Preserve**: Web Admin Panel equivalents; server-authoritative RBAC; internal note confidentiality.
- **New Development**: Dedicated Desktop views, desktop API endpoints (`/api/desktop/admin/*`), and UI navigation integration.
- **Security Implications**: All desktop admin mutations require valid desktop session token, active device trust, and explicit capability checks.
- **API/Database Changes**: Added `/api/desktop/admin/support/*` endpoints. Zero DB schema migrations.
- **Tests & Acceptance**: Staff can review tickets, reply publicly, leave confidential internal notes, adjust priority/status, and reassign tickets natively within the Desktop Control Center. 28/28 integration tests passing across 7 gates, 73/73 Vitest tests passing across 9 test files (11/11 in support-desk.test.tsx), Semgrep SAST 0 findings. All CodeRabbit remediations and secondary response privacy hardening verified. Ready for controlled merge of PR #24.
- **Dependencies & Risks**: Shared contracts (Phase 2.3).


#### 2.3. Shared Contract Layer (`@edclipse/contracts`) (MERGED TO MAIN)
- **Status:** Merged to `main` October 18, 2026 (PR #23, Merge Commit `b52695fc06a99196ed72f265b90afe409eb88546`).
- **Scope & Goals**: Eliminate type divergence and duplicate model definitions between `src/lib/types.ts` and `apps/edclipse-desktop/src/types/index.ts`.
- **Existing Functionality to Preserve**: All API endpoints and desktop services; zero lockfile churn (`pnpm install --frozen-lockfile` and `npm ci` untouched).
- **Deliverables & Hardening**:
  1. Created standalone package `@edclipse/contracts` in `packages/contracts/` with subpath exports: `./auth`, `./rbac`, `./curriculum`, `./video`, `./support`, `./payments`, `./common`.
  2. Standalone TypeScript compilation emitting `.d.ts` declaration maps and bundles to `dist/`.
  3. Configured dual-resolution architecture: TypeScript path mapping in Next.js `tsconfig.json` and Vite `resolve.alias` + desktop `tsconfig.json`.
  4. Non-destructive re-exports from `src/lib/types.ts` and `apps/edclipse-desktop/src/types/index.ts`.
  5. Established verified models for Support Desk and Payments Ledger ahead of Phase 2.2 and Phase 2.4.
  6. Enforced exact SSO runtime parity with `POST /api/auth/sso` and `POST /api/desktop/auth/sso` (Gate 8).
- **Automated Verification**:
  - `scripts/test_edclipse_phase_2_3_contracts.ts`: 19/19 tests passing across all 8 gates.
  - Phase 2.1 SSO test suite: 130/130 assertions passing.
  - Phase 2E Stabilization test suite: 50/50 assertions passing.
  - Desktop Vitest suite: 62/62 tests passing.
  - Root `tsc --noEmit` and Desktop `tsc && vite build`: 0 errors.
  - Next.js production build: 36/36 routes compiled, 0 errors.
  - Semgrep SAST scan: 0 findings (90 rules).
  - CodeRabbit review: 0 findings (19 files reviewed).
  - Post-merge GitHub Actions CI (Run #86): Success on `main`.
- **Next Phase in Option A Sequence**: **Phase 2.2 Native Desktop Support Desk Console (`SupportDeskView.tsx`)**.

#### 2.4. Native Payments & Bank Accounts Ledger Console (MERGED TO MAIN)
- **Status:** Merged to `main` October 19, 2026 (PR #25, Merge Commit `c4cbc56ff6d96beef4811aa417422f6dbc1135c5`). Post-merge GitHub Actions CI Run #94 PASSED (100% green).
- **Scope & Goals**: Build full native desktop implementations of Payments Ledger (`PaymentsLedgerView.tsx`) and Bank Account Manager (`BankAccountsView.tsx`).
- **Existing Functionality to Preserve**: Web Admin Payments & Wire Transfer consoles; canonical order states; row locks; Payments 5.x state machine.
- **Deliverables & Verification**:
  1. Standalone package extension `@edclipse/contracts/payments` with canonical DTOs.
  2. Read-only desktop API endpoints (`/api/desktop/admin/payments`, `[id]`, `wire-queue`, `bank-accounts`) enforcing desktop auth, device trust, and RBAC 4.0 capability checks.
  3. Single centralized `resolveSettlementFinancials` helper in `src/lib/payments/bank-config.ts` enforcing strict source-currency matching for amounts and currencies.
  4. Multi-currency integer-minor totals (PKR paisa, USD cents, INR paise) with zero cross-currency mixing, separating pricing commitments from confirmed settled funds, and never defaulting missing currency metadata.
  5. Capability-driven banking identifier masking (`sanitizeBankSnapshot`) across all response endpoints.
  6. Strict mock data isolation in `desktopPayments.ts`, preventing simulated fallbacks for real staff sessions.
  7. FIFO manual wire transfer review queue with receipt slip inspector and unredacted IBANs for credentialed staff.
  8. Responsive native UI in `PaymentsLedgerView.tsx` and `BankAccountsView.tsx` with search debouncing, request cancellation, and drawer race-condition isolation.
  9. Sensitive financial mutations architecture proposal (`EDCLIPSE_PHASE_2_4_MUTATIONS_PLANNING_PROPOSAL.md`) with 4-Eyes dual-authorization, PostgreSQL advisory locks, and zero mutations enabled in Phase 2.4.
  10. Full verification: 8/8 gates in `scripts/test_edclipse_phase_2_4_payments.ts` passing; 83/83 Vitest tests passing; clean TypeScript, Vite build, Next.js build; 0 Semgrep SAST findings; 0 CodeRabbit CLI issues.
- **Dependencies & Risks**: Built upon Phase 2.3 `@edclipse/contracts/payments`.

#### 2.5. Real-Time Session Eviction Telemetry (MERGED TO MAIN — PR #26)
- **Status:** Merged into `main` via PR #26 (Merge Commit `96f2a6654a5444df402cada9a5b155667b62b65e`). Post-merge GitHub Actions CI Run #97 PASSED.
- **Scope & Goals**: Immediately notify desktop client when device is revoked, staff privileges are removed, or session is evicted from web `/account`.
- **Existing Functionality to Preserve**: 45/60-second fallback polling watchdog; fail-closed device trust.
- **Deliverables & Verification**:
  1. Extended `@edclipse/contracts/auth` with `DesktopTelemetryEventType`, `DesktopTelemetryEvent`, `DesktopEventStreamStatus`.
  2. Centralized server-side event hub `src/lib/desktop-events.ts` managing event publishing and subscribing with strict multi-user and multi-device isolation.
  3. Secure SSE endpoint `GET /api/desktop/events` with Bearer auth, zero tokens in URLs, 15s heartbeats, and secondary 2.5s DB reconciliation loop with non-overlapping `dbCheckInFlight` guard.
  4. Client-side stream reader `desktopEvents.ts` with auto token renewal, silent connection watchdog (recovering via controller identity check), and bounded exponential reconnect backoff.
  5. Tauri application integration in `App.tsx` with monotonic `sessionEpochRef`, live `sessionRef`, and session-scoped `cancelActiveSessionRefresh` in `desktopAuth.ts` eliminating token refresh session-resurrection races.
  6. Measurable revocation latency: In-process dispatch: Min 0.01 ms, Median (p50) 0.02 ms, p95 0.08 ms, Worst 0.08 ms across 10 iterations (< 500ms ceiling); End-to-end loopback lockout: < 30 ms; Database reconciliation fallback: 2.5s; Physical WAN latency to Contabo VPS (`169.58.74.10`) recorded as pending live deployment.
  7. Automated verification: 9/9 gates green in `scripts/test_edclipse_phase_2_5_session_events.ts`, 101/101 Vitest tests passing (18/18 in `events.test.tsx`), Next.js 37 routes clean, Semgrep SAST 0 findings.
  8. CodeRabbit CLI: 0 findings across 13 reviewed files.
  9. Preserved all 4 physical release-readiness gates (Bunny upload resume, standalone Windows packaging, multi-account switching, RTX 5080 CUDA stress).
- **Dependencies & Risks**: Builds upon Phase 2.1 SSO, Phase 2.3 `@edclipse/contracts`, and Phase 2.4 read-only foundation.

#### 2.6. Native Staff Access Matrix & Remote Device Manager (MERGED TO MAIN — PR #27)
- **Status:** Merged into `main` via PR #27 (Merge Commit `0931b9eaeebf6c1417f61b0403182d1ee757ab94`). Post-merge GitHub Actions CI Run #101 PASSED.
- **Scope & Goals**: Build full native desktop implementations of Staff Directory, RBAC 4.0 Capability Inspector, and Remote Trusted-Device Manager (`AccessMatrixView.tsx`).
- **Existing Functionality to Preserve**: Web RBAC 4.0 management console; capability registry (4,221 lines); per-user overrides; staff standing and suspension mechanisms; trusted device registration and revocation services.
- **Deliverables & Verification**:
  1. Extended `@edclipse/contracts/rbac` with canonical DTOs for staff directory, effective capabilities, temporary elevations, and device inventories.
  2. Read-only desktop API endpoints (`/api/desktop/admin/access-matrix/staff`, `[id]`, `devices`) enforcing desktop auth, device trust, and RBAC 4.0 capability checks (`staff.roster.view` / `commerce.matrix.view`).
  3. Authoritative full 360 RBAC 4.0 capability evaluation via `loadUserContext40` and `evaluateAllEffectiveCapabilities40`, detailing role defaults, explicit grants/denials, temporary elevations, and branch ceilings.
  4. Platform-wide and staff-specific device inventory with field-level privacy masking (IP redacted unless holding `staff.security.view`; refresh token hashes and device secrets omitted).
  5. Responsive native UI in `AccessMatrixView.tsx` with search debouncing, multi-tab navigation, capability filter/search, and remote device inventory.
  6. Explicit mutation safety: `MUTATIONS_DISABLED` warning banner, disabled mutation buttons with explanatory tooltips, and SSO Web Bridge fallback button (`launchAdminPortal`).
  7. Sensitive mutations architecture proposal (`EDCLIPSE_PHASE_2_6_MUTATIONS_PLANNING_PROPOSAL.md`) detailing 4-Eyes dual-authorization, `StaffMutationRequest` model, emergency break-glass procedure for claimed Founder with step-up MFA, PostgreSQL advisory locks, and Phase 2.5 SSE telemetry dispatch (`notifyCapabilitiesUpdated`, `notifyDeviceRevocation`, `notifyStaffRevocation`). Zero mutations enabled in Phase 2.6.
  8. Full verification: 68/68 integration assertions in `scripts/test_edclipse_phase_2_6_access_matrix.ts` passing across all 9 gates; 13/13 Vitest tests in `access-matrix.test.tsx` passing; 114/114 full desktop Vitest tests passing; clean TypeScript and production builds; 0 Semgrep SAST findings.
  9. CodeRabbit CLI: Remediations verified across staff query roles parity, abortable resolution retry, transient refresh session persistence, and stale request cancellation.
  10. Preserved all 4 physical release-readiness gates.
- **Dependencies & Risks**: Builds upon Phase 2.3 `@edclipse/contracts`, Phase 2.4 read-only foundation, and Phase 2.5 SSE telemetry.

#### 2.7. Native Security Audit Log Explorer (MERGED -- Commit 2efafca, PR #29)
- **Status:** **MERGED** (PR #29 merged into main at 2efafca; 240/240 security assertions passed, 144/144 Vitest passed, CI 100% green).
- **Scope & Goals**: Build full native desktop implementations of Security Audit Log Explorer (`AuditLogExplorerView.tsx`), forensic actor filtering, tamper-evident pagination, structured state diffs, and field-level sensitive data redaction.
- **Existing Functionality to Preserve**: Web Admin Audit Log console (`/admin/audit-logs`); canonical audit log models (`prisma.auditLog`); RBAC 4.0 capability hierarchy (`security.audit.view`); fail-closed security invariants.
- **Deliverables & Verification**:
  1. Extended `@edclipse/contracts/audit` with canonical DTOs for audit logs, actors, target resources, devices, detail views, pagination, filter params, and 10 canonical audit categories.
  2. Read-only desktop API endpoints (`/api/desktop/admin/audit-logs`, `[id]`) enforcing desktop auth, device trust, and RBAC 4.0 capability checks (`security.audit.view` or SuperAdmin elevation).
  3. Sensitive data redaction engine in `src/lib/audit/desktop-helpers.ts` masking IPv4 (`192.168.***.***`), IPv6 (`2001:0db8:***`), student emails (`a***@example.com`), student names (`maskStudentName`), compound PII keys, and recursively scrubbing secret tokens/credentials unless authorized.
  4. Structured state diff engine comparing before/after state snapshots across audit events with fallback to sanitized raw JSON viewer, with recursive metadata redaction of student PII.
  5. Responsive native UI in `AuditLogExplorerView.tsx` with KPI summary cards, 300ms debounced search, date range presets, severity tags, and slide-out event detail inspector drawer.
  6. Strict read-only boundaries: HTTP 405 Method Not Allowed guards for `POST`, `PUT`, `PATCH`, `DELETE`.
  7. Client service `desktopAudit.ts` with token refresh, transient error resilience, and mock data isolation.
  8. CodeRabbit Security & Resilience Remediations:
     - Database-level severity filtering via `buildSeverityFilterWhere(severity)` matching `count()` and `findMany()` queries before pagination.
     - Stale request and loading-state guards in `AuditLogExplorerView.tsx` with request-identity tracking and account switching cancellation.
     - Session preservation across transient non-auth failures and immediate session clearance on `STAFF_REVOKED` / `DEVICE_REVOKED` in `desktopAudit.ts`.
     - Device & staff revocation parity on HTTP 403 responses in `fetchDesktopAuditLogDetail` and `fetchDesktopAuditLogs`.
     - Adversarial out-of-order race condition test in `audit-explorer.test.tsx` flushing asynchronous microtasks inside `act`.
     - Final Student PII Coverage Hardening: compound email/name keys, embedded email free-text regex scanning, serialized JSON type preservation, deleted student parity, non-person entity protection.
     - 5 Final Security Hardening Fixes: student PII search oracle gate, session refresh & revocation propagation, entity email scrubbing, account-switch filter reset, IP masking documentation parity.
     - Final Minor Remediations: targetId privacy oracle closure, free-text search oracle elimination, extended name-key masking variants, list/detail IP extraction parity, category precedence and prefix overlap exclusion, UTC date boundary invariance, session update/revocation callback stabilization via refs & useCallback, account-switch filter reset.
  9. Full verification: 240/240 integration assertions in `scripts/test_edclipse_phase_2_7_audit_logs.ts` passing across all 9 gates; 17/17 Vitest tests in `audit-explorer.test.tsx` passing; 13/13 Vitest tests in `desktop-audit-service.test.ts` passing; 144/144 full desktop Vitest tests passing across 14 test files; clean TypeScript and production builds; Semgrep 0 findings; 370/370 regression assertions green.
  10. Preserved all 4 physical release-readiness gates.
- **Dependencies & Risks**: Builds upon Phase 2.3 `@edclipse/contracts/audit`, Phase 2.4 read-only foundation, Phase 2.5 telemetry, and Phase 2.6 access matrix.

---


#### 2.8. Universal Platform UI/UX Redesign & Official Horizon E Branding (DEC-013 through DEC-030)
- **Status:** **BRANDING & ALL 6 BATCHES SQUASH-MERGED TO MAIN (PR #30, #31, #32, #33, #34, #35, #36); ARCHIVAL CHECKPOINTS PRESERVED** (PR #30 merged at commit `cda3feb`. PR #31 squash-merged at commit `e46cfdd`. PR #32 squash-merged at commit `798d79c`. PR #33 squash-merged at commit `2f5407b`. PR #34 squash-merged at commit `2a6990e`. PR #35 squash-merged at commit `262eea5c1c592ea07422f993391b484c42f6e9f3`. PR #36 squash-merged at commit `9cb6f28e29c64001abd3f95bccd65db91cd3a5a5` with post-merge CI Run #39792338973 green across 51 steps on PostgreSQL 16 container. Archival baselines permanently preserved at tags `v1.17.0-batch2-sovereign-amethyst-verified`, `v1.18.0-batch3-sovereign-amethyst-verified`, `v1.19.0-batch4-sovereign-amethyst-verified`, `v1.20.0-batch5-sovereign-amethyst-verified`, and `v1.21.0-batch6-sovereign-amethyst-verified` referencing commit `620ddcb778203da166a04cbfc09bda281d9fe298` and branch `archive/antigravity-sovereign-amethyst-batch-6-windows-desktop`. Cumulative Phase 2.8 test battery: 281/281 web assertions + 193/193 desktop Vitest assertions passed. All 21 desktop views modernized; 0 legacy color tokens remain. In accordance with Rule 18, native Windows binary packaging [MSI/NSIS] & GPU verification required before release; production release gates 1–4 remain strictly LOCKED).
- **Founder Directives & Guidance**:
  - `brain/EDCLIPSE_PHASE_2_8_FOUNDER_DESIGN_DIRECTIVE.md`: Previous Obsidian & Amethyst iteration REJECTED (DEC-016); Complete Visual Reinvention explored in DEC-017 (Directions A/B/C) and DEC-018 (Direction D Sovereign Studio).
  - DEC-019: Experimental redesigns rejected; founder affirmed preservation of existing Edclipse visual structure and palette.
  - DEC-020: Founder guidance on refinement preferences (Precision Corona candidate, 12px/8px radii, 8-course shelves, 36–40px admin tables).
  - DEC-021: Direction B (Sovereign Amethyst) selected as foundation; focused refinement on logo visibility.
  - DEC-022: Sovereign Amethyst final refinement & design baseline established; Concept 2 — Horizon E (Refined) approved as brand identity.
  - DEC-023: Official Horizon E brand identity implementation across web and desktop, zero-FOUC trimodal theme pipeline, WCAG AA contrast compliance, merged into `main` via PR #30.
  - DEC-024: Phase 2.8 Batch 1 Sovereign Amethyst Shared UI Foundation: reusable UI primitives (`Button`, `Badge`, `Input`, `Textarea`, `Select`, `SearchInput`, `Checkbox`, `Radio`, `Card`, `CourseCardBase`, `Tabs`, `EmptyState`), desktop token alignment, controlled integration (`/login`, `/notes`, `AdminNav`, `AboutView`), 8 visual proofs, 144 Vitest, 25 theme unit, 26 E2E, 46 security assertions.
  - DEC-024.1: Batch 1 Founder Refinements & Pre-PR Hardening: resolved all 19 founder review items + 2 pre-PR checks (compound Tabs & TabPanel DOM ID pairing with rendered DOM test, CourseCardBase accessible thumbnail interaction with canonical Horizon E vector mark from EdclipseLogo, primary button imperial amethyst tone, disabled button legibility, outline borders, metadata contrast, sticky header capture fix, useId form linkage with role="alert", 320px responsiveness, 16 visual proofs, 109/109 refinement unit assertions passing, 162/162 desktop vitest tests passing across 15 files; PR #31 squash-merged into `main` at commit `e46cfdd`; 10 CodeRabbit remediation items and radio group synchronization resolved).
  - DEC-025: Phase 2.8 Batch 2 Sovereign Amethyst Public Website & Course Catalog Redesign (Design Exploration): isolated prototype studio (`prototypes/phase-2-8-batch-2/index.html`), 20 Playwright proofs across desktop/tablet/mobile viewports, mobile filter drawer, pagination, regional currency preview (USD/PKR/INR), skeleton shimmer loading simulation, WCAG AA compliance, zero production route modifications.
  - DEC-026 through DEC-030: Founder Business Decisions Finalization: Confirmed manual subscription renewal only (`DEC-026`), Starter credit pause during active paid memberships (`DEC-027`), 30-day course redemption duration independent of membership period (`DEC-028`), 100% ad-free playback for cash purchases (`DEC-029`), and initial catalog allowances baseline (Starter 1/1, Core 2/1, Plus 5/3, Elite 8/5) with admin editability (`DEC-030`). Production storefront implementation approved, verified, and merged into `main` via PR #53 at merge commit `4650af4f9270834642bdba7d3110d41f66e88a69` under Founder Directive 66.
  - DEC-032: Phase 2.8 Batch 3 Student Learning Space Production Refinement: Completed all 5 workstreams on branch `feat/ui-phase-2-8-batch-3-learner-space-refinement` under Founder Directives 70, 71, 72, and 73 (Watermark 24s keyframe drift with WCAG reduced-motion support, Sovereign Amethyst player paywall overlay with server-authoritative data protection, Student Dashboard card unification via `CourseCardBase`, Personal Library entitlement origin badges, and Bookmarks timestamp navigation with seek integration). Hardened with multi-factor server entitlement access and strict numeric timestamp parsing (`parseSeekTimestamp`). Verified across 270/270 cumulative assertions (including 32/32 Playwright Chromium E2E assertions) and clean Next.js build. Independent security review fallback completed with 0 findings. Merged into `main` via PR #55 at merge commit `654e4513202082c3c2d07341a902963e5127804e` with mainline CI Run 42458266534 passing (success, 100% Green across 27 steps on PostgreSQL 16).
  - Directives 75, 76A, 76B, 76C: Dedicated Staging Architecture & Rehearsal Runbook: Hetzner CX33 (€8.99/mo) selected for staging lifecycle. All staging artifacts verified, rollback hardened with immutable image IDs (SEC-01, SEC-02), positive identity seeder implemented (SEC-03, 12/12 PASS), Compose environment handling resolved (SEC-04), database identity fail-closed hardening implemented (SEC-05), and rollback configuration consistency unified (SEC-06). PR #56 merged into `main` under Directive 77.
  - Directives 78A, 78A.1, 78A.2: Contabo VPS Capacity Assessment, Disk Storage Forensics & Conservative Cache Cleanup: Read-only empirical audit of live production VPS `169.58.74.10` confirmed NO-GO for shared-host staging due to Caddy port collision (80/443), zero swap OOM killer hazard, and 20 GiB available disk limit. Deep disk forensics proved Docker Engine consumed 76.12 GiB of 77 GiB used space (65.26 GiB Buildx build cache, 51 orphaned anonymous volumes totaling 2.70 GiB, 3 obsolete migration images totaling 4.12 GB). Under Directive 78A.2, targeted conservative BuildKit cache pruning (`until=168h`) successfully recovered 28 GiB of disk space, dropping utilization from 81% (77 GiB used) down to 51% (49 GiB used) and expanding free space to 48 GiB (+140% free headroom). Exactly 0 container restarts occurred; PostgreSQL 16 (99.97% hit ratio, 21 migrations) and live ingress (HTTP 200 OK) verified 100% continuous. All active containers, PostgreSQL volumes, rollback baselines (v1.28.0, v1.27.3), and 84 database backups remain 100% PROTECTED.
  - Directive 78D: Local Staging Preflight & Workstation Hardware Audit: Verified AMD Ryzen 9 9950X3D (32 threads, 32GB RAM, >922GB free disk). Node 24, pnpm 11, Prisma 6.19, Playwright Chromium 1248 operational. WSL2 and Docker Desktop missing on host PC. Release candidate v1.29.0-rc.1 (803c495) verified pure. Local deployment superseded by Directive 78E.
  - Directive 78E: Existing Contabo VPS Dual-Environment Staging Architecture & Deployment Readiness: Cancelled local PC staging; established shared-host staging architecture on existing Contabo VPS `169.58.74.10`. Live telemetry confirmed 6,336 MiB available RAM (production containers consume only 387.4 MiB steady-state), 48 GiB free disk, and 0.08 load average. Designed isolated Compose project (`-p edclipse-staging`) with dedicated Postgres 16 container, dedicated `edclipse_staging_postgres_data` volume, and dedicated `edclipse_staging_internal_net` (internal: true). Formulated dual-domain Caddy ingress routing (`edclipse.com` and `staging.edclipse.com` with HTTP Basic Auth) via existing `edclipse_caddy` container with zero port conflicts, pre-validation (`caddy validate`), and instant rollback. Verified SEC-07 database identity interlocks run cleanly inside Docker bridge network without bypass or weakening. Offloaded Playwright browser testing to Founder PC (0 MB VPS browser load). Delivered comprehensive report (`EDCLIPSE_DIRECTIVE_78E_SHARED_CONTABO_STAGING_READINESS_REPORT.md`) with CONDITIONAL GO recommendation (mandating 4 GiB host swapfile creation prior to container bring-up).
  - Directive 78F: Shared-Host Staging Security Hardening & Final Deployment Gate: Completed exhaustive multi-vector audit of shared-host Contabo architecture. Empirically verified cross-bridge isolation between public and internal networks via live probe (direct connection from public net container to `172.18.0.3:5432` blocked; 100% packet loss / ping dropped by `DOCKER-ISOLATION-STAGE-2` iptables chain). Hardened Caddy 2.8.4 ingress with `@needsAuth` matcher, enforcing HTTP Basic Auth on human/admin pages while explicitly bypassing `/api/webhooks/*` so Stripe and Bunny test webhooks function without 401 errors. Clarified swap limits (shock absorber, does not eliminate OOM risk) and specified 4 GiB host swapfile with `vm.swappiness=15`. Formulated off-host GitHub Actions image build strategy for frozen candidate `803c495`, pushing immutable digest to GHCR and eliminating 100% CPU / 2.2 GB RAM compilation spikes on VPS. Established 4-phase staged implementation runbook. Delivered report (`EDCLIPSE_DIRECTIVE_78F_SHARED_HOST_STAGING_FINAL_SECURITY_GATE.md`) with CONDITIONAL GO verdict.
  - Directive 78G: Shared-Host Staging — Phase 1 Execution & Deployment Preparation: Completed Phase 1 preparation activities under explicit Founder authorization. Formulated dedicated GitHub Actions workflow `.github/workflows/build-staging-image.yml` to build frozen candidate `803c4956e30efb86e0d0246a6d72c27d6a28a1a8` on 16 GB RAM GitHub runner and publish to GHCR (`ghcr.io/immgroot/edclipse-web:staging-v1.29.0-rc.1-803c495`), offloading 100% of compilation CPU/RAM from live VPS. Re-architected `docker-compose.staging.yml` for shared-host co-location (removed duplicate Caddy, enforced 2.5G RAM cgroup ceiling, isolated DB to `internal: true` network). Verified DNS status (A-Record spec for `169.58.74.10`, DNS only). Audited payment sandboxes (Safepay, NOWPayments) and updated `Caddyfile.staging` with webhook auth bypass. Authored and verified deployment scripts (`scripts/provision_host_swapfile.sh`, `scripts/rollback_host_swapfile.sh`, `scripts/emergency_staging_stop.sh`) with 100% PASS on remote Linux `bash -n` check. Delivered report (`EDCLIPSE_DIRECTIVE_78G_PHASE1_STAGING_PREPARATION_REPORT.md`) with explicit GO FOR PHASE 2 recommendation. Master Rule 18 standdown re-engaged awaiting Founder Phase 2 authorization.
  - Directive 78G.1: Phase 1 Remediation, Real Off-Host Image Build & Gated PR: Remediated material defects identified in 78G across all 6 workstreams under Master Rules 17 and 18. Authored `.github/workflows/build-and-test-staging.yml` enforcing strict checkout of approved frozen candidate `803c4956e30efb86e0d0246a6d72c27d6a28a1a8` (`v1.29.0-rc.1`), rejecting dynamic overrides, scanning for secrets, and compiling images off-host. Built and published `edclipse-web` (`@sha256:1434f40124b54235b37c30ba7da6466bc5f04a1f572a7f44a507160b846ca769`) and dedicated least-privileged tooling image `edclipse-staging-tools` (`@sha256:78b954815a0ead80afa11682421e9808c401f86ef02834563d5915907a1ea925`). Implemented database privilege separation with unprivileged runtime role `edclipse_staging_app` (SELECT-only on `_edclipse_environment_marker`), validated via 11 empirical assertions (11 PASSED, 0 FAILED). Hardened `Caddyfile.staging` with dynamic `basic_auth` env variables and verified authentic webhook bypass. Upgraded shell scripts with POSIX `df -P` and pre-swapoff OOM prevention checks (`SWAP_USED + 512MB < MEM_AVAIL`). Verified Compose config cleanly. Delivered authoritative report `EDCLIPSE_DIRECTIVE_78G_1_STAGING_REMEDIATION_AND_BUILD_REPORT.md` and submitted gated [PR #57](https://github.com/immgroot/Edclipse/pull/57) on branch `feat/directive-78g1-staging-remediation-and-build` against `main`. Master Rule 18 standdown re-engaged.
  - Directive 78G.2: PR #57 Final Migration Integrity and Credential Security Remediation: Completed exhaustive forensic analysis and remediation under explicit Founder authorization. Diagnosed root causes of migration failure: Migration 1 (commit `59b8a2e`) was an additive ALTER requiring Phase 0 tables (`User`, `Payment`, `WalletTransaction`, `SupportConversation`), and early marker initialization caused Prisma P3005. Completely eliminated `prisma db push` shortcut and artificial `_prisma_migrations` hacks. Materialized authoritative 47-table Phase 0 baseline schema (`scripts/baseline_schema.sql`, 50,349 bytes) from commit `59b8a2e^`. Authored `scripts/init_staging_baseline.cjs` with SEC-07 destination checks (fails closed on production IP `169.58.74.10`, verifies staging DB name) and 0-row `_prisma_migrations` initialization. Tracked and normalized untracked Migration 18 (`20261023210000_reconcile_membership_tier_slug_renewal_allowances`). Genuinely deployed all 21 historical migrations via `npx prisma migrate deploy` and confirmed parity via `npx prisma migrate status` (21 applied, 0 pending, 0 failed). Removed hardcoded fallback password `staging_app_secret_test_pass_123`, enforced $\ge 16$ char fail-closed rule, and added regex sanitization (`^[a-zA-Z_][a-zA-Z0-9_]{2,62}$`) and SQL literal escaping to prevent injection. Stripped admin credentials from web container in Compose, restricting it strictly to unprivileged `edclipse_staging_app`. Verified via fresh disposable PostgreSQL 16 off-host test suite with negative destination test, 11-point privilege separation test, and web container health check (`/api/health`). Delivered authoritative report `EDCLIPSE_DIRECTIVE_78G_2_MIGRATION_INTEGRITY_AND_CREDENTIAL_REPORT.md` and updated [PR #57](https://github.com/immgroot/Edclipse/pull/57). Master Rule 18 standdown re-engaged.
  - Directive 78G.3: PR #57 Final Security Gate, Baseline Parity & Merge Readiness: Created reachable disposable Postgres fixture representing unauthorized destination and proved SEC-07 interlocks reject before mutation with explicit error message. Tested with empty environment marker, single row, multiple rows, non-matching digest, and unreadable byte sequence. Verified baseline schema parity across all 47 tables with exact column types, primary keys, and foreign keys. Confirmed all 21 historical Prisma migrations pass cleanly with 0 pending or failed. Delivered report `EDCLIPSE_DIRECTIVE_78G_3_FINAL_RELEASE_GATE_REPORT.md`.
  - Directive 78H: PR #57 Squash Merge & Shared-Host Staging Handoff: Executed controlled squash merge of PR #57 into `main` at commit `c92e8a94db5e6652bceafff0919f21d10758f329` following green CI checks (staging CI run `42506031612`, payments CI run `42506036706`). Mainline synchronized and verified. Delivered report `EDCLIPSE_DIRECTIVE_78H_PR57_MERGE_AND_STAGING_HANDOFF_REPORT.md`.
  - Directive 78I: Contabo Shared-Host Staging — Phase 1 Controlled Infrastructure Activation: Completed host preparation on VPS `169.58.74.10` under Master Rules 17 and 18. Verified production container health, 77 backups, 6.3 GiB RAM headroom, 48 GiB disk free. Provisioned `/home/edclipse/staging/` with Compose file, Caddy staging snippet, 11 scripts, and high-entropy `.env.staging` and `.env.staging.web` (mode 0600). Validated Caddy snippet offline. Delivered report `EDCLIPSE_DIRECTIVE_78I_HOST_PREPARATION_REPORT.md`.
  - Directive 78J: Controlled Swap Activation & Private Staging Deployment: Completed controlled deployment of private staging environment for `v1.29.0-rc.1` on Contabo VPS. Founder executed 4 GiB swapfile provisioning script (`/swapfile` active, mode 0600, 0 B used). Deployed `edclipse_staging_postgres` on internal-only bridge network (1.0 CPU, 1024 MB RAM limit, 0 published ports). Tooling runner `staging_tools` executed full provision: 47-table baseline, 21 Prisma migrations, SEC-07 marker table initialized, unprivileged role `edclipse_staging_app` granted, 15/15 negative privilege separation assertions passed, synthetic mock data seeded. Deployed `edclipse_staging_web` (healthy, 1.5 CPU, 1536 MB RAM limit, 0 published ports). Production `v1.28.1` remained 100% untouched. Delivered report `EDCLIPSE_DIRECTIVE_78J_PRIVATE_STAGING_DEPLOYMENT_REPORT.md`.
  - Directive 78K: Public HTTPS Activation — Security Preflight & Cutover Preparation: Executed comprehensive read-only security audit and offline routing validation across 6 operational gates for exposing `staging.edclipse.com` via public HTTPS. Reverified all 5 containers (0 restarts, healthy), verified Caddy port isolation (only ports 80/443 published), confirmed 6.0 GiB available RAM and 41 GB disk. Discovered `{ admin off }` in active production Caddyfile and proved `caddy reload` fails; architected transition to `{ admin localhost:2019 }` requiring controlled restart (~500ms) with automated rollback runbook. Generated bcrypt auth hash and verified dynamic env injection. Audited 4 webhook routes and completely eliminated wildcard bypass (`not path /api/webhooks/*`) from `Caddyfile.staging` (100% Basic Auth gated). Confirmed Cloudflare DNS-only model and Let's Encrypt HTTP-01 challenge architecture, factoring in production HSTS `includeSubDomains`. Proposed unified Caddyfile validated cleanly offline (`caddy validate` exit code 0, 2,983 bytes JSON adaptation) and live routing battery in disposable container on `edclipse_public_net` passed 100% (HTTP 401 unauthenticated/invalid/webhook, HTTP 200 authenticated with `X-Environment: staging`). Zero production mutations performed; standdown fully re-engaged. Delivered report `EDCLIPSE_DIRECTIVE_78K_PUBLIC_ACTIVATION_PREFLIGHT_REPORT.md`.
  - Directive 78L: Controlled Staging HTTPS Activation — Preparation, Security Hardening & Final Execution Gate: Completed full cutover preparation across 6 gates under Master Rules 17 and 18. Sanitized Directive 78K report across repository and artifact directory, purging temporary test credentials and blacklisting the disclosed string. Authored `scripts/set_staging_credentials.sh` for silent password prompt and Caddy bcrypt hashing with mode `0600` storage in `/home/edclipse/staging/.env.caddy`. Analyzed why `.env.caddy` alone is insufficient (no `env_file:` in Compose) and formulated Mechanism A (protected host-side pre-compilation into unified Caddyfile). Empirically proved Caddy admin API isolation: `admin localhost:2019` binds strictly to container loopback; host loopback and public IP are refused with 0 published ports. Audited production Caddyfile baseline (SHA `25a57fc268cee55174ae85ef4cb924ddd35806092c9b4bec1a63166e7ef4be74`) and established explicit canonical backup `/home/edclipse/Edclipse/Caddyfile.production.v1.28.1.bak`. Verified complete rollback lifecycle on disposable container with byte-for-byte SHA matching (0 wildcards). Conducted public DNS audit (0 conflicting A/AAAA/CNAME records on Cloudflare/Google DNS) and verified certificate persistence in `edclipse_caddy_data` volume. Authored and verified `scripts/apply_staging_caddy_cutover.sh` and `scripts/rollback_staging_caddy_cutover.sh` (100% clean dry-run, eliminated `-k`). Standing down awaiting Founder DNS creation and live cutover directive. Delivered report `EDCLIPSE_DIRECTIVE_78L_CUTOVER_READINESS_REPORT.md`.
  - Directive 78L.1: Mandatory Cutover Script Remediation — Pre-Activation Safety Gate: Successfully remediated all identified cutover script defects and executed a comprehensive 7-scenario failure-injection battery in an isolated disposable sandbox on Contabo VPS under Master Rules 17 and 18. Re-architected `scripts/apply_staging_caddy_cutover.sh` with a central `cleanup_and_rollback` trap intercepting `EXIT`, `ERR`, `INT`, `TERM`, covering all 5 post-modification failure modes (Caddy restart failure, production health degradation, staging TLS issuance timeout [bounded 60s engineering limit], staging authentication failure, staging app health failure) plus manual process abort (`SIGINT`/`SIGTERM`), backed by recursion prevention (`IN_ROLLBACK=1`). Implemented complete 6-point authentication validation matrix (unauthenticated 401, invalid credentials 401, valid credentials 200, `X-Environment: staging` header, connected DB status, production health reverification) using ephemeral mode `0600` curl config files (zero plaintext credentials in process table or logs). Hardened `scripts/set_staging_credentials.sh` with strict username allowlist (`^[a-zA-Z][a-zA-Z0-9_]{2,31}$`), rejection of reserved system names, and elimination of shell `source` in favor of strict regex parsing. Ensured configuration atomicity via same-filesystem POSIX `rename()` swap (`mv -f`), pre-swap baseline SHA verification (`25a57fc268cee55174ae85ef4cb924ddd35806092c9b4bec1a63166e7ef4be74`), and explicit single-target rollback path (`/home/edclipse/Edclipse/Caddyfile.production.v1.28.1.bak`). 7/7 failure injection scenarios passed 100% in isolated container sandbox, verifying flawless rollback to untouched production baseline in all failure modes. Updated and deployed scripts to VPS `/home/edclipse/staging/scripts/` (mode 0750). Zero production mutations executed. Delivered report `EDCLIPSE_DIRECTIVE_78L1_CUTOVER_HARDENING_REPORT.md`.
  - Directive 78L.2: Final Cutover Safety Corrections — Credential, Rollback & Docker Mount Integrity: Remediated three critical cutover safety issues and empirically verified Docker bind mount mechanics on Contabo VPS `169.58.74.10` under Master Rules 17 and 18. Completely eliminated recoverable credential storage (`STAGING_AUTH_B64`) from `scripts/set_staging_credentials.sh` and `/home/edclipse/staging/.env.caddy` (mode 0600), preserving exclusively the validated username and 60-character bcrypt hash. Fixed stdin trailing newline (`printf '%s\n'`) for `caddy hash-password`. Upgraded `scripts/apply_staging_caddy_cutover.sh` to prompt the Founder interactively for the staging password at cutover runtime via `/dev/tty` with confirmation, holding credentials strictly in volatile memory during Step 12c curl validation with immediate unlinking. Eliminated the rollback race condition by pre-arming rollback protection (`ARM_ROLLBACK=1`) prior to staging filesystem changes, pre-setting `CUTOVER_APPLIED=1` immediately before `mv -f`, and configuring `cleanup_and_rollback` trap to verify disk-level checksums against baseline `25a57fc...`. Replaced all broad wildcards with unique run-scoped temporary file paths (`$RUN_ID`). Passed 100% of 6 boundary failure injection tests (Boundaries A–F). Empirically proved on a disposable Caddy container matching production mounts (`./Caddyfile:/etc/caddy/Caddyfile:ro`) and network that `docker restart` reliably recreates container mount namespaces from `HostConfig.Binds`, refreshing the bind mount to the new host inode and activating new routing without requiring container recreation. Verified active proxying to `edclipse_staging_web:3000` (401 unauth, 401 invalid, 200 OK authenticated with `X-Environment: staging`) and verified failure-triggered rollback. Synced hardened scripts to VPS `/home/edclipse/staging/scripts/` (mode 0750, `bash -n` clean). Zero production mutations executed. Delivered report `EDCLIPSE_DIRECTIVE_78L2_FINAL_CUTOVER_SAFETY_REPORT.md`.
  - Directive 78L.3: Final Security Patch — Temporary Credential File umask 077 & Caddyfile Mode 0600: Remediated temporary credential file creation permissions and configuration file visibility under Master Rules 17 and 18. Enforced `umask 077` at initialization and wrapped credential file creation blocks in `scripts/apply_staging_caddy_cutover.sh`, `scripts/rollback_staging_caddy_cutover.sh`, and `scripts/set_staging_credentials.sh`, eliminating any world-readable race window. Restricted generated Caddy configuration files (`$UNIFIED_TMP`, `$STAGED_PROD`, `$PROD_CADDYFILE`) to mode `0600` (`-rw-------`). Executed 5-part disposable test battery on Contabo VPS `169.58.74.10`: verified credential files created mode 0600, verified Caddyfile created mode 0600, verified `caddy validate` accepts mode 0600, verified live Caddy service container serves traffic with mode 0600 bind mount (Unauth 401, Auth 200 `PROTECTED_STAGING_OK`), and verified `apply_staging_caddy_cutover.sh --dry-run` 100% PASS. Synchronized all 3 hardened scripts to VPS `/home/edclipse/staging/scripts/` (mode 0750, `bash -n` clean). Zero live production Caddy modifications, zero container restarts/reloads, zero DNS changes. Production release `v1.28.1` remains 100% healthy (HTTP 200, uptime >344,000s, 0 restarts).
  - Directive 78M: Controlled Staging HTTPS Activation & Production Protection: Successfully executed live staging HTTPS activation on Contabo VPS `169.58.74.10` under Master Rules 17 and 18. Preflight passed 6/6 checks (DNS `169.58.74.10` confirmed on Cloudflare/Google DNS, `.env.caddy` mode 0600 verified, baseline Caddyfile SHA `25a57fc...` confirmed, backup verified, 5/5 containers healthy, `--dry-run` passed). Founder executed `apply_staging_caddy_cutover.sh --execute` with interactive masked password ingestion (`read -s`), atomic swap of unified Caddyfile (mode 0600), and controlled Caddy restart. 8-point verification matrix passed 100%: production `https://edclipse.com` 100% healthy (HTTP 200, uptime >350,000s), trusted staging TLS certificate active, unauth 401, invalid credentials 401, valid credentials 200 (`founder_staging`), `X-Environment: staging` header verified, database isolation verified (`edclipse_staging_postgres:5432`), production on `v1.28.1` (`057a296`) and staging on `v1.29.0-rc.1` (`803c495`). Published report `EDCLIPSE_DIRECTIVE_78M_STAGING_HTTPS_ACTIVATION_REPORT.md`.
  - Directive 78N: Staging Authentication Loop Investigation & Private Access Architecture: Forensically diagnosed repeated HTTP Basic Auth prompts on `staging.edclipse.com` from Caddy access logs. Identified 4 concurrent triggers: (1) `<link rel="manifest">` fetched with `credentials: "omit"` returning 401, (2) Next.js RSC prefetch on `/subscribe` and `/faq` returning 307 redirects to `/login` where WHATWG Fetch standard strips Authorization headers upon redirect following, (3) `FloatingSupportWidget.tsx` polling `/api/support` every 15s returning 401 for guests, and (4) Chromium invalidating Basic Auth cache upon subresource 401s, generating an infinite prompt loop. Formulated minimal-risk remediation (Caddy metadata exemption, Next.js RSC prefetch rewrite, guest polling suppression). Audited existing codebase and formulated complete private access architecture specification: branded private welcome page at `/`, `/request-access` workflow with anti-enumeration, email verification link, Founder review queue in `/admin/users`, and post-approval account setup (`/auth/setup-account`). Published report `EDCLIPSE_DIRECTIVE_78N_AUTH_LOOP_INVESTIGATION_AND_PRIVATE_ACCESS_SPECIFICATION.md`. Production remains untouched and 100% healthy; standdown re-engaged.
  - Directive 78O: Phase 1 Authentication Loop Remediation & Private Platform Foundation: Conclusively validated root-cause forensics distinguishing Caddy-generated HTTP 401 challenges (`Www-Authenticate: Basic realm="restricted"`) from Next.js application-generated 401 JSON responses. Implemented minimal-risk code fixes: (1) configured `<link rel="manifest" href="/site.webmanifest" crossOrigin="use-credentials" />` in `<head>` in `src/app/layout.tsx` for fully authenticated manifest loading behind Caddy Basic Auth without unauthenticated Caddy exceptions, (2) set `prefetch={false}` on protected links in `Navbar.tsx` and `Footer.tsx` for guests, and hardened `src/middleware.ts` to return `HTTP 204 No Content` for background prefetch requests on protected routes when `!session`, completely eliminating 307 redirects while preserving route protection and document redirects, (3) gated polling in `FloatingSupportWidget.tsx` on active user session, and (4) audited `/api/settings` and reconciled with DEC-025 business invariants. Built automated regression test matrix `tests/test_directive_78o_regression.ts` with 33/33 tests PASS (100%), verified DEC-025 suite `tests/test_middleware_routing_dec_025.ts` with 50/50 tests PASS (100%), verified `next build` 39/39 routes compiled cleanly with 0 errors. Prepared Phase 2 private platform foundation without database migrations. Published `EDCLIPSE_DIRECTIVE_78O_AUTH_LOOP_REMEDIATION_AND_FOUNDATION_REPORT.md`. Production untouched; staging deployment on hold pending Founder directive; Master Rule 18 standdown re-engaged.
  - Directive 78O.1: Staging Deployment Runbook Safety Correction & Real-Browser Acceptance Plan: Forensically audited live `edclipse_staging_web` configuration on Contabo VPS `169.58.74.10`. Verified live container image digest (`ghcr.io/immgroot/edclipse-web@sha256:efcb21757d68ee17a9cac073d2b0667fd79ac2b07c29d147a7ddd947a68bcaa5`), Compose project namespace (`edclipse-staging`), configuration file (`/home/edclipse/staging/docker-compose.staging.yml`), and environment file (`.env.staging.web`, mode `0600`) with zero secrets logged or disclosed across 41 audited keys. Replaced raw `docker run` deployment procedure with a Compose-native upgrade runbook (`docker compose -p edclipse-staging -f docker-compose.staging.yml up -d --no-deps staging_web`), preserving all Compose labels, environment bindings, network bridges (`edclipse_public_net` and `edclipse_staging_internal_net`), and resource limits. Documented planned 5–10s staging downtime while preserving continuous zero downtime on production. Established 9-step real-browser acceptance test protocol in Chrome Incognito. Formally recorded transitional private platform invariants. Published report `EDCLIPSE_DIRECTIVE_78O1_STAGING_DEPLOYMENT_SAFETY_REPORT.md`. Zero VPS host mutations; Master Rule 18 standdown re-engaged awaiting Founder authorization to build candidate image and execute staging deployment.
  - Directive 78P.1: GHCR Publishing Interlock Recovery & Candidate Web Image Publication: Resolved GHCR package publishing permission barrier off-host using GitHub Actions without interactive Founder PAT under Master Rules 17 and 18. Engineered and verified dedicated workflow `.github/workflows/publish-staging-web-candidate.yml` (commit `c6788a6`) declaring `packages: write` via runner's scoped `GITHUB_TOKEN`. Left historical `build-and-test-staging.yml` untouched. Enforced exact checkout of candidate commit `98f141ea42cc1b0584e1128656094636bf2a85e7` with SHA verification in CI. Audited workspace for secrets (0 leaks), generated Prisma client, executed 83/83 unit/entitlement/regression tests (100% PASS), and built multi-stage Next.js standalone container. Successfully published candidate image `ghcr.io/immgroot/edclipse-web:staging-v1.29.0-rc.2-98f141e` under immutable registry digest `sha256:b43330b7026db5696b76a257cd1befa9f8a2664673f5577213ffaf1014c44f78` in GitHub Actions Run #42613428118. Verified pull by digest in CI and confirmed preservation of frozen rc.1 image. Zero modifications to live `edclipse_staging_web` or production containers (`edclipse.com` continuous uptime >354,000s). Authored completion report `EDCLIPSE_DIRECTIVE_78P1_GHCR_PUBLISHING_COMPLETION_REPORT.md`. Master Rule 18 standdown re-engaged awaiting Founder authorization for staging deployment.
  - Directive 78P.2: Controlled Staging Deployment Preflight Audit & Interlock Engagement: Executed mandatory Gate 1 preflight verification for candidate release `v1.29.0-rc.2` (`98f141e`) under Master Rules 17 and 18. Audited all 8 Gate 1 prerequisites: 7/8 passed (production health HTTP 200 with uptime >355,000s, staging health HTTP 401 via Caddy Basic Auth, existing staging release confirmed `v1.29.0-rc.1` `sha256:efcb21757d68...`, Compose project `edclipse-staging` verified, restricted backups verified in `/home/edclipse/staging/backups_pre_78p/` [0700 dir, 0600 files], dual-network SEC-07 database isolation intact, zero Prisma migrations required, and Caddy TLS/Basic Auth active). Gate 1 Item 2 halted execution upon `docker pull ghcr.io/immgroot/edclipse-web@sha256:b43330b...` returning `unauthorized` due to private GHCR package scope on unauthenticated VPS host. Preflight safety interlock engaged immediately in compliance with directive instructions ("STOP if any prerequisite fails"). Zero production or staging mutations occurred. Formulated 3 actionable paths for Founder authorization (Path A: Founder ephemeral GHCR login on VPS, Path B: deploy verified VPS-local candidate image `sha256:45a1241fea24...`, Path C: make GHCR package public). Authored report `EDCLIPSE_DIRECTIVE_78P2_STAGING_DEPLOYMENT_REPORT.md`. Standdown fully re-engaged under Master Rule 18.
  - Mandatory motion, microinteractions, and tactile interaction polish (`DEC-015`, `brain/EDCLIPSE_MOTION_SPECIFICATION.md`).
  - Trimodal theme support (Light, Dark, System) with zero-FOUC startup and live Windows OS synchronization.
  - Security carry-forward (SEC-01 through SEC-05) and 4 physical release gates remain OPEN.
- **Canonical Design Documentation Suite (Drafts Awaiting Founder Approval)**:
  1. [`brain/EDCLIPSE_DESIGN_SYSTEM.md`](EDCLIPSE_DESIGN_SYSTEM.md) (draft): Foundational design tokens, color scales, typography scales, spacing grids, elevation/shadows, radii, and component state matrix.
  2. [`brain/EDCLIPSE_THEME_SPECIFICATION.md`](EDCLIPSE_THEME_SPECIFICATION.md) (draft): Trimodal theme definitions, contrast verification (WCAG AA/AAA), zero-FOUC pipeline, and Tauri OS integration.
  3. [`brain/EDCLIPSE_UI_UX_GUIDELINES.md`](EDCLIPSE_UI_UX_GUIDELINES.md) (draft): Reusable component standards, responsive breakpoints (375px/768px/1024px/1440px), empty/loading/error states.
  4. [`brain/EDCLIPSE_MOTION_SPECIFICATION.md`](EDCLIPSE_MOTION_SPECIFICATION.md) (draft): Restrained motion tokens (80–300ms), easing curves, state diagrams, and reduced-motion compliance.
  5. [`brain/EDCLIPSE_SCREEN_INVENTORY.md`](EDCLIPSE_SCREEN_INVENTORY.md) (audited): Exhaustive catalog of 49 web routes, 21 desktop views, 24 overlays, and 36 primitives.
  6. [`brain/EDCLIPSE_DESIGN_DECISION_LOG.md`](EDCLIPSE_DESIGN_DECISION_LOG.md): Chronological ledger of design decisions (DEC-013 through DEC-030).
- **Key Invariants**:
  1. 100% preservation of backend contracts, RBAC permissions, and existing workflows.
  2. Production implementation strictly constrained to approved DEC-023 branding, zero-FOUC theme initialization, and WCAG AA contrast scope; zero backend/database mutations.
  3. Staged batch execution with independent testing.
- **Dependencies & Risks**: Builds upon Phase 2.7 merge (`2efafca`) and security checkpoint.
---

#### 2.9. Production Database Migration History Reconciliation Assessment (Phase 2.9)
- **Status:** **REVISED READ-ONLY ASSESSMENT & SAFE STAGED RUNBOOK PREPARED**
- **Scope & Re-evaluation**:
  - Forensically verified migration 14 (`20261017_phase3a_mfa_schema`) was physically applied via Hotfix v2 direct idempotent DDL in production, but `_prisma_migrations` records only migrations 1–13.
  - **Clarified Mutation Boundary**: Reconciling via `prisma migrate resolve --applied "20261017_phase3a_mfa_schema"` inserts metadata into `_prisma_migrations` (recording SHA-256 checksum and timestamp); it does not execute DDL on user or course tables, but it mutates production migration metadata.
  - **Decoupled Migration 15**: Deploying migration 15 (`20261018120000_desktop_workspace_foreign_key_indexes`) is a separate production DDL change requiring independent founder authorization, strictly decoupled from the Stage 1 reconciliation step.
  - **Contingency Protocol Revision**: Direct SQL deletions from `_prisma_migrations` and in-place `pg_restore` over a running database are strictly removed from operational procedures. Contingency mandates traffic isolation, read-only investigation, and formal disaster recovery. Zero production mutations executed.

#### 2.10. Fixed 1-Credit Redemption Engine, Starter 30-Day Rolling Lifecycle & Access Resolver (Phase 2.10 — MERGED TO MAIN)
- **Status:** **SQUASH-MERGED INTO MAIN (Commit `97b9c91`, PR #37)**
- **Scope & Deliverables**:
  - **Execution Model Clarification**: Zero background scheduler or cron jobs. The lifecycle operates strictly through:
    1. *Email Verification Hook*: Initial 1 credit grant on first email verification.
    2. *Server-Authoritative Lazy Evaluation*: Dynamically calculates cycle state from `cycleAnchor` (`emailVerifiedAt` or last expired paid subscription).
    3. *Inactivity Behavior*: Capped strictly at 1 credit regardless of 30, 60, or 90 days absence; zero deferred backlog debt.
    4. *Transactional Reconciliation*: Evaluated under `SELECT ... FOR UPDATE` pessimistic row lock prior to enrollment upsert.
  - **DEC-002**: Fixed 1-Credit Course Redemption Invariant. Every credit-eligible unlock costs strictly 1 credit across all tiers; variable allowance pricing prohibited.
  - **DEC-003**: Mandatory explicit manual confirmation by student (no auto-spend/auto-renewal).
  - **DEC-004**: Starter Free Tier 30-day rolling cycle ($30 \times 86,400$s), initial credit grant upon email verification, max 1 credit, non-stacking, learning progress retention.
  - **DEC-027**: Starter credit issuance strictly paused during active paid membership (Core, Plus, Elite); resumes post-expiry with zero deferred backlog debt.
  - **DEC-028**: Redeemed course access duration is strictly 30 days from timestamp of redemption (`Enrollment.expiresAt = now + 30 days`), independent of membership cycle duration.
  - **DEC-029**: Direct cash/wallet purchases (`enrollmentType: "PAID"` or `"ADMIN_PAID"`) are 100% ad-exempt during valid access, even for users on the free Starter tier.
  - **5 Course Access Modes**: `FREE`, `PAID`, `CREDIT_ONLY`, `PAID_OR_CREDITS`, `MEMBERSHIP_INCLUDED`.
  - **Real PostgreSQL 16 Concurrency Battery**: 27/27 assertions passed 100% green in `tests/test_real_postgres_starter_concurrency.ts` covering simultaneous redemptions, idempotency, concurrent initial grants, cycle boundary renewal, paid membership pause/resume, entitlement expiry/reactivation, and WAL rollback.
  - **Automated Verification**: 15/15 unit assertions green, 5/5 DEC-027 pause green, 5/5 DEC-029 ad exemption green, 193/193 desktop Vitest green, Next.js 39/39 routes clean.
  - **Milestone Preservation & Merge Evidence**:
    * PR #37 Squash-Merge SHA: `97b9c91fa35f299c417ebc6981924d0407a4c9b8`
    * Archival Branch: `archive/antigravity-phase-2-10-credit-engine-starter-lifecycle`
    * Annotated Tag: `v1.22.0-phase2-10-credit-engine-verified` (`7a75418ef7c749270fa0cba7a30c5d39712caf69`)
    * Pre-Merge CI Runs: Run #39825003385 & Run #39827217900 (100% GREEN)
    * Post-Merge CI Run: Run #39828738959 on commit `97b9c91` (100% GREEN, 30/30 steps)
    * CodeRabbit Review: 4/4 minor findings remediated; 0 unresolved threads.
    * Physical Release Gates: Gates 1–4 remain LOCKED under Rule 18.

#### 2.11. Paid Membership Lifecycle, Allowance Management & Referral Automation (Phase 2.11 — SQUASH-MERGED TO MAIN)
- **Status:** **SQUASH-MERGED INTO MAIN (Commit `a666780`, PR #38)**
- **Scope & Deliverables**:
  - **Manual Subscription Renewal (DEC-026)**: Interactive renewal flow without automated recurring charges. Pre-expiry alerts dispatching 3 days prior to expiration with 24-hour deduplication.
  - **Admin-Configurable Allowances (DEC-007 / DEC-030)**: First-purchase and renewal allowances per tier configurable in Admin Pricing Manager (Starter 1/1, Core 2/1, Plus 5/3, Elite 8/5 baseline).
  - **Early Renewal & Non-Stacking Hardening**: Preserved active period credits during early renewal; precluded premature spending of future credits; prevented credit accumulation from repeated renewals; activated fresh renewal allowance at cycle boundary.
  - **Paid Membership Pause & Resume (DEC-027)**: Comprehensive pause engine integration for Starter credits during paid tier holding with zero backlog accumulation.
  - **Referral Qualification Automation**: Referral points (+50 pts) qualify exclusively upon first verified paid subscription purchase; registration alone never qualifies. Idempotent reward point ledger and refund reversal support.
  - **PostgreSQL 16 Concurrency Testing**: 24 scenarios, **89/89 passed assertions** against live PostgreSQL 16 database.
  - **Milestone Preservation & Merge Evidence**:
    * PR #38 Squash-Merge SHA: `a666780e74d0aa6e94cd47872905fce294cbe95b`
    * Archival Branch: `archive/antigravity-phase-2-11-paid-memberships-referrals`
    * Annotated Tag: `v1.23.0-phase2-11-memberships-referrals-verified` (`8907ee2c2ace232a1b9a72ec237dad08492b8e4e`)
    * Pre-Merge CI Run: Run #39927762323 (100% GREEN)
    * Post-Merge CI Run: Run #39932064099 on commit `a666780` (100% GREEN across all steps on PostgreSQL 16 container)
    * CodeRabbit Review: 6/6 findings remediated; 0 unresolved threads.
    * Physical Release Gates: Gates 1–4 remain LOCKED under Rule 18.

---

### Phase 3: Media Scaling, Subtitle Studio & Authoring Hardening
**Priority:** P2 (Month 2)  
**Complexity:** Medium to Large  
**Installer Required:** Yes (Desktop Subtitle Studio update)  
**Production Deployment Required:** Yes (Bunny Webhook endpoint)  

#### 3.1. Subtitle Studio Multi-Language Translation Pipeline
- **Scope & Goals**: Support multi-language subtitle translation generated locally on RTX 5080 hardware.
- **Existing Functionality to Preserve**: Single-language transcription and WebVTT/SRT export.
- **New Development**:
  - Expose Whisper translation task (`task="translate"`) in `apps/edclipse-desktop/sidecar/engine.py`.
  - Add dual-language cue editor in `SubtitleStudioView.tsx`.
  - Push multi-language captions (`en`, `ur`, `hi`, `ar`) directly to Bunny Stream captions API.
- **Bugs & Technical Debt Resolved**: Enables multi-lingual course accessibility with zero cloud translation fees.
- **Security Implications**: Preserves local GPU execution; zero audio or text leaked externally.
- **API/Database Changes**: None.
- **Tests & Acceptance**: Sidecar translates foreign audio into English subtitles; pushes to Bunny CDN successfully.
- **Dependencies & Risks**: Local RTX 5080 VRAM budget (requires ~4GB for `large-v3` in `float16`).

#### 3.2. Automated Video Transcoding Webhook Reconciliation
- **Scope & Goals**: Automatically update lecture status and duration when Bunny CDN finishes 1080p transcoding.
- **Existing Functionality to Preserve**: Manual video library sync.
- **New Development**: Implement `/api/webhooks/bunny-stream` validating Bunny webhook authentication key.
- **Bugs & Technical Debt Resolved**: Eliminates manual duration entry and lecture readiness polling.
- **Security Implications**: Webhook signature verification prevents spoofed encoding notifications.
- **API/Database Changes**: Add `/api/webhooks/bunny-stream` route.
- **Tests & Acceptance**: Webhook event updates `Lecture.durationSeconds` and sets status to `READY`.
- **Dependencies & Risks**: Bunny CDN webhook configuration.

#### 3.3. Course Asset Versioning & Delta Sync
- **Scope & Goals**: Support background delta synchronization for non-video course collateral (PDFs, ZIPs, slides).
- **Existing Functionality to Preserve**: Local standby staging in workspace folders.
- **New Development**: Implement resumable asset upload and versioning in `apps/edclipse-desktop/src/services/desktopWorkspace.ts`.
- **Bugs & Technical Debt Resolved**: Eliminates manual file uploads; prevents duplicate cloud asset storage.
- **Security Implications**: All asset downloads enforce student enrollment authorization.
- **API/Database Changes**: Workspace asset API additions.
- **Tests & Acceptance**: Modified slide decks sync as new `AssetVersion` records with SHA-256 hashes.
- **Dependencies & Risks**: Phase 2.

---

### Phase 4: Enterprise Distribution, Installer Packaging & Commercial Scale
**Priority:** P3 (Months 3–4)  
**Complexity:** Large  
**Installer Required:** Yes (Official Signed Release Installer)  
**Production Deployment Required:** Yes (Payment reconciliation workers)  

#### 4.1. Standalone Windows NSIS/MSI Installer Pipeline
- **Scope & Goals**: Package Edclipse Desktop into a single, code-signed Windows installer.
- **Existing Functionality to Preserve**: Developer runner (`npm run tauri`).
- **New Development**:
  - Configure GitHub Actions CI workflow building Tauri release bundles.
  - Bundle embedded Python 3.12 runtime with pre-installed CTranslate2 and Faster-Whisper.
  - Package NVIDIA CUDA runtime DLLs (cuBLAS 12, cuDNN 9) inside installer.
  - Code-sign executable with organization certificate.
- **Bugs & Technical Debt Resolved**: Eliminates developer prerequisites for non-technical instructors.
- **Security Implications**: Eliminates Windows SmartScreen warnings and ensures binary integrity.
- **API/Database Changes**: None.
- **Tests & Acceptance**: Clean Windows 11 machine installs and runs desktop app with zero manual Python/CUDA setup.
- **Dependencies & Risks**: Requires Windows code-signing certificate.

#### 4.2. Commercial Payment Reconciliation Automation & DLQ
- **Status**: **STAGES 1–6 DEPLOYED IN PRODUCTION; STAGE 2 24-HOUR SOAK CERTIFIED (CONDITIONAL PASS); REMEDIATION PR #54 MERGED TO MAIN (`83a25b4d36e0e4dd997772614b53eb28d798f916`)** — Stages 1 through 6 deployed in v1.28.1. Stage 2 outbound alerting watchdog activated under Founder Directive 58 at commit `d41e8c33c51f3f12b199103be62dd5f4954618e0`. 24-hour soak window fully elapsed and certified under Founder Directive 65 (144/145 executions healthy [99.31%], 1 documented sub-second Docker teardown false positive at 10:15 UTC cleanly self-recovered at 10:25 UTC, 96/96 DLQ worker passes exit 0 and cleanup status 0, 10/10 financial ledger assertions green on all runs, continuous web uptime > 2.8 days, Postgres uptime > 2 weeks, zero container restarts). Stage 1 rollback backup pinned and preserved. Watchdog teardown race condition remediation submitted via PR #54 and hardened with fail-closed safety corrections and 14 focused tests under Founder Directive 68, currently undergoing CI and CodeRabbit review.
- **Scope & Goals**: Automate manual wire transfer matching and implement dead-letter queue for failed webhooks.
- **Existing Functionality to Preserve**: Manual bank transfer approval/rejection.
- **New Development**:
  - Bank statement CSV/MT940 parser suggesting matches for pending wire transfer orders.
  - Exponential backoff retry worker and Dead-Letter Queue (DLQ) for failed payment fulfillment attempts.
- **Bugs & Technical Debt Resolved**: Reduces manual administrative workload for billing staff.
- **Security Implications**: Preserves pessimistic row-level locking during automated reconciliation.
- **API/Database Changes**: Add `PaymentReconciliationBatch` and `PaymentDeadLetterJob` models.
- **Tests & Acceptance**: Simulated statement upload matches 95% of pending transfer references accurately.
- **Dependencies & Risks**: Phase 1 & 2.

#### 4.3. Enterprise Database Maintenance & Archive Automation
> [!NOTE]
> **Single-Tenant Architectural Focus**: Speculative multi-tenancy has been removed from the primary roadmap per Founder directive. The platform remains strictly focused on single-tenant high-performance operations, with multi-tenancy requiring explicit future Founder authorization.

- **Scope & Goals**: Automate database maintenance routines, audit trail partitioning, and cold-storage archiving for completed historical records.
- **Existing Functionality to Preserve**: PostgreSQL 16 relational integrity and 78 Prisma models.
- **New Development**:
  - Implement automated time-partitioning for `AuditEvent`, `AuditLog`, and `StaffActivityLog`.
  - Add scheduled background vacuum and index health monitoring.
  - Implement automated cold-storage archiving to Bunny Storage for legacy audit logs older than 365 days.
- **Bugs & Technical Debt Resolved**: Prevents unbounded PostgreSQL storage growth over multi-year operation.
- **Security Implications**: Cold archives are cryptographically signed with HMAC tamper-verification before archival.
- **API/Database Changes**: Partitioning configuration and archive worker cron.
- **Tests & Acceptance**: Archive worker successfully moves logs older than 365 days to immutable compressed storage while preserving hot query performance.
- **Dependencies & Risks**: Requires PostgreSQL 16 native partitioning.

---

## 3. Master Milestone & Priority Schedule

| Milestone / Subsystem | Target Window | Complexity | Dependencies | Status | Installer Req | Prod Deploy Req |
|---|---|---|---|:---:|:---:|:---:|
| **Phase 0: Architecture & Foundation** | Sprint 0 (Historical) | Large | Core Stack | `DEPLOYED` | No | Yes |
| **Phase 1: Stabilization & CI (v1.3.2)** | Sprint 1 (Historical) | Small–Med | Clean Git tree | `DEPLOYED` | No | Yes |
| **Phase 2A–2E: Desktop Importer & CUDA** | Sprint 2 (Historical) | Large | Phase 1 | `MERGED` / `PHYSICALLY VALIDATED` | No | Yes |
| **Phase 2.1: Interim Web Admin SSO Bridge** | Sprint 2 (Historical) | Med | Phase 1 | `MERGED` | No | Yes |
| **Phase 2.3: Shared Contract Layer (@edclipse/contracts)** | Sprint 2 (Historical) | Small | Phase 2.1 | `MERGED` | No | No |
| **Phase 2.2: Native Support Desk Console** | Sprint 2 (Historical) | Med | Phase 2.3 | `MERGED` | No | Yes |
| **Phase 2.4: Native Payments & Bank Accounts** | Sprint 2 (Historical) | Med–Large | Phase 2.3 | `MERGED` | No | Yes |
| **Phase 2.5: Real-Time Session Telemetry (SSE)** | Sprint 2 (Historical) | Med | Phase 2.1, 2.3 | `MERGED` | No | Yes |
| **Phase 2.6: Staff Access Matrix & Devices** | Sprint 2 (Historical) | Med–Large | Phase 2.3, 2.5 | `MERGED` | No | Yes |
| **Phase 2.7: Security Audit Log Explorer** | Active Sprint | Med–Large | Phase 2.6 | `MERGED` | No | Yes |
| **Phase 2.8: Universal Platform UI/UX Refinement & Brand Modernization** | Active Phase | Large | Phase 2.7 | `BATCHES 1-6, STOREFRONT & LEARNER SPACE MERGED TO MAIN; v1.29.0-rc.1 CANDIDATE FROZEN (803c495); PR #57 MERGED; DIRECTIVE 78J PRIVATE STAGING DEPLOYED; DIRECTIVE 78K PREFLIGHT AUDITED; DIRECTIVE 78L CUTOVER PREPARATION COMPLETE; DIRECTIVE 78L.1 CUTOVER AUTOMATION HARDENED; DIRECTIVE 78L.2 SAFETY CORRECTIONS VERIFIED; DIRECTIVE 78L.3 CREDENTIAL UMASK 077 & MODE 0600 PATCHED; DIRECTIVE 78M STAGING HTTPS ACTIVATED & VERIFIED (v1.28.1 100% HEALTHY); DIRECTIVE 78N AUTH LOOP ROOT CAUSE PROVEN & PRIVATE ACCESS ARCHITECTED; DIRECTIVE 78O PHASE 1 AUTH LOOP REMEDIATION TESTED 100% PASS & PRIVATE PLATFORM FOUNDATION PREPARED; DIRECTIVE 78O.1 STAGING RUNBOOK CORRECTED & AUDITED; DIRECTIVE 78P.1 CANDIDATE PUBLISHED TO GHCR; DIRECTIVE 78P.2 PREFLIGHT AUDITED & INTERLOCK ENGAGED; STANDDOWN RE-ENGAGED` | No | Yes |
| **Milestone: Roadmap & Docs Reconciliation** | Current Turn | Med | All Phases | `COMPLETED (DIRECTIVE 62)` | No | No |
| **System 1: Course Access & 1-Credit Engine (Phase 2.10)** | Sprint 2.10 | Med | DEC-002, DEC-028 | `MERGED (PR #37)` | No | Yes |
| **System 2: Starter 30-Day Free Tier (Phase 2.10)** | Sprint 2.10 | Med | DEC-004, DEC-027 | `MERGED (PR #37)` | No | Yes |
| **System 3: Paid Memberships & Allowances (Phase 2.11)** | Sprint 2.11 | Med | DEC-007, DEC-026, DEC-030 | `MERGED (PR #38)` | No | Yes |
| **System 4: Regional Pricing, Wallets & Settlements** | Mainline | Large | Payments 5.3.2 | `DEPLOYED (v1.28.1; 10/10 PASS)` | No | Yes |
| **System 5: Advertising Engine & Placements** | Future Milestone | Med–Large | Player Spike | `PLANNED (OPEN-DEC-08 SPIKE)` | No | Yes |
| **System 6: Referrals & Points Ledger (Phase 2.11)** | Sprint 2.11 | Small–Med | System 3 | `MERGED (PR #38)` | No | Yes |
| **System 7: Curriculum & Bulk Publishing API** | Mainline | Med | Phases 2B-2D | `MERGED (PR #18-#20)` | No | Yes |
| **System 8: Desktop Control Center & Local AI** | Mainline | Large | CUDA Whisper | `MERGED (PR #36; 21 VIEWS)` | Yes | No |
| **System 9: Learning Experience & Watermarking** | Mainline | Med | Video Player | `MERGED TO MAIN (PR #55 MERGE COMMIT 654e451; 270/270 GREEN; MAINLINE CI SUCCESS)` | No | Yes |
| **System 10: Storefront & Discovery Catalog** | Active Milestone | Large | Phase 2.8 | `BATCH 1 & BATCH 2 MERGED TO MAIN (PR #53 MERGE COMMIT 4650af4f9270834642bdba7d3110d41f66e88a69)` | No | Yes |
| **System 11: Admin Consoles & Central Settings** | Mainline | Med | RBAC 4.0 | `DEPLOYED (20 WEB) / MERGED (4 DESKTOP)` | No | Yes |
| **System 12: Staff RBAC 4.0 & Per-User Grants** | Mainline | Large | Contracts | `DEPLOYED (v1.28.1; 4,221-LINE REGISTRY)` | No | Yes |
| **System 13: Student Usernames & Privacy** | Next Milestone | Small–Med | OPEN-DEC-06 | `PLANNED (MIGRATION SAFEGUARDED)` | No | Yes |
| **System 14: Support Desk, SLA & Escalation** | Mainline | Med | Desktop Admin | `DEPLOYED (WEB) / MERGED (DESKTOP PR #24)` | No | Yes |
| **System 15: Security Invariants, MFA, SSE** | Mainline | Large | SSE Hub | `DEPLOYED (v1.28.1; 0 SAST FINDINGS)` | No | Yes |
| **System 16: Quality Assurance & Release Gates** | Operational | Continuous | CI/CD | `ACTIVE (GATES 1-4 OPEN)` | Yes | Yes |
| **Phase 3.1: Subtitle Studio & Multilingual Translation** | Phase 3 | Med–Large | Faster-Whisper | `MERGED (PR #40, Commit 0c41e56)` | Yes | No |
| **Phase 3.2: Automated Video Transcoding Webhook Reconciliation** | Phase 3 | Small–Med | Bunny Stream | `PLANNED` | No | Yes |
| **Phase 3.3: Course Asset Versioning & Delta Sync** | Phase 3 | Med | Desktop Workspace | `PLANNED` | Yes | Yes |
| **Phase 4.1: Standalone Windows NSIS/MSI Installer** | Phase 4 | Large | Tauri Bundler | `PLANNED (GATES 1-4 HOLD)` | Yes | No |
| **Phase 4.2: Commercial Payment Reconciliation & DLQ** | Phase 4 | Large | systemd / DLQ | `DEPLOYED (STAGE 1 & 2 ACTIVE SOAK)` | No | Yes |
| **Phase 4.3: Enterprise Database Maintenance & Partitioning** | Phase 4 | Large | PG16 Native | `PLANNED` | No | Yes |
| **Proposal: Sponsored Quests** | Architectural | N/A | DEC-031 | `DEFERRED / NOT AUTHORIZED` | No | No |
| **Phase 7: End-to-End Security Certification & Launch** | Final Sprint | Large | All Phases | `PLANNED` | Yes | Yes |
