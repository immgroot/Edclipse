# EDCLIPSE 7.0 — DESKTOP CONTROL CENTER
# MASTER ARCHITECTURE SPECIFICATION

**Product Name:** Edclipse Desktop  
**Version:** 1.0.0-draft  
**Status:** Approved Architecture Blueprint  
**Target Environment:** Windows 10 / Windows 11 (x64)  
**Companion Backend:** Edclipse 7.0 Production Server (Next.js / PostgreSQL / Prisma / Bunny Stream / RBAC 4.0)

---

## 1. PRODUCT VISION & CORE PHILOSOPHY

**Edclipse Desktop** is a secure, permission-aware Windows Desktop Control Center designed to serve as a companion application to the Edclipse learning platform. It unites two core functions into a unified desktop environment:

1. **Platform Administration:** Providing authorized staff with an native desktop management console that mirrors their web administrative capabilities, strictly constrained by server-enforced RBAC 4.0 permissions.
2. **Local AI Subtitle Studio:** Enabling staff to harness their local workstation hardware (CPUs and NVIDIA GPUs) to perform speech-to-text transcription and subtitle generation, eliminating ongoing third-party transcription API costs.

### Architectural Invariants:
* **Client-Server Hierarchy:** The desktop application is strictly a **CLIENT**. The Edclipse server remains the sole authoritative source of truth.
* **Decoupled Responsibilities:** Local AI processing operates with zero administrative privileges. A local transcription task cannot mutate courses, access student data, or bypass backend security controls.
* **No Direct Database Access:** The desktop client never establishes direct TCP connections to production PostgreSQL. All platform data access flows through authenticated, audit-logged HTTPS APIs.
* **No Cloud Secret Exposure:** Bunny Stream management API keys, payment gateway credentials, and database secrets are never packaged in, distributed to, or cached by the desktop client.
* **Defense in Depth:** Hiding UI controls based on permissions is purely a user convenience. The server independently verifies session validity, staff roles, explicit ALLOW/DENY overrides, and organizational ceilings on every request.

---

## 2. SYSTEM ARCHITECTURE & COMPONENT TOPOLOGY

```
+---------------------------------------------------------------------------------------------------+
|                                  EDCLIPSE DESKTOP (WINDOWS CLIENT)                                |
|                                                                                                   |
|  +---------------------------------------------------------------------------------------------+  |
|  |                             PRESENTATION LAYER (React 19 / TypeScript)                       |  |
|  |  * Modular Navigation (14 Modules)                 * Local AI Subtitle Studio UI            |  |
|  |  * Edclipse Design System (Light/Dark Themes)      * Interactive Cue Editor & Audio Player  |  |
|  |  * State Management & Local Settings               * Real-Time Progress & Hardware Monitors |  |
|  +----------------------------------------------+----------------------------------------------+  |
|                                                 | (Tauri IPC / Typed Events)                      |
|  +----------------------------------------------v----------------------------------------------+  |
|  |                                TAURI V2 RUST DESKTOP HOST (CORE)                            |  |
|  |  * Window Management & Tray Integration            * Local SQLite / Secure Credential Store |  |
|  |  * Hardware Detection Engine (WMI / NVML)          * Controlled File Dialogs & Temp Manager |  |
|  |  * Subprocess Lifecycle Manager                    * Strict IPC Whitelist & Argument Valid. |  |
|  +----------------------+-----------------------------------------------+----------------------+  |
|                         | (Standard I/O / JSON Protocol)                | (Native Process Exec)   |
|  +----------------------v----------------------+  +---------------------v----------------------+  |
|  |         LOCAL PYTHON TRANSCRIPTION          |  |             FFMPEG MEDIA SUITE             |  |
|  |                  SIDECAR                    |  |                                            |  |
|  |  * Faster-Whisper / CTranslate2             |  |  * Audio Probe & Stream Inspection         |  |
|  |  * CPU Engine / NVIDIA CUDA Engine          |  |  * Mono 16kHz WAV Audio Extraction         |  |
|  |  * HuggingFace Model Cache & Validator      |  |  * Safe Subprocess Execution (No Shell)    |  |
|  +---------------------------------------------+  +--------------------------------------------+  |
+---------------------------------------------------------------------------------------------------+
                                                  | (TLS 1.3 Encrypted HTTPS - Phases D2+)
                                                  v
+---------------------------------------------------------------------------------------------------+
|                                 EDCLIPSE SERVER (PRODUCTION BACKEND)                              |
|  * Server-Authoritative RBAC 4.0               * PostgreSQL 16 Database                           |
|  * Bunny Stream Management API Integration     * Cryptographic Confirmation Tokens                |
|  * Device Registration & Session Revocation    * Immutable Audit Logging                          |
+---------------------------------------------------------------------------------------------------+
```

---

## 3. MODULAR NAVIGATION ARCHITECTURE (14 MODULES)

To support long-term product growth without cluttering the interface with disabled controls or fabricated mock data, Edclipse Desktop defines a scalable 14-module navigation hierarchy:

```
+---------------------------+-----------------------------------+-----------------------------------+
| Module Name               | Lifecycle Phase                   | Functional Responsibility         |
+---------------------------+-----------------------------------+-----------------------------------+
| 1. Overview               | Phase D1 (Local) / D4 (Server)    | System readiness, quick actions   |
| 2. AI Subtitle Studio     | Phase D1 (Local Implementation)   | Local media transcription & edit  |
| 3. Model Manager          | Phase D1 (Local Implementation)   | Whisper model download & cache    |
| 4. Local History          | Phase D1 (Local Implementation)   | Audit of local transcription jobs |
| 5. Hardware & Resources   | Phase D1 (Local Implementation)   | CPU/GPU specs, memory & thermals  |
| 6. Curriculum             | Phase D3 (Future Server Phase)    | Course, section, lecture editing  |
| 7. Video Library          | Phase D3 (Future Server Phase)    | Bunny Stream library & TUS upload |
| 8. Students               | Phase D4 (Future Server Phase)    | Learner profiles & enrollments    |
| 9. Memberships            | Phase D4 (Future Server Phase)    | Tier management & entitlements    |
| 10. Payments              | Phase D4 (Future Server Phase)    | Settlement audits & refunds       |
| 11. Support Center        | Phase D4 (Future Server Phase)    | Staff ticket queue & messaging    |
| 12. Staff & Permissions   | Phase D4 (Future Server Phase)    | RBAC 4.0 roles & device overrides |
| 13. AI Worker Network     | Phase D5 (Future Server Phase)    | Distributed transcription grid    |
| 14. Settings & About      | Phase D1 (Local) / D2 (Server)    | App preferences, updates, license |
+---------------------------+-----------------------------------+-----------------------------------+
```

> [!IMPORTANT]
> **Phase D1 Display Rule:** Only Phase D1 modules (Overview, AI Subtitle Studio, Model Manager, Local History, Hardware & Resources, Settings & About) appear as interactive navigation views. Future modules are cataloged in an informative "Roadmap" panel and strictly prevented from making unauthorized or fabricated network requests.

---

## 4. PROCESS LIFECYCLE & SIDECAR SUPERVISION

The desktop application strictly manages all child process lifecycles through the Rust desktop host:

1. **Subprocess Spawning:**
   - FFmpeg and Python sidecars are spawned using direct Windows Win32 API calls (`CreateProcessW`) with `CREATE_NO_WINDOW` flags.
   - Shell invocation (`cmd.exe /c` or `powershell.exe`) is forbidden to eliminate command-injection vulnerabilities.
2. **IPC Protocol:**
   - Communication between the Rust host and the Python sidecar occurs exclusively over anonymous standard input/output streams (`stdin` / `stdout`) using newline-delimited JSON RPC.
   - No local TCP/HTTP ports or WebSocket listeners are opened, preventing local port sniffing or cross-application request forgery on multi-user Windows machines.
3. **Clean Termination:**
   - Child processes are assigned to a Windows **Job Object** configured with `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`.
   - If the Tauri application closes, crashes, or is terminated via Task Manager, the Windows kernel guarantees immediate, automatic termination of all running Python and FFmpeg processes, preventing zombie/orphaned processes.
4. **Cancellation Handshake:**
   - User-initiated cancellation sends a structured `{"command": "cancel", "job_id": "..."}` message across `stdin`.
   - The Python sidecar intercepts the signal, interrupts CTranslate2 execution, cleans up temporary audio files, and emits a `CANCELLED` event before returning to idle.

---

## 5. HARDWARE DETECTION & RUNTIME ENGINE

The application inspects the host Windows environment through native Windows APIs and vendor utilities:

* **CPU & RAM:** Queried via WMI (`Win32_Processor`, `Win32_PhysicalMemory`) and Windows `GetSystemInfo` / `GlobalMemoryStatusEx`.
* **NVIDIA GPU Detection:** Queried via `nvidia-smi --query-gpu=... --format=csv,noheader,nounits` and dynamic runtime probing of `nvcuda.dll` / `nvml.dll`.
* **Three-Tier Hardware Verification Contract:**
  1. `GPU DETECTED`: Hardware presence confirmed in device manager / WMI.
  2. `GPU RUNTIME COMPATIBLE`: CUDA drivers, cuDNN DLLs, and CTranslate2 compute capabilities validated.
  3. `GPU TRANSCRIPTION VERIFIED`: End-to-end inference execution verified on sample audio.
* **CPU Fallback Guarantee:** If GPU detection or initialization fails, the engine seamlessly defaults to optimized CPU execution (using AVX2/AVX-512 vectorization and user-configurable thread pools).

---

## 6. MEDIA PROCESSING & TEMPORARY DATA STORAGE

1. **Explicit User Selection:** Only media files explicitly picked by the user through native Windows Open File Dialogs (`IFileDialog`) are processed. The application never scans personal directories or monitors folders.
2. **Pre-Flight Probing:** FFmpeg (`ffprobe`) inspects container validity, duration, audio codec, and sample rate. Damaged or audio-less files are rejected prior to model allocation.
3. **Audio Normalization:** FFmpeg extracts audio to a controlled temporary directory (`%LOCALAPPDATA%\EdclipseDesktop\temp`):
   ```bash
   ffmpeg -nostdin -i <input_file> -vn -ac 1 -ar 16000 -c:a pcm_s16le <temp_output.wav>
   ```
4. **Sanitized Housekeeping:** Temporary `.wav` chunks are automatically unlinked upon transcription completion, cancellation, or process exit. Original media files are treated as strictly read-only.
