# Server Authorization Engine — VAULT LEARN

This document details the centralized server-side authorization engine (`src/lib/auth-server.ts`), its methods, error codes, and security enforcement pipelines in **VAULT LEARN**.

---

## 1. Engine Architecture

All server routes and actions depend on `src/lib/auth-server.ts` for authentication, session verification, status enforcement, and entitlement checks.

```mermaid
flowchart TD
    Req[Incoming API Request] --> AuthCheck["requireAuthenticatedUser()"]
    AuthCheck -->|Cookie missing or invalid| Err401["401 UNAUTHENTICATED"]
    AuthCheck -->|sessionVersion mismatch| ErrExp["401 SESSION_EXPIRED"]
    AuthCheck -->|User found| StatusCheck["requireActiveUser()"]
    StatusCheck -->|status == PENDING| ErrPend["403 ACCOUNT_PENDING"]
    StatusCheck -->|status == SUSPENDED| ErrSusp["403 ACCOUNT_SUSPENDED"]
    StatusCheck -->|status == REJECTED| ErrRej["403 ACCOUNT_REJECTED"]
    StatusCheck -->|status == ACTIVE| EntCheck["checkCourseEntitlement() / checkLectureEntitlement()"]
    EntCheck -->|Role == ADMIN| Grant["ACCESS GRANTED (Universal Bypass)"]
    EntCheck -->|Valid Enrollment| Grant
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
- Validates `user.role === "ADMIN"`. Returns `FORBIDDEN` if student.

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
- Universal admin bypass: Returns `hasAccess: true` if `userRole === "ADMIN"`.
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
