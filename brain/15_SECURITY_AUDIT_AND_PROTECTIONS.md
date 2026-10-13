# Security Audit & Protections — EDCLIPSE

This document details the security posture, threat mitigation, vulnerability defenses, and audit logging architecture of **EDCLIPSE** ("Premium learning. Within reach.").

---

## 1. Executive Summary & Security Architecture

EDCLIPSE employs a defense-in-depth security model designed specifically for private, high-value learning platforms. Security controls are enforced at every tier:
1. **Network & Transport**: TLS 1.3 enforcement, strict HTTP security headers, and restrictive Content Security Policy (CSP).
2. **Session & Identity**: Single-session collision enforcement via rotating monotonic `sessionVersion`, RFC 6238 TOTP two-factor authentication, cryptographic HMAC-SHA256 status cookies, and SHA-256 hashed single-use verification tokens.
3. **Application & Authorization**: Centralized server-side entitlement engine (`authorizeCourseAccess`, `authorizeLessonAccess`, `getUserCourseEntitlementStatus`), strict role separation (`ADMIN` vs `STUDENT`), and parameter tampering validation.
4. **Financial & Ledger Integrity**: Atomic double-entry style wallet transactions stored in integer cents with concurrency locks and non-negative balance constraints.
5. **Anti-Piracy & Media Protection**: Server-side media proxying concealing upstream Google Drive IDs, HTTP 206 partial content streaming, and dynamic drifting forensic watermarks rendering user identification over video layers.

---

## 2. 70-Point Security Audit Matrix

| # | Domain | Security Rule / Control | Threat Mitigated | Code File & Mechanism | Status |
| :- | :--- | :--- | :--- | :--- | :--- |
| **1** | Authentication | Monotonic `sessionVersion` invalidation on login | Concurrent account sharing across devices | `src/lib/auth-server.ts`: Increments on each sign-in | **VERIFIED** |
| **2** | Authentication | Passive session collision polling via `SessionMonitor` | Delayed detection of hijacked/shared sessions | `src/components/SessionMonitor.tsx`: Rapid background check | **VERIFIED** |
| **3** | Authentication | HTTP-only, `SameSite=Lax`, and `Secure` session cookies | Session cookie exfiltration via script injection | `src/lib/auth-server.ts`: Cookie configuration | **VERIFIED** |
| **4** | Authentication | Cryptographic 256-bit SHA-256 email verification tokens | Email spoofing and unauthorized registration | `src/lib/tokens.ts`: Plaintext emailed, SHA-256 stored in DB | **VERIFIED** |
| **5** | Authentication | Single-use 24-hour token expiration constraint | Token replay and stale verification attempts | `src/app/api/auth/verify-email/route.ts`: Token revoked on use | **VERIFIED** |
| **6** | Authentication | HMAC-SHA256 signed `edclipse_account_status_token` | Unauthenticated status polling & user enumeration | `src/lib/tokens.ts`: Encrypted status cookie payload | **VERIFIED** |
| **7** | Authentication | Automatic removal of status token upon login | Conflicting cookie states and auth race conditions | `src/app/api/auth/login/route.ts`: Cookie deleted on sign-in | **VERIFIED** |
| **8** | Authentication | Admin RFC 6238 TOTP Multi-Factor Authentication | Admin account takeover via credential compromise | `src/lib/mfa.ts`: Base32 secret with drift tolerance | **VERIFIED** |
| **9** | Authorization | Centralized `getUserCourseEntitlementStatus` engine | Fragmented or bypassed course access logic | `src/lib/auth-server.ts`: Single authoritative resolver | **VERIFIED** |
| **10** | Authorization | Strict `ADMIN` role gate on `/api/admin/*` endpoints | Privilege escalation to administrative functions | `src/lib/auth-server.ts`: `requireAdmin()` gatekeeper | **VERIFIED** |
| **11** | Authorization | Server-side lesson authorization (`authorizeLessonAccess`) | Direct URL guessing of protected lecture media | `src/lib/auth-server.ts`: Enforces enrollment/trial/sub | **VERIFIED** |
| **12** | Authorization | Course access authorization (`authorizeCourseAccess`) | Unauthorized syllabus or metadata extraction | `src/lib/auth-server.ts`: Validates membership/entitlement | **VERIFIED** |
| **13** | Authorization | Inactive account lockout on protected routes | Suspended/pending learners accessing lessons | `src/lib/auth-server.ts`: Rejects non-ACTIVE users | **VERIFIED** |
| **14** | Authorization | Separation of Free Tier status from paid subscriptions | Unentitled access granted on account approval | `src/app/api/admin/users/[id]/route.ts`: Approves to Free Tier | **VERIFIED** |
| **15** | Authorization | Independent paid course access decoupling | Subscription expiry revoking paid course access | `src/lib/auth-server.ts`: `ACTIVE_PAID` never expires | **VERIFIED** |
| **16** | Authorization | Complimentary lifetime access entitlement | Staff/VIP access revocation on subscription end | `src/lib/auth-server.ts`: `ACTIVE_COMPLIMENTARY` state | **VERIFIED** |
| **17** | Anti-Tamper | One-way progress completion invariant | Progress reversal or completion state corruption | `src/app/api/progress/route.ts`: `completed: true` permanent | **VERIFIED** |
| **18** | Anti-Tamper | Server-side calculation of watched seconds | Client-side progress spoofing & skip-to-finish | `src/app/api/progress/route.ts`: Validates timestamps | **VERIFIED** |
| **19** | Anti-Tamper | Safe reason code mapping on redirect queries | Reflected XSS via URL query parameters | `src/app/login/page.tsx`: Whitelist mapping only | **VERIFIED** |
| **20** | Anti-Tamper | Admin mutation audit logging with IP & User Agent | Repudiation of administrative actions | `src/lib/audit.ts`: Immutable `AuditLog` records | **VERIFIED** |
| **21** | Anti-Tamper | Mandatory structured reason for account rejection | Unaccountable user bans and discrimination | `src/app/api/admin/users/[id]/route.ts`: Requires `reason` | **VERIFIED** |
| **22** | Anti-Tamper | Atomic database transaction wrapping for critical ops | Partial updates during network or DB failure | All financial & enrollment endpoints use `prisma.$transaction` | **VERIFIED** |
| **23** | Anti-Tamper | Anonymized financial record retention on user deletion | Revenue calculation distortion on user purge | `src/app/api/admin/users/[id]/route.ts`: Anonymizes payments | **VERIFIED** |
| **24** | Rate Limiting | Sliding-window login limit (5 requests / 60 seconds) | Brute-force password guessing & credential stuffing | `src/lib/rate-limit.ts`: IP-keyed sliding window | **VERIFIED** |
| **25** | Rate Limiting | Registration limit (3 requests / 60 seconds) | Sybil account flooding and spam registrations | `src/lib/rate-limit.ts`: IP-keyed limit | **VERIFIED** |
| **26** | Rate Limiting | Verification resend limit (3 requests / 15 minutes) | Email quota exhaustion and inbox spamming | `src/lib/rate-limit.ts`: IP & email rate check | **VERIFIED** |
| **27** | Rate Limiting | Media stream request limit (60 requests / 60 seconds) | Stream scraping and bandwidth exhaustion | `src/lib/rate-limit.ts`: Per-IP streaming budget | **VERIFIED** |
| **28** | Rate Limiting | Admin mutation rate limit (30 requests / 60 seconds) | Automated script abuse of admin functions | `src/lib/rate-limit.ts`: Mutation threshold | **VERIFIED** |
| **29** | Rate Limiting | In-memory cache cleanup of stale rate limits | Server memory leaks from accumulated IP entries | `src/lib/rate-limit.ts`: Periodic interval garbage collection | **VERIFIED** |
| **30** | Rate Limiting | Standard `429 Too Many Requests` + `Retry-After` header | Client thrashing during rate limit events | `src/lib/rate-limit.ts`: RFC-compliant headers | **VERIFIED** |
| **31** | Wallet Integrity | Integer cents representation (`balanceCents`, `amountCents`)| Floating-point rounding errors in currency math | `prisma/schema.prisma` & `src/lib/wallet.ts` | **VERIFIED** |
| **32** | Wallet Integrity | Non-negative wallet balance database constraint | Negative balance exploitation & free course theft | `src/lib/wallet.ts`: Blocks if balance < deduction | **VERIFIED** |
| **33** | Wallet Integrity | Ledger immutability (`WalletTransaction` records) | Inability to audit discrepancies in student funds | `prisma/schema.prisma`: Append-only transaction log | **VERIFIED** |
| **34** | Wallet Integrity | Atomic balance mutation in database transaction | Double-spending race conditions | `src/lib/wallet.ts`: Wrapped in `prisma.$transaction` | **VERIFIED** |
| **35** | Wallet Integrity | Dedicated payment purpose taxonomy | Conflation of subscription, course, and wallet funds| `PaymentPurpose` enum in Prisma schema | **VERIFIED** |
| **36** | Wallet Integrity | Payment voiding with compensating wallet deduction | Fraudulent chargeback / reversal without penalty | `src/app/api/admin/payments/route.ts`: Void ledger entries | **VERIFIED** |
| **37** | Wallet Integrity | Payment isolation (unrelated payments do not touch allowance)| Allowance resetting on external course purchases | `src/app/api/subscriptions/purchase/route.ts`: Scoped logic | **VERIFIED** |
| **38** | Wallet Integrity | Admin wallet adjustment requiring explicit notes | Untraceable balance additions by admins | `src/app/api/admin/wallet/route.ts`: Enforces reason logging | **VERIFIED** |
| **39** | Anti-Stacking | Active subscription block on new subscription purchase | Stacking overlapping periods to hoard allowances | `src/app/api/subscriptions/purchase/route.ts`: Active sub check | **VERIFIED** |
| **40** | Anti-Stacking | Welcome Offer `firstTimeOnly` enforcement | Repeated discount purchases by existing members | `src/app/api/subscriptions/purchase/route.ts`: Prior sub check | **VERIFIED** |
| **41** | Anti-Stacking | Reward redemption active subscription check | Stacking free referral rewards on paid periods | `src/app/api/loyalty/redeem/route.ts`: Rejects if sub active | **VERIFIED** |
| **42** | Anti-Stacking | Expired subscription allowance invalidation | Retaining leftover allowance from prior subscriptions | `src/lib/auth-server.ts`: Allowance expires with period | **VERIFIED** |
| **43** | Anti-Stacking | Fresh allowance provisioning on renewal | Stale allowance counts carried into new subscriptions | `src/app/api/subscriptions/purchase/route.ts`: Sets fresh grant | **VERIFIED** |
| **44** | Anti-Stacking | Offer date window verification (`startDate`, `endDate`) | Purchasing expired promotional deals | `src/app/api/subscriptions/purchase/route.ts`: Date checking | **VERIFIED** |
| **45** | Anti-Stacking | Duplicate course purchase prevention with zero charge | Accidental double-billing for already owned courses | `src/app/api/courses/[slug]/enroll/route.ts`: Entitlement check | **VERIFIED** |
| **46** | Anti-Abuse | Lifetime one-time 24-hour trial restriction | Trial recycling and perpetual free access | `src/app/api/courses/[slug]/trial/route.ts`: `trialUsed` check | **VERIFIED** |
| **47** | Anti-Abuse | Single course lock on 24-hour trial | Hopping between courses to consume catalog for free | `src/app/api/courses/[slug]/trial/route.ts`: Course binding | **VERIFIED** |
| **48** | Anti-Abuse | Server-side trial expiry verification (`now < expiresAt`) | Client system clock tampering to extend trial | `src/lib/auth-server.ts`: Server UTC clock comparison | **VERIFIED** |
| **49** | Anti-Abuse | Self-referral prevention | Users referring themselves for fraudulent points | `src/lib/referral.ts`: Disallows `referrerId === userId` | **VERIFIED** |
| **50** | Anti-Abuse | Paid subscription requirement for referral qualification | Creating dummy accounts to harvest referral bonuses | `src/app/api/subscriptions/purchase/route.ts`: Qualify on pay | **VERIFIED** |
| **51** | Anti-Abuse | Referral code uniqueness & format validation | Collision or tampering with referral IDs | `src/lib/referral.ts`: Nanoid / crypto string validation | **VERIFIED** |
| **52** | Anti-Abuse | Free Tier student session stability | Session invalidation boot loop on Free Tier learners | `src/app/api/auth/session-status/route.ts`: Retains session | **VERIFIED** |
| **53** | Anti-Abuse | Promotional popup 24-hour persistent dismissal | Aggressive client harassment and modal spamming | `src/components/notifications/PromotionalPopup.tsx` | **VERIFIED** |
| **54** | CSRF & Headers | `X-Frame-Options: SAMEORIGIN` header | Clickjacking and unauthorized iframe embedding | `next.config.mjs`: Applied globally | **VERIFIED** |
| **55** | CSRF & Headers | Strict CSP `frame-ancestors 'self'` directive | Framing attacks across modern web browsers | `next.config.mjs`: Included in CSP header | **VERIFIED** |
| **56** | CSRF & Headers | `X-Content-Type-Options: nosniff` header | MIME-confusion and script sniffing attacks | `next.config.mjs`: Applied globally | **VERIFIED** |
| **57** | CSRF & Headers | `Strict-Transport-Security: max-age=31536000` (HSTS) | Man-in-the-middle SSL stripping attacks | `next.config.mjs`: HSTS header with subdomains | **VERIFIED** |
| **58** | CSRF & Headers | `Referrer-Policy: strict-origin-when-cross-origin` | Sensitive URL parameter leakage to external sites | `next.config.mjs`: Cross-origin restriction | **VERIFIED** |
| **59** | CSRF & Headers | `Permissions-Policy: camera=(), microphone=(), geo=()` | Unauthorized hardware device access | `next.config.mjs`: Hardware sensors disabled | **VERIFIED** |
| **60** | CSRF & Headers | `SameSite=Lax` cookie policy on all auth tokens | Cross-Site Request Forgery on state mutations | `src/lib/auth-server.ts`: Strict cookie attributes | **VERIFIED** |
| **61** | XSS & Input | Content Security Policy restricting script origins | Malicious third-party script injection | `next.config.mjs`: Restrictive `script-src` policy | **VERIFIED** |
| **62** | XSS & Input | React JSX automatic string escaping | Reflected and stored DOM-based XSS attacks | Next.js / React rendering pipelines | **VERIFIED** |
| **63** | XSS & Input | Safe protocol validation on external attachment URLs | `javascript:` or `data:` URI execution in links | `src/app/api/attachments/[id]/route.ts`: http/https only | **VERIFIED** |
| **64** | XSS & Input | Attachment MIME type whitelist (TXT, PDF, DOC, DOCX) | Executable or malicious binary uploads | `src/app/api/attachments/[id]/route.ts`: Whitelist check | **VERIFIED** |
| **65** | XSS & Input | Local storage directory traversal protection | Arbitrary file reads outside attachments root | `src/lib/storage.ts`: `getSafeAttachmentPath()` check | **VERIFIED** |
| **66** | Media Protection | Dynamic moving watermark with masked email & ID | Unauthorized screen recording and video leaks | `src/components/player/VideoWatermark.tsx` | **VERIFIED** |
| **67** | Media Protection | Watermark persistence inside player fullscreen wrapper | Fullscreen mode escaping forensic watermark | `src/components/player/VideoPlayer.tsx`: Wrapper element | **VERIFIED** |
| **68** | Media Protection | Concealed Google Drive and upstream video source URLs | Direct download or scraping of master media assets | `/api/video/[id]` and `/api/embed/[id]` server proxying | **VERIFIED** |
| **69** | Media Protection | HTTP 206 Partial Content byte range streaming | Forcing full file downloads to local disk | `src/app/api/video/[lectureId]/route.ts`: Range support | **VERIFIED** |
| **70** | Media Protection | Per-chunk entitlement verification before streaming | Sharing lecture video endpoints with unauthorized users | `src/app/api/video/[lectureId]/route.ts`: Pre-flight auth | **VERIFIED** |
| **71** | Financial Integrity | Server-side insufficient funds rejection (`INSUFFICIENT_FUNDS`) | Activating memberships with $0.00 or insufficient wallet balance | `src/lib/membership-purchase.ts`: Pre-flight & in-tx balance checks | **VERIFIED** |
| **72** | Financial Integrity | Quick Purchase isolation (`AWAITING_PAYMENT` state) | Activating membership or course quota prior to payment verification | `src/app/api/offers/[id]/quick-purchase`: Zero side-effect order creation | **VERIFIED** |
| **73** | Authorization | Order & Receipt IDOR protection | Unauthorized cross-student inspection of orders or payment requests | `src/app/api/orders/[id]/route.ts`: Checks `payment.userId === user.id` | **VERIFIED** |
| **74** | Anti-Tamper | Server-authoritative offer pricing | Client manipulation of offer duration, price, or allowance | `src/lib/membership-purchase.ts`: Loads offer record from database | **VERIFIED** |
| **75** | Concurrency | Idempotent Admin Payment Verification | Double activation of memberships or multiple allowance grants | `src/app/api/admin/payments/[id]/verify`: Atomic transaction & idempotent guard | **VERIFIED** |
| **76** | Access Integrity | Accurate Free Tier Plan Naming | Presenting inactive Free Tier members as "Standard Membership" | `/api/admin/users`: Enforces `"None (Free Tier)"` plan naming | **VERIFIED** |

---

## 3. Incident Response & Security Escalation Runbook

1. **Suspected Account Compromise**:
   - Navigate to `/admin/users/[id]`.
   - Click "Force Logout" — immediately increments `sessionVersion` and revokes all active cookies across all devices.
   - Set status to `SUSPENDED` with a recorded security audit reason.
2. **Suspected Content Leak / Piracy**:
   - Inspect leaked footage for the moving forensic watermark (`EDCLIPSE pa***@gmail.com • USR-8F21`).
   - Match student ID (`USR-xxxx`) in Admin Console.
   - Export student's `AuditLog` history, revoke enrollments, and suspend account.
3. **Database Security & Secrets Rotation**:
   - Rotate `SESSION_SECRET` in environment variables if secret exposure occurs (instantly expires all sessions).
   - Rotate `RESEND_API_KEY` in Resend dashboard and environment variables.
   - Update `DATABASE_URL` in Contabo VPS `.env` configuration.

---

## 4. Platform Staff, Super Admin & Permissions Security Architecture

1. **Database-Level Single Super Admin Invariant**:
   - Enforced by PostgreSQL engine via partial unique index:
     `CREATE UNIQUE INDEX "unique_super_admin_idx" ON "User"("role") WHERE "role" = 'SUPER_ADMIN';`
   - Guarantees zero possibility of parallel or duplicate Super Admin creation under race conditions, API tampering, or bugs.
2. **Locked Owner-Only Capabilities**:
   - Permissions `staff.assign_super_admin`, `owner.change_email`, `security.master_bypass`, and `audit.purge` are strictly marked `isOwnerOnly: true`.
   - The permissions engine ignores any individual override or role default attempting to grant owner-only permissions to lower staff.
3. **Legacy Bootstrap Passcode Invalidation**:
   - As soon as the Super Admin account is claimed (`superAdminClaimedAt !== null`), legacy admin bootstrap passcodes are permanently rejected (`403 Forbidden`).
4. **Single-Use Recovery Code Vault**:
   - Ten `XXXX-XXXX` cryptographically random codes are generated upon claim.
   - Stored as salted bcrypt hashes in `mfaRecoveryCodes`.
   - Consumption algorithm: Matches input code via constant-time comparison, atomically removes the matched hash from the user record, and records an immutable audit log. Re-use attempts strictly fail.
5. **IDOR Isolation in Support Desk**:
   - `/api/support/[id]` verifies `conversation.userId === user.id`. Non-authors are blocked unless possessing staff authorization (`support.view` or `support.resolve`).
6. **Feature Circuit Breakers**:
   - When `isKillSwitch: true`, feature access is rejected globally regardless of user role, subscription tier, or beta overrides.
7. **30-Day Trusted Device MFA Security**:
   - High-entropy 256-bit random tokens are kept exclusively in the client's `HttpOnly`, `Secure`, `SameSite=Lax` cookie.
   - The database stores strictly deterministic SHA-256 hashes (`tokenHash`). Database dumps cannot be converted into valid browser cookies.
   - Bypasses *only* the second factor (TOTP) during standard login; primary email + password credentials remain mandatory at all times.
   - High-risk operations (changing password, email, disabling MFA, owner-only actions) strictly require fresh TOTP re-authentication regardless of trusted device presence.
   - Automatic cascade revocation: Password change, email change, or MFA disable triggers immediate revocation of all trusted devices (`revokedAt = now()`).
8. **Staff Edge Route Security & Idempotent Session Revocation**:
   - Edge middleware strictly enforces `isPlatformStaffRole` before permitting access to `/admin*` and `/api/admin*`.
   - Session revocation endpoints are hardened against replay errors and 404/405 faults, guaranteeing idempotent execution across active and historical sessions.
9. **Server-Side Video Provider Validation**:
   - `/api/embed/[lectureId]?provider={bunny|google-drive}` validates the requested provider against the lecture's actual available streams on the server.
   - Prevents bypass of DRM / embed protections or injecting arbitrary stream providers.
10. **Site Settings Injection & Exposure Sanitization**:
    - `/api/settings` exposes strictly public, sanitized platform properties (`supportDisplayName`, `discordInviteUrl`, `copyrightText`, etc.).
    - Administrative diagnostics, database credentials, server environment keys, and internal URLs are never leaked via public settings endpoints.
11. **Normalized Tag Slug & Input Sanitization**:
    - Tag slugs are normalized with regex `^[a-z0-9-]+$` and validated to avoid XSS, SQL injection, or routing ambiguities.
    - Database composite key `@@id([courseId, tagId])` prevents relation duplication.



