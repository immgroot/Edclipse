# EDCLIPSE — Master Product Plan & Commercial Architecture

**Document Type:** Authoritative Master Product Specification & Business Rules  
**Date Established:** October 20, 2026  
**Repository:** `immgroot/Edclipse`  
**Author:** Antigravity AI Engineering Pair & Founder  
**Status:** Canonical Source of Truth for Product Decisions  

---

## 1. Executive Summary & Core Product Philosophy

**EDCLIPSE** ("Premium learning. Within reach.") is a private, security-hardened learning platform designed for serious learners, cohorts, and study partners. It couples a modern dark-first design system with an enterprise-grade commercial engine, server-authoritative regional pricing, and multi-rail cross-currency bank settlements.

This document serves as the permanent, single source of truth for platform product rules, commercial tier structures, credit economics, advertising boundaries, and course access mechanics. All technical designs, database schemas, and application implementations must conform strictly to the invariants established here.

---

## 2. Inviolable Credit Economics & Course Access Rules (System 1)

### 2.1 The Fixed One-Credit Invariant
- **Strictly 1 Credit per Course Unlock**: Every course-access credit redemption costs **exactly 1 credit** for 1 eligible course unlock across all tiers.
- **Variable Credit Pricing Prohibited**: The system strictly prohibits variable course credit costs (e.g. charging 2, 3, or 5 credits for premium courses). A course's availability to a tier is governed exclusively by eligibility flags, never by variable credit prices.
- **Manual, Explicit Student Action**: Credit redemption requires an explicit, confirmed manual action by the student. The platform **NEVER** automatically spends, debits, or rolls over credits into course access.
- **Idempotency & Concurrency Defense**: Redemptions execute as atomic, idempotent server-side operations with row-level database locks, preventing double-redemptions or concurrent debit races.

### 2.2 Five Course Access Modes
Every published course on Edclipse operates under one primary access mode, with membership inclusion functioning as an independent rule:

| Access Mode | Student-Facing Catalog Behavior | Credit Deduction | Monetary Checkout |
|:---:|---|:---:|:---:|
| **`FREE`** | Enrolls immediately with zero monetary charge and zero credit deduction. Subject to standard account verification. | 0 Credits | $0.00 / Rs 0 |
| **`PAID`** | Accessible only via direct monetary purchase using assigned regional currency (PKR, INR, USD) or internal wallet balance. | 0 Credits | Regional Catalog Price |
| **`CREDIT_ONLY`** | No direct cash checkout permitted. Accessible exclusively by explicitly redeeming 1 course-access credit. | 1 Credit | Disabled (N/A) |
| **`PAID_OR_CREDITS`** | Flexible access: Learner chooses whether to pay with regional currency/wallet or redeem 1 course-access credit. | 1 Credit (if chosen) | Regional Catalog Price (if chosen) |
| **`MEMBERSHIP_INCLUDED`** *(Independent Rule)* | Qualifying active memberships open the course directly without consuming any credits, even if the course is otherwise `PAID`. | 0 Credits | $0.00 (Included in Plan) |

> [!IMPORTANT]
> A `CREDIT_ONLY` course must **NEVER** be silently treated as a $0 / free course. If a student lacks eligible credits, they cannot access the course; direct cash purchase is disabled.

### 2.3 Strict Ledger Isolation Invariant
The platform maintains three completely independent financial and reward ledgers:
1. **Course-Access Credits**: Issued periodically via Starter cycles or paid tier allowances. Redeemable only for course unlocks. Non-transferable, non-withdrawable, and non-convertible to cash.
2. **Referral / Loyalty Points**: Earned through platform engagement, onboarding referrals, and qualified events. Tracked in `User.loyaltyPoints` and `LoyaltyTransaction`. **Never implicitly converted into course credits**.
3. **Monetary Wallet Funds**: Real currency deposited via bank transfer, card, or crypto, tracked in `User.walletBalanceMinor` and `WalletTransaction`. Stored strictly in the user's bound regional currency (`PKR`, `INR`, `USD`).

---

## 3. Starter Free Tier Architecture (System 2)

The **Starter Tier** provides a permanent, barrier-free entry point into the Edclipse catalog while safeguarding platform sustainability through non-stacking credits and advertising.

### 3.1 Starter Rules & Lifecycle
- **Tier Price**: Free permanently ($0.00 / Rs 0).
- **First Credit Issuance**: **Exactly 1 credit immediately after successful email verification**. (Respects existing account review authorization before granting media access).
- **Periodic Renewal Cycle**: **Exactly 1 credit per rolling 30-day account cycle**, anchored to the original verification timestamp (calculated as exact 30-day intervals: $30 \times 86,400\text{ seconds}$, not calendar-month boundaries).
- **Strict Non-Stacking Invariant**: The maximum Starter credit balance is **1**. At the 30-day cycle boundary, any unused credit expires and is replaced by 1 new credit. Starter credits never accumulate.
- **Anti-Abuse Protections**: First credit issuance is tied to unique verified email accounts and audited in an immutable issuance ledger. Repeated logins, device changes, IP changes, or browser refreshes cannot duplicate credit issuance.
- **Preservation of Learning Data**: When a credit-redeemed course access window expires, the student's **learning progress, completed lectures, personal notes, bookmarks, and quiz scores remain 100% preserved**. The learner can manually re-unlock the same course or unlock a different eligible course upon the next cycle.
- **Ads Never Award Credits**: The platform enforces a strict invariant: **Viewing advertisements NEVER awards credits**. Rewarded-ad credit mechanics are strictly prohibited.

---

## 4. Paid Membership Tiers & Lifecycle (System 3)

All paid memberships on Edclipse operate on standardized **30-day periods**, superseding all historical 45-day proposals.

### 4.1 Tier Structure & Admin-Editable Allowances

| Tier Name | Duration | First-Purchase Allowance | Renewal Allowance | Platform Ads | Course Eligibility Scope |
|:---:|:---:|:---:|:---:|:---:|:---:|
| **Starter** | 30 Days (Rolling) | **1 Credit** | **1 Credit** | Yes (Display + Video) | Starter-Eligible Courses |
| **Core** | 30 Days | **Admin-Editable** *(Suggested: 2)* | **Admin-Editable** *(Suggested: 1)* | **None (100% Ad-Free)** | Core-Eligible Courses |
| **Plus** | 30 Days | **Admin-Editable** *(Suggested: 5)* | **Admin-Editable** *(Suggested: 3)* | **None (100% Ad-Free)** | Core + Plus Eligible Courses |
| **Elite** | 30 Days | **Admin-Editable** *(Suggested: 8)* | **Admin-Editable** *(Suggested: 5)* | **None (100% Ad-Free)** | Core + Plus + Elite Courses |

> [!NOTE]
> The numbers 2/1, 5/3, and 8/5 are **starting catalog proposals**, NOT hardcoded system constants. Platform administrators can adjust first-purchase and renewal allowances via the Admin Pricing Manager.

### 4.2 Membership Lifecycle Invariants
1. **Payment-Verified Provisioning**: First-purchase and renewal allowances are credited **only upon verified payment confirmation** or an authorized, audited administrative complimentary grant. Failed renewal payments issue zero credits.
2. **Anti-Farming Tier Switching**: Introductory first-purchase allowances cannot be farmed by repeatedly canceling and re-purchasing subscriptions. Upgrades calculate differential allowances; downgrades take effect at the next renewal boundary.
3. **Cancellation vs Revocation**: Subscription cancellation stops recurring billing commitments but preserves active membership entitlements and course access through the current `paidThroughDate`.
4. **Direct Membership Inclusions**: Administrators can configure specific courses to be directly included in Core, Plus, or Elite tiers. These courses open instantly for active members with **zero credit deduction**.

---

## 5. Advertising Engine & Placements (System 5)

The advertising model monetizes free Starter viewing while ensuring zero disruptions for paid subscribers.

### 5.1 Placement Matrix & Video Flow

| Surface / Break | Target Audience | Placement Format | Policy / Behavior |
|---|---|---|---|
| **Homepage** | Starter Students & Guests | Responsive Banner Display | Labeled "Advertisement". Non-intrusive. |
| **Course Catalog** | Starter Students & Guests | In-Grid Display Card | Clearly delineated from course cards. |
| **Student Dashboard** | Starter Students | Header / Sidebar Display | Contextual educational/partner ads. |
| **Course Landing Page** | Starter Students & Guests | Sidebar / Footer Display | Never obscures syllabus or enroll actions. |
| **Lecture Video Ad #1** | Starter Students | **Pre-Roll Video Ad** | Plays immediately prior to lecture start. |
| **Lecture Video Ad #2** | Starter Students | **Mid-Roll Video Ad** | Triggers at exactly **50% of lecture progress**. |
| **Paid Core / Plus / Elite**| Paid Subscribers | **None** | **100% platform ad-free** across all surfaces. |
| **Staff Previews** | Staff / Instructors | **None** | 100% ad-free during authoring/review. |

### 5.2 Video Ad Playback Rules
- **Skippability**: Longer video advertisements become **skippable after 5 seconds**. Short video ads ($\le 15$ seconds) may be non-skippable, subject to provider capabilities and regional compliance.
- **Session State & Non-Repetition**: Ad breaks do not replay if a student pauses, resumes, seeks within an already-viewed segment, or refreshes the page during an active playback session.
- **Graceful Degradation**: If an ad provider fails, network times out, or ad inventory is unavailable, the player fails open to genuine course playback rather than trapping the learner.
- **Subtitles & Controls**: Video ads must never obscure course subtitles or persistent player controls. Subtitles are paused during ad breaks and resumed upon lecture continuation.
- **Player Architecture**: Ads must be delivered via an entitlement-aware player controller overlay. Ad creative is **NEVER** permanently baked into Bunny Stream video masters.

---

## 6. Server-Authoritative Regional Pricing & Settlements (System 4)

### 6.1 Geographic Currency Binding
Every student account is authoritatively bound to its detected regional currency at registration:
- **Pakistan (`PK`)** &rarr; **PKR (Paisa minor units)**
- **India (`IN`)** &rarr; **INR (Paise minor units)**
- **Global / All Others (`GLOBAL`)** &rarr; **USD (Cents minor units)**

### 6.2 Pricing & Cross-Currency Invariants
- **Network-Verified Trust Boundary**: Region detection uses Cloudflare origin trust headers; unverified direct client headers fail closed to `GLOBAL` (USD).
- **Buyer Surface Hardening**: Currency toggle pickers are disabled on all buyer surfaces (`/subscribe`, `/wallet`, `/courses/[slug]`, `CheckoutModal`).
- **Decoupled Cross-Currency Settlement**: Students can pay into any verified receiving bank account (USD, PKR, INR). Base catalog orders convert to the receiving bank's currency using server-authoritative exchange rates without substituting destination country discount prices.
- **64-Bit Integer Micro Math**: Exchange rates are scaled to integer micro-units (`1 USD = fxRateMicros / 1,000,000`) with single-stage half-up rounding, eliminating floating-point drift.
- **Admin-Editable Rates**: Exchange rates are administered manually via the Admin Pricing Manager; the platform does not rely on unvetted live external FX APIs for billing.

---

## 7. Platform Master Architecture — The 16 Connected Systems

The Edclipse platform unifies the Web Learning Portal, Web Admin Consoles, and Windows Desktop Control Center across 16 core functional systems:

```
+---------------------------------------------------------------------------------------------------+
|                                       EDCLIPSE PLATFORM ARCHITECTURE                              |
+----------------------------------------------------+----------------------------------------------+
|                    STUDENT & PUBLIC SURFACES       |              ADMINISTRATIVE & DESKTOP        |
+----------------------------------------------------+----------------------------------------------+
| System 1: Course Access Modes & 1-Credit Engine    | System 7: Curriculum & Bulk Publishing API   |
| System 2: Starter 30-Day Free Tier (Non-Stacking)  | System 8: Desktop Control Center & Local AI  |
| System 3: Paid Memberships (Core, Plus, Elite 30d) | System 11: Admin Consoles & Central Settings |
| System 4: Regional Pricing, Wallets & Settlements  | System 12: Staff RBAC 4.0 & Per-User Grants  |
| System 5: Advertising Engine & Placements          | System 14: Support Desk, SLA & Escalation    |
| System 6: Referrals, Points & Reward Ledger        | System 15: Security Invariants, MFA, SSE     |
| System 9: Learning Experience & Dynamic Watermarks | System 16: Quality Assurance & Release Gates |
| System 10: Storefront, Discovery Catalog & Search  | System 13: Student Identity & Usernames      |
+----------------------------------------------------+----------------------------------------------+
|                                  SHARED SECURE BACKEND LAYER                                      |
|            Next.js App Router API Routes | PostgreSQL 16 (78 Models) | Bunny Stream CDN           |
+---------------------------------------------------------------------------------------------------+
```

---


## 8. Platform UI/UX Redesign & Universal Design System Governance (DEC-013)

### 8.1 Confirmed Visual & Interaction Redesign Direction
Per confirmed founder decision `DEC-013`, a comprehensive visual and interaction redesign of BOTH the Edclipse website and the Windows Desktop Control Center is approved as the next major development priority following the review and merge of Phase 2.7 and a short security/architecture checkpoint.

The redesign will establish a single, premium, modern design language for Edclipse across web and desktop, eliminating UI fragmentation while preserving all platform capabilities.

### 8.2 Architectural Requirements & Non-Negotiables
1. **Unified Design Identity**: Shared design tokens, typography scale, semantic color palette, and component semantics across web and desktop.
2. **Universal Theme Support**: Full Light Mode, Dark Mode, and System theme support across both platforms, with robust persistent storage of theme preferences.
3. **100% Functional & Contract Preservation**: Zero features, RBAC capabilities, user workflows, security invariants, or backend API contracts may be removed, broken, or degraded.
4. **Comprehensive Screen Coverage**:
   - Web Storefront & Discovery surfaces (DiscoveryHomePage, course detail, checkout).
   - Web Student Learning Space (LearnPlayerClient, My Learning, bookmarks, notes, reviews).
   - Web Student Account & Security (`/account`, `/account/security`, session managers).
   - All 20 Web Admin Consoles (`/admin/*`).
   - All 15+ Native Windows Desktop Control Center views (Workspace, Importer, Subtitle Studio, Support Desk, Payments, Access Matrix, Audit Explorer, etc.).
5. **Audited Screen Inventory & Token Architecture**: Driven by a formal screen catalog and token system.

### 8.3 Five Canonical Design System Documents
The living design system will be defined in five dedicated permanent documents:
- `brain/EDCLIPSE_DESIGN_SYSTEM.md` (planned): Foundational design tokens (colors, typography, spacing, shadows, radii, motion).
- `brain/EDCLIPSE_THEME_SPECIFICATION.md` (planned): Light, Dark, and System theme tokens and WCAG 2.1 AA/AAA contrast rules.
- `brain/EDCLIPSE_UI_UX_GUIDELINES.md` (planned): Component behaviors, responsive breakpoints, error/empty states, and interaction patterns.
- `brain/EDCLIPSE_SCREEN_INVENTORY.md` (planned): Exhaustive audited inventory of every screen, view, modal, and drawer.
- `brain/EDCLIPSE_DESIGN_DECISION_LOG.md` (planned): Permanent chronological ledger of design choices and approved departures.

### 8.4 Staged Execution Lifecycle
The redesign phase will execute according to the approved roadmap sequence:
1. Complete Documentation PR (`docs/master-roadmap-reconciliation-2026-10-20`).
2. Phase 2.7 PR review and merge (`feat/desktop-admin-phase2-7-audit-explorer`).
3. Security & architecture checkpoint.
4. Audit all existing screens and reusable components (`EDCLIPSE_SCREEN_INVENTORY.md`).
5. Present multiple visual concepts and design directions for explicit founder review and selection.
6. Finalize the 5 design documents based on the chosen direction.
7. Implement shared tokens and components in code.
8. Redesign screens in controlled, independently tested batches.
9. Verify visual polish, accessibility compliance (WCAG AA), responsive behavior, and regression-free operation.

> [!IMPORTANT]
> **Boundary Notice**: In this documentation PR, the redesign is strictly **`PLANNED`**. No final colors, typography, or UI layouts are selected, and zero application code is modified.

---

## 9. Open Founder Decisions Ledger (Recorded as OPEN)

As instructed by the founder, the following eight decisions from our audit are officially recorded as **`OPEN`**. No default policies or speculative implementations may be coded until the founder explicitly confirms each item:

1. **`OPEN-DEC-01`: Automatic vs Manual Billing Renewal for Paid Memberships**
   - *Status*: **`OPEN`**
   - *Context*: Manual course-credit redemption is confirmed. Whether recurring payment rails (cards/wallets) charge automatically every 30 days or require manual invoice payment remains open.
2. **`OPEN-DEC-02`: Starter Credit Issuance During Active Paid Subscriptions**
   - *Status*: **`OPEN`**
   - *Context*: Whether free Starter 30-day credit issuance pauses during an active Core/Plus/Elite subscription and resumes upon expiry, or lapses.
3. **`OPEN-DEC-03`: Course-Access Expiration Alignment on Redemption**
   - *Status*: **`OPEN`**
   - *Context*: Whether a redeemed course expires at the active 30-day membership cycle boundary, or grants a full 30 days from the timestamp of redemption.
4. **`OPEN-DEC-04`: Ad Exemption for Individually Purchased Courses**
   - *Status*: **`OPEN`**
   - *Context*: Whether Starter students who purchase an individual course with money/wallet are 100% ad-free during that course's playback.
5. **`OPEN-DEC-05`: Baseline Admin-Configured Tier Allowances**
   - *Status*: **`OPEN`**
   - *Context*: Founder approval of proposed default catalog figures: Core (2 first / 1 renewal), Plus (5 first / 3 renewal), Elite (8 first / 5 renewal).
6. **`OPEN-DEC-06`: Student Unique Username Migration Strategy**
   - *Status*: **`OPEN`**
   - *Context*: Transition plan for existing accounts lacking a unique `username` (e.g. auto-slugification with prompt to customize).
7. **`OPEN-DEC-07`: Referral Reward Points Re-Benchmarking for 30-Day Plans**
   - *Status*: **`OPEN`**
   - *Context*: Historical plan awarded 250 points for 45-day subscriptions; needs re-benchmarking for 30-day plans.
8. **`OPEN-DEC-08`: Bunny Stream Video Ad Provider & Player Feasibility Spike**
   - *Status*: **`OPEN`**
   - *Context*: Selection of technical ad provider SDK and verification of player hook compatibility before implementation.
