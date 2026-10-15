# EDCLIPSE DESKTOP CONTROL CENTER — MASTER UPGRADE PLAN
## Phase D3.4 Hotfixes + Phase D3.5 Smart Course Importer + Desktop UX Improvements

**Document Version:** 1.0.0  
**Target Branch:** `feat/edclipse-desktop-d3-4-hotfix-d3-5-importer`  
**Base Commit:** `ca8c7ac` (Production D3.4 deployment)  
**Host Hardware:** AMD Ryzen 9 9950X3D (32 vCPUs) | NVIDIA GeForce RTX 5080 (32 GB DDR5 / 16 GB VRAM) | Windows 11  
**Target Environment:** Local Native Windows Desktop (Tauri v2 + Rust + React 19 + TypeScript) + Next.js 15 Backend  

---

## 1. Executive Summary & Objectives

This directive accomplishes two synchronized objectives:
1. **Milestone A (Desktop Reliability Hotfixes):** Resolves all four operational issues identified in native testing:
   - `workspaceId parameter required.` in Desktop Course Workspace.
   - NVIDIA RTX 5080 GPU transcription fallback ("CPU Fallback, CUDA is disabled").
   - Empty Whisper Neural Model dropdown.
   - Windows Error 232 (`os error 232: The pipe is being closed.`) in the AI Subtitle Studio sidecar IPC.
2. **Milestones B through G (Desktop UX & Smart Course Importer):**
   - Redesigns the Desktop Navigation into a structured, scalable hierarchy (Home, Content Management, Platform Management, System).
   - Implements the complete **Smart Course Importer (Phase D3.5)** capable of scanning a Windows directory, naturally sorting numbered sections and lectures, probing media duration/resolution, verifying duplicate candidates against Bunny Library 763761 (143 existing videos), orchestrating resumable TUS uploads with bounded concurrency, generating draft courses/sections/lectures with workspace folder mirroring, and enforcing RBAC 4.0 governance.

---

## 2. Invariant Rules & Production Safety

- **Zero Direct Production Database Mutations:** All testing occurs locally or against isolated staging databases.
- **Zero Test Uploads to Bunny Stream Library 763761:** Existing 143 videos remain unaltered and pristine.
- **Bunny Storage Fail-Closed Standby:** Non-video resources are safely staged in local standby mode; no unconfigured cloud storage uploads.
- **Client Zero-Secret Architecture:** The desktop client never receives or stores master Bunny API keys. All operations use short-lived presigned TUS credentials.
- **Native Verification:** Every milestone is verified with real native execution before merging.

---

## 3. Milestone Breakdown

```mermaid
flowchart TD
    subgraph Milestone_A["Milestone A: Desktop Reliability Hotfixes"]
        A1["A.1: Fix WorkspaceId Canonical Discovery & Backend Auto-Resolution"]
        A2["A.2: Repair Sidecar Executable & Python Path Resolution"]
        A3["A.3: Fix Pipe Error 232 & Graceful Subprocess Management"]
        A4["A.4: Restore RTX 5080 CUDA Acceleration & Model Manifest"]
    end

    subgraph Milestone_B["Milestone B: Desktop Navigation Redesign"]
        B1["B.1: Reorganize Sidebar into 4 Core Logical Domains"]
        B2["B.2: Expandable Courses Group & Active View Routing"]
    end

    subgraph Milestone_C_F["Milestones C–F: Smart Course Importer"]
        C1["C: Native Directory Scanner & Natural Numeric Sort"]
        C2["C: Media Probe via PyAV & FFprobe"]
        C3["C: Smart Course Importer Preview UI"]
        D1["D: Duplicate Detection against Bunny 763761"]
        D2["D: Resumable TUS Upload Queue & Resource Standby"]
        E1["E: Draft Course & Curriculum Hierarchy Creation"]
        E2["E: Workspace Folder Mirroring & Idempotent Resumption"]
        F1["F: Access Matrix & Draft Review Integration"]
    end

    subgraph Milestone_G["Milestone G: Native Windows Acceptance"]
        G1["G: Release Build (EXE + NSIS Installer)"]
        G2["G: Real Runtime Verification & Evidence Capture"]
    end

    Milestone_A --> Milestone_B --> Milestone_C_F --> Milestone_G
```

---

## 4. Technical Architecture & File Map

### A. Reliability Hotfixes
- `apps/edclipse-desktop/src-tauri/src/lib.rs`: Multi-tier Python sidecar executable and script discovery walking up ancestors, stderr capture on early exit, eliminating Error 232.
- `apps/edclipse-desktop/sidecar/engine.py`: Dynamic CUDA DLL injection, robust model cache verification, and failure recovery.
- `src/app/api/desktop/workspace/folders/route.ts` & `assets/route.ts`: Resilient fallback to default workspace if `workspaceId` omitted.
- `apps/edclipse-desktop/src/services/desktopWorkspace.ts`: Pass `workspaceId` explicitly in all folder and asset calls.
- `apps/edclipse-desktop/src/views/CourseWorkspaceView.tsx`: Canonical workspace discovery on mount before folder queries.
- `apps/edclipse-desktop/src/App.tsx`: `Promise.allSettled` for hardware/models/history/settings initialization so failures don't cascade.

### B. Navigation & Sidebar
- `apps/edclipse-desktop/src/components/Sidebar.tsx`: Grouping into HOME, CONTENT MANAGEMENT (with expandable Courses group), PLATFORM MANAGEMENT, and SYSTEM.
- `apps/edclipse-desktop/src/types/index.ts`: Add `importer` to `ActiveView`.
- `apps/edclipse-desktop/src/App.tsx`: Route `importer` view.

### C. Smart Course Importer (Phase D3.5)
- Native scanner Tauri command: `scan_course_directory` in `apps/edclipse-desktop/src-tauri/src/lib.rs` (recursive directory scanning, natural numeric sorting, file metadata).
- Importer View: `apps/edclipse-desktop/src/views/SmartCourseImporterView.tsx`.
- Importer Service: `apps/edclipse-desktop/src/services/desktopImporter.ts`.
- Backend Import API: `src/app/api/desktop/courses/import/route.ts` (draft course creation, section/lecture insertion, workspace folder placement).

---

## 5. Verification & Acceptance Manifest

| Test ID | Area | Criteria | Verification Method |
|---|---|---|---|
| HOTFIX-01 | Workspace | No `workspaceId parameter required.` on view load | Native Desktop runtime |
| HOTFIX-02 | GPU Accel | "RTX 5080 Available" and CUDA active in Subtitle Studio | Native Desktop runtime |
| HOTFIX-03 | Models | Whisper model dropdown populated with 5 models | Native Desktop runtime |
| HOTFIX-04 | IPC Pipe | No "os error 232" when probing hardware or listing models | Native Desktop runtime |
| NAV-01 | Sidebar | 4 groups, expandable Courses, correct badges | Native Desktop runtime |
| IMP-01 | Directory Scan | Natural numeric sorting (01, 02, 10), duration/size probe | Real Windows folder test |
| IMP-02 | Duplicate Check | Matches filenames against Bunny Library 763761 | Live API comparison |
| IMP-03 | Upload Queue | Bounded concurrency TUS upload with progress & cancel | Isolated test fixture |
| IMP-04 | Curriculum | Draft Course, Sections, and Lectures created accurately | Local staging database |
| IMP-05 | Standby Mode | Non-video assets safely marked local standby | UI inspection |
| BUILD-01 | Native Build | Clean release binary and NSIS installer generation | `npm run tauri build` |
