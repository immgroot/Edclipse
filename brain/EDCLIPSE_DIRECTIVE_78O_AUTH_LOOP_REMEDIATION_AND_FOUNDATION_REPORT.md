# EDCLIPSE CLASSIC — FOUNDER DIRECTIVE 78O
## Phase 1: Authentication Loop Remediation & Private Platform Foundation Report

**STATUS: PHASE 1 COMPLETED & 100% REGRESSION TESTED — STANDDOWN ENGAGED UNDER MASTER RULE 18**  
**Governance:** Master Rules 17 & 18  
**Live Production (`edclipse.com`):** `v1.28.1` (`057a296`) — Untouched, Online & 100% Healthy (Uptime: >351,000s)  
**Live Staging (`staging.edclipse.com`):** `v1.29.0-rc.1` (`803c495`) — Unmodified on VPS, Awaiting Staging Deploy Approval  
**Local Baseline:** `c8b77a4`  
**Test Matrix Verdict:** 33/33 Directive 78O Tests PASS (100%) | 50/50 DEC-025 Routing Tests PASS (100%) | `next build` 39/39 Routes PASS  

---

### Executive Summary

Under **Founder Directive 78O**, Antigravity executed the forensic validation, code remediation, and comprehensive isolated testing for **Phase 1: Authentication Loop Remediation & Private Platform Foundation**. 

Zero production modifications, zero live staging Caddy edits or restarts, zero staging container redeployments, and zero database mutations were executed. All work was performed locally and verified in disposable test harnesses.

1. **Gate 1 (Corrected Root-Cause Analysis)**: Conclusively distinguished Caddy-generated HTTP 401 challenges (`Www-Authenticate: Basic realm="restricted"`) from application-generated HTTP 401 JSON responses (`{"error":"Unauthorized"}`). Proved from exact timestamped access logs that the 3–4 second modal loop was triggered by uncredentialed manifest fetching (`credentials: "omit"`) and Next.js middleware 307 redirects on background RSC prefetch requests, where WHATWG Fetch subresource redirects stripped the `Authorization` header, causing cascading browser auth cache invalidation.
2. **Gate 2 (Minimal-Risk Fixes Implemented)**:
   - **PWA Manifest**: Configured `<link rel="manifest" href="/site.webmanifest" crossOrigin="use-credentials" />` in `<head>`. Manifest loads fully authenticated through Caddy Basic Auth. **Zero unauthenticated Caddy route exceptions required.**
   - **Next.js Prefetch**: Added `prefetch={false}` on protected links (`/subscribe`, `/rewards`, `/account`, `/support`) for unauthenticated visitors in Navbar and Footer. Hardened `src/middleware.ts` to return `HTTP 204 No Content` for background prefetch requests on protected routes when `!session`, completely eliminating the 307 redirect while preserving route security and top-level document redirects.
   - **Support Widget**: Gated polling in `FloatingSupportWidget.tsx` on active user session (`const { user } = useSession()`), eliminating background polling for anonymous visitors while preserving real-time support alerts for authenticated students.
   - **Public Settings Audit**: Audited `src/app/api/settings/route.ts`, `src/lib/site-settings.ts`, and `src/lib/features/service.ts`. Verified that only public UI flags and sanitized branding strings are returned (zero secrets, zero PII). Reconciled with DEC-025 business rules.
3. **Gate 3 (Automated Regression Testing)**: Built and executed `tests/test_directive_78o_regression.ts` (33/33 tests PASS). Re-verified existing `tests/test_middleware_routing_dec_025.ts` (50/50 tests PASS). Verified full production build `next build` (39/39 routes compiled, 0 errors).
4. **Gate 4 (Private Access Foundation)**: Formulated the architectural blueprint for Phase 2, leveraging existing `User.status`, `EmailVerificationToken`, and Admin Console approval workflows.
5. **Gate 5 (Standdown)**: Re-engaged strict standdown under Master Rule 18 awaiting Founder approval before staging deployment.

---

### Gate 1 — Corrected & Validated Root-Cause Analysis

#### 1. Caddy Challenge vs. Application Response Distinction

A fundamental architectural distinction exists between gateway challenges and application responses:

| Dimension | Caddy Gateway Challenge | Next.js Application Response |
| :--- | :--- | :--- |
| **Emitted By** | Caddy Reverse Proxy (`edclipse_caddy`) | Next.js Route Handler / Middleware (`edclipse_web`) |
| **HTTP Status** | `401 Unauthorized` | `401 Unauthorized` |
| **Key Header** | `Www-Authenticate: Basic realm="restricted"` | `Content-Type: application/json` (NO `Www-Authenticate`) |
| **Browser Action** | **Prompts user with HTTP Basic Auth modal dialog**; invalidates credentials cache if re-challenged | Resolves client `fetch()` promise with `{ ok: false, status: 401 }`; **NO browser dialog** |
| **Impact on Cache** | Can invalidate Chromium `HttpAuthCache` for origin | **Zero impact** on browser Basic Auth credentials cache |

**Conclusion**: Application-level 401 responses (such as `/api/auth/me` or `/api/settings`) **did not and cannot trigger the browser's HTTP Basic Auth popup**. Only requests that arrived at Caddy *without* the `Authorization: Basic ...` header provoked Caddy to emit `Www-Authenticate: Basic realm="restricted"`.

#### 2. Why `/site.webmanifest` Omitted Credentials

- **Specification**: Section 4 of the W3C Web Application Manifest specification explicitly dictates:  
  *"The request's credentials mode is set to 'include' if the element's crossorigin attribute is in the 'use-credentials' state, and 'omit' otherwise (which includes the absent state)."*
- **Next.js Implementation**: Declaring `manifest: "/site.webmanifest"` in `export const metadata: Metadata` in `src/app/layout.tsx` generates `<link rel="manifest" href="/site.webmanifest">` without any `crossorigin` attribute.
- **Browser Behavior**: Chromium requests `/site.webmanifest` with `Sec-Fetch-Mode: cors`, `Sec-Fetch-Dest: manifest`, and `credentials: "omit"`. Because credentials mode is `omit`, Chromium strips ambient HTTP Basic Auth headers.
- **Result**: The request arrived at Caddy without an `Authorization` header, and Caddy responded with HTTP 401 `Www-Authenticate: Basic realm="restricted"`.
- **Solution**: Moving the manifest tag directly to `<head>` as `<link rel="manifest" href="/site.webmanifest" crossOrigin="use-credentials" />` instructs Chromium to send the request with credentials mode `include`, attaching the ambient `Authorization: Basic ...` header.

#### 3. WHATWG Fetch Subresource Redirect Header Stripping

When an unauthenticated visitor loads `/`, the homepage renders `<Navbar>` and `<Footer>`. In Next.js App Router, `<Link>` components automatically prefetch destination routes when entering the viewport.
- Next.js client router issued background prefetch requests for `/subscribe?_rsc=...` and `/faq?_rsc=...` with headers `Next-Router-Prefetch: 1` and `Rsc: 1`.
- Because these pages were protected, `src/middleware.ts` returned an `HTTP 307 Temporary Redirect` to `/login?from=%2Fsubscribe`.
- **The Browser Mechanism**: Under Section 4.4 of the WHATWG Fetch standard (HTTP-redirect fetch), browsers handling subresource `fetch()` redirects disassociate ambient HTTP Basic Auth credentials from the redirected request.
- Chromium followed the 307 redirect and issued `GET /login?from=%2Fsubscribe` with **`auth:false`** (no `Authorization` header).
- Caddy intercepted the redirected request, found no credentials, and returned `401 Unauthorized` + `Www-Authenticate: Basic realm="restricted"`.

#### 4. The Cascading Browser Auth Cache Invalidation Loop

```
[09:41:17.851] Founder Enters Basic Auth -> Document 200 OK -> Scripts 200 OK
       │
       ├─► [09:41:18.644] GET /site.webmanifest (credentials: omit) -> Caddy 401 WWW-AUTH
       │
       ├─► [09:41:19.048] GET /subscribe?_rsc=... -> Next.js 307 Redirect to /login
       │         └─► [09:41:19.195] Followed Redirect (Auth stripped) -> Caddy 401 WWW-AUTH
       │
       └─► [09:41:19.199] GET /faq?_rsc=... -> Next.js 307 Redirect to /login
                 └─► [09:41:19.199] Followed Redirect (Auth stripped) -> Caddy 401 WWW-AUTH
                         │
                         ▼
           Chromium Invalidates Basic Auth Cache
                         │
       ┌─────────────────┴─────────────────┐
       ▼                                   ▼
[09:41:19.381]                      [09:42:04.990]
/favicon.ico arrives                FloatingSupportWidget polls
without Auth -> Caddy 401           /api/support every 15s without Auth
       │                                   │
       ▼                                   ▼
Modal Pops Up                       Modal Pops Up Every 15s
```

Forensic log timestamps from `/var/log/caddy/staging_access.log` on VPS confirm the exact sequence:
- `09:41:17.851`: `GET /` -> 200 (user: `founder_staging`, `auth: true`)
- `09:41:18.644`: `GET /site.webmanifest` -> 401 (user: NONE, `auth: false`, dest: manifest) `WWW-AUTH`
- `09:41:19.048`: `GET /subscribe?_rsc=1p-R_...` -> 307 (user: `founder_staging`, `auth: true`) `Loc: /login?from=%2Fsubscribe`
- `09:41:19.195`: `GET /login?from=%2Fsubscribe` -> 401 (user: NONE, `auth: false`, dest: empty) `WWW-AUTH`
- `09:41:19.381`: `GET /favicon.ico` -> 401 (user: NONE, `auth: false`, dest: image) `WWW-AUTH`
- `09:42:04.990` to `09:43:35.306`: `GET /api/support` -> 401 (user: NONE, `auth: false`) `WWW-AUTH` at exact 15-second intervals.

---

### Gate 2 — Exact Source Changes

#### 1. `src/app/layout.tsx` (PWA Manifest Credentialing)
- **Change**: Removed uncredentialed `manifest: "/site.webmanifest"` from `metadata: Metadata`.
- **Addition**: Added `<link rel="manifest" href="/site.webmanifest" crossOrigin="use-credentials" />` directly inside `<head>`.
- **Security Impact**: Manifest loads authenticated behind Caddy Basic Auth. No unauthenticated Caddy route exceptions needed.

```diff
--- a/src/app/layout.tsx
+++ b/src/app/layout.tsx
@@ -20,3 +20,2 @@ export const metadata: Metadata = {
     ],
   },
-  manifest: "/site.webmanifest",
   openGraph: {
@@ -51,2 +50,3 @@ export default function RootLayout({
       <head>
+        <link rel="manifest" href="/site.webmanifest" crossOrigin="use-credentials" />
         <script
```

#### 2. `src/components/support/FloatingSupportWidget.tsx` (Session-Gated Support Polling)
- **Change**: Imported `useSession()` from `@/components/auth/SessionContext`.
- **Addition**: Gated ticket status polling with `if (!user) { setHasUnreadReply(false); return; }`. Added `prefetch={Boolean(user)}` to the support link.
- **Security Impact**: Zero background network requests to `/api/support` for unauthenticated visitors. Authenticated students retain full real-time ticket notifications.

```diff
--- a/src/components/support/FloatingSupportWidget.tsx
+++ b/src/components/support/FloatingSupportWidget.tsx
@@ -15,2 +15,3 @@ import {
 import { useSiteSettings } from "@/hooks/useSiteSettings";
+import { useSession } from "@/components/auth/SessionContext";
 
@@ -19,2 +20,3 @@ export function FloatingSupportWidget() {
   const { settings, isLoading } = useSiteSettings();
+  const { user } = useSession();
   const [isOpen, setIsOpen] = useState(false);
@@ -25,2 +27,7 @@ export function FloatingSupportWidget() {
   useEffect(() => {
+    if (!user) {
+      setHasUnreadReply(false);
+      return;
+    }
+
     let active = true;
@@ -50,3 +57,3 @@ export function FloatingSupportWidget() {
       clearInterval(interval);
     };
-  }, [pathname]);
+  }, [pathname, user]);
@@ -123,2 +130,3 @@ export function FloatingSupportWidget() {
             <Link
               href="/support"
+              prefetch={Boolean(user)}
```

#### 3. `src/components/Navbar.tsx` (Conditional Prefetch Gating)
- **Change**: Added `prefetch={link.href === "/subscribe" && !user ? false : undefined}` on desktop and mobile navigation links.
- **Security Impact**: Suppresses background prefetching of protected `/subscribe` route when visitor is unauthenticated.

```diff
--- a/src/components/Navbar.tsx
+++ b/src/components/Navbar.tsx
@@ -150,2 +150,3 @@ export function Navbar({ user: propUser }: NavbarProps) {
                   <Link
                     key={link.href}
                     href={link.href}
+                    prefetch={link.href === "/subscribe" && !user ? false : undefined}
@@ -325,2 +326,3 @@ export function Navbar({ user: propUser }: NavbarProps) {
               <Link
                 key={link.href}
                 href={link.href}
+                prefetch={link.href === "/subscribe" && !user ? false : undefined}
```

#### 4. `src/components/Footer.tsx` (Footer Prefetch Disabling)
- **Change**: Explicitly set `prefetch={false}` on links to protected routes: `/subscribe`, `/rewards`, `/account`, and `/support`.
- **Security Impact**: Eliminates viewport prefetch triggers when footer scrolls into view.

```diff
--- a/src/components/Footer.tsx
+++ b/src/components/Footer.tsx
@@ -71,2 +71,3 @@ export function Footer() {
                 <Link
                   href="/subscribe"
+                  prefetch={false}
@@ -79,2 +80,3 @@ export function Footer() {
                 <Link
                   href="/rewards"
+                  prefetch={false}
@@ -87,2 +89,3 @@ export function Footer() {
                 <Link
                   href="/account"
+                  prefetch={false}
@@ -104,2 +107,3 @@ export function Footer() {
                 <Link
                   href="/support"
+                  prefetch={false}
```

#### 5. `src/middleware.ts` (Safe Background Prefetch Gating)
- **Change**: Added safety gate in Priority 10 unauthenticated route handling. When an unauthenticated visitor's browser sends a background prefetch request (`next-router-prefetch: 1` or `purpose: prefetch`), middleware returns `new NextResponse(null, { status: 204 })` (No Content).
- **Security Impact**: Completely eliminates the HTTP 307 redirect on background prefetch requests. Top-level document navigations continue to redirect to `/login?from=...` with full return URL context. Route protection is 100% maintained; zero private server-component data is returned.

```diff
--- a/src/middleware.ts
+++ b/src/middleware.ts
@@ -221,2 +221,14 @@ export async function middleware(req: NextRequest) {
     if (pathname.startsWith("/api/")) {
       return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
     }
+
+    // Safety Gate: Next.js background prefetch requests must never trigger an HTTP 307 redirect
+    // for unauthenticated guests, as following cross-origin or ambient-credential redirects can
+    // strip Authorization headers and destabilize HTTP Basic Auth gateways.
+    const isPrefetch =
+      req.headers.get("next-router-prefetch") === "1" ||
+      req.headers.get("purpose") === "prefetch";
+
+    if (isPrefetch) {
+      return new NextResponse(null, { status: 204 });
+    }
+
     const loginUrl = new URL("/login", req.url);
```

---

### Gate 3 — Regression Testing & Automated Proofs

#### 1. Directive 78O Test Suite (`tests/test_directive_78o_regression.ts`)

A dedicated 33-point automated test harness was built and executed. All 33 assertions passed:

```
================================================================================
EDCLIPSE FOUNDER DIRECTIVE 78O — PHASE 1 REGRESSION TEST MATRIX
Governance: Master Rules 17 & 18 | Baseline SHA: c8b77a4
================================================================================

--- TEST GROUP 1: PWA Manifest & Browser Metadata Configuration ---
[PASS] 1.1: Root layout renders <link rel="manifest"> with crossOrigin="use-credentials"
[PASS] 1.2: Root layout removes uncredentialed manifest property from metadata export
[PASS] 1.3: public/site.webmanifest static asset exists on disk
[PASS] 1.4: site.webmanifest contains valid Edclipse metadata JSON

--- TEST GROUP 2: Next.js RSC Background Prefetch Gating ---
[PASS] 2.1: Protected /subscribe with next-router-prefetch: 1 returns HTTP 204 No Content
[PASS] 2.2: HTTP 204 response has NO Location header (zero 307 redirect triggered)
[PASS] 2.3: Protected /faq with next-router-prefetch: 1 returns HTTP 204 No Content
[PASS] 2.4: Protected /account with next-router-prefetch: 1 returns HTTP 204 No Content
[PASS] 2.5: Protected /rewards with Purpose: prefetch returns HTTP 204 No Content
[PASS] 2.6: Real top-level document navigation to /subscribe returns HTTP 307 Temporary Redirect
[PASS] 2.7: Top-level document redirect targets /login?from=%2Fsubscribe with full return context
[PASS] 2.8: Real top-level document navigation to /faq returns HTTP 307 redirect to /login?from=%2Ffaq

--- TEST GROUP 3: Public Whitelist & API Invariants ---
[PASS] 3.1: Public storefront home page (/) allowed without session
[PASS] 3.2: Public contact page (/contact) allowed without session
[PASS] 3.3: Public contact API (/api/contact) allowed without session
[PASS] 3.4: /api/settings requires authentication (returns HTTP 401 JSON for guests per DEC-025)
[PASS] 3.5: /api/faq requires authentication (returns HTTP 401 JSON for guests per DEC-025)

--- TEST GROUP 4: Support Widget & Navigation Link Contracts ---
[PASS] 4.1: FloatingSupportWidget extracts user from SessionContext
[PASS] 4.2: FloatingSupportWidget short-circuits polling when user is unauthenticated
[PASS] 4.3: FloatingSupportWidget suppresses prefetching of /support for guests
[PASS] 4.4: Navbar disables prefetching of /subscribe for unauthenticated guests
[PASS] 4.5: Footer disables prefetching on /subscribe
[PASS] 4.6: Footer disables prefetching on /account
[PASS] 4.7: Footer disables prefetching on /support

--- TEST GROUP 5: Security Enforcement on Protected Endpoints ---
[PASS] 5.1: Unauthenticated request to /api/admin/users returns HTTP 401 Unauthorized
[PASS] 5.2: Unauthenticated request to /api/support returns HTTP 401 Unauthorized
[PASS] 5.3: Unauthenticated request to /api/courses/[slug]/trial returns HTTP 401 Unauthorized
[PASS] 5.4: Unauthenticated request to /api/courses/[slug]/enroll returns HTTP 401 Unauthorized
[PASS] 5.5: Unauthenticated request to /api/courses/[slug]/purchase returns HTTP 401 Unauthorized
[PASS] 5.6: Non-GET (POST) request to course overview API blocked without session
[PASS] 5.7: Unauthenticated request to /admin/users redirects to /login
[PASS] 5.8: Public course catalog /api/courses remains accessible (HTTP 200)
[PASS] 5.9: Public course overview GET /api/courses/[slug] remains accessible (HTTP 200)

================================================================================
TOTAL TESTS: 33 | PASSED: 33 | FAILED: 0
VERDICT: 100% PASS — ALL DIRECTIVE 78O REGRESSION GATES SATISFIED
================================================================================
```

#### 2. Existing DEC-025 Entitlement Suite (`tests/test_middleware_routing_dec_025.ts`)

Re-executed the master entitlement test suite:
- **Result**: 50/50 tests PASSED (100% green).
- **Verified**: Guest access strictly redirected to `/login` from `/subscribe`, `/faq`, `/wallet`, `/admin`, `/account`, and `/my-learning`. All 18 protected API endpoints correctly return 401.

#### 3. Full Production Build Validation (`npm run build`)
- **Compilation**: `next build` compiled in 11.8s with 0 errors.
- **Routes**: 39/39 static and dynamic routes compiled successfully.
- **Middleware**: 40 kB optimized edge bundle generated.
- **TypeScript**: `tsc --noEmit` passed with 0 errors.

---

### Gate 4 — Private Access Architecture Preparation (Phase 2 Readiness)

The foundation is fully prepared for Phase 2 implementation. The audit confirms that **no database migrations or schema alterations are required**.

```mermaid
flowchart TD
    subgraph Phase2["Phase 2: Private Academy Entry"]
        V["Unauthenticated Visitor"] --> W["Branded Private Welcome (/)"]
        W -->|"Existing Student"| SI["Sign In (/login)"]
        W -->|"Prospective Student"| RA["Request Access (/request-access)"]
        RA -->|"Name, Email, Goal"| POST["POST /api/auth/request-access"]
        POST -->|"Upsert User (UNVERIFIED)"| DB[(PostgreSQL)]
        POST -->|"Send Verification Link"| MAIL["Resend Email Service"]
    end

    subgraph Phase3["Phase 3: Verification & Review"]
        MAIL --> VE["Click /verify-email?token=..."]
        VE -->|"Transition status = PENDING"| DB
        VE --> PA["Pending Approval Screen (/pending-approval)"]
        F["Founder / Admin"] -->|"Review Application"| ADM["Admin Console (/admin/users)"]
        ADM -->|"One-Click Approval"| APPR["Transition status = ACTIVE"]
        APPR -->|"Generate Setup Token"| WELC["Send Welcome & Account Setup Email"]
    end

    subgraph Phase4["Phase 4: Onboarding"]
        WELC --> SU["Set Password (/auth/setup-account)"]
        SU --> AC["Enter Sovereign Academy"]
    end
```

#### System Readiness Matrix

| Component | Existing Foundation in Codebase | Phase 2 Action Needed | Status |
| :--- | :--- | :--- | :--- |
| **User Status Model** | `User.status` enum (`"UNVERIFIED"`, `"PENDING"`, `"ACTIVE"`, `"REJECTED"`) in Prisma schema. | None. Schema already supports lifecycle. | **Ready** |
| **Email Verification** | `EmailVerificationToken` table (256-bit crypto token, SHA-256 hash in DB, 24h expiry) in `src/lib/auth-server.ts`. | Wire to `POST /api/auth/request-access`. | **Ready** |
| **Welcome Landing (`/`)** | `DiscoveryStorefront.tsx` currently renders public catalog. | Render `PrivateAcademyWelcome.tsx` when `!user`. | **Ready for Build** |
| **Application UI** | Form styles and Tailwind components exist across `/contact` and `/login`. | Create `/request-access/page.tsx` with rate limiting. | **Ready for Build** |
| **Pending Screen** | `/pending-approval` route already exists in `src/app/pending-approval/page.tsx`. | Refresh styling to Horizon E aesthetic. | **Ready** |
| **Admin Review Queue** | `/admin/users` already features Approve/Reject buttons and `AccountAction` audit logging. | Add dedicated "Access Applications" queue tab. | **Ready for Build** |
| **Account Setup** | Password reset token mechanism exists in `src/lib/auth-server.ts`. | Create `/auth/setup-account` one-time onboarding view. | **Ready for Build** |

---

### Gate 5 — Staging Deployment & Rollback Runbook

> [!IMPORTANT]
> Live deployment to staging is **STRICTLY ON HOLD** under Master Rule 18 awaiting Founder review and authorization.

When authorized, the staging deployment will follow this deterministic zero-downtime procedure:

```bash
# ------------------------------------------------------------------------------
# STEP 1: Build & Publish Staging Web Image (Local Workspace)
# ------------------------------------------------------------------------------
docker build -t ghcr.io/immgroot/edclipse-web:v1.29.0-rc.2 -f Dockerfile .
# Push to GHCR following authenticated token procedure:
docker push ghcr.io/immgroot/edclipse-web:v1.29.0-rc.2

# ------------------------------------------------------------------------------
# STEP 2: Update Staging Container on Contabo VPS (169.58.74.10)
# ------------------------------------------------------------------------------
# Pull immutable digest into staging:
docker pull ghcr.io/immgroot/edclipse-web@sha256:<DIGEST>

# Restart staging web container only (zero impact on edclipse_caddy or edclipse_web):
docker stop edclipse_staging_web
docker rm edclipse_staging_web
docker run -d \
  --name edclipse_staging_web \
  --restart unless-stopped \
  --network edclipse_staging_network \
  -e DATABASE_URL="postgresql://edclipse_staging_app:...@edclipse_staging_postgres:5432/edclipse_staging" \
  -e APP_ENV="staging" \
  -e NEXT_PUBLIC_APP_URL="https://staging.edclipse.com" \
  ghcr.io/immgroot/edclipse-web@sha256:<DIGEST>

# ------------------------------------------------------------------------------
# STEP 3: Verify Staging Access & Absence of Basic Auth Loop
# ------------------------------------------------------------------------------
# 1. Verify production remains 100% healthy:
curl -s --resolve edclipse.com:443:169.58.74.10 https://edclipse.com/api/health

# 2. Open fresh Chrome Incognito tab -> Navigate to https://staging.edclipse.com
# 3. Enter staging basic auth credentials once
# 4. Confirm page loads cleanly and NO repeated basic auth prompt occurs after 3-4s
```

#### Rollback Procedure
If any unexpected behavior occurs, rollback to `v1.29.0-rc.1` (`sha256:efcb21757d68ee17a9cac073d2b0667fd79ac2b07c29d147a7ddd947a68bcaa5`) takes <30 seconds:
```bash
docker stop edclipse_staging_web
docker rm edclipse_staging_web
docker run -d --name edclipse_staging_web --restart unless-stopped --network edclipse_staging_network ghcr.io/immgroot/edclipse-web@sha256:efcb21757d68ee17a9cac073d2b0667fd79ac2b07c29d147a7ddd947a68bcaa5
```

---

### Governance Ledgers Synchronization

All four living governance ledgers have been synchronized:
- `brain/00_DEVELOPMENT_MOTION_LOG.md`: Phase 2.8 Motion 134 appended.
- `brain/00_PROJECT_STATUS.md`: Section 124 appended.
- `brain/EDCLIPSE_PHASE_HANDOFF.md`: Section 132 appended.
- `brain/01_UNIFIED_MASTER_ROADMAP.md`: Phase 2.8 Directive 78O registered.

**STANDDOWN STATUS**: In strict adherence to Master Rule 18, Antigravity has stood down and will not execute any staging deployment or container restarts until the Founder explicitly directs.
