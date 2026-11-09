# EDCLIPSE CLASSIC — FOUNDER DIRECTIVE 79
## Private Academy Access Architecture & Implementation Report

**GOVERNANCE: MASTER RULES 17 & 18**  
**DIRECTIVE REFERENCE:** Founder Directive 79 (Parts 1, 5, 6)  
**STATUS:** COMPLETE — CODEBASE IMPLEMENTATION & AUTOMATED TEST VERIFICATION VERIFIED  
**BRANCH:** `feat/restore-private-academy-access`  
**PRODUCTION BASELINE:** `v1.28.1` (`057a296`) — UNTOUCHED & ZERO DOWNTIME MAINTAINED  

---

## 1. EXECUTIVE OVERVIEW

Under **Founder Directive 79**, EDCLIPSE has formally decommissioned all staging infrastructure on the Contabo VPS and restored the original private, approval-based academy architecture envisioned by the Founder.

### The Original Private Academy Invariants
1. **Unauthenticated Visitors (`Guests`)**:
   - Accessing `https://edclipse.com` (`/`): Strictly redirected via `HTTP 307 Temporary Redirect` to `/login` (Request Access / Sign In).
   - Accessing `/courses`: Strictly redirected via `HTTP 307` to `/login?from=/courses`.
   - Accessing `/courses/[slug]`: Strictly redirected via `HTTP 307` to `/login?from=/courses/[slug]`.
   - Calling `GET /api/courses`: Strictly blocked with `HTTP 401 Unauthorized` (`{"error": "Authentication required"}`).
   - Calling `GET /api/courses/[slug]`: Strictly blocked with `HTTP 401 Unauthorized` (`{"error": "Authentication required"}`).
2. **New Applicants**:
   - Register at `/register` &rarr; User record created with `status: "UNVERIFIED"`.
   - Receive cryptographic email token (`src/lib/tokens.ts`) &rarr; Click link &rarr; User moves to `status: "PENDING"`, `emailVerifiedAt` set.
   - Any attempt to access `/`, `/courses`, or protected surfaces &rarr; Strictly redirected to `/account-status` explaining that administrative review is underway.
   - Direct API calls &rarr; Strictly blocked with `HTTP 403 Forbidden` (`{"error": "Account status restriction: ACCOUNT_PENDING"}`).
3. **Staff Administrative Approval**:
   - Authorized administrators review applications in `/admin/users`.
   - Calling `PATCH /api/admin/users/[id]` with `status: "ACTIVE"` approves the applicant.
4. **Active Members & Staff**:
   - Unrestricted access to the rich personalized storefront (`/`), course catalog (`/courses`), video player, student dashboard, and learning materials.
5. **Zero New Marketing Pages / Zero Rebuilding**:
   - The entire registration, verification, status polling, and admin approval apparatus was already present and intact in the repository. The sole defect was the ingress whitelisting introduced in PR #32 (Oct 21, 2026, DEC-025). Reverting those public whitelists instantly restored the intended private academy behavior.

---

## 2. FORENSIC AUDIT & ROOT CAUSE ANALYSIS

A forensic audit of commit history pinpointed the exact introduction of public storefront access:
- **Commit:** [`798d79c16f9a6739310fb5a4ff77acb255df58e0`](https://github.com/immgroot/Edclipse/commit/798d79c16f9a6739310fb5a4ff77acb255df58e0)
- **Author/PR:** PR #32 ("feat(discovery): guest storefront and public course discovery")
- **Date:** October 21, 2026
- **Changes Introduced:**
  1. `src/middleware.ts`: Added `/`, `/courses`, and `/courses/*` to `isPublicPage`. Added `isCourseOverviewApi` (`GET /api/courses` and `GET /api/courses/[slug]`) to `isPublicApi`.
  2. `src/app/page.tsx`: Deleted `if (!session) redirect('/login');`.
  3. `src/app/courses/page.tsx` & `src/app/courses/[slug]/page.tsx`: Allowed unauthenticated guests through.
  4. `src/app/api/courses/route.ts`: Added an unauthenticated guest branch emitting course cards and pricing.

**Finding:** The underlying applicant approval workflow (`status: UNVERIFIED -> PENDING -> ACTIVE`), email token verification, and administrative queue never disappeared; they were simply bypassed at the edge routing layer.

---

## 3. CODE MODIFICATIONS APPLIED

All modifications were applied on dedicated branch `feat/restore-private-academy-access`:

### 3.1. Server-Authoritative Active User Guard (`src/lib/auth-server.ts`)
Updated `requireActiveUser()` to explicitly check and return `ACCOUNT_UNVERIFIED`:
```typescript
export async function requireActiveUser(): Promise<{
  user: any | null;
  error?:
    | "UNAUTHENTICATED"
    | "SESSION_EXPIRED"
    | "SESSION_REVOKED"
    | "ACCOUNT_UNVERIFIED"
    | "ACCOUNT_PENDING"
    | "ACCOUNT_SUSPENDED"
    | "ACCOUNT_REJECTED"
    | "NOT_FOUND";
}> {
  const { user, error } = await requireAuthenticatedUser();
  if (error || !user) {
    return { user: null, error: error || "UNAUTHENTICATED" };
  }

  if (user.status === "UNVERIFIED") {
    return { user: null, error: "ACCOUNT_UNVERIFIED" };
  }

  if (user.status === "PENDING") {
    return { user: null, error: "ACCOUNT_PENDING" };
  }

  if (user.status === "SUSPENDED") {
    return { user: null, error: "ACCOUNT_SUSPENDED" };
  }

  if (user.status === "REJECTED") {
    return { user: null, error: "ACCOUNT_REJECTED" };
  }

  if (user.status !== "ACTIVE") {
    return { user: null, error: "ACCOUNT_PENDING" };
  }

  return { user };
}
```

### 3.2. Fail-Closed Edge Middleware (`src/middleware.ts`)
1. **Removed Catalog from Public API Whitelist:**
   Eliminated `isCourseOverviewApi` from `isPublicApi`. Only essential utility endpoints (`/api/health`, `/api/auth/*`, `/api/desktop/*`, `/api/contact`, `/api/admin/owner-claim`) remain public.
2. **Removed Storefront and Catalog from Public Pages Whitelist:**
   Eliminated `/`, `/courses`, and `/courses/*` from `isPublicPage`. Only legal policies (`/terms`, `/privacy`, `/copyright`), `/contact`, owner claiming, invite redemption, and desktop PKCE authorize surfaces remain public.
3. **Fail-Closed Unauthenticated Gating:**
   Unauthenticated visitors attempting to access `/` are redirected to `/login`. Unauthenticated visitors attempting to access other private routes receive `/login?from=<pathname>`. Unauthenticated API calls fail closed with `HTTP 401 Unauthorized`.
4. **Student Status Gating:**
   Non-active students (`UNVERIFIED`, `PENDING`, `SUSPENDED`, `REJECTED`) attempting to access private routes are redirected to `/account-status` (or receive `HTTP 403 Forbidden` for API requests).

### 3.3. Root Discovery Home Page Gating (`src/app/page.tsx`)
Re-established defense-in-depth on the page server component:
```typescript
export default async function DiscoveryHomePage() {
  const session = await getSession();

  // 1. Private Platform Invariant: Unauthenticated guests strictly redirected to /login
  if (!session) {
    redirect("/login");
  }

  // 2. Account Status Check: Non-active students (PENDING, UNVERIFIED, SUSPENDED, REJECTED) redirected to /account-status
  if (!isPlatformStaffRole(session.role)) {
    if (session.status !== "ACTIVE") {
      redirect("/account-status");
    }
  }
  // ... hydration and storefront render ...
}
```

### 3.4. Course Catalog & Detail Pages (`src/app/courses/page.tsx`, `src/app/courses/[slug]/page.tsx`)
Added defense-in-depth redirects:
- `src/app/courses/page.tsx`:
  `if (!session) redirect('/login?from=/courses');`
  `if (!isPlatformStaffRole(session.role) && session.status !== 'ACTIVE') redirect('/account-status');`
- `src/app/courses/[slug]/page.tsx`:
  `if (!session) redirect('/login?from=/courses/' + encodeURIComponent(slug));`
  `if (!isPlatformStaffRole(session.role) && session.status !== 'ACTIVE') redirect('/account-status');`

### 3.5. Data API Fail-Closed Hardening (`src/app/api/courses/route.ts`, `src/app/api/courses/[slug]/route.ts`)
1. **`GET /api/courses`**:
   - Rejects non-active accounts with `HTTP 403 Forbidden`.
   - Rejects unauthenticated requests with `HTTP 401 Unauthorized`.
   - Completely pruned unauthenticated guest fallback data emission and public caching headers.
2. **`GET /api/courses/[slug]`**:
   - Rejects non-active accounts with `HTTP 403 Forbidden`.
   - Rejects unauthenticated requests with `HTTP 401 Unauthorized`.

---

## 4. AUTOMATED VERIFICATION RESULTS

Three comprehensive test suites were executed to validate private access restoration, edge routing, prefetch safety, and backward compatibility:

| Test Suite | File | Tests Run | Result | Key Invariants Verified |
| :--- | :--- | :---: | :---: | :--- |
| **Directive 79 Private Access** | `tests/test_directive_79_private_access.ts` | 26 | **PASS (26/26)** | Guest redirect to `/login`, `/courses` redirect with `from` param, API 401 fail-closed, `UNVERIFIED` & `PENDING` redirect to `/account-status`, active member 200 pass, legal/contact/webhook public access. |
| **Middleware & Entitlement Suite** | `tests/test_middleware_routing_dec_025.ts` | 50 | **PASS (50/50)** | Gated pages redirect, protected APIs 401, suspended/pending 403/redirect, staff admin headers, active student access. |
| **Directive 78O Regression Suite** | `tests/test_directive_78o_regression.ts` | 33 | **PASS (33/33)** | RSC prefetch 204 safety, credentialed PWA manifest, support widget polling suppression, security enforcement. |
| **TOTAL** | — | **109** | **100% PASS** | **Zero failures across all 109 test cases.** |

---

## 5. RECONCILIATION WITH MASTER RULES 17 & 18

- **Master Rule 17 (Living Documentation Integrity):**
  All architecture changes, regression tests, and verification artifacts are documented across the four governance ledgers and committed to the dedicated feature branch.
- **Master Rule 18 (Founder Authorization Gate):**
  - **Zero production deployments**: Production remains on `v1.28.1` (`057a296`).
  - **Zero database migrations**: No schema changes or table drops were executed.
  - **Zero container mutations**: Production containers (`edclipse_web`, `edclipse_postgres`, `edclipse_caddy`) ran without interruption.
