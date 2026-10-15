# EDCLIPSE DESKTOP CONTROL CENTER
# PHASE D3 — BUNNY STREAM VIDEO MANAGEMENT & WORKFLOW INTEGRATION
## MASTER IMPLEMENTATION PLAN & ARCHITECTURAL SPECIFICATION

**Document ID:** `EDCLIPSE-DESKTOP-D3-PLAN-001`  
**Date:** October 14, 2026  
**Status:** ARCHITECTURE DESIGNED — AWAITING OWNER REVIEW & AUTHORIZATION  
**Target Milestone:** Phase D3 (Bunny Stream Video Library Integration)  
**Parent LMS:** Edclipse 7.0 (`Next.js` / `PostgreSQL` / `Prisma` / `Bunny Stream Library 763761`)  
**Desktop Client:** `apps/edclipse-desktop/` (Tauri v2 + React 19 + TypeScript + Tailwind CSS)  
**Safety Classification:** STRICT PLANNING ONLY — ZERO CODE MODIFICATIONS UNTIL AUTHORIZED  

---

## 1. EXECUTIVE SUMMARY & MISSION SCOPE

Phase D3 will expand the **Edclipse Desktop Control Center** from a standalone local subtitle tool into a high-speed video operations console directly integrated with Edclipse 7.0's Bunny Stream video architecture.

The mission of Phase D3 is to provide staff with a responsive, native Windows workflow for:
1. **Browsing the Bunny Stream Video Library** with instant search, status filtering, and thumbnail inspection.
2. **Auditing Video Assignments** across courses, sections, and lectures directly from the desktop.
3. **Secure In-App Video Previews** using short-lived, signed token embeds without exposing security credentials.
4. **Resumable Direct TUS Video Uploads** from local Windows storage to Bunny CDN with real-time transfer progress, pause/resume, and non-destructive cancellation.
5. **Seamless Subtitle Studio Bridge** allowing local neural transcripts (Phase D1) to be associated and uploaded directly to Bunny video GUIDs without manual file shuffling.
6. **Strict RBAC 4.0 Authority & Duplicate GUID Safeguards** ensuring zero bypass of server authorization, zero duplicate collisions, and zero exposure of Bunny API keys.

---

## 2. REUSE OF EXISTING EDCLIPSE 7.0 SYSTEMS (ZERO DUPLICATION)

A core requirement of this architecture is **absolute avoidance of duplicate systems or separate video databases**:

```mermaid
flowchart TD
    subgraph DesktopClient["Edclipse Desktop Control Center (apps/edclipse-desktop)"]
        UI["Video Library View (Phase D3)"]
        TusClient["Pure TS TUS Client (lib/bunny-tus-client)"]
        Studio["AI Subtitle Studio (Phase D1)"]
    end

    subgraph Server["Edclipse 7.0 Next.js API (LMS Platform)"]
        DeskAuth["requireDesktopStaff (lib/desktop-auth)"]
        BunnyLib["Bunny Stream Bridge (lib/bunny.ts)"]
        Guard["Duplicate Collision Guard (lib/bunny-assignment-guard)"]
        DB[(PostgreSQL Database)]
    end

    subgraph CDN["Bunny Stream Global Infrastructure"]
        BunnyAPI["Bunny Stream API (api.bunny.net)"]
        TusEdge["Bunny TUS Ingestion (video.bunnycdn.com/tusupload)"]
        Embed["Signed Token Player (iframe.mediadelivery.net)"]
    end

    UI -->|"Bearer Desktop JWT"| DeskAuth
    DeskAuth -->|"content.curriculum.video.browse"| BunnyLib
    BunnyLib -->|"List Videos"| BunnyAPI
    BunnyLib -->|"Cross-Reference Lectures"| DB
    
    UI -->|"Request TUS Credentials"| DeskAuth
    DeskAuth -->|"content.curriculum.video.upload"| BunnyLib
    BunnyLib -->|"Create Video & Presigned SHA-256"| BunnyAPI
    BunnyLib -->|"Return Presigned Signature"| TusClient
    TusClient -->|"Direct HTTP PATCH Chunks"| TusEdge

    UI -->|"Link Video to Lecture"| DeskAuth
    DeskAuth -->|"Advisory Lock & Conflict Check"| Guard
    Guard -->|"Atomic Update"| DB

    Studio -->|"Associate Generated VTT"| DeskAuth
    DeskAuth -->|"content.curriculum.subtitles.manage"| BunnyLib
    BunnyLib -->|"Upload Captions"| BunnyAPI
```

### 2.1 Preserved Backend Invariants
1. **Zero Exposure of Bunny Credentials:**
   - Neither `BUNNY_STREAM_API_KEY` nor `BUNNY_STREAM_TOKEN_AUTH_KEY` will ever be stored in, transmitted to, or accessible by the desktop client.
   - The desktop client receives only temporary, presigned SHA-256 upload signatures and short-lived player embed tokens.
2. **Zero Secondary Databases:**
   - The desktop client will not maintain local SQLite or cached video tables.
   - All video records, transcoding statuses, and lecture relations are queried dynamically from the authoritative PostgreSQL database and Bunny Stream API.
3. **Advisory Locking & Anti-Collision Guards:**
   - Video linking operations will continue to run through `checkBunnyVideoCollision` with PostgreSQL advisory locks (`pg_advisory_xact_lock(hashtext('bunny_assign_' + normalizedVideoId))`).
   - The `SharedBunnyGuidModal` confirmation protocol and HMAC confirmation tokens remain 100% intact.

---

## 3. COMPONENT & UI/UX ARCHITECTURE

### 3.1 Video Library Screen Layout (`src/views/VideoLibraryView.tsx`)

The Video Library interface will occupy the main viewport under `CONTENT / Video Library`:

```
+---------------------------------------------------------------------------------------------------+
|  CONTENT  /  Video Library                                     [Search] [GPU Pill] [Staff Connected] [Theme] |
+---------------------------------------------------------------------------------------------------+
|  [Header] Bunny Stream Video Library (Library #763761)              [ + Upload Local Video ]     |
|           Inspect CDN video collection, view processing status, and link videos to course lectures.      |
+---------------------------------------------------------------------------------------------------+
|  [Filter Bar]                                                                                     |
|  [ Search by title or GUID...      ]  [ Status: All v ]  [ Course: All v ]  [ Items: 20 v ]  [Refresh]|
+---------------------------------------------------------------------------------------------------+
|  +--------------------+  +--------------------+  +--------------------+  +--------------------+   |
|  | [Thumbnail Preview]|  | [Thumbnail Preview]|  | [Thumbnail Preview]|  | [Thumbnail Preview]|   |
|  | Duration: 07:20    |  | Duration: 14:45    |  | Duration: 03:12    |  | Duration: --:--    |   |
|  |--------------------|  |--------------------|  |--------------------|  |--------------------|   |
|  | Eth-Hack-01.mp4    |  | Linux-Intro.mp4    |  | Networking.mp4     |  | Raw-Ingest.mov     |   |
|  | GUID: a8f4...b291  |  | GUID: e312...99ca  |  | GUID: 781a...001f  |  | GUID: cc41...5562  |   |
|  | [READY] [ASSIGNED] |  | [READY] [ASSIGNED] |  | [READY] [UNASSIGN] |  | [PROCESSING: 72%]  |   |
|  | Linked: 1 Lecture  |  | Linked: 2 Lectures |  | Available          |  | Transcoding        |   |
|  |--------------------|  |--------------------|  |--------------------|  |--------------------|   |
|  | [Preview] [Transcr]|  | [Preview] [Shared] |  | [Preview] [Link]   |  | [Processing...]    |   |
|  +--------------------+  +--------------------+  +--------------------+  +--------------------+   |
+---------------------------------------------------------------------------------------------------+
|  [Pagination Bar]  Showing 1-20 of 142 videos                         [ < Prev ] [ 1 ] 2 3 [ Next > ]  |
+---------------------------------------------------------------------------------------------------+
```

### 3.2 Key UI Components & Interactions

1. **Video Asset Cards:**
   - High-contrast thumbnail rendered with fallback SVG placeholder.
   - Tabular monospace duration badge (`07:20.45`).
   - Transcoding status pill: `READY` (green), `PROCESSING` (blue pulse with progress %), `FAILED` (rose), `QUEUED` (amber).
   - Assignment status: `ASSIGNED` (neutral) showing linked lecture/course tags, or `UNASSIGNED` (brand).
   - Action triggers: `Preview` (opens secure modal), `Transcribe in Studio` (deep-links video to Subtitle Studio), `Link to Lecture` (opens assignment modal).

2. **Secure Video Player Modal (`VideoPreviewModal.tsx`):**
   - Fetches signed token URL from `GET /api/desktop/videos/preview?videoId=...`.
   - Embeds the official Bunny Stream responsive iframe player with token authentication.
   - Displays full technical metadata: Resolution tiers (1080p, 720p, 480p), storage size, bitrate, and available caption tracks.

3. **Direct TUS Video Uploader Modal (`VideoUploadModal.tsx`):**
   - Native Windows file picker or drag-and-drop ingestion container.
   - Pre-flight file validation (format, duration, size up to 10 GB).
   - Displays real-time progress: transfer speed (`MB/s`), uploaded bytes (`X / Y MB`), percentage bar, and ETA countdown.
   - Controls: `Pause`, `Resume`, `Cancel` (non-destructive).
   - Post-upload completion action: Immediate option to launch Subtitle Studio for automatic speech-to-text!

4. **Lecture Assignment Modal (`VideoLinkModal.tsx`):**
   - Dropdown course and section hierarchy selector.
   - Detects collisions before submission; triggers `SharedBunnyGuidModal` if already linked.
   - Enforces HMAC confirmation token lifecycle when approving shared usage across multiple courses.

---

## 4. API SPECIFICATION & BACKEND INTEGRATION

### 4.1 Required Desktop API Endpoints (Under `/api/desktop/videos/`)

To support authenticated desktop communication using short-lived Bearer tokens, the following lightweight gateway endpoints will be created in `src/app/api/desktop/videos/`, delegating directly to proven backend services:

| Endpoint | Method | Required RBAC 4.0 Capability | Underlying Service Delegate |
|---|---|---|---|
| `/api/desktop/videos/library` | `GET` | `content.curriculum.video.browse` | `listBunnyVideos` + `prisma.lecture.findMany` |
| `/api/desktop/videos/preview` | `GET` | `content.curriculum.video.browse` | `generateBunnySignedEmbedUrl` |
| `/api/desktop/videos/upload-auth` | `POST` | `content.curriculum.video.upload` | `createBunnyVideo` + `generateBunnyUploadAuth` |
| `/api/desktop/videos/status` | `GET` | `content.curriculum.view` | `getBunnyVideoStatus` |
| `/api/desktop/videos/link` | `POST` | `content.curriculum.video.link` | `checkBunnyVideoCollision` + atomic Prisma update |
| `/api/desktop/videos/unlink` | `POST` | `content.curriculum.video.link` | `prisma.lecture.update` (clear GUID) |
| `/api/desktop/videos/bulk-import` | `POST` | `content.curriculum.video.bulk_import` | `checkBunnyVideoBatchCollisions` + batch lecture creation |

### 4.2 Endpoint Schemas & Security Contracts

#### A. Browse Library (`GET /api/desktop/videos/library`)
- **Headers:** `Authorization: Bearer <desktop_access_token>`
- **Query Params:** `page`, `itemsPerPage`, `search`, `status`, `collection`
- **Security Guard:** `requireDesktopStaff(req, "content.curriculum.video.browse")`
- **Response Format:**
  ```json
  {
    "success": true,
    "currentPage": 1,
    "itemsPerPage": 20,
    "totalItems": 142,
    "items": [
      {
        "id": "a8f4c21e-7b3a-4e92-91f8-00e234ab291a",
        "title": "1-01 - Course Overview & Architecture.mp4",
        "status": "READY",
        "duration": 441,
        "sizeBytes": 52428800,
        "resolutions": ["1080p", "720p", "480p"],
        "hasCaptions": true,
        "captionLanguages": ["en"],
        "assignedLectures": [
          {
            "id": "lec_01",
            "title": "Lecture 1: Introduction",
            "sectionTitle": "Section 1: Fundamentals",
            "courseTitle": "Ethical Hacking Masterclass"
          }
        ]
      }
    ]
  }
  ```

#### B. Request Direct TUS Upload Authorization (`POST /api/desktop/videos/upload-auth`)
- **Headers:** `Authorization: Bearer <desktop_access_token>`
- **Request Body:**
  ```json
  {
    "title": "Module-2-Buffer-Overflows.mp4",
    "fileSizeBytes": 104857600,
    "fileType": "video/mp4"
  }
  ```
- **Security Guard:** `requireDesktopStaff(req, "content.curriculum.video.upload")`
- **Response Format:**
  ```json
  {
    "success": true,
    "endpoint": "https://video.bunnycdn.com/tusupload",
    "libraryId": "763761",
    "videoId": "c712e09a-41bf-4b91-a832-11c584ee9901",
    "signature": "a89fb34...e12a",
    "expiration": 1792019400,
    "chunkSizeBytes": 5242880
  }
  ```

#### C. Link Video to Lecture with Collision Check (`POST /api/desktop/videos/link`)
- **Headers:** `Authorization: Bearer <desktop_access_token>`
- **Request Body:**
  ```json
  {
    "lectureId": "lec_sec2_04",
    "bunnyVideoId": "c712e09a-41bf-4b91-a832-11c584ee9901",
    "confirmationToken": null
  }
  ```
- **Security Guard:** `requireDesktopStaff(req, "content.curriculum.video.link")`
- **Collision Response (if shared across another lecture):**
  - Status `409 Conflict`
  - Body: `SHARED_BUNNY_GUID_CONFIRMATION_REQUIRED` with signed HMAC `confirmationToken`.
- **Approved Linking Response:**
  - Status `200 OK`
  - Returns updated lecture record with attached Bunny metadata.

---

## 5. SUBTITLE STUDIO & WORKFLOW INTEGRATION

Phase D3 will create a fluid, bi-directional bridge between the **Video Library** and the **Phase D1 AI Subtitle Studio**:

```
[ Video Library ] ──(Click 'Transcribe in Studio')──> [ AI Subtitle Studio ]
       │                                                         │
       │                                            1. Extract audio locally
       │                                            2. Neural transcription
       │                                            3. Review / edit cues
       │                                                         │
[ Bunny Video GUID ] <──(Click 'Push Subtitles to Bunny')────────┘
```

1. **Direct Ingestion into Subtitle Studio:**
   - Any video in the Video Library can be sent directly to Subtitle Studio with a single click.
   - For local videos prior to upload, or videos downloaded locally, the studio uses PyAV and RTX 5080 GPU acceleration to produce closed captions in seconds.
2. **One-Click Subtitle Push to Bunny Stream:**
   - Once subtitle cues are reviewed in the Studio, a new `Upload to Bunny Stream` button will send the WebVTT caption track directly to `/api/admin/curriculum/lectures/[id]/subtitles` using the authenticated desktop session.
   - Eliminates manual downloading and re-uploading of VTT files.

---

## 6. SECURITY BOUNDARIES & FAIL-CLOSED ARCHITECTURE

| Threat Vector | Mitigation Strategy | Enforced Invariant |
|---|---|---|
| Exposure of Bunny Stream API keys | Zero client-side storage; server generates ephemeral presigned SHA-256 signatures | API key never leaves backend server memory |
| Unauthorized staff browsing videos | Strict check of `content.curriculum.video.browse` capability on every request | 403 Forbidden with audit log if missing |
| Unauthorized video uploads | Strict check of `content.curriculum.video.upload` capability | 403 Forbidden with security event logging |
| Accidental shared video overwrite | Concurrency-safe PostgreSQL advisory lock + HMAC confirmation tokens | Atomic duplicate check; requires explicit confirmation |
| Open redirect via embed previews | Strict library pinning to `#763761`; unsigned URLs never emitted | Only approved server library GUID allowed |
| Expired or revoked desktop sessions | Short-lived 15m JWTs; instant token rejection upon device revocation | Device revocation immediately kills all video API access |

---

## 7. TESTING & ACCEPTANCE CRITERIA

Before Phase D3 will be deemed acceptable, the following test matrix must pass with 100% success:

### 7.1 Automated Integration Tests
- [ ] **Library Browsing:** Pagination, search querying, and status filtering return expected structure.
- [ ] **Security Enforcement:** Lacking `content.curriculum.video.browse` returns HTTP 403 Forbidden.
- [ ] **TUS Authorization:** Lacking `content.curriculum.video.upload` returns HTTP 403 Forbidden.
- [ ] **TUS Presigned Signatures:** Generated signatures validate against official Bunny Stream hashing algorithm.
- [ ] **Advisory Lock Concurrency:** Concurrent assignment requests for the same GUID serialize without race conditions.
- [ ] **Duplicate Collision Guard:** Assigning an existing GUID returns HTTP 409 Conflict with valid confirmation token.
- [ ] **Token Expiration:** Replaying an expired confirmation token is rejected.

### 7.2 Desktop Client Acceptance
- [ ] **Real Video Library Rendering:** Video assets from library #763761 display correctly in dark and light themes.
- [ ] **TUS Upload Lifecycle:** Uploading a local MP4 file shows accurate chunk progress, transfer speed, and finishes with status `READY`.
- [ ] **Upload Cancellation:** Pausing/cancelling an active TUS upload aborts network activity cleanly.
- [ ] **Secure Video Player:** Clicking `Preview` opens the iframe player and successfully plays transcoded video.
- [ ] **Studio Deep Link:** Launching Subtitle Studio from a video card pre-loads the video metadata.
- [ ] **Zero Regressions:** Phase D1 offline speech-to-text and Phase D2 device trust suites continue to pass 100%.

---

## 8. IMPLEMENTATION ROADMAP & STEP SEQUENCE

Once authorized by the platform owner, Phase D3 will be executed incrementally in 4 sub-phases:

1. **Step D3.1 — Backend Gateway Endpoints (`src/app/api/desktop/videos/`)**:
   - Implement `library/route.ts`, `preview/route.ts`, `upload-auth/route.ts`, and `link/route.ts`.
   - Wire each endpoint with `requireDesktopStaff` and canonical capabilities.
   - Author automated test suite in `tests/test_d3_backend_suite.ts`.
2. **Step D3.2 — Desktop Video Service & TUS Integration (`desktopVideo.ts`)**:
   - Create client service bridging to `/api/desktop/videos/*`.
   - Adapt pure TypeScript `BunnyTusClient` for native file objects and IPC streaming.
   - Verify non-destructive pause, resume, and cancellation.
3. **Step D3.3 — Video Library UI & Modals (`VideoLibraryView.tsx`)**:
   - Replace placeholder view with live grid/list browser, search, filters, and pagination.
   - Implement `VideoPreviewModal`, `VideoUploadModal`, and `VideoLinkModal`.
   - Integrate `SharedBunnyGuidModal` confirmation workflow.
4. **Step D3.4 — Subtitle Studio Bridge & Final Acceptance**:
   - Connect Subtitle Studio directly to Bunny caption tracks.
   - Run end-to-end acceptance tests with real video assets.
   - Generate release executable, NSIS installer, and author final acceptance report.

---

## 9. CONCLUSION & OWNER AUTHORIZATION GATE

The architectural design for **Phase D3: Bunny Stream Video Management & Workflow Integration** is complete, verified against existing backend systems, and strictly preserves all security invariants.

**Safety Invariant Preserved:** No code implementation for Phase D3 has commenced. Awaiting owner approval before proceeding.
