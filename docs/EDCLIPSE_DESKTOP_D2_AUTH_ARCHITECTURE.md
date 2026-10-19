# EDCLIPSE DESKTOP CONTROL CENTER
# PHASE D2 — AUTHENTICATION & DEVICE TRUST ARCHITECTURE
## Master Specification for Desktop Authorization Code Flow (PKCE), Session Management & RBAC 4.0

---

## 1. ARCHITECTURAL OVERVIEW & PROTOCOL SELECTION

Edclipse Desktop Control Center is a native Windows companion application connecting to the authoritative Edclipse 7.0 LMS backend.

Because Edclipse uses a first-party session infrastructure rather than an external identity provider, we implement a **First-Party Authorization Code Protocol with Proof Key for Code Exchange (RFC 7636 PKCE)**:

```
+---------------------------------------------------------------------------------------------------------+
|                                    PHASE D2 AUTHENTICATION & TRUST FLOW                                 |
|                                                                                                         |
|  +---------------------+            +-----------------------+            +---------------------------+  |
|  |   Edclipse Desktop  |            | System Default Browser|            |  Edclipse LMS Backend     |  |
|  +----------+----------+            +-----------+-----------+            +-------------+-------------+  |
|             |                                   |                                      |                |
|  1. Generate PKCE verifier,                     |                                      |                |
|     challenge & state                           |                                      |                |
|  2. Start loopback listener                     |                                      |                |
|     http://127.0.0.1:<port>/callback            |                                      |                |
|  3. Launch system browser --------------------->|                                      |                |
|     GET /auth/desktop-authorize                 | 4. User logs in (if not already)     |                |
|     ?code_challenge=...&state=...               |    via web login with 2FA/MFA ------>|                |
|                                                 |                                      |                |
|                                                 | 5. Staff Eligibility Check           |                |
|                                                 |    (isPlatformStaffRole & active) <--+                |
|                                                 |                                      |                |
|                                                 | 6. Staff reviews consent screen      |                |
|                                                 |    and clicks "Approve Connection"   |                |
|                                                 |                                      |                |
|                                                 | 7. POST /api/desktop/auth/authorize->|                |
|                                                 |    Generates single-use Auth Code    |                |
|                                                 |    (TTL: 120 seconds, DB-bound) <----+                |
|                                                 |                                      |                |
|                                                 | 8. Browser redirects to loopback:    |                |
|                                                 |    http://127.0.0.1:<port>/callback  |                |
|                                                 |    ?code=AUTH_CODE&state=STATE       |                |
|                                                 |                                      |                |
|  9. Intercepts callback on loopback <-----------+                                      |                |
|     Validates state parameter                   |                                      |                |
|     Returns HTML: "Connection authorized"       |                                      |                |
|     Closes loopback listener                    |                                      |                |
|                                                                                        |                |
| 10. POST /api/desktop/auth/token ----------------------------------------------------->|                |
|     { code, code_verifier, client_device_id, device_label }                            | 11. Validates: |
|                                                                                        |     - Code TTL |
|                                                                                        |     - PKCE S256|
|                                                                                        |     - Staff ctx|
|                                                                                        | 12. Generates: |
|                                                                                        |     - Device ID|
|                                                                                        |     - JWT (15m)|
|                                                                                        |     - Refresh  |
|                                                                                        |       token(30d|
|                                                                                        | 13. Evaluates  |
|                                                                                        |     RBAC 4.0   |
| 14. Receives JWT, Refresh Token, Profile & RBAC snapshot <-----------------------------+                |
| 15. Encrypts tokens locally via DPAPI / Credential Store                                                |
| 16. Transitions UI to Authenticated Staff Mode                                                          |
+---------------------------------------------------------------------------------------------------------+
```

---

## 2. DETAILED PROTOCOL SPECIFICATION

### 2.1 Cryptographic Parameter Derivation
1. **`code_verifier`:**
   - Generated using a cryptographically secure random number generator (`crypto.randomBytes(32)` or Rust `rand::rngs::OsRng`).
   - Length: 43 to 128 characters.
   - Character set: `[A-Za-z0-9-_.~]` (unreserved URL-safe characters).
2. **`code_challenge`:**
   - Derived using SHA-256 hash algorithm:
     $$\text{code\_challenge} = \text{BASE64URL}(\text{SHA256}(\text{code\_verifier}))$$
3. **`state`:**
   - 32-byte cryptographically secure random string.
   - Sent in authorization request; echoed back verbatim in callback.
   - Prevents cross-site request forgery and authorization injection.
4. **`client_device_id`:**
   - Randomly generated UUIDv4 stored in `%LOCALAPPDATA%\EdclipseDesktop\settings.json`.
   - Privacy-conscious: never incorporates raw hardware serials, motherboard IDs, or MAC addresses.

### 2.2 Loopback Callback Listener
- **Host Binding:** Strictly `127.0.0.1` (never `0.0.0.0`).
- **Port Selection:** Bound dynamically to an available ephemeral loopback port (e.g. within range `48200–48299`) or random OS port.
- **Callback Path:** `/callback`
- **Redirect URI Format:** `http://127.0.0.1:<port>/callback`
- **Listener Lifetime:** Exists only while authentication is in progress; terminates immediately upon receiving the callback request or after a 180-second timeout.
- **Client Security:** Returns HTTP 200 with friendly HTML and JavaScript to automatically close the tab:
  ```html
  <!DOCTYPE html>
  <html>
    <head><title>Edclipse Desktop — Connected</title></head>
    <body style="font-family: sans-serif; background: #09090b; color: #f4f4f5; text-align: center; padding: 50px;">
      <h2>✓ Authorization Complete</h2>
      <p>Edclipse Desktop Control Center has received your authorization. You may close this window and return to the app.</p>
      <script>setTimeout(() => window.close(), 1500);</script>
    </body>
  </html>
  ```

---

## 3. SERVER-SIDE API FOUNDATION & CONTRACTS

All desktop endpoints are hosted under `/api/desktop/` and strictly enforce HTTPS in nonlocal environments, JSON payloads, and authoritative validation.

### 3.1 Endpoint Inventory

| Endpoint | Method | Auth Required | Purpose |
| :--- | :---: | :---: | :--- |
| `/api/desktop/auth/authorize` | `POST` | Web Session Cookie | Generates single-use authorization code from approved web consent. |
| `/api/desktop/auth/token` | `POST` | None (PKCE Verifier) | Exchanges authorization code + PKCE verifier for JWT and refresh token. |
| `/api/desktop/auth/refresh` | `POST` | Refresh Token | Rotates refresh token and issues fresh 15-minute access token. |
| `/api/desktop/auth/logout` | `POST` | Bearer Access Token | Revokes current desktop device session and refresh token. |
| `/api/desktop/me` | `GET` | Bearer Access Token | Returns staff identity, profile, and server-evaluated RBAC 4.0 capability snapshot. |
| `/api/desktop/device` | `GET` | Bearer Access Token | Returns current device registration status, trust score, and last seen info. |
| `/api/desktop/device/revoke` | `POST` | Bearer Access Token | Explicitly revokes device trust from desktop client. |

---

### 3.2 Detailed API Request & Response Schemas

#### 1. POST `/api/desktop/auth/authorize`
Called by the web browser consent page after staff approval:
- **Headers:** `Cookie: private_lms_session=...`
- **Request Body:**
  ```json
  {
    "code_challenge": "E9Melhoa2OwvFrGMTJguCH5rtG6jQuIoJSTbjkalh8I",
    "state": "8f3b2a1c0d4e5f6a7b8c9d0e1f2a3b4c",
    "redirect_uri": "http://127.0.0.1:48201/callback",
    "device_label": "Windows Desktop (Ryzen 9 / RTX 5080)",
    "client_device_id": "d3b07384-d113-4a1d-8f92-7a2e8f1b6a4a"
  }
  ```
- **Validation:**
  - Verifies web session is active and user is an eligible staff member (`isPlatformStaffRole` && `isStaffBearingAccount`).
  - Verifies `redirect_uri` matches `^http://127\.0\.0\.1:[0-9]+/callback$`.
  - Verifies `code_challenge` is valid base64url SHA-256 (43 chars).
- **Response (200 OK):**
  ```json
  {
    "success": true,
    "code": "edc_auth_7f8a9b0c1d2e3f4a5b6c7d8e",
    "redirect_uri": "http://127.0.0.1:48201/callback?code=edc_auth_7f8a9b0c1d2e3f4a5b6c7d8e&state=8f3b2a1c0d4e5f6a7b8c9d0e1f2a3b4c"
  }
  ```

#### 2. POST `/api/desktop/auth/token`
Called by the desktop application to exchange the authorization code:
- **Request Body:**
  ```json
  {
    "code": "edc_auth_7f8a9b0c1d2e3f4a5b6c7d8e",
    "code_verifier": "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk",
    "client_device_id": "d3b07384-d113-4a1d-8f92-7a2e8f1b6a4a",
    "device_label": "Windows Desktop (Ryzen 9 / RTX 5080)",
    "os_version": "Windows 11 (build 26300)",
    "app_version": "1.0.0"
  }
  ```
- **Server Verification Pipeline:**
  1. Retrieves `DesktopAuthCode` by code hash.
  2. **Atomic Deletion / Consumption:** Code is immediately marked used/deleted (prevents replay).
  3. Verifies code has not expired (`now < expiresAt`, 120s TTL).
  4. Computes `expected_challenge = BASE64URL(SHA256(code_verifier))`. Verifies `expected_challenge === codeChallenge`.
  5. Verifies user is active staff (`status === "ACTIVE" && staffStatus === "ACTIVE"`).
  6. Enrolls or updates `DesktopDevice` record.
  7. Generates rotating 30-day `refresh_token` (stored hashed).
  8. Issues signed 15-minute `access_token` JWT.
  9. Evaluates RBAC 4.0 via `loadUserContext40` and `evaluateAllEffectiveCapabilities40`.
- **Response (200 OK):**
  ```json
  {
    "token_type": "Bearer",
    "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "expires_in": 900,
    "refresh_token": "edc_rt_3a4b5c6d7e8f9a0b1c2d3e4f",
    "user": {
      "id": "usr_9950x3d",
      "name": "Platform Administrator",
      "email": "admin@edclipse.com",
      "role": "ADMINISTRATOR",
      "branchCode": "MAIN",
      "isSuperAdmin": false
    },
    "device": {
      "id": "dev_7a8b9c",
      "label": "Windows Desktop (Ryzen 9 / RTX 5080)",
      "status": "ACTIVE",
      "registeredAt": "2026-10-14T16:00:00.000Z"
    },
    "capabilities": {
      "subtitles.manage": true,
      "subtitles.view": true,
      "curriculum.manage": true,
      "content.bulk_import": true,
      "users.manage": false
    }
  }
  ```

#### 3. POST `/api/desktop/auth/refresh`
Refreshes an expired access token:
- **Request Body:**
  ```json
  {
    "refresh_token": "edc_rt_3a4b5c6d7e8f9a0b1c2d3e4f",
    "client_device_id": "d3b07384-d113-4a1d-8f92-7a2e8f1b6a4a"
  }
  ```
- **Security Check:**
  - Verifies hashed refresh token against `DesktopDevice.refreshTokenHash`.
  - Verifies device is not revoked (`status === "ACTIVE"`).
  - Verifies staff account is active.
  - **Token Rotation:** Invalids old refresh token, generates new `refresh_token`, updates hash in database.
- **Response (200 OK):**
  ```json
  {
    "token_type": "Bearer",
    "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...NEW",
    "expires_in": 900,
    "refresh_token": "edc_rt_NEW_ROTATED_TOKEN",
    "capabilities": { ... }
  }
  ```

#### 4. GET `/api/desktop/me`
Fetches authenticated staff profile and fresh capability evaluation:
- **Headers:** `Authorization: Bearer <access_token>`
- **Response (200 OK):**
  ```json
  {
    "user": {
      "id": "usr_9950x3d",
      "name": "Platform Administrator",
      "email": "admin@edclipse.com",
      "role": "ADMINISTRATOR",
      "branchCode": "MAIN",
      "isSuperAdmin": false
    },
    "device": {
      "id": "dev_7a8b9c",
      "status": "ACTIVE",
      "lastSeenAt": "2026-10-14T16:05:00.000Z"
    },
    "capabilities": {
      "subtitles.manage": true,
      "subtitles.view": true,
      "curriculum.manage": true,
      "content.bulk_import": true
    }
  }
  ```

---

## 4. DATABASE MODELS FOR STAGING

To support desktop authorization and device management without modifying production schemas or migrations, we define clean models:

```prisma
model DesktopDevice {
  id                    String    @id @default(cuid())
  userId                String
  user                  User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  clientDeviceId        String    // Client-generated UUID
  deviceLabel           String    // e.g. "Windows Desktop (Ryzen 9 / RTX 5080)"
  osVersion             String?
  appVersion            String?
  ipAddress             String?
  status                String    @default("ACTIVE") // "ACTIVE", "REVOKED"
  refreshTokenHash      String?   // SHA-256 hash of active refresh token
  refreshTokenExpiresAt DateTime?
  lastSeenAt            DateTime  @default(now())
  createdAt             DateTime  @default(now())
  revokedAt             DateTime?
  revokedReason         String?

  @@unique([userId, clientDeviceId])
  @@index([userId])
  @@index([status])
}

model DesktopAuthCode {
  id             String    @id @default(cuid())
  codeHash       String    @unique
  codeChallenge  String    // S256 PKCE challenge
  userId         String
  user           User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  redirectUri    String
  clientDeviceId String
  deviceLabel    String?
  expiresAt      DateTime
  usedAt         DateTime?
  createdAt      DateTime  @default(now())

  @@index([expiresAt])
  @@index([codeHash])
}
```

---

## 5. DESKTOP CLIENT STATE MACHINE & STORAGE ARCHITECTURE

### 5.1 Desktop Authentication States

```
+-------------------+       Start Sign-In       +--------------------+
|  SIGNED_OUT /     | ------------------------> |    AUTHORIZING     |
|  OFFLINE          |                           | (Browser Launched) |
+-------------------+                           +---------+----------+
          ^                                               |
          | Logout / Device Revoked                       | Callback Received &
          |                                               | Token Exchanged
          |                                               v
+---------+----------+   Token Expired & Failed +--------------------+
|   EXPIRED /        | <----------------------- |   AUTHENTICATED    |
|   REVOKED          |     Refresh Attempt      |   (Active Staff)   |
+--------------------+                          +--------------------+
```

### 5.2 Local Storage Security on Windows
1. **No Plaintext Tokens in Web LocalStorage:**
   `localStorage` and `sessionStorage` in WebView2 are **never** used to store access tokens or refresh tokens. This mitigates WebView script injection and XSS exfiltration risks.
2. **In-Memory Access Tokens:**
   Short-lived access tokens reside in React state / memory only.
3. **OS-Protected Refresh Token Storage:**
   The refresh token and client device ID are persisted in `%LOCALAPPDATA%\EdclipseDesktop\session.dat`. On Windows, this file is written to the user's private application data directory, inaccessible to other non-admin Windows users.
4. **Offline Isolation:**
   When in `SIGNED_OUT` or `OFFLINE` state, the desktop application displays full access to the Phase D1 Subtitle Studio without presenting any fake or assumed server permissions.

---

## 6. PERMISSION-AWARE NAVIGATION ARCHITECTURE

The desktop sidebar dynamically adjusts to the staff member's effective capabilities:

| Future Management Area | Target Capability | Desktop Navigation Policy |
| :--- | :--- | :--- |
| **Local AI Subtitle Studio** | None (Local D1) | **Always Available** (Even when completely signed out / offline) |
| **Model Manager & Telemetry** | None (Local D1) | **Always Available** |
| **Server Video Management** | `content.view` / `content.bulk_import` | Visible only if capability is `true`; otherwise locked with badge |
| **Curriculum Structure** | `curriculum.manage` | Visible only if capability is `true` |
| **Course Subtitle Sync** | `subtitles.manage` | Visible only if capability is `true` |
| **Staff & Permissions** | `staff.view` / `staff.manage` | Visible only to authorized staff; hidden for students / unauthorized staff |
| **Audit Logs** | `audit.view` | Visible only if authorized |

**Core Rule:** Hiding or disabling buttons in the client UI is purely ergonomic. Every server API endpoint independently verifies `requireStaffCapability40` on every request.

---

## 8. REAL-TIME SESSION EVICTION TELEMETRY (PHASE 2.5 — SERVER-SENT EVENTS)

### 8.1 Overview & Transport Specification
Phase 2.5 enhances the desktop authentication subsystem by establishing a lightweight, real-time Server-Sent Events (SSE) telemetry transport between the LMS backend and the desktop client:

- **Endpoint**: `GET /api/desktop/events`
- **Transport**: Standard HTTP Server-Sent Events (`text/event-stream; charset=utf-8`).
- **Authentication**: Strict `Authorization: Bearer <desktop_access_token>`. Zero credentials or tokens in URLs, query parameters, or client logs.
- **Heartbeat & Buffering**: 15-second heartbeat ping (`event: PING`) with non-cacheable streaming headers (`Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no`).

### 8.2 Event Delivery Architecture & Multi-Tenant Isolation
1. **In-Process Event Hub (`src/lib/desktop-events.ts`)**:
   - Manages publish/subscribe dispatch with strict multi-user and multi-device filtering.
   - Dedicated dispatchers for `notifyDeviceRevocation`, `notifyStaffRevocation`, `notifyAccountSuspended`, `notifySessionTerminated`, and `notifyCapabilitiesUpdated`.
   - Single-process deployment on Contabo VPS (`169.58.74.10`, single Next.js standalone container) delivers events in sub-millisecond latency (< 1 ms).
2. **Secondary DB Reconciliation Loop**:
   - Every SSE stream runs a 2.5-second background interval with `dbCheckInFlight` overlap protection.
   - Authoritatively checks `DesktopDevice.status`, `User.status`, `User.staffStatus`, `User.role`, and `User.sessionVersion`.
   - Guarantees fail-closed eviction within 2.5 seconds even for out-of-process direct database updates.
3. **Passive Polling Watchdog Fallback**:
   - Preserves the existing 45-second background polling loop in `App.tsx` as defense-in-depth if SSE is blocked by proxies.

### 8.3 Authentication Race Condition & Session Resurrection Prevention
To eliminate the risk of asynchronous in-flight token refreshes restoring an evicted session:
1. **Monotonic Session Epoch (`sessionEpochRef`)**:
   - Maintained in `App.tsx` and incremented on every revocation event, sign-out, account switch, or login transition.
   - Live session state captured in `sessionRef` so closure-based timers evaluate against current state rather than stale snapshots.
2. **Session-Scoped Refresh Cancellation (`desktopAuth.ts`)**:
   - `cancelActiveSessionRefresh({ userId?: string })` increments `globalRefreshEpoch` and rejects in-flight single-flight promises with `SESSION_REFRESH_CANCELLED` prior to persisting tokens to disk.
   - Target filtering ensures cancelling User 1's refresh cannot accidentally invalidate a newer User 2 session.
3. **Silent Connection Watchdog Recovery**:
   - The 35s client watchdog differentiates explicit stops and replaced controllers from watchdog timeouts using controller identity, allowing dead streams to cleanly reconnect with exponential backoff.

### 8.4 Latency Breakdown & Disaggregation
- **In-Process Server Dispatch**: Measured 0.01 ms – 0.08 ms (median p50: 0.02 ms).
- **Desktop Loopback Lockout**: Measured < 30 ms end-to-end.
- **Database Reconciliation Fallback**: Up to 2.5 seconds.
- **Physical WAN Latency**: Network latency across public internet to Contabo VPS (`169.58.74.10`) via Caddy TLS estimated at 80 ms – 250 ms (documented as pending live deployment physical verification).

---

## 9. CONCLUSION

This specification establishes a robust, standard-compliant, zero-trust bridge connecting Edclipse Desktop to Edclipse LMS. It respects existing RBAC 4.0 semantics, provides privacy-safe device trust, ensures seamless offline usability, and prevents credential exposure.

