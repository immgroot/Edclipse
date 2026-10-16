# EDCLIPSE D3.7 — BULK AI SUBTITLE STUDIO ARCHITECTURE SPECIFICATION
**Version:** 1.0.0  
**Phase:** D3.7  
**Module:** Universal Bulk AI Subtitle Studio, Engine & Student Delivery  
**Target Environment:** Edclipse Windows Desktop App, Next.js Backend & Video Player  

---

## 1. Executive Summary

Edclipse D3.7 introduces a production-grade, privacy-first, bulk AI subtitle transcription and management system. It bridges local high-performance hardware acceleration (NVIDIA GeForce RTX 5080 and AMD Ryzen 9 9950X3D) directly with the Edclipse Curriculum Editor and the student video player.

### Key Architectural Invariants:
1. **Universal Course Support:** Dynamically processes courses of any size, section count, lecture count, or naming structure without hardcoding course IDs or slugs.
2. **Zero Cloud STT Egress:** Neural transcription is 100% host-local via Faster-Whisper and native CTranslate2 execution. No audio data or transcripts leave the host workstation for transcription.
3. **Dual Persistence Model:**
   - **Bunny Stream Video Captions API:** Provides native player subtitle tracks embedded directly within Bunny's global CDN delivery pipeline.
   - **Course Workspace Storage Zone:** Subtitle files (`.vtt`, `.srt`) are permanently cataloged as workspace `NOTE` assets linked to individual lectures for version control and supplementary student downloads.
4. **Resilient Ingestion:** The backend ingest routes natively support `multipart/form-data`, `application/json`, raw `text/vtt`, `text/plain`, and `application/x-subrip` payloads with automatic MIME type fallback.

---

## 2. Hardware-Accelerated Local Inference Engine

The subtitle generation subsystem operates as a dedicated Python sidecar managed by the Rust Tauri desktop host.

```mermaid
flowchart TD
    VideoSource["Local Course Video / Extracted Audio"] --> TauriHost["Rust Tauri Host (lib.rs)"]
    TauriHost -->|"stdin / stdout IPC"| PySidecar["Python Sidecar (engine.py)"]
    
    subgraph LocalHostHardware["Host Hardware Ingestion"]
        PySidecar --> FastWhisper["Faster-Whisper (CTranslate2)"]
        FastWhisper -->|"Primary: CUDA 12 + cuDNN 9 float16"| RTX5080["NVIDIA RTX 5080 (16 GB VRAM)"]
        FastWhisper -.->|"Auto Fallback: int8 AVX-512"| Ryzen9["AMD Ryzen 9 9950X3D (32 cores)"]
    end
    
    FastWhisper --> Cues["Millisecond Aligned Subtitle Cues"]
    Cues --> TauriHost
```

### Hardware Telemetry & Runtime Allocation:
- **Primary Inference:** NVIDIA GeForce RTX 5080 (Blackwell architecture, 16,303 MB VRAM). Executes Faster-Whisper using CUDA 12, cuDNN 9, and `float16` precision at ~3.5 seconds per video minute.
- **Failover / CPU Fallback:** AMD Ryzen 9 9950X3D (16 physical cores, 32 logical threads). Automatically invoked with `int8` quantization when CUDA is unavailable, encountering driver exceptions, or running in resource-constrained environments.
- **VRAM Contention Prevention:** A single sequential worker lock guarantees that only one lecture is transcribed at any time, eliminating GPU memory thrashing during batch operations.

---

## 3. Persistent Batch Queue & State Machine

The queue lifecycle is orchestrated by `apps/edclipse-desktop/src/services/subtitleQueue.ts` and backed by persistent storage on the host filesystem (`%LOCALAPPDATA%\EdclipseDesktop\subtitle_queue.json`).

```mermaid
stateDiagram-v2
    [*] --> QUEUED: Enqueue Lectures
    QUEUED --> PREPARING: Worker picks job
    PREPARING --> TRANSCRIBING: Audio verified / extracted
    PREPARING --> FAILED: Missing file / corrupt container
    
    TRANSCRIBING --> REVIEWING: Model completes inference
    TRANSCRIBING --> QUEUED: CUDA failure (Auto-downgrade to CPU)
    TRANSCRIBING --> FAILED: Fatal model error
    
    REVIEWING --> COMPLETED: Approved & Published
    
    QUEUED --> CANCELLED: User cancels
    PREPARING --> CANCELLED: User cancels
    TRANSCRIBING --> CANCELLED: User cancels
    
    FAILED --> QUEUED: Retry Job
    CANCELLED --> QUEUED: Retry Job
    COMPLETED --> [*]
```

### Queue Capabilities:
- **Persistence Across Restarts:** Queue jobs retain their progress and stage across application restarts. In-flight jobs are safely reset to `QUEUED` upon boot.
- **Interactive Review & Cue Editing:** Instructors and admins can review transcription output, edit individual cue start/end timestamps and text, and preview changes before publishing.
- **Batch Controls:** Supports pausing, resuming, individual cancellation, clearing completed items, and retrying failed items.
- **Adaptive ETA Tracking:** Real-time moving average computes accurate completion estimates based on measured transcription throughput (seconds per video minute).

---

## 4. Subtitle Content-Type Ingestion & Payload Resilience

The backend API routes for subtitle ingestion have been hardened against payload and MIME format variations:

1. **Admin Curriculum API (`/api/admin/curriculum/lectures/[id]/subtitles` & `.../[srclang]`):**
   - **`application/json`:** Receives `{ vttContent, srclang, label }`.
   - **`multipart/form-data`:** Receives file attachment along with form fields.
   - **`text/vtt` & `text/plain`:** Parses raw body streams directly, extracting `srclang` from URL route parameters or query strings.
   - **Format Normalization:** Automatically converts SubRip (`.srt`) formats into RFC-compliant WebVTT with normalized millisecond timestamps (`00:00:00.000`).

2. **Desktop Workspace Upload API (`/api/desktop/workspace/resources/upload`):**
   - Automatically handles Windows clients that emit empty or generic `application/octet-stream` MIME types for `.vtt` and `.srt` files.
   - Automatically maps `.vtt` to `text/vtt` and `.srt` to `application/x-subrip`.

---

## 5. Dual Persistence: Bunny Stream Video Captions & Workspace Storage

```mermaid
sequenceDiagram
    participant User as Instructor / Desktop App
    participant Queue as SubtitleQueueManager
    participant Backend as Next.js API (/api/admin)
    participant BunnyStream as Bunny Stream API (Library 763761)
    participant Workspace as Workspace Storage (edclipse-storage)

    User->>Queue: Approve & Publish Subtitles
    Queue->>Backend: PUT /api/admin/curriculum/lectures/:id/subtitles/:srclang
    Backend->>BunnyStream: POST /library/763761/videos/:vid/captions/:srclang
    BunnyStream-->>Backend: 200 OK (Base64 WebVTT Published)
    
    Queue->>Backend: POST /api/desktop/workspace/resources/upload
    Backend->>Workspace: PUT /resources/courses/:courseId/subtitles/:file.vtt
    Workspace-->>Backend: 200 OK (NOTE Asset Stored)
    
    Backend-->>Queue: Subtitle Published & Persisted
    Queue-->>User: State transitioned to COMPLETED
```

---

## 6. Student Video Player Integration & Security

1. **Track Assembly:**
   - The student video player (`src/components/player/VideoPlayer.tsx`) merges captions from both Bunny Stream direct playback tracks and linked Workspace `NOTE` assets.
   - WebVTT tracks are mapped to standard `<track>` elements with secure, signed token authentication URLs.

2. **Entitlement Protection:**
   - Unenrolled students are barred from accessing raw subtitle asset URLs.
   - All subtitle file downloads require short-lived HMAC SHA-256 tokens generated server-side.

---

## 7. Verification & Acceptance Summary

The implementation has been verified through automated regression suites and static analysis:

| Test Suite | Assertions | Result | Details |
| :--- | :---: | :---: | :--- |
| `test_d3_7_content_type_regression.mjs` | 24 / 24 | **PASS (100%)** | Validates JSON, form-data, raw text/vtt, MIME fallback, and Base64 Bunny payload encoding. |
| `test_d3_7_bulk_subtitle_studio_suite.mjs` | 78 / 78 | **PASS (100%)** | Validates dynamic course discovery, queue state machine, CUDA-to-CPU failover, pause/resume, and zero-cloud invariants. |
| Desktop Frontend Build (`npm run build`) | — | **PASS** | TypeScript compilation and Vite build succeeded with 0 errors. |
| Rust Backend Check (`cargo check`) | — | **PASS** | Tauri Rust backend checked in 1.06s with 0 warnings or errors. |
| Root Next.js TypeScript Check (`tsc --noEmit`) | — | **PASS** | Complete web codebase passed with 0 errors. |
