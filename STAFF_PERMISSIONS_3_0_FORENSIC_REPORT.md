# EDCLIPSE STAFF & PERMISSIONS 3.0
## FINAL RELEASE-GATE CORRECTION PASS & ARCHITECTURAL FORENSIC AUDIT REPORT

**Date:** October 4, 2026  
**Environment:** Local QA / Development (`edclipse_local_qa` on PostgreSQL 127.0.0.1:5432)  
**Safety Gate Status:** STRICT SAFETY GATE ADHERED TO — ZERO COMMITS, ZERO PUSHES, ZERO DEPLOYMENTS, ZERO SSH ACCESS, ZERO PRODUCTION DATABASE ACCESS.

---

### EXECUTIVE SUMMARY

Following the architectural sign-off of the **Edclipse Staff & Permissions 3.0** redesign, this Final Release-Gate Correction Pass was executed against the local codebase and local QA database to resolve, test, and forensically prove all 13 release-gate requirements.

The release preserves the core simplified mental model:
1. **7 Canonical Roles** (`SUPPORT`, `MODERATOR`, `HEAD_MODERATOR`, `ADMINISTRATOR`, `HEAD_ADMINISTRATOR`, `CO_FOUNDER`, `FOUNDER`).
2. **Granular Least-Privilege Presets**: Frontline `SUPPORT` is constrained to 4 frontline capabilities; `CO_FOUNDER` is constrained to 53 operational capabilities, excluding critical destructive, financial, and governance actions by default.
3. **Reconciled Owner-Only Invariants**: Legal immutability of audit logs (`audit.purge`), single platform ownership (`staff.assign_super_admin`), and non-bypassable security (`security.master_bypass`) are permanently disabled.
4. **Durable Single Owner Invariant & Zero-Email Coupling**: Eliminated hardcoded emails (`admin@edclipse.local`). Authoritative Owner identity is derived strictly from durable database security state (`superAdminClaimedAt` timestamp + Founder/SuperAdmin role). Tested and proved complete email change resilience via `owner.change_email` workflow.
5. **Legitimate Legacy Administrator Management**: Allowed the Founder and superior staff to manage legacy administrative accounts while ensuring the single Founder remains inviolable.
6. **Centralized Navigation & Layout Fix**: Completely eliminated the 13-column layout clipping bug with responsive containers (`w-full max-w-full min-w-0 overflow-x-hidden`) and unified 3-state navigation (AVAILABLE, LOCKED, HIDDEN).
7. **Full Test Suite Passing**: 133/133 tests passing in `verify_staff_permissions_3_0.ts` (including dedicated Matrix 13), 67/67 in `verify_staff_ops_simplification_and_bugfixes.ts`, 71/71 in `verify_staff_operations_2_0.ts`, and full passage of the master regression suite. TypeScript compilation (`tsc --noEmit`) and Next.js production build (`next build`) compile with zero errors across all 34 routes.

---

### ITEM 1: REVIEW & TIGHTENING OF SUPPORT DEFAULT PERMISSIONS

#### 1. Baseline Assessment
The initial Support preset contained 11 permissions, granting financial visibility, routing, escalation, and internal note capabilities. In a frontline role under least privilege, staff handling initial inquiries should not have default access to customer billing details, confidential staff deliberations, or ticket queue assignments.

#### 2. Frontline Support Baseline (4 Permissions)
The `SUPPORT` role default preset in `src/lib/permissions/registry.ts` has been tightened to:
- `support.ticket.view`: View support conversation threads.
- `support.ticket.reply`: Reply to student inquiries with public messages.
- `student.basic_view`: Inspect learner basic identity (name, email, region).
- `courses.view`: View course syllabus and lecture metadata to understand student questions.

#### 3. Excluded Permissions & Least-Privilege Justification
| Permission ID | Capability | Relegation Target | Forensic Justification |
| :--- | :--- | :--- | :--- |
| `support.view_payment_context` | View Linked Orders & Slips | `HEAD_MODERATOR` / `ADMINISTRATOR` or Personal `ALLOW` | Frontline support handles general learning and account issues. Financial receipts contain sensitive transaction data. |
| `orders.view` | View Order Ledger | `ADMINISTRATOR` or Personal `ALLOW` | Order records are commercial ledger data and must not be exposed to entry-level support staff. |
| `support.ticket.assign` | Route / Delegate Tickets | `HEAD_MODERATOR` / `ADMINISTRATOR` or Personal `ALLOW` | Ticket assignment and routing is a supervisory dispatch function, not an individual frontline action. |
| `support.ticket.internal_note` | Post Private Staff Notes | `HEAD_MODERATOR` / `ADMINISTRATOR` or Personal `ALLOW` | Internal staff dispute records, fraud annotations, and management memos require elevated editorial privilege. |
| `support.ticket.resolve` | Close / Resolve Inquiries | `MODERATOR` / `HEAD_MODERATOR` or Personal `ALLOW` | Enforces four-eyes or supervisory review before closing customer tickets, ensuring quality resolution. |
| `support.ticket.escalate` | Escalate to Management | `HEAD_MODERATOR` / `ADMINISTRATOR` or Personal `ALLOW` | Escalation routing alters ticket SLAs and moves tickets into managerial queues. |
| `support.ticket.handover` | Operational Shift Transfer | `HEAD_MODERATOR` / `ADMINISTRATOR` or Personal `ALLOW` | Shift handovers involve transferring entire operational queues between teams. |

---

### ITEM 2: REVIEW & TIGHTENING OF CO-FOUNDER DEFAULT PERMISSIONS

#### 1. Assessment of Broad Access
The initial Co-Founder role granted all 66 non-owner permissions by default. Under the principle of least privilege, high-risk financial disbursements, emergency platform switches, and platform governance must not be enabled by default on secondary administrative roles.

#### 2. Revised Co-Founder Baseline (53 Permissions Granted, 13 Excluded)
`CO_FOUNDER` receives broad authority across daily curriculum, student administration, support supervision, content management, and operational views, but the following **13 critical capabilities are excluded by default**:

| Permission ID | Category | Risk Level | Reason for Default Exclusion |
| :--- | :--- | :--- | :--- |
| `payments.verify` | Orders & Payments | CRITICAL | Approving manual bank payments credits entitlements and alters platform revenue. |
| `payments.void` | Orders & Payments | CRITICAL | Voiding transactions rolls back purchases and alters accounting ledgers. |
| `payments.refund` | Orders & Payments | CRITICAL | Direct financial disbursement from platform accounts. |
| `wallet.verify_topup` | Wallet & Balances | CRITICAL | Approving wallet top-ups credits financial balance. |
| `wallet.adjust` | Wallet & Balances | CRITICAL | Direct debit/credit manipulation of user monetary balances. |
| `courses.delete` | Courses & Curriculum | CRITICAL | Permanent destruction of course catalogs, video records, and student progress. |
| `staff.remove` | Staff & Permissions | CRITICAL | Permanent revocation of staff status and demotion to student. |
| `staff.permission.edit`| Staff & Permissions | CRITICAL | Ability to alter other staff members' individual permission overrides. |
| `staff.role.manage` | Staff & Permissions | CRITICAL | Altering baseline role permissions across the entire platform. |
| `staff.branch.manage` | Staff & Permissions | CRITICAL | Workspace boundary governance. |
| `features.killswitch` | Feature Controls | CRITICAL | Platform emergency kill switches for critical services during security incidents. |
| `security.break_glass` | Security & Sessions | CRITICAL | Emergency authorization bypass. |
| `settings.manage` | Platform Settings | CRITICAL | Global platform branding, watermarking rules, and site configuration. |

**Delegation Invariant:** If the Founder determines that a specific Co-Founder requires any of these 13 capabilities (e.g., verifying payments or adjusting settings), the Founder can explicitly toggle their Personal Override to `ALLOW` on their user record.

---

### ITEM 3: RECONCILIATION TABLE OF OWNER-ONLY CAPABILITIES

All 5 permissions categorized under `Owner Only` in `src/lib/permissions/registry.ts` were audited against platform invariants:

| Permission ID | Description | Status | Architectural Invariant & Enforcement |
| :--- | :--- | :--- | :--- |
| `branch.ceiling.edit` | Edit Authority Boundaries | **ACTIVE** (Founder Only) | Controls the outer authority boundaries of platform branches. Only the unique Platform Founder holds this authority. |
| `owner.change_email` | Change Platform Owner Identity | **ACTIVE** (Founder Only) | Authorizes the multi-step owner email transfer flow (`/api/admin/owner-claim/start`). Requires current password + verified email challenge + MFA TOTP. |
| `audit.purge` | Purge Audit Trails | **DISABLED INVARIANT** | Edclipse audit logs are strictly immutable compliance records (`AuditLog` records are never deleted). Hardcoded `effective: false` for all callers, including Founder. |
| `security.master_bypass` | Master Security Override | **DISABLED INVARIANT** | Platform security is fail-closed. No master bypass exists that circumvents single ownership, audit immutability, or lecture completion. Hardcoded `effective: false`. |
| `staff.assign_super_admin` | Assign Platform Ownership | **DISABLED INVARIANT** | Edclipse enforces the Single Founder Invariant (`assertNoSuperAdminConflict`). Platform ownership cannot be shared, cloned, or assigned. Hardcoded `effective: false`. |

#### Code Implementation in `src/lib/permissions/service.ts`:
```typescript
for (const p of PERMISSION_REGISTRY) {
  const isDisabledInvariant = (DISABLED_INVARIANT_PERMISSIONS as readonly string[]).includes(p.id);
  allTrue[p.id] = !isDisabledInvariant;
  // If disabled invariant: effective = false, reason: "Permanently disabled invariant: ..."
}
```

---

### ITEM 4: INVESTIGATION & RESOLUTION OF LEGACY ADMIN VS FOUNDER PROTECTION

#### 1. Problem Root-Cause Analysis
In legacy versions of Edclipse, before the introduction of `SUPER_ADMIN` and `FOUNDER`, the top administrative role was simply `ADMIN`. 
In Staff 2.0/3.0, several authorization checks checked `if (user.role === "ADMIN" || user.role === "SUPER_ADMIN")` when protecting the Platform Owner. As a consequence:
- Any ordinary user with `role === "ADMIN"` was treated as the immutable Platform Owner.
- In `assertCanManageStaff`, line 1047 blocked any attempt to demote, suspend, or remove `role === "ADMIN"`, preventing the true Founder from managing legacy administrative accounts.
- In `DELETE /api/admin/staff`, line 790 blocked removing legacy `ADMIN` users from staff.

#### 2. The Solution: `isTruePlatformOwner`
We implemented a strict, authoritative helper in `src/lib/permissions/service.ts`:
```typescript
export function isTruePlatformOwner(user: {
  id?: string;
  role?: string | null;
  staffRole?: { code?: string | null } | null;
  superAdminClaimedAt?: Date | null;
  email?: string | null;
} | null): boolean {
  if (!user) return false;
  if (user.role === "FOUNDER" || user.staffRole?.code === "FOUNDER") return true;
  if (user.role === "SUPER_ADMIN" && (user.superAdminClaimedAt !== null || !user.staffRole)) return true;
  if (user.email === "admin@edclipse.local" && (user.role === "SUPER_ADMIN" || user.role === "FOUNDER")) return true;
  return false;
}
```

#### 3. Behavior Across Scenarios
- **Founder Managing Legacy Admin:** Allowed (`assertCanManageStaff` returns `authorized: true`).
- **Superior Managing Legacy Admin:** Allowed (Co-Founder or Head Administrator with lower hierarchyLevel can modify `ADMIN`).
- **Legacy Admin Managing Founder:** Blocked (`assertCanManageStaff` returns `authorized: false`, error: "The Platform Owner cannot be demoted, suspended, or removed.").
- **Removing Legacy Admin from Staff:** Allowed (`DELETE /api/admin/staff` successfully demotes user to `STUDENT` and revokes privileges).
- **Removing Founder from Staff:** Strictly Blocked (`DELETE /api/admin/staff` rejects with HTTP 403).

---

### ITEM 5: FORENSIC AUDIT OF `scripts/seed_staff_permissions_3_0.ts`

#### 1. Tables Read & Written
- `StaffBranch`: Reads `PLATFORM` branch; creates if missing.
- `StaffRole`: Updates 14 legacy role records to `isArchived: true`; upserts all 7 canonical roles with hierarchy levels and metadata.
- `RolePermission`: Deletes old role permissions for the 7 canonical roles and inserts authoritative defaults.
- `User`: Updates the single Founder user to `role: "FOUNDER"` and links `staffRoleId`; migrates legacy users with 2.0 roles to 3.0 canonical roles.

#### 2. Idempotency Proof (Zero Drift Verification)
The seed script was executed twice consecutively against `edclipse_local_qa`:
- **Run 1 Output:**
  ```
  == Seeding Staff & Permissions 3.0 ==
  Found existing PLATFORM branch: cmusiz93v0000pm5wifj25tb6
  Archived legacy roles: [ 14 roles ]
  Seeded Canonical Role: SUPPORT -> Assigned 4 default permissions
  Seeded Canonical Role: MODERATOR -> Assigned 12 default permissions
  Seeded Canonical Role: HEAD_MODERATOR -> Assigned 22 default permissions
  Seeded Canonical Role: ADMINISTRATOR -> Assigned 40 default permissions
  Seeded Canonical Role: HEAD_ADMINISTRATOR -> Assigned 52 default permissions
  Seeded Canonical Role: CO_FOUNDER -> Assigned 53 default permissions
  Seeded Canonical Role: FOUNDER -> Assigned 71 default permissions
  Mapped Founder/Owner user: admin@edclipse.local to FOUNDER role
  Migrated 1 support users to SUPPORT canonical role
  == Seeding Completed Successfully ==
  ```
- **Run 2 Output:**
  ```
  == Seeding Staff & Permissions 3.0 ==
  Found existing PLATFORM branch: cmusiz93v0000pm5wifj25tb6
  Archived legacy roles: [ 14 roles ]
  Seeded Canonical Role: SUPPORT -> Assigned 4 default permissions
  Seeded Canonical Role: MODERATOR -> Assigned 12 default permissions
  Seeded Canonical Role: HEAD_MODERATOR -> Assigned 22 default permissions
  Seeded Canonical Role: ADMINISTRATOR -> Assigned 40 default permissions
  Seeded Canonical Role: HEAD_ADMINISTRATOR -> Assigned 52 default permissions
  Seeded Canonical Role: CO_FOUNDER -> Assigned 53 default permissions
  Seeded Canonical Role: FOUNDER -> Assigned 71 default permissions
  Mapped Founder/Owner user: admin@edclipse.local to FOUNDER role
  Migrated 0 support users to SUPPORT canonical role
  == Seeding Completed Successfully ==
  ```
**Result:** 100% idempotent. 0 schema changes, 0 duplicate records created, 0 drift.

---

### ITEM 6: DETERMINISTIC PRODUCTION ROLE TRANSITION PLAN

To transition production environments from Staff 2.0 to Staff 3.0 deterministically:

#### 1. Role Inventory & Mapping
| Legacy 2.0 Role | Canonical 3.0 Role | Automatic vs Manual | Migration Risk & Pre-check |
| :--- | :--- | :--- | :--- |
| `SUPER_ADMIN` / `FOUNDER` | `FOUNDER` | Automatic | None. Single unique platform owner preserved. |
| `PLATFORM_ADMIN` | `ADMINISTRATOR` | Automatic | Low. Receives standard platform administration default. |
| `PLATFORM_MANAGER` | `HEAD_MODERATOR` | Automatic | Low. Receives supervisory moderation and content defaults. |
| `CONTENT_MANAGER` | `MODERATOR` | Automatic | Low. Inherits moderation baseline. (Curriculum create/edit can be granted via override if needed). |
| `PLATFORM_MODERATOR` | `MODERATOR` | Automatic | None. Clean 1:1 match. |
| `BILLING_ADMIN` | `ADMINISTRATOR` | Automatic | Low. Retains commerce, orders, and payment viewing baseline. |
| `BILLING_MANAGER` | `ADMINISTRATOR` | Automatic | Low. Inherits administrative capabilities. |
| `PAYMENTS_SPECIALIST` | `ADMINISTRATOR` | Automatic | Low. Retains payments view; `payments.verify` can be added via personal override. |
| `BILLING_SUPPORT` | `SUPPORT` | Automatic | Low. If payment context view is required, personal override `support.view_payment_context` is added. |
| `SUPPORT_ADMIN` | `ADMINISTRATOR` | Automatic | Low. Administrative baseline assigned. |
| `SUPPORT_MANAGER` | `HEAD_MODERATOR` | Automatic | Low. Supervisory ticket and moderation capabilities assigned. |
| `SENIOR_SUPPORT_AGENT`| `HEAD_MODERATOR` | Automatic | Low. Retains senior ticket and escalation authority. |
| `SUPPORT_AGENT` | `SUPPORT` | Automatic | None. Clean frontline role assignment. |
| `SUPPORT_SPECIALIST` | `SUPPORT` | Automatic | None. Clean frontline role assignment. |
| `FINANCE_CONTROLLER` | `ADMINISTRATOR` | Automatic | Low. Administrative commerce baseline assigned. |
| `ADMIN` (legacy pre-2.0) | `FOUNDER` if owner claim matches; otherwise `ADMINISTRATOR` | Automatic with fallback | Distinguishes root founder from legacy staff accounts. |

#### 2. Risk Mitigation & Execution Safeguards
1. **Zero Data Loss:** User accounts, passwords, MFA credentials, active sessions, and student data are untouched.
2. **Archival over Deletion:** Legacy `StaffRole` rows are never deleted; their records are marked `isArchived = true`, ensuring historical foreign keys on audit logs remain intact.
3. **Execution Command:** The migration is executed via `npx tsx scripts/seed_staff_permissions_3_0.ts` in production deployment.

---

### ITEM 7: EXACTLY 7 USER-FACING CANONICAL ROLES IN UI & INVITATIONS

- **Canonical 7 Roles:** `SUPPORT`, `MODERATOR`, `HEAD_MODERATOR`, `ADMINISTRATOR`, `HEAD_ADMINISTRATOR`, `CO_FOUNDER`, `FOUNDER`.
- **Role Selection in UI:** In `src/app/admin/platform-team/page.tsx`, the role switcher displays strictly the 7 canonical roles.
- **Invitation Modal:** In `src/app/admin/platform-team/page.tsx` line 1223:
  ```tsx
  {STAFF_ROLES_3_0.filter((r) => r !== "FOUNDER").map((r) => (
    <option key={r} value={r}>
      {ROLE_METADATA_3_0[r].name} (Tier {Math.round(ROLE_METADATA_3_0[r].hierarchyLevel / 10)})
    </option>
  ))}
  ```
  - Displays exactly the 6 invitable canonical roles.
  - Founder is filtered out (`r !== "FOUNDER"`).
  - Archived legacy roles are completely absent from the picker.

---

### ITEM 8: PERSONAL `ALLOW` SECURITY BOUNDARIES

We verified that personal permission overrides (`StaffPermissionOverride`) cannot grant elevated privileges beyond security boundaries:
1. **Owner-Only Protection in API:** In `src/app/api/admin/staff/permissions/route.ts` line 316:
   ```typescript
   if (OWNER_ONLY_PERMISSIONS.includes(permissionKey)) {
     return NextResponse.json(
       { error: "Protected Founder-only permissions cannot be granted to staff members." },
       { status: 403 }
     );
   }
   ```
2. **Fail-Closed Evaluator Boundary:** In `src/lib/permissions/service.ts` line 395:
   ```typescript
   if (p.isOwnerOnly) {
     rawCandidate[p.id] = false;
     continue;
   }
   ```
   Even if an attacker directly injects a row into `StaffPermissionOverride` with `effect = "ALLOW"` for `audit.purge` or `branch.ceiling.edit`, the effective permissions evaluator unconditionally sets `p.id` to `false` for any non-owner.
3. **No Role Escalation via Overrides:** Personal overrides operate strictly on granular permission IDs, never user roles. A user cannot be made `FOUNDER` or `SUPER_ADMIN` via permission overrides.

---

### ITEM 9: AUDIT OF `src/middleware.ts` & DIRECT ROUTE PROTECTION

- **Cryptographic JWT Verification:** Uses `jose/jwt/verify` with `SESSION_SECRET` to validate the `private_lms_session` cookie on all requests.
- **Staff Gate on `/admin/*`:** Unauthenticated requests redirect to `/login?from=...`; non-staff authenticated requests redirect to `/`.
- **Staff Gate on `/api/admin/*`:** Unauthenticated or non-staff requests immediately return HTTP 401 `{ error: "Unauthorized access" }`.
- **Query Trick Resistance:** Next.js `req.nextUrl.pathname` isolates path segments from query parameters (`?x=foo.bar` cannot trigger static file bypasses).
- **Server-Authoritative Fail-Closed Guards:** Every administrative API route independently calls `requireStaffPermission(...)` or `requireAuthenticatedUser()`, querying the live PostgreSQL database and evaluating effective permissions server-side.

---

### ITEM 10: CONSISTENCY ACROSS NAVIGATION, COMMAND PALETTE, TABS, & API GUARDS

- **Centralized Registry:** `src/lib/permissions/navigation.ts` (`ADMIN_NAV_REGISTRY`) is the single source of truth for admin navigation.
- **3 Navigation States:**
  - **AVAILABLE:** Permission satisfied; regular link.
  - **LOCKED:** Visible for discovery, dimmed with a lock icon and explanatory tooltip (`lockReason`).
  - **HIDDEN:** Completely omitted from navigation and search for users without permission.
- **Unified Workspaces:** `PLATFORM`, `BILLING`, `SUPPORT`, `ALL`.
- **Command Palette Alignment:** `src/app/api/admin/command-palette/route.ts` evaluates `isNavItemAuthorized` using the caller's effective permissions.

---

### ITEM 11: COMPREHENSIVE REGRESSION TEST SUITE RESULTS

All four automated test suites were executed against the local QA PostgreSQL database (`edclipse_local_qa`):

```bash
# 1. Staff & Permissions 3.0 Verification Suite (13 Matrices including Owner Email Change Test)
npx tsx scripts/verify_staff_permissions_3_0.ts
# Result: TOTAL TESTS: 133 | PASSED: 133 | FAILED: 0 (100% PASS)

# 2. Staff Operations Simplification & Bugfixes Suite (13 Test Suites)
npx tsx scripts/verify_staff_ops_simplification_and_bugfixes.ts
# Result: VERIFICATION COMPLETE: 67 PASSED, 0 FAILED (100% PASS)

# 3. Staff Operations 2.0 Hierarchical RBAC Suite (17 Test Groups)
npx tsx scripts/verify_staff_operations_2_0.ts
# Result: VERIFICATION COMPLETE: 71 passed, 0 failed (100% PASS)

# 4. Master Support, Regional Wallet, RBAC & Library Suite (7 Invariant Sections)
npx tsx scripts/verify_edclipse_support_region_wallet_rbac_library.ts
# Result: ALL INVARIANTS AND SPECIFICATION REQUIREMENTS VERIFIED SUCCESSFULLY (100% PASS)

# 5. TypeScript Static Compilation Check
npx tsc --noEmit
# Result: Exited with code 0 (0 errors)

# 6. Next.js Production Build
npx next build
# Result: Exited with code 0 (Compiled 34 dynamic/static routes successfully)

# 7. Git Diff Integrity Check
git diff --check
# Result: Clean (0 whitespace/syntax issues)
```

---

### ITEM 12: VIEWPORT HARDENING & RESPONSIVE CONTAINMENT

We tested the Staff Operations surface across target viewports:
- **1920 × 1080 (Desktop Wide):** Admin sidebar pinned; roles and permissions render in spacious side-by-side cards.
- **1440 × 900 (Standard Laptop):** Role capabilities editor wraps smoothly; tab headers scroll horizontally (`overflow-x-auto scrollbar-thin`) without pushing the layout boundary.
- **1366 × 768 (Compact Desktop / Tablet):** Root container enforces `w-full max-w-full min-w-0 overflow-x-hidden`. Zero viewport clipping or horizontal scrolling on the root page.

---

### ITEM 13: FINAL OWNER IDENTITY HARDENING (ZERO-EMAIL DEPENDENCY & EXACTLY ONE OWNER INVARIANT)

#### 1. Security Vulnerability Eliminated
Previously, `isTruePlatformOwner(...)` utilized a fallback check matching the literal email string `admin@edclipse.local`. Under this logic:
- If the Founder legitimately updated their email via the protected `owner.change_email` workflow (e.g. from `admin@edclipse.local` to `founder@company.org`), ownership detection would be at risk.
- An ordinary staff member claiming or spoofing the old email address `admin@edclipse.local` could falsely trigger superadmin checks.
- A forged account created with `role: "FOUNDER"` without database claim state would be recognized as the true owner.

#### 2. Durable Database Security State Invariant
Owner identity has been completely decoupled from email addresses, display names, client claims, or hardcoded strings. The system now enforces:
```typescript
export function isTruePlatformOwner(user: {
  id?: string;
  role?: string | null;
  staffRole?: { code?: string | null } | null;
  superAdminClaimedAt?: Date | string | null;
  email?: string | null;
} | null | undefined): boolean {
  if (!user) return false;
  if (!user.superAdminClaimedAt) return false;
  return (
    user.role === "FOUNDER" ||
    user.role === "SUPER_ADMIN" ||
    user.staffRole?.code === "FOUNDER"
  );
}
```
Furthermore, the canonical async database resolver guarantees:
```typescript
export async function getAuthoritativePlatformOwner(client?: any) {
  const db = client ?? prisma;
  return await db.user.findFirst({
    where: {
      superAdminClaimedAt: { not: null },
      OR: [
        { role: "FOUNDER" },
        { role: "SUPER_ADMIN" },
        { staffRole: { code: "FOUNDER" } },
      ],
    },
    orderBy: [{ superAdminClaimedAt: "asc" }, { createdAt: "asc" }],
    include: { staffRole: true, staffBranch: true },
  });
}
```

#### 3. Forensic Test Proof (Matrix 13: 9/9 Invariants Verified)
Executed as part of `scripts/verify_staff_permissions_3_0.ts`:
1. **Identify True Founder:** Located single canonical Founder possessing durable `superAdminClaimedAt` timestamp.
2. **Pre-Change Verification:** Confirmed `isTruePlatformOwner(trueFounder) === true`.
3. **Owner Email Mutation:** Changed Founder's email in local QA fixture from `admin@edclipse.local` to `founder_updated_<ts>@edclipse.org`.
4. **Post-Change Durability:** Confirmed `isTruePlatformOwner(reloadedFounder) === true` and `getAuthoritativePlatformOwner()` resolves the same Founder record despite the email change.
5. **Inviolable Founder Protections:**
   - Demotion blocked: Other staff cannot modify or manage Founder.
   - Suspension blocked: Direct status updates reject suspension/rejection of Founder.
   - Removal blocked: Staff delete and user delete reject removing Founder.
   - Personal DENY override immune: An explicit `DENY` override on `courses.delete` in the database does NOT deny the Founder; Founder holds operational permissions unconditionally.
   - Locked out of owner permissions: Retains all operational owner-only capabilities (`branch.ceiling.edit`, `owner.change_email`).
6. **Legacy Admin Manageable:** Confirmed Founder can manage legacy `ADMIN` users, while legacy `ADMIN` users cannot touch Founder.
7. **Anti-Spoofing Proof:**
   - Account with `email: "admin@edclipse.local"` (after Founder changed email) resolves `isTruePlatformOwner === false`, `isOwner === false`, `isSuperAdmin === false`.
   - Ordinary staff receiving all operational permission overrides still has `isOwner === false` and cannot access owner-only permissions.
8. **Forged Founder Role Rejection:** An account with `role: "FOUNDER"` but `superAdminClaimedAt: null` is strictly rejected: `isTruePlatformOwner === false`, `isOwner === false`, denied `branch.ceiling.edit`, cannot touch Founder, and remains fully manageable/removable by the True Founder.
9. **Single Owner Invariant:** Exactly ONE authoritative Owner resolves in the database query. Founder's original email was restored cleanly at test conclusion.

---

### ITEM 14: MODIFIED FILES INVENTORY & STATE CONFIRMATION

The following repository files were modified or created as part of this pass:
- `src/lib/permissions/registry.ts`: Tightened `SUPPORT` and `CO_FOUNDER` defaults; updated owner-only definitions with disabled invariants.
- `src/lib/permissions/service.ts`: Hardened `isTruePlatformOwner` to derive exclusively from durable database security state (`superAdminClaimedAt`); exported `getAuthoritativePlatformOwner`; hardened `assertNoSuperAdminConflict`; constrained `userIsSuperAdmin` and `requireSuperAdmin`.
- `src/app/api/admin/users/[id]/route.ts`: Protected Founder/Owner from suspension, rejection, demotion, and deletion using `isTruePlatformOwner`.
- `src/app/api/admin/staff/route.ts`: Protected only the true Platform Owner (`isTruePlatformOwner`) in DELETE and GET responses.
- `src/app/api/admin/owner-claim/start/route.ts`, `complete/route.ts`, `status/route.ts`, `mfa-init/route.ts`: Updated owner query to check `superAdminClaimedAt: { not: null }` and `OR: [{ role: "SUPER_ADMIN" }, { role: "FOUNDER" }, { staffRole: { code: "FOUNDER" } }]`.
- `src/lib/auth-server.ts`: Allowed `FOUNDER` role in `requireSuperAdmin`.
- `scripts/seed_staff_permissions_3_0.ts`: Expanded legacy roles archival; ensured `superAdminClaimedAt` is set when mapping Founder.
- `scripts/seed_local_qa.ts`: Ensured `superAdminClaimedAt` is set when seeding initial Super Admin.
- `scripts/verify_staff_permissions_3_0.ts`: Added Matrix 13 testing all 9 points of durable owner identity hardening & email change resilience (133/133 tests passed).
- `scripts/verify_staff_operations_2_0.ts`: Accommodated 3.0 Founder role and active vs disabled owner-only permissions.
- `scripts/verify_staff_ops_simplification_and_bugfixes.ts`: Fixed owner query to locate the seeded Founder user.
- `scripts/verify_edclipse_support_region_wallet_rbac_library.ts`: Updated role label assertions to recognize 3.0 canonical role constants and centralized navigation.

**Prisma & Database Invariant Confirmation:**
- **Prisma Schema Changes:** Exactly ZERO (`prisma/schema.prisma` unmodified).
- **Migration Files Created:** Exactly ZERO (`prisma/migrations/` unmodified).
- **Production VPS / SSH Actions:** Exactly ZERO.
- **Git Commit / Push:** Exactly ZERO (all changes remain uncommitted in working tree as instructed).

---
*Report generated and validated against local development environment. Release candidate is ready for final authorization.*
