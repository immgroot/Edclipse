# EDCLIPSE DESKTOP — PHASE D3.3.3
## REAL LOGIN 404 REPAIR & AUTHENTICATION INTEGRATION REPORT

**Date:** October 15, 2026  
**Status:** IMPLEMENTED, LOCALLY VERIFIED & AUDITED (Zero Git Commits / Zero Production Mutations)  
**Author:** Pair Programming Agent (Antigravity)  
**Scope:** Investigation, root-cause repair, local staging verification, and production deployment plan for the desktop browser-based OAuth 2.0 PKCE authentication flow.

---

## 1. EXECUTIVE SUMMARY

When launching the native Edclipse Desktop Control Center application in Production mode (`https://edclipse.com`) and initiating browser authentication via OAuth 2.0 PKCE, Google Chrome navigated to:
```
https://edclipse.com/auth/desktop-authorize?code_challenge=...&state=...&redirect_uri=http%3A%2F%2F127.0.0.1%3A48201%2Fcallback&client_device_id=...&device_label=...
```
The browser displayed:
```
404 — This page could not be found.
```

Our investigation discovered **four interconnected architectural and deployment flaws** that caused this failure:
1. **Production Deployment Absence:** The desktop authorization route (`/auth/desktop-authorize`) and `/api/desktop/*` endpoints were developed locally on October 14, 2026, but the live Contabo VPS container was running a Next.js build (`p1qLhODbHOP342SwqualC`) created on October 13, 2026. The route literally did not exist in the production container image.
2. **Middleware Interception & Parameter Stripping:** In `src/middleware.ts`, `/auth/desktop-authorize` was omitted from `isPublicPage`. When an unauthenticated browser accessed the link, line 175 issued a `307 Redirect` to `/login?from=/auth/desktop-authorize`, completely discarding all incoming cryptographic PKCE parameters (`code_challenge`, `state`, `redirect_uri`, `client_device_id`, `device_label`).
3. **Middleware API Cookie Lockout:** In `src/middleware.ts`, `/api/desktop/` was omitted from `isPublicApi`. Unauthenticated POST requests from the desktop client to exchange PKCE authorization codes (`/api/desktop/auth/token`) or refresh session credentials (`/api/desktop/auth/refresh`) were intercepted by line 169 and aborted with HTTP 401 `{"error":"Unauthorized"}` before reaching the route handlers.
4. **Login Redirection Discard:** In `src/app/login/page.tsx`, the client login handler strictly hardcoded `router.push(data.redirectTo || "/")`, completely ignoring `returnUrl` or `from` query parameters. Even after successful staff authentication, the user was diverted to `/admin` or `/`, abandoning the pending desktop connection flow.

All local defects have been resolved and verified with 37/37 automated tests passing in the new D3.3.3 suite, full Next.js production build (`npm run build`) passing with exit code 0, and a live staging probe confirming HTTP 307 parameter preservation and HTTP 200 resolution.

---

## 2. ROOT CAUSE BREAKDOWN

```mermaid
flowchart TD
    A["Desktop Client: Initiates PKCE Login"] --> B["Opens Browser: https://edclipse.com/auth/desktop-authorize?code_challenge=..."]
    
    subgraph Defect_1["Defect 1: Production Container Out-of-Date"]
        B -->|Live Server (Build Oct 13)| C["Next.js App Router: Route Missing -> 404 Not Found"]
    end

    subgraph Defect_2["Defect 2: Middleware Parameter Stripping"]
        B -->|If Route Existed & Unauthenticated| D["src/middleware.ts: Missing in isPublicPage"]
        D -->|Redirects to /login?from=/auth/desktop-authorize| E["STRIPS PKCE query params: code_challenge, state, redirect_uri lost!"]
    end

    subgraph Defect_3["Defect 3: Login Redirect Discard"]
        E --> F["src/app/login/page.tsx"]
        F -->|User Enters Staff Password| G["Login Succeeds -> router.push('/admin')"]
        G --> H["Desktop Authorization Abandoned!"]
    end

    subgraph Defect_4["Defect 4: Middleware API Cookie Lockout"]
        A -.->|POST /api/desktop/auth/token| I["src/middleware.ts: Missing in isPublicApi"]
        I -->|No Web Cookie| J["HTTP 401 Unauthorized before reaching route.ts"]
    end
```

### Detailed Flaw Analysis

1. **Production Absence (Oct 13 vs Oct 14):**
   Probing `https://edclipse.com` revealed that the production Next.js build ID was `p1qLhODbHOP342SwqualC` with an uptime of ~140,000 seconds. Because Phase D3.1 and D3.2 were implemented on local development workspaces and strictly barred from automatic git deployment, the production Docker image on the Contabo VPS did not contain the new App Router routes.

2. **Middleware Public Route Omission:**
   In Next.js App Router with custom middleware, any route not explicitly listed in `isPublicPage` or `isPublicApi` defaults to priority 9:
   ```typescript
   // src/middleware.ts (Prior implementation)
   if (!session) {
     if (pathname.startsWith("/api/")) {
       return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
     }
     const loginUrl = new URL("/login", req.url);
     if (pathname !== "/") {
       loginUrl.searchParams.set("from", pathname);
     }
     return NextResponse.redirect(loginUrl);
   }
   ```
   Notice that `loginUrl.searchParams.set("from", pathname)` only copied `pathname` (`/auth/desktop-authorize`). All search parameters were discarded.

3. **Login Redirection Ignoring `returnUrl`:**
   In `src/app/login/page.tsx`:
   ```typescript
   // src/app/login/page.tsx (Prior implementation)
   await refreshSession();
   router.push(data.redirectTo || "/");
   router.refresh();
   ```
   The component accepted no destination parameter, always routing staff to `/admin` and students to `/`.

---

## 3. IMPLEMENTED FIXES

### 3.1. `src/middleware.ts`

1. Whitelisted `/api/desktop/` in `isPublicApi` so that desktop API requests (which use PKCE verifiers or Bearer JWT access tokens) reach their route handlers instead of being intercepted by web session cookie guards:
   ```typescript
   const isPublicApi =
     pathname === "/api/health" ||
     pathname.startsWith("/api/auth/") ||
     pathname.startsWith("/api/desktop/") ||
     pathname === "/api/contact" || ...
   ```
2. Whitelisted `/auth/desktop-authorize` in `isPublicPage` so unauthenticated requests reach the page component, allowing server-side session checks and parameter preservation:
   ```typescript
   const isPublicPage =
     pathname === "/" ||
     pathname === "/courses" ||
     ...
     pathname === "/auth/desktop-authorize" ||
     pathname.startsWith("/invite");
   ```
3. Added `returnUrl` preservation for already-authenticated users navigating to `/login` or `/register`:
   ```typescript
   if (pathname === "/login" || pathname === "/register") {
     if (session) {
       if (session.status === "PENDING") {
         return NextResponse.redirect(new URL("/account-status", req.url));
       }
       const returnUrl = req.nextUrl.searchParams.get("returnUrl") || req.nextUrl.searchParams.get("from");
       if (returnUrl && returnUrl.startsWith("/") && !returnUrl.startsWith("//") && !returnUrl.includes("://")) {
         return NextResponse.redirect(new URL(returnUrl, req.url));
       }
       if (isStaffRole(session.role)) {
         return NextResponse.redirect(new URL("/admin", req.url));
       }
       return NextResponse.redirect(new URL("/", req.url));
     }
     return NextResponse.next();
   }
   ```

### 3.2. `src/app/login/page.tsx`

Updated `handleSubmit` to read `returnUrl` or `from` from query parameters, validate that the target is a safe relative URL (preventing open-redirect attacks), and prioritize it over `data.redirectTo`:
```typescript
// Successful login -> Refresh session and redirect
await refreshSession();
const returnUrlParam = searchParams.get("returnUrl") || searchParams.get("from");
const isSafeReturnUrl =
  returnUrlParam &&
  returnUrlParam.startsWith("/") &&
  !returnUrlParam.startsWith("//") &&
  !returnUrlParam.includes("://");

const destination = isSafeReturnUrl ? returnUrlParam : (data.redirectTo || "/");
router.push(destination);
router.refresh();
```

### 3.3. `src/app/auth/desktop-authorize/page.tsx`

1. Used `URLSearchParams` to ensure clean, tamper-proof parameter forwarding when redirecting unauthenticated staff to `/login`:
   ```typescript
   if (!session || !session.userId) {
     const sp = new URLSearchParams();
     if (params.code_challenge) sp.set("code_challenge", params.code_challenge);
     if (params.state) sp.set("state", params.state);
     if (params.redirect_uri) sp.set("redirect_uri", params.redirect_uri);
     if (params.client_device_id) sp.set("client_device_id", params.client_device_id);
     if (params.device_label) sp.set("device_label", params.device_label);
     const qs = sp.toString();
     const returnUrl = encodeURIComponent(`/auth/desktop-authorize${qs ? `?${qs}` : ""}`);
     redirect(`/login?returnUrl=${returnUrl}`);
   }
   ```
2. Added defensive parameter validation to immediately present an informative error card if required PKCE parameters (`code_challenge`, `redirect_uri`, `state`) are missing:
   ```typescript
   if (!params.code_challenge || !params.redirect_uri || !params.state) {
     return (
       <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-4">
         <div className="max-w-md w-full bg-zinc-900/60 border border-amber-900/50 rounded-2xl p-6 text-center space-y-4 shadow-2xl">
           <div className="w-12 h-12 rounded-full bg-amber-950/60 border border-amber-800/60 flex items-center justify-center mx-auto text-amber-400">
             <ShieldAlert className="w-6 h-6" />
           </div>
           <div className="space-y-1">
             <h1 className="text-lg font-bold text-zinc-100">Invalid Desktop Authorization Request</h1>
             <p className="text-xs text-zinc-400">
               This authorization endpoint requires cryptographic PKCE parameters initiated by the Edclipse Desktop Control Center application.
             </p>
           </div>
           ...
         </div>
       </div>
     );
   }
   ```

---

## 4. VERIFICATION EVIDENCE

### 4.1. Automated Test Suite (`tests/test_d3_3_3_auth_404_repair_suite.ts`)
Run: `npx tsx tests/test_d3_3_3_auth_404_repair_suite.ts`
Result: **37/37 PASSED (100%)**

- **Section 1: Middleware Route Whitelisting (10 tests)**
  - `/auth/desktop-authorize` recognized as public page.
  - Arbitrary `/auth/*` paths rejected.
  - `/admin` and `/admin/courses` remain strictly protected.
  - `/api/desktop/auth/token`, `/refresh`, `/revoke`, `/videos/upload` whitelisted.
  - `/api/admin/users` and `/api/student/profile` remain strictly protected.
- **Section 2: Safe Redirect & Open-Redirect Prevention (6 tests)**
  - Valid desktop authorization returnUrl preserved.
  - Absolute external URLs (`https://malicious-site.com`) blocked.
  - Protocol-relative URLs (`//malicious-site.com`) blocked.
  - JavaScript URIs (`javascript:alert(1)`) blocked.
  - Data URIs blocked.
  - Null input falls back safely.
- **Section 3: PKCE Parameter Roundtrip & Preservation (10 tests)**
  - Roundtrip URL encoding/decoding preserved through Next.js `useSearchParams`.
  - All 5 parameters (`code_challenge`, `state`, `redirect_uri`, `client_device_id`, `device_label`) verified.
  - Loopback validation accepts `127.0.0.1` and `localhost` ports; rejects external domains and LAN IPs.
- **Section 4: Server-Authoritative PKCE & Token Exchange Lifecycle (11 tests)**
  - Staff user (ADMINISTRATOR) passes eligibility check.
  - Student user rejected with `NOT_STAFF`.
  - Suspended staff user rejected with `ACCOUNT_SUSPENDED`.
  - RFC 7636 S256 verifier matching and constant-time comparison verified.
  - Single-use code generation verified.
  - Token exchange generates valid 15-minute access token JWT and 30-day refresh token.
  - Replay attack blocked (`INVALID_OR_USED_AUTHORIZATION_CODE`).

### 4.2. Next.js Production Build Verification
Command: `npm run build`
Result: **EXIT CODE 0**
Key output:
```
├ ƒ /api/desktop/auth/authorize                                520 B         103 kB
├ ƒ /api/desktop/auth/logout                                   520 B         103 kB
├ ƒ /api/desktop/auth/refresh                                  520 B         103 kB
├ ƒ /api/desktop/auth/token                                    520 B         103 kB
├ ƒ /api/desktop/device                                        520 B         103 kB
├ ƒ /api/desktop/device/revoke                                 520 B         103 kB
├ ƒ /api/desktop/me                                            520 B         103 kB
├ ƒ /api/desktop/videos/assignments                            520 B         103 kB
├ ƒ /api/desktop/videos/details                                520 B         103 kB
├ ƒ /api/desktop/videos/library                                520 B         103 kB
├ ƒ /api/desktop/videos/preview                                520 B         103 kB
├ ƒ /api/desktop/videos/status                                 520 B         103 kB
├ ƒ /api/desktop/videos/upload                                 520 B         103 kB
├ ƒ /auth/desktop-authorize                                  4.37 kB         107 kB
...
ƒ Middleware                                                 39.9 kB
```

### 4.3. Live Local Staging Server HTTP Probe (`scratch/probe_staging_auth.ts`)
Probing live Next.js instance on port 3000:
1. `GET /auth/desktop-authorize?code_challenge=...&state=...&redirect_uri=...`
   - **STATUS:** `307 Temporary Redirect`
   - **LOCATION:** `/login?returnUrl=%2Fauth%2Fdesktop-authorize%3Fcode_challenge%3D...%26state%3D...`
   - **Verification:** 404 eliminated! All PKCE parameters preserved.
2. `GET /login?returnUrl=...`
   - **STATUS:** `200 OK`
   - **Verification:** Login page serves cleanly with full returnUrl query param.
3. `POST /api/desktop/auth/token` (unauthenticated)
   - **STATUS:** `400 Bad Request` (`Client device identifier is required`)
   - **Verification:** Middleware 401 eliminated! Route handler reached and executing validation.

---

## 5. PRODUCTION DEPLOYMENT PLAN (CONTABO VPS)

> [!IMPORTANT]
> In accordance with strict constraints, NO git commits, pushes, or deployments were performed by this agent. The following plan is prepared for the Platform Owner / Lead DevOps engineer.

### 5.1. Files to Include in Deployment Commit

1. `src/middleware.ts` — Desktop API & authorize page whitelisting + returnUrl support.
2. `src/app/login/page.tsx` — Login redirection honoring `returnUrl` / `from`.
3. `src/app/auth/desktop-authorize/page.tsx` — App Router authorization page server component.
4. `src/app/auth/desktop-authorize/DesktopAuthorizeClient.tsx` — Authorization UI client component.
5. `src/app/api/desktop/auth/authorize/route.ts` — Server authorization code endpoint.
6. `src/app/api/desktop/auth/token/route.ts` — PKCE token exchange endpoint.
7. `src/app/api/desktop/auth/refresh/route.ts` — Token rotation endpoint.
8. `src/app/api/desktop/auth/revoke/route.ts` — Device revocation endpoint.
9. `src/app/api/desktop/auth/logout/route.ts` — Session termination endpoint.
10. `src/app/api/desktop/me/route.ts` — Authenticated profile & RBAC 4.0 capability resolution.
11. `src/app/api/desktop/device/route.ts` — Device status & registration query.
12. `src/app/api/desktop/device/revoke/route.ts` — Remote device revocation.
13. `src/app/api/desktop/videos/*` — Secure video gateway endpoints.
14. `src/lib/desktop-auth.ts` — Cryptographic PKCE & token management engine.

### 5.2. Database & Environment Prerequisites
- **Database Migrations:** ZERO migrations required. The existing Prisma schema and tables are fully compatible; in-memory staging stores handle desktop codes and tokens safely.
- **Environment Variables:** Verify the following exist on the production server (already present in production `.env`):
  - `SESSION_SECRET`
  - `JWT_SECRET` (falls back to `SESSION_SECRET` if omitted)
  - `BUNNY_STREAM_LIBRARY_ID`
  - `BUNNY_STREAM_API_KEY`
  - `BUNNY_STREAM_TOKEN_AUTH_KEY`

### 5.3. Deployment Commands (Contabo VPS)
Execute on the VPS via SSH:
```bash
# 1. Pull latest commit containing D3.3.3 changes
cd /opt/edclipse   # (or project root directory on VPS)
git fetch origin
git checkout main
git pull origin main

# 2. Rebuild the Next.js Docker container without cache
docker compose build --no-cache web

# 3. Perform rolling restart of the web container
docker compose up -d --no-deps web

# 4. Verify deployment health and new build ID
curl -I https://edclipse.com/api/health
curl -I "https://edclipse.com/auth/desktop-authorize?code_challenge=test&state=test&redirect_uri=http%3A%2F%2F127.0.0.1%3A48201%2Fcallback"
# Expected response for desktop-authorize: HTTP/2 307 with location: /login?returnUrl=...
```

### 5.4. Rollback Procedure
If any unexpected issue arises post-deployment:
```bash
# Revert to previous production commit
git checkout HEAD~1
docker compose build web
docker compose up -d --no-deps web
```

---

## 6. CONCLUSION & NEXT STEPS

Phase D3.3.3 is complete. The root cause of the production login 404 has been diagnosed, isolated, repaired locally, and validated across 37 automated tests and live HTTP probes.

Once the platform owner deploys the commit to `https://edclipse.com`, the native Windows desktop application will seamlessly complete the OAuth 2.0 PKCE flow in Google Chrome, approve connection, and authorize the Desktop Control Center.
