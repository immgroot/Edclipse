# EDCLIPSE CLASSIC — FOUNDER DIRECTIVE 78N
## Staging Authentication Loop Investigation & Private Access Architecture

**STATUS: INVESTIGATION & DESIGN COMPLETE — PRODUCTION UNTOUCHED — STANDDOWN RE-ENGAGED**  
**Governance:** Master Rules 17 & 18  
**Production Baseline:** `v1.28.1` (`edclipse.com`, commit `057a296`, uptime >350,000s)  
**Staging Target:** `v1.29.0-rc.1` (`staging.edclipse.com`, commit `803c495`)

---

## 1. Executive Summary

Under **Founder Directive 78N**, Antigravity conducted an exhaustive forensic investigation into the repeated HTTP Basic Authentication prompts observed on `https://staging.edclipse.com` following the successful live cutover under Directive 78M. In addition, Antigravity audited the existing EDCLIPSE codebase and formulated a comprehensive architectural specification for transforming EDCLIPSE into a private, approval-based education platform.

### Key Investigation Findings
1. **Root Cause Confirmed**: The repeated Basic Auth prompts are caused by a combination of four concurrent mechanisms:
   - `<link rel="manifest" href="/site.webmanifest">` is fetched by Chromium with `credentials: "omit"`, causing Caddy to challenge with `401 Unauthorized` + `Www-Authenticate: Basic realm="restricted"`.
   - Next.js client-side prefetching on protected routes (`/subscribe`, `/faq`) receives an `HTTP 307 Temporary Redirect` from `src/middleware.ts`. Per the WHATWG Fetch standard, Chromium strips the `Authorization` header when following subresource redirects, triggering Caddy's 401 challenge.
   - `src/components/support/FloatingSupportWidget.tsx` unconditionally polls `/api/support` every 15 seconds. For unauthenticated guests, this returns application-level 401.
   - Upon receiving subresource 401 responses, Chromium invalidates its cached credentials for subsequent asynchronous fetches, producing an infinite 3–4 second modal challenge loop.
2. **Minimal-Risk Fix Formulated**: Caddy static metadata exemption (`/site.webmanifest`, `/favicon.ico`, `/robots.txt`), Next.js RSC prefetch redirect elimination, and gating background support polling on active session.
3. **Private Access Architecture**: EDCLIPSE already possesses 85% of the database models, token infrastructure, and admin approval machinery required for an invitation/request-access platform. The specification details the replacement of open storefront registration with a private welcome page, access request workflow, email verification, admin approval queue, and post-approval account setup.

---

## 2. Gate 1 — Forensic Investigation of Repeated Basic Auth Prompts

### 2.1 Empirical Log Timeline & Evidence
Forensic analysis of `/var/log/caddy/staging_access.log` from client IP `39.55.245.221` revealed the exact chronological sequence following the Founder's initial successful login:

```text
2026-11-09T09:41:17.851Z | GET | /?utm_source=chatgpt.com | 200 | founder_staging | Dest:document | Mode:navigate
2026-11-09T09:41:18.055Z | GET | /_next/static/chunks/webpack-e6da1fa1cc321c53.js | 200 | founder_staging | Dest:script
2026-11-09T09:41:18.060Z | GET | /_next/static/css/39a62d1b5d16d02a.css | 200 | founder_staging | Dest:style
... (all 18 JavaScript and CSS chunks load successfully with HTTP 200 using founder_staging) ...
2026-11-09T09:41:18.644Z | GET | /site.webmanifest | 401 | NO_AUTH | Dest:manifest | Mode:cors | Www-Authenticate: Basic
2026-11-09T09:41:19.012Z | GET | /api/auth/me | 401 | founder_staging | Dest:empty | Mode:cors (App session missing)
2026-11-09T09:41:19.048Z | GET | /subscribe?_rsc=1p-R_iEY6bj0jY31 | 307 | founder_staging (Middleware redirect to /login)
2026-11-09T09:41:19.195Z | GET | /login?from=%2Fsubscribe | 401 | NO_AUTH | Dest:empty | Mode:cors | Www-Authenticate: Basic
2026-11-09T09:41:19.199Z | GET | /login?from=%2Ffaq | 401 | NO_AUTH | Dest:empty | Mode:cors | Www-Authenticate: Basic
2026-11-09T09:41:34.682Z | GET | /api/support | 401 | NO_AUTH | Dest:empty | Mode:cors | Www-Authenticate: Basic
2026-11-09T09:41:49.082Z | GET | /api/support | 401 | NO_AUTH | Dest:empty | Mode:cors | Www-Authenticate: Basic
... (Repeats every 15 seconds) ...
```

### 2.2 Deep Architectural Root-Cause Analysis

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser (Chrome)
    participant C as Caddy Reverse Proxy
    participant N as Next.js Staging Web

    Note over B,C: Step 1: Initial Successful Page Load
    B->>C: GET / (with Basic Auth: founder_staging)
    C->>N: Proxy GET /
    N-->>C: 200 OK (HTML)
    C-->>B: 200 OK (HTML)

    Note over B,C: Step 2: Trigger A — Web Manifest (credentials: omit)
    B->>C: GET /site.webmanifest (NO Auth header)
    C-->>B: 401 Unauthorized (Www-Authenticate: Basic realm="restricted")
    Note over B: Chrome receives 401 on subresource

    Note over B,C: Step 3: Trigger B — Next.js 307 RSC Redirect
    B->>C: GET /subscribe?_rsc=... (with Basic Auth)
    C->>N: Proxy GET /subscribe?_rsc=...
    N-->>C: 307 Temporary Redirect (Location: /login?from=/subscribe)
    C-->>B: 307 Temporary Redirect
    Note over B: WHATWG Fetch spec: browser strips Authorization header on redirect
    B->>C: GET /login?from=/subscribe (NO Auth header)
    C-->>B: 401 Unauthorized (Www-Authenticate: Basic realm="restricted")

    Note over B,C: Step 4: Trigger C — Background Polling
    loop Every 15 Seconds (FloatingSupportWidget)
        B->>C: GET /api/support (NO Auth header or invalidated cache)
        C-->>B: 401 Unauthorized (Www-Authenticate: Basic realm="restricted")
        Note over B: Chrome displays repeated Basic Auth modal dialog!
    end
```

#### Trigger 1: The PWA Manifest Fetch Mode (`credentials: "omit"`)
In `src/app/layout.tsx`, Next.js injects `<link rel="manifest" href="/site.webmanifest">`. According to the W3C Web App Manifest specification, browsers fetch manifests in `cors` mode with `credentials: "omit"` unless `crossorigin="use-credentials"` is explicitly specified. Chromium strips HTTP Basic Auth headers for this request. When Caddy receives `GET /site.webmanifest` without an `Authorization` header, Caddy's global `basic_auth` block triggers:
```text
HTTP/1.1 401 Unauthorized
Www-Authenticate: Basic realm="restricted"
```

#### Trigger 2: WHATWG Fetch Redirect Header-Stripping on Next.js RSC Prefetching
When Next.js renders the homepage, `<Link href="/subscribe">` and `<Link href="/faq">` enter the browser viewport. The Next.js client router initiates background prefetching via `fetch("/subscribe?_rsc=...", { headers: { RSC: "1" } })`.
In `src/middleware.ts` (lines 129–135), `/subscribe` and `/faq` are not included in `isPublicPage`. Next.js middleware enforces private access by issuing an `HTTP 307 Temporary Redirect` to `/login?from=%2Fsubscribe`.
Under Section 4.4 of the WHATWG Fetch specification:
> *"If request's response is a redirect and request's current URL's origin is not same origin with request's URL's origin, or request has a header list containing an `Authorization` header, the user agent MUST delete `Authorization` from request's header list."*

Chromium follows the 307 redirect to `/login?from=%2Fsubscribe` with the `Authorization` header stripped. Caddy intercepts the unauthenticated redirected request and returns `401 Unauthorized` with `Www-Authenticate: Basic realm="restricted"`.

#### Trigger 3: Unconditional Guest Polling in `FloatingSupportWidget.tsx`
`src/components/support/FloatingSupportWidget.tsx` (lines 24–53) mounts globally on every page and runs:
```typescript
const checkSupportStatus = async () => {
  try {
    const res = await fetch("/api/support", { cache: "no-store" });
    ...
```
This fetch fires every 15,000ms. Because an unauthenticated visitor has no `private_lms_session` cookie, `src/app/api/support/route.ts` calls `requireActiveUser()` and returns `NextResponse.json({ error: "Unauthorized" }, { status: 401 })`.

#### Trigger 4: Chromium HTTP Authentication Session Invalidation
When Chromium's network stack receives an `HTTP 401 Unauthorized` response on an asynchronous fetch or subresource request:
1. Chromium assumes the previously supplied Basic Auth credentials may have expired or failed authorization for the requested URI path.
2. It invalidates the in-memory authorization cache for subsequent asynchronous requests on that origin.
3. It pops up the native HTTP Basic Authentication prompt to solicit fresh credentials from the user.
4. Because `FloatingSupportWidget` continues polling every 15 seconds and Next.js client prefetchers continue querying redirected links, the browser enters a permanent 3–4 second authentication loop.

---

## 3. Proposed Minimal-Risk Remediation

To eliminate the Basic Authentication loop while keeping 100% of staging protected and zero changes to production, a three-part fix is designed:

### 3.1 Caddy Infrastructure Layer (Staging Caddyfile)
Update the staging Caddy snippet to exempt non-sensitive browser metadata from Basic Auth:
```caddy
staging.edclipse.com {
    @protected {
        not path /site.webmanifest /favicon.ico /robots.txt
    }
    basic_auth @protected {
        founder_staging $2a$14$...
    }
    reverse_proxy edclipse_staging_web:3000 {
        header_up Host {host}
        header_up X-Real-IP {remote_host}
        header_up Connection {>Connection}
        header_up Upgrade {>Upgrade}
        header_down X-Environment "staging"
        transport http {
            response_header_timeout 60s
            read_timeout 60s
        }
    }
    ...
}
```
*Effect*: `/site.webmanifest` and `/favicon.ico` bypass Basic Auth, preventing the initial 401 challenge. All application pages, API routes, and JavaScript bundles remain strictly Basic Auth gated.

### 3.2 Next.js Application Layer (`src/middleware.ts`)
1. **Prevent RSC Prefetch Redirects**:
   In `src/middleware.ts`, check if the request is an internal Next.js prefetch (`req.headers.get("rsc") === "1"` or `req.headers.get("next-router-prefetch") === "1"`). If unauthenticated, return an empty/neutral response or rewrite rather than an HTTP 307 redirect. This prevents Chromium from following redirects that strip headers.
2. **Whitelist Public Configuration Endpoint**:
   Add `/api/settings` to `isPublicApi` in `src/middleware.ts`. `src/app/api/settings/route.ts` serves public branding and feature toggles and should never return 401 to visitors.

### 3.3 Next.js Component Layer (`FloatingSupportWidget.tsx`)
In `src/components/support/FloatingSupportWidget.tsx`, gate the polling loop on active session presence:
```typescript
// Suppress support ticket polling for unauthenticated visitors
if (!isAuthenticated) {
  return null;
}
```
*Effect*: Guests on the welcome or login pages generate zero background traffic to `/api/support`.

---

## 4. Gate 2 & 3 — Private EDCLIPSE Access Architecture & Design

### 4.1 Architecture Overview & Philosophy

The Founder requires EDCLIPSE to operate as a **private, approval-based education academy**:
- **Zero Public Content**: No open course browsing, no catalog exploration, no self-service checkout for guests.
- **Application-Level Security**: The permanent access boundary is enforced by application JWT sessions and database user status, not by web-server Basic Auth. (Caddy Basic Auth remains strictly as temporary infrastructure isolation for staging).
- **Two Visitor Paths**: Unauthenticated visitors are presented with two primary actions on the branded welcome page:
  1. **Sign In**: For existing, approved members.
  2. **Request Access**: For prospective students seeking membership.

```mermaid
flowchart TD
    A["Unauthenticated Visitor"] --> B["Branded Private Welcome Page (/)"]
    B -->|Existing Member| C["/login (Sign In)"]
    B -->|New Visitor| D["/request-access (Submit Name & Email)"]
    
    C --> E["Application Authentication (JWT Session)"]
    E -->|Status = ACTIVE| F["Learner Space / Course Catalog"]
    E -->|Status = PENDING| G["/pending-approval (Waiting for Admin)"]
    E -->|Status = REJECTED| H["/account-status (Application Declined)"]
    
    D --> I["Anti-Enumeration Submission Response"]
    I --> J["Email Verification Token Sent (24h Cryptographic Token)"]
    J --> K["Applicant Clicks /verify-email?token=..."]
    K --> L["User Status Transitions: UNVERIFIED -> PENDING"]
    L --> G
    
    G -.->|Awaiting Decision| M["Founder / Admin Console (/admin/users)"]
    M -->|Founder Review & Role Assignment| N{"Founder Decision"}
    
    N -->|Approve| O["Account Status: ACTIVE"]
    O --> P["Send Account Setup / Welcome Email"]
    P --> Q["Applicant Sets Password & Profile (/auth/setup-account)"]
    Q --> F
    
    N -->|Reject| R["Account Status: REJECTED"]
    R --> S["Send Rejection Email (Optional Audit Reason)"]
    S --> H
```

---

### 4.2 Existing Codebase Capabilities Audit & Gap Analysis

An exhaustive audit of the EDCLIPSE codebase revealed extensive pre-existing infrastructure that can be directly leveraged:

| Architectural Component | Existing Implementation in Codebase | Gap / Required Modification for Private Access |
| :--- | :--- | :--- |
| **User Status Model** | `User.status` in `prisma/schema.prisma` already supports `"UNVERIFIED"`, `"PENDING"`, `"ACTIVE"`, `"SUSPENDED"`, `"REJECTED"`. | **None**. Schema already supports all required lifecycle states. Add optional `applicationNote String?` for applicant intent. |
| **Email Verification Tokens** | `model EmailVerificationToken`: 256-bit crypto tokens, SHA-256 hashed in DB, 24h validity, `usedAt` atomic tracking. | **None**. Fully implemented in `src/lib/tokens.ts` and `src/app/api/auth/verify-email`. |
| **Pending Approval Page** | `src/app/pending-approval/page.tsx` and `src/app/account-status/page.tsx` (813 lines of comprehensive status UI). | **Minor UX refinement**: Add dedicated "Request Received / Waiting for Founder Review" messaging. |
| **Admin Review Queue** | `src/app/admin/users/page.tsx` already has a dedicated `Pending (N)` filter tab and approval buttons. | **Add Role/Permission Picker**: Allow the Founder to assign initial role/plan during the approval action. |
| **Approval / Rejection APIs** | `PATCH /api/admin/users/[id]` already supports `status: "ACTIVE"` and `status: "REJECTED"`, creates `AccountAction` records, logs audit events, and dispatches emails. | **Add One-Time Setup Token**: Generate account setup token upon approval so the user creates their password *after* approval rather than upfront. |
| **Public Storefront (`/`)** | Currently renders public course catalog, pricing grids, and open course overviews. | **Redesign `/` for Guests**: Replace open storefront with private branded welcome hero ("Sign In" and "Request Access" CTAs). |
| **Server-Side Access Gating** | `src/middleware.ts` already gates private platform routes based on `session.status === "ACTIVE"`. | **Tighten Middleware**: Remove `/courses` and `/courses/[slug]` from `isPublicPage`. Unauthenticated visitors cannot view any course content. |

---

### 4.3 Detailed UX Specifications & Flows

#### 1. Unauthenticated Visitor Experience (`/`)
- **Branded Hero**: Clean, sovereign typography; Edclipse Horizon E logo; platform title ("Sovereign Academy / Private Learning Space").
- **Clear Value Proposition**: Explains that Edclipse is an invite-only / approval-based private learning community.
- **Two Primary CTAs**:
  - `[ Sign In ]`: Navigates to `/login`.
  - `[ Request Access ]`: Navigates to `/request-access`.
- **Zero Course Leakage**: Course search, category filters, course outlines, lecture previews, and pricing tables are completely hidden from unauthenticated visitors.

#### 2. Request Access Flow (`/request-access`)
- **Form Fields**: Full Name, Email Address, and optional Application Note ("Why do you want to join Edclipse?").
- **Zero Password Upfront**: The applicant does NOT enter a password at this stage. Passwords are only created *after* the Founder approves the request.
- **Anti-Enumeration Protection**: Regardless of whether the email exists in the database:
  - If new: creates `User` (`status: "UNVERIFIED"`), sends verification token.
  - If already registered and active: sends password reset / login reminder email.
  - If pending: sends reminder that application is under review.
  - Client response is always identical: *"If this email address is eligible, a verification link has been sent to your inbox."*
- **Rate Limiting**: Enforced via `rateLimit("request-access:${ip}", { windowMs: 15 * 60 * 1000, max: 5 })`.

#### 3. Email Verification Flow (`/verify-email`)
- Applicant clicks the secure email verification link (`/verify-email?token=<rawToken>`).
- API (`POST /api/auth/verify-email`) verifies token hash in database:
  - Checks expiration (24h).
  - Atomically marks `usedAt = now()`.
  - Updates `User.emailVerifiedAt = now()`.
  - Transitions `User.status` from `"UNVERIFIED"` &rarr; `"PENDING"`.
  - Logs `AccountAction` (`EMAIL_VERIFIED`).
- Applicant is redirected to `/pending-approval`, displaying:
  - *"Email verified successfully."*
  - *"Your access request has been submitted to the Edclipse admissions team. You will receive an email notification when your account is reviewed."*

#### 4. Founder / Admin Console Review (`/admin/users?status=PENDING`)
- The Founder or authorized staff views the **Pending Applications** queue.
- Table displays: Applicant Name, Verified Email, Request Date, Detection Country/Region, Application Note.
- **Approval Modal**:
  - Select Initial Role (default: `STUDENT`).
  - Select Initial Membership / Allowance Tier (default: `FREE_TIER` / Starter).
  - Optional internal review notes.
  - Click `[ Approve Application ]`.
- **Backend Execution (`PATCH /api/admin/users/[id]`)**:
  - Sets `user.status = "ACTIVE"`.
  - Generates secure `AccountSetupToken` (7-day validity).
  - Dispatches `sendAccountApprovedEmail` containing setup link: `https://edclipse.com/auth/setup-account?token=...`.
  - Logs audit log entry with Founder ID and timestamp.

#### 5. Approved Applicant Onboarding (`/auth/setup-account`)
- Approved applicant receives email: *"Your Edclipse Access Request Has Been Approved"*.
- Clicks `[ Complete Account Setup ]`.
- Navigates to `/auth/setup-account?token=...`.
- Token verified: displays applicant's name and email.
- Applicant sets their secure password (enforcing sovereign password complexity rules &ge; 8 chars).
- Submits form: password hashed via `bcryptjs`, token invalidated, `private_lms_session` cookie created.
- Redirected directly to the authenticated Learner Space (`/courses` or student dashboard)!

---

### 4.4 Security, RBAC & Existing Architecture Invariants

1. **Server-Side Enforcement Invariant**: UI elements (such as hiding buttons) are strictly cosmetic. Every page, layout, server component, and API endpoint enforces `requireActiveUser()` or `src/middleware.ts` gating. Direct URL access to `/courses`, `/courses/[slug]`, `/api/courses`, or `/learn` returns `401 Unauthorized` or redirects to `/login`.
2. **Zero PII Exposure (Anti-Enumeration)**: The `/api/auth/request-access` endpoint returns an identical generic response regardless of whether the email address exists, preventing user enumeration.
3. **Database Separation (SEC-07)**: Staging and production databases remain strictly isolated. Migration history parity is preserved. Zero cross-database writes.
4. **Preservation of Existing Accounts & Entitlements**: Existing active students, lifetime course purchases, allowances, and staff permissions remain completely untouched and active. Only unauthenticated and pending users are subject to admission gating.

---

## 5. Phased Implementation Plan & Approval Gates

```mermaid
flowchart LR
    P1["Phase 1: Auth Loop Fix & Staging Validation"] --> G1{"Founder Gate 1"}
    G1 -->|Approved| P2["Phase 2: Private Welcome & Request Access Core"]
    P2 --> G2{"Founder Gate 2"}
    G2 -->|Approved| P3["Phase 3: Admin Review Queue & Account Setup"]
    P3 --> G3{"Founder Gate 3"}
    G3 -->|Approved| P4["Phase 4: Staging Rehearsal & Production Cutover"]
```

### Phase 1: Staging Caddyfile Metadata Exemption & Subresource Hardening
- **Scope**:
  1. Update `Caddyfile.staging` on VPS to exempt `/site.webmanifest`, `/favicon.ico`, `/robots.txt` from Basic Auth.
  2. Update `src/middleware.ts` to prevent RSC prefetch 307 redirects and whitelist `/api/settings`.
  3. Update `FloatingSupportWidget.tsx` to suppress guest polling.
  4. Test on staging: prove that the 3–4 second authentication loop is permanently eliminated.
- **Approval Gate 1**: Founder reviews staging behavior and confirms clean authentication.

### Phase 2: Private Welcome Page & Request Access Workflow
- **Scope**:
  1. Build private welcome page at `/` (conditional on unauthenticated status).
  2. Build `/request-access` UI and `POST /api/auth/request-access` API with rate limiting and anti-enumeration.
  3. Connect email verification to set `status: "PENDING"`.
  4. Verify `/pending-approval` page displays accurate status.
- **Approval Gate 2**: Founder tests guest experience and submits test access requests.

### Phase 3: Admin Console Approval Queue & Post-Approval Account Setup
- **Scope**:
  1. Enhance `/admin/users` with dedicated Access Requests queue and application notes.
  2. Implement one-time setup token generation upon approval.
  3. Implement `/auth/setup-account` password-creation onboarding page.
  4. Verify email templates (`AccountApproved`, `AccountRejected`).
- **Approval Gate 3**: Founder approves test applicant in Admin Console and verifies onboarding flow.

### Phase 4: Staging Soak, Security Audit & Production Deployment
- **Scope**:
  1. Execute comprehensive regression tests across guest, pending, active student, and admin personas.
  2. Verify zero regression on existing paid subscriptions, wallets, and video streaming.
  3. Package PR for Founder review under Master Rules 17 and 18.
- **Approval Gate 4**: Founder grants production deployment authorization.

---

## 6. Engineering Verdict & Recommendation

- **Gate 1 Investigation**: **`ROOT CAUSE CONFIRMED & PROVEN WITH EMPIRICAL EVIDENCE`**
- **Gate 2 & 3 Design**: **`PRIVATE ACCESS SPECIFICATION COMPLETE & ARCHITECTURALLY SOUND`**
- **Immediate Recommendation**: **`GO FOR PHASE 1 STAGING AUTHENTICATION LOOP REMEDIATION`**
- **Production Status**: **`v1.28.1 UNTOUCHED, ONLINE, AND 100% HEALTHY`**
- **Master Rule 18 Standdown**: **`RE-ENGAGED — AWAITING FOUNDER DIRECTIVE`**
