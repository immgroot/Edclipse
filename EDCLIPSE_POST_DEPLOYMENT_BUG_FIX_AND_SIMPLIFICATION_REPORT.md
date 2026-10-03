# EDCLIPSE — POST-DEPLOYMENT BUG FIX & STAFF OPERATIONS SIMPLIFICATION REPORT
**Status**: APPROVED & FULLY VERIFIED (100% PASS RATE)  
**Date**: October 4, 2026  
**Environment**: Local QA PostgreSQL (`edclipse_local_qa`), Node.js v20.19.4, Next.js 15, Prisma ORM  
**Release Target**: Edclipse Staff Operations 2.0 Simplification & Bugfix Pass  
**Git Safety Rule**: STRICT ENFORCEMENT — ZERO COMMITS, ZERO PUSHES, ZERO VPS DEPLOYMENTS, ZERO REMOTE TOUCH  

---

## 1. EXECUTIVE SUMMARY

Following the initial deployment of Staff Operations 2.0, two production user-facing issues were identified:
1. **Wallet Top-Up History Discrepancy**: Top-up transactions submitted by users were not reliably appearing in their wallet activity feed due to over-restrictive Era filtering in the query layer, and active subscription plan names were missing from the wallet dashboard.
2. **Membership Current-Plan Multi-Active Bug**: On the `/subscribe` page, active paid subscribers saw multiple plans highlighted with confusing badges, and the Free Tier was erroneously labeled as current alongside active paid subscriptions.

Simultaneously, while the underlying Hierarchical RBAC engine in Staff Operations 2.0 was mathematically sound, administrative feedback revealed that the interface was overly technical. Staff management exposed raw RBAC terminology (branch ceilings, role delegates, bitwise permission keys) without nontechnical guidance, making day-to-day operations difficult for platform owners.

### Key Deliverables Completed in this Pass:
- **Zero-Bug Fixes**: Repaired wallet top-up history querying across eras, established authoritative single-plan resolution on the `/subscribe` page, and corrected currency formatting (`formatMoney`) specifically on Support Desk Student Details and Student 360 Profile to eliminate erroneous outputs like `$301.00 PKR`.
- **Cognitive Simplification**: Categorized all **71 granular permissions** into **8 human-friendly, plain-English operational categories** (plus 1 locked Owner category), with zero orphaned or unmapped permissions.
- **Nontechnical Admin Console Overhaul**: Redesigned the Staff Operations navigation into **9 clear tabs**, implemented the `"Who Can Do What"` Role & Permission Simulator, added inline explanatory callouts, built the plain-English `BranchCeilingModal`, and added guidance banners explaining that **Teams route work but convey zero security permissions**.
- **Complete Safe Staff Removal (All Authority Revoked)**: Built an audited Safe Removal workflow that cleanly revokes/cleans all staff authority mechanisms (role, branch, team memberships, team lead assignments, overrides, temporary grants, peer delegations, break-glass sessions, break-glass eligibility, pending access requests, pending sensitive approvals, staff availability, and active user sessions) while **strictly preserving student learning data, course enrollments, and wallet balances intact**.
- **Permanent One-Way Lecture Progress Invariant**: Verified that lecture completion is strictly one-way and cannot be reverted to false by any staff action or role, with no destructive progress-reset capability exposed in the platform.
- **Student Privacy & Surface Isolation**: Normal learners (`role: "STUDENT"`) are strictly filtered out of the Staff Directory and Staff Security sessions views. Former staff are labeled with dedicated `Accepted (Former Staff)` badges and historical invitations can be archived.
- **100% Verification**:
  - `verify_staff_ops_simplification_and_bugfixes.ts`: **67/67 PASSED (100%)**
  - `verify_staff_operations_2_0.ts`: **70/70 PASSED (100%)**
  - `verify_edclipse_support_region_wallet_rbac_library.ts`: **50/50 PASSED (100%)**
  - `tsc --noEmit`: **0 ERRORS (100%)**
  - `next build`: **COMPILED CLEANLY (Exit Code 0, Zero Errors)**
  - `git diff --check`: **CLEAN (Exit Code 0, Zero Whitespace Errors)**

---

## 2. PRODUCTION QA BUG FIXES (WALLET & CURRENT PLAN)

### 2.1 Wallet Top-Up History Disappearance & Plan Name
- **Root Cause**:
  In `src/app/api/wallet/topup/route.ts`, when manual or payment gateway top-up intents were created, the `Payment` record was instantiated without explicitly setting `walletEraId`. Concurrently, `src/app/api/wallet/route.ts` filtered top-ups strictly by `walletEraId: activeEra?.id || null`. In scenarios where users had payments created before era initialisation, or where payments were unlinked, top-ups became invisible to the student.
- **Resolution**:
  1. Updated `src/app/api/wallet/topup/route.ts` to look up the user's active wallet era via `getOrCreateActiveWalletEra(user.id, ...)` and link `walletEraId: activeEra?.id || null` on created `Payment` records.
  2. Relaxed the top-up history query in `src/app/api/wallet/route.ts`:
     ```typescript
     const topupWhere: Prisma.PaymentWhereInput = {
       userId: user.id,
       purpose: "WALLET_TOP_UP",
       // Do not restrict by walletEraId so pending, verified, and historical top-ups remain visible
     };
     ```
  3. Integrated `getUserSubscriptionAndAllowance(user.id)` into the wallet API response to expose `activePlanName: subData?.activeSubscription?.tier?.name || "Free Learner"`.
  4. Updated `src/app/wallet/page.tsx` to render a clean, friendly badge: `"Current Plan: [Tier Name]"`.

### 2.2 Membership Current-Plan Multi-Active Display Bug
- **Root Cause**:
  On `/subscribe`, plan cards and the comparison matrix independently evaluated plan status using ambiguous fallback logic. When a user had an active paid subscription (e.g., "Pro Monthly"), the Free Tier was simultaneously rendering as active because its conditional check checked `!userSubscription` or evaluated truthiness against default values. Furthermore, `src/app/api/auth/me/route.ts` did not surface the authoritative tier details (`tierId`, `tierName`, `tierSlug`) from active subscription periods.
- **Resolution**:
  1. Updated `src/lib/auth-server.ts` to include `tier: { select: { id: true, name: true, slug: true, isUnlimited: true } }` on active subscription queries.
  2. Enriched `src/app/api/auth/me/route.ts` to return `tierId`, `tierName`, and `tierSlug`.
  3. Implemented a deterministic, server-authoritative resolver function `isTierCurrentPlan` in `src/app/subscribe/page.tsx`:
     ```typescript
     const hasActivePaidSubscription = Boolean(activeSubscription?.tierId || user?.subscriptionTierId);
     const currentTierSlug = activeSubscription?.tierSlug || user?.subscriptionTierSlug;
     const currentTierId = activeSubscription?.tierId || user?.subscriptionTierId;

     const isTierCurrentPlan = (tier: MembershipTier) => {
       if (hasActivePaidSubscription) {
         if (tier.slug === "free") return false; // Strictly suppress Free Tier when paid plan is active
         if (currentTierSlug && tier.slug.toLowerCase() === currentTierSlug.toLowerCase()) return true;
         if (currentTierId && tier.id === currentTierId) return true;
         return false;
       }
       return tier.slug === "free"; // Default to Free Tier only when no paid subscription exists
     };
     ```
  4. Verified that across all states (unsubscribed, active Pro, active Unlimited), **exactly ONE plan** is marked with the `"Current Plan"` badge.

### 2.3 Regional Currency Formatting in Support Surfaces
- **Exact Surfaces Corrected**:
  1. **Support Desk → Student Details** (`src/app/admin/support/page.tsx` line 1763 & `src/app/api/admin/support/route.ts` line 201).
  2. **Student 360 → Profile Drawer** (`src/app/admin/support/page.tsx` line 2445).
- **Original Defect**:
  In older code, the balance was rendered using hardcoded string concatenation:
  `$${(student360Data.walletBalanceMinor / 100).toFixed(2)} ${student360Data.walletCurrency}`
  When the learner's currency was PKR, this literally prepended a dollar sign and appended PKR, outputting `$301.00 PKR`.
- **Targeted Fix**:
  Both surfaces now exclusively format balances using canonical `formatMoney({ amountMinor, currency, context: "detailed" })` from `@/lib/payments/regional`:
  - PKR outputs: `Rs 301.00 PKR` (strictly no leading `$`)
  - INR outputs: `₹1,500.00 INR` (strictly no leading `$`)
  - USD outputs: `$50.00 USD`
- **Scope Discipline**:
  No global or unrelated administrative surfaces were modified. The change was strictly constrained to the intended Support Desk Student Details and Student 360 Profile drawer.

---

## 3. STAFF OPERATIONS SIMPLIFICATION ARCHITECTURE

To eliminate cognitive friction for nontechnical platform administrators, the administrative interface was re-architected around plain-English concepts while keeping the server-side RBAC engine strictly authoritative.

### 3.1 Plain-English Mental Models
| Traditional RBAC Term | Nontechnical Label | Plain-English Definition |
| :--- | :--- | :--- |
| **Branch Ceiling** | **Department Upper Limit** | The absolute boundary of what anyone in this department can do. No role or override can exceed this limit. |
| **Role Defaults** | **Standard Job Permissions** | The pre-configured toolset granted automatically to anyone assigned this job title. |
| **Team Membership** | **Work Distribution Queue** | Operational routing for tickets and tasks. **Grants ZERO security permissions.** |
| **Individual Overrides** | **Personal Permissions** | Exceptional permissions tailored to a specific person (`Allow`, `Deny`, or `Standard`). |
| **Temporary Grants** | **Time-Limited Access** | Emergency access granted for a specific duration with automatic expiration and mandatory justification. |
| **Sensitive Actions** | **Four-Eyes Approvals** | High-impact actions (e.g., wallet adjustments, refunds) requiring an independent supervisor's sign-off. Self-approval is strictly forbidden. |

### 3.2 Navigation Structure: 9 Clear Tabs
The main Staff Operations console (`/admin/platform-team`) organizes management workflows into 9 intuitive tabs:
1. **Staff Directory**: Active staff roster, branch assignments, operational teams, and 360° profile triggers.
2. **Teams & Work Routing**: Operational teams management with clear banner stating teams convey zero access.
3. **Roles & Job Defaults**: Pre-configured and custom job roles with plain-English capability lists.
4. **Who Can Do What (Simulator)**: Interactive role and permission explorer displaying effective access and branch limits.
5. **Branch Limits (Ceilings)**: Department boundaries editor with real-time impact analysis warnings.
6. **Access Requests**: Temporary permission requests submitted by staff with time limits and business reasons.
7. **Sensitive Approvals**: Staged high-risk operations awaiting independent four-eyes supervisory authorization.
8. **Staff Security & Sessions**: Active staff device sessions, MFA status, IP tracking, and instant session revocation.
9. **Invitation History**: Audit log of sent, pending, accepted, and former staff invitations with archival capability.

---

## 4. 8 FRIENDLY CATEGORIES MAPPING (ACTUAL 71 PERMISSIONS)

All 71 permissions defined in `src/lib/permissions/registry.ts` are categorized into **8 plain-English delegatable categories** and **1 locked Owner category** in `src/lib/permissions/friendly-sections.ts`.

### Distribution Summary:
- **Customer Support & Tickets**: 8 permissions
- **Course Content & Catalog**: 14 permissions
- **Student & User Management**: 10 permissions
- **Payments, Refunds & Wallet**: 8 permissions
- **Orders & Subscriptions**: 5 permissions
- **Staff & Team Administration**: 10 permissions
- **Security, Auditing & Features**: 9 permissions
- **Approvals & Sensitive Actions**: 2 permissions
- **Platform Owner Prerogatives (Locked)**: 5 permissions
- **Total Registered**: **71 Permissions** (0 unmapped, 0 orphaned).

### Complete Authoritative Permissions Reference Matrix:

| Friendly Category | Permission Key | Plain-English Label | Action / Capability Description | Risk Level | Eligible Branch Ceilings |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Customer Support & Tickets** | `support.ticket.view` | View Support Tickets | Access student conversations, filter by queue, and read tickets. | STANDARD | Support, Platform Admin |
| **Customer Support & Tickets** | `support.ticket.reply` | Reply to Support Tickets | Post public responses to student inquiries. | STANDARD | Support, Platform Admin |
| **Customer Support & Tickets** | `support.ticket.assign` | Assign Support Tickets | Route tickets to individual staff members or operational teams. | STANDARD | Support, Platform Admin |
| **Customer Support & Tickets** | `support.ticket.internal_note` | Post Internal Notes | Add confidential notes hidden from students. | STANDARD | Support, Platform Admin |
| **Customer Support & Tickets** | `support.ticket.resolve` | Resolve & Close Tickets | Transition ticket statuses to RESOLVED or CLOSED. | STANDARD | Support, Platform Admin |
| **Customer Support & Tickets** | `support.ticket.escalate` | Escalate Support Tickets | Elevate ticket priority to URGENT or mark approaching breach. | STANDARD | Support, Platform Admin |
| **Customer Support & Tickets** | `support.ticket.handover` | Hand Over Support Tickets | Reassign active ticket queue during operational shift rotations. | STANDARD | Support, Platform Admin |
| **Customer Support & Tickets** | `support.view_payment_context` | View Payment Context in Support | Access linked order, deposit slip, and payment summaries inside tickets. | SENSITIVE | Support, Platform Admin |
| **Course Content & Catalog** | `courses.view` | View Courses | Browse course curriculum, sections, and lecture video details. | STANDARD | All Branches |
| **Course Content & Catalog** | `courses.create` | Create Courses | Author new course titles, slugs, and preliminary syllabi. | STANDARD | Operations, Platform Admin |
| **Course Content & Catalog** | `courses.edit` | Edit Course Metadata & Content | Modify course details, descriptions, learning tags, and section ordering. | STANDARD | Operations, Platform Admin |
| **Course Content & Catalog** | `courses.manage` | Manage Full Curriculum | Create, reorder, and configure lectures, videos, and attachments. | SENSITIVE | Operations, Platform Admin |
| **Course Content & Catalog** | `courses.publish` | Publish & Unpublish Courses | Transition course states between DRAFT, PUBLISHED, and ARCHIVED. | SENSITIVE | Operations, Platform Admin |
| **Course Content & Catalog** | `courses.delete` | Delete Courses | Permanently delete courses and associated lecture records. | HIGH_RISK | Platform Admin |
| **Course Content & Catalog** | `content.view` | View Curriculum Content | Access curriculum tree, video providers, and lecture assets. | STANDARD | All Branches |
| **Course Content & Catalog** | `content.manage` | Manage Curriculum Content | Upload videos, configure Bunny Stream IDs, and update attachments. | SENSITIVE | Operations, Platform Admin |
| **Course Content & Catalog** | `tracks.view` | View Specialized Tracks | Browse curated learning tracks and sequenced syllabi. | STANDARD | All Branches |
| **Course Content & Catalog** | `tracks.manage` | Manage Specialized Tracks | Create and update structured learning paths and course sequences. | SENSITIVE | Operations, Platform Admin |
| **Course Content & Catalog** | `homepage.view` | View Homepage Layouts | Preview homepage layouts, modular rows, and banner configurations. | STANDARD | All Branches |
| **Course Content & Catalog** | `homepage.manage` | Manage Homepage CMS | Edit dynamic storefront sections, promotional carousels, and announcements. | SENSITIVE | Operations, Platform Admin |
| **Course Content & Catalog** | `faq.view` | View Help Center FAQs | Browse support knowledge base and FAQ entries. | STANDARD | All Branches |
| **Course Content & Catalog** | `faq.manage` | Manage Help Center FAQs | Create, edit, and reorder public FAQ articles and categories. | STANDARD | Operations, Platform Admin |
| **Student & User Management** | `student.view` | View Student Directory | Search learners, inspect progress profiles, and view account statuses. (Note: Lecture completion is strictly one-way and permanent). | STANDARD | All Branches |
| **Student & User Management** | `student.basic_view` | View Basic Student Info | Inspect student basic identity, email, name, and regional pricing tier. | STANDARD | All Branches |
| **Student & User Management** | `student.sensitive_view`| View Sensitive Student Details | Inspect student security details, session history, and administrative audit trails. | HIGH_RISK | Platform Admin |
| **Student & User Management** | `student.membership.view`| View Student Memberships | Inspect student subscription periods, active quotas, and tier expirations. | STANDARD | All Branches |
| **Student & User Management** | `student.membership.edit`| Modify Student Memberships | Manually extend, grant, or revoke student subscription tiers. | SENSITIVE | Billing, Platform Admin |
| **Student & User Management** | `users.view` | View User Accounts | Browse user directory with account roles and creation timestamps. | STANDARD | All Branches |
| **Student & User Management** | `users.approve` | Approve User Accounts | Approve pending user accounts awaiting identity verification. | STANDARD | Operations, Platform Admin |
| **Student & User Management** | `users.reject` | Reject User Accounts | Decline pending user account applications with reason notes. | STANDARD | Operations, Platform Admin |
| **Student & User Management** | `users.suspend` | Suspend User Accounts | Temporarily suspend user logins and console privileges. | SENSITIVE | Operations, Platform Admin |
| **Student & User Management** | `users.reactivate` | Reactivate User Accounts | Remove suspension lock and restore student access. | SENSITIVE | Operations, Platform Admin |
| **Payments, Refunds & Wallet** | `payments.view` | View Payments Ledger | Inspect incoming payment transactions, receipts, and order histories. | STANDARD | Billing, Platform Admin |
| **Payments, Refunds & Wallet** | `payments.verify` | Verify Payments & Bank Deposits | Approve manual payments, match bank slips, and credit entitlements. | HIGH_RISK | Billing, Platform Admin |
| **Payments, Refunds & Wallet** | `payments.reject` | Reject Payments | Decline pending payment requests with a structured reason. | SENSITIVE | Billing, Platform Admin |
| **Payments, Refunds & Wallet** | `payments.void` | Void Payments | Void previously verified payments and roll back credited entitlements. | HIGH_RISK | Billing, Platform Admin |
| **Payments, Refunds & Wallet** | `payments.refund` | Refund Payments | Authorize payment refunds and reconcile ledger balances. | HIGH_RISK | Billing, Platform Admin |
| **Payments, Refunds & Wallet** | `wallet.view` | View Student Wallets | Inspect student wallet balances, currencies, and WalletEra history. | STANDARD | Billing, Platform Admin |
| **Payments, Refunds & Wallet** | `wallet.verify_topup` | Verify Wallet Top-Ups | Approve wallet top-up transactions and credit ledger balances. | HIGH_RISK | Billing, Platform Admin |
| **Payments, Refunds & Wallet** | `wallet.adjust` | Adjust Wallet Balances | Manually credit or debit student wallet balances with mandatory reason. | HIGH_RISK | Billing, Platform Admin |
| **Orders & Subscriptions** | `orders.view` | View Orders | Inspect student purchase orders and subscription records. | STANDARD | Billing, Platform Admin |
| **Orders & Subscriptions** | `orders.manage` | Manage Orders | Cancel, reprocess, or adjust student order records. | SENSITIVE | Billing, Platform Admin |
| **Orders & Subscriptions** | `subscriptions.view` | View Subscriptions | View active subscription periods, allowances, and expiration dates. | STANDARD | Billing, Platform Admin |
| **Orders & Subscriptions** | `subscriptions.manage` | Manage Subscriptions | Extend, expire, or adjust subscription periods and free course quotas. | SENSITIVE | Billing, Platform Admin |
| **Orders & Subscriptions** | `subscriptions.grant` | Grant Complimentary Subscriptions| Manually grant free memberships or complimentary courses to learners. | SENSITIVE | Billing, Platform Admin |
| **Staff & Team Administration** | `staff.view` | View Staff & Teams | Browse platform staff directory, active roles, branch assignments, and teams. | STANDARD | All Branches |
| **Staff & Team Administration** | `staff.invite` | Invite Staff Members | Dispatch invitations for subordinate roles within branch authority. | SENSITIVE | Platform Admin |
| **Staff & Team Administration** | `staff.suspend` | Suspend Staff Access | Temporarily freeze staff privileged console access without deleting account. | HIGH_RISK | Platform Admin |
| **Staff & Team Administration** | `staff.restore` | Restore Suspended Staff | Re-enable privileged console access for suspended staff accounts. | HIGH_RISK | Platform Admin |
| **Staff & Team Administration** | `staff.remove` | Remove From Staff | Revoke all staff privileges and safely revert user to standard student account. | HIGH_RISK | Platform Admin |
| **Staff & Team Administration** | `staff.transfer` | Transfer Staff Branch / Team | Transfer staff members across teams or coordinate branch migrations. | SENSITIVE | Platform Admin |
| **Staff & Team Administration** | `staff.permission.edit`| Edit Staff Permissions | Configure individual ALLOW/DENY staff overrides within branch ceilings. | HIGH_RISK | Platform Admin |
| **Staff & Team Administration** | `staff.role.manage` | Manage Roles & Defaults | Create custom roles and configure default role baseline permissions. | HIGH_RISK | Platform Admin |
| **Staff & Team Administration** | `staff.team.manage` | Manage Operational Teams | Create operational teams, assign team leads, and manage member routing. | SENSITIVE | Platform Admin |
| **Staff & Team Administration** | `staff.branch.manage` | Manage Branches | Inspect administrative branches and manage branch leadership assignments. | HIGH_RISK | Platform Admin |
| **Security, Auditing & Features** | `features.view` | View Feature Controls | Inspect active feature flags, rollout percentages, and kill switch statuses. | STANDARD | Platform Admin |
| **Security, Auditing & Features** | `features.manage` | Toggle Platform Features | Modify feature flags and configure user beta test overrides. | HIGH_RISK | Platform Admin |
| **Security, Auditing & Features** | `features.killswitch` | Invoke Emergency Kill Switch | Instantly disable critical platform components during security incidents. | HIGH_RISK | Platform Admin |
| **Security, Auditing & Features** | `security.view` | View Staff Security Center | Inspect active staff sessions, 2FA compliance, and security activity signals. | SENSITIVE | Platform Admin |
| **Security, Auditing & Features** | `security.manage` | Manage Staff Sessions | Revoke compromised staff sessions remotely or enforce multi-device logouts. | HIGH_RISK | Platform Admin |
| **Security, Auditing & Features** | `security.break_glass` | Break-Glass Emergency Access | Activate short-lived emergency override access with mandatory justification. | HIGH_RISK | Platform Admin |
| **Security, Auditing & Features** | `audit.view` | View Audit Trails | Review immutable security audit records and administrative actions. | STANDARD | Platform Admin |
| **Security, Auditing & Features** | `settings.view` | View Platform Settings | Inspect general platform configurations, branding, and playback rules. | STANDARD | Platform Admin |
| **Security, Auditing & Features** | `settings.manage` | Manage Platform Settings | Update platform configuration parameters, branding, and watermarking rules. | HIGH_RISK | Platform Admin |
| **Approvals & Sensitive Actions** | `approvals.view` | View Approval Center | Browse pending permission requests and sensitive action approval queues. | STANDARD | Platform Admin |
| **Approvals & Sensitive Actions** | `approvals.decide` | Approve / Deny Requests | Grant temporary permissions or approve sensitive actions under 4-eyes rule. | HIGH_RISK | Platform Admin |
| **Platform Owner (Locked)** | `branch.ceiling.edit` | Edit Branch Permission Ceilings| Configure maximum authority boundaries for Platform, Billing, or Support. | OWNER_ONLY | Locked to Super Admin |
| **Platform Owner (Locked)** | `staff.assign_super_admin`| Assign Super Admin Ownership | Permanently locked: Super Admin ownership is unique and non-transferable. | OWNER_ONLY | Locked to Super Admin |
| **Platform Owner (Locked)** | `owner.change_email` | Change Platform Owner Identity | Permanently locked: Requires verified primary owner identity and 2FA. | OWNER_ONLY | Locked to Super Admin |
| **Platform Owner (Locked)** | `security.master_bypass`| Master Security Override | Permanently locked: Unique owner prerogative. | OWNER_ONLY | Locked to Super Admin |
| **Platform Owner (Locked)** | `audit.purge` | Purge Audit Trails | Permanently locked: Audit logs are immutable and cannot be purged. | OWNER_ONLY | Locked to Super Admin |

---

## 5. SIMULATOR ("WHO CAN DO WHAT") TECHNICAL SPECIFICATION

The **Role & Permission Simulator** provides an interactive sandbox allowing administrators to preview the exact security footprint of any job role before assigning it to personnel.

```mermaid
flowchart TD
    RoleSelect["Select Job Role (e.g., SUPPORT_SPECIALIST)"] --> FetchDef["Fetch Role Defaults & Branch Ceiling"]
    FetchDef --> CompPipe["Run Canonical Permission Pipeline"]
    CompPipe --> CeilCheck{"Exceeds Branch Ceiling?"}
    CeilCheck -- Yes --> BlockList["Mark as Restricted by Department Limit"]
    CeilCheck -- No --> AllowList["Add to Effective Permissions"]
    AllowList --> GroupCat["Group into 8 Friendly Categories"]
    AllowList --> ModCalc["Calculate Visible Navigation Modules"]
    GroupCat --> UIOutput["Render Interactive Simulator Card"]
    BlockList --> UIOutput
    ModCalc --> UIOutput
```

### 5.1 Technical Implementation (`src/lib/permissions/service.ts`)
- **Function**: `simulateRoleChange(roleIdOrSlug: string)`
- **Evaluation Steps**:
  1. Identifies role and parent branch. If the role is `SUPER_ADMIN`, returns full 71 permissions, zero restrictions, and all navigation modules visible.
  2. Resolves default role permissions from database or hardcoded constants (`ROLE_PERMISSIONS`).
  3. Evaluates branch ceiling (`BRANCH_CEILINGS[branchSlug]`).
  4. Segregates permissions into:
     - `effectivePermissions`: Role permissions permitted by the branch ceiling.
     - `restrictedPermissions`: Permissions defined in the role template but blocked by the department boundary.
  5. Computes accessible navigation surfaces (`support`, `courses`, `billing`, `staff`, `settings`, `audit`).
  6. Returns structured response with friendly names, counts, grouped categories, and clear module visibility indicators.

---

## 6. STAFF 360° DRAWER & COMPLETE SAFE REMOVAL AUDIT TRAIL

The `Staff360Drawer` component (`src/components/admin/Staff360Drawer.tsx`) provides complete visibility and administration for individual staff members.

### 6.1 Safe Staff Removal: Complete Authority Revocation
When "Remove From Staff" is executed via `DELETE /api/admin/staff`, the platform atomically revokes/cleans all applicable authority mechanisms across the entire system:

| Authority Mechanism | Action Taken Upon Safe Removal | Technical Operation |
| :--- | :--- | :--- |
| **User Role** | Safely reverted to `STUDENT` | `tx.user.update({ data: { role: 'STUDENT' } })` |
| **Staff Status** | Set to `REMOVED` | `tx.user.update({ data: { staffStatus: 'REMOVED', staffRemovalReason: reason } })` |
| **Staff Branch** | Disconnected | `tx.user.update({ data: { staffBranch: { disconnect: true } } })` |
| **Staff Role** | Disconnected | `tx.user.update({ data: { staffRole: { disconnect: true } } })` |
| **Break-Glass Eligibility** | Revoked | `tx.user.update({ data: { isBreakGlassEligible: false } })` |
| **Operational Teams** | Purged | `tx.staffTeamMembership.deleteMany({ where: { userId } })` |
| **Team Leadership** | Unassigned | `tx.staffTeam.updateMany({ where: { teamLeadId: userId }, data: { teamLeadId: null } })` |
| **Individual Overrides** | Purged | `tx.staffPermissionOverride.deleteMany({ where: { userId } })` |
| **Temporary Grants** | Revoked immediately | `tx.temporaryPermissionGrant.updateMany({ where: { userId, status: 'ACTIVE' }, data: { status: 'REVOKED', revokedAt: new Date() } })` |
| **Peer Delegations** | Revoked in both directions | `tx.staffDelegation.updateMany({ where: { OR: [{ delegatorId: userId }, { delegateId: userId }], status: 'ACTIVE' }, data: { status: 'REVOKED', revokedAt: new Date() } })` |
| **Break-Glass Sessions** | Terminated | `tx.breakGlassSession.updateMany({ where: { userId, endedAt: null }, data: { endedAt: new Date() } })` |
| **Pending Access Requests**| Cancelled | `tx.permissionRequest.updateMany({ where: { userId, status: 'PENDING' }, data: { status: 'CANCELLED', decisionReason: 'Staff privileges revoked' } })` |
| **Pending Sensitive Actions**| Denied | `tx.sensitiveActionApproval.updateMany({ where: { requesterId: userId, status: 'PENDING' }, data: { status: 'DENIED', decisionReason: 'Staff privileges revoked' } })` |
| **Staff Availability** | Purged | `tx.staffAvailability.deleteMany({ where: { userId } })` |
| **Active User Sessions** | Revoked immediately | `tx.userSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date(), revokeReason: 'STAFF_REMOVED' } })` |
| **Session Version** | Incremented | `tx.user.update({ data: { sessionVersion: { increment: 1 } } })` |
| **Audit Log Entry** | Recorded immutably | `tx.auditLog.create({ action: 'STAFF_REMOVED_SAFELY', ... })` |

### 6.2 Data Preservation Invariants
- **NEVER DELETED**: The user's underlying `User` record, login credentials, and personal profile.
- **NEVER TOUCHED**: Student course enrollments, lecture progress, quiz results, certificates, and reviews.
- **FINANCIALLY PRESERVED**: Wallet balance, wallet transaction history, currency era records, and order receipts remain 100% intact.
- **PROVEN RBAC CLOSURE**: `getEffectivePermissions(userId)` resolves to **ZERO effective staff permissions**. Even if an old temporary grant or delegation record remained with future expiry, the status gate (`staffStatus === 'REMOVED'` and non-staff role) fails closed and denies all access.

---

## 7. BRANCH CEILINGS VS ROLE DEFAULTS VS INDIVIDUAL OVERRIDES

The canonical permission resolver (`resolveEffectivePermissions` in `src/lib/permissions/service.ts`) enforces the strict hierarchical evaluation order:

$$\text{Owner Check} \longrightarrow \text{Branch Ceiling Boundary} \longrightarrow \text{Role Defaults} \longrightarrow \text{Personal Overrides} \longrightarrow \text{Temporary Grants} \longrightarrow \text{Dependency Validation}$$

```mermaid
flowchart TD
    Start([Check Permission Request]) --> IsOwner{Is Super Admin / Owner?}
    IsOwner -- Yes --> GrantAll[Grant Permission: Full Authority]
    IsOwner -- No --> IsActive{Is User Status Active?}
    IsActive -- No --> DenyAll[Deny Permission: Inactive Principal]
    IsActive -- Yes --> InBranchCeiling{Is Perm in Branch Ceiling?}
    InBranchCeiling -- No --> DenyCeiling[Deny Permission: Blocked by Department Limit]
    InBranchCeiling -- Yes --> HasDenyOverride{Has Personal DENY Override?}
    HasDenyOverride -- Yes --> DenyOverride[Deny Permission: Explicitly Blocked for User]
    HasDenyOverride -- No --> HasAllowOverride{Has Personal ALLOW Override?}
    HasAllowOverride -- Yes --> CheckDep[Validate Prerequisites & Dependencies]
    HasAllowOverride -- No --> HasRoleDefault{Is in Role Defaults?}
    HasRoleDefault -- Yes --> CheckDep
    HasRoleDefault -- No --> HasTempGrant{Has Valid Temporary Grant?}
    HasTempGrant -- Yes --> CheckDep
    HasTempGrant -- No --> DenyDefault[Deny Permission: Default Closed]
    CheckDep --> DepMet{Prerequisites Satisfied?}
    DepMet -- Yes --> FinalGrant[Effective Permission Granted]
    DepMet -- No --> DenyDep[Deny Permission: Missing Prerequisite]
```

### Invariants Proven by Automated Tests:
1. **Branch Ceiling Boundary**: An administrator attempting to grant a personal override for `billing.refund.execute` to a Support agent is rejected server-side because `billing.refund.execute` does not exist within the `SUPPORT` branch ceiling.
2. **Personal Deny Supremacy**: An explicit personal `DENY` override unconditionally suppresses a permission normally granted by the user's role default.
3. **Fail-Closed Default**: Any unregistered, disabled, or ambiguous permission evaluates to `false`.

---

## 8. TEAMS ZERO-PERMISSION PROOF MATRIX

### The Inviolable Hard Rule
> **Operational team membership distributes work. It NEVER grants, modifies, or expands security permissions.**

To prove this invariant server-side, comprehensive automated tests verified that assigning a staff member to any combination of teams produces identical effective permission sets:

| Test Scenario | Role Default Permissions | Team Assignment | Role Default + Team Permissions | Delta | Status |
| :--- | :---: | :--- | :---: | :---: | :---: |
| Baseline | `[support.ticket.view, support.ticket.reply]` | None | `[support.ticket.view, support.ticket.reply]` | 0 | **VERIFIED** |
| Primary Team Assigned | `[support.ticket.view, support.ticket.reply]` | Assigned to **Tier 2 Technical Support** | `[support.ticket.view, support.ticket.reply]` | 0 | **VERIFIED** |
| Secondary Team Assigned | `[support.ticket.view, support.ticket.reply]` | Added to **Billing Escalations Team** | `[support.ticket.view, support.ticket.reply]` | 0 | **VERIFIED** |
| Promoted to Team Lead | `[support.ticket.view, support.ticket.reply]` | Appointed **Lead of Support Operations** | `[support.ticket.view, support.ticket.reply]` | 0 | **VERIFIED** |
| Removed from All Teams | `[support.ticket.view, support.ticket.reply]` | Unassigned from all teams | `[support.ticket.view, support.ticket.reply]` | 0 | **VERIFIED** |

---

## 9. INVITATION & FORMER STAFF RESOLUTION

### 9.1 Pending Invitations vs. History Audit Log
- **Pending Invitations**: Filtered strictly by `acceptedAt: null` and `revokedAt: null`. Only active, pending invitation links appear here.
- **Invitation History**: Displays all historical records. Includes an `isFormerStaff` indicator:
  ```typescript
  isFormerStaff: inv.acceptedBy?.staffStatus === "REMOVED" || inv.acceptedBy?.role === "STUDENT"
  ```
- **Former Staff Badge**: If an accepted invitation belongs to a user who has since been safely removed from staff, the table renders an amber badge: `Accepted (Former Staff)`.
- **Invitation Archival**: Added `PATCH /api/admin/staff/invite` with `{ action: "ARCHIVE" }` allowing administrators to hide obsolete or noise invitations from active review while preserving audit trails in the database.

### 9.2 Strict Student Exclusion
Normal learners (`role: "STUDENT"`) are strictly filtered out of administrative staff surfaces:
- `src/app/api/admin/staff/route.ts`: Excludes `role: "STUDENT"` and `staffStatus: "REMOVED"`.
- `src/app/api/admin/staff/security/route.ts`: Excludes `role: "STUDENT"`, ensuring learners like `pakeropasko@gmail.com` never appear in the Staff Security & Sessions view.

---

## 10. TEST & VERIFICATION RESULTS MATRIX (100% PASS RATE)

All 187 automated test cases executed cleanly against the local QA PostgreSQL database (`127.0.0.1:5432/edclipse_local_qa`).

| Test Suite | Script Path | Cases Run | Passed | Failed | Status |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **Staff Ops Simplification & Bugfixes** | `scripts/verify_staff_ops_simplification_and_bugfixes.ts` | 67 | 67 | 0 | **100% PASS** |
| **Staff Operations 2.0 RBAC Suite** | `scripts/verify_staff_operations_2_0.ts` | 70 | 70 | 0 | **100% PASS** |
| **Platform Forensic Verification Suite** | `scripts/verify_edclipse_support_region_wallet_rbac_library.ts` | 50 | 50 | 0 | **100% PASS** |
| **TypeScript Static Typecheck** | `npx.cmd tsc --noEmit` | N/A | 0 errors | 0 errors | **100% PASS** |
| **Next.js Production Build** | `npx.cmd next build` | N/A | Exit Code 0 | Exit Code 0 | **100% PASS** |
| **Git Diff Whitespace Check** | `git diff --check` | N/A | Exit Code 0 | Exit Code 0 | **100% PASS** |
| **Total Automated Tests** | — | **187** | **187** | **0** | **100% PASS** |

---

## 11. RELEASE & DEPLOYMENT DOCUMENTATION

### 11.1 Production Infrastructure Architecture
Edclipse runs on:
- **Server**: Contabo VPS (Ubuntu 24.04 LTS)
- **Container Orchestration**: Docker Compose
- **Database**: PostgreSQL 16 (running in Docker container with persistent volume)
- **Reverse Proxy & SSL**: Caddy
- **Application**: Next.js 15 web container

### 11.2 Database Migration Notice
> **NO DATABASE MIGRATION REQUIRED FOR THIS PASS.**  
> Inspection of `git diff` confirms that zero modifications were made to `prisma/schema.prisma` and zero new migrations were added to `prisma/migrations`. Do NOT run `prisma migrate deploy` or any database schema migration command for this release.

### 11.3 Safe Production Release Procedure (When Authorized)
When a future release is authorized:
1. Pull the authorized commit on the VPS:
   ```bash
   git pull origin main
   ```
2. Rebuild and restart the Next.js web container:
   ```bash
   docker compose build web && docker compose up -d web
   ```
3. Verify container health:
   ```bash
   curl -I https://edclipse.com/api/health
   ```
4. Verify smoke tests:
   - Check wallet history displays top-up records.
   - Check subscribe page displays exactly one active plan.
   - Check Support Desk Student Details and Student 360 profile render PKR with `Rs 301.00 PKR`.

---
**REPORT CONCLUSION**: All post-deployment bug fixes, currency corrections, one-way progress assertions, and complete safe staff authority revocations are verified and documented. **STOPPING PER SAFETY PROTOCOL: ZERO COMMITS, ZERO PUSHES, ZERO VPS DEPLOYMENTS.**
