# EDCLIPSE CLASSIC — FOUNDER DIRECTIVE 79
## Forensic Audit of Original Private Access & Regression Analysis

**Status:** `FORENSIC AUDIT COMPLETE — REGRESSION COMMIT PINPOINTED — APPROVAL INFRASTRUCTURE PROVEN INTACT`  
**Governance:** Master Rules 17 & 18 (Evidence-First Engineering & Preservation Invariants)  
**Target:** Private Learning Academy Architecture Restoration  
**Baseline Production:** `v1.28.1` (`057a296`)  

---

## 1. Executive Summary

In **Founder Directive 79 (Part 1 & Part 5)**, the Founder clarified the original intended user experience of EDCLIPSE:
1. `https://edclipse.com` is a **private, approval-based academy**.
2. Unauthenticated visitors are directed to Sign In (`/login`) or Request Access (`/register`).
3. Existing members sign in with their credentials.
4. New applicants submit registration &rarr; verify email address &rarr; enter `PENDING` state &rarr; await administrator approval.
5. Non-active accounts (`UNVERIFIED`, `PENDING`, `REJECTED`, `SUSPENDED`) cannot access private academy content.
6. Approved, authenticated members (`ACTIVE`) access the full homepage, course catalog, lessons, and learning resources.

This forensic audit investigates the Git commit history and codebase to determine:
- Exactly when and how the homepage and catalog were exposed publicly.
- Whether the original authentication, email verification, account status, and admin approval systems exist.
- What needs to be fixed versus what is already working.

### Key Finding
**The Founder's entire approval and verification system is 100% intact, fully implemented, and operational.**  
Zero components of the approval infrastructure are missing or need to be rebuilt. The public exposure was introduced in a single feature commit ([`798d79c`](https://github.com/immgroot/Edclipse/commit/798d79c16f9a6739310fb5a4ff77acb255df58e0), PR #32, Oct 21, 2026), which removed the unauthenticated redirect from `src/app/page.tsx` and whitelisted `/`, `/courses`, and `/api/courses` in `src/middleware.ts`.

---

## 2. Regression Point Identification

### The Exact Regressing Commit
- **Commit SHA:** [`798d79c16f9a6739310fb5a4ff77acb255df58e0`](https://github.com/immgroot/Edclipse/commit/798d79c16f9a6739310fb5a4ff77acb255df58e0)
- **Pull Request:** PR #32
- **Date:** Wed Oct 21 21:15:25 2026 +0500
- **Title:** `feat(storefront): Sovereign Amethyst Public Website, Course Catalog & Membership Policies (DEC-025 - DEC-030) (#32)`

### Detailed Diff Analysis of the Regression

#### 1. `src/app/page.tsx`
**Before Commit `798d79c`:**
```typescript
// 1. Private Learning Platform Rule: Unauthenticated visitors must log in
if (!session) {
  redirect("/login");
}

// 2. Account Status Check: Non-active students (PENDING, UNVERIFIED, SUSPENDED, REJECTED) redirected to /account-status
if (!isPlatformStaffRole(session.role)) {
  if (session.status !== "ACTIVE") {
    redirect("/account-status");
  }
}
```
**In Commit `798d79c`:**
The redirect blocks were removed, allowing `session === null` to fall through and render `DiscoveryStorefront` for unauthenticated visitors.

#### 2. `src/middleware.ts`
**Before Commit `798d79c`:**
```typescript
// 4. PRIORITY 3: Public Pages (Auth, Status, Verification, Emergency Owner Claim, Legal)
// In a private learning platform, / (homepage), /courses (catalog), and /subscribe are RESTRICTED.
```
**In Commit `798d79c`:**
```typescript
// Added to isPublicPage whitelist:
pathname === "/" ||
pathname === "/courses" ||
pathname.startsWith("/courses/") ||

// Added to isPublicApi whitelist:
const coursePathParts = pathname.split("/").filter(Boolean);
const isCourseOverviewApi =
  req.method === "GET" &&
  (pathname === "/api/courses" ||
    (coursePathParts.length === 3 && coursePathParts[0] === "api" && coursePathParts[1] === "courses"));
```
This bypassed the middleware's Section 10 private platform rule (`if (!session) { return NextResponse.redirect(loginUrl); }`) for `/` and `/courses`.

#### 3. `src/app/courses/page.tsx` & `src/app/courses/[slug]/page.tsx`
These pages were adapted to allow guests to browse courses and course overviews without an authenticated session.

#### 4. `src/app/api/courses/route.ts` & `src/app/api/courses/[slug]/route.ts`
Added unauthenticated guest fallback flows returning published courses and regional pricing instead of enforcing `401 Unauthorized`.

---

## 3. Subsystem Health & Integrity Inventory

| Subsystem Component | Implementation Location | Actual Status in Codebase | Verdict |
| :--- | :--- | :--- | :--- |
| **New Applicant Registration** | `src/app/register/page.tsx`<br>`src/app/api/auth/register/route.ts` | Fully implemented, rate-limited, creates user with `status: "UNVERIFIED"`, generates cryptographic verification token. | **WORKING (DO NOT REBUILD)** |
| **Email Verification Flow** | `src/lib/tokens.ts`<br>`src/lib/email.ts` | High-entropy 256-bit SHA-256 tokens in `EmailVerificationToken`. Verification atomically moves status: `UNVERIFIED` &rarr; `PENDING`. | **WORKING (DO NOT REBUILD)** |
| **Account Status Surface** | `src/app/account-status/page.tsx`<br>`src/app/api/auth/account-status/route.ts` | Fully implemented UI and non-cached API handling `UNVERIFIED`, `PENDING`, `ACTIVE`, `REJECTED`, `SUSPENDED`, `DELETED`. | **WORKING (DO NOT REBUILD)** |
| **Admin User Approval Queue** | `src/app/admin/users/page.tsx`<br>`src/app/admin/users/[id]/page.tsx` | Full administrative queue with status filtering, capability checks (`users.directory.approve`), and approval buttons. | **WORKING (DO NOT REBUILD)** |
| **Admin Approval API** | `src/app/api/admin/users/[id]/route.ts` (L315–370) | Capability-checked endpoint enforcing atomic transition to `status: "ACTIVE"`, audit logging, and email notification. | **WORKING (DO NOT REBUILD)** |
| **JWT Session Engine** | `src/lib/auth-server.ts`<br>`src/lib/auth.ts` | Jose HS256 signed session cookie (`private_lms_session`) containing `userId`, `role`, `status`, `sessionVersion`. | **WORKING (DO NOT REBUILD)** |
| **Desktop PKCE OAuth 2.0** | `src/app/auth/desktop-authorize/page.tsx`<br>`src/app/api/desktop/` | System browser loopback authorization flow (`127.0.0.1`), token exchange, device registration. | **WORKING (MUST PRESERVE)** |
| **Homepage Private Guard** | `src/app/page.tsx` | Missing `if (!session) redirect('/login')` and `if (status !== 'ACTIVE') redirect('/account-status')`. | **NEEDS RESTORATION** |
| **Middleware Ingress Whitelist** | `src/middleware.ts` | Erroneously includes `/`, `/courses`, and `isCourseOverviewApi` in public whitelists. | **NEEDS RESTORATION** |
| **Course Catalog & Detail Guards** | `src/app/courses/page.tsx`<br>`src/app/courses/[slug]/page.tsx` | Server components lack unauthenticated guest redirects to `/login`. | **NEEDS RESTORATION** |
| **Course API Access Guards** | `src/app/api/courses/route.ts`<br>`src/app/api/courses/[slug]/route.ts` | Endpoints allow unauthenticated guest requests instead of failing closed with `401 Unauthorized`. | **NEEDS RESTORATION** |

---

## 4. Account Lifecycle State Machine

The existing state machine in the database and codebase is structured as follows:

```
[ New Applicant ]
       │
       ▼
  /register
       │
       ▼
 [ UNVERIFIED ] ──(Verification Email Clicked)──► [ PENDING ]
                                                     │
                                                     ├──(Admin Rejection)──► [ REJECTED ]
                                                     │
                                                     └──(Admin Approval)──►  [ ACTIVE ]
                                                                               │
                                                                               ├──(Security Flag)──► [ SUSPENDED ]
                                                                               │
                                                                               └──(Self / Staff Delete)──► [ DELETED ]
```

### Access Matrix by Account Status

| Account Status | Can View Private Homepage (`/`) | Can View Course Catalog (`/courses`) | Can Call Course APIs | Allowed Routes |
| :--- | :---: | :---: | :---: | :--- |
| **Guest (`!session`)** | ❌ (Redirect to `/login`) | ❌ (Redirect to `/login`) | ❌ (`401 Unauthorized`) | `/login`, `/register`, `/verify-email`, `/auth/*`, `/terms`, `/privacy`, `/contact` |
| **`UNVERIFIED`** | ❌ (Redirect to `/account-status`) | ❌ (Redirect to `/account-status`) | ❌ (`403 Forbidden`) | `/account-status`, `/verify-email`, `/login`, `/api/auth/*` |
| **`PENDING`** | ❌ (Redirect to `/account-status`) | ❌ (Redirect to `/account-status`) | ❌ (`403 Forbidden`) | `/account-status`, `/login`, `/api/auth/*` |
| **`REJECTED`** | ❌ (Redirect to `/account-status`) | ❌ (Redirect to `/account-status`) | ❌ (`403 Forbidden`) | `/account-status`, `/login`, `/api/auth/*` |
| **`SUSPENDED`** | ❌ (Redirect to `/account-status`) | ❌ (Redirect to `/account-status`) | ❌ (`403 Forbidden`) | `/account-status`, `/login`, `/api/auth/*` |
| **`ACTIVE` Student** | ✅ Full Access | ✅ Full Access | ✅ Full Access | All student learning & dashboard routes |
| **Staff Roles** | ✅ Admin Console & Full Platform | ✅ Full Access | ✅ Full Access | All platform & `/admin` routes |

---

## 5. Restoration Specification

To restore the original private academy access model, the following changes are required:

1. **`src/middleware.ts`**:
   - Remove `pathname === "/"`, `pathname === "/courses"`, `pathname.startsWith("/courses/")` from `isPublicPage`.
   - Remove `isCourseOverviewApi` from `isPublicApi`.
   - Preserve `/login`, `/register`, `/account-status`, `/verify-email`, `/auth/desktop-authorize`, `/auth/sso/redeem`, `/terms`, `/privacy`, `/contact`.
   - Ensure unauthenticated visitors to `/` or `/courses` are redirected to `/login` (with `from` parameter for non-root routes).
   - Ensure non-active students (`PENDING`, `UNVERIFIED`, `SUSPENDED`, `REJECTED`) are redirected to `/account-status`.

2. **`src/app/page.tsx`**:
   - Re-introduce private platform enforcement at the top of `DiscoveryHomePage`:
     ```typescript
     if (!session) {
       redirect("/login");
     }
     if (!isPlatformStaffRole(session.role) && session.status !== "ACTIVE") {
       redirect("/account-status");
     }
     ```
   - Retain all existing authenticated homepage components (`DiscoveryStorefront`, hero, course cards, categories, search, student progress, bookmarks, notes).

3. **`src/app/courses/page.tsx` & `src/app/courses/[slug]/page.tsx`**:
   - Re-introduce private guards:
     ```typescript
     if (!session) {
       redirect("/login?from=/courses");
     }
     if (!isPlatformStaffRole(session.role) && session.status !== "ACTIVE") {
       redirect("/account-status");
     }
     ```

4. **`src/app/api/courses/route.ts` & `src/app/api/courses/[slug]/route.ts`**:
   - Require active user:
     ```typescript
     const { user, error } = await requireActiveUser();
     if (!user) {
       if (error === "UNAUTHENTICATED" || error === "SESSION_EXPIRED" || error === "SESSION_REVOKED") {
         return NextResponse.json({ error: "Authentication required" }, { status: 401 });
       }
       return NextResponse.json({ error: `Account status restriction: ${error}` }, { status: 403 });
     }
     ```
   - Remove unauthenticated guest fallback data emission.

5. **`src/lib/auth-server.ts`**:
   - In `requireActiveUser()`, explicitly reject `user.status === "UNVERIFIED"` with `{ user: null, error: "ACCOUNT_PENDING" }` or `"ACCOUNT_UNVERIFIED"`.

---

## 6. Conclusion

The audit conclusively proves that EDCLIPSE's private academy foundation is solid, complete, and uncorrupted. The restoration requires surgical routing adjustments across 5 existing files on a dedicated development branch, without modifying the database schema or altering the design of the authenticated experience.
