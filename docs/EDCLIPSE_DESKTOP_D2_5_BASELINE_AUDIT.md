# EDCLIPSE DESKTOP CONTROL CENTER
# PHASE D2.5 — FORENSIC BASELINE AUDIT
## Comprehensive Read-Only Audit of Desktop Source Code, Auth State, RBAC 4.0 & UI Subsystems

---

## 1. AUDIT OVERVIEW & METHODOLOGY

- **Document:** Phase D2.5 Forensic Baseline Audit
- **Application Target:** `apps/edclipse-desktop/` (Tauri v2 + React 19 + TypeScript + Rust + Python Faster-Whisper)
- **Parent Platform:** Edclipse 7.0 LMS (`src/` Next.js + Prisma + PostgreSQL + RBAC 4.0)
- **Git Branch:** `feat/edclipse-7-0-phase-3-1-bunny-video-management`
- **Base Checkpoint:** `bc8bc8069878d54812ffe7b6bb06dac1cc79be0a`
- **Audit Date:** October 14, 2026
- **Status:** **BASELINE RECORDED — ZERO PRODUCTION IMPACT**

---

## 2. COMPREHENSIVE COMPONENT INVENTORY & CURRENT ARCHITECTURE

### 2.1 Current Desktop Views (`apps/edclipse-desktop/src/views/`)

| View File | Primary Role | Current State & Findings |
| :--- | :--- | :--- |
| [`OverviewView.tsx`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/apps/edclipse-desktop/src/views/OverviewView.tsx) | Application Homepage / Landing | Hardcoded for Phase D1 local transcription only. Displays static telemetry (`"16 GB GDDR7 VRAM"`, `"32 Logical Threads"`) and static cards. Does not adapt to authenticated staff session or display platform activity. |
| [`SubtitleStudioView.tsx`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/apps/edclipse-desktop/src/views/SubtitleStudioView.tsx) | Local AI Subtitle Studio | High-performance Faster-Whisper interface with drag-and-drop file picker, progress stages, cue list editor, search, timestamp adjustments, and VTT/SRT export. Works 100% offline. Minor UI contrast and dark-only styling issues. |
| [`ModelManagerView.tsx`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/apps/edclipse-desktop/src/views/ModelManagerView.tsx) | Whisper Model Cache Browser | Lists available models (tiny, base, small, medium, large-v3) with size, VRAM requirement, speed, and install status. Local disk introspection. |
| [`LocalHistoryView.tsx`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/apps/edclipse-desktop/src/views/LocalHistoryView.tsx) | Completed Job History | Table of past local transcriptions stored in `localStorage`/Tauri store. Displays filename, duration, model, accelerator, language, cue count, and export paths. |
| [`HardwareStatusView.tsx`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/apps/edclipse-desktop/src/views/HardwareStatusView.tsx) | Hardware Telemetry Inspection | Displays CPU model, thread count, Python runtime, CTranslate2 version, NVIDIA GPU name, VRAM, CUDA runtime, and verification status. |
| [`StaffAuthView.tsx`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/apps/edclipse-desktop/src/views/StaffAuthView.tsx) | Staff Identity & Device Trust | Dual-state view (Signed-Out vs Authenticated). Includes system browser login CTA, live 15m JWT TTL countdown, token rotation CTA, remote device revocation CTA, and RBAC 4.0 capability matrix. Contains both real loopback orchestration and a simulated test hook (`auto_auth`). |
| [`SettingsView.tsx`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/apps/edclipse-desktop/src/views/SettingsView.tsx) | Local Application Settings | Allows configuring default model, compute accelerator, export format, and CPU thread slider. Contains privacy explanation cards. **Defect:** Does not expose the Theme selector (`formData.theme`), leaving theme switching incomplete. |
| [`RoadmapView.tsx`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/apps/edclipse-desktop/src/views/RoadmapView.tsx) | Product Evolution Roadmap | Displays architectural timeline for Phases D1 through D6 (AI Studio, Auth/Device, Video Selector, Subtitle Sync, Network Orchestration, Packaging). |
| [`AboutView.tsx`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/apps/edclipse-desktop/src/views/AboutView.tsx) | Platform Credits & Architecture | Displays Edclipse Desktop Control Center build metadata, system specs, open-source stack credits (Tauri, Whisper, CTranslate2, FFmpeg, React). |

---

### 2.2 Shell & Navigation Structure (`Sidebar.tsx`, `TitleBar.tsx`, `App.tsx`)

1. **Current Sidebar (`Sidebar.tsx`):**
   - Fixed width (w-64), non-collapsible.
   - Section 1: Studio & Processing (Overview, Studio, Model Manager, Local History, Hardware, Staff & Identity).
   - Section 2: Platform Modules preview (Bunny Video Library, Curriculum Manager, Staff Audit Logs) hardcoded with mock capability keys (`"content.bulk_import"`, `"curriculum.manage"`, `"audit.view"`).
   - Section 3: System & Architecture (Future Roadmap, Settings, About).
   - Bottom Profile Pill: Displays user name, role, and online dot when authenticated.
   - **Gaps:** Non-collapsible; does not conform to standard Edclipse navigation grouping (HOME, CONTENT, MANAGEMENT, ADMINISTRATION, SYSTEM); lacks keyboard navigation and active state accessibility.
2. **Current TitleBar (`TitleBar.tsx`):**
   - Displays window title, static breadcrumb, accelerator pill, offline private badge, and theme toggle button.
   - **Gaps:** Breadcrumb is hardcoded text (`Phase D2: Staff Auth & Device Trust`), not dynamic to the active view; theme toggle switches state but styling throughout the app is hardcoded dark (`bg-zinc-950`).
3. **Current View State Management (`App.tsx`):**
   - Uses hash-based routing (`window.location.hash`) with synchronization for deep links and test harnesses.
   - Loads hardware probe, model list, history, and secure session on mount.

---

## 3. AUTHENTICATION & DEVICE TRUST FORENSIC AUDIT

### 3.1 Backend Server Implementation Status (`src/lib/desktop-auth.ts`)
- **PKCE Implementation:** Compliant with RFC 7636. S256 derivation (`BASE64URL(SHA256(ASCII(verifier)))`) and constant-time verification using `crypto.timingSafeEqual`.
- **Authorization Codes:** High-entropy (`edc_code_*`), 2-minute TTL, single-use atomic consumption, anti-replay guaranteed.
- **Access Tokens:** 15-minute (900s) HS256 JWTs signed using server `SESSION_SECRET` with claims `tokenType: "DESKTOP_ACCESS"`, `userId`, `email`, `role`, `deviceId`, and `clientDeviceId`.
- **Refresh Tokens:** Rotating 30-day tokens (`edc_rt_*`). SHA-256 hashed in storage. Replaying old tokens fails closed.
- **Device Trust & Remote Revocation:** Devices registered with hardware label, OS version, app version, IP. Revoking device status sets `REVOKED`, halting token refresh and causing `requireDesktopStaff` API requests to reject with HTTP 403 `DEVICE_REVOKED` in 0 seconds.
- **Backend Test Suite Status:** `apps/edclipse-desktop/tests/test_d2_auth_suite.ts` verified all 38 backend security and protocol invariants with 100% pass rate.

### 3.2 Desktop Client Implementation Status (`desktopAuth.ts` & `lib.rs`)
- **Tauri Loopback Listener:** `start_auth_listener` in `apps/edclipse-desktop/src-tauri/src/lib.rs` dynamically binds to `127.0.0.1:0`, spaws a background TCP thread, parses incoming `GET /callback?code=...&state=...`, validates CSRF state token, emits HTML success page, and shuts down the socket.
- **Client PKCE:** Uses standard Web Crypto API (`window.crypto.subtle`) for high-entropy verifier generation and challenge derivation.
- **Secure Persistence:** Implements Tauri IPC commands `save_secure_session`, `load_secure_session`, and `clear_secure_session`.
- **Staging / Test Simulation Hook:**
  - `StaffAuthView.tsx` includes an automated test hook: if `window.location.hash.includes("auto_auth")` is present, it invokes `handleSimulateLogin()`.
  - `desktopAuth.ts` exports `MOCK_STAFF_PROFILE` (Dr. Alex Vance, Administrator), `MOCK_DEVICE_INFO`, and `MOCK_STAFF_CAPABILITIES`.
  - **FORENSIC AUDIT CLASSIFICATION (Mandatory Honesty Rule):**
    - The server-side authentication engine (`src/lib/desktop-auth.ts`) is fully implemented and cryptographically verified by 38/38 automated tests.
    - The native Tauri TCP loopback listener (`src-tauri/src/lib.rs`) is fully compiled and functional.
    - However, the headless UI verification screenshots (e.g. Screenshot 53) were captured via the headless browser harness using `auto_auth` simulation because automated headless Chrome cannot interactively type passwords into a live browser or satisfy WebAuthn hardware keys.
    - **Classification:** Staging interactive browser callback flow is architecturally wired and unit tested, but headless UI verification relies on mock fixtures. In Phase D2.5, development-only simulated modes must be clearly labeled, and production builds must disable simulated administrator access.

---

## 4. RBAC 4.0 INTEGRATION AUDIT

### 4.1 Backend Authority
- RBAC 4.0 remains the sole authoritative source of truth.
- `loadUserContext40` in `src/lib/permissions/service-4-0.ts` loads durable user records from PostgreSQL, including role, status, branch ceiling, and personal overrides.
- `evaluateAllEffectiveCapabilities40` in `src/lib/permissions/effective-4-0.ts` evaluates all capabilities deterministically.
- `resolveStaffCapabilities(userId)` in `src/lib/desktop-auth.ts` exports the full capability snapshot to the desktop app upon login and refresh.

### 4.2 Desktop Client Discrepancies (To Correct in D2.5)
1. **Capability Key Naming:**
   - In `desktopAuth.ts`, `MOCK_STAFF_CAPABILITIES` defined shorthand keys:
     `"subtitles.manage"`, `"curriculum.manage"`, `"content.bulk_import"`, `"users.view"`, `"audit.view"`, `"staff.view"`.
   - The canonical RBAC 4.0 registry (`src/lib/permissions/capability-registry-4-0.ts`) defines standardized hierarchical keys:
     - `content.curriculum.subtitles.manage`
     - `content.curriculum.view`
     - `content.curriculum.video.bulk_import`
     - `users.directory.view`
     - `security.audit.view`
     - `staff.roster.view`
   - **Correction in D2.5:** Align all desktop capability checks strictly with canonical 4.0 capability IDs. Never invent or use shorthand capability aliases.
2. **Platform Module Status:**
   - In `Sidebar.tsx`, items for Video Library, Curriculum Manager, and Staff Audit Logs were labeled `ACTIVE` when the user had the corresponding capability.
   - However, the actual UI views for those modules belong to future phases (D3, D4, etc.)!
   - **Correction in D2.5:** In accordance with the prompt directive (*"Do not label unimplemented modules ACTIVE. Use clearly marked placeholders where functionality belongs to future phases"*), unimplemented platform modules must be clearly presented with their target phase badge (e.g. `Phase D3`, `Phase D4`) and an informative placeholder screen explaining the authorized capability requirement.

---

## 5. UI/UX, DESIGN SYSTEM & ACCESSIBILITY AUDIT

| Area | Current Implementation | Identified Defects / Limitations |
| :--- | :--- | :--- |
| **Theme System** | `darkMode: "class"` configured in Tailwind; toggle button exists in `TitleBar.tsx`. | **Critical Defect:** Hardcoded `bg-zinc-950` and `text-zinc-100` across `index.css`, `App.tsx`, `Sidebar.tsx`, and all view cards. Toggling the theme removes `dark` from `<html>`, but elements remain dark. Light theme is non-functional. |
| **Color System** | Ad-hoc Tailwind utility classes (`bg-zinc-900/50`, `border-zinc-800`, `text-violet-400`). | No centralized design tokens or semantic color variables. Inconsistent border opacities and surface backgrounds. |
| **Typography** | Default sans-serif (`Inter` fallback) with JetBrains Mono for cues and stats. | Inconsistent heading scales across views. Tabular numbers (`tabular-nums`) not consistently applied to timestamps, progress percentages, and file sizes. |
| **Spacing & Density** | Scattered padding (`p-4`, `p-6`, `p-5`) with no unified spacing scale. | Unbalanced density; some cards have large empty regions while cue editors are cramped. |
| **Components** | No shared component library. Every view individually styles buttons, inputs, cards, and modal badges. | Duplicate button styling, divergent badge treatments, duplicate search inputs, lack of shared empty states, skeletons, and permission-denied views. |
| **Keyboard Accessibility** | Native HTML buttons, but missing explicit focus rings (`focus-visible:ring-2`). | Cannot navigate cleanly via Tab key; lack of ARIA labels on icon-only buttons (`RefreshCw`, `Sun`/`Moon`). |
| **Window Scaling & High DPI**| Hardcoded pixel constraints in some layouts. | At 125% and 150% Windows scaling, text overflow can occur in status pills. |

---

## 6. LOCAL AI PROCESSING AUDIT (PHASE D1 PRESERVATION)

- **Transcription Runtime:** Python Faster-Whisper embedded in `apps/edclipse-desktop/sidecar/venv/`.
- **Audio Extraction:** Native PyAV (`av.open`) extracting 16kHz mono PCM directly in-memory from video containers (.mp4, .mkv, .mov, .webm, .ts).
- **GPU Inference:** CTranslate2 CUDA float16 on NVIDIA GeForce RTX 5080 (16 GB GDDR7 VRAM, compute capability 12.0).
- **CPU Fallback:** CTranslate2 CPU int8 on AMD Ryzen 9 9950X3D (32 logical threads).
- **Process Supervision:** Native Rust `Command::new` spawning `engine.py`, reading JSON progress lines via stdout, and cleanly terminating child processes on cancellation or application exit (zero orphaned processes).
- **Subtitle Output:** WebVTT and SubRip SRT compatible with Edclipse LMS parser (`src/lib/subtitles.ts`).
- **Audit Conclusion:** The local AI engine is stable, performant, and 100% offline. **Phase D2.5 must preserve this engine without modification to its core execution logic.**

---

## 7. BASELINE TEST EXECUTION RECORD

The following baseline test suites were executed and verified prior to any code modifications:

1. **Phase D2 Security & Authentication Suite:**
   - Command: `cmd.exe /c "npx tsx apps/edclipse-desktop/tests/test_d2_auth_suite.ts"`
   - Result: **38 / 38 Tests Passed (100%)**
   - Verified: PKCE derivation, auth code lifecycle, student rejection, refresh token rotation, device revocation, RBAC 4.0 resolution, offline studio regression.
2. **Phase 3.1E-1 LMS Subtitle Integration Suite:**
   - Command: `cmd.exe /c "npx tsx scripts/test_edclipse_7_0_phase_3_1e1.ts"`
   - Result: **70 / 70 Tests Passed (100%)**
   - Verified: Subtitle parsing, UTF-8 sanitization, Bunny API client, shared GUID protection, HMAC token security.
3. **Root Platform Type Check:**
   - Command: `cmd.exe /c "npx tsc --noEmit"`
   - Result: **0 TypeScript Errors**
4. **Desktop Frontend Build:**
   - Command: `cmd.exe /c "npm run build"` in `apps/edclipse-desktop/`
   - Result: **0 TypeScript/Vite Errors** (1951 modules transformed in 1.50s)
5. **Desktop Rust Backend Check:**
   - Command: `cmd.exe /c "cargo check"` in `apps/edclipse-desktop/src-tauri/`
   - Result: **0 Rust Compiler Errors** (Finished `dev` profile in 0.28s)

---

## 8. NON-NEGOTIABLE PRESERVATION INVARIANTS FOR PHASE D2.5

1. **RBAC 4.0 Invariance:** Do not alter role defaults, branch ceilings, or personal ALLOW/DENY rules in `src/lib/permissions/`.
2. **Zero Password Invariance:** Do not add password fields to the desktop app.
3. **Zero LocalStorage Tokens:** Keep access and refresh tokens in native Rust memory or secure storage.
4. **Offline Studio Invariance:** Keep Subtitle Studio 100% functional without internet or staff login.
5. **No Production Database Connections:** Desktop client connects only to authorized HTTP endpoints.
6. **No Phantom Permissions:** Only use canonical capability IDs registered in `CAPABILITY_REGISTRY_4_0`.
7. **Git & Deployment Safety:** Zero unreviewed commits, zero git pushes, zero production deployments.
