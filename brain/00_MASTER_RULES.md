# Master System Rules & Invariants — EDCLIPSE

This document establishes the inviolable architectural, security, and operational rules of the **EDCLIPSE** ("Premium learning. Within reach.") private learning platform. Every developer, agent, and operator working on this codebase must adhere strictly to these principles.

---

## 1. Core Platform Principles

1. **Strictly Private Learning Space with Verified Identity**:
   - EDCLIPSE is a high-security, invitation/approval-based private LMS.
   - Public self-registration into an active learning session is strictly prohibited.
   - Registration creates accounts in the `UNVERIFIED` state. Prospective learners must verify their email address via a single-use, 24-hour cryptographically hashed token before entering the administrator approval queue (`PENDING`).
   - All accounts in `PENDING` require explicit administrator review and approval before any course or media can be accessed.

2. **Zero-Trust Server-Side Authorization**:
   - The frontend is considered untrusted. Visual state hiding in React is not sufficient for access control.
   - Every protected API route (`/api/video/*`, `/api/embed/*`, `/api/attachments/*`, `/api/progress`, `/api/notes`, `/api/bookmarks`) must strictly verify user authentication, active account status, membership validity, and course entitlement on the server before serving content.
   - Standardized authorization helpers: `getUserCourseEntitlements(userId)`, `authorizeCourseAccess(userId, courseId)`, and `authorizeLessonAccess(userId, lectureId)`.

3. **Media URL Privacy & Obfuscation**:
   - Direct video stream URLs and token signatures must **NEVER** be exposed in unauthenticated payloads.
   - Production streaming is powered exclusively by Bunny Stream with signed tokens and watermarking.
   - Unenrolled students receive masked video endpoints (`null` or `"/courses/[slug]"`).
   - Enrolled students receive secure server-proxied endpoints (`/api/video/[lectureId]`, `/api/embed/[lectureId]`, `/api/attachments/[id]`).

4. **Single Active Session per Student**:
   - A student account is permitted exactly **ONE** concurrent active session.
   - If Student A logs in on Computer B, Computer A's active session is immediately invalidated via `sessionVersion` increments.
   - Rapid client detection via `SessionMonitor` and `/api/auth/session-status` intercepts suspended, rejected, or displaced sessions upon window focus, navigation, or scheduled heartbeat.
   - Invalidated sessions receive `401 Unauthorized` with `SESSION_EXPIRED` and are redirected to `/login` with safe error codes (`reason=session_expired`).

5. **Permanent Data Preservation & Non-Destructive Migrations**:
   - The production PostgreSQL database (Contabo VPS / Docker / PostgreSQL / Caddy) must never be reset, cleared, or dropped.
   - Current production hosting architecture: Contabo VPS, Docker / Docker Compose, PostgreSQL in Docker, Caddy reverse proxy with automated HTTPS, Next.js web service in Docker, and Bunny Stream exclusive video CDN.
   - Existing course curriculums, sections, lectures, attachments, user notes, bookmarks, and student progress records must be preserved with 100% integrity.
   - Schema updates must use safe migration patterns (`prisma db push` only with verified non-destructive column definitions).

6. **One-Way Progress Completion Invariant**:
   - Once a lecture is marked as completed by a student (`completed: true`), it **cannot** be reverted to incomplete.
   - Any progress save payload attempting to set `completed: false` for a completed lecture must preserve `completed: true`.

7. **Bunny Stream Video CDN Architecture**:
   - Production video streaming is delivered exclusively via Bunny Stream CDN.
   - The player provides clean custom playback controls, WebVTT subtitle tracks, playback speed adjustment, dynamic anti-piracy watermarking, and keyboard shortcuts.
   - Full container and fullscreen expansion are supported across all viewports.
   - (Historical Google Drive integration is deprecated and preserved only as a legacy fallback).

8. **Account Approval Product Model & Free Tier Access (SUPERSEDES legacy 45-day rule)**:
   - Platform admission is strictly controlled by administrator approval.
   - Administrator approval transitions an account to `ACTIVE` status on the **Free Tier** (`membershipType: "NONE"`).
   - Approval grants access to published free courses and platform features, but does **NOT** grant an automatic paid 45-day membership or allowance credits.
   - Paid membership tiers and allowance credits are acquired strictly through active subscription offers, verified payments, or explicit complimentary administrative grants.
   - (Historical note: The initial prototype provisioned a fixed 45-day membership on approval; this was formally superseded by the Free Tier + dynamic MembershipTier architecture).

9. **Allowance Accounting & Entitlement Governance**:
   - Dynamic membership tiers define allowance rules per billing period (e.g. Mode 1, Mode 2, Mode 3).
   - Allowance consumption is snapshot permanently into `Enrollment.allowanceCost` upon redemption.
   - Admin complimentary overrides and verified direct purchases do **NOT** consume the student's membership allowance.

10. **Anti-Piracy Video Watermarking**:
    - When enabled via platform settings (`videoWatermarkEnabled`), learning video players display a dynamic, low-opacity, periodically repositioned watermark showing the learner's masked email and student ID.
    - Watermarking covers both Google Cloud iframe embeds and custom HTML5 video elements.

11. **Structured Reasons & Accountability for Admin Actions**:
    - Rejections and suspensions require mandatory structured reason inputs from the administrator.
    - Administrative operations (approvals, rejections, suspensions, reactivations, membership updates, password resets) are recorded in the `AccountAction` audit trail.
    - Rejection is non-terminal: administrators retain the power to review and re-approve rejected applicants.

12. **Defense-in-Depth & Secure Defaults**:
    - Rate limiting is enforced across all sensitive endpoints (`login`, `register`, `resendVerification`, `mediaStream`, `adminMutation`).
    - Passwords require a minimum of 8 characters enforced consistently on both frontend and backend.
    - Strict Content Security Policy (CSP), `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, and `Referrer-Policy: strict-origin-when-cross-origin` are enforced.
    - System redirects and error messages use safe predefined reason codes (e.g. `?reason=rejected&code=ACCOUNT_REJECTED`), never unvetted user input strings.

13. **Permanent Account Deletion & Strict Confirmation**:
    - Administrators can permanently delete user accounts via a dedicated Danger Zone with strong confirmation (must type "DELETE" exactly).
    - Self-deletion by administrators is strictly blocked (`admin.id === targetId -> 400`).
    - Non-administrators and unauthenticated callers are strictly blocked (`401` / `403`).
    - Deletion is executed atomically in a database transaction:
      - Financial records (`Payment`) have `userId` set to `null` and notes anonymized (`[Account Deleted - Anonymized Financial Record]`) to preserve financial auditability and revenue totals without retaining personal identifying information (PII).
      - User-owned learning data (`Progress`, `Note`, `Bookmark`, `Enrollment`, `EmailVerificationToken`, `AccountAction`) is completely deleted.
      - An immutable `AuditLog` entry (`USER_DELETED_PERMANENTLY`) is preserved with deletion metadata.
      - User row is permanently deleted.
    - The deleted email address can immediately re-register from scratch as a brand new account without inheriting old progress, enrollments, or membership.

14. **Unified Account Status Architecture**:
    - Authoritative `/account-status` endpoint and UI page replaces fragmented landing pages (`/verify-email`, `/pending-approval`).
    - Non-active authenticated users (`UNVERIFIED`, `PENDING`, `REJECTED`, `SUSPENDED`) are issued an HMAC-signed `edclipse_account_status_token` cookie.
    - Status checks are authoritative, real-time, non-cached, and rate-limited, preventing polling overload and eliminating 401 unauthenticated catch-22 loops.

15. **Official Edclipse Branding & Email Configuration**:
    - Official logo geometry: Celestial disk with glowing crescent corona and 3 horizontal capsule cuts inside forming the geometric "E", rendered in `src/components/brand/EdclipseLogo.tsx` and `src/app/icon.svg`.
    - Resend sender configuration: strictly uses `process.env.EMAIL_FROM || "Edclipse <onboarding@resend.dev>"`. No `@edclipse.com` domain is hardcoded.

16. **Authoritative Wallet & Zero-Balance Purchase Invariant**:
    - Membership and offer purchases cannot be made with insufficient wallet funds.
    - If an offer costs $5.99 and a student has $0.00 or $5.98, the transaction is rejected immediately on the server (`INSUFFICIENT_FUNDS`) with ZERO database mutations or side effects.
    - Never trust client-sent monetary values. Offer pricing and balance calculations must be derived server-side.

17. **Quick Purchase & Two-Phase External Payment Invariant**:
    - Quick Purchase requests create an `AWAITING_PAYMENT` order (`EDC-SUB-XXXXXX`) capturing offer snapshot benefits.
    - Quick Purchases do **NOT** grant memberships, activate allowances, or increment loyalty points until an administrator explicitly reviews and verifies the payment.
    - Pre-verification receipts are labeled "Order / Payment Request" with instructions to pay via Discord ticket, preventing fraudulent access claims.

18. **Idempotent Admin Payment Verification & Rejection**:
    - Admin verification atomically transitions payment to `VERIFIED`, creates a single active `SubscriptionPeriod`, updates user membership and course allowance, and awards loyalty points.
    - Re-verification of an already verified payment is idempotent and rejected to prevent duplicate activations or allowance inflation.
    - Payment rejection requires an admin reason, timestamps, and preserves the rejected order in history.

19. **Strict Free Tier & 24-Hour Trial Admin Representation**:
    - Inactive members are strictly labeled "Free Tier" (plan name: "None (Free Tier)"), never falsely presented as "Standard Membership".
    - 24-Hour Trial status reflects available (0/1 used), active (1/1 used with exact countdown timer), or consumed (1/1 used, expired).

20. **Platform Staff System & Inviolable Exactly-One Super Admin Invariant**:
    - There is EXACTLY ONE `SUPER_ADMIN` on the Edclipse platform.
    - Database engine-level invariant: PostgreSQL partial unique index `unique_super_admin_idx` on `"User"("role") WHERE "role" = 'SUPER_ADMIN'`.
    - No second Super Admin can ever be invited, created, promoted, or assigned.
    - Platform Staff roles: `SUPER_ADMIN` (root platform owner), `PLATFORM_ADMIN` (course curriculum & content), `BILLING_ADMIN` (wallet ledger, payments & top-ups), `SUPPORT_AGENT` (student support & tickets).
    - Owner-only capabilities (`staff.assign_super_admin`, `owner.change_email`, `security.master_bypass`, `audit.purge`) are strictly locked to the Super Admin account and cannot be delegated or enabled for any lower role.
    - Legacy admin bootstrap passcodes are permanently retired once Super Admin claim is completed.
    - Super Admin security requires verified mailbox ownership, strong password, TOTP 2FA, and 10 single-use recovery codes.

21. **Staff Permission Registry & 3-State Overrides**:
    - Centralized permission registry defines 39 granular platform permissions across 10 functional categories.
    - Role defaults can be edited dynamically by the Super Admin (`RolePermission`).
    - Individual staff overrides (`StaffPermissionOverride`) support 3 states: `ALLOW`, `DENY`, and `DEFAULT`. Overrides take precedence over role defaults, while owner-only permissions remain strictly locked.

22. **Feature Flags & Emergency Circuit Breakers**:
    - Server-authoritative feature definitions (`FeatureDefinition`) support global toggles and individual user beta overrides (`FeatureOverride`).
    - Emergency Kill Switch (`isKillSwitch: true`) takes absolute precedence over all global and user settings, immediately dropping access in the event of upstream outages or security incidents.

23. **First-Party Support Desk & IDOR Isolation**:
    - Integrated support ticketing system (`SupportConversation`, `SupportMessage`) with thread-based communication.
    - Strict IDOR authorization: students can only access their own tickets; staff access requires explicit platform permissions (`support.view`, `support.reply`, `support.resolve`, `support.assign`).
    - Discord community support link is maintained alongside first-party tickets.

24. **30-Day Trusted Device MFA & Invalidation Invariants**:
    - Raw trusted device tokens are cryptographically high-entropy 256-bit hex strings stored exclusively in the client's `HttpOnly`, `SameSite=Lax`, `Path=/` cookie (`edclipse_trusted_device`) with a strict 30-day max-age.
    - The database (`TrustedDevice`) stores strictly the deterministic SHA-256 hash (`tokenHash`), preventing token exposure in the event of database leaks.
    - Device trust NEVER bypasses primary password entry. Valid email and password credentials are strictly required on every fresh login. Only the secondary 2FA (TOTP) prompt is bypassed during the 30-day trust window.
    - High-risk operations (password change, email change, MFA disable, Super Admin owner actions) strictly mandate fresh TOTP re-authentication regardless of trusted device status.
    - Automated Trust Revocation: Any password change, email change, MFA disable, or security reset triggers an immediate server-side revocation of all active trusted devices for that user (`revokedAt = now()`, `revokeReason = "SECURITY_RESET"`).
    - Device trust is scoped per-browser profile; user-initiated revocation is supported per-device and globally ("Remove All Trusted Devices").

25. **Staff Edge Route Guard Alignment & Session Revocation Invariants**:
    - All edge middleware (`src/middleware.ts`), layout wrappers, and navigation elements (`src/components/Navbar.tsx`) must evaluate staff membership via `isPlatformStaffRole` (`SUPER_ADMIN`, `PLATFORM_ADMIN`, `BILLING_ADMIN`, `SUPPORT_AGENT`) rather than obsolete hardcoded `role === "ADMIN"` checks.
    - Trusted devices are decoupled from active session tokens: revoking an active session invalidates that session token immediately (`sessionVersion` or `revokedAt`), but leaves browser device trust intact unless the user explicitly removes the trusted device or performs a security-critical reset.
    - Session revocation endpoints (`DELETE /api/auth/sessions`, `POST /api/auth/sessions/revoke-others`, `POST /api/auth/sessions/[id]/revoke`) are fully idempotent and return structured JSON responses without throwing 405 or 404 on already-revoked sessions.

26. **Global Site Settings as Single Source of Truth**:
    - Centralized site configuration (`SiteSetting`) governs Discord invite URL, support contact email, support offline notice, footer tagline, copyright text, platform title, and contact metadata.
    - Zero hardcoded values in UI components or pages. Updates made in `/admin/settings` propagate dynamically across Floating Support Widget, Universal Footer, Help & FAQ, Contact Us, and Account pages via `getAuthoritativeSiteSettings()` and `useSiteSettings()`.

27. **Video Provider Availability & Honest Player Fallback**:
    - Video playback engine resolution is strictly lecture-aware:
      - Bunny only -> Bunny Stream active.
      - Google Drive only -> Google Drive active.
      - Both -> Bunny Stream default, Google Drive selectable in external action row.
      - Neither -> Clean, dignified "Video unavailable" empty state with "Contact Support" CTA; never broken iframe or infinite spinner.
    - Remembered provider preference is honored strictly when both sources exist; source availability strictly wins when a preferred source is absent.
    - Server-side provider validation in `/api/embed/[lectureId]` validates requested `?provider=...` against lecture availability.

28. **Responsive Action Row & Single-Line Completion Button**:
    - The "✓ Mark Done" / "✓ Completed" button must maintain single-line layout (`whitespace-nowrap`) at all viewport dimensions.
    - Mobile action bar uses a responsive 2-row layout:
      - Row 1: `[ Player: Provider ▾ ] [ ✓ Mark Done ] [ Save ]`
      - Row 2: `[ Previous ] [ Next ]` (Next button visually accented).
    - Desktop action bar maintains clean inline layout. Fluid down to 320px without horizontal scroll or control clipping.

29. **Normalized Course Tag Architecture**:
    - Course tags are normalized entities (`Tag` model with lowercase unique `slug`, display `name`, and optional `colorHex`) linked via a composite primary key join model (`CourseTag` with `@@id([courseId, tagId])`).
    - Admins manage tags centrally and per-course; students filter and search courses dynamically via debounced autocomplete search querying title, description, category, and assigned tags.

30. **Non-Intrusive Support Widget Placement**:
    - The Floating Support Widget is suppressed on `/learn/*` playback routes to ensure video player controls, subtitles, and fullscreen modes are completely unobstructed.

31. **Single Active Unresolved Support Ticket Per Student**:
    - Students are permitted at most ONE unresolved support ticket (`OPEN`, `WAITING_FOR_SUPPORT`, `WAITING_FOR_USER`, `STAFF_REPLIED`) at any given time.
    - Server-side concurrency control: Enforced within `prisma.$transaction` using PostgreSQL row-level lock `SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`. Parallel ticket creation race conditions are rejected with structured HTTP 409 `{ code: "ACTIVE_SUPPORT_TICKET_EXISTS", activeTicketId }`.
    - Student UX: Landing view when no unresolved ticket exists; primary hero conversation view when an active ticket exists.

32. **Live Real-Time Support & Platform State**:
    - Real-time updates delivered via Server-Sent Events (`/api/support/[id]/events`) combined with adaptive bounded polling (4s when tab is active, 20s in background) and immediate revalidation on window focus and network reconnect. Monotonic message ordering and deduplication by `id`. Optimistic message states (`sending`, `sent`, `failed` with retry).
    - Admin Support Desk (`/admin/support`) revalidates queue and active threads without manual page refresh.
    - Pending account approval (`/account-status`) auto-polls every 5s and smoothly transitions to active upon administrator approval.

33. **Contact Us 24-Hour Cooldown & Database Persistence**:
    - Submissions are restricted to 1 per student or client IP per 24 hours. Server-authoritative check returns HTTP 429 `{ code: "CONTACT_COOLDOWN", retryAt, remainingSeconds }` with live countdown timer in UI.
    - Submissions persist to the `ContactSubmission` PostgreSQL table for staff review; zero false claims of direct email relay.

34. **Google Drive Mobile Player Geometry & Admin Settings Responsiveness**:
    - Strict 16:9 responsive wrapper (`aspect-video`) with absolute iframe (`absolute inset-0 w-full h-full border-0 scrolling="no"`). Flex layout removed from outer container in standard mode to prevent WebKit intrinsic resizing bugs.
    - PopOutBlocker recalibrated to `w-14 sm:w-16 h-12 sm:h-14 z-20 [touch-action:none]` to shield popout button without impeding playback controls.
    - Admin Settings width expanded to `w-full max-w-6xl` with smooth-scrolling tab rail (`scrollIntoView`) and responsive header stacking to eliminate tab label clipping.

35. **Google Drive Mobile Player Hard Reset & Native Control Ownership**:
    - For Google Drive lectures, playback is delegated to dedicated `GoogleDrivePlayer.tsx` with a single geometry container (`relative w-full aspect-video bg-black overflow-hidden rounded-xl border border-zinc-800`) and direct iframe (`absolute inset-0 w-full h-full border-0 pointer-events-auto`).
    - Zero `PopOutBlocker` touch interceptors or overlay wrappers.
    - Zero `FullscreenIsland` touch interception on Google or Bunny engines; Google native controls own fullscreen, eliminating gesture interception on mobile touch screens.
    - Stationary non-blocking `VideoWatermark` (`pointer-events-none`).
    - Truthful status on real mobile Safari: `PENDING REAL-DEVICE TEST`.

36. **Authoritative Subscription State Consistency**:
    - All platform surfaces must derive membership status strictly from canonical `checkMembershipActive(user)` in `@/lib/auth-server`.
    - `/api/auth/me` explicitly exposes authoritative top-level properties directly on `user`: `membershipType`, `membershipStartedAt`, `membershipExpiresAt`, `hasActiveMembership`, `daysRemaining`, and `isUnlimited`.
    - `/account` and `/api/wallet` read authoritative `user.membership` / top-level flags, eliminating any contradiction between navbar and account overview.

37. **Admin Support Non-Disruptive Real-Time UX**:
    - Background 4s polling in `/admin/support` MUST NOT set `loadingThread(true)` or unmount thread DOM with a loading spinner.
    - Conversation thread remains mounted, draft reply text is preserved, text cursor position is preserved, and scroll position is preserved using threshold-aware auto-scrolling.

38. **Support Image Attachments & 5-Hour Post-Resolution Purge**:
    - Support tickets accept up to 5 MB image attachments (`image/jpeg`, `image/png`, `image/webp`).
    - Server-side magic bytes validation (`FF D8 FF`, `89 50 4E 47`, `RIFF...WEBP`) enforced before writing to disk.
    - Private authenticated serving (`/api/support/attachments/[id]`) with IDOR authorization and 410 Gone tombstones.
    - 5-hour post-resolution purge policy: `purgeAfter = resolvedAt + 5 hours`. Cancelled if ticket is reopened. Idempotent purge cleanup worker (`/api/support/attachments/purge`).

39. **Device & Session Metadata Truthfulness & Aliasing**:
    - Sessions capture real device headers (`browserFamily`, `osFamily`, `deviceCategory`, `city`, `countryName`). Zero fabricated geolocation.
    - Property aliases returned on `/api/auth/sessions` for client compatibility (`browser` & `browserFamily`, `os` & `osFamily`, `deviceType` & `deviceCategory`, `location` & `countryName`).
    - Location string formatted cleanly as `"City, Country"` (e.g. `"San Jose, United States"`) or `"Country"`, never showing empty `" on "` or `"Unknown Location"`.
    - Active session count strictly counts non-revoked sessions. Signed-out sessions are presented separately in security history.

41. **Bunny Stream Pure Native Player Invariant**:
    - **Canonical Rule**: "Edclipse enforces authorization before player access. Once authorized, the supported provider's native player receives normal fullscreen, PiP, subtitle, and control behavior."
    - The active Bunny Stream player is strictly simple/native using canonical host `player.mediadelivery.net` (`https://player.mediadelivery.net/embed/${libraryId}/${videoId}?autoplay=false&preload=true&responsive=true`).
    - Zero custom watermark overlays, zero fake fullscreen islands, zero pop-out blockers, zero custom DRM overlays, and zero click blockers layered over Bunny.
    - No sandbox attribute on the iframe. No keyboard blockers (key listeners strictly scoped to custom-html5).
    - `Permissions-Policy` in `next.config.mjs` explicitly delegates `fullscreen=*`, `picture-in-picture=*`, `encrypted-media=*`, and `autoplay=*` so cross-origin iframe controls are completely uninhibited.
    - The iframe is styled with `absolute inset-0 w-full h-full border-0` inside a single responsive 16:9 container (`relative w-full aspect-video overflow-hidden rounded-xl`), eliminating layout-induced black bars.
    - Unmigrated legacy Google Drive lectures render a compact, responsive migration card instead of a giant empty 16:9 viewport void.

42. **Payment Purpose & Verification Branching Invariant**:
    - Payment verification (`/api/admin/payments/[id]/verify`) strictly branches on `payment.purpose`:
      - `WALLET_TOP_UP`: Transactionally credits wallet balance with ledger entries. Returns a dedicated wallet top-up success response. NEVER activates a membership or enforces anti-stacking rules.
      - `COURSE_PURCHASE`: Upserts paid course enrollment (`enrollmentType: "PAID"`, `consumesFreeSlot: false`). Returns a dedicated course purchase success response.
      - `SUBSCRIPTION_PURCHASE`: Activates exactly ONE membership period, enforces anti-stacking rules, and grants course allowance.
    - Admin UI notices display the authoritative server `message`, never hardcoding subscription text for wallet top-ups or individual course purchases.

43. **Payments 5.3.2 Server-Authoritative Regional Pricing & Cross-Currency Settlement Invariant**:
    - **Server-Authoritative Catalog Currency**: A student's catalog currency and tier pricing are irrevocably determined by their registered region:
      - Pakistan (`PK`) &rarr; **PKR** (Core: Rs 400.00, Plus: Rs 699.00, Elite: Rs 1,499.00).
      - India (`IN`) &rarr; **INR** (Admin-configured tier prices; never invented or guessed).
      - Global / Other (`GLOBAL`) &rarr; **USD** (Core: $2.49, Plus: $3.99, Elite: $7.49).
    - **Buyer Surface Hardening**: Student currency selectors are removed across all buyer surfaces (`/subscribe`, `/wallet`, `/courses/[slug]`, `CheckoutModal`).
    - **Anti-Arbitrage Boundary**: Order creation (`POST /api/checkout/create-order`) strictly rejects client-supplied currency or pricingRegion overrides with `400 CLIENT_CURRENCY_OVERRIDE_FORBIDDEN`.
    - **Cross-Currency Settlement Engine**: When settling via a bank account in a currency different from the order's locked currency, the engine converts the order's locked base catalog price using server-authoritative fixed-point exchange rates.
    - **Zero Discount Substitution**: The engine **never** substitutes the destination currency's local discounted catalog price (e.g. Global Elite $7.49 &rarr; PKR converts to Rs 2,086.00 via FX, NOT the local Rs 1,499.00 catalog tier; Pakistan Plus Rs 699.00 &rarr; USD converts to $2.51 via inverse rate, NOT $3.99).
    - **Safe Financial Arithmetic**: All exchange rates use 64-bit integer micro-units (`1 USD = fxRateMicros / 1,000,000`) and half-up rounding. Intermediate divisions that discard fractional precision are forbidden.
    - **Quote Lifecycle & Fail-Closed Expiry**: Bank transfer quotes include a time-to-live (`quoteExpiresAt`). Unconfirmed payment attempts past expiration fail closed upon receipt upload with `409 FX_QUOTE_EXPIRED` and require explicit quote refresh (`refreshQuote: true`).
    - **Under-Review Immutability**: Once payment proof is submitted (`UNDER_REVIEW`), the attempt's locked settlement amounts, exchange rates, and bank snapshots remain strictly immutable.
    - **Wallet Currency Boundary**: Wallet purchases require an exact currency match between wallet balance and order denomination (`WALLET_CURRENCY_MISMATCH`). Multi-rail wallet top-ups credit exact target units without double conversion.
    - **Admin FX Governance & Audit History**: Admin panel supports manual mode and auto provider sync (`open.er-api.com`) with per-pair manual overrides (`fxManualOverridePKR`, `fxManualOverrideINR`). Every rate change writes to `FxRateHistory` with actor identity, timestamp, rates, and audit rationale. Missing or stale rates fail closed (`FX_RATE_MISSING`, `FX_RATE_STALE`).

44. **Total Documentation & Delivery Consistency Invariant**:
    - **The Golden Rule of Engineering Completion**: A feature is NOT complete until its code, tests, affected UI, API contracts, database documentation, architecture documentation, README, and deployment instructions are 100% consistent.
    - Every future Edclipse release, security hardening, or UI/UX modernization must update the relevant documentation, API references, runbooks, and automated verification suites in the same pull request.
    - Documentation must reflect the actual verified implementation, never historical prototypes or obsolete architectures.

45. **Edclipse 7.0 Phase 1 — Security, Webhook Ingress, Wallet Concurrency & Secret Fail-Closed Invariant**:
    - **Webhook Ingress**: External payment webhooks (`/api/webhooks/nowpayments`, `/api/webhooks/safepay`) bypass interactive student session cookies at the edge middleware while strictly enforcing provider HMAC signature verification, replay protection, and database idempotency.
    - **Explicit Public Endpoint Allowlist & Guest Video Masking**: `src/middleware.ts` enforces an explicit allowlist of public course endpoints (`GET /api/courses`, `GET /api/courses/search`, `GET /api/courses/[slug]`, `GET /api/courses/[slug]/reviews`). Unauthenticated guests and unenrolled students never receive `bunnyVideoId`, `videoUrl`, `embedUrl`, `videoMetadata`, `videoProvider`, `hasBunnySource`, `defaultProvider`, or private lecture `attachments`.
    - **Wallet Concurrency & Non-Negative Balance Constraint**: All wallet mutations execute inside `prisma.$transaction` with `SELECT ... FOR UPDATE` row-level locking, atomic conditional decrements (`WHERE "walletBalanceMinor" >= amount`), active `walletEraId` linkage, and a PostgreSQL engine-level constraint (`user_wallet_balance_non_negative CHECK ("walletBalanceMinor" >= 0)`).
    - **Fail-Closed Session Secrets**: Hardcoded fallback JWT secrets are prohibited. `getAuthoritativeSessionSecret()` requires a minimum 32-character `SESSION_SECRET` / `NEXTAUTH_SECRET` and fails closed in production.

46. **Edclipse 7.0 Phase 2 — Database Index Coverage, DB-Level Pagination & Query Efficiency Invariant**:
    - **100% Foreign Key Index Coverage**: Every foreign key column in `prisma/schema.prisma` must have a backing B-Tree index (`@@index` or `@@unique`) to prevent full table scans during relational joins, `ON DELETE CASCADE` / `ON DELETE SET NULL` operations, and user deletion flows.
    - **Database-Level Catalog Pagination & Deterministic Ordering**: Course catalog and enrolled-course queries (`getPaginatedUserCourseEntitlements`, `GET /api/courses`) must apply `skip`/`take` pagination in PostgreSQL with deterministic tie-breaker ordering (`ORDER BY "sortOrder" ASC, "id" ASC`), narrow column projections (never loading heavy `Lecture.description` or `Lecture.videoMetadata` blobs in catalog lists), and page-scoped `Enrollment`/`Progress` queries (`courseId: { in: pageCourseIds }`).
    - **Single-Pass Session & User Resolution**: `validateServerSession` loads `include: { user: true }` in a single join, and `requireAuthenticatedUser` reuses that user record without redundant `prisma.user.findUnique` round-trips while preserving `sessionVersion`, revocation, and account status checks.
    - **Transactional Session Creation Lock**: `createServerSession` acquires `SELECT id, "devicePolicy" FROM "User" WHERE id = ${userId} FOR UPDATE` inside a database transaction before revoking prior sessions and inserting the new session.
    - **One-Way Progress Upsert**: `POST /api/progress` enforces the one-way `completed: true` invariant directly inside a single `prisma.progress.upsert` (`update: { ..., ...(isCompletedNow ? { completed: true } : {}) }`) without a pre-read query.
    - **Admin User Payload Sanitization & RBAC Context Reuse**: Admin user endpoints must explicitly project safe fields (excluding `passwordHash`, `mfaSecret`, `mfaPendingSecret`, and `mfaRecoveryCodes`) and reuse a single `UserContext40` across capability evaluations.
    - **Idempotent Online Index Deployment & Invalid-Index Prevention**: `prisma migrate deploy` executes within transactions under `SET lock_timeout = '5s';` and `SET statement_timeout = '30s';`. When zero write-lock online deployment is required on high-traffic databases, operators use `scripts/deploy_phase2_indexes_concurrently.ts` outside a transaction block. This script actively detects and cleans up invalid indexes (`indisvalid = false`) before building, verifies `indisvalid = true` upon completion, and allows subsequent `prisma migrate deploy` to complete cleanly via `CREATE INDEX IF NOT EXISTS`.

47. **Production Rollback Safety & Disaster Recovery Separation Invariant**:
    - **Routine Rollbacks are Strictly Application-Only**: Standard release rollbacks must **only** swap the `edclipse_web` Docker container image (`edclipse-web:rollback-*`) while leaving the live PostgreSQL 16 database untouched.
    - **Prohibition on Destructive Database Restores for Rollbacks**: Executing `restore_db.sh`, `pg_restore --clean`, or `DROP SCHEMA public CASCADE` during a routine rollback is strictly prohibited, as it permanently destroys live financial transactions, orders, wallet ledgers, enrollments, and progress recorded since the backup timestamp.
    - **Catastrophic Disaster Recovery Authorization**: Restoring a historical database dump is reserved exclusively for unrecoverable hardware/storage loss and requires explicit written Founder authorization plus post-restore payment webhook reconciliation.

