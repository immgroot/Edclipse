# EDCLIPSE CLASSIC — FOUNDER DIRECTIVE 79
## Complete Master Roadmap & Systems Audit

**GOVERNANCE: MASTER RULES 17 & 18**  
**AUTHORITY:** Founder Directive 79 (Part 8)  
**STATUS:** COMPLETE — ALL SYSTEMS AUDITED & RECONCILED  
**BASELINE:** Production `v1.28.1` (`057a296`) | Staging: Decommissioned  
**DATE:** November 9, 2026  

---

## 1. EXECUTIVE SUMMARY

Under **Founder Directive 79**, the EDCLIPSE architecture has undergone a comprehensive reconciliation:
1. **Complete Staging Decommission:** All staging infrastructure on Contabo VPS `169.58.74.10` has been safely eliminated, reclaiming **35 GB** of disk space (utilization dropped from 61% to 24%, expanding free headroom to **74 GB**). Staging containers, volumes, networks, and custom Caddy proxies were removed with zero downtime on production `v1.28.1`.
2. **Restoration of Original Private Academy Access:** Public storefront and unauthenticated course discovery whitelists (introduced in PR #32 / DEC-025) have been reverted on branch `feat/restore-private-academy-access`. The private, approval-based academy workflow (`status: UNVERIFIED -> PENDING -> ACTIVE`) has been restored end-to-end with fail-closed edge routing and 100% passing automated regression tests.
3. **Master Roadmap Reconciled:** Every core subsystem, data model, integration hook, security capability, and background service across all 4 governance ledgers has been audited against the living codebase.

---

## 2. STAGING INFRASTRUCTURE: LIFECYCLE & DECOMMISSION AUDIT

### 2.1. Introduction Context (Directives 75–78)
- **Genesis:** Staging on the shared VPS was introduced during Directives 75–78 to rehearse database identity hardening (PR #56, `sessionVersion` bigint, RBAC capability migration) and test multi-currency payment workflows prior to production cutover.
- **Components Provisioned:**
  * Container `edclipse_staging_web` (ghcr.io image candidate).
  * Container `edclipse_staging_postgres` (isolated PostgreSQL database on port 5433).
  * Docker volume `edclipse_staging_postgres_data`.
  * Docker internal bridge network `edclipse_staging_internal_net`.
  * Caddy reverse proxy block with HTTP Basic Auth on `staging.edclipse.com`.
  * Isolated toolchain image `edclipse-staging-tools` (2.83 GB).

### 2.2. Accomplishments During Staging
- **Verification of PR #56:** Confirmed non-destructive identity schema enhancements, capability checks, and session versioning on live PostgreSQL engines.
- **Forensic Diagnosis of Staging Auth Loop:** During Directive 78N/78O, identified browser HTTP Basic Auth credential stripping caused by uncredentialed PWA manifests and unauthenticated Next.js RSC link prefetching.
- **Architectural Clarity:** The auth loop investigation revealed that HTTP Basic Auth is fragile on modern SPA/RSC frameworks and that EDCLIPSE's native application-level private academy access control (`/login`, `/register`, `/account-status`, `/admin/users`) is vastly superior, cleaner, and already completely built.

### 2.3. Root Cause for Decommissioning
1. **Unnecessary Complexity & Overhead:** Running two parallel Next.js applications and two PostgreSQL databases on a single VPS consumed ~58 GB of disk (61% capacity) and generated dual-maintenance friction (GHCR PAT permissions, Caddy reload dependencies).
2. **Authentication Interferences:** HTTP Basic Auth at the web-server layer conflicted with browser prefetch heuristics and ambient credential handling.
3. **Founder Clarification:** The Founder decisively determined that staging on the production VPS was no longer needed; all pre-release validation can be performed with higher fidelity and zero production risk via local disposable containers and preflight-gated production releases.

### 2.4. Production Impact of Staging Removal
- **Zero Downtime:** Production Caddy was reloaded gracefully (`docker exec edclipse_caddy caddy reload`) using the baseline SHA-256 backup (`25a57fc...`). Production uptime remained uninterrupted (>355,000 seconds continuous uptime).
- **Zero Production Data Mutation:** Production PostgreSQL database `edclipse_production` (`edclipse_postgres`) and volume `edclipse_postgres_data` were completely untouched.
- **Massive Resource Recovery:** 35 GB reclaimed, 35.96 GB Buildx cache pruned, disk headroom expanded by +95%.
- **DNS Cleanliness:** Staging ingress terminated; Cloudflare `A` record (`staging.edclipse.com` &rarr; `169.58.74.10`) documented for manual Founder deletion.

### 2.5. Post-Staging Validation Paradigm
Going forward, EDCLIPSE utilizes:
1. **Isolated Disposable Test Containers:** Local or CI ephemeral Docker Postgres instances for migration rehearsals.
2. **Deterministic Preflight Verification:** Cryptographic checksums, environment key assertions, and offline script validation.
3. **Atomic Production Releases:** Rolling blue/green or instant container recreation with immediate automated rollback triggers.

---

## 3. COMPREHENSIVE SYSTEMS AUDIT (10 CORE SUBSYSTEMS)

### 3.1. Core LMS & Curriculum Engine
1. **System Name & Phase:** Phase 1 / LMS Core (`Phase 1.0 - 1.4`)
2. **Original Purpose:** Structured hierarchical course delivery (Course &rarr; Section &rarr; Lecture) with video streaming, file attachments, and progress tracking.
3. **Current Status:** **Active in Production** (`v1.28.1`).
4. **Active Code Locations:**
   - Pages: `src/app/courses/page.tsx`, `src/app/courses/[slug]/page.tsx`, `src/app/learn/[slug]/[lectureId]/page.tsx`
   - APIs: `src/app/api/courses/route.ts`, `src/app/api/courses/[slug]/route.ts`, `src/app/api/video/[lectureId]/route.ts`, `src/app/api/progress/route.ts`
   - Admin: `src/app/admin/courses/page.tsx`, `src/app/admin/content/page.tsx`, `src/app/api/admin/curriculum/*`
5. **Database Models & Tables:**
   - `Course` (`courses`): `id`, `slug`, `title`, `priceMinor`, `currency`, `status`, `sortOrder`, `accessDurationDays`
   - `Section` (`sections`): `id`, `courseId`, `title`, `sortOrder`, `status`
   - `Lecture` (`lectures`): `id`, `sectionId`, `title`, `videoProvider`, `bunnyVideoId`, `duration`, `isFreePreview`
   - `LectureProgress` (`lecture_progress`): `id`, `userId`, `lectureId`, `currentPosition`, `completed`
   - `Attachment` (`attachments`): `id`, `lectureId`, `fileName`, `fileUrl`, `fileSize`
6. **Integration Points:**
   - Bunny Stream CDN (Direct video playback and webhook encoding notifications).
   - Local asset uploads via workspace file storage.
7. **Security Controls:**
   - Lecture video tokens validated against active course enrollment or active membership.
   - Fail-closed API checks (`requireActiveUser` + `checkLectureEntitlement`).
8. **Known Issues / Tech Debt:**
   - Bunny webhook signature verification requires constant-time comparison (implemented in Phase 3.1).
9. **Staging History:** Validated under v1.28.0; unaffected by staging removal.
10. **Production Impact:** Zero impact.
11. **Governance Status:** Clean; Master Rules 17 & 18 compliant.
12. **Future Priority:** Post-launch (interactive coding exercises, quizzes).

---

### 3.2. Authentication, Identity & RBAC
1. **System Name & Phase:** Phase 2 / Identity & Security (`Phase 2.1 - 2.5`)
2. **Original Purpose:** Unified cryptographic session management, JWT authentication, granular RBAC capabilities, MFA, Passkeys, and Desktop App SSO loopback.
3. **Current Status:** **Active in Production** (`v1.28.1`).
4. **Active Code Locations:**
   - Auth Engine: `src/lib/auth-server.ts`, `src/lib/auth-secrets.ts`, `src/lib/session.ts`
   - Edge Middleware: `src/middleware.ts`
   - Pages: `src/app/login/page.tsx`, `src/app/register/page.tsx`, `src/app/auth/desktop-authorize/page.tsx`
   - APIs: `src/app/api/auth/*`, `src/app/api/desktop/*`, `src/app/api/admin/owner-claim/*`
5. **Database Models & Tables:**
   - `User` (`users`): `id`, `email`, `passwordHash`, `role`, `status`, `sessionVersion`, `emailVerifiedAt`
   - `UserSession` (`user_sessions`): `id`, `userId`, `sessionToken`, `expiresAt`, `revokedAt`, `clientIp`, `userAgent`
   - `StaffAuditLog` (`staff_audit_logs`): `id`, `actorId`, `targetId`, `action`, `metadata`, `createdAt`
6. **Integration Points:**
   - Resend SMTP (Transactional authentication and password reset emails).
   - Desktop App PKCE authorization endpoint.
7. **Security Controls:**
   - HS256 JWT tokens signed with authoritative `SESSION_SECRET`.
   - Global session versioning (`sessionVersion` check revokes all sessions on password change or admin force-logout).
   - Granular RBAC capabilities (`canPerformCapability(user, 'users.directory.approve')`).
8. **Known Issues / Tech Debt:** None. Fixed recoverable credentials in Directive 78L.
9. **Staging History:** Tested during PR #56 staging rehearsal.
10. **Production Impact:** Zero impact.
11. **Governance Status:** Fully synchronized.
12. **Future Priority:** Post-launch (WebAuthn / Passkeys production hardening).

---

### 3.3. Student Status & Private Academy Ingress
1. **System Name & Phase:** Phase 2.4 / Private Academy Ingress & Applicant Review
2. **Original Purpose:** Ensure only vetted, approved learners access academy content. Unauthenticated visitors are directed to sign in / request access. Applicants verify email and await manual admin review.
3. **Current Status:** **Restored to Intended Design** (`feat/restore-private-academy-access`).
4. **Active Code Locations:**
   - Middleware: `src/middleware.ts` (Sections 3, 4, 5, 10, 11)
   - Pages: `src/app/page.tsx`, `src/app/account-status/page.tsx`, `src/app/pending-approval/page.tsx`, `src/app/verify-email/page.tsx`
   - Admin Queue: `src/app/admin/users/page.tsx`, `src/app/admin/users/[id]/page.tsx`, `src/app/api/admin/users/[id]/route.ts`
5. **Database Models & Tables:**
   - `User.status`: Values `"UNVERIFIED"`, `"PENDING"`, `"ACTIVE"`, `"SUSPENDED"`, `"REJECTED"`.
   - `User.emailVerifiedAt`: DateTime timestamp populated upon cryptographic verification token submission.
   - `VerificationToken` (`verification_tokens`): `token`, `identifier`, `expires`
6. **Integration Points:**
   - Resend transactional email API (verification links).
7. **Security Controls:**
   - Fail-closed middleware redirects all non-active accounts to `/account-status`.
   - API layer blocks non-active accounts with `403 Forbidden` and guests with `401 Unauthorized`.
   - Admin approval strictly requires capability `users.directory.approve`.
8. **Known Issues / Tech Debt:**
   - Ingress regression introduced in PR #32 (DEC-025) allowed guests to view storefront. **Completely resolved under Directive 79.**
9. **Staging History:** Auth loop observed on staging directly led to the investigation and restoration of this architecture.
10. **Production Impact:** Restores original security posture; pending Founder merge.
11. **Governance Status:** Synchronized in Motion 138.
12. **Future Priority:** Immediate next (Founder merge & production activation).

---

### 3.4. Payments & Multi-Currency Commerce
1. **System Name & Phase:** Phase 3 / Commerce & Regional Pricing (`Phase 3.1 - 3.4`)
2. **Original Purpose:** Multi-gateway payment processing (Safepay for PKR cards/wallets, NOWPayments for crypto, Manual Bank Transfer with proof upload), regional purchasing-power parity (PKR, INR, USD), and automated/manual fulfillment.
3. **Current Status:** **Active in Production** (`v1.28.1`).
4. **Active Code Locations:**
   - Pricing Engine: `src/lib/payments/regional.ts`, `src/lib/geoip.ts`
   - Checkout APIs: `src/app/api/checkout/create-attempt/route.ts`, `src/app/api/checkout/create-order/route.ts`
   - Webhook Ingestion: `src/app/api/webhooks/nowpayments/route.ts`, `src/app/api/webhooks/safepay/route.ts`
   - Admin Reconciliation: `src/app/admin/payments/page.tsx`, `src/app/admin/payments/reconciliation/*`
5. **Database Models & Tables:**
   - `Order` (`orders`): `id`, `orderNumber`, `userId`, `amountMinor`, `currency`, `pricingRegion`, `status`, `paymentMethod`
   - `PaymentAttempt` (`payment_attempts`): `id`, `orderId`, `gateway`, `externalRef`, `status`, `payload`
   - `BankTransferProof` (`bank_transfer_proofs`): `id`, `orderId`, `depositSlipUrl`, `referenceNumber`, `status`
   - `ReconciliationBatch` (`reconciliation_batches`): `id`, `batchNumber`, `source`, `status`
6. **Integration Points:**
   - Safepay Checkout & Webhooks.
   - NOWPayments Crypto Gateway & IPN Webhooks.
   - MaxMind GeoIP / Cloudflare `CF-IPCountry` header for regional detection.
7. **Security Controls:**
   - Cryptographic HMAC signature validation on all incoming webhooks (`NOWPAYMENTS_IPN_SECRET`, `SAFEPAY_WEBHOOK_SECRET`).
   - Anti-arbitrage price lock: Attempt currency must strictly match the authoritative user region.
8. **Known Issues / Tech Debt:**
   - None. Webhook secret interlocks resolved in Directive 76.
9. **Staging History:** Rehearsed extensively during Gate 1 & Gate 2 staging runs.
10. **Production Impact:** Zero impact from staging removal.
11. **Governance Status:** Clean.
12. **Future Priority:** Post-launch (automated bank statement MT940 parsing).

---

### 3.5. Subscriptions, Memberships & Quotas
1. **System Name & Phase:** Phase 4 / Memberships & Subscriptions (`Phase 4.1 - 4.2`)
2. **Original Purpose:** Tier-based recurring access (`NORMAL` vs `UNLIMITED`), monthly course allowance allocations, automatic rollover, and scheduled expiration sweeps.
3. **Current Status:** **Active in Production** (`v1.28.1`).
4. **Active Code Locations:**
   - Resolver: `src/lib/subscription-resolver.ts`
   - Cron API: `src/app/api/cron/subscription-expiry/route.ts`
   - Systemd Service: `/etc/systemd/system/edclipse-subscription-expiry.service`, `.timer`
   - Admin Console: `src/app/admin/membership-tiers/page.tsx`
5. **Database Models & Tables:**
   - `MembershipTier` (`membership_tiers`): `id`, `name`, `slug`, `priceMinor`, `accessMode`, `allowancePerCycle`, `isActive`
   - `UserSubscription` (`user_subscriptions`): `id`, `userId`, `tierId`, `status`, `startsAt`, `expiresAt`, `currentPeriodEnd`
   - `CourseAllowance` (`course_allowances`): `id`, `userId`, `tierId`, `allocatedAmount`, `remainingAmount`, `expiresAt`
6. **Integration Points:**
   - Host systemd timer (`edclipse-subscription-expiry.timer`) executing every hour on UTC schedule.
7. **Security Controls:**
   - Constant-time `CRON_SECRET` bearer token verification on `/api/cron/*`.
   - Isolated database transaction locks during allowance redemption.
8. **Known Issues / Tech Debt:** None.
9. **Staging History:** Systemd timer and service verified under Directive 77.
10. **Production Impact:** Zero impact.
11. **Governance Status:** 100% verified.
12. **Future Priority:** Post-launch (tiered student peer groups).

---

### 3.6. Support & Help Desk Desk
1. **System Name & Phase:** Phase 5 / Support Operations
2. **Original Purpose:** Integrated ticketing system, threaded messages, file attachments, and a global floating widget with live auto-polling.
3. **Current Status:** **Active in Production** (`v1.28.1`).
4. **Active Code Locations:**
   - Components: `src/components/support/FloatingSupportWidget.tsx`, `src/app/support/page.tsx`
   - APIs: `src/app/api/support/route.ts`, `src/app/api/support/[id]/route.ts`, `src/app/api/support/[id]/events/route.ts`
   - Admin: `src/app/admin/support/page.tsx`
5. **Database Models & Tables:**
   - `SupportTicket` (`support_tickets`): `id`, `ticketNumber`, `userId`, `subject`, `status`, `priority`
   - `SupportMessage` (`support_messages`): `id`, `ticketId`, `senderId`, `senderRole`, `body`, `attachments`
6. **Integration Points:**
   - Local attachment uploads.
   - Transactional email notifications on ticket resolution.
7. **Security Controls:**
   - Unauthenticated polling suppression (Directive 78O fix: FloatingSupportWidget short-circuits when guest).
   - Granular RBAC (`support.tickets.manage` capability required for admin operations).
8. **Known Issues / Tech Debt:** Polling loop on unauthenticated sessions resolved in 78O.
9. **Staging History:** Validated under 78O.
10. **Production Impact:** Zero impact.
11. **Governance Status:** Clean.
12. **Future Priority:** Post-launch (real-time WebSocket notifications).

---

### 3.7. Loyalty, Gamification & Rewards
1. **System Name & Phase:** Phase 6 / Engagement & Gamification
2. **Original Purpose:** Student learning streaks, course completion points, reward tier unlocks, and referral bonuses.
3. **Current Status:** **Active in Production** (`v1.28.1`).
4. **Active Code Locations:**
   - Engine: `src/lib/loyalty.ts`
   - APIs: `src/app/api/loyalty/route.ts`, `src/app/api/loyalty/redeem/route.ts`
   - Admin: `src/app/admin/rewards/page.tsx`
5. **Database Models & Tables:**
   - `UserReward` (`user_rewards`): `id`, `userId`, `pointsBalance`, `currentStreakDays`, `highestStreakDays`
   - `RewardTransaction` (`reward_transactions`): `id`, `userId`, `amount`, `action`, `createdAt`
6. **Integration Points:**
   - Progress tracking engine triggers points on lecture completion.
7. **Security Controls:**
   - Atomic SQL decrement/increment prevents double-spending of loyalty points.
8. **Known Issues / Tech Debt:** None.
9. **Staging History:** Operational since v1.27.
10. **Production Impact:** Zero impact.
11. **Governance Status:** Synchronized.
12. **Future Priority:** Icebox (leaderboards, public badge sharing).

---

### 3.8. Admin, Governance & Audit Logging
1. **System Name & Phase:** Phase 7 / Platform Governance & Compliance
2. **Original Purpose:** Comprehensive audit trail for staff actions, feature flags, health diagnostics, owner claiming, and system settings.
3. **Current Status:** **Active in Production** (`v1.28.1`).
4. **Active Code Locations:**
   - Admin Console: `src/app/admin/*`
   - APIs: `src/app/api/admin/*`
   - Audit Logger: `src/lib/audit.ts`, `createAuditLog()`
5. **Database Models & Tables:**
   - `StaffAuditLog` (`staff_audit_logs`): `id`, `actorId`, `targetId`, `action`, `metadata`, `createdAt`
   - `FeatureFlag` (`feature_flags`): `id`, `key`, `name`, `isEnabled`, `targeting`
   - `SiteSetting` (`site_settings`): `id`, `siteName`, `currency`, `fxRates`, `registrationOpen`
6. **Integration Points:**
   - Sentry MCP & system health monitoring.
7. **Security Controls:**
   - `x-admin-pathname` header injection by middleware prevents URL spoofing.
   - Non-delegable Super Admin capabilities (`claim-owner`, `database.reset`).
8. **Known Issues / Tech Debt:** None.
9. **Staging History:** Validated under PR #56.
10. **Production Impact:** Zero impact.
11. **Governance Status:** Synchronized across all 4 ledgers.
12. **Future Priority:** Post-launch (fine-grained audit retention policies).

---

### 3.9. Background Infrastructure & Reliability
1. **System Name & Phase:** Phase 8 / Operational Reliability
2. **Original Purpose:** Asynchronous webhook DLQ processing, automated hourly cron sweeps, reverse proxy SSL termination, and Docker container orchestration.
3. **Current Status:** **Active in Production** (`v1.28.1`).
4. **Active Code Locations:**
   - DLQ Worker: `scripts/run_dlq_worker.cjs`, `src/lib/payments/dlq-service.ts`
   - Compose: `docker-compose.yml`, `Caddyfile`
   - Systemd: `edclipse-subscription-expiry.timer`
5. **Database Models & Tables:**
   - `PaymentDlqEvent` (`payment_dlq_events`): `id`, `source`, `payload`, `failureReason`, `retryCount`, `status`
6. **Integration Points:**
   - Contabo VPS host daemon (`systemd`).
   - Caddy reverse proxy with automatic Let's Encrypt TLS.
7. **Security Controls:**
   - Dedicated Docker internal networks isolate database from public ports.
   - Unprivileged container users (`node` UID 1000).
8. **Known Issues / Tech Debt:** None.
9. **Staging History:** Decommissioned staging containers freed host system resources.
10. **Production Impact:** Production CPU and disk headroom dramatically increased.
11. **Governance Status:** Clean.
12. **Future Priority:** Immediate next (automated offsite S3 database backups).

---

### 3.10. Staging Infrastructure (Decommissioned)
1. **System Name & Phase:** Directive 75–78 Staging Subsystem
2. **Original Purpose:** Pre-release rehearsal of database identity migrations and cutover automation.
3. **Current Status:** **DECOMMISSIONED & PURGED** (Directive 79).
4. **Active Code Locations:**
   - None. All 23 staging-specific scripts, Compose files, and GitHub workflows removed from repository on `feat/restore-private-academy-access`.
5. **Database Models & Tables:** None. Staging database volume `edclipse_staging_postgres_data` deleted.
6. **Integration Points:** All dropped.
7. **Security Controls:** Attack surface reduced; staging subdomain dropped.
8. **Known Issues / Tech Debt:** Fully resolved via complete decommission.
9. **Staging History:** Documented in detail in `EDCLIPSE_DIRECTIVE_79_STAGING_DECOMMISSION_REPORT.md`.
10. **Production Impact:** 35 GB disk reclaimed, 0 downtime.
11. **Governance Status:** Reconciled in Ledgers.
12. **Future Priority:** Deprecated / Permanently Retired.

---

## 4. MASTER ROADMAP PRIORITIES MATRIX

| Subsystem / Initiative | Phase | Current State | Priority | Target Release |
| :--- | :---: | :---: | :---: | :---: |
| **Private Academy Access Restoration** | Phase 2.4 | Implemented & Tested | **P0 (Immediate Next)** | `v1.29.0` |
| **Cloudflare DNS Staging Record Deletion** | Infrastructure | Manual Founder Action | **P0 (Immediate Next)** | Immediate |
| **Automated Offsite Encrypted DB Backups** | Phase 8.1 | Spec Ready | **P1 (Post-Launch)** | `v1.29.1` |
| **Interactive Coding Labs / Sandboxes** | Phase 1.5 | Design Phase | **P2 (Post-Launch)** | `v1.30.0` |
| **WebAuthn / Passkeys Production Rollout** | Phase 2.6 | Contract Defined | **P2 (Post-Launch)** | `v1.30.0` |
| **Real-Time Support WebSockets** | Phase 5.2 | Backlog | **P3 (Future)** | `v1.31.0` |
| **MT940 Bank Statement Auto-Reconciliation** | Phase 3.5 | Research | **P3 (Future)** | `v1.31.0` |
| **VPS Staging Infrastructure** | Staging | Decommissioned | **DEPRECATED** | Retired |

---

## 5. MASTER RULES 17 & 18 COMPLIANCE DECLARATION

- **Rule 17 (Living Documentation Integrity):**
  This audit document establishes the definitive, unified truth for all EDCLIPSE systems across codebase, database models, infrastructure components, and roadmap priorities.
- **Rule 18 (Founder Authorization Gate):**
  - Staging decommissioning was executed strictly under Founder Directive 79 authorization.
  - Production code remains on `v1.28.1` (`057a296`).
  - The restored private access implementation resides on dedicated branch `feat/restore-private-academy-access` awaiting Founder review and merge authorization.
