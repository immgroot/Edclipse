# Website vs Desktop Integration Matrix — EDCLIPSE

**Audited Date:** October 17, 2026  
**Auditor:** Antigravity AI Engineering Pair  
**Baseline Git Branch:** `feat/edclipse-desktop-d3-4-hotfix-d3-5-importer`  

---

## 1. Architectural Role Allocation

The **Next.js Web Application** and the **Windows Tauri v2 Desktop Control Center** divide responsibilities based on hardware locality and security boundaries:

- **Web Application (`src/`)**: Authoritative backend, data persistence, edge security, student learning portal, and comprehensive administrative governance (20 Admin sub-consoles).
- **Desktop Control Center (`apps/edclipse-desktop/`)**: High-performance local workstation tool designed for heavy media operations (RTX 5080 neural transcription, batch folder ingestion, resumable video streaming) with fail-closed server authorization.

```mermaid
flowchart TD
    subgraph WebConsoles ["Next.js Web Application"]
        AdminAll["20 Admin Consoles\n(RBAC, Payments, Support Desk, CMS)"]
        StudentPortal["Student Learning Portal\n(Player, Notes, Library, Wallet, Rewards)"]
        AuthMFA["Identity & MFA Gateway\n(Dual MFA, Sessions, Devices)"]
    end

    subgraph DesktopViews ["Tauri v2 Desktop Control Center"]
        HeavyOps["Heavy Media Workstation\n(RTX 5080 Faster-Whisper Studio)"]
        Importer["Smart Course Importer\n(Natural Sort, DOS 8.3 Matching)"]
        Workspace["Course Workspace\n(Staging, Collateral, Folders)"]
        TUSUpload["Bunny Stream Direct TUS Uploader"]
    end

    AuthMFA <-->|OAuth 2.0 PKCE Loopback| HeavyOps
    AdminAll -.->|Planned Phase 2 SSO Bridge| HeavyOps
```

---

## 2. Side-by-Side Capability Comparison Matrix

| Platform Capability | Web Implementation | Desktop Implementation | Integration Status & Roadmap |
|---|---|---|---|
| **Target Audience** | Students, Instructors, Support, Admins, Founder | Staff Roles Only (`FOUNDER`, `ADMIN`, `INSTRUCTOR`, etc.) | **Verified Aligned**: Desktop rejects student logins at loopback callback (`DESKTOP_AUTH_FORBIDDEN`). |
| **Authentication Flow** | Direct credentials + MFA challenge | OAuth 2.0 PKCE loopback to system browser | **Verified Aligned**: Desktop delegates 100% of auth to browser; never prompts passwords. |
| **Session Lifetime** | 7–30 day persistent session cookies | Short-lived JWT (15 min) + Refresh token | **Verified Hardened**: Desktop enforces 60s fail-closed online watchdog against `/api/desktop/me`. |
| **Session Revocation** | `/account/security` can revoke sessions & devices | Instant lockout on next 60s watchdog ping | **Verified Aligned**: Device revocation drops desktop app to welcome screen within < 60s. |
| **Whisper Transcription**| None (Zero automatic cloud transcription) | Local Faster-Whisper on NVIDIA RTX 5080 | **Desktop Specialized**: 100% local GPU execution; zero cloud API charges or audio leakage. |
| **Subtitle Studio** | View & download only | Full Interactive Subtitle Studio & Batch Queue | **Desktop Specialized**: Real-time waveform, cue editing, and direct push to Bunny CDN. |
| **Course Folder Ingestion**| Manual form (one lecture at a time) | Smart Course Importer (recursive scan, natural sorting) | **Desktop Specialized**: Scans multi-gigabyte folders with DOS 8.3 matching in milliseconds. |
| **Video Uploading** | Standard browser upload | Resumable chunked TUS upload directly to Bunny Stream | **Desktop Specialized**: Direct TUS upload with network drop recovery. |
| **Course Workspace** | View placed attachments | Full hierarchy (folders, staged assets, versions, quotas) | **Desktop Specialized**: Manages pre-publication staging before publishing. |
| **Payments & Bank Accounts**| 20+ routes, state machine, wire transfer approvals | Native console in `PaymentsLedgerView.tsx` & `BankAccountsView.tsx` | **Native Desktop Parity (Phase 2.4)**: Read-only ledger, currency integrity, receipt slips, masking. |
| **Support Desk & SLA** | Full support desk with SLA metrics, saved views | Native console in `SupportDeskView.tsx` | **Native Desktop Parity (Phase 2.2)**: Ticket triage, public replies, internal notes, priority assignment. |
| **RBAC 4.0 Governance** | Access matrix, break-glass, temporary grants | Native console in `AccessMatrixView.tsx` | **Native Desktop Parity (Phase 2.6)**: Staff directory, 360 inspector, device management, override audits. |
| **Security Audit Logs** | Full audit log stream, filtering, CSV export | Native console in `AuditLogExplorerView.tsx` | **Native Desktop Parity (Phase 2.7)**: Structured state diffs, IP/email redaction, forensic filters, tamper-evident. |
| **Dynamic Homepage Builder**| Dynamic row builder with audience targeting engine | None | **Web Only**: Homepage management resides exclusively in `/admin/homepage`. |
| **Student Player & Notes** | Immersive HLS player, dynamic watermark, notes | None | **Web Only**: Desktop does not provide a student learning interface. |

---

## 3. Desktop Views & Service Map

The Desktop Control Center frontend contains **20 views** and **15 services**:

### 20 Desktop Views (`apps/edclipse-desktop/src/views/`)
1. **`OverviewView.tsx`**: System dashboard displaying hardware status, quick actions, and recent activity.
2. **`SmartCourseImporterView.tsx`**: Folder ingestion wizard with directory scanning, DOS 8.3 matching, and Bunny deduplication.
3. **`CourseWorkspaceView.tsx`**: Collateral management for unplaced slides, PDFs, code archives, and folders.
4. **`CurriculumEditorView.tsx`**: Interactive course hierarchy editor (sections, lectures, duration, publish status).
5. **`VideoLibraryView.tsx`**: Bunny Stream video browser with search, pagination, and assignment previews.
6. **`SubtitleStudioView.tsx`**: Interactive subtitle editor with waveform timeline and WebVTT/SRT export.
7. **`SubtitleQueueView.tsx`**: Batch speech-to-text processing queue for multi-file transcription jobs.
8. **`HardwareStatusView.tsx`**: Real-time telemetry for NVIDIA GeForce RTX 5080 (VRAM, CUDA, cuDNN) and CPU fallback.
9. **`ModelManagerView.tsx`**: Download, verify, and switch Faster-Whisper neural models (`tiny`, `base`, `small`, `medium`, `large-v3`).
10. **`LocalHistoryView.tsx`**: Local workstation transcription history log with one-click export.
11. **`ActivityView.tsx`**: Background job queue, active uploads, and network transfer status.
12. **`StaffAuthView.tsx`**: Authentication status, active user profile, granted capabilities, and explicit sign-out.
13. **`SettingsView.tsx`**: Workstation preferences (default model, compute precision, theme, thread limits).
14. **`AboutView.tsx`**: App version (`1.2.3`), license information, and architecture credits.
15. **`RoadmapView.tsx`**: Integrated desktop feature roadmap.
16. **`SupportDeskView.tsx`**: Native Support Desk console (Phase 2.2).
17. **`PaymentsLedgerView.tsx`**: Native Payments & Ledger console (Phase 2.4).
18. **`BankAccountsView.tsx`**: Native Bank Account Manager console (Phase 2.4).
19. **`AccessMatrixView.tsx`**: Native Staff Access Matrix & Remote Device Manager (Phase 2.6).
20. **`AuditLogExplorerView.tsx`**: Native Security Audit Log Explorer (Phase 2.7).

### 15 Desktop Services (`apps/edclipse-desktop/src/services/`)
1. **`desktopAuth.ts`**: PKCE code exchange, token refresh, and session storage.
2. **`desktopEnvironment.ts`**: Resolves target server URL (production `https://edclipse.com` vs local dev).
3. **`desktopHttp.ts`**: Authenticated HTTPS request proxy injecting Bearer access tokens.
4. **`desktopImporter.ts`**: Directory scanning, DOS 8.3 short filename matching, and Bunny video deduplication.
5. **`desktopTusUploader.ts`**: Resumable chunked video upload pipeline targeting Bunny Stream CDN.
6. **`desktopVideo.ts`**: Bunny video library querying and streaming preview tokens.
7. **`desktopWorkspace.ts`**: Virtual folder hierarchy, staged asset management, and cloud backup.
8. **`lectureBenchmarkData.ts`**: Test fixtures for subtitle and transcription benchmarks.
9. **`subtitleQueue.ts`**: State management for batch subtitle transcription jobs.
10. **`tauri.ts`**: Type-safe IPC wrappers invoking the 30 native Rust commands in `lib.rs`.
11. **`desktopEvents.ts`**: Real-time session eviction SSE stream subscriber (Phase 2.5).
12. **`desktopSupport.ts`**: Native Support Desk API service (Phase 2.2).
13. **`desktopPayments.ts`**: Native Payments & Banking API service (Phase 2.4).
14. **`desktopAccessMatrix.ts`**: Native Staff Directory & Device Governance service (Phase 2.6).
15. **`desktopAudit.ts`**: Native Security Audit Log Explorer API service (Phase 2.7).

---

## 4. Phase 2 Unification: Native Desktop Admin Parity & Interim SSO Bridge

The architectural evolution for platform administration follows a two-tier strategy:

1. **Interim SSO Deep-Linking (Phase 2.1)**:
   - As a transitional convenience while native modules are built, Desktop TitleBar features a "Platform Admin" dropdown linking directly to `/admin/support`, `/admin/payments`, `/admin/access-matrix`, and `/admin/homepage`.
   - Desktop derives a single-use 60s SSO token from its active staff session and launches the system browser, logging the administrator directly into the target console without re-entering credentials or repeating the MFA challenge.

2. **Permanent Architecture: Full Native Desktop Parity (Phase 2.2)**:
   - Per Founder directive, the Desktop Control Center must eventually provide **full native functional coverage** of the website Admin Panel.
   - Core administrative operations will run directly within native desktop views (`SupportDeskView`, `PaymentsLedgerView`, `AccessMatrixView`, `AuditLogsView`, `BankAccountsView`), communicating with server-authoritative shared backend APIs (`/api/desktop/admin/*`) and backed by rigorous RBAC capability checks.
   - This eliminates browser context-switching for staff and provides an integrated, offline-resilient operations center.
