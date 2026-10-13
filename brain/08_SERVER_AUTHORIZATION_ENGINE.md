# Server Authorization Engine — EDCLIPSE

This document details the centralized server-side authorization engine (`src/lib/auth-server.ts`), its methods, error codes, and security enforcement pipelines in **EDCLIPSE**.

---

## 1. Engine Architecture & Phase 2 Single-Pass Optimization

All server routes and actions depend on `src/lib/auth-server.ts` for authentication, session verification, status enforcement, and entitlement checks.
- **Single-Pass Session Validation (`Edclipse 7.0 Phase 2`)**: `validateServerSession` loads `UserSession` with `include: { user: true }` in a single joined query. `requireAuthenticatedUser()` reuses that preloaded `User` row directly, reducing authentication overhead from 3 SQL queries to 2 SQL queries per request while preserving `sessionVersion`, revocation, and account status enforcement.
- **Direct Entitlement Fast-Path (`Edclipse 7.0 Phase 2`)**: `checkCourseEntitlement(userId, courseId)` checks for an active permanent or future-dated non-membership enrollment in 1 indexed query (`Enrollment_userId_courseId_key`) before falling back to `resolveCourseAccess`, and forwards any preloaded enrollment/user records so zero duplicate queries occur.

```mermaid
flowchart TD
    Req[Incoming API Request] --> AuthCheck["requireAuthenticatedUser()"]
    AuthCheck -->|Cookie missing or invalid| Err401["401 UNAUTHENTICATED"]
    AuthCheck -->|sessionVersion mismatch| ErrExp["401 SESSION_EXPIRED"]
    AuthCheck -->|User joined via validateServerSession| StatusCheck["requireActiveUser()"]
    StatusCheck -->|status == PENDING| ErrPend["403 ACCOUNT_PENDING"]
    StatusCheck -->|status == SUSPENDED| ErrSusp["403 ACCOUNT_SUSPENDED"]
    StatusCheck -->|status == REJECTED| ErrRej["403 ACCOUNT_REJECTED"]
    StatusCheck -->|status == ACTIVE| EntCheck["checkCourseEntitlement() / checkLectureEntitlement()"]
    EntCheck -->|Platform Staff Role| Grant["ACCESS GRANTED (Staff Preview)"]
    EntCheck -->|Valid Enrollment / Tier Access| Grant
    EntCheck -->|No Enrollment / Expired| Err403["403 FORBIDDEN"]
```

---

## 2. Core Functions & Signatures

### 2.1 `requireAuthenticatedUser()`
```typescript
export async function requireAuthenticatedUser(): Promise<{
  user: User | null;
  error?: "UNAUTHENTICATED" | "SESSION_EXPIRED" | "NOT_FOUND";
}>
```
- Reads HttpOnly cookie `vault_session`.
- Decodes and validates JWT signature.
- Queries `prisma.user.findUnique({ where: { id: session.userId } })`.
- **Enforces single active session**: Checks `user.sessionVersion === session.sessionVersion`. Returns `SESSION_EXPIRED` if mismatch.

### 2.2 `requireActiveUser()`
```typescript
export async function requireActiveUser(): Promise<{
  user: User | null;
  error?: "UNAUTHENTICATED" | "SESSION_EXPIRED" | "ACCOUNT_PENDING" | "ACCOUNT_SUSPENDED" | "ACCOUNT_REJECTED" | "NOT_FOUND";
}>
```
- Calls `requireAuthenticatedUser()`.
- Validates `user.status === "ACTIVE"`. Rejects pending, suspended, or rejected users.

### 2.3 `requireAdmin()`
```typescript
export async function requireAdmin(): Promise<{
  user: User | null;
  error?: string;
}>
```
- Calls `requireActiveUser()`.
- Validates `user.role` is one of the platform staff roles (`SUPER_ADMIN`, `ADMIN`, `PLATFORM_ADMIN`, `BILLING_ADMIN`, `SUPPORT_AGENT`). Returns `FORBIDDEN` if student.

### 2.4 `checkCourseEntitlement()`
```typescript
export async function checkCourseEntitlement(
  userId: string,
  courseId: string,
  userRole?: string
): Promise<{
  hasAccess: boolean;
  reason?: "NOT_ENROLLED" | "EXPIRED" | "REVOKED" | "COURSE_NOT_FOUND";
  enrollment?: Enrollment;
}>
```
- Universal staff preview: Returns `hasAccess: true` if `userRole === "SUPER_ADMIN" || userRole === "ADMIN" || userRole === "PLATFORM_ADMIN"`.
- Checks `prisma.enrollment.findUnique({ where: { userId_courseId: { userId, courseId } } })`.
- Validates `enrollment.status === "ACTIVE"` and (`enrollment.isUnlimited === true` OR `enrollment.expiresAt > now()`).

### 2.5 `checkLectureEntitlement()`
```typescript
export async function checkLectureEntitlement(
  userId: string,
  lectureId: string,
  userRole?: string
): Promise<{
  hasAccess: boolean;
  reason?: string;
  lecture?: Lecture;
}>
```
- Looks up lecture and its parent section & course ID.
- Executes `checkCourseEntitlement(userId, lecture.section.courseId, userRole)`.

### 2.6 `checkAttachmentEntitlement()`
```typescript
export async function checkAttachmentEntitlement(
  userId: string,
  attachmentId: string,
  userRole?: string
): Promise<{
  hasAccess: boolean;
  reason?: string;
  attachment?: Attachment;
}>
```
- Looks up attachment, lecture, and course ID.
- Executes `checkCourseEntitlement(userId, attachment.lecture.section.courseId, userRole)`.

### 2.7 `createAuditLog()`
```typescript
export async function createAuditLog(
  action: string,
  userId?: string,
  adminId?: string,
  courseId?: string,
  metadata?: Record<string, any>
): Promise<void>
```
- Records structured security and administrative actions in the `AuditLog` table.

---

## 3. Granular Platform Permissions Engine (`src/lib/permissions/service.ts`)

### 3.1 Permission Resolution Pipeline
1. **Super Admin Bypass**: If `user.role === "SUPER_ADMIN"`, all 39 platform permissions are granted automatically (`hasPlatformPermission` returns `true`).
2. **Owner-Only Guard**: Permissions in `OWNER_ONLY_PERMISSIONS` (`staff.assign_super_admin`, `owner.change_email`, `security.master_bypass`, `audit.purge`) can **never** be assigned or overridden to any non-Super Admin role.
3. **Staff Member Override Check**: Queries `StaffPermissionOverride` for `(userId, permission)`.
   - If `override === "ALLOW"`, access is granted.
   - If `override === "DENY"`, access is denied (`false`).
   - If `override === "DEFAULT"` or record does not exist, fall through to role defaults.
4. **Role Permission Default**: Queries `RolePermission` for `(user.role, permission)`.
   - If a custom row exists in the database, its `enabled` boolean value is used.
   - If not found in the database, the hardcoded fallback from `DEFAULT_ROLE_PERMISSIONS` is applied.

### 3.2 Staff Guards
- `requireStaffPermission(permission: PlatformPermission)`:
  Authenticates caller, verifies active status and staff role, resolves permission via the pipeline, and returns `403 FORBIDDEN` if unauthorized.
- `requireSuperAdmin()`:
  Authenticates caller and asserts `user.role === "SUPER_ADMIN"`.
- `assertNoSuperAdminConflict()`:
  Ensures no existing active `SUPER_ADMIN` is present before completing owner claims or role upgrades.

---

## 4. Trusted Device Verification & Staff Entitlement Bypass

### 4.1 Trusted Device Engine (`src/lib/trusted-device.ts`)
- **`verifyTrustedDevice(request: Request, userId: string)`**:
  - Extracts the raw token from the `edclipse_trusted_device` cookie.
  - Computes `sha256(rawToken)`.
  - Queries `TrustedDevice` where `tokenHash === hash && userId === userId && revokedAt === null && expiresAt > now()`.
  - Returns boolean and automatically updates `lastUsedAt` timestamp.
- **`revokeAllTrustedDevices(userId: string, reason: string)`**:
  - Atomically marks all active trusted devices for the user as revoked (`revokedAt = now()`, `revokeReason = reason`).
  - Triggered during password changes, email changes, and MFA deactivation.

### 4.2 Staff Entitlement Bypass
- `checkCourseEntitlement`, `checkLectureEntitlement`, and `checkAttachmentEntitlement` in `src/lib/auth-server.ts` check `isPlatformStaffRole(user.role)`.
- Staff members automatically receive `{ allowed: true, reason: "ADMIN_OVERRIDE" }`, ensuring seamless curriculum auditing and content inspection without requiring manual enrollment entries.


