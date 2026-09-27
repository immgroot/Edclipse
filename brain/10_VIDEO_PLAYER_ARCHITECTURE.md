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

## 3. Auto-Hiding Top-Center Fullscreen Island

Fullscreen interaction is unified across all engines via an auto-hiding top-center notch/island:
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

## 5. Google Drive Mode & Top-Right Mask

1. **Pop-Out Minimization Mask**:
   - Google Drive's cross-origin `/preview` iframe embeds a native pop-out icon (`↗`) that links to the raw Drive file view.
   - A transparent click interception overlay (`absolute top-0 right-0 w-14 sm:w-16 h-12 sm:h-14 z-20 pointer-events-auto bg-transparent`) captures and prevents clicks on the pop-out trigger.
   - **Realistic Security Boundary**: The Edclipse wrapper blocks/minimizes the convenient Google Drive pop-out control, while authorization remains the real access boundary. Cross-origin provider/source details cannot be guaranteed undiscoverable via browser developer tools.
2. **Native Controls Cleanliness**:
   - The redundant bottom presentation bar has been eliminated.
   - Google's native play/pause, timeline seeking, volume, settings, quality, and Closed Captions (CC) are completely unblocked and functional across all responsive viewports.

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

- **Strict 16:9 Wrapper & Non-Flex Parent Container**:
  - The outer player container avoids flexbox in standard (non-fullscreen) mode, using `relative w-full aspect-video rounded-xl border border-zinc-800 bg-black overflow-hidden`.
  - In Google Drive mode, the inner container uses `relative w-full h-full max-w-full max-h-full aspect-video overflow-hidden bg-black select-none`.
  - The iframe uses `absolute inset-0 w-full h-full border-0 pointer-events-auto scrolling="no"`.
  - This eliminates WebKit's intrinsic body-expansion bug in iOS Safari, where iframes inside flex containers can expand beyond bounds and distort playback seek bars.
- **Compact Mobile Fullscreen Island**:
  - On narrow screens ($< 640\text{px}$), the auto-hiding Fullscreen Island renders as an ultra-compact circular pill button (`p-1.5 sm:px-3 sm:py-1 rounded-full`).
  - Text label is hidden on mobile (`hidden sm:inline sm:ml-1.5`), completely eliminating visual collision with the top-left student watermark (`EDCLIPSE@{username}`).
- **Calibrated Touch-Hardened Google Drive Mask (PopOutBlocker)**:
  - Presentation mask calibrated to `w-14 sm:w-16 h-12 sm:h-14 z-20 pointer-events-auto bg-black/0 cursor-default select-none [touch-action:none]`.
  - Positioned exactly over the top-right pop-out glyph without occluding video seek/progress or control bars.
  - Intercepts `onTouchStart`, `onTouchMove`, `onTouchEnd`, `onPointerDown`, and `onClick` with `e.preventDefault()` and `e.stopPropagation()`.
  - **iOS Safari Cross-Origin Technical Reality & Honest Status**:
    - The Google Drive `/preview` iframe is hosted cross-origin (`https://drive.google.com`).
    - Cross-origin iframes on Apple WebKit can occasionally prioritize internal gesture recognizers during orientation flips or pinch zooms.
    - Status: **PENDING REAL-DEVICE TEST** on physical iOS devices. Bunny Stream remains the definitive zero-popout solution.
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


