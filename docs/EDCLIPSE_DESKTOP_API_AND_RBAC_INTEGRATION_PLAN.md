# EDCLIPSE 7.0 — DESKTOP CONTROL CENTER
# API & RBAC 4.0 INTEGRATION PLAN

**Document Version:** 1.0.0  
**Target Backend:** Edclipse 7.0 Authoritative Server  
**Protocol Standard:** HTTPS (TLS 1.3) / OAuth 2.0 PKCE / REST JSON API

---

## 1. AUTHENTICATION ARCHITECTURE (OAUTH 2.0 + PKCE)

In future Phase D2, Edclipse Desktop authenticates staff without collecting or handling raw staff passwords within the desktop application. It implements the **Authorization Code Flow with Proof Key for Code Exchange (PKCE)** (RFC 7636).

```
+---------------------------------------------------------------------------------------------------+
|                                 OAUTH 2.0 PKCE AUTHENTICATION FLOW                                |
|                                                                                                   |
|  +------------------+         +-----------------------+         +------------------------------+  |
|  | Edclipse Desktop |         | System Default Browser|         | Edclipse Production Server   |  |
|  +--------+---------+         +-----------+-----------+         +--------------+---------------+  |
|           |                               |                                    |                  |
|           | 1. Generate code_verifier     |                                    |                  |
|           |    & code_challenge (S256)    |                                    |                  |
|           |                               |                                    |                  |
|           | 2. Launch Auth URL ---------->|                                    |                  |
|           |    with code_challenge        | 3. Staff logs in via 2FA/MFA ----->|                  |
|           |                               |    and approves desktop connection |                  |
|           |                               |                                    |                  |
|           |                               | 4. Server redirects to loopback: <-+                  |
|           |                               |    http://127.0.0.1:48201/callback |                  |
|           |                               |    ?code=AUTH_CODE                 |                  |
|           |                               |                                    |                  |
|           |<-- 5. Intercepts AUTH_CODE ---+                                    |                  |
|           |                                                                    |                  |
|           | 6. POST /api/auth/desktop/token ---------------------------------->|                  |
|           |    { code, code_verifier, device_fingerprint }                     | 7. Validates verifier &|
|           |                                                                    |    device registration|
|           |<-- 8. Returns access_token (15m), refresh_token (30d), ------------+                  |
|           |       and RBAC 4.0 user profile & permission snapshot                                 |
+-----------+---------------------------------------------------------------------------------------+
```

### Key Security Invariants:
1. **Password Isolation:** Staff passwords are entered exclusively inside the user's default browser (e.g. Chrome, Edge), inheriting existing hardware security keys (FIDO2/WebAuthn), TOTP MFA, and enterprise SSO protections.
2. **Short-Lived Access Tokens:** Access tokens possess a 15-minute TTL.
3. **Rotating Refresh Tokens:** Refreshing an access token invalidates the previous refresh token and issues a new cryptographic pair. Replay of an invalidated refresh token triggers immediate session revocation across all client instances.
4. **Secure Token Storage:** Tokens are encrypted on disk using the **Windows Data Protection API (DPAPI)**, binding them to the current Windows user SID and machine TPM.

---

## 2. DEVICE REGISTRATION & REMOTE REVOCATION

Every desktop installation registers as an explicit, auditable device within Edclipse's Trusted Device Engine:

1. **Hardware Fingerprinting:** A non-reversible SHA-256 fingerprint is computed from machine metadata:
   $$\text{DeviceFingerprint} = \text{HMAC-SHA256}(\text{MotherboardUUID} \parallel \text{CPUID} \parallel \text{MachineGuid}, \text{Salt})$$
2. **Staff Device Registry:** The backend stores the registered device in the `UserSession` table with:
   - `deviceType: "WINDOWS_DESKTOP"`
   - `clientVersion: "1.0.0"`
   - `hardwareName: "AMD Ryzen 9 9950X3D / RTX 5080"`
   - `firstSeenAt`, `lastActiveAt`, `ipAddress`
3. **Instant Remote Revocation:**
   - Platform administrators or the staff member can revoke the desktop device session at any time through the web console (`/api/auth/sessions/[id]/revoke`).
   - The desktop client validates session status upon every API call. A `401 Unauthorized` response with code `SESSION_REVOKED` immediately purges local credentials and locks the desktop UI.

---

## 3. RBAC 4.0 SYNCHRONIZATION & CAPABILITY ENFORCEMENT

The desktop client synchronizes the user's permission matrix upon login and refresh:

```typescript
export interface DesktopRbacSnapshot {
  userId: string;
  email: string;
  role: "ADMIN" | "FOUNDER" | "STAFF";
  isSuperAdmin: boolean;
  capabilities: Record<string, boolean>; // e.g. { "curriculum.manage": true, "subtitles.manage": true }
  branchScopeId: string | null;
  cachedAt: number; // UTC timestamp
  ttlMs: number;    // 5 minutes
}
```

### Server-Authoritative Capability Mapping:
| Desktop Feature | Required Server Capability | Server Verification Endpoint |
|---|---|---|
| **View Subtitle Tracks** | `subtitles.view` (or higher) | `GET /api/admin/curriculum/lectures/[id]/subtitles` |
| **Upload / Sync Subtitles** | `subtitles.manage` | `POST /api/admin/curriculum/lectures/[id]/subtitles` |
| **Edit Subtitle Cues** | `subtitles.manage` | `PUT /api/admin/curriculum/lectures/[id]/subtitles` |
| **Delete Subtitle Track** | `subtitles.manage` | `DELETE /api/admin/curriculum/lectures/[id]/subtitles` |
| **Curriculum Structure Edit** | `curriculum.manage` | `POST/PUT /api/admin/curriculum/...` |
| **Direct Bunny TUS Upload** | `curriculum.manage` | `POST /api/admin/videos/bunny` |
| **Bulk Video Import** | `content.bulk_import` | `POST /api/admin/videos/bunny/bulk-import` |
| **Claim AI Worker Job** | `subtitles.worker.claim` | `POST /api/admin/subtitles/queue/claim` |

### Cache Invalidation & Stale Tolerances:
* The client caches capabilities in memory for a maximum of **5 minutes** (`ttlMs = 300000`).
* If a staff member's permissions are modified or revoked by an administrator, backend API calls immediately reject unauthorized actions with `403 Forbidden` (`INSUFFICIENT_PERMISSIONS`), invalidating the local cache regardless of remaining TTL.

---

## 4. AUDIT LOGGING CONTRACT FOR DESKTOP ACTIONS

All operations executed through Edclipse Desktop must emit structured, immutable audit log events to PostgreSQL:

```typescript
export interface DesktopAuditLogPayload {
  action: string;             // e.g. "DESKTOP_SUBTITLE_UPLOAD_SYNCED"
  userId: string;             // Authenticated staff user ID
  deviceFingerprint: string;  // Registered desktop device identifier
  appVersion: string;         // e.g. "1.0.0"
  targetId?: string;          // Lecture ID, Video GUID, etc.
  metadata: {
    clientTime: string;
    osVersion: string;
    processingDevice?: "CPU" | "GPU";
    modelUsed?: string;
    [key: string]: any;
  };
}
```

### Prohibited in Audit Logs:
* Full subtitle text or transcription contents.
* Cloud storage credentials or authorization tokens.
* Personal identifiable information of student learners.
