# EDCLIPSE DESKTOP — PHASE D3.3.4
## OFFICIAL RELEASE MANIFEST & DEPENDENCY AUDIT

**Target Environment:** Production (`https://edclipse.com`) & Native Windows Desktop  
**Release Tag / Candidate:** `v7.0-desktop-d3.3.4-rc1`  
**Base Production Commit:** `60df7e0b60bddf327d9f9c030609bc5bc4922c71`  
**Date:** October 15, 2026  

---

## 1. RELEASE SCOPE & INCLUSION CRITERIA

The D3.3.4 release candidate encompasses the minimal, complete set of tested changes required to enable:
1. Native Windows Desktop Control Center connectivity to `https://edclipse.com`.
2. Secure staff authentication via default system browser using RFC 7636 OAuth 2.0 PKCE.
3. Single-use code exchange, device registration, and rotating refresh tokens.
4. Server-authoritative RBAC 4.0 capability enforcement (`content.curriculum.video.browse`, `content.curriculum.video.upload`).
5. Real-time Bunny Stream Video Library browser, metadata inspection, and signed embed preview.
6. Hardened native Tauri/Rust reqwest HTTP bridge with strict destination allowlisting.

All unrelated features (D3.4 experimental modules, unapproved UI changes, scratch scripts) are strictly excluded.

---

## 2. PRODUCTION BACKEND FILES TO RELEASE

### 2.1. Routing & Middleware
- `src/middleware.ts` — Whitelists `/api/desktop/` and `/auth/desktop-authorize`; preserves `returnUrl` during staff login redirects.
- `src/app/login/page.tsx` — Enforces open-redirect prevention and redirects authenticated staff to validated `returnUrl`.
- `src/app/auth/desktop-authorize/page.tsx` — Server component rendering staff authorization gate; validates PKCE params and eligibility.
- `src/app/auth/desktop-authorize/DesktopAuthorizeClient.tsx` — Client UI component presenting approval form and device details.

### 2.2. Desktop Authentication & Device Trust Endpoints
- `src/app/api/desktop/auth/authorize/route.ts` — Generates single-use, 120s PKCE authorization codes for authenticated staff.
- `src/app/api/desktop/auth/token/route.ts` — Exchanges PKCE code + verifier for 15m Access JWT and rotating Refresh Token.
- `src/app/api/desktop/auth/refresh/route.ts` — Rotates session tokens and verifies device active status.
- `src/app/api/desktop/auth/revoke/route.ts` — Revokes active desktop session.
- `src/app/api/desktop/auth/logout/route.ts` — Graceful session termination and device trust revocation.
- `src/app/api/desktop/me/route.ts` — Returns staff identity, device status, and RBAC 4.0 capability map.
- `src/app/api/desktop/device/route.ts` — Queries registered device metadata.
- `src/app/api/desktop/device/revoke/route.ts` — Remote device killswitch.

### 2.3. Desktop Video Gateway Endpoints
- `src/app/api/desktop/videos/library/route.ts` — Browses Bunny Stream library with pagination and search; enforces `content.curriculum.video.browse`.
- `src/app/api/desktop/videos/details/route.ts` — Fetches metadata for single video GUID.
- `src/app/api/desktop/videos/status/route.ts` — Queries transcoding and processing status.
- `src/app/api/desktop/videos/assignments/route.ts` — Audits video-to-lecture linkages.
- `src/app/api/desktop/videos/preview/route.ts` — Issues short-lived signed embed URLs.
- `src/app/api/desktop/videos/upload/route.ts` — Issues presigned SHA-256 upload authorization; enforces `content.curriculum.video.upload`.

### 2.4. Core Business Logic & Libraries
- `src/lib/desktop-auth.ts` — Cryptographic PKCE derivation, JWT signing, token rotation, and in-memory device registry.
- `src/lib/bunny.ts` — Presigned upload signatures, embed token generation, and API key containment.

### 2.5. Database Schema & Migration
- `prisma/schema.prisma` — Added `@@index([bunnyVideoId])` on `Lecture`.
- `prisma/migrations/20261014120000_edclipse_7_0_phase_3_1_bunny_video_index/migration.sql` — Idempotent, additive B-Tree index creation.

---

## 3. DESKTOP CLIENT APPLICATION FILES TO RELEASE

- `apps/edclipse-desktop/src-tauri/src/lib.rs` — Hardened native reqwest HTTP bridge with destination allowlisting, redirect security, and response bounding.
- `apps/edclipse-desktop/src/services/desktopHttp.ts` — Request dispatcher utilizing native sockets in Tauri and fetch in browser.
- `apps/edclipse-desktop/src/services/desktopAuth.ts` — Client-side PKCE state management, token storage, and loopback listener.
- `apps/edclipse-desktop/src/services/desktopEnvironment.ts` — Environment switching (Production / Staging) with cache hygiene.
- `apps/edclipse-desktop/src/services/desktopVideo.ts` — Desktop Video Library API client and caching layer.
- `apps/edclipse-desktop/src/views/VideoLibraryView.tsx` — Desktop Video Library interface.
- `apps/edclipse-desktop/src/components/VideoUploadModal.tsx` — Resumable upload modal with pause/resume support.

---

## 4. EXCLUDED FILES (STRICTLY PROHIBITED FROM RELEASE)

The following directories and scratch artifacts are strictly excluded from the deployment commit:
- `scratch/*` — Temporary verification scripts and debug probes.
- `.chrome_staging_profile_3_1e1/*` — Temporary Chrome test profiles.
- `apps/edclipse-desktop/src-tauri/target/*` — Local Rust build artifacts.
- `tests/*` — Local automated test suites (run during CI/pre-deployment, not bundled in production container).

---

## 5. DEPENDENCY AUDIT

### 5.1. Backend NPM Dependencies (`package.json`)
- **New Dependencies Added:** `0`
- **Existing Verified Dependencies Utilized:**
  - `jose` (v6.0.8) — Used for HS256 JWT access token signing and verification.
  - `crypto` (Node.js built-in) — Used for SHA-256 hashing, timingSafeEqual, and random token generation.
  - `@prisma/client` (v6.4.1) — Used for user lookup and lecture cross-referencing.
  - `next` (v15.1.7) — App Router and Middleware.

### 5.2. Desktop Rust Dependencies (`Cargo.toml`)
- **New Dependencies Added:** `0`
- **Existing Verified Dependencies Utilized:**
  - `reqwest` (v0.13.5) — Configured with system TLS and custom redirect security policy.
  - `tauri` (v2.12.3) — Native desktop windowing shell.
  - `serde` / `serde_json` (v1.0) — Serialization and IPC parameter passing.

---

## 6. API CONTRACT & BACKWARD COMPATIBILITY

1. **Student API Paths Unchanged:** `/api/video/[lectureId]` and `/api/embed/[lectureId]` are completely untouched. Student playback remains 100% operational.
2. **Payment & Wallet Routes Unchanged:** All `/api/checkout/*`, `/api/wallet/*`, and webhook endpoints are completely untouched.
3. **Admin Web Console Unchanged:** `/admin/*` routes retain existing authentication and permission guards.
4. **Desktop Namespace Isolated:** All new desktop functionality resides strictly under `/api/desktop/*` and `/auth/desktop-authorize`, guaranteeing zero route collisions with existing LMS workflows.
