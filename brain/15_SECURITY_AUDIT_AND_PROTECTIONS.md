# Security Audit & Protections — VAULT LEARN

This document details the security posture, threat mitigation, vulnerability defenses, and audit logging architecture of **VAULT LEARN**.

---

## 1. Threat Matrix & Defenses

| Threat / Attack Vector | Mitigation in VAULT LEARN | Implementation |
| :--- | :--- | :--- |
| **Credential & Account Sharing** | Single active session enforcement via `sessionVersion`. Rotating version on each login or admin force-logout invalidates previous devices immediately. | `src/lib/auth-server.ts` & `src/app/api/auth/login/route.ts` |
| **Unapproved Account Access** | Mandatory `PENDING` state on registration; strict rejection with 403 on login until administrator approves. | `src/app/api/auth/register/route.ts` & `src/middleware.ts` |
| **Raw Media URL Scraping** | Direct Google Drive and upstream media URLs are never sent in client payloads. Media is proxied through server streams. | `src/app/api/video/[lectureId]/route.ts` & `/api/embed/[lectureId]` |
| **Unauthorized Media Streaming** | Every request to `/api/video/[id]`, `/api/embed/[id]`, `/api/attachments/[id]` runs `checkLectureEntitlement()` or `checkAttachmentEntitlement()`. | `src/lib/auth-server.ts` |
| **Path Traversal Attacks** | Local file paths are validated using `getSafeAttachmentPath()` with strict directory boundary enforcement. | `src/lib/storage.ts` & `src/app/api/attachments/[id]/route.ts` |
| **Cross-Site Scripting (XSS) Token Theft** | Session tokens are stored in `HttpOnly`, `SameSite=Lax`, and `Secure` (production) cookies, rendering them inaccessible to malicious client scripts. | `src/lib/auth-server.ts` |
| **CSRF & Top-Level Injection** | `SameSite: "lax"` cookies combined with JSON Content-Type validation and Next.js server actions. | `src/lib/auth-server.ts` |
| **Progress Tampering / Progress Reversal** | One-way completion invariant ensures lectures marked complete can never be reverted to incomplete. | `src/app/api/progress/route.ts` |

---

## 2. Server-Side Entitlement Enforcement Coverage

Every content and media endpoint enforces strict server-side entitlement checks:

| Route | Enforcement Method | Return on Violation |
| :--- | :--- | :--- |
| `/api/courses/[slug]` | `checkCourseEntitlement()` | Masks `videoUrl`, `embedUrl`, and attachments |
| `/api/video/[lectureId]` | `checkLectureEntitlement()` | `403 Forbidden` (`"Course enrollment required"`) |
| `/api/embed/[lectureId]` | `checkLectureEntitlement()` | `403 Forbidden` (`"Course enrollment required"`) |
| `/api/attachments/[id]` | `checkAttachmentEntitlement()`| `403 Forbidden` (`"Course enrollment required"`) |
| `/api/progress` | `checkLectureEntitlement()` | `403 Forbidden` (`"Course enrollment required"`) |
| `/api/notes` (POST) | `checkCourseEntitlement()` | `403 Forbidden` (`"Course enrollment required"`) |
| `/api/bookmarks` (POST) | `checkLectureEntitlement()` | `403 Forbidden` (`"Course enrollment required"`) |

---

## 3. Structured Audit Logging

Sensitive actions are recorded in the `AuditLog` table with user, admin, course, and metadata context:
- `USER_REGISTER`: New registration application
- `USER_APPROVE`: Administrator approval of pending learner
- `USER_SUSPEND` / `USER_REACTIVATE`: Status toggling
- `USER_FORCE_LOGOUT`: Administrator force-logout session invalidation
- `MEMBERSHIP_EXTEND` / `MEMBERSHIP_SET_DATE` / `MEMBERSHIP_EXPIRE`: Membership duration updates
- `COURSE_ENROLL_FREE`: Student self-enrollment using free allowance
- `COURSE_GRANT_ADMIN`: Administrative complimentary access grant
- `COURSE_REVOKE_ADMIN`: Administrative access revocation
- `PAYMENT_RECORD_AND_GRANT`: Verified payment logged and paid course granted
