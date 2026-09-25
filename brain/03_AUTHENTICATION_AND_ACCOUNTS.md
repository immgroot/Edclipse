# Authentication, Accounts & Session Control — VAULT LEARN

This document describes the complete authentication architecture, account approval flow, session validation, password security, and single-session enforcement in **VAULT LEARN**.

---

## 1. Account Lifecycle

```mermaid
stateDiagram-v2
    [*] --> PENDING: Student Registers (/register)
    PENDING --> ACTIVE: Admin Approves (/admin/users/[id])
    PENDING --> REJECTED: Admin Rejects
    ACTIVE --> SUSPENDED: Admin Suspends
    SUSPENDED --> ACTIVE: Admin Reactivates
    ACTIVE --> [*]: Permanent Delete (optional)
```

1. **Registration (`PENDING`)**:
   - Prospective students register at `/register` by submitting Name, Email, Password, and Confirm Password.
   - The client verifies `password === confirmPassword` and sends both `password` and `confirmPassword` in the JSON request payload.
   - Separate visibility toggles (`showPassword` and `showConfirmPassword`) allow users to verify inputs independently.
   - Password requirements are enforced uniformly across frontend and backend: minimum 8 characters, non-empty, and strict equality confirmation.
   - Form inputs include explicit accessibility, `name`, `id`, and `autoComplete` attributes (`autoComplete="new-password"`) to prevent browser autofill corruption.
   - Password is salted and hashed using bcrypt (10 rounds).
   - An account record is created with `status: "PENDING"`, `role: "STUDENT"`, and `sessionVersion: 1`.
   - The user is redirected to `/pending-approval`.
   - Any login attempt while `status === "PENDING"` returns `403 Forbidden` with `"Your account is waiting for administrator approval. You will be able to access VAULT LEARN after your account has been approved."`.

2. **Approval (`ACTIVE`)**:
   - An administrator views pending applications at `/admin/users`.
   - Clicking "Approve" updates `status: "ACTIVE"`, sets `membershipType: "NORMAL"`, `membershipStartedAt: now()`, and `membershipExpiresAt: now() + 45 days` (unless already configured).
   - An audit log entry (`USER_APPROVE`) is recorded.

3. **Suspension (`SUSPENDED`)**:
   - If an account is suspended, all subsequent requests by that user return `403 Forbidden` with `"Your account has been suspended."`.
   - Rotating `sessionVersion` forces immediate termination of active client cookies.

---

## 2. Single Active Session Enforcement

To prevent account sharing and credential abuse, each student account is permitted exactly **one** concurrent active login session.

### 2.1 The `sessionVersion` Mechanism
1. The `User` database model contains `sessionVersion: Int @default(1)`.
2. When a user authenticates via `/api/auth/login`:
   - `sessionVersion` is incremented in the database (`user.sessionVersion + 1`).
   - The signed JWT cookie (`vault_session`) embeds the newly issued `sessionVersion`.
3. On every protected request, the server executes `requireAuthenticatedUser()`:
   ```typescript
   if (user.sessionVersion !== sessionToken.sessionVersion) {
     return { user: null, error: "SESSION_EXPIRED" };
   }
   ```
4. **Behavior on Device Collision**:
   - Student logs in on **Computer A** (issued `sessionVersion: 2`).
   - Student later logs in on **Computer B** (DB increments to `sessionVersion: 3`, Computer B issued `sessionVersion: 3`).
   - Computer A attempts to stream video or save progress with its old token (`sessionVersion: 2`).
   - The server detects `user.sessionVersion (3) !== sessionToken.sessionVersion (2)` and immediately rejects the request with `401 Unauthorized` / `SESSION_EXPIRED`.
   - Computer A is redirected back to `/login`.

### 2.2 Administrator Force Logout
- An administrator can click "Force Logout" on `/admin/users/[id]`.
- This executes `PATCH /api/admin/users/[id]` with `{ forceLogout: true }`, incrementing `user.sessionVersion`.
- All devices currently holding sessions for that user are immediately invalidated on their next request.

---

## 3. Session Cookie & Security Attributes

The session token is an encrypted/signed JSON Web Token managed via the `jose` library:
- **Algorithm**: `HS256`
- **Secret**: `SESSION_SECRET` environment variable (minimum 32-byte secret)
- **Cookie Name**: `vault_session`
- **Cookie Options**:
  - `httpOnly: true` (inaccessible to browser JavaScript, preventing XSS token theft)
  - `secure: true` in production (`process.env.NODE_ENV === "production"`)
  - `sameSite: "lax"` (mitigates CSRF while allowing seamless top-level navigation)
  - `path: "/"`
  - `maxAge: 30 * 24 * 60 * 60` (30 days validity, subject to `sessionVersion` match)

---

## 4. Edge Middleware Protection

The edge middleware (`src/middleware.ts`) intercepts all incoming requests before page rendering:
- Public routes: `/login`, `/register`, `/pending-approval`, `/api/auth/*`
- Unauthenticated requests to protected routes redirect to `/login`.
- Authenticated users with `status === "PENDING"` navigating to protected student or admin pages are redirected to `/pending-approval`.
- Students attempting to access `/admin/*` routes receive `403 Forbidden` or redirect to `/`.
