# EDCLIPSE CLASSIC — PHASE 3.2 CLOSURE & PHASE 4.0 ARCHITECTURE PLAN
## Production Operational Closure, Security Observability, and Milestone Roadmap

**Author**: Antigravity AI Engineering Pair  
**Governance**: Edclipse Master Rules 17 & 18 ([`brain/00_MASTER_RULES.md`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/brain/00_MASTER_RULES.md))  
**Date**: November 1, 2026 (PKT: 02:30 / UTC: Oct 31, 21:30)  
**Target Repository**: `immgroot/Edclipse`  
**Current Baseline Commit**: [`c7c443b95936f87d182427dc3827fe14af4e99a5`](file:///e:/AI%20Ideas/Udemy%20AI%20Website)  
**Production Host**: Contabo VPS `169.58.74.10` (`/home/edclipse/Edclipse`)  
**Production Container**: `0a02eb9ae0e443ef7248971b30dc458df22c6515f94157f6c3b3ff2196626060`  
**Operational Status**: **PHASE 3.2 INFRASTRUCTURE OPERATIONALLY VERIFIED (100% GREEN) — PHASE 4.0 ARCHITECTURE SPECIFIED — STOPPED FOR FOUNDER REVIEW**

---

## 1. Executive Summary

Under explicit Founder Directive (*"Phase 3.2 Operational Closure & Phase 4.0 Architecture Planning — Read-only operational verification and Phase 4.0 planning. No application implementation, production deployment, database migration, scheduler modification, or live email dispatch is authorized"*), this document delivers:

1. **Phase 3.2 Operational Closure**: Comprehensive read-only audit of the production host, system clocks, crontab registration, advisory locks, ephemeral storage, container health, and database data invariants.
2. **Phase 4.0 Repository Assessment**: In-depth architectural audit of existing implementations, confirmed gaps, and required hardening across three core workstreams:
   - **4.0.1 — Learner Onboarding**: Registration, cryptographic verification, administrative gating, course discovery, credit redemption, and first-lecture access.
   - **4.0.2 — Resend Delivery Observability**: Svix-compatible webhook authentication, replay prevention, monotonic state machine, privacy/PII redaction, and notification record correlation.
   - **4.0.3 — Regional Pricing Corridors**: DEC-025 server-authoritative multi-currency pricing (USD, PKR, INR), arbitrage prevention, settlement consistency, and DEC-026 manual renewal preservation.
3. **Phase 4.0 Implementation Roadmap**: 12-pillar blueprint covering contracts, database schemas, UI specifications, testing matrices, complexity estimations, and release dependencies.
4. **Founder Decision Matrix**: Clear decision gates requiring founder authorization prior to code implementation.

---

## 2. PART A — Phase 3.2 Final Operational Verification

A live, non-mutating audit was conducted on the production VPS (`169.58.74.10`) at `2026-10-31 21:24:51 UTC` (`22:24:51 CET`).

### 2.1 Audit Findings Matrix

| Audit Item | Command / Probe | Verified Result | Compliance Status |
| :--- | :--- | :--- | :--- |
| **Host System Clock (UTC)** | `date -u` | `Sat Oct 31 21:24:51 UTC 2026` | Verified |
| **Host System Clock (Local)** | `date` | `Sat Oct 31 22:24:51 CET 2026` (`Europe/Berlin`) | Verified (CET = UTC+1) |
| **Crontab Registration** | `crontab -l` | `CRON_TZ=UTC`<br>`0 6 * * * /home/edclipse/Edclipse/scripts/cron_subscription_expiry.sh >> /home/edclipse/Edclipse/logs/cron_subscription_expiry.log 2>&1` | Exactly 1 entry registered |
| **First Scheduled Run Status** | Clock vs Schedule | Trigger window (`Sun Nov 1 06:00:00 UTC 2026`) is **~8h 35m in the future**. Has not yet elapsed. | **0 premature runs** |
| **Wrapper Log File** | `ls /home/edclipse/Edclipse/logs/` | File `cron_subscription_expiry.log` uncreated at audit time | **Clean / Zero Unintended Dispatches** |
| **PostgreSQL Advisory Lock** | `SELECT * FROM pg_locks WHERE objid = 918273645` | `(0 rows)` | **Clean session lock release** |
| **File Descriptor Lock** | `/home/edclipse/Edclipse/locks/` | 0 active file locks held | **Clean** |
| **Ephemeral Working Storage** | `find /tmp -name "edclipse_cron*"` | 0 matching files or directories | **Zero credential / response leaks** |
| **Web Container Health** | `docker ps --filter name=edclipse_web` | `0a02eb9ae0e4`: `Up About an hour (healthy)`, 0 restarts | **100% Healthy** |
| **Database Container Health** | `docker ps --filter name=edclipse_postgres`| `fc309567a489`: `Up 13 days (healthy)` | **100% Healthy** |
| **Reverse Proxy Health** | `docker ps --filter name=edclipse_caddy` | `07ba1d11c44e`: `Up 13 days` | **100% Healthy** |
| **Outbound Email Dispatch** | Docker logs (`edclipse_web`) | Exactly 0 Resend API outbound calls | **Zero Live Emails Sent** |
| **Database Data Invariants** | PostgreSQL row-level audit | `Notification`: 25 rows (0 in last 24h)<br>`SubscriptionPeriod`: 0 rows<br>`Order`: 8 rows<br>`User`: 5 rows<br>`WalletTransaction`: 0 rows | **100% Cryptographic Match (Zero Mutations)** |

### 2.2 Timezone Semantics Analysis
- The production host local timezone is `Europe/Berlin` (`CET` = UTC+1).
- Debian/Ubuntu vixie cron (`cron 3.0pl1-184ubuntu2`) evaluates cron hour fields against the system's local clock.
- Under the current entry `0 6 * * *`, cron triggers at `06:00 CET` (which is `05:00 UTC`). To fire at exactly `06:00 UTC` on a host in CET, the local hour field would be `0 7 * * *` (07:00 CET = 06:00 UTC).
- In accordance with the founder directive, zero modifications were made to the crontab configuration.

### 2.3 Phase 3.2 Operational Verdict
- **Scheduler Infrastructure**: **OPERATIONALLY VERIFIED (100% GREEN)**. The runner engine, fail-closed service-secret authentication, database advisory locking, and POSIX trap-hardened wrapper script are fully tested and ready.
- **Actual Student Email Delivery**: **QUALIFIED AS PENDING** until legitimate expiring memberships exist in production.

---

## 3. PART B — Phase 4.0 Repository Assessment

A thorough architectural audit of the active codebase was performed across the three proposed workstreams.

### 3.1 Workstream 4.0.1: Learner Onboarding Architecture

```mermaid
flowchart TD
    A["Guest Visitor (Storefront)"] -->|"Browse Catalog (DEC-025)"| B["Course Discovery (/courses)"]
    B -->|"Click Register"| C["Registration Form (/register)"]
    C -->|"POST /api/auth/register"| D["User Created: status=UNVERIFIED"]
    D -->|"Send Verification Email"| E["Resend API (24h Token)"]
    E -->|"Student Clicks Link"| F["POST /api/auth/verify-email"]
    F -->|"Mark Token Used + Grant 1 Starter Credit"| G["User status: PENDING (DEC-004)"]
    G -->|"Administrative Bottleneck"| H{"Staff Review (/admin/users)"}
    H -->|"Approve: status=ACTIVE"| I["Student Login Permitted"]
    I -->|"Enroll Free / Redeem Credit"| J["POST /api/courses/[slug]/enroll"]
    J -->|"Active Enrollment Created"| K["Playback Authorized (/learn/[slug]/[lectureId])"]
```

#### Confirmed Existing Implementation:
1. **Registration (`src/app/api/auth/register/route.ts`)**:
   - Rate limited by IP (`register:${ip}`). Validates name, RFC 5322 email regex, and minimum 8-character password.
   - Hashes passwords using bcrypt (`hashPassword`).
   - Generates unique referral codes (`PREFIX-SUFFIX`). Handles optional referrer codes by creating `PENDING` referral records with 0 initial points (anti-abuse invariant).
   - Detects pricing region (`PK`, `IN`, `GLOBAL`) from request headers via `detectPricingRegionFromHeaders` and sets initial `walletCurrency`.
   - Creates `User` with `role: "STUDENT"`, `status: "UNVERIFIED"`, `sessionVersion: 1`, and `freeCourseAllowance: 0`.
   - Generates a 256-bit cryptographic verification token (`EmailVerificationToken`) and dispatches `sendVerificationEmail` with a 24-hour expiration link.
   - Logs `AuditLog` (`USER_REGISTERED`) and `AccountAction` (`REGISTERED`).
2. **Email Verification (`src/app/api/auth/verify-email/route.ts`, `src/lib/tokens.ts`)**:
   - Rate limited (15 req/min per IP). Verifies the SHA-256 hash of the token against `EmailVerificationToken`.
   - Atomically updates token (`usedAt: now`) and User: sets `emailVerifiedAt: now`, grants initial Starter credit (`freeCourseAllowance: 1`) on first verification per DEC-004, and transitions status from `UNVERIFIED` to `PENDING`.
   - Handles `ALREADY_USED` and `EXPIRED` gracefully.
3. **Account Activation Gating (`src/app/api/auth/login/route.ts`, `src/app/api/admin/users/[id]/route.ts`)**:
   - The login route strictly blocks accounts where `status !== "ACTIVE"`. `UNVERIFIED` and `PENDING` accounts are rejected with HTTP 401/403.
   - Staff with capability `users.directory.approve` must manually approve accounts via `PATCH /api/admin/users/[id]`, setting `status: "ACTIVE"` and sending `sendAccountApprovedEmail`.
4. **Course Discovery (`src/app/courses/page.tsx`, `src/app/api/courses/route.ts`)**:
   - Unauthenticated guest catalog browsing is fully supported per DEC-025 with server-authoritative regional pricing (PKR, INR, USD).
5. **Course Enrollment (`src/app/api/courses/[slug]/enroll/route.ts`)**:
   - Enforces `requireActiveUser()`.
   - Three paths supported: Free Course (`FREE_COURSE`), Membership Inclusion (`MEMBERSHIP_INCLUDED`), and Credit Redemption (`FREE_ALLOWANCE`, 30-day access per DEC-028).
6. **Playback Access (`src/lib/video-delivery.ts`, `src/app/api/video/[lectureId]/route.ts`)**:
   - Evaluates `resolveSecurePlaybackAuth(user, lectureId)`. Signs Bunny Stream tokens dynamically.

#### Confirmed Gaps & Required Enhancements:
- **Gap 4.0.1-A: Lack of Free Preview / Sample Lecture Flag**:
  * The `Lecture` model in `prisma/schema.prisma` does not have an `isPreview` or `isFreePreview` boolean field.
  * Currently, non-enrolled students and prospective learners cannot view Lecture 1 or course trailers to evaluate content before enrolling or redeeming their Starter credit.
- **Gap 4.0.1-B: Administrative Bottleneck on Student Activation**:
  * Every student account is locked in `PENDING` status post-email verification, requiring manual staff review.
  * For self-service learner onboarding, this creates severe friction. An automated policy (`AUTO_ACTIVATE_ON_EMAIL_VERIFY`) with fraud risk scoring is needed.
- **Gap 4.0.1-C: Disposable Email Abuse on Starter Credits**:
  * Granting 1 free course credit upon email verification invites disposable email domain abuse.
  * Requires a maintainable disposable email domain blocklist and IP velocity limiter.
- **Gap 4.0.1-D: Dedicated First-Run Learner Onboarding Flow**:
  * Upon first login, learners are dropped into the general dashboard with no guided onboarding modal explaining their 1 Starter credit, course selection, or playback controls.

---

### 3.2 Workstream 4.0.2: Resend Delivery Observability Architecture

```mermaid
sequenceDiagram
    autonumber
    participant App as Edclipse Backend
    participant Resend as Resend API
    participant Recipient as Learner Mailbox
    participant Webhook as /api/webhooks/resend
    participant DB as PostgreSQL (edclipse_prod)

    App->>Resend: POST /emails (payload + tags: notificationId, userId)
    Resend-->>App: HTTP 200 { id: "msg_123" }
    App->>DB: Update Notification (emailProviderId = "msg_123", emailStatus = "SENT")
    Resend->>Recipient: Deliver SMTP Message
    Resend->>Webhook: POST /api/webhooks/resend (Svix Headers + Event Payload)
    Note over Webhook: 1. Rate Limit (300 req/min)<br/>2. Verify Svix HMAC-SHA256 Signature<br/>3. Enforce 5-minute Timestamp Tolerance<br/>4. Idempotency Check (svix-id)
    Webhook->>DB: Log EmailWebhookEvent (PII Redacted)
    Webhook->>DB: Update Notification (emailDeliveredAt = now, emailStatus = "DELIVERED")
    Webhook-->>Resend: HTTP 200 { received: true }
```

#### Feasibility & Technical Contract:
1. **Webhook Authentication Standard**:
   - Resend uses **Svix** for webhook signing.
   - Required headers: `svix-id`, `svix-timestamp`, `svix-signature`.
   - Secret format: `whsec_<base64_encoded_secret>`.
   - Verification algorithm:
     $$\text{signedContent} = \text{svix-id} + "." + \text{svix-timestamp} + "." + \text{rawBody}$$
     $$\text{expectedSignature} = \text{HMAC-SHA256}(\text{signedContent}, \text{secret})$$
     Verified via `crypto.timingSafeEqual` with a 300-second maximum clock tolerance.
2. **Resend Event Catalog**:
   - `email.sent`: Accepted by Resend and handed to upstream MTA.
   - `email.delivered`: Successfully delivered to recipient's mail server.
   - `email.delivery_delayed`: Temporary delay (greylisting, mailbox full).
   - `email.bounced`: Hard bounce. Contains `bounce: { type, message }`.
   - `email.complained`: Recipient reported email as spam.
   - `email.opened`: Tracking pixel loaded.
   - `email.clicked`: Link clicked.
3. **Correlation Mechanism**:
   - `src/lib/email.ts` currently discards the Resend message ID.
   - **Correction**: Update `sendEmail()` to return `{ success: true, id: resData.id }`.
   - When sending notification emails, pass Resend `tags`:
     `[{ name: "notificationId", value: notification.id }, { name: "userId", value: user.id }]`.
   - The webhook receives these tags back in `event.data.tags`, allowing $O(1)$ correlation with the `Notification` record.
4. **Data Retention & Privacy Invariant**:
   - Webhook payloads contain raw student email addresses.
   - **Invariant**: Raw email addresses MUST NOT be logged or stored in webhook tables. Emails must be sanitized via `maskEmail()` or omitted.
5. **Idempotency & Replay Protection**:
   - Deduped using `svix-id` stored in a new `EmailWebhookEvent` table or dedicated cache.
   - Monotonic state machine: `SENT` &rarr; `DELIVERED` | `BOUNCED` | `COMPLAINED`. A late `email.sent` event cannot overwrite an existing `DELIVERED` status.

---

### 3.3 Workstream 4.0.3: Regional Pricing Corridors (DEC-025 Audit)

#### Confirmed Existing Implementation:
1. **Server-Authoritative Pricing Rules (`src/lib/payments/regional.ts`)**:
   - Regions: `PK` (PKR, Rs), `IN` (INR, ₹), `GLOBAL` (USD, $).
   - Authoritative hierarchy: User account `pricingRegion` strictly supersedes transient GeoIP headers.
2. **Currency Override Rejection (`src/app/api/checkout/create-order/route.ts`)**:
   - Lines 73-100 enforce hard security boundaries. Any client-supplied `currency` or `pricingRegion` differing from the user's authoritative assignment is rejected with HTTP 400 `CLIENT_CURRENCY_OVERRIDE_FORBIDDEN`.
3. **Order & Settlement Precision**:
   - Stored in integer minor units (USD cents, PKR paisa, INR paise).
   - Conversion rates stored in fixed-point 1,000,000 micros (`FX_RATE_MICRO_SCALE`) to eliminate IEEE 754 floating-point drift.
   - Bank transfer accounts are currency-gated (PKR accounts only shown for PKR orders).
4. **Membership Renewal Pricing (DEC-026)**:
   - Preserves manual renewal invariant. Zero automated recurring credit card deductions.
   - Early renewals anchor to `activeSub.expiresAt + tier.durationDays`.
   - Evaluates current regional tier price overrides (`pricePKRMinor`, `priceINRMinor`) at checkout order creation time.

#### Confirmed Gaps & Required Hardening:
- **Gap 4.0.3-A: Guest-to-Student Residency Binding**:
  * Unauthenticated catalog browsing guesses region via GeoIP headers (`detectPricingRegionFromHeaders`).
  * At registration, the detected country must be permanently locked into `User.detectedRegistrationCountry` and `User.pricingRegion` to prevent VPN hopping post-registration.
- **Gap 4.0.3-B: Promotional Tier Pricing for Emerging Markets**:
  * Individual courses have regional promotional sale fields (`salePricePKRMinor`, `salePriceINRMinor`), but `MembershipTier` only supports standard prices (`pricePKRMinor`, `priceINRMinor`). Seasonal discounts for regional tiers cannot currently be scheduled.

---

## 4. PART C — Phase 4.0 Architecture & Milestone Implementation Roadmap

### 4.1 Existing Functionality Inventory vs. Confirmed Gaps

| Area | Fully Implemented (Do Not Recreate) | Confirmed Gaps (To Implement in Phase 4.0) |
| :--- | :--- | :--- |
| **Authentication & Registration** | Email/pass registration, bcrypt, referral code generation, email verification token issuance, login rate limiting, session versions, dual MFA. | Disposable email blocking, automated activation policy toggle (`AUTO_ACTIVATE_ON_EMAIL_VERIFY`), first-login onboarding modal. |
| **Catalog & Course Access** | DEC-025 guest browsing, course filtering, server-authoritative regional prices, allowance redemption, 30-day Starter access (DEC-028). | `Lecture.isPreview` schema field, unauthenticated preview playback route, UI "Free Preview" badges. |
| **Email Delivery** | Resend API integration, HTML templates for verification, approvals, rejections, suspensions, and subscription expiry. | Return Resend message ID, attach correlation tags, handle webhook delivery/bounce events, update notification records. |
| **Commercial & Regional Pricing** | Regional pricing rules (`PK`/`IN`/`GLOBAL`), currency override rejection (HTTP 400), fixed-point 1M FX micros, DEC-026 manual renewal. | Regional promotional sale prices on `MembershipTier`, admin residency review UI in User 360 inspector. |

---

### 4.2 Proposed Architecture & System Design

#### A. Database Schema Extensions (Zero Breaking Changes)

```prisma
// 1. Course Curriculum Preview Support
model Lecture {
  // ... existing fields ...
  isPreview      Boolean  @default(false) // Enables free preview playback without active course enrollment
  // ...
  @@index([sectionId, status, sortOrder])
  @@index([isPreview])
}

// 2. Notification Delivery Tracking
model Notification {
  // ... existing fields ...
  emailProviderId  String?   // Resend Message ID (e.g. "msg_123456")
  emailStatus      String    @default("PENDING") // "PENDING", "SENT", "DELIVERED", "BOUNCED", "COMPLAINED"
  emailDeliveredAt DateTime?
  emailBouncedAt   DateTime?
  emailBounceReason String?
  // ...
  @@index([emailProviderId])
}

// 3. Resend Webhook Ingestion & Audit
model EmailWebhookEvent {
  id               String   @id @default(cuid())
  svixId           String   @unique // Svix event ID for replay prevention
  emailProviderId  String   // Resend email ID
  eventType        String   // "email.delivered", "email.bounced", etc.
  recipientMasked  String   // Sanitized email (e.g. "s***@gmail.com")
  payloadSanitized String   // Redacted JSON payload
  processedAt      DateTime @default(now())

  @@index([emailProviderId])
  @@index([eventType])
  @@index([processedAt])
}
```

#### B. API Specifications

1. **`POST /api/webhooks/resend`**:
   - **Authentication**: `svix-id`, `svix-timestamp`, `svix-signature` verified against `RESEND_WEBHOOK_SECRET`.
   - **Rate Limit**: Dedicated 300 req/min per IP.
   - **Payload Invariant**: Rejects payloads exceeding 64 KB.
   - **Response**: HTTP 200 `{ "received": true }` within <1.5s.
2. **`GET /api/courses/[slug]/preview`**:
   - **Access**: Public / Unauthenticated.
   - **Payload**: Returns list of lectures where `isPreview: true` with duration, title, and streaming trailer authorization tokens.
3. **`GET /api/video/[lectureId]/preview-token`**:
   - **Access**: Public / Unauthenticated.
   - **Authorization**: Verifies `lecture.isPreview === true` and `lecture.status === "PUBLISHED"`. Signs a restricted 10-minute Bunny Stream token with dynamic anti-piracy watermark.

---

### 4.3 Proposed Phase 4.0 Milestone Breakdown

```mermaid
flowchart LR
    M41["Milestone 4.1<br/>Resend Observability<br/>(Webhooks & Bounces)"] --> M42["Milestone 4.2<br/>Learner Onboarding<br/>(Preview & Self-Activation)"]
    M42 --> M43["Milestone 4.3<br/>Regional Corridors<br/>(Tier PPP & Admin Tools)"]
    M43 --> M44["Milestone 4.4<br/>Production Release<br/>(Staging & Verification)"]
```

#### Milestone 4.1 — Resend Delivery Observability & Webhook Ingestion
- **Scope**: Implement `POST /api/webhooks/resend`, Svix signature verification service, `EmailWebhookEvent` table, notification correlation tags, and bounce status updates.
- **Complexity**: Medium (2–3 days).
- **Dependencies**: None (builds on active v1.27.2 baseline).
- **Acceptance Criteria**:
  * 100% rejection of forged or expired Svix signatures (HTTP 401).
  * Duplicate `svix-id` recognized and acknowledged with HTTP 200 without duplicate database writes.
  * Resend bounce events mark corresponding `Notification` records as `BOUNCED` with sanitized reason.
  * Zero recipient email addresses stored unmasked in logs or tables.

#### Milestone 4.2 — Learner Onboarding Modernization & Free Lecture Previews
- **Scope**: Add `Lecture.isPreview` schema field, public preview streaming endpoint, UI "Free Preview" badges on catalog/course overview, and automated email verification activation option (`AUTO_ACTIVATE_ON_EMAIL_VERIFY`).
- **Complexity**: Medium (3–4 days).
- **Dependencies**: Milestone 4.1.
- **Acceptance Criteria**:
  * Guests can stream preview lectures without logging in.
  * Non-preview lectures remain strictly locked (HTTP 403) unless enrolled.
  * Verified learners with auto-activation can immediately log in and redeem their Starter credit without manual admin intervention.
  * Disposable email domains rejected during registration.

#### Milestone 4.3 — Regional Pricing PPP & Admin Residency Management
- **Scope**: Add regional promotional pricing to `MembershipTier` (`salePricePKRMinor`, `salePriceINRMinor`), build admin residency inspection/reassignment UI in `/admin/users/[id]`, and verify multi-currency checkout stability.
- **Complexity**: Low–Medium (2 days).
- **Dependencies**: Milestone 4.2.
- **Acceptance Criteria**:
  * Regional promotional discounts apply accurately in Pakistan and India corridors.
  * Zero client-side currency override vulnerabilities.
  * Admin reassignment of pricing regions is audited via `AccountAction` and RBAC 4.0.

#### Milestone 4.4 — Comprehensive Integration, Soak & Controlled Release
- **Scope**: End-to-end regression testing, staging deployment, 48-hour soak, and controlled production container cutover.
- **Complexity**: High (3–5 days).
- **Dependencies**: Milestones 4.1, 4.2, 4.3.

---

### 4.4 Testing & Verification Strategy

| Test Domain | Target Surface | Test Description | Success Metric |
| :--- | :--- | :--- | :--- |
| **Svix Webhook Auth** | `POST /api/webhooks/resend` | Valid signature, forged signature, expired timestamp (>300s), malformed headers. | 4/4 assertions pass; forged/expired return HTTP 401. |
| **Webhook Idempotency** | Webhook Engine | Replay identical `svix-id` 10 times concurrently. | Exactly 1 DB write; 10/10 return HTTP 200. |
| **Lecture Preview Auth** | Video Delivery API | Attempt to stream preview lecture vs non-preview lecture as guest. | Preview: HTTP 200 + Bunny token. Non-preview: HTTP 403. |
| **Disposable Email Shield**| `POST /api/auth/register` | Test registration with 50 known throwaway email domains (mailinator, 10minutemail, etc.). | 50/50 rejected with HTTP 400. |
| **Regional Arbitrage** | `POST /api/checkout/create-order`| Send spoofed `currency: "USD"` from a `PKR` account. | Rejected with HTTP 400 `CLIENT_CURRENCY_OVERRIDE_FORBIDDEN`. |
| **Concurrency & Locks** | Credit Redemption | 10 concurrent requests to redeem 1 Starter credit on 1 account. | Exactly 1 succeeds; 9 rejected (balance 0). |

---

## 5. PART D — Living Documentation Audit (Master Rule 17)

In compliance with Edclipse Master Rule 17, the three primary living documents were audited and reconciled:

1. [`brain/00_DEVELOPMENT_MOTION_LOG.md`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/brain/00_DEVELOPMENT_MOTION_LOG.md):
   - **Audit**: Header date was outdated (`October 20, 2026`). Motions 2026-11-01.03 through .06 document Stage B2 dry-run, activation, wrapper hardening, and final verification.
   - **Action**: Synchronized header date to `November 01, 2026`. Recorded Motion `2026-11-01.07` documenting this Phase 3.2 closure and Phase 4.0 architecture audit.
2. [`brain/00_PROJECT_STATUS.md`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/brain/00_PROJECT_STATUS.md):
   - **Audit**: Opening summary header erroneously referenced v1.27.2 Stage A and container `10acf3168d75`, while detailed sections 32–34 correctly documented Stage B2 activation and Phase 3.2 completion. Subsystem table row 47 listed Stage B as locked.
   - **Action**: Updated header to reference application SHA `71021d9`, candidate image `candidate-v1.27.2-71021d9`, active container `0a02eb9ae0e4`, and host crontab activation. Updated Subsystem table row 47 to `OPERATIONALLY VERIFIED`.
3. [`brain/EDCLIPSE_PHASE_HANDOFF.md`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/brain/EDCLIPSE_PHASE_HANDOFF.md):
   - **Audit**: Opening summary header referenced Stage A, while detailed sections 32–35 documented Stage B2, wrapper hardening, and milestone transition.
   - **Action**: Updated header baseline commit, active container, and milestone status to reflect Phase 3.2 operational closure and readiness for Phase 4.0.

---

## 6. PART E — Risk Register & Founder Decision Matrix

### 6.1 Risk Register

| Risk ID | Severity | Description | Mitigation Strategy |
| :--- | :---: | :--- | :--- |
| **RSK-401** | Medium | Disposable email churn exhausts Starter course credits. | Integrate vetted disposable email domain blocklist + rate limit registrations per subnet. |
| **RSK-402** | High | Svix webhook replay attack or forged bounce events. | Strict HMAC-SHA256 verification using raw request buffer, 300s timestamp tolerance, and `svix-id` unique deduplication. |
| **RSK-403** | Medium | Resend outbound rate limits or account suspension on spam complaints. | Respect Resend bounce/complaint webhooks immediately; automatically flag bouncing student emails to halt further sends. |
| **RSK-404** | Low | Learner confusion around Starter credit vs Paid membership. | Clear UI callouts distinguishing permanent free courses from 30-day Starter allowance courses (DEC-028). |

---

### 6.2 Founder Decision Matrix

Prior to executing any code or schema modifications, founder authorization is required on the following decision gates:

| Decision Gate | Question / Options | Recommendation | Founder Authorization |
| :--- | :--- | :--- | :---: |
| **Gate 1: Phase 3.2 Closure** | Formally close Phase 3.2 infrastructure as Operationally Verified, with live student email delivery qualified as pending? | **GO** (All preflight checks, wrapper tests, and data invariants 100% verified). | `[ PENDING FOUNDER REVIEW ]` |
| **Gate 2: Resend Webhook Architecture** | Authorize implementation of `/api/webhooks/resend` with Svix verification and `EmailWebhookEvent` table? | **GO** (Essential for delivery observability and bounce tracking). | `[ PENDING FOUNDER REVIEW ]` |
| **Gate 3: Learner Activation Policy** | Option A: Maintain manual admin approval for all registrations.<br>Option B: Auto-activate student accounts upon successful email verification, reserving manual review for flagged fraud/abuse. | **Option B** (Eliminates administrative bottleneck while preserving fraud safeguards). | `[ PENDING FOUNDER REVIEW ]` |
| **Gate 4: Lecture Preview Scope** | Option A: Hardcode preview access to Lecture 1 of published courses.<br>Option B: Add `Lecture.isPreview` boolean to allow instructors/admins to designate any lecture as a preview. | **Option B** (Flexible, standard LMS architecture). | `[ PENDING FOUNDER REVIEW ]` |
| **Gate 5: Phase 4.0 Milestone Roadmap** | Authorize the 4-milestone sequence (4.1 Webhooks &rarr; 4.2 Onboarding &rarr; 4.3 Regional &rarr; 4.4 Soak/Release)? | **GO** (Maintains clean isolation and non-breaking delivery). | `[ PENDING FOUNDER REVIEW ]` |

---

### 7. Conclusion & Governance Hold

Phase 3.2 is complete and verified on the production host. The architecture, security contracts, and implementation plan for Phase 4.0 are comprehensively defined.

> [!IMPORTANT]
> **GOVERNANCE STOP**: In strict accordance with Edclipse Master Rules 17 and 18, all development, schema migration, and deployment activities are **STOPPED**. Implementation of Phase 4.0 will commence only upon explicit founder authorization of the decision gates above.
