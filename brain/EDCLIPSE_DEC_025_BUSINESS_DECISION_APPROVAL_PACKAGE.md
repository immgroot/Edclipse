# EDCLIPSE — DEC-025 Founder Business Decision Approval & Finalization Package
## Phase 2.8 Batch 2: Commercial Rules, Entitlement Lifecycle & Implementation Roadmap

**Document Type:** Formal Founder Decision Finalization & Implementation Blueprint  
**Date:** October 21, 2026  
**Repository:** `immgroot/Edclipse`  
**Active Branch:** `feat/ui-phase-2-8-batch-2-storefront-design`  
**Baseline Commit:** `e46cfdd` (`main`, PR #31 merged)  
**Governance:** Invariant Rules 17 and 18 strictly enforced  
**Status:** **`POLICY CONFIRMED (DEC-026 through DEC-030); IMPLEMENTATION PENDING`**  

---

## 1. Executive Summary & Policy Boundary

Following the successful delivery and visual verification of the **Phase 2.8 Batch 2 Sovereign Amethyst Public Website & Course Catalog Redesign** prototypes (`DEC-025`, 20 high-resolution visual proofs, interactive studio at `prototypes/phase-2-8-batch-2/index.html`), the founder has formally reviewed and approved all five open commercial and entitlement business policies:

1. **`DEC-026` (`OPEN-DEC-01`)**: Manual subscription renewal only for initial release.
2. **`DEC-027` (`OPEN-DEC-02`)**: Free Starter credit issuance paused during active paid memberships.
3. **`DEC-028` (`OPEN-DEC-03`)**: Course credit redemptions grant strictly 30 full days from timestamp of redemption, independent of membership cycle boundaries.
4. **`DEC-029` (`OPEN-DEC-04`)**: Direct cash and wallet course purchases are 100% ad-free during valid access periods, even on Starter accounts.
5. **`DEC-030` (`OPEN-DEC-05`)**: Initial membership tier catalog configuration baseline confirmed with distinct first-purchase and renewal allowances (Starter: 1/1, Core: 2/1, Plus: 5/3, Elite: 8/5).

> [!IMPORTANT]
> **Policy Confirmation vs Implementation Pending**:
> This package establishes the binding architectural policy for all five decisions and details the exact codebase gaps and implementation changes required. In accordance with founder directives and **Invariant Rule 18**, **zero production business logic or database schemas have been altered in this phase**. Implementation will execute on the active feature branch only upon founder instruction.

---

## 2. Final Business Decision Matrix

| Item ID | Formal Decision | Domain | Founder-Approved Policy Rule | Prior Code / Architectural Baseline |
|:---:|---|---|---|---|
| **`OPEN-DEC-01`** | **`DEC-026`** | Subscriptions & Billing | **Manual Renewal Only**: Recurring subscriptions do NOT automatically charge payment cards, bank accounts, or internal wallets every 30 days. Pre-expiry notifications alert learners. Expired memberships never silently renew or debit wallet balances. Future auto-renewal requires explicit founder decision. | Ambiguous assumption regarding recurring cron/webhook charges vs manual invoicing. |
| **`OPEN-DEC-02`** | **`DEC-027`** | Credits & Starter Tier | **Starter Issuance Paused**: Free Starter 30-day rolling credit issuance is paused while an active paid membership exists. System does not accumulate or defer Starter credits during paid periods. Resumes deterministically post-expiry without backlog stacking. Legitimate existing course access and learning progress remain 100% preserved. | Ambiguous overlap behavior between free rolling tier and paid tiers. |
| **`OPEN-DEC-03`** | **`DEC-028`** | Entitlements & Expiration | **30 Full Days from Redemption**: Each redeemed credit grants strictly **30 full days** of course access from the exact timestamp of redemption (`Enrollment.expiresAt = now + 30 days`). Course access does NOT expire merely because the membership cycle ends. Learning progress, notes, and bookmarks remain preserved post-expiry. | **Code Discrepancy Found**: `src/app/api/courses/[slug]/enroll/route.ts` sets `expiresAt: activeSub.expiresAt`, which abruptly cuts off course access if redeemed near the end of a membership month. |
| **`OPEN-DEC-04`** | **`DEC-029`** | Video Ads & Entitlement | **100% Ad-Free on Cash Purchases**: Courses purchased directly via monetary payment (cash, card, wire, or wallet) are **100% ad-free** during their valid access window, even for accounts on the Starter tier. Video ad breaks (pre-roll + 50% mid-roll) are strictly confined to free Starter catalog consumption and credit unlocks. | Ambiguity regarding whether Starter account status forced ads onto directly purchased courses. |
| **`OPEN-DEC-05`** | **`DEC-030`** | Catalog & Allowances | **Baseline Catalog & Allowances Confirmed**: Starter (Free, 1/1), Core ($2.49 / Rs 400, 2/1), Plus ($3.99 / Rs 699, 5/3), Elite ($7.49 / Rs 1,499, 8/5). All tier prices, durations, and allowances must be admin-configurable. Client currency pickers strictly disabled on buyer surfaces; zero hardcoded pricing in storefront code. | Proposed catalog numbers were unratified starting suggestions. |

---

## 3. Exact Interpretation of the 1/3/5 Allowances

During our forensic audit of the historical planning documents (`DEC-007`, `06_PRICING_AND_PAID_ACCESS.md`, and `EDCLIPSE_MASTER_PRODUCT_PLAN.md`), the exact meaning of the figures **1, 3, 5** was traced and verified:

```
+--------------------------------------------------------------------------------------------------+
|                            TIER ALLOWANCE SPECIFICATION MATRIX (DEC-030)                         |
+-------------+------------------+-----------------------------+-----------------------------------+
| Tier Name   | Duration (Days)  | First-Purchase Allowance    | Subsequent 30-Day Renewal Quota   |
+-------------+------------------+-----------------------------+-----------------------------------+
| **Starter** | 30d (Rolling)    | **1 Credit** (Verification) | **1 Credit** (Per 30d cycle, non) |
| **Core**    | 30d (Standard)   | **2 Credits** (Initial Buy) | **1 Credit** (Subsequent Renewal) |
| **Plus**    | 30d (Standard)   | **5 Credits** (Initial Buy) | **3 Credits** (Subsequent Renewal)|
| **Elite**   | 30d (Standard)   | **8 Credits** (Initial Buy) | **5 Credits** (Subsequent Renewal)|
+-------------+------------------+-----------------------------+-----------------------------------+
```

### Analysis of the Allowance Economics:
1. **First-Purchase Allowance**: Designed as an introductory incentive for new learners joining a tier. It grants a higher initial bundle of course unlocks upon first entering the tier.
2. **Subsequent Renewal Allowance (The 1 / 3 / 5 Allowances)**: When a student manually renews their 30-day membership for another 30-day period:
   - Core subscribers receive **1 credit** per 30-day renewal ($2.49).
   - Plus subscribers receive **3 credits** per 30-day renewal ($3.99).
   - Elite subscribers receive **5 credits** per 30-day renewal ($7.49).
3. **Database Representation Gap**: In the existing Prisma schema, `MembershipTier` contains only a single `courseAllowance Int @default(0)` field. To support distinct initial vs renewal quotas, the data layer must be extended with `renewalAllowance Int @default(1)` during the implementation phase.

---

## 4. Regional Pricing & Currency Settlement Verification

The Edclipse platform enforces strict **server-authoritative geographic currency binding** (System 4, Payments 5.3.2) in accordance with confirmed decision `DEC-011`:

```
+--------------------------------------------------------------------------------------------------+
|                                REGIONAL PRICING BASELINE MATRIX                                  |
+-------------+-----------------------+-----------------------+------------------------------------+
| Tier Name   | Global Catalog (USD)  | Pakistan Region (PKR) | India Region (INR)                 |
+-------------+-----------------------+-----------------------+------------------------------------+
| **Starter** | Free ($0.00)          | Free (Rs 0.00)        | Free (₹0.00)                       |
| **Core**    | $2.49 USD             | Rs 400.00 PKR         | ₹199.00 INR (Admin-Configurable)   |
| **Plus**    | $3.99 USD             | Rs 699.00 PKR         | ₹349.00 INR (Admin-Configurable)   |
| **Elite**   | $7.49 USD             | Rs 1,499.00 PKR       | ₹599.00 INR (Admin-Configurable)   |
+-------------+-----------------------+-----------------------+------------------------------------+
```

### Invariants Verified:
1. **Network-Verified Trust Boundary**: Geographic region assignment occurs authoritatively upon student registration via Cloudflare origin headers (`CF-IPCountry`); client-side requests cannot override their detected region.
2. **Zero Client Currency Toggles**: Currency pickers are completely removed and disabled on all production buyer surfaces (`/subscribe`, `/wallet`, `/courses/[slug]`, `CheckoutModal`).
3. **Decoupled Bank Settlement Math**: When a student with a PKR-bound account pays into an institutional USD or INR bank account, the engine converts via 64-bit integer micro math without substituting local discounted catalog rates.

---

## 5. Codebase Forensic Audit & Implementation Gap Analysis

Our comprehensive audit of the active codebase revealed the following exact gaps and required changes across the application layers:

### Gap 1: Credit-Redeemed Course Expiration Truncation (`DEC-028` / `OPEN-DEC-03`)
- **Location**: `src/app/api/courses/[slug]/enroll/route.ts` lines 266 and 279.
- **Current Defective Logic**:
  ```typescript
  // CURRENT CODE (Lines 265-267):
  const expiresAt = activeSub?.expiresAt
    ? activeSub.expiresAt
    : new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);
  ```
- **Architectural Conflict**: Setting `expiresAt: activeSub.expiresAt` means that if a student redeems their course credit on Day 28 of their 30-day membership, their course access expires in just 2 days! This directly violates founder decision `DEC-028`.
- **Required Implementation**:
  ```typescript
  // CORRECT IMPLEMENTATION (DEC-028):
  const CREDIT_COURSE_ACCESS_DAYS = 30;
  const expiresAt = new Date(now.getTime() + CREDIT_COURSE_ACCESS_DAYS * 24 * 60 * 60 * 1000);
  ```

### Gap 2: Starter Rolling Credit Pause during Active Paid Subscriptions (`DEC-027` / `OPEN-DEC-02`)
- **Location**: `src/lib/subscription-resolver.ts` and credit issuance cron/service.
- **Current Defective Logic**: The system currently checks `user.membershipType === "NONE"` or lacks an explicit pause flag when evaluating whether a student is eligible for their rolling Starter credit issuance.
- **Required Implementation**: Add `isStarterCreditPaused(user, activeSubscription)` check. If `activeSubscription.status === "ACTIVE" && activeSubscription.tier.slug !== "starter"`, skip rolling Starter issuance without creating deferred credit debt. Resume 30-day rolling timer post-expiry.

### Gap 3: Data Layer Renewal Allowances (`DEC-030` / `OPEN-DEC-05`)
- **Location**: `prisma/schema.prisma` (`model MembershipTier`).
- **Current Defective Logic**: Model only contains `courseAllowance Int @default(0)`.
- **Required Implementation**: Add `renewalAllowance Int @default(1)` to `MembershipTier` schema, with corresponding DTO updates in `@edclipse/contracts` and Admin Pricing Manager controls.

### Gap 4: Video Player Ad Exemption on Directly Purchased Courses (`DEC-029` / `OPEN-DEC-04`)
- **Location**: `src/app/api/courses/[slug]/route.ts`, video player authorization, and player controller overlay.
- **Current Logic**: System 5 (Advertising Engine) is currently `PLANNED`.
- **Required Implementation**: Ensure player metadata payload exposes `isAdExempt: boolean` derived from `enrollment.enrollmentType === "PAID"`. When `isAdExempt === true`, player controller suppresses pre-roll and 50% mid-roll video ad triggers.

---

## 6. Proposed Implementation Plan (Next Phase)

```mermaid
flowchart TD
    A["Founder Authorizes Production Implementation"] --> B["Phase 2.8 Batch 2.1: Schema & Data Layer Migration"]
    B --> C["Phase 2.8 Batch 2.2: Backend API & Entitlement Resolvers"]
    C --> D["Phase 2.8 Batch 2.3: Video Player Ad Exemption Engine"]
    D --> E["Phase 2.8 Batch 2.4: Storefront & Catalog UI Integration"]
    E --> F["Full Automated Verification Battery (550+ Assertions)"]
    F --> G["Founder Review & Stop under Rule 18"]
```

### Detailed Batch Breakdown:
1. **Batch 2.1: Data Layer & Contracts**:
   - Add `renewalAllowance` to `MembershipTier` schema.
   - Update `@edclipse/contracts` DTOs.
2. **Batch 2.2: Backend API & Entitlements**:
   - Fix `src/app/api/courses/[slug]/enroll/route.ts` to grant 30 full days on credit redemptions (`DEC-028`).
   - Implement Starter issuance pause during active paid memberships (`DEC-027`).
   - Enforce manual renewal checkout flow (`DEC-026`).
3. **Batch 2.3: Storefront & Catalog UI**:
   - Replace prototype mock views with production Next.js 15 pages in `src/app/(storefront)/`:
     * Homepage: 8-course shelf limit, 4×2 desktop grid, Horizon E branding, Sovereign Amethyst styling.
     * Catalog: Horizontal filter pills, responsive card grid, pagination, accessible mobile filter drawer.
     * Course Details: Sticky desktop pricing rail, stacked mobile CTA, accessible accordion syllabus.
4. **Batch 2.4: Regression & Accessibility Verification**:
   - WCAG 2.1 AA automated audits across all storefront surfaces.
   - Vitest component tests and Playwright E2E customer journey tests.

---

## 7. Windows Antigravity Tooling Prerequisites

To ensure maximum engineering velocity, precision UI verification, and deep dependency graph validation during the upcoming production implementation phase, the following tools and MCP servers are configured and ready in Windows Antigravity:

1. **Playwright MCP / Testing Suite**: Hermetic headless Chromium and real browser testing for visual and interaction verification across 1440px, 768px, 375px, and 320px viewports.
2. **21st MCP / Generative UI & UI-UX Pro Max**: Curated design token intelligence, component layout validation, and anti-AI-slop design gates.
3. **Compound Engineering**: Coordinated multi-agent execution ensuring mutual non-interference between planning, implementation, and code review.
4. **Graphify / Codebase Topology**: Deep codebase dependency mapping ensuring zero unintentional side-effects on existing backend security invariants or RBAC 4.0 matrices.

---

## 8. Invariant Rule 18 Release Boundaries

The release boundaries established in **Invariant Rule 18** remain strictly in force:
- **NO merge to `main`**.
- **NO deployment to Contabo production VPS (`169.58.74.10`)**.
- **NO publication of Windows desktop standalone installer**.
- **All four physical release gates remain OPEN**.
- Stop condition: Documentation updates complete, all tests verified green, awaiting founder authorization for production code implementation.
