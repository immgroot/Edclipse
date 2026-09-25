# Security Audit — EDCLIPSE (formerly VAULT LEARN)
**Date**: September 2026  
**Auditor**: Antigravity Core Security & Engineering  
**Scope**: Full application inspection across authentication, authorization, session management, media streaming, admin privileges, input validation, and database operations.

---

## 1. Executive Summary

The platform has established solid foundations for private, authenticated learning:
- Server-side single active session enforcement via `sessionVersion`.
- Decoupled platform membership and individual course enrollments.
- HTTP-only JWT cookies with `HS256` signing via `jose`.
- Dual video streaming architecture (Google Drive Cloud Preview + Authenticated HTML5 range streaming).
- Parameterized database access through Prisma ORM.

However, prior to this phase, critical security, synchronization, and lifecycle gaps existed:
- Lack of verified email addresses during registration (vulnerable to disposable / unverified accounts).
- Inconsistent entitlement checks across `/api/courses`, `/api/auth/me`, and `/api/admin/users/[id]`.
- Irreversible rejected account state preventing re-approval by administrators.
- Lack of structured action logging and accountability reasons for admin suspensions/rejections.
- Absence of application-side rate limiting on authentication and sensitive mutation endpoints.
- Vulnerability to screen capture / video scraping without forensic watermarking.
- Missing CSP and security response headers.

---

## 2. Detailed Audit Matrix

### 2.1 EXISTING Security Controls (Solid & Retained)
1. **Single Concurrent Session (`sessionVersion`)**:
   - `User.sessionVersion` increments on login (`/api/auth/login`) or manual admin force-logout.
   - Evaluated on every protected request in `requireAuthenticatedUser()`.
   - Successfully invalidates previous devices when a new device logs in.
2. **Parameterized Database Operations**:
   - Prisma ORM is used throughout all API endpoints; zero unparameterized raw SQL concatenation found.
3. **HTTP-only Cookies**:
   - Session cookie `private_lms_session` configured with `httpOnly: true`, `sameSite: "lax"`, and conditional `secure: true` in production.
4. **Permanent Progress Completion**:
   - Lecture progress preserves `completed: true` invariant to prevent accidental progress reduction.
5. **Masked Course Content URLs**:
   - Unenrolled students calling `/api/courses/[slug]` receive `videoUrl: null` and scrubbed attachment endpoints.

---

### 2.2 MISSING Security Controls (Identified for Implementation)
1. **Email Verification**:
   - Previously, anyone could enter any arbitrary email address at `/register` and enter the `PENDING` queue.
   - **Fix**: Require real email verification with cryptographically secure, single-use, expiring verification tokens (`EmailVerificationToken`).
2. **Application Rate Limiting**:
   - `/api/auth/login`, `/api/auth/register`, verification resends, and admin mutations had no rate limiting.
   - **Fix**: Implement an in-memory/sliding-window rate limiter tailored for Vercel/Node.js deployments.
3. **Security Response Headers & Content Security Policy (CSP)**:
   - Next.js default headers did not set `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, or `Permissions-Policy`.
   - **Fix**: Configure strict security headers while whitelisting Google Drive preview frame embedding and media domains.
4. **Structured Action Reasons & Audit Logging**:
   - Admins could reject or suspend accounts without providing reasons or creating an immutable trace.
   - **Fix**: Add `AccountAction` model and require reasons for suspensions, rejections, and revocations.
5. **Dynamic Video Watermarking**:
   - Videos streamed without learner-specific identification, making screen captures untraceable.
   - **Fix**: Implement a dynamic, low-opacity, periodically repositioned watermark displaying partially masked email and student ID.
6. **Administrator MFA Capability**:
   - Administrators only authenticated with password or passcode.
   - **Fix**: Implement MFA infrastructure (TOTP secret, status, verification abstraction).

---

### 2.3 WEAK Areas (Strengthened)
1. **Course Entitlement Inconsistency**:
   - `/api/courses` filtered by published courses, `/api/auth/me` counted all active enrollments without checking expiry date, and `/admin/users/[id]` displayed raw enrollment records without computed progress or expiry status.
   - **Fix**: Centralize course entitlement in `getUserCourseEntitlements()` and `authorizeCourseAccess()`.
2. **Delayed Session Invalidation on Client**:
   - If an admin suspended or logged out a user while their tab remained open, the client only discovered this on manual navigation or network reload.
   - **Fix**: Introduce a background `SessionMonitor` that polls `/api/auth/session-status` on focus/navigation and every 45-60s, redirecting immediately with safe reason codes.
3. **Password Policy**:
   - Passwords lacked a uniform length rule (frontend checked 6 chars, backend checked 8 chars).
   - **Fix**: Standardize on minimum 8 characters across all client and server validators.

---

### 2.4 DUPLICATED Code (Consolidated)
1. **Entitlement Calculations**:
   - Course access checks were reimplemented in `/api/courses/[slug]`, `/api/video/[lectureId]`, and `/api/embed/[lectureId]`.
   - **Fix**: Consolidate into `authorizeCourseAccess()` and `authorizeLessonAccess()` in `src/lib/auth-server.ts`.
2. **Progress Calculations**:
   - Lecture completion math was duplicated between student course views and admin progress reports.
   - **Fix**: Unify progress math (`completedLectures / totalPublishedLectures * 100`).

---

### 2.5 BROKEN Functionality (Resolved)
1. **Rejection State Terminality**:
   - When an admin rejected a user (`status: "REJECTED"`), the UI offered no clean path to re-approve the learner, and re-approval did not properly establish default membership.
   - **Fix**: Support `REJECTED -> ACTIVE` with proper membership initialization, reason logging, and clear student login error message.
2. **Student Progress Vertical Sprawl**:
   - `/admin/progress` rendered giant vertical cards for every student and every course (unusable at 100+ students).
   - **Fix**: Redesign to a compact, searchable, paginated data table with drawer/modal drill-downs.
