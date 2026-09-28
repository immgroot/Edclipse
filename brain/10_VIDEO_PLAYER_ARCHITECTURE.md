# Video Player & Material Viewer Architecture — EDCLIPSE

This document details the multi-provider video player architecture implemented in `src/components/player/VideoPlayer.tsx`, the watermark in `src/components/player/VideoWatermark.tsx`, the lesson action bar in `src/app/learn/[slug]/[lectureId]/LearnPlayerClient.tsx`, and the lecture material previewer in `src/components/player/AttachmentViewerModal.tsx`.

---

## 1. Multi-Provider Architecture

EDCLIPSE supports three primary playback engines:
1. **Google Drive Native Player (`google-embed`)**: Original Google player with cloud-transcoded resolutions (**1080p, 720p, 480p, 360p**) and Google Cloud CC.
2. **Bunny Stream Player (`bunny-embed`)**: High-performance, global CDN video streaming with automated HLS transcoding, byte-range caching, and token-based protection (future-ready; optional).
3. **Secure Custom HTML5 Player (`custom-html5`)**: Custom HTML5 media engine with custom seeking, speed control, multi-bitrate switching, and WebVTT subtitle support.

```mermaid
graph TD
    Lecture[Course Lecture] --> Provider{Configured Provider}
    Provider -->|google-drive| GoogleEngine["Google Cloud Player (iframe)\n• 1080p/720p/480p/360p\n• Native Google CC\n• Pop-Out Minimization Mask"]
    Provider -->|bunny| BunnyEngine["Bunny Stream Player (iframe/HLS)\n• Global CDN Delivery\n• Automated Transcoding\n• Token Authentication"]
    Provider -->|direct / r2| CustomEngine["Secure Custom HTML5 Player\n• WebVTT Subtitle Tracks\n• Range Requests / Proxy\n• Multi-Quality Metadata"]

    GoogleEngine -.->|Switch in Lesson Bar| CustomEngine
    BunnyEngine -.->|Switch in Lesson Bar| CustomEngine
```

---

## 2. Stationary Top-Left Watermark (`EDCLIPSE@username`)

The anti-piracy watermark is strictly designed for subtle identity attribution with zero visual decoration:
- **Format**: Pinned to `EDCLIPSE@username` (e.g. `EDCLIPSE@pakero`).
- **Server-Authoritative Identity Source**: Derived exclusively from the authenticated account's safe display name (`user.name`).
- **Deliberate Safe Fallback**: If `user.name` is missing or empty, it falls back strictly to `EDCLIPSE@student`.
- **Identity Invariant**: It NEVER falls back to `studentIdentifier`, database IDs, UUIDs, `USR-XXXX`, email addresses, email prefixes, or client-provided URL query parameters.
- **Zero Decoration**:
  - No animated dot, pulse, icon, or badge border.
  - No distracting movement: The watermark is permanently pinned at `top-2.5 left-3` with `pointer-events-none`.
  - Styled with subtle, readable typography: `text-[11px] sm:text-xs font-mono font-medium tracking-wider text-white/40 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]`.
- **Fullscreen Visibility**: Placed inside the player container, remaining visible in top-left during fullscreen playback across all engines.

---

## 3. Auto-Hiding Top-Center Fullscreen Island (Custom HTML5 Engine Only)

Fullscreen interaction for the Custom HTML5 engine is handled via an auto-hiding top-center notch/island:
- **Engine Restriction**: Restricted **strictly** to `playerEngine === "custom-html5"`. It is NOT rendered on Google Drive (`google-embed`) or Bunny Stream (`bunny-embed`), where provider-native controls own fullscreen. This eliminates touch interceptor conflicts on mobile devices.
- **Location**: `absolute top-2.5 left-1/2 -translate-x-1/2 z-40`.
- **Integrated Design**: Small pill button (`px-3 py-1 rounded-full bg-zinc-900/90 text-zinc-300 border border-zinc-700/60 shadow-lg backdrop-blur-md text-[11px]`).
- **Inactivity Auto-Hide**:
  - Mouse movement over the player smoothly reveals the island.
  - After 2.5 seconds of user inactivity while video is playing, the island smoothly fades out.
  - Hovering directly over the island keeps it visible.
  - When video playback is paused, the island remains visible.
  - Works identically in fullscreen mode (clicking exits fullscreen).
- **Target**: Operates on `containerRef.current`, ensuring the watermark, video frame, and controls expand together.

---

## 4. Player Selector Relocation (Outside Video)

All engine-switch buttons have been removed from the video viewport:
- **Relocation**: Positioned directly below the video inside the lesson action bar:
  `[Player: Google ▾]   [Completed]   [Save]   [Previous]   [Next]`
- **Adaptive Availability**:
  - For Google Drive lectures: Options are `Google Player` and `Custom Player`.
  - For Bunny Stream lectures: Options are `Bunny Player` and `Custom Player` (when Bunny is configured and video is ready).
- **UX Preference Only**: User preference is stored in `localStorage.getItem("edclipse_preferred_player")`. It is purely a UI convenience and is NOT an authorization or security mechanism.

---

## 5. Google Drive Mode & Dedicated Baseline (`GoogleDrivePlayer`)

1. **Dedicated Baseline Isolation (`GoogleDrivePlayer.tsx`)**:
   - Google Drive playback is isolated into its own dedicated component `src/components/player/GoogleDrivePlayer.tsx`.
   - Single geometry container: `relative w-full aspect-video bg-black overflow-hidden rounded-xl border border-zinc-800`.
   - Direct iframe: `absolute inset-0 w-full h-full border-0 pointer-events-auto` with minimal required permissions (`allow="autoplay; encrypted-media; fullscreen"`).
   - Non-blocking anti-piracy attribution: `<VideoWatermark />` pinned top-left with `pointer-events-none`.

2. **Removal of PopOutBlocker & Native Control Ownership**:
   - `PopOutBlocker` touch interceptors and overlays were completely removed from Google Drive playback because touch event interception interfered with native mobile video controls and gestures in Apple WebKit/iOS Safari.
   - Native Google Drive controls own fullscreen, play/pause, volume, seeking, quality selection, and captions directly.
   - The top-center `FullscreenIsland` is suppressed on Google Drive and restricted exclusively to `custom-html5`.
   - **Real-Device Testing Status**: Status on real physical iPhone Safari devices is truthfully recorded as **PENDING REAL-DEVICE TEST**. Bunny Stream remains the definitive zero-popout first-party architectural solution.

---

## 6. Custom Player Captions Architecture

- Custom Player CC activates **only** when an authentic Edclipse-accessible subtitle track (WebVTT `.vtt` or `.srt` attachment) is attached to the lecture.
- No fake-enabled state or scraping of cross-origin captions.
- If no subtitle tracks exist, the CC button is safely disabled with an informative tooltip.

---

## 7. Bunny Stream Integration Architecture & Testing Status

- **Status**: Architecture implemented and verified against current official Bunny Stream documentation. Real end-to-end integration testing remains pending until real Bunny Stream credentials are provisioned.
- **Optional by Design**: When Bunny environment variables are absent, Edclipse functions completely normally on Google Drive and Custom Player with zero runtime errors.
- **Server-Side API**: Module `src/lib/bunny.ts` manages Bunny Stream API interactions using server environment variables (`BUNNY_STREAM_LIBRARY_ID`, `BUNNY_STREAM_API_KEY`, `BUNNY_STREAM_CDN_HOSTNAME`).
- **Direct Client Upload Architecture**:
  - Video creation endpoint: `POST https://video.bunnycdn.com/library/{libraryId}/videos`
  - Signature formula: `SHA256(LibraryID + APIKey + ExpirationTimestamp + VideoID)`
  - Presigned headers: `AuthorizationSignature`, `AuthorizationExpire`, `VideoId`, `LibraryId`
  - Upload endpoints: Direct PUT `https://video.bunnycdn.com/library/{libraryId}/videos/{videoId}` or TUS `https://video.bunnycdn.com/tusupload`
  - Zero server bandwidth relay: Browsers upload directly to Bunny's ingest network.
- **Processing Status Mapping**:
  - Status `0` (Created): `UPLOADING`
  - Status `1` (Uploaded), `2` (Processing), `3` (Transcoding), `7` (JitSegmenting), `8` (JitPlaylistsCreated): `PROCESSING`
  - Status `4` (Finished): `READY`
  - Status `5` (Error), `6` (UploadFailed): `FAILED`
- **Embed & Stream URLs**:
  - Standard Embed: `https://iframe.mediadelivery.net/embed/{libraryId}/{videoId}`
  - HLS Stream: `https://{cdnHostname}/{videoId}/playlist.m3u8`
- **Zero Automatic AI Fees**: Paid AI automatic transcription or translation APIs are never invoked automatically.

---

## 8. Responsive Mobile Optimization, Geometry Hardening & Pop-Out Protections

- **Single Geometry Baseline Container & Direct Iframe**:
  - The outer player container avoids nested wrappers, using `relative w-full aspect-video rounded-xl border border-zinc-800 bg-black overflow-hidden`.
  - For Google Drive lectures, `GoogleDrivePlayer.tsx` embeds the iframe directly at `absolute inset-0 w-full h-full border-0 pointer-events-auto` without nested aspect-ratio or `h-full` wrapper layers.
  - This eliminates WebKit's intrinsic body-expansion bug in iOS Safari, where iframes inside flex containers can expand beyond bounds and distort playback seek bars.
- **Fullscreen Island Scope**:
  - The auto-hiding top-center Fullscreen Island is strictly scoped to the `custom-html5` player engine.
  - Native Google Drive and Bunny Stream players manage fullscreen via their own embedded controls, preventing touch gesture conflicts on mobile screens.
- **Pass II Hard Reset — PopOutBlocker Removal**:
  - All touch interceptor overlays (`PopOutBlocker`) have been removed from the Google Drive player. Previous attempts to intercept clicks or touches caused touch interference on mobile screens.
  - Native Google controls are left completely uninhibited.
  - **Real-Device Testing Status**: Status on real physical iPhone Safari devices is truthfully recorded as **PENDING REAL-DEVICE TEST**. Bunny Stream remains the definitive zero-popout first-party architectural solution.
- **Responsive 2-Row Action Bar Structure**:
  - On mobile screens, the action row splits into a clean, predictable 2-row layout:
    - **Row 1**: `[ Player: Provider ▾ ] [ ✓ Mark Done ] [ Save ]`
    - **Row 2**: `[ Previous ] [ Next ]` (Next is visually primary with `bg-violet-600 hover:bg-violet-500`).
  - **Single-Line Button Invariant**: The "✓ Mark Done" / "✓ Completed" button enforces `whitespace-nowrap`, completely eliminating awkward two-line text wrapping ("Mark\nDone") on narrow viewports down to 320px.

---

## 9. Provider Availability Resolution Engine

The learning player evaluates video source availability adaptively on a per-lecture basis:

| Case | Lecture Video Sources | Resolved Engine | Student Selector Behavior |
| :--- | :--- | :--- | :--- |
| **Case A** | Bunny Stream ONLY | Bunny Stream | Selector shows `Player: Bunny Stream (Active)` or single-engine indicator; Google Drive disabled. |
| **Case B** | Google Drive ONLY | Google Drive | Selector shows `Player: Google Drive (Active)` or single-engine indicator; Bunny Stream disabled. |
| **Case C** | Both Bunny & Google | Bunny Stream (Default) | Full dropdown selector enabled. Student can switch between Bunny and Google. Remembered preference in `localStorage` honored. |
| **Case D** | Neither / Invalid | None (Unavailable) | Clean, dignified "Video unavailable" empty state rendered inside player with "Retry" and "Contact Support" buttons. No broken iframes or infinite loading. |

### 9.1 Availability Overrides Preference Invariant
- If a student previously selected "Google Drive" as their preference on a two-source lecture, and navigates to a lecture that **only** has Bunny Stream, source availability **strictly wins**.
- The player automatically serves Bunny Stream rather than failing to load.
- Saved user preference is only consulted when both engines exist for that specific lecture.

### 9.2 Server-Side Provider Validation
- `/api/embed/[lectureId]?provider={bunny|google-drive}` validates requested provider on the server.
- If an unsupported provider is requested, the endpoint falls back to the authoritative available source for that lecture.

---

## 10. Bunny Stream Pure Native Player Architecture

- **Canonical Architecture Rule**:
  > "Edclipse enforces authorization before player access. Once authorized, the supported provider's native player receives normal fullscreen, PiP, subtitle, and control behavior."

- **Official Embed Endpoint**:
  - Uses Bunny Stream's modern canonical host `player.mediadelivery.net` (replacing the deprecated `iframe.mediadelivery.net` endpoint).
  - Canonical format: `https://player.mediadelivery.net/embed/${libraryId}/${videoId}?autoplay=false&preload=true&responsive=true`.
  - Supports `/play/{lib}/{id}` and `/embed/{lib}/{id}` URL resolution in `extractBunnyVideoId`.
  - Direct embed URL resolution avoids unnecessary client redirect hops and prevents permission-drop issues on cross-origin iframes.
  - Server-side validation `/api/embed/[lectureId]?provider=bunny` strictly enforces enrollment/entitlement before issuing a 307 redirect to the canonical player.

- **Cross-Origin Permissions-Policy Delegation**:
  - In `next.config.mjs`: `Permissions-Policy` header declares `fullscreen=*, picture-in-picture=*, encrypted-media=*, autoplay=*`.
  - In `VideoPlayer.tsx`: The iframe declares `allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture; fullscreen"` and `allowFullScreen`.
  - Ensures Bunny player's native fullscreen button, captions, playback speed, and browser native Picture-in-Picture operate uninhibited across domains without browser policy restrictions.

- **Zero Player Hacks & Zero Interceptors**:
  - Absolutely NO custom watermark, fake fullscreen island, pop-out blocker, transparent overlays, or layered controls over Bunny.
  - Bunny's native player controls own playback, volume, scrub bar, quality selection, captions, and fullscreen.
  - No sandbox attribute applied to iframe.
  - Keyboard shortcuts on Edclipse are strictly scoped to `custom-html5`, ensuring Bunny Stream natively receives all keyboard inputs (e.g. `F`, `Space`, arrows).

- **Responsive Geometry**:
  - Iframe is styled with `absolute inset-0 w-full h-full border-0` inside a single responsive 16:9 container (`relative w-full aspect-video overflow-hidden rounded-xl`), eliminating layout-induced black bars.

- **Legacy Migration Notice**:
  - Unmigrated legacy Google Drive lectures render a compact, responsive migration card instead of a giant empty 16:9 viewport void.



