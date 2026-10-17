# Authentication, Identity & Session Control — EDCLIPSE

This document details the complete identity architecture, multi-factor authentication (MFA), session concurrency limits, desktop authorization boundaries, and device revocation mechanisms in **EDCLIPSE** ("Premium learning. Within reach.") and the **Edclipse Desktop Control Center**.

---

## 1. Account Lifecycle & Approval State Machine

```mermaid
stateDiagram-v2
    [*] --> UNVERIFIED: Student Registers (/register)
    UNVERIFIED --> PENDING: Verifies Email (/api/auth/verify-email)
    PENDING --> ACTIVE: Admin Approves (/admin/users/[id])
    PENDING --> REJECTED: Admin Rejects (Requires reason)
    REJECTED --> ACTIVE: Admin Re-Approves
    ACTIVE --> SUSPENDED: Admin Suspends (Requires reason)
    SUSPENDED --> ACTIVE: Admin Reactivates
    ACTIVE --> [*]: Permanent Deletion (Danger Zone, Type 'DELETE')
    UNVERIFIED --> [*]: Permanent Deletion
    PENDING --> [*]: Permanent Deletion
```

### 1.1 Lifecycle Rules & Transitions
1. **Registration (`UNVERIFIED`)**: Prospective learners register at `/register`. Passwords require at least 8 characters and are hashed with salted bcrypt (10 rounds). An `EmailVerificationToken` (256-bit entropy) is generated and dispatched via email. The account is issued an `edclipse_account_status_token` cookie and guided to `/account-status`.
2. **Email Verification (`PENDING`)**: Navigating to the verification link marks the token as used and advances the account to `PENDING`. The learner waits in the approval queue.
3. **Administrator Approval (`ACTIVE` on Free Tier)**: Administrator review at `/admin/users` approves the account. The account transitions to `ACTIVE` on the **Free Tier** (`membershipType: "NONE"`). Approval grants access to published free courses and catalog features; paid tiers and allowance credits require subscription purchase or explicit administrative grants.
4. **Rejection & Re-Approval (`REJECTED`)**: Requires structured reason input from the administrator. Rejection is non-terminal: administrators retain the power to review and re-approve rejected applicants.
5. **Suspension (`SUSPENDED`)**: Inactive status immediately revokes all active sessions across web and desktop (`sessionVersion` advanced, active sessions marked evicted).
6. **Permanent Deletion**: Admin modal requires typing `DELETE`. Self-deletion is blocked. Learning records are deleted; financial transactions (`Payment`, `Order`) have user references anonymized to preserve revenue auditability without PII.

---

## 2. Session Concurrency & Multi-Device Governance

Rather than relying purely on an integer increment, Edclipse uses a real-time server-side session registry backed by the **`UserSession`** database table.

```mermaid
flowchart TD
    Login["User Logs In (/api/auth/login)"]
    RoleCheck{"Check User Role"}
    
    RoleCheck -->|Student| StudentPolicy{"Check devicePolicy"}
    StudentPolicy -->|SINGLE_DEVICE| StudentS1["Keep 1 Active Session\nEvict prior sessions"]
    StudentPolicy -->|TWO_DEVICES| StudentS2["Keep 2 Active Sessions\nEvict 3rd session"]
    
    RoleCheck -->|Staff / Founder| StaffPolicy["Keep up to 5 Active Sessions\nFIFO eviction on 6th login"]
    
    StudentS1 --> IssueSession["Issue Signed JWT Session Cookie\nEmbed sessionId, role, mfaVerified"]
    StudentS2 --> IssueSession
    StaffPolicy --> IssueSession
```

### 2.1 Concurrency Limits by Role
- **Student Accounts**: Controlled by `User.devicePolicy`:
  - `SINGLE_DEVICE` (default): Exactly **1 concurrent active session**. A new login marks the prior active session as `isActive = false`, `revokedReason = "REPLACED_BY_NEW_LOGIN"`.
  - `TWO_DEVICES`: Up to **2 concurrent active sessions**. A 3rd login evicts the oldest active session.
- **Staff & Founder Accounts**: Supported up to **5 concurrent active sessions** across workstations and browsers. A 6th login evicts only the oldest active session.

### 2.2 True Sign Out Everywhere vs Sign Out Other Devices
In [`src/app/account/security/page.tsx`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/src/app/account/security/page.tsx), users can manage active sessions:
1. **Revoke Single Session** (`POST /api/auth/sessions/[id]/revoke`): Invalidates a specific browser session.
2. **Sign Out Other Devices** (`POST /api/auth/sessions/revoke-others`): Revokes all other web browser sessions while preserving the caller's active browser session. Does not affect desktop device bindings.
3. **Sign Out Everywhere** (`POST /api/auth/sessions/sign-out-everywhere`):
   - Preserves the caller's current browser session.
   - Revokes ALL other web browser sessions (`revokedReason = "USER_SIGNED_OUT_EVERYWHERE"`).
   - Revokes ALL authorized Desktop Control Center devices (`status = "REVOKED"`).

---

## 3. Multi-Factor Authentication (MFA) Architecture

Edclipse implements a hardened, dual-method Two-Factor Authentication system:

```mermaid
flowchart LR
    subgraph PrimaryAuth ["Stage 1: Primary Authentication"]
        Creds["Email + Password"] --> VerifyCreds["Verify bcrypt Hash"]
        VerifyCreds --> MFACheck{"MFA Configured?"}
    end

    subgraph SecondaryAuth ["Stage 2: Purpose-Bound MFA Challenge"]
        MFACheck -->|Yes| IssueChallenge["Issue mfa_challenge Token (5m TTL)\nZero access to protected APIs"]
        IssueChallenge --> ChallengeScreen["Render /login?mfa=true"]
        ChallengeScreen --> UserChoice{"User Selects Method"}
        UserChoice -->|TOTP| TOTPCheck["RFC 6238 TOTP Code\n(Monotonic Counter Check)"]
        UserChoice -->|Email OTP| EmailCheck["HMAC-SHA256 OTP Code\n(Single-Use DB Consume)"]
        UserChoice -->|Recovery| RecoveryCheck["64-Bit Recovery Code\n(Bcrypt Hash Compare)"]
    end

    subgraph VerifiedSession ["Stage 3: Full Authenticated Session"]
        TOTPCheck --> IssueFull["Issue private_lms_session JWT\n(mfaVerified: true, 7-30d TTL)"]
        EmailCheck --> IssueFull
        RecoveryCheck --> IssueFull
        MFACheck -->|No / Student| IssueFull
    end
```

### 3.1 Dual-Method Coexistence (TOTP + Email OTP)
- **Independent Status**: `mfaTotpEnabled` and `mfaEmailEnabled` can both be active simultaneously.
- **Preferred Method**: Stored in `User.mfaPreferredMethod` (`TOTP` or `EMAIL`).
- **Zero Stomping**: Activating Email OTP never disables or modifies existing TOTP credentials, and vice versa.

### 3.2 Secret Protection & Envelope Encryption
- **AES-256-GCM Envelope Encryption**: TOTP secrets are encrypted at rest using a dedicated 256-bit server key (`MFA_ENCRYPTION_KEY`):
  `enc:v1:<iv_hex>:<tag_hex>:<ciphertext_hex>`
- **Email OTP Security**: 6-digit CSPRNG codes are hashed using HMAC-SHA256 with a server-held secret (`MFA_HMAC_SECRET`). Single-use consumption is enforced atomically in PostgreSQL (`updateMany where { usedAt: null }`).
- **Explicit Email Dispatch**: Email OTP challenges are never dispatched automatically upon page render or tab switching; dispatch requires an explicit user click on "Send Code" with a 60-second cooldown.

### 3.3 64-Bit Cryptographic Recovery Codes
- 10 recovery codes generated per enrollment, each providing 64 bits of entropy ($2^{64} \approx 1.84 \times 10^{19}$) in canonical `XXXX-XXXX-XXXX-XXXX` format.
- Stored as salted bcrypt hashes; plaintext is shown strictly once with one-click TXT download.
- Consumption is atomic and single-use; consumed codes are permanently deleted.

### 3.4 Role Policies & Step-Up Enforcement
- **Founder & Staff**: Mandatory MFA with an immutable 14-day enrollment grace period from rollout activation date. Deleting the last active MFA method is strictly blocked (`CANNOT_DISABLE_FINAL_MFA`).
- **Students**: MFA is strictly optional. Registration and payments remain unblocked.
- **Step-Up Verification**: Actions modifying credentials (replacing TOTP, disabling 2FA, viewing recovery codes, changing passwords) require fresh verification within the last 5 minutes (`authTime > now() - 300s`).

---

## 4. Desktop Native Authentication & Remote Revocation

```mermaid
sequenceDiagram
    participant D as Desktop App (Tauri v2)
    participant B as System Browser
    participant S as Edclipse Server (/api/desktop/*)

    D->>D: start_auth_listener() (Bind 127.0.0.1:port)
    D->>B: open_external_url(/auth/desktop-authorize?client_id=...&code_challenge=...)
    B->>S: Authenticate Staff + Verify MFA (mfaVerified: true)
    S->>B: Redirect to http://127.0.0.1:port/callback?code=...
    B->>D: Send Authorization Code via Loopback TCP
    D->>S: POST /api/desktop/auth/token (Exchange PKCE code_verifier)
    S->>D: Return Access JWT (15m TTL) + Refresh Token + Device Record
    D->>D: save_secure_session() (Store in %LOCALAPPDATA%)
    
    loop Every 60 Seconds (Fail-Closed Watchdog)
        D->>S: GET /api/desktop/me (Bearer Token)
        alt Device is ACTIVE
            S-->>D: HTTP 200 OK (Capabilities Verified)
        else Device is REVOKED
            S-->>D: HTTP 401 DEVICE_REVOKED
            D->>D: Cancel Jobs, Wipe Session, Lock to Welcome Screen
        end
    end
```

1. **OAuth 2.0 PKCE Loopback**: The desktop application binds a dynamic loopback TCP port on `127.0.0.1` and opens the system browser.
2. **Browser MFA Gate**: Staff must have a fully verified web session with `mfaVerified: true`. Pre-MFA sessions are bounced to complete the second factor.
3. **Hardware Registry**: Each authorized installation registers a `DesktopDevice` record with client ID and machine metadata.
4. **Remote Revocation**: Staff can remotely revoke desktop devices from `/account/security`.
5. **60-Second Watchdog**: The desktop client revalidates against `/api/desktop/me` every 60 seconds. A revoked device is kicked to the welcome screen in < 60s even if the 15-minute access JWT has not yet expired.
