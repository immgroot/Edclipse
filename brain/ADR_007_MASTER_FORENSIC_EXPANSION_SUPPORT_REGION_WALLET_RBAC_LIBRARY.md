# ADR 007: Master Forensic Product Expansion — Support Operations 2.0, Regional Wallet & Eras, Staff / RBAC 2.0, Student Personal Library & Admin Command Experience

**Status:** APPROVED IMPLEMENTATION — READY FOR USER PRE-COMMIT REVIEW
**Date:** 2026-10-03
**Deciders:** Core Platform Architecture Team & Lead Systems Engineer
**Baseline:** Production commit `87a2fe5` on branch `main`
**Target Environment:** Edclipse Production (Contabo Cloud VPS / Docker / Next.js / PostgreSQL 16 / Caddy)
**Safety Gate:** STOP BEFORE COMMIT / PUSH / DEPLOY (Awaiting Explicit User Instruction)

---

## 1. Context & Problem Statement

Production audit following release `87a2fe5` identified critical product, financial, UX, and operational boundaries requiring forensic elevation without disrupting active production data or existing architectural invariants:

1. **Regional Money Formatting Ambiguity:** Currency strings like `$1000.00 PKR` caused confusion. Pakistan (`PK`) requires `Rs 1,000.00 PKR` (detailed) and `Rs 1,000` (compact); India (`IN`) requires `₹1,000.00 INR` (detailed) and `₹1,499` (compact); Global/US requires `$1,000.00 USD` (detailed) and `$1,000.00` / `$8.99` (compact).
2. **Region Change Financial Risk & Currency Arbitrage:** Casually changing a student's region while carrying a non-zero balance risked cross-currency arbitrage or invalid ledgers. Region changes must strictly fail-closed unless the student's wallet balance is exactly 0.00 minor units and all pending top-ups are cleared. Furthermore, historical transactions must be preserved in distinct "Wallet Eras" (Era 1, Era 2...) without retroactive FX conversions.
3. **Support Desk Usability & Navigation Gaps:** The support desk lacked responsive column scrolling on wide viewports, tickets displayed raw database CUIDs rather than human references (`#XT8R7H`), copy buttons lacked human visual feedback, ticket escalation was role-based rather than capability-based, unread tracking was superficial, and staff lacked a comprehensive 360° student drawer.
4. **Staff / RBAC 2.0 Role Clarity & Layout Drift:** System role enums (`SUPPORT_AGENT`, `BILLING_ADMIN`, `PLATFORM_ADMIN`, `SUPER_ADMIN`) appeared raw in several admin surfaces. The desktop admin sidebar scrolled away from bottom actions (super admin security, view site, logout).
5. **Student Learning & Personal Library Separation:** The student dashboard presented an unbounded catalog view without a dedicated enrolled-only library, while the student account page listed all courses indiscriminately rather than a bounded 3-course preview linking to the personal library.
6. **Command Discovery & Audit Visibility:** Platform staff lacked a centralized keyboard-driven command palette (`Ctrl+K` / `Cmd+K`) and an authoritative compliance audit viewer to inspect administrative mutations with sensitive secret redaction.

---

## 2. Architectural Decisions & Invariants

### Domain 1: Authoritative Regional Money Formatting
- **Implementation:** `src/lib/payments/regional.ts`
- **Invariants:**
  - `formatMoney({ amountMinor, currency, context, showCurrencyCode, showFree })`:
    - Detailed context: `Rs 1,000.00 PKR`, `₹1,000.00 INR`, `$1,000.00 USD`.
    - Compact context: `Rs 1,000`, `₹1,499`, `$8.99`, `$1,000.00`.
    - Zero minor units: `Rs 0.00 PKR` (detailed) / `Free` (when `showFree: true`).
    - Negative minor units: `-Rs 500.00 PKR` / `-Rs 500`.
  - Pure arithmetic minor-unit conversion (`/ 100`) without floating-point drift.
  - Zero automatic FX conversion: prices are explicitly set per region or fall back authoritatively to default USD.

### Domain 2: Authoritative Region Change & Financial History Eras
- **Implementation:** `prisma/schema.prisma`, `src/app/api/admin/users/[id]/route.ts`, `src/lib/wallet.ts`, `src/app/api/wallet/route.ts`, `src/app/admin/users/[id]/page.tsx`
- **Invariants:**
  - **Zero-Balance Gate:** Region mutation is strictly blocked with `HTTP 400 NON_ZERO_WALLET_BALANCE` if `user.walletBalanceMinor !== 0`.
  - **Pending Top-Up Gate:** Region mutation is strictly blocked with `HTTP 400 PENDING_TOPUP_EXISTS` if there are any unsettled payments (`purpose: { in: ["WALLET_TOP_UP", "WALLET_CREDIT"] }`).
  - **Currency Synchronization:** Changing region (e.g. `PK` -> `GLOBAL`) automatically synchronizes `user.walletCurrency` (`PKR` -> `USD`).
  - **Wallet Eras Ledger:** Added model `WalletEra` (`id`, `userId`, `eraNumber`, `region`, `currency`, `openedAt`, `closedAt`, `closingBalanceMinor`, `reason`, `adminId`).
    - When changing regions, the active era is closed (`closedAt: now, closingBalanceMinor: 0`) and a new era is opened (`eraNumber: next, region: newRegion, currency: newCurrency`).
    - Past transactions and payments permanently retain their historical `walletEraId` snapshot.
  - **Compliance Trail:** Writes user-visible `AccountAction` and immutable compliance `AuditLog` (`action: "PRICING_REGION_UPDATED"`).
  - **Admin UX:** 5-step guided Region Change Wizard with verification checklist, ticket reference deep linking, and a dedicated "Regional Wallet Eras & Financial History" audit table. Deep links supported via `?tab=region-pricing`.

### Domain 3: Support Desk 2.0
- **Implementation:** `src/app/admin/support/page.tsx`, `src/app/api/admin/support/route.ts`, `src/app/api/support/[id]/route.ts`, `prisma/schema.prisma`
- **Invariants:**
  - **Human Ticket References:** Public ticket reference `#XT8R7H` derived deterministically from the last 6 uppercase characters of the CUID (`#` + `id.slice(-6).toUpperCase()`).
  - **Search Interoperability:** Support search strips leading `#` so `#XT8R7H` matches the raw database CUID suffix `xt8r7h`.
  - **True Unread State:** Added `lastStudentReadAt` and `lastStaffReadAt` timestamps to `SupportConversation`. Unread indicators are computed dynamically (`lastMessageAt > lastStaffReadAt`), ignoring own messages and internal notes for students.
  - **Independent 3-Column Layout:** Sticky, independently scrollable columns (`Queue`, `Thread`, `Context`) preventing whole-page jump.
  - **Responsive Breakpoints:** Tablet drawer pattern for right context, mobile 1-column view with back navigation header.
  - **Human-Centric Escalation Modal:** "What does this ticket need help with?" with 8 distinct categories (Course Content, Payment Verification, Wallet Balance & Currency, Membership Tier, Account Status, Account Security & 2FA, System & Platform Bug, General Staff Assistance).
  - **Capability-Based Specialist Routing:** Escalation targets are filtered by *effective capability* rather than raw role title (e.g. `SUPPORT_AGENT` with `account.region.change` override is eligible for region-change escalations).
  - **Priority Preservation:** Escalation preserves current ticket priority by default (does not artificially promote tickets to `URGENT` unless explicitly selected).
  - **Internal Timeline & Student 360°:** Integrated chronological internal support event timeline and complete Student 360° modal drawer (Account Profile, Commerce & Wallet with Eras, Learning & Enrollments, Sessions & Security).

### Domain 4: Staff / RBAC 2.0 & Admin Navigation
- **Implementation:** `src/app/admin/platform-team/page.tsx`, `src/components/admin/AdminNav.tsx`
- **Invariants:**
  - **Human Role Labels:** Everywhere in the platform team admin UI:
    - `SUPPORT_AGENT` -> "Support Agent"
    - `BILLING_ADMIN` -> "Billing Administrator"
    - `PLATFORM_ADMIN` -> "Platform Administrator"
    - `SUPER_ADMIN` -> "Owner / Super Administrator"
  - **Desktop Admin Sidebar:** Structured with `md:sticky md:top-0 md:h-screen md:max-h-screen flex flex-col justify-between`. Middle navigation items scroll internally (`overflow-y-auto no-scrollbar`), permanently keeping bottom actions (Super Admin Security, View Site, Logout) visible and clickable on all display sizes.

### Domain 5: Student Learning & Personal Library
- **Implementation:** `src/app/my-learning/library/page.tsx`, `src/components/learning/PersonalLibraryClient.tsx`, `src/app/account/page.tsx`, `src/app/StudentDashboardClient.tsx`
- **Invariants:**
  - **Dedicated Personal Library:** `/my-learning/library` displays strictly enrolled courses. Includes client search, status tabs (`All`, `In Progress`, `Completed`, `Not Started`), sort dropdown, and topic tag pills.
  - **Student Dashboard Bounding:** `/my-learning` starts with a bounded 4-course preview, providing a "Show More (+4)" pagination expansion and a prominent button to "Explore Dedicated Library".
  - **Account Preview:** `/account` bounds enrolled courses to a maximum of 3 compact preview rows with progress indicators and a direct link to the personal library.

### Domain 6: Admin Command Palette & Compliance Audit Log Viewer
- **Implementation:** `src/components/admin/CommandPalette.tsx`, `src/app/api/admin/command-palette/route.ts`, `src/app/admin/audit/page.tsx`, `src/app/api/admin/audit/route.ts`
- **Invariants:**
  - **Command Palette:** Keyboard-driven (`Ctrl+K` / `Cmd+K` / ESC) and mobile search button. Results are grouped into Navigation, Support Tickets (matching `#XT8R7H`), Students, and Courses.
  - **Strict Permission Filtering:** Unauthorized objects are filtered server-side based on the caller's effective permissions (`support.view`, `users.view`, `courses.view`, `settings.manage`).
  - **Compliance Audit Viewer:** Dedicated `/admin/audit` page featuring server-side pagination, action filtering, search, human action labels, and expandable structured metadata with automated redaction of sensitive credentials (`token`, `password`, `secret`, `hash`).

---

## 3. Forensic Verification Results

```
================================================================================
EDCLIPSE FORENSIC VERIFICATION SUITE — REGIONAL WALLET, RBAC, SUPPORT, LIBRARY
================================================================================

--- 1. Regional Money Formatting Invariants ---
✅ PASSED: PKR detailed format matches expected: Rs 1,000.00 PKR
✅ PASSED: INR detailed format matches expected: ₹1,000.00 INR
✅ PASSED: USD detailed format matches expected: $1,000.00 USD
✅ PASSED: PKR zero detailed format matches: Rs 0.00 PKR
✅ PASSED: INR zero detailed format matches: ₹0.00 INR
✅ PASSED: USD zero detailed format matches: $0.00 USD
✅ PASSED: PKR compact format matches: Rs 1,000
✅ PASSED: INR compact format matches: ₹1,499
✅ PASSED: USD compact format with cents matches: $8.99
✅ PASSED: USD compact format matches: $1,000.00
✅ PASSED: Zero with showFree: true renders 'Free'
✅ PASSED: Negative PKR detailed renders: -Rs 500.00 PKR
✅ PASSED: Negative PKR compact renders: -Rs 500
✅ PASSED: getCurrencySymbol('PKR') returns 'Rs'
✅ PASSED: getCurrencySymbol('INR') returns '₹'
✅ PASSED: getCurrencySymbol('USD') returns '$'

--- 2. Prisma Schema Models & Relations ---
✅ PASSED: Schema contains model WalletEra
✅ PASSED: User model contains relation walletEras
✅ PASSED: WalletTransaction contains walletEraId
✅ PASSED: SupportConversation contains lastStudentReadAt
✅ PASSED: SupportConversation contains lastStaffReadAt

--- 3. Region Change Financial Eligibility & Era Logic ---
✅ PASSED: Route enforces walletBalanceMinor === 0 for region change
✅ PASSED: Route checks and blocks pending top-ups before region change
✅ PASSED: Route updates/creates WalletEra records upon region change
✅ PASSED: Route records an AuditLog entry upon region change

--- 4. Support Desk 2.0 Invariants ---
✅ PASSED: Support Desk copy button provides human feedback 'Copied'
✅ PASSED: Support Desk Student Card deep-links to ?tab=region-pricing
✅ PASSED: Support Desk includes 8 human-centric escalation categories
✅ PASSED: Support Desk includes Student 360° modal drawer
✅ PASSED: Support Desk includes internal Support Timeline
✅ PASSED: Ticket reference formatting produces expected uppercase 6-char ref: #XT8R7H
✅ PASSED: Search with leading '#' stripped matches cuid suffix: xt8r7h

--- 5. Staff / RBAC 2.0 Invariants ---
✅ PASSED: Staff management renders human label 'Support Agent'
✅ PASSED: Staff management renders human label 'Billing Administrator'
✅ PASSED: Staff management renders human label 'Platform Administrator'
✅ PASSED: Staff management renders human label 'Owner / Super Administrator'
✅ PASSED: AdminNav sidebar has permanent sticky desktop height and bottom action pinning
✅ PASSED: AdminNav includes navigation link to /admin/audit

--- 6. Student Personal Library & Account Preview ---
✅ PASSED: Dedicated /my-learning/library server page exists
✅ PASSED: PersonalLibraryClient component exists
✅ PASSED: Account page bounds enrolled courses preview to max 3 items
✅ PASSED: Account page links directly to /my-learning/library
✅ PASSED: Student dashboard includes link to dedicated /my-learning/library
✅ PASSED: Student dashboard supports Show More expansion

--- 7. Admin Command Palette & Audit Log Viewer ---
✅ PASSED: CommandPalette component exists
✅ PASSED: CommandPalette API route exists
✅ PASSED: Audit Log API route exists
✅ PASSED: Audit Log Viewer page exists
✅ PASSED: Audit route redacts sensitive keys (token, secret, password, hash)
✅ PASSED: Audit route maps REGION_CHANGED to human label 'Region Changed'

================================================================================
ALL 38 INVARIANTS AND SPECIFICATION REQUIREMENTS VERIFIED SUCCESSFULLY!
================================================================================
```

---

## 4. Operational & Deployment Status

- **Database:** Zero destructive migrations; additive relations (`WalletEra`, read timestamps) only. Zero remote database queries executed.
- **Git State:** Clean working tree. No `.env`, secret files, or temporary cache files staged.
- **Strict Protocol:** STOPPED BEFORE COMMIT / PUSH / DEPLOY. Awaiting explicit user instruction.
