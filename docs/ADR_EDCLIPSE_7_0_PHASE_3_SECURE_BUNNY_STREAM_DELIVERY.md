# ADR — Edclipse 7.0 Phase 3: Secure Bunny Stream Delivery & Direct CDN Offloading

## Status
Accepted / Implemented (Edclipse 7.0 Phase 3)

## Context & Forensic Findings
Edclipse's video delivery architecture was subjected to a comprehensive forensic audit following Phase 2 deployment:

1. **Next.js Application Server Media Proxying (`src/app/api/video/[lectureId]/route.ts`)**:
   - The route handler previously fetched upstream video files via `fetch(sourceUrl, { headers: { Range } })` and streamed the response body through `new NextResponse(remoteRes.body)`.
   - This architectural anti-pattern forced all media bytes through the single-container Node.js runtime on the Contabo VPS, consuming internal socket pools, ballooning heap memory, and exposing the server to denial-of-service risks under multi-student video streaming.
2. **Unsigned Embed Redirects (`src/app/api/embed/[lectureId]/route.ts`)**:
   - The embed route issued plain HTTP 307 redirects to `player.mediadelivery.net` without cryptographic signatures (`token` or `expires`).
   - If Token Authentication was enabled on Bunny Stream, requests failed with 403 Forbidden; if disabled, anyone could hotlink and scrape video content.
3. **Unused Signing Secrets**:
   - Although `BUNNY_STREAM_TOKEN_AUTH_KEY` was provisioned in the production environment, zero files in the codebase utilized it for cryptographic signing.
4. **Missing Iframe PostMessage Progress Integration (`src/components/player/VideoPlayer.tsx`)**:
   - When rendering the Bunny Stream iframe, the player lacked bidirectional Player.js `window.postMessage` communication. Consequently, resume playback, watched position saves, and the one-way 90% auto-completion rule were not captured from iframe sessions.

## Decision

### 1. Cryptographic Token Generation Engine (`src/lib/bunny.ts`)
- **Embed View Tokens**: Implemented the official Bunny Stream formula:
  $$\text{Token} = \text{SHA256}_{\text{hex}}(\text{SecurityKey} + \text{VideoID} + \text{ExpirationTimestamp})$$
  Generated URL:
  `https://iframe.mediadelivery.net/embed/{libraryId}/{videoId}?token={token}&expires={expires}&autoplay=true`
- **BunnyCDN Token Authentication V2 (Directory Tokens)**: Implemented HMAC-SHA256 token generation with directory paths (`token_path=/{videoId}/`) so that master playlist authorization automatically cascades down to child `.ts` segment chunks and sub-manifests without requiring individual segment signing.
- **Fail-Closed Timing-Safe Verification**: Implemented `verifyBunnyEmbedToken` using `crypto.timingSafeEqual` with strict timestamp expiration enforcement.
- **Zero Client Secret Exposure**: Server signing secrets are strictly kept server-side. Public config helpers explicitly exclude `apiKey` and `tokenKey`.

### 2. Server-Authoritative Playback Authorization (`src/lib/video-delivery.ts`)
Before issuing any signed embed URL or CDN stream redirect, the application executes a strict 5-point authorization pipeline:
1. **Active Authenticated Session**: Rejects guests with HTTP 401 Unauthorized.
2. **Account Standing**: Blocks `PENDING`, `SUSPENDED`, and `REJECTED` accounts with HTTP 403 Forbidden.
3. **Published Status Enforcement**: Hides `DRAFT` courses/sections/lectures from learners (HTTP 404), while permitting platform staff previews.
4. **Course Entitlement**: Evaluates direct active enrollments, active subscriptions, and allowance quotas via `checkLectureEntitlement`.
5. **Staff Preview Capabilities**: Bypasses enrollment checks for `ADMIN`, `SUPER_ADMIN`, `PLATFORM_ADMIN`, and staff with `courses.view` permissions.

### 3. Direct Edge Offloading (Zero Server Proxying)
- Purged all `fetch(sourceUrl)` and `NextResponse(remoteRes.body)` media proxy logic from `src/app/api/video/[lectureId]/route.ts`.
- Replaced with server-authoritative HTTP 307 redirects pointing directly to Bunny CDN edge HLS/MP4 streams.
- All HTTP Range requests, chunk caching, bandwidth consumption, and video buffering are offloaded 100% to Bunny CDN's global edge network.

### 4. Player.js PostMessage Integration & Client Recovery (`src/components/player/VideoPlayer.tsx`)
- Bound `iframeRef` and implemented bidirectional Player.js protocol communication (`postMessage`).
- **Exact Trusted Origin Matching**: Enforces strict origin matching against `TRUSTED_BUNNY_PLAYER_ORIGINS` (`https://iframe.mediadelivery.net` and `https://player.mediadelivery.net`). Substring matching (`.includes()`) has been completely eliminated to prevent origin spoofing.
- **Iframe Identity Verification**: Verifies `event.source === iframeRef.current.contentWindow` to reject messages from stale or unrelated iframes and prevent forged progress or navigation events.
- **Targeted PostMessage Commands**: Dispatches `setCurrentTime` commands targeted to `event.origin` rather than the insecure wildcard `*`.
- Listens for `ready` event and dispatches `setCurrentTime` to automatically restore the student's `savedPosition`.
- Listens for `timeupdate` events to report watched progress to `/api/progress` and enforce the one-way 90% auto-completion rule.
- Listens for `ended` event to mark completion and trigger autoplay next.
- Provides a graceful token expiration overlay with a single-click "Refresh Player" button to renew signed playback without disrupting student progress.

### 5. Fail-Closed Signing Policy & Timing-Safe Token Verification (`src/lib/bunny.ts`, `src/lib/video-delivery.ts`)
- **Exclusive TimingSafeEqual**: Removed insecure string comparison fallback in `verifyBunnyEmbedToken`. Validates 64-char hex format and finite expiration, strictly enforcing 32-byte digest length with exclusive `crypto.timingSafeEqual`.
- **Fail-Closed Execution**: If `BUNNY_STREAM_TOKEN_AUTH_KEY` is unconfigured, playback authorization returns HTTP 500 (`STREAM_SIGNING_NOT_CONFIGURED`) and never falls back to unsigned streams.
- **Unsigned Stream Prohibition**: `/api/embed/[lectureId]` and `/api/video/[lectureId]` return HTTP 500 (`UNSIGNED_PLAYBACK_PROHIBITED`) if signed URL generation fails.
- **Legacy Direct URL Scheme Sanitization**: Direct video provider URLs must start with `http://`, `https://`, or `/`. Unsafe schemes (`javascript:`, `data:`, `file:`) are rejected with HTTP 400 (`UNSAFE_DIRECT_URL`).

## Consequences & Verification
- 0 bytes of video media streamed through the Next.js application server.
- 0 unauthenticated, unenrolled, or unsigned accesses permitted.
- 100% test pass rate across 123 Phase 3 automated test assertions (`scripts/test_edclipse_7_0_phase_3.ts`).
- 100% test pass rate across existing Phase 1 (129), Phase 2 (127), and Payments 5.3.2 (67) test suites (446/446 total).
- **Outstanding Release Prerequisite**: Live Bunny Stream API integration smoke verification remains an outstanding prerequisite prior to opening production traffic.
