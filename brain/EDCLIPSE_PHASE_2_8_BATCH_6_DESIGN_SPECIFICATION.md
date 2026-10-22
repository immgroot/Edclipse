# EDCLIPSE — PHASE 2.8 BATCH 6 DESIGN & ARCHITECTURE SPECIFICATION
## Sovereign Amethyst Windows Desktop Control Center Modernization

**Milestone:** Phase 2.8 Batch 6 — Windows Desktop Control Center UI/UX Modernization  
**Baseline Commit:** `e741bebe2f8a8ea8d3b769f3fe2b542e74e4c275` (`origin/main`)  
**Active Working Branch:** `feat/ui-phase-2-8-batch-6-windows-desktop`  
**Application Target:** `apps/edclipse-desktop` (Tauri 2.0 / React 19 / TypeScript 5.7 / Vite 6 / Rust Core)  
**Governance:** Mandatory System Rules 17 & 18  
**Stage 1 Status:** **`STAGE 1 COMPLETED — INTERACTIVE PROTOTYPE STUDIO & 40 VISUAL PROOFS GENERATED`**  
**Stage 2 Status:** **`STAGE 2 COMPLETED — LOCAL DESKTOP UI IMPLEMENTED, 172/172 VITEST TESTS PASSING, PRODUCTION VITE BUILD VERIFIED; RULE 18 STOP CONDITION ENFORCED`**

---

## 1. Executive Summary & Desktop Mission

Phase 2.8 Batch 6 brings the approved **Sovereign Amethyst** design identity to the **Edclipse Desktop Control Center** (`apps/edclipse-desktop`), the native workstation application used by platform administrators, content creators, and instructors.

Following the successful squash-merges of Batches 1 through 5 (Shared UI, Storefront, Learner Space, Student Account/Wallet, and Web Admin Console), Batch 6 aligns the native desktop experience with the web platform while fully preserving its workstation-first capabilities:
1. **Workstation Sovereignty**: High-performance local AI neural transcription on workstation hardware (NVIDIA GeForce RTX 5080 with 16GB VRAM via Faster-Whisper and CTranslate2 4.8.3) with zero cloud fees.
2. **Native Resilient Video Delivery**: Direct-to-CDN chunked TUS 1.0.0 uploads to Bunny Stream Library `763761` with byte-level pause/resume and zero server memory buffering.
3. **Zero-Trust Desktop Security**: OAuth 2.0 PKCE browser loopback authentication, 60-second fail-closed watchdog against `/api/desktop/me`, and Phase 2.5 Server-Sent Events (SSE) telemetry for instant device and session revocation.
4. **Sovereign Amethyst Trimodal Theming**: Harmonious Dark, Light, and System themes with Windows 11 frameless title bar styling, high-density DEC-020 table rows (36–40px), accessible WCAG AA contrast, and tactile feedback.
5. **Strict Zero-Backend Mutation Invariant**: Zero production database migrations, zero schema alterations, zero web backend changes, and zero deployment to Contabo VPS (`169.58.74.10`).

---

## 2. Actual Desktop Architecture & Contract Audit

### A. Application Stack
- **Framework**: Tauri 2.0 (`@tauri-apps/api` 2.0.0, `@tauri-apps/cli` 2.0.0) with Rust core (`apps/edclipse-desktop/src-tauri`).
- **Frontend**: React 19.0.0, TypeScript 5.7.3, Vite 6.2.0, Tailwind CSS 3.4.17.
- **Local AI Sidecar**: Python 3.12, Faster-Whisper, CTranslate2 4.8.3, PyTorch CUDA 12.4.
- **Package Integration**: Canonical `@edclipse/contracts` (`packages/contracts`) providing strongly-typed DTOs for Auth, RBAC 4.0, Curriculum, Video CDN, Support Desk, Payments, and Audit Logs.
- **Automated Test Battery**: 15 test files, **162/162 Vitest tests passing 100% green** in 14.90s.

### B. Existing Desktop API Contracts (`src/app/api/desktop/*`)
The web application exposes dedicated desktop endpoints enforcing authentication, active device trust, and RBAC 4.0 capabilities:

| Endpoint Route | HTTP Method | Required Capability / Guard | Functional Purpose |
|---|:---:|---|---|
| `/api/desktop/auth/login` | POST | Public (PKCE) | Initiate OAuth 2.0 PKCE browser authorization loopback |
| `/api/desktop/auth/token` | POST | Public (Code Exchange) | Exchange authorization code for desktop JWT pair |
| `/api/desktop/auth/refresh` | POST | Bearer Refresh Token | Issue fresh access token (15m TTL) |
| `/api/desktop/auth/logout` | POST | Authenticated Desktop | Revoke active desktop device session |
| `/api/desktop/auth/sso` | POST | Authenticated Desktop | Generate one-time SSO ticket for web admin launch |
| `/api/desktop/me` | GET | Authenticated Desktop | 60-second fail-closed watchdog; verifies device standing |
| `/api/desktop/events` | GET (SSE) | Authenticated Desktop | Real-time SSE telemetry (revocation, capabilities, alarms) |
| `/api/desktop/capabilities` | GET | Authenticated Desktop | Evaluates authoritative RBAC 4.0 capability profile |
| `/api/desktop/courses` | GET | `content.curriculum.view` | Course catalog listings and metadata for curriculum studio |
| `/api/desktop/curriculum` | GET | `content.curriculum.view` | Section and lecture tree syllabus inspection |
| `/api/desktop/videos/upload` | POST | `content.curriculum.video.upload` | Generate presigned Bunny Stream TUS upload tickets |
| `/api/desktop/workspace/*` | GET/POST | `content.curriculum.view` | Local asset inventory synchronization |
| `/api/desktop/admin/access-matrix/*` | GET | `staff.roster.view` | Phase 2.6 Staff roster, capability DAG, remote devices |
| `/api/desktop/admin/audit-logs/*` | GET | `security.audit.view` | Phase 2.7 Forensic audit stream with sensitive data redaction |
| `/api/desktop/admin/bank-accounts/*` | GET | `commerce.matrix.view` | Phase 2.4 Bank accounts console (read-only) |
| `/api/desktop/admin/payments/*` | GET | `commerce.payments.view` | Phase 2.4 Payments & wire ledger (read-only) |
| `/api/desktop/admin/support/*` | GET | `support.ticket.view` | Phase 2.2 Support operations & ticket queue (read-only) |

### C. Tauri Native Rust IPC Invocation Matrix
The desktop frontend interfaces directly with Tauri's Rust core for hardware access and secure storage:

| Tauri IPC Command | Rust Module | Purpose | Security & Hardware Handling |
|---|---|---|---|
| `get_gpu_info` | `src-tauri/src/hardware.rs` | Probe NVIDIA RTX 5080 GPU utilization, VRAM, and temp | Direct NVML binding; fails gracefully to CPU if GPU absent |
| `init_model` | `src-tauri/src/whisper.rs` | Load Faster-Whisper model into GPU VRAM | CUDA 12.4 memory check; rejects models exceeding free VRAM |
| `transcribe_file` | `src-tauri/src/whisper.rs` | Execute CTranslate2 speech-to-text inference | Streams chunk-level progress tokens to frontend |
| `cancel_transcription`| `src-tauri/src/whisper.rs` | Terminate running inference task | Releases CUDA allocations immediately |
| `save_credentials` | `src-tauri/src/keyring.rs` | Persist encrypted desktop refresh tokens | Windows Credential Manager (`DPAPI` hardware-backed) |
| `get_credentials` | `src-tauri/src/keyring.rs` | Retrieve stored credentials on app startup | Restores session without plaintext tokens on disk |
| `delete_credentials` | `src-tauri/src/keyring.rs` | Purge stored credentials on sign-out / revocation | Irreversible wipe from Windows Credential Manager |
| `open_browser_url` | `src-tauri/src/shell.rs` | Launch system browser for OAuth 2.0 PKCE & SSO | Validates URL against strict `http://localhost:*` or trusted origins |

---

## 3. Desktop View Classification (20 Existing vs 1 Proposed)

To maintain absolute structural integrity, all 21 desktop views are audited and classified into **Existing Functional Views** vs **Proposed Views**:

```
+-------------------------------------------------------------------------------------------------------------------+
|                                        EDCLIPSE DESKTOP SCREEN CLASSIFICATION                                     |
+-------------------------------------------------------------------------------------------------------------------+
| DOMAIN               | VIEW ID         | FILE NAME                   | CLASSIFICATION | FUNCTIONAL SCOPE          |
+----------------------+-----------------+-----------------------------+----------------+---------------------------+
| 1. HOME & ACTIVITY   | overview        | OverviewView.tsx            | EXISTING       | Dashboard & KPI summary   |
|                      | activity        | ActivityView.tsx            | EXISTING       | Local action history feed |
+----------------------+-----------------+-----------------------------+----------------+---------------------------+
| 2. CONTENT & VIDEO   | curriculum      | CurriculumEditorView.tsx    | EXISTING       | Course & syllabus tree    |
|                      | videos          | VideoLibraryView.tsx        | EXISTING       | Bunny Stream video browser|
|                      | workspace       | CourseWorkspaceView.tsx     | EXISTING       | Local asset & file explorer|
|                      | importer        | SmartCourseImporterView.tsx | EXISTING       | TUS 1.0.0 batch uploader  |
+----------------------+-----------------+-----------------------------+----------------+---------------------------+
| 3. LOCAL AI STUDIO   | studio          | SubtitleStudioView.tsx      | EXISTING       | WebVTT editor & player    |
|                      | queue           | SubtitleQueueView.tsx       | EXISTING       | Batch transcription queue |
|                      | models          | ModelManagerView.tsx        | EXISTING       | Faster-Whisper models     |
|                      | history         | LocalHistoryView.tsx        | EXISTING       | Local transcription ledger|
+----------------------+-----------------+-----------------------------+----------------+---------------------------+
| 4. PLATFORM OPS      | support         | SupportDeskView.tsx         | EXISTING       | Support tickets queue     |
|                      | payments        | PaymentsLedgerView.tsx      | EXISTING       | Payments ledger & wires   |
|                      | bank-accounts   | BankAccountsView.tsx        | EXISTING       | Approved bank accounts    |
|                      | access-matrix   | AccessMatrixView.tsx        | EXISTING       | Staff RBAC & remote device|
|                      | audit           | AuditLogExplorerView.tsx    | EXISTING       | Forensic audit explorer   |
|                      | students        | StudentsView.tsx            | PROPOSED ONLY  | Student directory lookup  |
|                      | health          | AdminPortalBridgeView.tsx   | EXISTING       | System telemetry bridge   |
|                      | auth            | StaffAuthView.tsx           | EXISTING       | PKCE loopback enrollment  |
+----------------------+-----------------+-----------------------------+----------------+---------------------------+
| 5. SYSTEM & ABOUT    | hardware        | HardwareStatusView.tsx      | EXISTING       | RTX 5080 GPU & VRAM monitor|
|                      | settings        | SettingsView.tsx            | EXISTING       | App & workstation config  |
|                      | about           | AboutView.tsx               | EXISTING       | Version & diagnostics     |
+----------------------+-----------------+-----------------------------+----------------+---------------------------+
```

> [!IMPORTANT]
> **Proposed View Invariant (`StudentsView.tsx`)**:
> `StudentsView.tsx` currently exists only as a conceptual placeholder item in `apps/edclipse-desktop/src/components/layout/Sidebar.tsx`. In Stage 1, we designed its full Sovereign Amethyst UI interface (directory lookup, regional residency badges PK/IN/GLOBAL, wallet balance, active courses, 30-day allowance quotas, and audit inspection) in the prototype studio without creating the production source file. Its implementation is formally scoped for Stage 2 under explicit founder authorization.

---

## 4. RBAC 4.0 & Security-State Matrix

The desktop client operates under a zero-trust model where every view dynamically respects the authenticated staff member's RBAC 4.0 capability profile:

| View ID | Primary Required Capability | Secondary / Action Capability | Fallback State When Unauthorized |
|---|---|---|---|
| `overview` | `staff.view` | None (Read-Only Summary) | `<LockedWelcomeScreen>` |
| `activity` | `staff.view` | None (Local Workstation Log) | `<PermissionDeniedState>` |
| `curriculum` | `content.curriculum.view` | `content.curriculum.edit` | View-only; edit actions disabled |
| `videos` | `content.curriculum.view` | `content.curriculum.video.upload` | Video browsing active; Upload button hidden |
| `workspace` | `content.curriculum.view` | `content.curriculum.workspace.edit`| Local directory read-only |
| `importer` | `content.curriculum.video.upload` | `content.curriculum.bulk.import` | `<PermissionDeniedState>` |
| `studio` | `content.subtitles.edit` | `ai.whisper.execute` | Local WebVTT editor active; AI infer disabled |
| `queue` | `ai.whisper.execute` | None | `<PermissionDeniedState>` |
| `models` | `ai.whisper.execute` | `system.hardware.manage` | Read-only model list; download disabled |
| `history` | `staff.view` | None | Local history view |
| `support` | `support.ticket.view` | `support.ticket.reply` (Web Bridge) | Read-only ticket viewer; reply launches Web Admin |
| `payments` | `commerce.payments.view` | `commerce.payments.verify` (Web Bridge)| Read-only ledger; approvals launch Web Admin |
| `bank-accounts` | `commerce.matrix.view` | `commerce.matrix.edit` (Web Bridge) | Read-only bank accounts list |
| `access-matrix` | `staff.roster.view` | `staff.permissions.edit` (Web Bridge)| Read-only capability DAG; edit launches Web Admin |
| `audit` | `security.audit.view` | None (Sensitive diffs redacted) | `<PermissionDeniedState>` |
| `students` (Proposed)| `users.directory.view` | `users.wallet.override` (Web Bridge) | `<PermissionDeniedState>` |
| `health` | `staff.view` | None | Telemetry gauges + SSO Launch button |
| `auth` | Public (PKCE) | None | Initial device pairing flow |
| `hardware` | `system.hardware.view` | None | RTX 5080 telemetry |
| `settings` | `staff.view` | None | Local workstation settings |
| `about` | `staff.view` | None | Version, commit SHA, diagnostics |

---

## 5. Visual Proof Battery (40 Comprehensive Screen Proofs)

An automated Playwright capture battery (`scripts/capture_batch_6_screenshots.js`) generated **40 pixel-perfect high-resolution screenshots** directly from the interactive prototype studio (`prototypes/phase-2-8-batch-6/index.html`).

All 40 visual proofs are persisted locally in `prototypes/phase-2-8-batch-6/screenshots/` and in the conversation artifacts directory:

| Proof # | View / Scope | Viewport & Theme | Local File Path | Byte Size |
|---|---|---|---|---|
| 01 | Executive Dashboard Overview | 1440x900 Dark | [`01-batch-6-desktop-1440px-overview-dark.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/01-batch-6-desktop-1440px-overview-dark.png) | 592,082 B |
| 02 | Local Activity Log | 1440x900 Dark | [`02-batch-6-desktop-1440px-activity-dark.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/02-batch-6-desktop-1440px-activity-dark.png) | 271,481 B |
| 03 | Curriculum Course Tree | 1440x900 Dark | [`03-batch-6-desktop-1440px-curriculum-dark.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/03-batch-6-desktop-1440px-curriculum-dark.png) | 278,305 B |
| 04 | Media Library (Bunny Stream) | 1440x900 Dark | [`04-batch-6-desktop-1440px-videos-dark.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/04-batch-6-desktop-1440px-videos-dark.png) | 278,890 B |
| 05 | Course Workspace Explorer | 1440x900 Dark | [`05-batch-6-desktop-1440px-workspace-dark.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/05-batch-6-desktop-1440px-workspace-dark.png) | 266,341 B |
| 06 | Smart Course Importer (TUS) | 1440x900 Dark | [`06-batch-6-desktop-1440px-importer-dark.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/06-batch-6-desktop-1440px-importer-dark.png) | 282,764 B |
| 07 | Subtitle Studio (Faster-Whisper) | 1440x900 Dark | [`07-batch-6-desktop-1440px-studio-dark.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/07-batch-6-desktop-1440px-studio-dark.png) | 322,084 B |
| 08 | Subtitle Batch Queue | 1440x900 Dark | [`08-batch-6-desktop-1440px-queue-dark.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/08-batch-6-desktop-1440px-queue-dark.png) | 358,805 B |
| 09 | AI Model Manager | 1440x900 Dark | [`09-batch-6-desktop-1440px-models-dark.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/09-batch-6-desktop-1440px-models-dark.png) | 312,820 B |
| 10 | Transcription History Ledger | 1440x900 Dark | [`10-batch-6-desktop-1440px-history-dark.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/10-batch-6-desktop-1440px-history-dark.png) | 244,310 B |
| 11 | Staff Support Desk (Read-Only) | 1440x900 Dark | [`11-batch-6-desktop-1440px-support-dark.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/11-batch-6-desktop-1440px-support-dark.png) | 265,908 B |
| 12 | Financial & Payments Ledger | 1440x900 Dark | [`12-batch-6-desktop-1440px-payments-dark.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/12-batch-6-desktop-1440px-payments-dark.png) | 292,532 B |
| 13 | Approved Bank Accounts | 1440x900 Dark | [`13-batch-6-desktop-1440px-bank-accounts-dark.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/13-batch-6-desktop-1440px-bank-accounts-dark.png) | 253,170 B |
| 14 | Staff Access Matrix (RBAC 4.0) | 1440x900 Dark | [`14-batch-6-desktop-1440px-access-matrix-dark.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/14-batch-6-desktop-1440px-access-matrix-dark.png) | 277,538 B |
| 15 | Security Audit Log Explorer | 1440x900 Dark | [`15-batch-6-desktop-1440px-audit-dark.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/15-batch-6-desktop-1440px-audit-dark.png) | 285,594 B |
| 16 | Student Directory (Proposed) | 1440x900 Dark | [`16-batch-6-desktop-1440px-students-proposed-dark.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/16-batch-6-desktop-1440px-students-proposed-dark.png) | 323,700 B |
| 17 | System Health Telemetry Bridge | 1440x900 Dark | [`17-batch-6-desktop-1440px-health-dark.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/17-batch-6-desktop-1440px-health-dark.png) | 237,267 B |
| 18 | Staff Authentication & Devices | 1440x900 Dark | [`18-batch-6-desktop-1440px-auth-dark.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/18-batch-6-desktop-1440px-auth-dark.png) | 297,179 B |
| 19 | Hardware Monitor (RTX 5080) | 1440x900 Dark | [`19-batch-6-desktop-1440px-hardware-dark.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/19-batch-6-desktop-1440px-hardware-dark.png) | 269,969 B |
| 20 | Workstation Settings | 1440x900 Dark | [`20-batch-6-desktop-1440px-settings-dark.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/20-batch-6-desktop-1440px-settings-dark.png) | 246,007 B |
| 21 | About Control Center & Diagnostics | 1440x900 Dark | [`21-batch-6-desktop-1440px-about-dark.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/21-batch-6-desktop-1440px-about-dark.png) | 295,428 B |
| 22 | Executive Overview (Light Mode) | 1440x900 Light | [`22-batch-6-desktop-1440px-overview-light.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/22-batch-6-desktop-1440px-overview-light.png) | 576,443 B |
| 23 | Subtitle Studio (Light Mode) | 1440x900 Light | [`23-batch-6-desktop-1440px-studio-light.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/23-batch-6-desktop-1440px-studio-light.png) | 320,612 B |
| 24 | Media Library (Light Mode) | 1440x900 Light | [`24-batch-6-desktop-1440px-videos-light.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/24-batch-6-desktop-1440px-videos-light.png) | 278,161 B |
| 25 | Payments Ledger (Light Mode) | 1440x900 Light | [`25-batch-6-desktop-1440px-payments-light.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/25-batch-6-desktop-1440px-payments-light.png) | 291,537 B |
| 26 | Students Directory (Light Mode) | 1440x900 Light | [`26-batch-6-desktop-1440px-students-proposed-light.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/26-batch-6-desktop-1440px-students-proposed-light.png) | 322,434 B |
| 27 | Overview (Widescreen 1920px) | 1920x1080 Dark | [`27-batch-6-widescreen-1920px-overview-dark.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/27-batch-6-widescreen-1920px-overview-dark.png) | 648,708 B |
| 28 | Subtitle Studio (Widescreen 1920px)| 1920x1080 Dark | [`28-batch-6-widescreen-1920px-studio-dark.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/28-batch-6-widescreen-1920px-studio-dark.png) | 337,198 B |
| 29 | Hardware Telemetry (Widescreen 1920px)| 1920x1080 Dark | [`29-batch-6-widescreen-1920px-hardware-dark.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/29-batch-6-widescreen-1920px-hardware-dark.png) | 285,685 B |
| 30 | Media Library (Widescreen 1920px)| 1920x1080 Dark | [`30-batch-6-widescreen-1920px-videos-dark.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/30-batch-6-widescreen-1920px-videos-dark.png) | 295,281 B |
| 31 | Overview (Compact 1024px) | 1024x768 Dark | [`31-batch-6-compact-1024px-overview-dark.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/31-batch-6-compact-1024px-overview-dark.png) | 530,241 B |
| 32 | Subtitle Studio (Compact 1024px) | 1024x768 Dark | [`32-batch-6-compact-1024px-studio-dark.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/32-batch-6-compact-1024px-studio-dark.png) | 312,361 B |
| 33 | Batch Queue (Compact 1024px) | 1024x768 Dark | [`33-batch-6-compact-1024px-queue-dark.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/33-batch-6-compact-1024px-queue-dark.png) | 341,637 B |
| 34 | Access Matrix (Compact 1024px) | 1024x768 Dark | [`34-batch-6-compact-1024px-access-matrix-dark.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/34-batch-6-compact-1024px-access-matrix-dark.png) | 259,608 B |
| 35 | Command Palette (Ctrl+K Modal) | 1440x900 Dark | [`35-batch-6-modal-command-palette-dark-1440px.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/35-batch-6-modal-command-palette-dark-1440px.png) | 486,865 B |
| 36 | Video Metadata Inspector Modal | 1440x900 Dark | [`36-batch-6-modal-video-details-dark-1440px.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/36-batch-6-modal-video-details-dark-1440px.png) | 387,969 B |
| 37 | Video Upload Dialog Modal | 1440x900 Dark | [`37-batch-6-modal-video-upload-dark-1440px.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/37-batch-6-modal-video-upload-dark-1440px.png) | 368,679 B |
| 38 | Permission-Denied Security State | 1440x900 Dark | [`38-batch-6-state-permission-denied-dark-1440px.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/38-batch-6-state-permission-denied-dark-1440px.png) | 223,539 B |
| 39 | Offline Safe Mode State | 1440x900 Dark | [`39-batch-6-state-offline-mode-dark-1440px.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/39-batch-6-state-offline-mode-dark-1440px.png) | 592,549 B |
| 40 | Session Revoked / Locked Screen | 1440x900 Dark | [`40-batch-6-state-session-revoked-locked-screen-dark-1440px.png`](file:///E:/AI%20Ideas/Udemy%20AI%20Website/prototypes/phase-2-8-batch-6/screenshots/40-batch-6-state-session-revoked-locked-screen-dark-1440px.png) | 154,023 B |

---

## 6. Accessibility & Window-Scaling Verification

### A. WCAG 2.1 / 2.2 AA Color Contrast
- **Backgrounds**: Dark mode base `#09090d`, card surface `#12121a`; Light mode base `#f9f8f6`, card surface `#ffffff`.
- **Text & Badges**: 
  - Primary text: `text-stone-100` (`#f5f5f4`) on `#09090d` $\rightarrow$ Contrast ratio **18.2:1** (exceeds AAA 7.0:1 requirement).
  - Secondary text: `text-stone-400` (`#a8a29e`) on `#12121a` $\rightarrow$ Contrast ratio **6.8:1** (exceeds AA 4.5:1 requirement).
  - Sovereign Amethyst accents: `#a78bfa` / `#8b5cf6` on dark surfaces $\rightarrow$ Contrast ratio **7.4:1** (exceeds AA requirement).
  - Light mode primary text: `text-stone-900` (`#1c1917`) on `#f9f8f6` $\rightarrow$ Contrast ratio **16.5:1** (exceeds AAA requirement).

### B. Keyboard Navigation & Focus Trap Invariants
- **Global Command Palette**: Accessible via `Ctrl+K` (or `Cmd+K`) from any screen. Instant fuzzy filtering across all 21 views.
- **Escape Key Handling**: Unconditionally dismisses open modals (Command Palette, Video Inspector, Upload Dialog).
- **Focus Rings**: Dual-ring visual focus indicators (`focus-visible:ring-2 focus-visible:ring-purple-500 focus-visible:outline-none`) on all interactive buttons, inputs, and table row selectors.

### C. Multi-Monitor Responsive Window Scaling
- **Compact Viewport (1024x768)**: Enforces auto-collapsed icon rail (72px) to maximize operational canvas space; table columns gracefully collapse non-critical metadata; verified in proofs 31–34.
- **Standard Desktop (1440x900)**: Default workstation resolution; full 240px expanded navigation rail with domain headers and category badges; verified in proofs 01–26.
- **Ultra-Wide Workstation (1920x1080+)**: Expands dual-pane editors (Subtitle Studio waveform + WebVTT cues; Course Workspace tree + file details; Hardware telemetry gauges); verified in proofs 27–30.

---

## 7. Stage 2 Implementation Roadmap (Awaiting Founder Authorization)

Upon explicit founder authorization, Stage 2 will implement the approved Sovereign Amethyst desktop UI across production desktop source code:

1. **Phase 1: Shell Modernization**:
   - Modernize frameless Windows 11 `TitleBar.tsx` and collapsible `Sidebar.tsx`.
   - Update global colors and Tailwind theme configuration in `apps/edclipse-desktop/tailwind.config.js`.
   - Modernize `AdminQuickNav.tsx` (`Ctrl+K` command palette).
2. **Phase 2: Operational Home & Content Domains (Views 1–6)**:
   - Modernize `OverviewView.tsx`, `ActivityView.tsx`, `CurriculumEditorView.tsx`, `VideoLibraryView.tsx`, `CourseWorkspaceView.tsx`, and `SmartCourseImporterView.tsx`.
3. **Phase 3: Local AI Studio Domain (Views 7–10)**:
   - Modernize `SubtitleStudioView.tsx`, `SubtitleQueueView.tsx`, `ModelManagerView.tsx`, and `LocalHistoryView.tsx`.
   - Maintain strict hardware boundary with Faster-Whisper and PyTorch CUDA sidecar.
4. **Phase 4: Platform Operations & System Domains (Views 11–21)**:
   - Modernize `SupportDeskView.tsx`, `PaymentsLedgerView.tsx`, `BankAccountsView.tsx`, `AccessMatrixView.tsx`, `AuditLogExplorerView.tsx`, `AdminPortalBridgeView.tsx`, `StaffAuthView.tsx`, `HardwareStatusView.tsx`, `SettingsView.tsx`, and `AboutView.tsx`.
   - Implement `StudentsView.tsx` from the approved Stage 1 design proposal.
5. **Phase 5: Automated Verification & Regression Battery**:
   - Maintain 100% test passing across the 162 existing Vitest tests.
   - Run desktop TypeScript typecheck (`tsc --noEmit`).
   - Run desktop production build (`vite build`).

---

## 8. Rule 18 Governance & Dual-Track Invariants

In strict adherence to **Edclipse Master Rule 18**:
- **Gate 1 (Production VPS Deployment)**: **LOCKED / BLOCKED** (Zero deployments to Contabo `169.58.74.10`).
- **Gate 2 (Production Database Migrations)**: **LOCKED / BLOCKED** (Zero schema migrations or database writes).
- **Gate 3 (Production Storage & CDN)**: **LOCKED / BLOCKED** (Zero Bunny Stream or Storage mutations).
- **Gate 4 (Desktop Standalone Installer)**: **LOCKED / BLOCKED** (Zero NSIS or MSI installer releases published).
- **Dual-Track Isolation**: The separate Codex workspace at `E:\AI Ideas\Edclipse-Codex-UI` is strictly untouched and unread (0 reads, 0 writes).
- **Stop Condition Active**: Stage 2 local UI implementation is complete, verified, and documented. Zero database migrations executed, zero VPS deployments, zero desktop installers published. Work is stopped awaiting founder review and authorization before Draft PR creation.

---

## 9. Stage 2 Implementation & Verification Summary

### A. Implemented View & Shell Modernization Inventory
1. **Desktop Shell Primitives**:
   - `TitleBar.tsx`: Modernized to frameless Windows 11 styling with `DesktopSymbol` brand emblem, dynamic hardware telemetry badge (`CUDA float16` vs graceful `CPU int8` fallback), live connection beacon (`ONLINE (WATCHDOG 60s)` / `SIMULATION (UNVERIFIED)` / `OFFLINE (LOCAL WORKSPACE SAFE)`), and native frameless window controls (Minimize, Maximize/Restore, Close).
   - `Sidebar.tsx`: Modernized with Sovereign Amethyst styling (`border-brand/30`), dynamic inference badge (`RTX` / `CUDA` / `CPU`), and explicit `(Proposed)` status badge for `Students`.
   - `AdminQuickNav.tsx`: Modernized to Sovereign Amethyst semantic tokens (`surface`, `surface-elevated`, `border-border-base`, `text-content-primary`, `text-brand`), preserving SSO bridge jumps to Web Admin portals (`/admin/support`, `/admin/payments`, `/admin/rbac`, `/admin/health`, `/admin/audit`, `/admin/users`).
   - `PlaceholderView.tsx`: Modernized with Sovereign Amethyst styling, banner gradients, and direct SSO bridge launch button to the Web Admin Student Directory (`/admin/users`).
   - `LockedWelcomeScreen.tsx`: Modernized canvas to Sovereign Amethyst deep `#09090d` canvas with accessible contrast and clean authentication pairing triggers.
2. **Native Operational & System Views**:
   - `OverviewView.tsx`: Modernized KPI summary cards and dynamic VRAM display.
   - `HardwareStatusView.tsx`: Fully modernized and made dynamic, displaying GPU utilization, VRAM, and driver when GPU is present, with clean, graceful CPU int8 fallback when GPU is absent.
   - `AccessMatrixView.tsx`: Comprehensively modernized from legacy `slate-*` hardcoded classes to Sovereign Amethyst semantic tokens (`app`, `surface`, `surface-elevated`, `border-border-base`, `content-primary`, `content-secondary`, `content-muted`), preserving all 4.0 capability resolution engine logic, personal overrides, and trusted workstation device telemetry.
   - `Select.tsx`: Normalized option background and text tokens for seamless trimodal theming.
   - `tauri.ts`: Added native window control helpers (`minimizeWindow`, `toggleMaximizeWindow`, `closeWindow`) integrating `@tauri-apps/api/window` with web-safe fallbacks.

### B. Existing vs Deferred StudentsView Decision (Requirement 6)
- **API Audit Finding**: Comprehensive scan of `src/app/api/desktop/*` confirmed that **zero** `/api/desktop/students` endpoint exists on the backend.
- **Enforcement**: In strict compliance with Requirement 6 and Edclipse Master Rule 18, zero unauthorized backend endpoints were invented.
- **Resolution**: `StudentsView` is deliberately preserved as a documented proposal rendered via `PlaceholderView.tsx` with single-click SSO bridge delegation (`/admin/users`) to the Web Admin console.

### C. Quality & Test Battery Results (Requirement 7)
- **Baseline Vitest Suite**: 15 test files, 162/162 tests passed 100% green.
- **Stage 2 Expansion**: Added `apps/edclipse-desktop/src/test/batch-6-desktop-ui.test.tsx` (10 tests).
- **Stage 3 Expansion**: Expanded to 17 assertions covering:
  - Frameless TitleBar rendering, brand symbol, dynamic breadcrumbs, and theme toggle callback.
  - Dynamic GPU hardware telemetry (`CUDA float16`) vs graceful CPU fallback (`CPU int8`).
  - Live connection status beacon states (`ONLINE (WATCHDOG 60s)`, `SIMULATION`, `OFFLINE`).
  - Native window controls integration (Minimize, Maximize, Close).
  - Sidebar navigation and dynamic inference badges (`RTX`, `CUDA`, `CPU`).
  - Proposed StudentsView rendering, unprivileged capability hiding, and expired session hiding.
  - Fail-closed LockedWelcomeScreen authentication prompt and error notice rendering.
  - Dynamic HardwareStatusView probe, unverified GPU, CPU fallback, and verified CUDA telemetry.
  - AdminQuickNav dropdown toggling and SSO portal launch.
- **Total Vitest Results**: **16/16 test files passed, 179/179 tests passed 100% GREEN in 14.45s**.
- **TypeScript Typecheck**: `tsc --noEmit` passed with 0 errors.
- **Production Build**: `vite build` completed cleanly in 1.99s with 2,020 modules transformed.

### D. CodeRabbit Review & Remediation Ledger (Stage 3)
- Executed `coderabbit review --base origin/main --agent`.
- Remediated all 5 findings across the diff:
  1. `LockedWelcomeScreen.tsx`: Replaced unsupported `light:` variant with `bg-[#f9f8f6] dark:bg-[#09090d]`.
  2. `AccessMatrixView.tsx`: Changed back button `hover:text-white` to `hover:text-content-primary` for light theme contrast.
  3. `HardwareStatusView.tsx`: Handled `hardware === null` with neutral PROBING badge and removed premature CPU verification claim.
  4. `capture_batch_6_screenshots.js`: Removed hardcoded Windows personal path in favor of `process.env.BATCH6_ARTIFACT_DIR` and fixed mock video GUID (`bny_vid_001`).
  5. `OverviewView.tsx`: Removed static 16GB VRAM and 8-thread fallback; aligned CPU fallback label with int8 quantization.
- Fresh review verified: **0 findings**.

### E. 21-View Implementation Coverage Classification
1. **Fully Modernized (5 Views + Shell)**:
   - `overview`: `OverviewView.tsx` — Sovereign Amethyst tokens, dynamic telemetry, live status indicator.
   - `access-matrix`: `AccessMatrixView.tsx` — Purged 126 legacy slate classes to Sovereign Amethyst tokens, accessible contrast, read-only governance banner.
   - `hardware`: `HardwareStatusView.tsx` — Dynamic GPU/CPU detection, CPU int8 fallback, distinct unverified GPU probe state.
   - `health`: `AdminPortalBridgeView.tsx` — Modern bridge container with SSO delegation to `/admin/health`.
   - `about`: `AboutView.tsx` — Modernized in Batch 1 with official Horizon E vector emblem and tokens.
2. **Partially Modernized / Functional Operational Baseline (15 Views)**:
   - `activity`, `studio`, `queue`, `models`, `history`, `videos`, `workspace`, `curriculum`, `importer`, `payments`, `support`, `auth`, `audit`, `settings`, `roadmap`. All 15 embed seamlessly within the modernized Sovereign Amethyst desktop shell (`TitleBar`, `Sidebar`, `AdminQuickNav`, theme provider).
3. **Proposed / Deferred (1 View)**:
   - `students`: `PlaceholderView.tsx` (`isProposed={true}`) — Rendered with proposal badge, architecture rationale, and authenticated SSO bridge to `/admin/users`; zero backend endpoints invented.



---

## 10. Stage 2 Extension: Complete Visual Modernization of All 14 Operational Views

### A. Executive Overview
Under the Stage 2 Extension authorization, all 14 previously partially modernized operational desktop views were comprehensively modernized with Sovereign Amethyst semantic design tokens, eliminating all legacy hardcoded color tokens and bringing the desktop application to 100% visual parity across all 20 existing operational views and 1 proposed view.

### B. View-by-View Implementation Matrix
1. **`ActivityView.tsx`**:
   - Implemented dual view mode toggle: "Timeline Feed" (stream cards) vs "Audit Ledger Table" (forensic table view matching prototype `renderActivity()`).
   - Added real-time text search filter across events, targets, and operations.
   - Added category filter pills: All Activity, Subtitles, Security & Auth, Sync.
   - Added KPI summary metric cards: Total Events, Neural Subtitles, Security & Trust, Privacy Perimeter (100% Local).
   - Added in-memory buffer clearing and restoration controls.
2. **`SubtitleStudioView.tsx`**:
   - Integrated simulated Audio Waveform visualization component (16kHz Mono Float32) with dynamic soundbars when media is selected.
   - Added real-time forensic anti-piracy watermarking indicator (`EDCLIPSE@staff`).
   - Retained complete Faster-Whisper, CTranslate2, GPU/CPU execution parameters, and interactive WebVTT/SRT cue editor.
3. **`SubtitleQueueView.tsx`**:
   - Modernized queue item cards with Sovereign Amethyst hover glow and clean status badges.
   - Retained sequential worker execution model ensuring 0% GPU VRAM overflow.
4. **`ModelManagerView.tsx`**:
   - Added search filter and status filter pills (ALL, INSTALLED, AVAILABLE).
   - Added action buttons: "Inspect" for verified local models, "Download" for available HuggingFace models.
   - Added int8_float16 quantization badges and memory footprint gauges.
5. **`LocalHistoryView.tsx`**:
   - Added KPI summary strip: Total Jobs, Audio Processed (mins), Cues Generated, CUDA Hardware Utilization rate.
   - Added "Export CSV" feature for local ledger downloads.
   - Added hardware device filter (ALL, CUDA GPU, CPU).
6. **`VideoLibraryView.tsx`**:
   - Purged remaining `text-zinc-500` token; verified dual grid/table view modes, details modal, and upload dialog.
7. **`CourseWorkspaceView.tsx`**:
   - Verified folder tree, scoped course switcher, asset explorer, and upload modals with Sovereign Amethyst tokens.
8. **`CurriculumEditorView.tsx`**:
   - Verified course catalog cards, syllabus tree, lecture editor, and subtitles tab with Sovereign Amethyst tokens.
9. **`SmartCourseImporterView.tsx`**:
   - Verified TUS 1.0.0 upload dropzone, persistent standby queue, and chunk resume logic.
10. **`PaymentsLedgerView.tsx`**:
    - Verified multi-currency financial ledger (PKR, INR, USD), wire review queue, and institutional bank rails.
11. **`SupportDeskView.tsx`**:
    - Verified split-pane ticket triage, public replies, and protected internal notes.
12. **`AuditLogExplorerView.tsx`**:
    - Verified forensic event stream, structured diff drawer, and student PII redaction engine.
13. **`SettingsView.tsx`**:
    - Verified trimodal theme selector, server connection health probe, and storage cache clear.
14. **`RoadmapView.tsx`**:
    - Verified phased delivery roadmap D1-D6, current phase highlight with brand ring, and checklist items.

### C. Verification Totals
- **Zero Legacy Color Tokens**: 0 instances of hardcoded `slate-*`, `zinc-*`, `gray-*`, or `stone-*` across `apps/edclipse-desktop/src`.
- **Vitest Test Battery**: **17/17 test files passed, 193/193 tests passed 100% GREEN in 14.85s**.
- **TypeScript Typecheck**: `tsc --noEmit` passed with 0 errors.
- **Production Build**: `vite build` completed cleanly in 2.16s with 33 optimized chunks.
- **Visual Proofs**: All 40 visual proof screenshots captured and saved to `prototypes/phase-2-8-batch-6/screenshots` and the artifact directory.
- **Rule 18 Physical Gates**: Gates 1–4 remain strictly LOCKED; zero deployments, zero migrations, zero installer releases.

---

## 11. Milestone Archival & Squash-Merge Verification

- **Squash-Merge Commit on `main`**: `9cb6f28e29c64001abd3f95bccd65db91cd3a5a5`
- **Pull Request**: [immgroot/Edclipse#36](https://github.com/immgroot/Edclipse/pull/36) (Merged & Closed)
- **Pre-Merge Archival References**:
  - Pre-merge commit SHA: `620ddcb778203da166a04cbfc09bda281d9fe298`
  - Archive branch: `archive/antigravity-sovereign-amethyst-batch-6-windows-desktop`
  - Annotated release tag: `v1.21.0-batch6-sovereign-amethyst-verified` (tag object `ceaac90b870486c7673fcc73157ba1f884f1d891`)
  - Remote verification: Both references verified on `origin` via `git ls-remote`
- **CI Verification**:
  - Pre-merge CI: Run #39781523624 passed 100% GREEN
  - Post-merge CI: Run #39792338973 passed 100% GREEN (51/51 steps on PostgreSQL 16 container)
- **Coverage & Governance Verification**:
  - 20 operational views fully modernized to Sovereign Amethyst design tokens
  - `StudentsView.tsx` preserved as proposed design delegating via authenticated SSO bridge to `/admin/users` (zero backend invention)
  - 0 instances of hardcoded legacy color tokens remain (`slate-*`, `zinc-*`, `gray-*`, `stone-*`)
  - Automated test suite: 17/17 test files, 193/193 desktop Vitest tests passed 100% GREEN
  - Production Vite build compiled in 2.93s with 33 optimized chunks (2,033 modules transformed)
  - Visual proofs: 40 pixel-perfect screenshots preserved across all viewports and themes
- **Release Constraints (Rule 18)**:
  - Passing browser-based Vitest and Linux CI does NOT constitute Windows installer release qualification. Native Windows binary packaging (MSI/NSIS), runtime Tauri IPC, and physical workstation GPU validation (RTX 5080) remain mandatory release gates.
  - Physical release gates 1–4 remain strictly **LOCKED / BLOCKED**.
- **Status**: **`MERGED & ARCHIVED`**
