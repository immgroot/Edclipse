# Authentication, Accounts & Session Control — EDCLIPSE

This document describes the complete authentication architecture, verified email onboarding, account approval flow, session validation, password security, two-factor authentication (MFA), and single-session enforcement in **EDCLIPSE** ("Premium learning. Within reach.").

---

## 1. Account Lifecycle & State Machine

```mermaid
stateDiagram-v2
    [*] --> UNVERIFIED: Student Registers (/register)
    UNVERIFIED --> PENDING: Student Verifies Email (/api/auth/verify-email)
    PENDING --> ACTIVE: Admin Approves (/admin/users/[id])
    PENDING --> REJECTED: Admin Rejects (Requires reason)
    REJECTED --> ACTIVE: Admin Re-Approves (Resets 45d membership)
    ACTIVE --> SUSPENDED: Admin Suspends (Requires reason)
    SUSPENDED --> ACTIVE: Admin Reactivates
    ACTIVE --> [*]: Permanent Deletion (Admin Danger Zone, Type 'DELETE')
    UNVERIFIED --> [*]: Permanent Deletion (Admin Danger Zone)
    PENDING --> [*]: Permanent Deletion (Admin Danger Zone)
```

### 1.1 Lifecycle States & Transitions

1. **Registration (`UNVERIFIED`)**:
   - Prospective students register at `/register` by submitting Name, Email, Password, and Confirm Password.
   - Frontend and backend enforce minimum 8 characters, non-empty, and strict equality confirmation.
   - Password is salted and hashed using bcrypt (10 rounds).
   - An account record is created with `status: "UNVERIFIED"`, `role: "STUDENT"`, and `sessionVersion: 1`.
   - A 256-bit cryptographically secure token is generated via `crypto.randomBytes(32).toString('hex')`. Its SHA-256 hash is saved in `EmailVerificationToken` with a 24-hour expiration window.
   - A verification email is dispatched containing a direct link to `/verify-email?token=<raw_token>` (which forwards seamlessly to `/account-status?token=<raw_token>`).
   - A signed `edclipse_account_status_token` cookie is issued.
   - The user is immediately redirected to `/account-status` displaying Step 2: "Check Your Email" with masked email (e.g. `ga***@gmail.com`), resend button with cooldown, and manual status refresh.
   - Registration does **NOT** start the 45-day membership duration.
   - Any login attempt while `status === "UNVERIFIED"` returns `403 Forbidden` with `redirectTo: "/account-status"` and sets the signed status token cookie, guiding the user to verify their email.

2. **Email Verification (`PENDING`)**:
   - The learner navigates to `/verify-email?token=<token>` or directly visits `/account-status?token=<token>`.
   - `/api/auth/verify-email` hashes the token with SHA-256, matches it against unconsumed tokens in `EmailVerificationToken`, verifies `expiresAt > now()`, and atomically marks the token as used / deletes it.
   - The user's status transitions from `UNVERIFIED` &rarr; `PENDING`, and `emailVerifiedAt` is populated.
   - An `AccountAction` audit log is recorded (`VERIFY_EMAIL`).
   - The signed `edclipse_account_status_token` is refreshed.
   - The `/account-status` page displays Step 3: "Waiting for Approval".
   - **Crucial Rule**: Email verification does **NOT** start the 45-day membership duration.
   - Any login attempt while `status === "PENDING"` returns `403 Forbidden` with `redirectTo: "/account-status"`.

3. **Administrator Approval (`ACTIVE`)**:
   - An administrator views pending applications at `/admin/users` or `/admin/users/[id]`.
   - Clicking "Approve" transitions `status: "ACTIVE"`, records `AccountAction` (`APPROVED`), dispatches an approval notification email, and **strictly begins the 45-day membership duration** (`membershipStartedAt: now()`, `membershipExpiresAt: now() + 45 days`).
   - Upon clicking "Check Status" on `/account-status` or refreshing, the user sees Step 4: "Access Approved" with a direct link to Log In.

4. **Rejection & Non-Terminal Re-Approval (`REJECTED`)**:
   - An administrator rejects an application via a dedicated modal requiring a structured rejection reason.
   - The user status transitions to `REJECTED`, `rejectionReason`, `rejectedAt`, and `rejectedByAdminId` are saved, and an `AccountAction` (`REJECTED`) is recorded.
   - Login attempts receive `403 Forbidden` with `redirectTo: "/account-status"` and display the safe rejection reason.
   - **Re-Approval**: Rejection is non-terminal. Administrators can click "Re-Approve Account" on `/admin/users/[id]`. This resets `status: "ACTIVE"`, clears prior rejection fields, records `AccountAction` (`APPROVED`), dispatches an approval email, and initializes a fresh 45-day membership window.

5. **Suspension & Reactivation (`SUSPENDED`)**:
   - Admin suspends an active account via modal requiring a mandatory reason.
   - The user status transitions to `SUSPENDED`, `suspensionReason`, `suspendedAt`, and `suspendedByAdminId` are recorded, and `sessionVersion` is incremented to invalidate active sessions across all devices.
   - Login attempts receive `403 Forbidden` with `redirectTo: "/account-status"` and display the structured suspension reason.
   - Admin can reactivate the account with one click, restoring `ACTIVE` status.

6. **Permanent Account Deletion**:
   - Admin can permanently delete a student account from `/admin/users/[id]` in the "Danger Zone".
   - The admin modal enforces typing the exact word `DELETE` before the delete action is enabled.
   - Self-deletion by the logged-in administrator is strictly prohibited (`400 Bad Request`).
   - Non-admin callers receive `401 Unauthorized` or `403 Forbidden`.
   - Deletion executes atomically in a database transaction:
     - `Payment` records have `userId` set to `null` and notes updated to `[Account Deleted - Anonymized Financial Record]` to preserve revenue records and audit integrity.
     - `Progress`, `Note`, `Bookmark`, `Enrollment`, `EmailVerificationToken`, and `AccountAction` rows belonging to the user are completely deleted.
     - An immutable `AuditLog` row (`USER_DELETED_PERMANENTLY`) is saved with administrative metadata.
     - The `User` record is permanently deleted.
   - **Re-Registration**: The deleted email address can immediately register again as a brand-new user with fresh ID, starting in `UNVERIFIED` state, with 0 enrollments, 0 progress, and null membership.

---

## 2. Single Active Session Enforcement

To prevent account sharing and credential abuse, each student account is permitted exactly **one** concurrent active login session.

### 2.1 The `sessionVersion` Mechanism
1. The `User` database model contains `sessionVersion: Int @default(1)`.
2. When a user authenticates via `/api/auth/login`:
   - `sessionVersion` is incremented in the database (`user.sessionVersion + 1`).
   - The signed JWT cookie (`private_lms_session`) embeds the newly issued `sessionVersion`.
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
   - Computer A is redirected back to `/login?reason=session_expired`.

### 2.2 Rapid Client-Side Detection (`SessionMonitor`)
To ensure students do not continue interacting with stale cached pages when another device logs in or an admin suspends/rejects their account:
- `src/components/SessionMonitor.tsx` runs in the root application layout.
- Listens to window `focus` events and route navigations, plus an active heartbeat (45-60s).
- Queries `/api/auth/session-status` which validates current `sessionVersion` and account `status`.
- If invalidated, immediately logs the client out locally and redirects to `/login` with the appropriate safe reason code (`session_expired`, `suspended`, or `rejected`).

### 2.3 Administrator Force Logout
- An administrator can click "Force Logout" on `/admin/users/[id]`.
- This increments `user.sessionVersion` and records `AccountAction` (`FORCE_LOGOUT`).
- All active devices are immediately evicted on their next heartbeat or network request.

---

## 3. Two-Factor Authentication (TOTP MFA)

EDCLIPSE supports RFC 6238 Time-Based One-Time Passwords (TOTP) for high-security administrator accounts:
- Secret generation: 20-byte cryptographically random secret encoded in Base32.
- Algorithm: HMAC-SHA1, 30-second time step, 6-digit verification code.
- Drift tolerance: ±1 time-step window (90-second total validity) to accommodate client clock skew.
- Setup flow at `/admin/settings`: administrator copies secret, enters code from Google Authenticator / 1Password, and confirms setup.
- Login flow: if `user.mfaEnabled === true`, password authentication returns `{ requiresMfa: true, mfaType: "TOTP" }`. The login UI renders an MFA challenge screen, verifying the TOTP code before issuing the session cookie.

---

## 4. Session Cookie & Security Configuration

The session token is an encrypted/signed JSON Web Token managed via the `jose` library:
- **Algorithm**: `HS256`
- **Secret**: `SESSION_SECRET` environment variable (minimum 32-byte secret)
- **Cookie Name**: `private_lms_session`
- **Cookie Options**:
  - `httpOnly: true` (inaccessible to browser JavaScript, preventing XSS token theft)
  - `secure: true` in production (`process.env.NODE_ENV === "production"`)
  - `sameSite: "lax"` (mitigates CSRF while allowing seamless top-level navigation)
  - `path: "/"`
  - `maxAge: 30 * 24 * 60 * 60` (30 days validity, subject to `sessionVersion` match)

---

## 5. Safe Error & Reason Code Architecture

To prevent reflected cross-site scripting (XSS) or open redirection attacks via URL parameters:
- Application redirects and login query strings only use strictly typed, whitelisted reason codes:
  - `session_expired` &rarr; `"Your session has expired or another device logged into your account."`
  - `suspended` &rarr; `"Your account has been suspended by an administrator."`
  - `rejected` &rarr; `"Your account application was reviewed and not approved."`
  - `logged_out` &rarr; `"You have been logged out."`
- The client UI resolves these codes through a dictionary mapping and never blindly injects arbitrary query parameters into the DOM.

---

## 6. Environment-Aware Application Base URL & Transactional Link Generation (`APP_URL`)

All transactional emails, verification links, password reset links, and login redirections are generated through a centralized helper in `src/lib/app-url.ts`.

### 6.1 Base URL Resolution Hierarchy
1. `process.env.APP_URL` — Primary server-side environment variable (required on production deployments such as Vercel).
2. `process.env.NEXT_PUBLIC_APP_URL` — Backward compatibility fallback.
3. `process.env.VERCEL_PROJECT_PRODUCTION_URL` — Vercel system production domain fallback.
4. `process.env.VERCEL_URL` — Vercel preview deployment fallback.
5. `"http://localhost:3000"` — Safe development/testing fallback.

### 6.2 Normalization Guarantees
- **Trailing Slash Stripping**: Handles base URLs configured with or without trailing slashes (`https://edclipse.vercel.app/` &rarr; `https://edclipse.vercel.app`) to eliminate double slashes like `//verify-email`.
- **Protocol Enforcement**: Automatically prepends `https://` if a naked hostname is provided (e.g. `edclipse.vercel.app`).
- **Query Parameter Encoding**: Automatically encodes query parameters safely via standard `URL` and `URLSearchParams` APIs.

### 6.3 Link Generation Helpers
- `getAppUrl()`: Returns the normalized base URL.
- `getVerificationUrl(token)`: Generates `${APP_URL}/verify-email?token=${token}`.
- `getLoginUrl(redirectTo?)`: Generates `${APP_URL}/login` or `${APP_URL}/login?from=${redirectTo}`.
- `getPasswordResetUrl(token)`: Generates `${APP_URL}/reset-password?token=${token}`.
- `buildAppUrl(path, queryParams?)`: Generic builder for future transactional email actions.

### 6.4 Security Invariant: Token Privacy
Raw verification and reset tokens are only exposed in the outgoing email link dispatched via Resend. API responses and audit logs never return or expose raw tokens, and the database strictly stores one-way SHA-256 hashes (`tokenHash`).

---

## 7. Account Tiers & Trial State Resolution

### 7.1 Access Tier Hierarchy
1. **Free Tier (`FREE_TIER`)**:
   - Accounts without an active membership subscription (`membershipExpiresAt === null || membershipExpiresAt < now()`).
   - The user's membership plan name is authoritatively resolved as **`"None (Free Tier)"`**.
   - **Crucial Rule**: The string `"Standard Membership"` must NEVER be displayed as a default or fallback for free tier users.
   - Free tier users can access free sample lectures and activate the one-time 24-hour trial.

2. **24-Hour Trial Tier (`TRIAL_ACTIVE`)**:
   - While the 24-hour trial is active (`trialStartedAt <= now() && trialExpiresAt > now()`), the student enjoys full trial access to one chosen course.
   - Admin UI displays:
     - Badge: `Active Trial`
     - Allowance: `1 / 1 used`
     - Countdown: Live hours/minutes remaining until `trialExpiresAt`.

3. **Active Membership Tier (`PAID_ACTIVE`)**:
   - Students with an active paid or admin-granted membership (`membershipExpiresAt > now()`).
   - Plan name displays the snapshot name of the active `SubscriptionPeriod` (e.g. `"Pro Learner Monthly"` or `"Welcome Offer"`).
   - Unlocks full access according to their course allowance.

### 7.2 Trial Lifecycle Accounting
- Before activation: `trialUsed: false`, displayed in Admin Console as `0 / 1 used (Available)`.
- Upon activation: `trialUsed: true`, `trialStartedAt: now()`, `trialExpiresAt: now() + 24h`, displayed as `1 / 1 used (Active)`.
- Post-expiration: `trialUsed: true`, `trialExpiresAt <= now()`, displayed as `1 / 1 used (Expired)`.
- Re-activation of trial is blocked at the database level (`trialUsed === true -> 400 TRIAL_ALREADY_USED`).

---

## 8. Platform Staff Hierarchy & Super Admin Security

### 8.1 Staff Roles
In addition to standard `STUDENT` accounts, EDCLIPSE defines an authoritative staff hierarchy:
1. **`SUPER_ADMIN`**: The single root platform owner. Has inviolable bypass across all platform capabilities, exclusive authority over owner-only permissions (`staff.assign_super_admin`, `owner.change_email`, `security.master_bypass`, `audit.purge`), and controls role permission defaults and staff invitations.
2. **`PLATFORM_ADMIN`**: Operational lead with comprehensive content, course, user management, and configuration permissions.
3. **`BILLING_ADMIN`**: Financial controller with wallet ledger adjustment, payment inspection, subscription management, and transaction refund capabilities.
4. **`SUPPORT_AGENT`**: Frontline student care agent with ticket queue access, student communication, lecture notes review, and progress visibility.

### 8.2 Inviolable Single Super Admin Invariant
The platform enforces that **EXACTLY ONE** `SUPER_ADMIN` account may exist:
- **Database Engine Invariant**: Enforced by a partial unique index in PostgreSQL:
  ```sql
  CREATE UNIQUE INDEX "unique_super_admin_idx" ON "User"("role") WHERE "role" = 'SUPER_ADMIN';
  ```
- **Application Guard**: `assertNoSuperAdminConflict()` in `src/lib/permissions/service.ts` blocks any invitation, role upgrade, or claim attempt if a Super Admin is already active.

### 8.3 One-Time Owner Claim & Hardened Platform Invariant
- Initial/unclaimed state: Unclaimed setup accesses `/admin/claim-owner`.
- **Fail-Closed Invariant**: `POST /api/admin/owner-claim/start` and `POST /api/admin/owner-claim/mfa-init` immediately fail closed if ANY owner or Super Admin exists (`superAdminClaimedAt !== null`, or role is `SUPER_ADMIN`, `FOUNDER`, `CO_FOUNDER`, or staff role is `FOUNDER`). Once claimed, the endpoint cannot be used to create secondary owners or escalate privileges.
- **Emergency Recovery**: Post-claim emergency recovery is exclusively handled via:
  1. Cryptographic single-use 64-bit recovery codes.
  2. Verified Email OTP to the owner's primary email.
  3. Formal founder transfer capability (`security.founder.transfer.*`).
- **Claim Sequence**:
  - **Step 1 (Email Verification)**: Submits real owner email. Dispatches a 6-digit cryptographic verification code via Resend (`sendOwnerClaimCodeEmail`). Stored as a salted bcrypt hash with 15-minute expiration.
  - **Step 2 (Strong Password Reset)**: Enforces $\ge 8$ characters (recommended $\ge 10$), uppercase, lowercase, numbers, and symbols.
  - **Step 3 (RFC 6238 TOTP MFA Setup & Replay Defense)**: Generates a 160-bit Base32 secret, verifies TOTP token, and initializes monotonic counter tracking (`totpLastUsedCounter`) to prevent token replay within the 30-second window.
  - **Completion & Storage Security**:
    - Stores TOTP secret at rest protected by AES-256-GCM envelope encryption (`mfaSecretEncrypted`, format `enc:v1:<iv>:<tag>:<ciphertext>`).
    - Issues 10 single-use 64-bit recovery codes (`XXXX-XXXX-XXXX-XXXX`), stored as salted bcrypt hashes in `User.mfaRecoveryCodes`.
    - Atomically sets `role: "SUPER_ADMIN"`, `mfaEnabled: true`, `mfaTotpEnabled: true`, `mfaPreferredMethod: "TOTP"`, `superAdminClaimedAt: now()`.
    - Establishes fresh session with `mfaVerified: true` and current `authTime`.

### 8.4 Single-Use 64-Bit Recovery Code Vault
- **High-Entropy Format**: 64-bit CSPRNG entropy formatted into four 4-character uppercase alphanumeric blocks: `XXXX-XXXX-XXXX-XXXX` ($1.84 \times 10^{19}$ combinations).
- **Salted Hashing**: Stored strictly as salted bcrypt hashes in the database (never plaintext).
- **Single-Use Atomicity**: Consumption removes the code permanently from the user record inside an atomic database update.
- **Retired Formats**: Legacy 32-bit recovery codes are retired and strictly rejected by `normalizeRecoveryCode`.
- **Rate Limiting**: Max 5 recovery code verification attempts per 15-minute sliding window across challenges.

### 8.5 30-Day Trusted Device MFA Architecture & Staff Exclusion Invariant
To balance zero-trust security with seamless student experience, EDCLIPSE implements optional 30-day device trust for MFA-enabled accounts with strict role boundaries:
1. **INVIOLABLE STAFF EXCLUSION INVARIANT**:
   - **Platform Staff, Founder, and Administrator accounts CAN NEVER bypass mandatory MFA via trusted devices.**
   - `verifyTrustedDevice()` strictly returns `{ isValid: false, reason: "STAFF_MFA_MANDATORY" }` for all staff roles (`SUPER_ADMIN`, `FOUNDER`, `ADMIN`, `SUPPORT_AGENT`, etc.).
   - Login endpoints refuse to set trusted device cookies or skip MFA challenges for staff accounts.
   - Device trust is strictly reserved for `STUDENT` accounts who voluntarily enable MFA.
1. **Cryptographic Token Mechanics**:
   - High-entropy 256-bit raw random hex token generated via `crypto.randomBytes(32).toString("hex")`.
   - The raw token is stored exclusively in the browser's `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/` cookie: `edclipse_trusted_device` (max-age: 30 days / 2,592,000s).
   - The database (`TrustedDevice`) stores strictly the deterministic SHA-256 hash (`tokenHash`), preventing token compromise even if database records are dumped.
2. **Login Verification Sequence**:
   - **Step 1**: User submits email & password. Primary credentials must always be valid (passwords are NEVER skipped).
   - **Step 2**: If `mfaEnabled: true`, server inspects `edclipse_trusted_device` cookie:
     - Extracts cookie value, computes SHA-256 hash, and queries `TrustedDevice` for `tokenHash`, `userId`, `revokedAt: null`, `expiresAt > now()`.
     - **If valid trust token found**: Server updates `lastUsedAt = now()`, issues the full `edclipse_session` token immediately, and records `LOGIN_MFA_SKIPPED_TRUSTED_DEVICE` in the audit log. The user bypasses the TOTP prompt.
     - **If invalid, expired, revoked, or absent**: Server issues temporary MFA token and prompts for 6-digit TOTP / recovery code with a `[ ] Trust this device for 30 days` checkbox.
   - **Step 3**: Upon successful TOTP verification with trust requested:
     - Server creates a `TrustedDevice` record, computes `expiresAt = now() + 30 days`, captures client device label, browser, OS, IP, and User-Agent, and attaches the 30-day `edclipse_trusted_device` cookie.
3. **Automated Security Invalidation Triggers**:
   - Changing password (`/api/auth/change-password`): Immediately calls `revokeAllTrustedDevices(userId, "SECURITY_RESET")`.
   - Changing email (`/api/auth/change-email`): Immediately calls `revokeAllTrustedDevices(userId, "SECURITY_RESET")`.
   - Disabling MFA (`/api/auth/mfa/disable`): Immediately calls `revokeAllTrustedDevices(userId, "MFA_DISABLED")`.
4. **Mandatory Step-Up Re-Authentication**:
   - Trusted device status exempts users *only* from the secondary factor during initial session login.
   - High-risk operations (changing password, updating email, disabling MFA, assigning staff roles, or executing Super Admin owner actions) strictly mandate fresh TOTP re-authentication regardless of browser trust.
5. **Decoupled Lifecycle**:
   - Active session tokens (`edclipse_session` / `UserSession`) and browser trust tokens (`edclipse_trusted_device` / `TrustedDevice`) are decoupled. Signing out of an active session invalidates the session token, but retains browser trust for subsequent logins on that trusted computer until explicit removal or security reset.

### 8.6 Idempotent Session Revocation & Edge Guard Alignment
1. **Remote Session Invalidation**:
   - Endpoints: `DELETE /api/auth/sessions?sessionId=...`, `POST /api/auth/sessions/revoke-others`, and `POST /api/auth/sessions/[id]/revoke`.
   - All session revocation endpoints are fully idempotent. If a session was already revoked or expired, the endpoint returns HTTP 200 with `{ success: true, alreadyRevoked: true }` instead of failing with 404/405.
   - User security UI (`/account/security`) cleanly handles non-JSON network drops, shows inline confirmation banners, and visually distinguishes active sessions from past historical sessions.
2. **Staff Edge Guard Alignment**:
   - Middleware (`src/middleware.ts`) and client navigation guards (`src/components/Navbar.tsx`) evaluate staff permissions using `isPlatformStaffRole` (`SUPER_ADMIN`, `PLATFORM_ADMIN`, `BILLING_ADMIN`, `SUPPORT_AGENT`).
   - Obsolete checks testing strictly `role === "ADMIN"` have been replaced to ensure `SUPER_ADMIN` and other staff roles have continuous, unhindered access to administrative routes and controls.

### 8.7 Persistent Rollout Activation & 14-Day Staff Grace Period Architecture
1. **Persistent Rollout Epoch Resolution**:
   - Priority: (1) `MFA_ROLLOUT_ACTIVATION_DATE` environment variable, (2) `MFA_ROLLOUT_ACTIVATED` database audit record, (3) Persistent in-memory fallback.
   - Prevents moving targets: The rollout activation date is immutable once established.
2. **Fair Enrollment Window for Existing Staff**:
   - Existing staff accounts created prior to rollout activation receive a full 14-day enrollment window calculated from the persistent activation date.
   - During the 14-day window, staff evaluate status as `GRACE_PERIOD` with prominent warnings.
3. **Idempotent Migration Stamping**:
   - Step 5 of `20261017_phase3a_mfa_schema/migration.sql` stamps `mfaEnforcementDeadline = NOW() + INTERVAL '14 days'` strictly `WHERE mfaEnforcementDeadline IS NULL`.
   - Subsequent container restarts, server reboots, or database migrations will **NEVER** overwrite existing deadlines or reset enforcement.
4. **Sandboxed Enforcement Setup (`ENFORCED`)**:
   - Once the 14-day deadline expires, unenrolled staff cannot access privileged dashboard, course, or desktop endpoints.
   - The server issues a short-lived 15-minute purpose-bound `mfa_setup_required` token allowing access exclusively to `/auth/mfa/setup` until enrollment is completed. No permanent lockout; zero administrative bypass.



