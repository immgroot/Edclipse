# EDCLIPSE — STAFF & PERMISSIONS 3.2
## PERMISSION PRECISION, ADMIN UX & AUTHORIZATION CONSISTENCY FORENSIC AUDIT REPORT

**Release Candidate**: 3.2.0-RC2 (Corrected)  
**Baseline Git Commit**: `04d21fc32abf788fac6366f7d5787c05f44b5385` (Staff & Permissions 3.1 deployed)  
**Status**: LOCAL VERIFICATION COMPLETE — PENDING COMMIT & PUSH AUTHORIZATION  
**Safety Protocol**: ZERO COMMITS, ZERO PUSHES, ZERO PRODUCTION SSH, ZERO PRODUCTION DB MODIFICATIONS  

---

## 1. EXECUTIVE SUMMARY & RECOMPUTED 3.1 BASELINE

### 1.1 The 3.1 Baseline Discrepancy Investigation
During the initial 3.2 audit draft, default role counts were reported as:
`SUPPORT: 5, MODERATOR: 12, HEAD_MODERATOR: 22, ADMINISTRATOR: 43, HEAD_ADMINISTRATOR: 56, CO_FOUNDER: 57, FOUNDER: 75`.

A programmatic forensic evaluation of the verified production baseline commit `04d21fc32abf788fac6366f7d5787c05f44b5385` was executed using `scripts/compute_3_1_baseline.js`. The authoritative 3.1 counts were verified:

| Canonical Role | Production 3.1 Baseline (`04d21fc`) | Erroneous Initial Report | Variance | Root Cause Explanation |
| :--- | :---: | :---: | :---: | :--- |
| **SUPPORT** | **4** | 5 | +1 | `student.region.view` had been prematurely drafted into the working array |
| **MODERATOR** | **12** | 12 | 0 | Unchanged in baseline snapshot |
| **HEAD_MODERATOR** | **22** | 22 | 0 | Unchanged in baseline snapshot |
| **ADMINISTRATOR** | **42** | 43 | +1 | `student.region.view` had been prematurely drafted into the working array |
| **HEAD_ADMINISTRATOR** | **55** | 56 | +1 | `student.region.view` had been prematurely drafted into the working array |
| **CO_FOUNDER** | **56** | 57 | +1 | `student.region.view` had been prematurely drafted into the working array |
| **FOUNDER** | **75** | 75 | 0 | All 75 registered permissions active via Owner invariant |

**Discrepancy Root Cause**: During the transition from 3.1 to 3.2, `student.region.view` was introduced to split regional viewing from regional management. In the initial draft analysis script, the role arrays had already had `student.region.view` appended before taking the count snapshot, producing an artificial +1 across SUPPORT, ADMINISTRATOR, HEAD_ADMINISTRATOR, and CO_FOUNDER. The baseline has now been formally corrected and verified against git history.

---

## 2. REASSESSED SUPPORT DEFAULTS & LEAST PRIVILEGE

### 2.1 Frontline Support Default Role Definition (Exactly 3 Permissions)
To strictly adhere to least privilege, frontline Support agents do not receive course builder or regional pricing permissions by default. The canonical preset contains exactly **3 permissions**:

1. `support.ticket.view`: Read ticket conversation threads, message attachments, and customer inquiry history.
2. `support.ticket.reply`: Compose public replies and internal notes on assigned tickets.
3. `student.basic_view`: Inspect student display name, registered email, and active account status for basic customer verification.

### 2.2 Why `courses.view` and `student.region.view` are Excluded from Default Support
* **Exclusion of `courses.view`**:
  * *Operational Scope*: Frontline support resolves customer account inquiries, questions, and access issues. They do not manage curriculum structures, lecture ordering, or course drafts.
  * *Context Isolation*: A support ticket displaying a linked course already surfaces the course title in the ticket context without requiring the agent to have catalog browsing permissions (`courses.view`) or access to `/admin/courses`.
  * *Security Guarantee*: Prevents frontline personnel from inspecting unpublished/draft course metadata or video stream identifiers.
* **Exclusion of `student.region.view`**:
  * *Least Privilege*: Reveals geographic pricing tiers, country flags, and purchasing power parity classifications.
  * *Independent Assignability*: For support agents specifically dedicated to regional billing triage, `student.region.view` (and if qualified, `student.region.manage`) is granted via personal ALLOW overrides rather than granted blanket to all frontline staff.

---

## 3. ROLE DEFAULT TRANSFORMATION MATRIX (3.1 $\rightarrow$ 3.2)

| Canonical Role | 3.1 Baseline | Permissions Removed in 3.2 | Permissions Added in 3.2 | 3.2 Final Count | Least Privilege Rationale |
| :--- | :---: | :--- | :--- | :---: | :--- |
| **SUPPORT** | 4 | `courses.view` (-1) | *None* | **3** | Absolute least privilege: ticket view/reply + basic identity only. |
| **MODERATOR** | 12 | `tracks.view` (-1) | *None* | **11** | Obsolete tracks module removed; maintains content moderation boundary. |
| **HEAD_MODERATOR** | 22 | `tracks.view` (-1), `support.ticket.handover` (-1) | `users.sessions.view` (+1) | **21** | Obsolete permissions purged; gained session visibility to investigate multi-account abuse. |
| **ADMINISTRATOR** | 42 | `tracks.view` (-1), `tracks.manage` (-1), `support.ticket.handover` (-1) | `student.region.view` (+1), `membership.tiers.view` (+1), `membership.access_matrix.view` (+1), `users.sessions.view` (+1), `users.sessions.revoke` (+1) | **44** | Core platform administrator: gained audit visibility for memberships, regions, and compromised sessions. |
| **HEAD_ADMINISTRATOR** | 55 | `tracks.view` (-1), `tracks.manage` (-1), `support.ticket.handover` (-1) | `student.region.view` (+1), `membership.tiers.view` (+1), `membership.tiers.manage` (+1), `membership.access_matrix.view` (+1), `membership.access_matrix.manage` (+1), `users.sessions.view` (+1), `users.sessions.revoke` (+1) | **59** | Senior operational administrator: full operational management across curriculum, users, billing, sessions, and memberships. |
| **CO_FOUNDER** | 56 | `tracks.view` (-1), `tracks.manage` (-1), `support.ticket.handover` (-1) | *Same 7 additions as Head Admin* | **60** | Broad operational authority across all branches, excluding protected Founder-only controls. |
| **FOUNDER** | 75 | `tracks.view` (-1), `tracks.manage` (-1), `support.ticket.handover` (-1) | *All 7 new permissions* (+7) | **79** | Unconditional Platform Owner: holds all 79 registered permissions unconditionally. |

---

## 4. REDESIGNED SUPPORT DESK ESCALATION ARCHITECTURE

### 4.1 The Simplified User Experience
The complex 5-step wizard (Domain $\rightarrow$ Destination $\rightarrow$ Severity $\rightarrow$ Diagnostics $\rightarrow$ Review) has been completely replaced with a direct, single-modal workflow:

1. **(A) What does this ticket need help with?**  
   Frontline agents select from 6 clean, human-readable problem domains:
   * `Region / Currency`: Regional pricing discrepancies, student country updates, or currency mismatches.
   * `Payment / Invoice`: Bank transfer verification, receipt auditing, or offline payment reconciliation.
   * `Membership / Subscription`: Membership access passes, entitlement discrepancies, or subscriber tier adjustments.
   * `Account / Security`: Account lockouts, suspension appeals, suspicious logins, or security anomalies.
   * `Course / Video`: Curriculum access issues, DRM video streaming errors, or lecture asset problems.
   * `Other / Senior Support`: Complex inquiries, multi-issue cases, or general escalation to senior operations lead.
2. **(B) Why are you escalating?**  
   A clear, single textarea capturing the operational reason and desired specialist outcome.
3. **Optional Advanced Routing**:  
   An expandable accordion visible **only** to staff with management authority (`support.ticket.assign` or `staff.view`), allowing optional priority escalation (Normal, High, Urgent) and specialist pre-assignment.
4. **(C) Escalate Button**:  
   Direct one-click execution with immediate UI feedback and ticket status update.

### 4.2 Server-Side Capability & Branch Resolution
In `src/app/api/admin/support/route.ts`, the server automatically maps the human category to domain routing and operational branches:
* `REGION_CURRENCY` $\rightarrow$ Capability: `student.region.manage`, Target Branch: `BILLING`
* `PAYMENT_INVOICE` $\rightarrow$ Capability: `payments.verify`, Target Branch: `BILLING`
* `MEMBERSHIP_SUBSCRIPTION` $\rightarrow$ Capability: `membership.tiers.manage`, Target Branch: `PLATFORM`
* `ACCOUNT_SECURITY` $\rightarrow$ Capability: `users.suspend`, Target Branch: `PLATFORM`
* `COURSE_VIDEO` $\rightarrow$ Capability: `courses.structure.manage`, Target Branch: `PLATFORM`
* `OTHER_SENIOR` $\rightarrow$ Capability: `support.ticket.assign`, Target Branch: `SUPPORT`

### 4.3 Anti-Privilege-Escalation Guarantee
* When an agent escalates a ticket, the ticket status changes to `ESCALATED` and an internal note is recorded.
* **The escalating agent is NEVER granted the specialist permission.** The agent cannot approve payments, modify regions, or alter membership tiers as a consequence of initiating an escalation.
* If a target specialist assignee is selected, the server verifies via `hasPlatformPermission(specialistId, requiredCapability)` that the specialist effectively holds the necessary capability.

---

## 5. SEED & PRODUCTION REFRESH ARCHITECTURE

### 5.1 Source Code vs. Production Execution Analysis
* **Why Code Changes Alone Are Insufficient**: In `src/lib/permissions/service.ts`, `getEffectivePermissions()` queries `prisma.rolePermission` in PostgreSQL to determine role defaults. Modifying `DEFAULT_ROLE_PERMISSIONS_3_0` in TypeScript changes compile-time presets, but production database tables still contain 3.1 rows.
* **The Necessity of Execution**: To ensure production role defaults match 3.2 least privilege and obsolete permissions (`tracks.*`, `support.ticket.handover`) are permanently expunged, executing `scripts/refresh_staff_permissions_3_2.ts` during deployment is mandatory.
* **Zero-Data-Loss Invariants Preserved**:
  * `User` records, passwords, and MFA credentials remain untouched.
  * `Founder` unique role invariant and `superAdminClaimedAt` timestamp are validated and preserved.
  * Valid `StaffPermissionOverride` rows (both ALLOW and DENY) are preserved.
  * `AuditLog` rows remain completely intact.
  * Idempotent: can be executed repeatedly with zero duplicate key errors or side effects.

### 5.2 Local QA Execution Evidence
```
============================================================
EDCLIPSE 3.2 — IDEMPOTENT PRODUCTION PERMISSION REFRESH
============================================================

[Registry] Total active registered permissions in 3.2: 79
[Invariant] Verified platform Founder: admin@edclipse.local (ID: cmurib8w30000pmb4xm4mya02, Role: FOUNDER)

[Cleanup] Pruning obsolete permissions repository-wide...
  -> Pruned 0 obsolete rows from RolePermission
  -> Pruned 0 obsolete rows from StaffPermissionOverride

[StaffRole] Syncing canonical 3.2 role metadata...
  -> Synced StaffRole: SUPPORT (Level 60)
  -> Synced StaffRole: MODERATOR (Level 50)
  -> Synced StaffRole: HEAD_MODERATOR (Level 40)
  -> Synced StaffRole: ADMINISTRATOR (Level 30)
  -> Synced StaffRole: HEAD_ADMINISTRATOR (Level 20)
  -> Synced StaffRole: CO_FOUNDER (Level 10)
  -> Synced StaffRole: FOUNDER (Level 1)

[RolePermission] Syncing default role permissions...
  -> Role 'SUPPORT': 3 default permissions synced
  -> Role 'MODERATOR': 11 default permissions synced
  -> Role 'HEAD_MODERATOR': 21 default permissions synced
  -> Role 'ADMINISTRATOR': 44 default permissions synced
  -> Role 'HEAD_ADMINISTRATOR': 59 default permissions synced
  -> Role 'CO_FOUNDER': 60 default permissions synced
  -> Role 'FOUNDER': 79 default permissions synced

[StaffBranch] Syncing branch ceiling policies...
  -> Branch 'PLATFORM': ceiling updated with 79 permissions
  -> Branch 'BILLING': ceiling updated with 20 permissions
  -> Branch 'SUPPORT': ceiling updated with 16 permissions

Database RolePermission Counts:
  SUPPORT             :  3 permissions -> MATCH [PASS]
  MODERATOR           : 11 permissions -> MATCH [PASS]
  HEAD_MODERATOR      : 21 permissions -> MATCH [PASS]
  ADMINISTRATOR       : 44 permissions -> MATCH [PASS]
  HEAD_ADMINISTRATOR  : 59 permissions -> MATCH [PASS]
  CO_FOUNDER          : 60 permissions -> MATCH [PASS]
  FOUNDER             : 79 permissions -> MATCH [PASS]

Obsolete permission remnants in RolePermission: 0 (Expected: 0)
Obsolete permission remnants in StaffPermissionOverride: 0 (Expected: 0)
```

---

## 6. COMPLETE ENFORCEMENT MATRIX FOR THE 7 NEW PERMISSIONS

| Permission Key | Navigation Guard | Page / UI Element Guard | Action Guard | API Route Guard | Direct URL Fallback | Personal DENY Behavior | Prerequisite Dependencies |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`student.region.view`** | Sub-tab in `/admin/users/[id]` | Displays student home country & currency tier | Read-only inspect | `GET /api/admin/users/[id]` (`regionPricing` field omitted if missing) | Field masked as `"Hidden"` in Student 360 & User page | Hides country and currency fields even for Admins | `student.basic_view` |
| **`student.region.manage`** | "Manage Region" quick-button & edit modal | Country picker & pricing tier dropdown enabled | `PATCH /api/admin/users/[id]` (`updateRegion`) | `PATCH /api/admin/users/[id]` checked via `hasPlatformPermission` | Returns 403 Forbidden | Disables edit controls; API rejects mutation | `student.region.view` |
| **`users.sessions.view`** | Sessions tab in `/admin/users/[id]` | Displays active sessions, device fingerprints, IPs | Read-only inspect | `GET /api/admin/users/[id]` (`sessions` array omitted if missing) | Renders empty locked state card | Hides session table; API returns 403 on session query | `users.view` |
| **`users.sessions.revoke`** | "Revoke Session" & "Revoke All" buttons | Red action buttons active on individual sessions | Session eviction action | `DELETE /api/admin/users/[id]/sessions` or `POST /api/auth/sessions/revoke-all` | Returns 403 Forbidden | Eviction button removed from UI; API returns 403 | `users.sessions.view` |
| **`membership.tiers.view`** | `nav-tiers` sidebar item (`HIDE` policy) | `/admin/membership-tiers` page access | Read-only inspect | `GET /api/membership/tiers` returns tiers list | Redirects with Access Denied banner | Hides nav link; direct URL access blocked | *None* |
| **`membership.tiers.manage`** | "Create Tier", "Edit", "Archive" buttons | Modal form controls and tier mutation buttons | Tier creation & pricing updates | `POST/PATCH/DELETE /api/membership/tiers` checked server-side | Returns 403 Forbidden | Action buttons hidden; mutation APIs reject | `membership.tiers.view` |
| **`membership.access_matrix.view`** | `nav-access-matrix` sidebar item (`HIDE` policy) | `/admin/access-matrix` rule table access | Read-only inspect | `GET /api/admin/access-matrix` returns rule grid | Redirects with Access Denied banner | Hides nav link; direct URL access blocked | *None* |
| **`membership.access_matrix.manage`** | "Add Rule", "Delete Rule" controls | Rule cell toggles and matrix mutation inputs | Access rule mutation | `POST/DELETE /api/admin/access-matrix` checked server-side | Returns 403 Forbidden | Matrix rendered in read-only mode; mutations fail | `membership.access_matrix.view` |

---

## 7. REPOSITORY-WIDE AUDIT OF REMOVED PERMISSIONS

A full-codebase scan was performed searching for any remaining occurrences of the 3 removed permissions:
1. `tracks.view`
2. `tracks.manage`
3. `support.ticket.handover`

**Results**:
* `src/app/**`: **0 occurrences**
* `src/lib/**`: **0 occurrences**
* `src/components/**`: **0 occurrences**
* Active Admin Navigation: **0 occurrences**
* Active API Routes: **0 occurrences**
* Active Branch Ceilings: **0 occurrences**
* Verification & Maintenance Scripts: Referenced solely in `refresh_staff_permissions_3_2.ts` (to prune them from databases) and `verify_staff_permissions_3_2_precision.ts` (to assert they do not exist in registries).

---

## 8. VERIFICATION & PREFLIGHT PASS SUMMARY

1. **TypeScript Type Safety**:
   * Command: `cmd /c npx tsc --noEmit`
   * Result: **0 errors** (100% clean compilation across all pages and API routes).
2. **Automated Precision Audit Suite**:
   * Command: `cmd /c npx tsx scripts/verify_staff_permissions_3_2_precision.ts`
   * Total Checks: **104**
   * Passed: **104**
   * Failed: **0**
3. **Next.js Production Build**:
   * Command: `cmd /c npm run build`
   * Result: **Exit Code 0** (All dynamic APIs, static routes, and server components built successfully).
4. **Git Status Cleanliness**:
   * Zero unapproved files or build artifacts staged.
   * Working tree contains only the reviewed 3.2 permission precision enhancements.
   * **No commits, pushes, or deployments have been executed.**

---

## 9. PERMISSION DEPENDENCY UX ARCHITECTURE

### 9.1 The Dependency UX Problem Solved
Previously, if a Founder or Administrator enabled a capability whose prerequisite was not granted (e.g. `student.region.manage` without `student.region.view` and `student.basic_view`), the child capability would silently fail to be effective because the backend dependency engine in `service.ts` correctly enforced `dependenciesSatisfied === false`.

### 9.2 Recursive Prerequisite Resolution Engine
Implemented `getAllPrerequisites(permissionId)` and `getDependentPermissions(permissionId)` in `src/lib/permissions/registry.ts`:
1. `student.region.manage` $\rightarrow$ `student.region.view` $\rightarrow$ `student.basic_view`
2. `users.sessions.revoke` $\rightarrow$ `users.sessions.view` $\rightarrow$ `users.view`
3. `membership.tiers.manage` $\rightarrow$ `membership.tiers.view`
4. `membership.access_matrix.manage` $\rightarrow$ `membership.access_matrix.view`

### 9.3 Role Permissions Matrix UX (`platform-team/page.tsx`)
* **Auto-Activation with Notice**: When enabling a capability, all missing recursive prerequisites are automatically added to the role preset with an explicit confirmation notice:
  `"Enabled 'Manage Student Pricing Region' and automatically activated required prerequisites: View Student Pricing Region, View Basic Student Info."`
* **Anti-Orphan Guard**: When attempting to disable an active prerequisite that other enabled capabilities depend on, the system blocks the disable action and displays an explicit error:
  `"Cannot disable 'View Student Pricing Region' because active capabilities (Manage Student Pricing Region) depend on it. Disable those dependent capabilities first."`

### 9.4 Staff 360 Individual Overrides UX (`Staff360Drawer.tsx`)
* **Authoritative Personal DENY Preservation**: If any prerequisite is explicitly set to personal `DENY`, the system strictly refuses to grant the child permission and displays:
  `"Cannot grant '[Capability]' because prerequisite '[Prerequisite]' is explicitly set to personal DENY. Personal DENY is authoritative. Please remove the DENY override first."`
* **Prerequisite Resolution Modal**: If prerequisites are missing (not DENIED, but not yet effective), clicking "Allow" opens a focused confirmation dialog clearly detailing all missing prerequisites and offering an "Enable Required Permissions" action.
* **Inline Card Warning & Quick Resolve**: Ineffective capabilities with missing prerequisites render an amber warning banner inline with a one-click "Resolve" button.

---

## 10. FORENSIC LINE-BY-LINE REVIEW OF `refresh_staff_permissions_3_2.ts`

### 10.1 Safety & Invariant Verification Matrix
| Inspection Item | Code Verification | Production Safety Status |
| :--- | :--- | :--- |
| **How `RolePermission` is refreshed** | Atomic transaction per role deletes stale role rows and inserts canonical 3.2 defaults | **VERIFIED SAFE** |
| **How obsolete `RolePermission` rows are removed** | `prisma.rolePermission.deleteMany({ where: { permission: { in: OBSOLETE_PERMISSIONS } } })` | **VERIFIED SAFE** |
| **How obsolete `StaffPermissionOverride` rows are removed** | `prisma.staffPermissionOverride.deleteMany({ where: { permission: { in: OBSOLETE_PERMISSIONS } } })` | **VERIFIED SAFE** |
| **How VALID `StaffPermissionOverride` rows are preserved** | Query filters solely on `OBSOLETE_PERMISSIONS`. Valid overrides (`permission: { notIn: OBSOLETE_PERMISSIONS }`) are untouched | **VERIFIED SAFE** |
| **How ALLOW overrides are preserved** | All valid ALLOW overrides remain intact (verified 9 valid overrides in local QA DB) | **VERIFIED SAFE** |
| **How DENY overrides are preserved** | All valid DENY overrides remain intact | **VERIFIED SAFE** |
| **How branch ceilings are updated** | `StaffBranch.ceilingJson` is parsed, filtered for valid 3.2 permissions, and updated per branch | **VERIFIED SAFE** |
| **How Founder identity is located** | `prisma.user.findFirst({ where: { OR: [{ role: "FOUNDER" }, { role: "SUPER_ADMIN" }] } })` | **VERIFIED SAFE** |
| **How `superAdminClaimedAt` is preserved** | Zero updates are made to the Founder's `User` record; timestamp is read-only validated | **VERIFIED SAFE** |
| **Guarantee of exactly one Founder** | Asserts exactly 1 platform Founder user exists; halts if missing or corrupted | **VERIFIED SAFE** |
| **Are any User rows deleted?** | ZERO delete calls on User table | **CONFIRMED 0 DELETIONS** |
| **Are any AuditLog rows deleted?** | ZERO delete calls on AuditLog table | **CONFIRMED 0 DELETIONS** |
| **Are SupportConversation records touched?** | ZERO queries on SupportConversation table | **CONFIRMED UNTOUCHED** |
| **Are financial/order/membership records touched?** | ZERO queries on Payment, Order, Wallet, or Membership tables | **CONFIRMED UNTOUCHED** |
| **Are Prisma schema changes performed?** | ZERO schema alterations or migrations executed | **CONFIRMED UNTOUCHED** |
| **Double execution safety (Idempotency)** | Script tested twice consecutively; 0 errors, 0 duplicate keys, deterministic output | **CONFIRMED IDEMPOTENT** |

### 10.2 Dry-Run Verification Evidence (`--dry-run`)
```
============================================================
EDCLIPSE 3.2 — DRY-RUN (SIMULATION) PERMISSION REFRESH
============================================================

>>> NOTICE: RUNNING IN DRY-RUN MODE — ZERO MUTATIONS WILL OCCUR <<<

[Registry] Total active registered permissions in 3.2: 79
[Invariant] Verified platform Founder: admin@edclipse.local (ID: cmurib8w30000pmb4xm4mya02, Role: FOUNDER)
  -> superAdminClaimedAt: 2026-10-04T02:27:08.701Z (PRESERVED)
  -> Total Founder / Super Admin user records in database: 1 (Protected invariant)

[Cleanup & Preservation Audit]
  -> Obsolete RolePermission rows to prune: 0 (tracks.view, tracks.manage, support.ticket.handover)
  -> Obsolete StaffPermissionOverride rows to prune: 0
  -> Valid StaffPermissionOverride rows PRESERVED: 9 (ALLOW: 9, DENY: 0)
     [DRY-RUN] Pruning simulated. 0 rows deleted.

[StaffRole] Syncing canonical 3.2 role metadata...
  -> Found existing PLATFORM branch: cmusiz93v0000pm5wifj25tb6
  -> [DRY-RUN] Would upsert StaffRole: SUPPORT (Level 60)
  -> [DRY-RUN] Would upsert StaffRole: MODERATOR (Level 50)
  -> [DRY-RUN] Would upsert StaffRole: HEAD_MODERATOR (Level 40)
  -> [DRY-RUN] Would upsert StaffRole: ADMINISTRATOR (Level 30)
  -> [DRY-RUN] Would upsert StaffRole: HEAD_ADMINISTRATOR (Level 20)
  -> [DRY-RUN] Would upsert StaffRole: CO_FOUNDER (Level 10)
  -> [DRY-RUN] Would upsert StaffRole: FOUNDER (Level 1)

[RolePermission] Evaluating Current vs Proposed Role Permissions...
  -> [DRY-RUN] Role 'SUPPORT            ':  3 current ->  3 proposed
  -> [DRY-RUN] Role 'MODERATOR          ': 11 current -> 11 proposed
  -> [DRY-RUN] Role 'HEAD_MODERATOR     ': 21 current -> 21 proposed
  -> [DRY-RUN] Role 'ADMINISTRATOR      ': 44 current -> 44 proposed
  -> [DRY-RUN] Role 'HEAD_ADMINISTRATOR ': 59 current -> 59 proposed
  -> [DRY-RUN] Role 'CO_FOUNDER         ': 60 current -> 60 proposed
  -> [DRY-RUN] Role 'FOUNDER            ': 79 current -> 79 proposed

[StaffBranch] Evaluating branch ceiling policies...
  -> [DRY-RUN] Branch 'PLATFORM  ': 79 current -> 79 proposed permissions
  -> [DRY-RUN] Branch 'BILLING   ': 20 current -> 20 proposed permissions
  -> [DRY-RUN] Branch 'SUPPORT   ': 16 current -> 16 proposed permissions

============================================================
SANITY VERIFICATION & AUDIT (DRY-RUN)
============================================================
Database Mutation Check:
  [DRY-RUN CONFIRMED] 0 rows created, updated, or deleted.
  [SAFETY GUARANTEE] User accounts, audit logs, and overrides intact.
```

