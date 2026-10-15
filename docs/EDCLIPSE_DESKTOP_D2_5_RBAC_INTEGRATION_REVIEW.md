# EDCLIPSE DESKTOP CONTROL CENTER
# PHASE D2.5 — RBAC 4.0 INTEGRATION & PERMISSION ENGINE REVIEW
## Authoritative Server Evaluation, Capability Registry Mapping & Client Enforcement Invariants

---

## 1. AUTHORITATIVE BACKEND PERMISSION ENGINE REVIEW

Edclipse 7.0 enforces a strict, mathematical Staff & Permissions 4.0 engine. The desktop application is an unprivileged client that **never evaluates or alters permissions independently**.

### 1.1 The 10-Tier Hierarchy of Evaluation
When an administrative API or desktop session queries effective permissions, the server evaluates records through this deterministic pipeline (`src/lib/permissions/effective-4-0.ts`):

1. **Account & Status Gate:** Inactive, suspended, or rejected user accounts fail closed immediately (`ACCOUNT_INACTIVE_OR_SUSPENDED`).
2. **Permanent Invariant Gate:** Invariant capabilities (`security.master_bypass`, `staff.assign_super_admin`, `security.audit.purge`) are hardcoded as impossible to grant to any user or role (`PERMANENT_INVARIANT_BLOCKED`).
3. **Founder / True Owner Boundary:** The single claimed Platform Founder (`superAdminClaimedAt !== null`) holds absolute operational authority (`FOUNDER_ABSOLUTE_AUTHORITY`).
4. **Branch Permission Ceiling:** The user's assigned organizational branch (e.g. `COMMUNITY_SUPPORT`, `ACADEMIC_CURRICULUM`, `BILLING_OPERATIONS`) defines a hard outer boundary (`BRANCH_CEILING_BLOCKED`).
5. **Personal DENY Override:** Individual staff DENY records stored in Postgres are authoritative over role defaults and allow overrides (`PERSONAL_DENY`).
6. **Personal ALLOW Override:** Individual staff ALLOW records grant capabilities if within the branch ceiling (`PERSONAL_ALLOW`).
7. **Temporary Elevation Grants:** Active, unexpired grants elevate privileges within the branch ceiling (`TEMPORARY_ELEVATION`).
8. **Role Default Capabilities:** Baseline capabilities granted by the canonical role if within the branch ceiling (`ROLE_DEFAULT`).
9. **Prerequisite Dependency DAG Resolution:** Recursive directed acyclic graph check; fails closed if any parent prerequisite is missing or denied (`MISSING_DEPENDENCY`).
10. **Team Membership Invariant:** Team memberships grant strictly **zero** security permissions (`DEFAULT_DENIED`).

---

## 2. CLIENT-SIDE CANONICAL CAPABILITY MAPPING

In Phase D2, temporary shorthand capability strings (`"subtitles.manage"`, `"curriculum.manage"`, `"audit.view"`) were used in mock fixtures. In Phase D2.5, all client-side capability references are strictly standardized to the canonical identifiers defined in `src/lib/permissions/capability-registry-4-0.ts`.

### 2.1 Canonical Capability Cross-Reference Table

| Module / Feature | Canonical 4.0 Capability ID | Sensitivity | Presentation Policy | Audited Roles with Default Grant |
| :--- | :--- | :--- | :--- | :--- |
| **Subtitle Management** | `content.curriculum.subtitles.manage` | `STANDARD` | `LOCKED` | `ADMINISTRATOR`, `HEAD_ADMINISTRATOR`, `SENIOR_ADMINISTRATOR`, `FOUNDER`, `MODERATOR`, `INSTRUCTOR` |
| **Curriculum Structure** | `content.curriculum.view` | `STANDARD` | `LOCKED` | `ADMINISTRATOR`, `HEAD_ADMINISTRATOR`, `SENIOR_ADMINISTRATOR`, `FOUNDER`, `HEAD_MODERATOR`, `INSTRUCTOR` |
| **Bunny Bulk Import** | `content.curriculum.video.bulk_import` | `STANDARD` | `LOCKED` | `ADMINISTRATOR`, `HEAD_ADMINISTRATOR`, `SENIOR_ADMINISTRATOR`, `FOUNDER` |
| **Video Link / Replace** | `content.curriculum.video.link` | `STANDARD` | `LOCKED` | `ADMINISTRATOR`, `HEAD_ADMINISTRATOR`, `FOUNDER`, `INSTRUCTOR` |
| **Staff Audit Inspection** | `security.audit.view` | `SENSITIVE` | `LOCKED` | `ADMINISTRATOR`, `HEAD_ADMINISTRATOR`, `SENIOR_ADMINISTRATOR`, `FOUNDER` |
| **User Directory View** | `users.directory.view` | `STANDARD` | `LOCKED` | `ADMINISTRATOR`, `HEAD_ADMINISTRATOR`, `FOUNDER`, `HEAD_MODERATOR`, `MODERATOR` |
| **User PII Export** | `users.directory.export` | `HIGH_RISK` | `LOCKED` | `HEAD_ADMINISTRATOR`, `SENIOR_ADMINISTRATOR`, `FOUNDER` (Excluded from Moderator/Admin) |
| **Staff Roster View** | `staff.roster.view` | `STANDARD` | `LOCKED` | `ADMINISTRATOR`, `HEAD_ADMINISTRATOR`, `FOUNDER`, `HEAD_MODERATOR` |

---

## 3. FAIL-CLOSED CLIENT BEHAVIOR & INTEGRATION INVARIANTS

### Invariant 1: Client Hiding is Not Security
- Hiding or disabling a button in the desktop UI is purely a user convenience.
- Every protected backend endpoint (`/api/desktop/me`, `/api/desktop/device/*`, and future `/api/desktop/videos/*`) independently verifies the incoming access token and enforces permissions on live database records via `requireDesktopStaff(req, requiredCapability)`.

### Invariant 2: Mid-Session Permission Changes & Dynamic Invalidation
- When an administrator modifies a staff member's role or overrides on the web console, the user's `sessionVersion` or Postgres permissions are updated immediately.
- The desktop access token lasts only 15 minutes. When the token rotates via `/api/desktop/auth/refresh`, the server re-resolves the complete capability map against live Postgres data.
- If an endpoint returns HTTP 403 `INSUFFICIENT_CAPABILITY`, the desktop client catches the error, marks the capability as denied, and renders the `PermissionDeniedState` view.

### Invariant 3: Zero Local Privilege Escalation
- The desktop application cannot create, grant, or alter permissions.
- In-memory capabilities are treated as read-only presentation hints.
