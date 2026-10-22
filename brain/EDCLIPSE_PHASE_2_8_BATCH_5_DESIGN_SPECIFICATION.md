# EDCLIPSE — PHASE 2.8 BATCH 5 DESIGN & CONTRACT SPECIFICATION
## Sovereign Amethyst Web Administration & Staff Console Modernization

**Milestone:** Phase 2.8 Batch 5 — Web Administration, Staff Console & RBAC Governance  
**Baseline Commit:** `df50167` (`origin/main`)  
**Active Working Branch:** `feat/ui-phase-2-8-batch-5-admin-staff-console`  
**Author:** Antigravity AI Engineering Pair  
**Governance:** Mandatory Invariant Rule 17 & Rule 18  

---

## 1. Executive Summary & Design Scope

Phase 2.8 Batch 5 is the administrative capstone of the Antigravity Sovereign Amethyst UI/UX modernization initiative. It modernizes the entire web administration and staff operations suite of Edclipse into an enterprise-grade, responsive, and permission-aware management console.

### Key Objectives:
1. **Trimodal Sovereign Amethyst Design Tokens**: Extend the approved Sovereign Amethyst design tokens into high-density staff interfaces with dual-theme (dark & light) support, crisp 36–40px table rows (DEC-020), accessible form controls, and tactile feedback.
2. **Strict Zero-Backend Mutation Invariant**: Preserve 100% of existing backend routes (`/api/admin/*`), Prisma models, database rows, security boundaries, and financial ledgers. No silent mutations, schema additions, or database writes.
3. **RBAC 4.0 Effective Capabilities & Sensitivity Gating**: Maintain strict compliance with the platform capability registry (`src/lib/permissions/capability-registry-4-0.ts`). All administrative views and buttons must honor evaluated permissions (`manage_users`, `manage_courses`, `manage_payments`, `manage_support`, `view_audit_logs`, `break_glass`, etc.).
4. **Mandatory Billing Residency & Financial Rules**: Maintain fixed regional residency billing invariants (PKR ₨, INR ₹, USD \$), manual wire transfer verification workflows, and DEC-025 through DEC-030 business logic.
5. **Responsive Admin Layouts**: Unlike legacy admin dashboards that break on tablets or phones, every Batch 5 view must provide responsive desktop (1920px, 1440px), tablet (768px), and mobile (375px) views with accessible drawers and scrollable data tables.

---

## 2. Complete Screen Inventory (22 Administrative Routes Across 12 Domains)

The administrative web console contains exactly 22 page routes categorized into 12 functional operational domains:

```
+----------------------------------------------------------------------------------------------------+
|                                    EDCLIPSE ADMIN CONSOLE SHELL                                    |
|  +--------------------+-------------------------------------------------------------------------+  |
|  |     SIDEBAR NAV    |  TOP BAR: Search, Branch Selector, Persona Switcher, Trimodal Theme,    |  |
|  |  (Collapsible 72px |           Break-Glass Indicator, User Avatar, Sign Out                  |  |
|  |   to 260px)        +-------------------------------------------------------------------------+  |
|  |                    |  ACTIVE WORKSPACE CANVAS (Responsive 1920px / 1440px / 768px / 375px)   |  |
|  | - 12 Operational   |  - High-density KPI cards with micro-charts                             |  |
|  |   Domains          |  - Accessible data tables with 36-40px row height (DEC-020)             |  |
|  | - RBAC Filtered    |  - Slide-over inspector drawers for 360 entity inspection               |  |
|  | - Command Palette  |  - Sensitive action confirmation modals with Step-Up MFA                |  |
|  +--------------------+-------------------------------------------------------------------------+  |
+----------------------------------------------------------------------------------------------------+
```

### Domain 1: Executive Dashboard & Operations Overview
- **Route**: `/admin` (`src/app/admin/page.tsx`)
- **Capabilities Required**: `admin:view` / Platform Staff Role
- **Core Elements**: Real-time KPI tiles (Active Students, Monthly Revenue, Video Hours Streamed, Pending Approvals, Open Tickets), 30-day enrollment velocity sparkline, recent platform activity feed, quick-action shortcuts (Create Course, Verify Transfer, Review Ticket), and Bunny Stream CDN bandwidth monitor.

### Domain 2: Student & Account Administration
- **Directory Route**: `/admin/users` (`src/app/admin/users/page.tsx`)
- **Inspector Route**: `/admin/users/[id]` (`src/app/admin/users/[id]/page.tsx`)
- **Capabilities Required**: `users:view`, `users:manage`, `users:security_reset`
- **Core Elements**: Filterable student table (All, Active, Pending Review, Unverified, Suspended, Rejected), search by name/email/ID, 360 User Inspector (profile hero, residency badge, wallet currency, MFA enrollment state, active web & desktop sessions), account status mutation modal (Approve, Reject, Suspend, Reactivate), password reset trigger, and session eviction controls.

### Domain 3: Course Catalog & Curriculum Asset Studio
- **Courses Route**: `/admin/courses` (`src/app/admin/courses/page.tsx`)
- **Curriculum Studio**: `/admin/content` (`src/app/admin/content/page.tsx`)
- **Capabilities Required**: `courses:view`, `courses:manage`, `curriculum:manage`
- **Core Elements**: Course table with publish status, price, tier inclusion, and enrollment counts; drag-and-drop course reordering (`/api/admin/courses/reorder`); course edit modal with pricing overrides; section & lecture tree with bulk publish controls; lecture attachment uploader; subtitle track manager (`WebVTT`/`SRT`); and Bunny Stream video synchronization inspector.

### Domain 4: Membership Tiers & Catalog Allowances
- **Tiers Route**: `/admin/membership-tiers` (`src/app/admin/membership-tiers/page.tsx`)
- **Promotions Route**: `/admin/offers` (`src/app/admin/offers/page.tsx`)
- **Capabilities Required**: `membership:view`, `membership:manage`
- **Core Elements**: 30-day membership tier configuration cards (Starter, Core, Plus, Elite, Unlimited); initial vs renewal credit allowance configuration (DEC-030 baseline); manual renewal policy enforcement indicators (DEC-026); promotional discounts & limited-time coupon manager (`/admin/offers`); and entitlement comparison table.

### Domain 5: Financial Operations, Multi-Rail Ledger & Wire Verification
- **Route**: `/admin/payments` (`src/app/admin/payments/page.tsx`)
- **Capabilities Required**: `payments:view`, `payments:manage`, `payments:reconcile`
- **Core Elements**: Multi-rail financial ledger (SafePay, Manual Bank Wire, NowPayments Crypto, Internal Wallet); pending wire transfer review queue with receipt viewer modal; manual transfer approval (`POST /api/admin/payments/orders/[id]/approve-transfer`) and rejection triggers; platform bank account configuration; and atomic order state inspector (`PENDING`, `SUBMITTED`, `UNDER_REVIEW`, `COMPLETED`, `FAILED`, `CANCELLED`).

### Domain 6: Regional Pricing & Platform Settings
- **Route**: `/admin/settings` (`src/app/admin/settings/page.tsx`)
- **Capabilities Required**: `settings:view`, `settings:manage`
- **Core Elements**: Regional pricing matrix (Pakistan PKR ₨, India INR ₹, Global USD \$); admin-controlled manual exchange rates; support & contact configuration (Support Email, Contact Email, Discord URL); and payment instructions text editor.

### Domain 7: RBAC Governance & Staff Directory
- **Route**: `/admin/platform-team` (`src/app/admin/platform-team/page.tsx`)
- **Capabilities Required**: `rbac:view`, `rbac:manage`, `super_admin:access`
- **Core Elements**: Staff member inventory with role badges (`OWNER`, `SUPER_ADMIN`, `SUPPORT_LEAD`, `SUPPORT_AGENT`, `CONTENT_MANAGER`, `FINANCE_ADMIN`, etc.); per-user permission override drawer; staff invitation modal; break-glass escalation review log; and temporary privilege grant manager.

### Domain 8: Staff Access Matrix & Remote Hardware Manager
- **Route**: `/admin/access-matrix` (`src/app/admin/access-matrix/page.tsx`)
- **Capabilities Required**: `security:view_devices`, `security:revoke_devices`
- **Core Elements**: 360 staff capability evaluation matrix; active staff hardware inventory (Windows workstations, macOS clients); client device ID masking; remote hardware revocation trigger with Step-Up MFA; and device policy controls.

### Domain 9: Staff Support Console & Incident Escalation
- **Route**: `/admin/support` (`src/app/admin/support/page.tsx`)
- **Capabilities Required**: `support:view`, `support:reply`, `support:escalate`
- **Core Elements**: Staff ticket queue with status filters (`OPEN`, `WAITING_FOR_USER`, `WAITING_FOR_SUPPORT`, `STAFF_REPLIED`, `RESOLVED`, `CLOSED`); live threaded ticket reply console; staff internal notes vs student-visible replies; student 360 context side-panel (enrolled courses, active subscriptions, payment status); screenshot attachment viewer; and ticket status transition controls.

### Domain 10: Security & Forensic Audit Log Explorer
- **Route**: `/admin/audit` (`src/app/admin/audit/page.tsx`)
- **Capabilities Required**: `audit:view`
- **Core Elements**: Forensic audit log table with timestamp, actor email, action type, IP address, and resource target; structured JSON diff inspector drawer; filter by action category (Auth, Security, Payments, RBAC, Curriculum); student PII redaction compliance; and audit export.

### Domain 11: Rewards, Loyalty & Ambassador Settings
- **Route**: `/admin/rewards` (`src/app/admin/rewards/page.tsx`)
- **Capabilities Required**: `rewards:view`, `rewards:manage`
- **Core Elements**: Loyalty program configuration (Points per qualified referral, points per course unlock); rewards redemption catalog editor (Course unlock credit, Pro extension pass); pending reward redemption queue with fulfillment status toggles; and manual points adjustment modal.

### Domain 12: Platform Diagnostics, Content Management & Health
- **Routes**:
  - `/admin/health` (`src/app/admin/health/page.tsx`)
  - `/admin/features` (`src/app/admin/features/page.tsx`)
  - `/admin/homepage` (`src/app/admin/homepage/page.tsx`)
  - `/admin/faq` (`src/app/admin/faq/page.tsx`)
  - `/admin/progress` (`src/app/admin/progress/page.tsx`)
  - `/admin/tracks` (`src/app/admin/tracks/page.tsx`)
  - `/admin/trial-reviews` (`src/app/admin/trial-reviews/page.tsx`)
  - `/admin/claim-owner` (`src/app/admin/claim-owner/page.tsx`)
- **Capabilities Required**: `health:view`, `features:manage`, `content:manage`
- **Core Elements**: PostgreSQL 16 database connection pool monitor, Bunny Stream API health check, active feature flags & maintenance toggles, homepage shelf reordering studio, FAQ category manager, career track builder, and one-time trial review queue.

---

## 3. Authoritative Contract Classification Matrix

Every administrative capability is mapped directly to its underlying server route to prevent prototype-to-production contract drift:

| Administrative Capability | Endpoint / Route | HTTP | Contract Classification | Security & Invariant Guard |
|---|---|:---:|---|---|
| Admin Executive Stats | `/api/admin/stats` | GET | Existing Authoritative | Evaluates active platform metrics under role check |
| Access Matrix Directory | `/api/admin/access-matrix` | GET | Existing Authoritative | Staff hardware inventory; client device ID masking |
| Security Audit Logs | `/api/admin/audit` | GET | Existing Authoritative | Forensic log query; student PII redaction enforced |
| Command Palette Quick Search | `/api/admin/command-palette` | GET | Existing Authoritative | Fast global search across courses, users, tickets |
| Course Management | `/api/admin/courses` | GET, POST | Existing Authoritative | Course catalog CRUD; slug uniqueness |
| Course Reordering | `/api/admin/courses/reorder` | POST | Existing Authoritative | Natural integer display order update |
| Single Course Readiness | `/api/admin/courses/[id]/readiness` | GET | Existing Authoritative | Validates video, thumbnail, and curriculum requirements |
| Curriculum Lecture Reorder | `/api/admin/lectures/reorder` | POST | Existing Authoritative | Section-scoped lecture ordering |
| Bulk Publish Curriculum | `/api/admin/curriculum/bulk-publish` | POST | Existing Authoritative | Atomic publication toggle across course lectures |
| Subtitle Track Upload | `/api/admin/curriculum/lectures/[id]/subtitles` | GET, POST | Existing Authoritative | WebVTT/SRT multi-language subtitle tracks |
| Feature Flags & Toggles | `/api/admin/features` | GET, POST | Existing Authoritative | Platform feature gates with audit trail |
| System Health & Diagnostics | `/api/admin/health`, `/api/admin/diagnostics` | GET | Existing Authoritative | PostgreSQL pool, Redis/in-memory cache, Bunny Stream |
| Dynamic Homepage Rows | `/api/admin/homepage` | GET, POST | Existing Authoritative | 8-Course shelf limit (DEC-025); audience filters |
| Membership Quotas & Comparison | `/api/admin/membership-comparison` | GET, POST | Existing Authoritative | DEC-030 baseline initial/renewal allowances |
| Promotional Offers & Coupons | `/api/admin/offers` | GET, POST | Existing Authoritative | Discount percentages, coupon codes, expiration |
| Multi-Rail Payments Ledger | `/api/admin/payments` | GET | Existing Authoritative | Row-locked order status query |
| Approve Wire Transfer | `/api/admin/payments/orders/[id]/approve-transfer` | POST | Existing Authoritative | Atomic order completion; wallet/membership credit |
| Reject Wire Transfer | `/api/admin/payments/orders/[id]/reject-transfer` | POST | Existing Authoritative | Transitions order to CANCELLED; records reason |
| Platform Bank Accounts | `/api/admin/payments/bank-accounts` | GET, POST | Existing Authoritative | Wire transfer receiving accounts |
| Loyalty Points Adjustment | `/api/admin/loyalty/adjust` | POST | Existing Authoritative | Manual points debit/credit with audit note |
| Loyalty Program Settings | `/api/admin/loyalty/settings` | GET, POST | Existing Authoritative | Referral points reward rules |
| Rewards Catalog Management | `/api/admin/rewards` | GET, POST | Existing Authoritative | Reward catalog item creation & points pricing |
| Reward Redemptions Queue | `/api/admin/rewards/redemptions` | GET, POST | Existing Authoritative | Fulfillment state transitions |
| Platform Regional Settings | `/api/admin/settings` | GET, POST | Existing Authoritative | Currency rates, contact emails, Discord URLs |
| Staff Roster & Roles | `/api/admin/staff`, `/api/admin/staff/roles` | GET, POST | Existing Authoritative | RBAC role assignment & branch association |
| Break-Glass Emergency Grant | `/api/admin/staff/break-glass` | POST | Existing Authoritative | Time-bounded privilege escalation with dual-log |
| Support Ticket Queue | `/api/admin/support` | GET | Existing Authoritative | Multi-agent ticket queue with SLA indicators |
| Support Ticket Staff Reply | `/api/admin/support` (POST/PATCH) | POST | Existing Authoritative | Internal notes vs external messages |
| Support Attachment Purge | `/api/admin/support/attachments/purge` | POST | Existing Authoritative | Explicit execution of expired attachment deletion |
| Student Directory & Search | `/api/admin/users` | GET | Existing Authoritative | Filter by status, search by query, pagination |
| Single User 360 View | `/api/admin/users/[id]` | GET | Existing Authoritative | Deep profile, hardware sessions, wallet, courses |
| User Status Mutation | `/api/admin/users/[id]` | PATCH | Existing Authoritative | Account activation, suspension, rejection |
| User Wallet Credit/Debit | `/api/admin/users/[id]/wallet` | POST | Existing Authoritative | Admin direct wallet adjustments with row locks |
| User Manual Enrollment | `/api/admin/users/[id]/courses` | POST | Existing Authoritative | Complimentary enrollment grant (ad-exempt DEC-029) |
| Bunny Video Library Sync | `/api/admin/videos/bunny/library` | GET | Existing Authoritative | Direct query of Bunny Stream collection 763761 |

---

## 4. Stage 1 Execution Plan (Prototype Studio & Visual Proofs)

1. **Prototype Studio Development**:
   - Location: `prototypes/phase-2-8-batch-5/index.html`
   - Build a comprehensive, self-contained single-page prototype containing interactive tabs for all 12 operational domains.
   - Include realistic mock data matching genuine backend schemas (`User`, `Order`, `Course`, `SupportTicket`, `AuditLog`, `MembershipTier`).
   - Support dark mode and light mode toggle with Sovereign Amethyst color tokens.
   - Include interactive modals (Approve Wire, Reject Wire, Edit Course, 360 User Inspector, Break-Glass Trigger, Status Mutation).

2. **Automated Visual Capture Battery**:
   - Script: `scripts/capture_batch_5_screenshots.ts`
   - Capture at least **36 high-resolution visual proofs** across 4 responsive viewports:
     * Desktop Widescreen: 1920x1080 (Dark & Light)
     * Desktop Standard: 1440x900 (Dark & Light)
     * Tablet: 768x1024 (Dark & Light)
     * Mobile: 375x812 (Dark & Light)
   - Store proofs in `prototypes/phase-2-8-batch-5/screenshots/`.

3. **Stage 1 Verification & Contract Audit Report**:
   - Deliver comprehensive audit confirming exact contract mapping, zero hardcoded prototype data in production code, responsive ergonomics, and complete isolation of the Codex workspace.

---

## 5. Non-Destructive Invariants & Rule 18 Safeguards

- **Zero Backend Mutation**: No modifying API routes, Prisma schemas, or business services during Stage 1.
- **Physical Release Gates 1–4**: Remain **OPEN / BLOCKED**. Zero production deployments to Contabo VPS (`169.58.74.10`), zero production DB migrations, zero desktop installer releases.
- **Dual-Track Workspace Isolation**: Codex workspace `E:\AI Ideas\Edclipse-Codex-UI` remains strictly unread, untouched, and unedited (0 reads, 0 writes).
- **Founder Review Gate**: Antigravity will stop execution upon delivery of this plan and await explicit founder approval before starting Stage 1 prototype creation.

---

## 6. Stage 2 Implementation & Verification Summary (Completed October 22, 2026)

### Implementation Deliverables
- Modernized all 22 administrative routes across 12 operational domains to Sovereign Amethyst dual-theme canvas (`dark:bg-[#09090d]`, `bg-[#f9f8f6]`) and DEC-020 36-40px high-density tables (`h-10 / py-2 px-4`).
- Modernized administrative navigation shell (`src/app/admin/layout.tsx` and `src/components/admin/AdminNav.tsx`) with collapsible sidebar (72px to 260px) and domain groupings.
- Modernized all 12 supporting modals/drawers: Command Palette, Locked Control, Approval Center, Break Glass Banner, Branch Ceiling Modal, Bunny Bulk Import, Bunny Video Picker, Console Access Designer, Custom Role Builder, Lecture Subtitles Modal, SLA Policy Modal, Staff 360 Drawer, and Team Archive Modal.
- Preserved 100% of existing backend routes (`/api/admin/*`), Prisma schema, and PostgreSQL database tables. Zero backend modifications or schema mutations.
- Preserved RBAC 4.0 capability gating: persona switching controls are strictly excluded from production code.

### Verification Battery
- **TypeScript**: `npx tsc --noEmit` passed with **0 errors**.
- **Next.js Production Build**: `pnpm build` compiled successfully in 6.4s; all 39 static and dynamic routes generated cleanly.
- **Comprehensive Batch 5 Regression Battery**: `tests/test_phase_2_8_batch_5_admin_staff_console_regression.ts` passed **40/40 assertions across 16 gates 100% green**.
- **Cumulative Phase 2.8 Regression Assertions**: **281/281 PASSED, 0 FAILED**.
- **CodeRabbit Review Remediation**: Resolved all 24 findings against main branch diff across text contrast, Tailwind variant prefixes, and production error boundaries. Zero blocking findings remain.

### Rule 18 Safeguards & Physical Release Gates
- Gate 1 (Production Contabo VPS Deployment): **OPEN / BLOCKED** (Zero deployments).
- Gate 2 (Production Database Migrations): **OPEN / BLOCKED** (Zero DDL/migrations).
- Gate 3 (Production Storage Writes): **OPEN / BLOCKED** (Zero bucket mutations).
- Gate 4 (Desktop Standalone Installer): **OPEN / BLOCKED** (Zero releases).


---

## 7. Milestone Closure, Archival & Squash-Merge (Completed October 22, 2026)

### Archival Preservation & Pull Request Delivery
- **Pre-Merge Verified Commit**: `5407111dc74c905ebfa4ef8b6b4afd2b7058cc16`
- **Archival Branch**: `archive/antigravity-sovereign-amethyst-batch-5-admin-staff-console`
- **Annotated Release Tag**: `v1.20.0-batch5-sovereign-amethyst-verified` (referencing `5407111dc74c905ebfa4ef8b6b4afd2b7058cc16`)
- **Pull Request**: [PR #35](https://github.com/immgroot/Edclipse/pull/35) — **SQUASH-MERGED & CLOSED**
- **Squash-Merge Commit on main**: `262eea5c1c592ea07422f993391b484c42f6e9f3`
- **Pre-Merge CI Run**: [#39735261118](https://github.com/immgroot/Edclipse/actions/runs/39735261118) — **100% GREEN** (29/29 steps passed)
- **Post-Merge CI Run**: [#39736635631](https://github.com/immgroot/Edclipse/actions/runs/39736635631) — **100% GREEN** (29/29 steps passed on PostgreSQL 16 Alpine container)
- **CodeRabbit Review**: All 24 findings remediated; 0 unresolved review threads.
- **Cumulative Phase 2.8 Assertions**: **281/281 PASSED, 0 FAILED**.

### Reconciled Rule 18 Physical Release Gates Status
- **Gate 1**: Production VPS Deployment (`169.58.74.10`) — **LOCKED / BLOCKED**
- **Gate 2**: Production Database Schema Migrations / DDL — **LOCKED / BLOCKED**
- **Gate 3**: Production Bunny Storage & Stream CDN — **LOCKED / BLOCKED**
- **Gate 4**: Desktop Standalone Installer Publishing (NSIS/MSI) — **LOCKED / BLOCKED**
