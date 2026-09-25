# Security Audit & Protections — EDCLIPSE

This document details the security posture, threat mitigation, vulnerability defenses, and audit logging architecture of **EDCLIPSE** ("Premium learning. Within reach.").

---

## 1. Threat Matrix & Hardened Defenses

| Threat / Attack Vector | Mitigation in EDCLIPSE | Implementation |
| :--- | :--- | :--- |
| **Credential & Account Sharing** | Single active session enforcement via `sessionVersion`. Rotating version on each login or admin force-logout invalidates previous devices immediately. Client detects displacement rapidly via `SessionMonitor`. | `src/lib/auth-server.ts`, `src/app/api/auth/session-status/route.ts`, `src/components/SessionMonitor.tsx` |
| **Disposable / Spoofed Registration** | Mandatory email verification with 256-bit cryptographically secure, SHA-256 hashed, 24-hour single-use tokens before entering review queue. | `src/lib/tokens.ts`, `src/app/api/auth/register/route.ts`, `src/app/api/auth/verify-email/route.ts` |
| **Brute-Force & Credential Stuffing** | In-memory sliding-window rate limiting with client IP extraction and tiered thresholds (`login: 5/min`, `register: 3/min`, `resendVerification: 3/15min`). | `src/lib/rate-limit.ts` |
| **Video Piracy & Screen Scraping** | Dynamic, low-opacity, periodically repositioned forensic watermark rendering student masked email and ID across both video player engines. | `src/components/player/VideoWatermark.tsx`, `src/components/player/VideoPlayer.tsx` |
| **Admin Credential Compromise** | RFC 6238 Time-based One-Time Password (TOTP) two-factor authentication with Base32 secret generation and drift tolerance. | `src/lib/mfa.ts`, `src/app/api/admin/mfa/route.ts`, `src/app/api/auth/login/route.ts` |
| **Clickjacking & Framing Attacks** | `X-Frame-Options: SAMEORIGIN` and strict CSP `frame-ancestors 'self'` applied to all application routes. | `next.config.mjs` |
| **MIME Sniffing & Downgrade** | `X-Content-Type-Options: nosniff` and `Strict-Transport-Security: max-age=31536000; includeSubDomains`. | `next.config.mjs` |
| **Reflected Parameter Injection** | Safe error reason codes mapping (e.g. `?reason=session_expired`), strictly rejecting unvetted dynamic strings in DOM rendering. | `src/app/login/page.tsx`, `src/components/SessionMonitor.tsx` |
| **Unaccountable Admin Actions** | Mandatory structured reasons required for rejections and suspensions; logged to immutable `AccountAction` table with IP and User Agent. | `src/app/api/admin/users/[id]/route.ts`, `AccountAction` model |
| **Raw Media URL Scraping** | Direct Google Drive and upstream media URLs are never sent in client payloads. Media is proxied through server streams. | `src/app/api/video/[lectureId]/route.ts` & `/api/embed/[lectureId]` |
| **Unauthorized Media Streaming** | Every request to `/api/video/[id]`, `/api/embed/[id]`, `/api/attachments/[id]` runs `authorizeLessonAccess()` or `authorizeCourseAccess()`. | `src/lib/auth-server.ts` |
| **Path Traversal Attacks** | Local file paths are validated using `getSafeAttachmentPath()` with strict directory boundary enforcement. | `src/lib/storage.ts` & `src/app/api/attachments/[id]/route.ts` |
| **Cross-Site Scripting (XSS)** | Session tokens stored in `HttpOnly`, `SameSite=Lax`, and `Secure` (production) cookies; CSP disallows arbitrary remote scripts. | `src/lib/auth-server.ts`, `next.config.mjs` |
| **Progress Tampering / Progress Reversal** | One-way completion invariant ensures lectures marked complete can never be reverted to incomplete. | `src/app/api/progress/route.ts` |

---

## 2. Content Security Policy & Security Headers

Configured in `next.config.mjs`:

```javascript
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'X-XSS-Protection', value: '1; mode=block' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  {
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: https: blob:",
      "media-src 'self' blob: https://drive.google.com https://*.googleusercontent.com",
      "frame-src 'self' https://drive.google.com https://docs.google.com",
      "connect-src 'self'",
      "font-src 'self' data:",
    ].join('; '),
  },
];
```

---

## 3. Sliding-Window Rate Limiting

Configured in `src/lib/rate-limit.ts` using sliding-window in-memory stores with automatic cleanup of expired entries:

- **`login`**: 5 requests per 60 seconds per IP
- **`register`**: 3 requests per 60 seconds per IP
- **`resendVerification`**: 3 requests per 15 minutes per IP
- **`mediaStream`**: 60 requests per 60 seconds per IP
- **`adminMutation`**: 30 requests per 60 seconds per IP

When limits are exceeded, endpoints return `429 Too Many Requests` with a descriptive message and `Retry-After` header.

---

## 4. Anti-Piracy Watermarking Architecture

- **Component**: `src/components/player/VideoWatermark.tsx`
- **Trigger**: Reads `videoWatermarkEnabled` from site settings or user session.
- **Render Mode**: Translucent floating element (`opacity-25` to `opacity-40`) positioned over video elements.
- **Drift Logic**: Randomly recalculates top/left offsets every 20-30 seconds to prevent automated screen-recording removal filters.
- **Data Displayed**: User's masked email (e.g., `s***t@example.com`) and student ID (`USR-xxxx`).
