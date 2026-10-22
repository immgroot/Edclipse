# EDCLIPSE — PHASE 2.8 BATCH 4 DESIGN SPECIFICATION
## Student Account, Security, Digital Wallet, Loyalty & Support Systems (Stage 1 Design Exploration)

**Document Type:** Formal UI/UX Design Contract & Visual Architecture  
**Authorizing Milestone:** Phase 2.8 Batch 4 (Stage 1)  
**Governance:** Mandatory Invariant Rules 17 & 18  
**Design System:** Sovereign Amethyst & Horizon E Canonical Brand  
**Active Working Branch:** `feat/ui-phase-2-8-batch-4-account-wallet-rewards`  
**Prototype Studio Path:** `prototypes/phase-2-8-batch-4/index.html`  
**Screenshot Proofs Directory:** `prototypes/phase-2-8-batch-4/screenshots/`  

---

## 1. Executive Summary & Mission

Phase 2.8 Batch 4 extends the Antigravity Sovereign Amethyst UI/UX redesign into the personal student management, financial, security, and governance surfaces of the platform:
1. **Student Account & Profile Workstream (`/account`)**: Comprehensive profile overview, identity badge, institutional billing residency tag (`PK`, `IN`, `GLOBAL`), wallet currency indicator, active 30-day membership allowance status card with renewal countdown, inline name edit modal, and enrolled courses progress summary with direct continue-learning player jumps.
2. **Account Security & Device Sessions Workstream (`/account/security`)**: Active device sessions inventory with browser, OS, masked IP, approximate geolocation, and current-device badge (`GET /api/auth/sessions`), remote session termination modal (`DELETE /api/auth/sessions`), trusted devices management (`GET /api/auth/trusted-devices`), password change modal with Step-Up MFA TOTP verification (`POST /api/auth/change-password`), and two-factor authentication management.
3. **Digital Wallet & Transaction Ledger Workstream (`/wallet`)**: Authoritative digital wallet balance, permanent student residency-locked currency (PKR ₨, INR ₹, USD $), top-up modal (`POST /api/wallet/topup`) supporting SafePay, NowPayments crypto, and manual bank transfer, pending top-up banner with cancellation modal (`POST /api/wallet/topup/cancel`), and an audit-grade transaction history ledger with proof-of-payment receipt viewer (`GET /api/orders/[id]/receipt`).
4. **Rewards, Loyalty & Referrals Hub Workstream (`/rewards`)**: Loyalty points balance (`GET /api/loyalty`), ambassador earning guide, personal referral code and link with 1-click copy, student privacy-masked referrals table, rewards redemption modal (`POST /api/loyalty/redeem`), and points ledger.
5. **Support Desk Workstream (`/support`)**: Engineering support overview, single unresolved ticket invariant alert, filterable ticket list, and live threaded reply view with staff badges and screenshot attachments (`GET/POST /api/support/[id]`).
6. **Legal & Help Center Workstream (`/faq`, `/contact`, `/terms`, `/privacy`, `/copyright`)**: Searchable FAQ accordion, 24-hour rate-limited inquiry form with Discord bridge, and structured legal policy repositories featuring Sovereign Amethyst typography and highlight callouts.

---

## 2. Inviolable Architectural & Financial Invariants

### A. Mandatory Student Billing Residency (Zero Currency Switching)
- **Mandate**: Students **must not** manually select or toggle payment currencies in the UI.
- **Rule**: A student's verified geographical residency permanently locks their wallet and checkout currency:
  - **Pakistan Profile**: `PKR (₨)`
  - **India Profile**: `INR (₹)`
  - **Global / International Profile**: `USD ($)`
- **UI Implementation**: Prominently displayed as an immutable institutional badge in the Account Hero and Digital Wallet:  
  `📍 Verified Student Billing Residency: Pakistan (PKR ₨) — Manual currency switching is disabled per Edclipse Financial Architecture.`
- **Exchange Rates & Pricing**: Admin-controlled exchange rates and tier pricing matrices remain server-authoritative.

### B. Membership Entitlement Invariants (DEC-026 through DEC-030)
- **DEC-026 (Manual Renewal)**: 30-day memberships require explicit manual renewal. No silent recurring billing.
- **DEC-027 (Non-Rollover Credits)**: Monthly allowance credits refresh every 30 days; unused credits do not roll over or accumulate.
- **DEC-028 (Course Access Duration)**: Each redeemed course credit grants 30 days of streaming, independent of underlying subscription expiration.
- **DEC-030 (Catalog Allowance Limits)**: Tier allowances: Starter 1/1, Core 2/1, Plus 5/3, Elite 8/5.

### C. Single-Device Concurrency & Anti-Piracy Security
- **Single-Device Invariant**: Students are permitted one active concurrent playback session. Simultaneous sessions on separate devices are automatically suspended.
- **Dynamic Forensic Watermark**: Floating semi-transparent anti-piracy watermark renders student email, ID, and masked IP address during playback.

---

## 3. Screen Inventory & Component Specifications

| Screen / Route | View Key in Studio | Core UI Primitives & Interactions | Verification Viewports |
| :--- | :--- | :--- | :--- |
| **Student Account** (`/account`) | `account` | Identity hero with initials avatar, status chip (`ACTIVE`), residency badge (`PK`), 30-day allowance meter card, quick metric tiles, enrolled course progress cards with continue CTAs. | 1920px, 1440px, 768px, 375px |
| **Account Security** (`/account/security`) | `security` | Security shield header, 2FA status, password hygiene score, active sessions inventory with masked IP and location, sign-out remote session action, trusted devices list. | 1440px, 768px, 320px |
| **Digital Wallet** (`/wallet`) | `wallet` | Cash balance hero, residency-lock badge, pending top-up banner (`UNDER_REVIEW`), top-up CTA, transaction ledger table with credit/debit pills and receipt links. | 1920px, 1440px, 768px, 375px, 320px |
| **Rewards & Referrals** (`/rewards`) | `rewards` | Points balance card (450 Pts), 1-click referral link copy with toast notification, rewards redemption catalog (Course credit, Pro extension), privacy-masked referrals table. | 1440px, 375px |
| **Support Desk** (`/support`) | `support` | Header with metrics, single unresolved ticket notice, ticket list with status pills, full message thread with student vs staff bubbles, reply composer with file upload. | 1440px, 768px, 375px |
| **FAQ & Contact** (`/faq`, `/contact`) | `faq-contact` | Instant search input, category filter pills (Billing, Membership, Security, Video), accordion Q&A, 24-hour cooldown contact form, Discord community bridge card. | 1440px |
| **Legal Documentation** (`/terms`, etc.) | `legal` | Sub-tab switcher (Terms of Service, Privacy Policy, Copyright & Anti-Piracy), structured legal sections 01-04, callout alert containers. | 1440px |
| **Design Specs & Matrix** | `specs` | Palette token swatches (Amethyst 50-950, Canvas, Surface), contract audit table with 16 classified endpoints. | 1440px |

---

## 4. Prototype-to-Production Contract Classification Matrix

Every user interaction in the Batch 4 design studio has been audited against production API routes, Prisma schemas, and database constraints:

| Surface / Feature | Production Endpoint | HTTP Method | Contract Classification | Technical Notes & Schema Backing |
| :--- | :--- | :--- | :--- | :--- |
| **Student Profile & Allowance** | `/api/auth/me` | `GET` | **Existing Functionality** | Authoritative user record with `walletBalanceMinor`, `walletCurrency`, `pricingRegion`, `membership`, `allowance`. |
| **Inline Name Edit** | `/api/auth/me` | `PATCH` | **Presentation Simulation** | Simulated in prototype. Production endpoint currently only implements `GET`. |
| **Active Sessions Inventory** | `/api/auth/sessions` | `GET` | **Existing Functionality** | Fully backed by `UserSession` table with geo-IP formatting and IP masking (`182.185.xxx.xxx`). |
| **Remote Session Revocation** | `/api/auth/sessions` | `DELETE` | **Existing Functionality** | Accepts `sessionId` via query param or body; atomically revokes server session. |
| **Sign Out Everywhere** | `/api/auth/sessions/sign-out-everywhere` | `POST` | **Existing Functionality** | Revokes all active sessions for the user and clears cookie. |
| **Password Change + MFA** | `/api/auth/change-password` | `POST` | **Existing Functionality** | Validates `currentPassword`, hashes with Argon2id, requires TOTP if MFA is enabled. |
| **Digital Wallet Balance** | `/api/wallet` | `GET` | **Existing Functionality** | Returns `balanceMinor`, `currency`, `eras`, `transactions`, and `pendingTopup`. |
| **Wallet Top-Up Creation** | `/api/wallet/topup` | `POST` | **Existing Functionality** | Validates regional limits (PKR: ₨500-200k, INR: ₹200-100k, USD: $5-1k) and enforces single active top-up invariant. |
| **Cancel Pending Top-Up** | `/api/wallet/topup/cancel` | `POST` | **Existing Functionality** | Atomically cancels pending `Order` and `PaymentAttempt` with row-level locks. |
| **Bank Receipt Serving** | `/api/orders/[id]/receipt` | `GET` | **Existing Functionality** | Streams binary proof-of-payment to owning student or authorized staff with permission checks. |
| **Loyalty Hub & Referrals** | `/api/loyalty` | `GET` | **Existing Functionality** | Returns `loyaltyPoints`, `referralCode`, `referralLink`, `stats`, and `rewards` catalog. |
| **Redeem Loyalty Points** | `/api/loyalty/redeem` | `POST` | **Existing Functionality** | Verifies `costPoints`, executes atomic balance deduction, and creates `RewardRedemption`. |
| **Support Desk Ticket List** | `/api/support` | `GET` | **Existing Functionality** | Returns student conversations, `hasActiveTicket` flag, and unresolved status. |
| **Create Support Ticket** | `/api/support` | `POST` | **Existing Functionality** | Enforces single unresolved ticket invariant; sends email notification to support desk. |
| **Support Thread & Reply** | `/api/support/[id]` | `GET`, `POST` | **Existing Functionality** | Streams message history and attachments; updates read timestamps and ticket status. |
| **Searchable FAQs** | `/api/faq` | `GET` | **Existing Functionality** | Supports `?category=` and `?search=` filters; auto-seeds default questions if table is empty. |
| **Contact Inquiry** | `/api/contact` | `GET`, `POST` | **Existing Functionality** | Enforces strict 24-hour cooldown per user or IP; logs to `ContactSubmission` table. |

---

## 5. Visual Proofs Registry (32 Captured Proofs)

All 32 high-resolution visual proofs were captured via Playwright with 2x retina scale factor into `prototypes/phase-2-8-batch-4/screenshots/` and synchronized to the conversation artifacts directory:

```
01-batch-4-account-profile-dark-1440px.png        (Account Profile Overview - Dark)
02-batch-4-account-profile-light-1440px.png       (Account Profile Overview - Light)
03-batch-4-security-sessions-dark-1440px.png      (Security & Active Sessions - Dark)
04-batch-4-security-sessions-light-1440px.png     (Security & Active Sessions - Light)
05-batch-4-wallet-ledger-pkr-dark-1440px.png      (Wallet & Ledger PKR - Dark)
06-batch-4-wallet-ledger-pkr-light-1440px.png     (Wallet & Ledger PKR - Light)
07-batch-4-wallet-inr-regional-dark-1440px.png    (Wallet Regional INR - Dark)
08-batch-4-wallet-usd-regional-dark-1440px.png    (Wallet Regional USD - Dark)
09-batch-4-rewards-referrals-dark-1440px.png      (Rewards & Referral Hub - Dark)
10-batch-4-rewards-referrals-light-1440px.png     (Rewards & Referral Hub - Light)
11-batch-4-support-desk-thread-dark-1440px.png    (Support Desk & Thread - Dark)
12-batch-4-support-desk-thread-light-1440px.png   (Support Desk & Thread - Light)
13-batch-4-faq-contact-dark-1440px.png            (FAQ & Contact Form - Dark)
14-batch-4-faq-contact-light-1440px.png           (FAQ & Contact Form - Light)
15-batch-4-legal-terms-dark-1440px.png            (Terms of Service - Dark)
16-batch-4-legal-copyright-dark-1440px.png        (Copyright & Anti-Piracy - Dark)
17-batch-4-design-specs-matrix-dark-1440px.png    (Design Specs & Contract Matrix)
18-batch-4-modal-topup-safepay-dark-1440px.png    (Wallet Top-Up Modal - Dark)
19-batch-4-modal-change-password-mfa-dark-1440px.png (Password Change Modal - Dark)
20-batch-4-modal-view-receipt-dark-1440px.png     (Receipt Viewer Modal - Dark)
21-batch-4-modal-create-ticket-dark-1440px.png    (Create Ticket Modal - Dark)
22-batch-4-tablet-768px-account-dark.png          (Tablet 768px: Account Profile)
23-batch-4-tablet-768px-wallet-dark.png           (Tablet 768px: Digital Wallet)
24-batch-4-tablet-768px-support-dark.png          (Tablet 768px: Support Desk)
25-batch-4-mobile-375px-account-dark.png          (Mobile 375px: Account Profile)
26-batch-4-mobile-375px-wallet-dark.png           (Mobile 375px: Digital Wallet)
27-batch-4-mobile-375px-rewards-light.png         (Mobile 375px: Rewards Hub Light)
28-batch-4-mobile-375px-support-dark.png          (Mobile 375px: Support Desk)
29-batch-4-mobile-320px-security-dark.png         (Mobile Narrow 320px: Security)
30-batch-4-mobile-320px-wallet-dark.png           (Mobile Narrow 320px: Wallet)
31-batch-4-wide-1920px-wallet-dark.png            (Ultra-Wide 1920px: Wallet)
32-batch-4-wide-1920px-account-dark.png           (Ultra-Wide 1920px: Account Profile)
```

---

## 6. Dual-Track Governance & Rule 18 Safety

1. **Dual-Track Isolation**: The separate Codex directory `E:\AI Ideas\Edclipse-Codex-UI` was strictly untouched (0 reads, 0 writes).
2. **Rule 18 Physical Release Gates (Founder Gated)**:
   - **Gate 1 (VPS Production Deployment)**: `BLOCKED / OPEN` (Zero mutations to `169.58.74.10`).
   - **Gate 2 (Production Database Migrations)**: `BLOCKED / OPEN` (Zero production DDL operations).
   - **Gate 3 (Production Branch Fast-Forward/Merge)**: `BLOCKED / OPEN` (Working isolated on `feat/ui-phase-2-8-batch-4-account-wallet-rewards`).
   - **Gate 4 (Windows Native Installer Distribution)**: `BLOCKED / OPEN` (Zero distribution builds).
3. **Stage 1 Boundary Enforcement**: Zero production routes or schemas were altered. Work is strictly confined to the prototype studio, visual captures, contract audit, and Rule 17 documentation.
