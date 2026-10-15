# EDCLIPSE DESKTOP CONTROL CENTER
# PHASE D2 — AUTHENTICATION & RBAC 4.0 SECURITY AUDIT
## Comprehensive Read-Only Audit of LMS Security Infrastructure & Desktop Integration Baseline

---

## 1. EXECUTIVE SUMMARY & AUDIT OBJECTIVE

This document records the read-only architectural and security audit of the existing Edclipse 7.0 learning management platform and its desktop companion (`apps/edclipse-desktop/`). 

The objective of Phase D2 is to establish a **cryptographically secure, server-authoritative bridge** between Edclipse Desktop and the production LMS backend without:
1. Collecting or processing raw user passwords inside the desktop client.
2. Embedding web login forms in untrusted webviews.
3. Compromising the integrity of student authentication or course access.
4. Distributing cloud credentials, database connection strings, or JWT master secrets.
5. Circumventing the existing RBAC 4.0 effective permission hierarchy.

---

## 2. EXISTING LMS AUTHENTICATION ARCHITECTURE AUDIT

### 2.1 Authentication Paradigm & Provider Evaluation
- **Authentication Nature:** First-party custom session-based authentication backed by bcrypt password hashes and signed JSON Web Tokens (JWT).
- **External Identity Providers:** None currently in production (no Google, GitHub, or generic OAuth 2.0 Identity Providers configured; authentication is fully self-hosted within the PostgreSQL database).
- **OAuth 2.0 Server Status:** **Edclipse is NOT an OAuth 2.0 Authorization Server.** It does not expose standard OAuth 2.0 endpoints (`/oauth/authorize`, `/oauth/token`, `/.well-known/openid-configuration`).
- **Architectural Directive Compliance:** Per Section 5 of the Phase D2 Directive, we must **not pretend** the existing backend is a full third-party OAuth provider. Instead, we design and implement a **first-party Desktop Authorization Code + PKCE Protocol** adhering strictly to RFC 7636 security invariants.

### 2.2 Core Authentication Files & Functions

| File Path | Core Role | Audited Security Mechanisms |
| :--- | :--- | :--- |
| [`src/lib/auth-secrets.ts`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/src/lib/auth-secrets.ts) | Secret Resolution | Derives JWT signing secret from `SESSION_SECRET` or fallback with minimum entropy checks. |
| [`src/lib/auth-server.ts`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/src/lib/auth-server.ts) | Server Auth Layer | Implements `signSessionToken`, `verifySessionToken`, `setSessionCookie`, `getSession`, `requireAuthenticatedUser`, `requireActiveUser`, `requireAdmin`. |
| [`src/lib/auth.ts`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/src/lib/auth.ts) | Unified Auth Proxy | Re-exports server-safe auth functions for Next.js app routes and actions. |
| [`src/lib/session.ts`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/src/lib/session.ts) | Session Registry | Implements `createServerSession`, `validateServerSession`, GeoIP parsing, and device concurrency policies (`SINGLE_DEVICE` vs `TWO_DEVICES`). |
| [`src/lib/trusted-device.ts`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/src/lib/trusted-device.ts) | Device Trust Engine | Implements 30-day MFA bypass tokens stored as SHA-256 hashes (`tokenHash`). |
| [`src/app/api/auth/login/route.ts`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/src/app/api/auth/login/route.ts) | Web Login Endpoint | Rate-limited login supporting email/password, constant-time dummy verify for timing protection, TOTP/MFA, recovery codes, and status checks. |
| [`src/lib/types.ts`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/src/lib/types.ts) | Role & Account Types | Defines `isPlatformStaffRole` and authoritative predicate `isStaffBearingAccount`. |

### 2.3 Session Tokens & Cookie Implementation
- **Cookie Name:** `private_lms_session`
- **Payload Structure (`SessionUser`):**
  - `userId`: CUID string referencing `User.id`
  - `email`: Normalized user email
  - `role`: Canonical role (e.g., `"STUDENT"`, `"ADMIN"`, `"FOUNDER"`, `"MODERATOR"`)
  - `name`: Display name
  - `status`: Account status (`"ACTIVE"`, `"PENDING"`, `"SUSPENDED"`, `"REJECTED"`)
  - `sessionVersion`: Integer for global revocation
  - `sessionId`: CUID referencing `UserSession.id`
  - `sessionToken`: High-entropy 32-byte hex token for session-level validation
- **Cookie Flags:** `httpOnly: true`, `sameSite: "lax"`, `path: "/"`, `maxAge: 30 days`, `secure: true` in production.
- **Validation Pipeline:**
  1. Cryptographic JWT signature verified using HS256 and `getJwtSecret()`.
  2. Server session record looked up in `UserSession` table. Revoked sessions (`revokedAt !== null`) fail closed with `SESSION_REVOKED`.
  3. Database `User.sessionVersion` compared against JWT payload. If `sessionVersion` was bumped (e.g., via administrative force logout or password change), token is rejected with `SESSION_EXPIRED`.

---

## 3. STAFF ACCOUNT MODEL & ELIGIBILITY ENFORCEMENT

### 3.1 Staff Account Model
In the PostgreSQL schema (`prisma/schema.prisma`):
- `User.role`: String enum (`"STUDENT"`, `"ADMIN"`, `"FOUNDER"`, `"SUPPORT"`, `"MODERATOR"`, `"ADMINISTRATOR"`, etc.).
- `User.status`: Account status (`"ACTIVE"`, `"PENDING"`, `"SUSPENDED"`, `"REJECTED"`).
- `User.staffStatus`: Explicit staff status (`"ACTIVE"`, `"SUSPENDED"`, `"REMOVED"`).
- `User.staffRoleId`: Relation to `StaffRole` table (`code`, `name`).
- `User.staffBranchId`: Relation to `StaffBranch` table (`code`, `name`, `ceilingJson`).
- `User.superAdminClaimedAt`: Non-null timestamp for the single durable Founder / Super Admin.

### 3.2 Staff Eligibility Predicates (Zero Trust of Client Claims)
The platform defines two strict server-authoritative predicates in [`src/lib/types.ts`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/src/lib/types.ts#L36-L70):

1. **`isPlatformStaffRole(role)`:**
   Verifies whether the user holds one of the registered staff roles:
   `{"ADMIN", "SUPER_ADMIN", "PLATFORM_ADMIN", "BILLING_ADMIN", "SUPPORT_AGENT", "SUPPORT", "MODERATOR", "HEAD_MODERATOR", "ADMINISTRATOR", "HEAD_ADMINISTRATOR", "CO_FOUNDER", "FOUNDER"}`.
2. **`isStaffBearingAccount(user)`:**
   Prevents student privilege confusion. Ordinary students who may possess default schema values but lack staff role, branch, or claim are firmly rejected.

**Security Contract for Desktop:**
Any desktop connection attempt from an account where `isPlatformStaffRole(user.role) === false` or `isStaffBearingAccount(user) === false` or `user.status !== "ACTIVE"` or `user.staffStatus !== "ACTIVE"` must be rejected immediately with HTTP 403 Forbidden.

---

## 4. RBAC 4.0 INTEGRATION AUDIT

Edclipse features a mature **Staff & Permissions 4.0 Effective Access Engine** implemented in `src/lib/permissions/`:

```
+---------------------------------------------------------------------------------------------------+
|                            RBAC 4.0 EFFECTIVE EVALUATION HIERARCHY                               |
|                                                                                                   |
|  1. Account & Status Gate  -------> If user.status !== "ACTIVE" or staffStatus !== "ACTIVE"       |
|                                     ==> LOCKED (Immediate Fail-Closed)                            |
|                                                                                                   |
|  2. Permanent Invariants   -------> If capability in PERMANENT_INVARIANTS (e.g. purge audit log)  |
|                                     ==> PERMANENT_INVARIANT_BLOCKED (Never Grantable)             |
|                                                                                                   |
|  3. Founder / True Owner   -------> If superAdminClaimedAt !== null and role === "FOUNDER"        |
|                                     ==> FOUNDER_ABSOLUTE_AUTHORITY (Unconditionally Allowed)      |
|                                                                                                   |
|  4. Branch Ceiling Gate    -------> If capability NOT in StaffBranch.ceilingJson                 |
|                                     ==> BRANCH_CEILING_BLOCKED (Hard Outer Boundary)              |
|                                                                                                   |
|  5. Personal DENY Override -------> If StaffPermissionOverride.effect === "DENY"                  |
|                                     ==> PERSONAL_DENY (Authoritative Over Defaults & Grants)      |
|                                                                                                   |
|  6. Personal ALLOW Override ------> If StaffPermissionOverride.effect === "ALLOW" (within ceiling)|
|                                     ==> PERSONAL_ALLOW                                            |
|                                                                                                   |
|  7. Temporary Elevation    -------> If unexpired TemporaryPermissionGrant (within ceiling)        |
|                                     ==> TEMPORARY_ELEVATION                                       |
|                                                                                                   |
|  8. Role Default Matrix    -------> Baseline capability for role in RolePermission table          |
|                                     ==> ROLE_DEFAULT                                              |
|                                                                                                   |
|  9. Prerequisite DAG Check -------> Recursive dependency check; fails closed if prerequisite fails|
|                                     ==> MISSING_DEPENDENCY                                        |
+---------------------------------------------------------------------------------------------------+
```

### 4.1 Reusable Engine Components
- [`loadUserContext40(userId)`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/src/lib/permissions/service-4-0.ts#L35): Queries durable PostgreSQL records (`User`, `RolePermission`, `StaffPermissionOverride`, `TemporaryPermissionGrant`, `StaffBranch`, `StaffRole`).
- [`explainCapability40(ctx, capabilityId)`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/src/lib/permissions/effective-4-0.ts#L126): Evaluates a single capability against the 9-tier hierarchy.
- [`evaluateAllEffectiveCapabilities40(ctx)`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/src/lib/permissions/effective-4-0.ts#L350): Evaluates all 70+ registered capabilities, returning booleans and presentation policies (`"VISIBLE"`, `"LOCKED"`, `"HIDDEN"`).
- [`requireStaffCapability40(capabilityId)`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/src/lib/permissions/service-4-0.ts#L216): Authoritative API middleware for route handlers.

---

## 5. EXISTING DATABASE & SCHEMA AUDIT

The current database schema (`prisma/schema.prisma`) includes:
1. `User`: Account identities, bcrypt hashes, status flags, session versions.
2. `UserSession`: Web browser sessions, IP, GeoIP country/city, lastSeenAt, revocation status.
3. `TrustedDevice`: MFA bypass tokens, browser, OS, tokenHash, lastUsedAt.
4. `RolePermission`: Canonical role capability mappings.
5. `StaffPermissionOverride`: User-level `ALLOW` and `DENY` overrides.
6. `StaffBranch`: Branch ceilings (`ceilingJson`).
7. `StaffRole`: Staff role definitions.
8. `AccountAction`: Audit trail for login, logout, password resets.

### Missing Database Capabilities for Desktop:
The existing `UserSession` and `TrustedDevice` tables are designed specifically for browser cookies:
- `UserSession` uses a single `sessionToken` tied to web cookies.
- `TrustedDevice` is an MFA trust marker, not an independent API client credential.
- There is currently **no table for Desktop Client Authorization Codes (PKCE)** or **Desktop Refresh Token Rotation**.

**Recommended Schema Addition for Staging:**
We must define a dedicated, clean, isolated model:
- `DesktopDevice`: Tracks registered desktop clients, client installation UUIDs, device label, OS version, refresh token hashes, status (`ACTIVE` vs `REVOKED`), and lastSeenAt.
- `DesktopAuthCode`: Stores ephemeral PKCE authorization codes with 2-minute TTL, code challenge, client device ID, and single-use consumption tracker.

---

## 6. CURRENT DESKTOP TAURI COMMANDS & BOUNDARIES AUDIT

In `apps/edclipse-desktop/src-tauri/src/lib.rs`:
- Existing commands: `probe_hardware`, `list_models`, `transcribe_media`, `cancel_transcription`, `export_subtitles`, `load_settings`, `save_settings`, `load_history`, `add_history_entry`, `clear_history`.
- Current Desktop State: Completely offline, local AI only.
- Privilege Level: Executing as `asInvoker` (standard unprivileged Windows process, no UAC elevation).
- Sidecar Security: Python engine runs via anonymous standard I/O pipes (zero listening network ports).

### Desktop Missing Capabilities for Phase D2:
1. **Loopback Callback Listener:** An ephemeral HTTP listener on `127.0.0.1` to capture the OAuth/PKCE authorization callback without exposing network ports to LAN/WAN.
2. **PKCE Key Generation:** Cryptographic generation of `code_verifier` (high-entropy random bytes) and `code_challenge` (SHA-256 base64url).
3. **Secure Credential Storage:** Secure local persistence of access tokens and refresh tokens on Windows (DPAPI / Credential Manager or protected application directory).
4. **Desktop API Client:** Authenticated HTTP client communicating with backend `/api/desktop/*` endpoints with automatic token refresh on 401.
5. **Permission-Aware Navigation UI:** Dynamic rendering of desktop sidebar items based on effective capabilities.

---

## 7. SECURITY RISKS & MITIGATION MATRIX

| Identified Security Risk | Potential Impact | Architectural Mitigation |
| :--- | :--- | :--- |
| **Token Theft / Leakage** | Unauthorized API access | Short-lived access tokens (15m TTL); refresh tokens stored securely on disk via OS-protected storage; zero tokens in localStorage or query strings. |
| **Authorization Code Interception** | Malicious app claims session | RFC 7636 PKCE: Server validates `SHA256(verifier) == challenge`. Without the secret verifier held in desktop memory, intercepted code is useless. |
| **Login CSRF / Injection** | Tricking user into authenticating another account | High-entropy cryptographic `state` generated per attempt; verified by loopback listener before code exchange. |
| **Authorization Code Replay** | Replaying authorization code | Single-use consumption: Code is atomically deleted upon exchange. Expired codes (>2m) rejected immediately. |
| **Refresh Token Replay** | Compromised refresh token | Refresh token rotation: Every refresh invalidates previous token. Replay of an invalidated token revokes all sessions for that device. |
| **Revoked Staff / Device Bypass** | Ex-staff retains desktop access | Server verifies user status and device status on every API call. Revoked device/user returns 401/403, immediately clearing local desktop session. |
| **Student / Non-Staff Escalation** | Student opens desktop app | Server-side eligibility gate: `isPlatformStaffRole` + `isStaffBearingAccount` verified before granting authorization code and on every API call. |
| **Loopback Port Conflict / Abuse** | Callback cannot bind or is hijacked | Ephemeral dynamic loopback binding on `127.0.0.1`; binds only to localhost; strictly validates state before accepting payload. |

---

## 8. REUSABLE ASSETS & CONCLUSION

### What We Safely Reuse:
- `src/lib/auth-server.ts` for session verification and password hashing.
- `src/lib/permissions/` (the entire RBAC 4.0 engine: `service-4-0.ts`, `effective-4-0.ts`, `capability-registry-4-0.ts`).
- `src/lib/rate-limit.ts` for API rate-limiting.
- `src/lib/types.ts` for staff eligibility predicates.
- `apps/edclipse-desktop/` Phase D1 Subtitle Studio and sidecar infrastructure.

### What We Implement in Phase D2:
1. **Backend Extensions:**
   - Dedicated Desktop Auth API (`/api/desktop/auth/initiate`, `/api/desktop/auth/authorize`, `/api/desktop/auth/token`, `/api/desktop/auth/refresh`, `/api/desktop/auth/logout`).
   - Desktop Device Registry API (`/api/desktop/device`, `/api/desktop/device/revoke`).
   - Staff Desktop Profile & Capability API (`/api/desktop/me`).
   - Web browser authorization approval view (`/auth/desktop-authorize`).
   - Staging database models for `DesktopDevice` and `DesktopAuthCode`.
2. **Desktop Client Extensions:**
   - Rust loopback callback listener and PKCE generator.
   - Secure token storage service.
   - Desktop auth state machine (Signed Out / Offline, Authorizing, Authenticated, Session Expired, Device Revoked).
   - Permission-aware navigation architecture.

The audit is complete and confirms that Edclipse's existing architecture is well-suited for a secure, first-party Desktop Authorization Code + PKCE integration.
