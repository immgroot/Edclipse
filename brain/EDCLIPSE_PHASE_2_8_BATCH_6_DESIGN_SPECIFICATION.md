# EDCLIPSE — PHASE 2.8 BATCH 6 DESIGN & ARCHITECTURE SPECIFICATION
## Sovereign Amethyst Windows Desktop Control Center Modernization

**Milestone:** Phase 2.8 Batch 6 — Windows Desktop Control Center UI/UX Modernization  
**Baseline Commit:** `e741bebe2f8a8ea8d3b769f3fe2b542e74e4c275` (`origin/main`)  
**Active Working Branch:** `feat/ui-phase-2-8-batch-6-windows-desktop`  
**Application Target:** `apps/edclipse-desktop` (Tauri 2.0 / React 19 / TypeScript 5.7 / Vite 6)  
**Governance:** Mandatory System Rules 17 & 18  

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

---

## 3. Desktop Screen Inventory (All 21 Views + Overlays)

The desktop application UI is partitioned into 5 functional navigation domains comprising 21 distinct views and supporting window overlays:

```
+----------------------------------------------------------------------------------------------------+
|                               EDCLIPSE DESKTOP CONTROL CENTER (TAURI)                              |
+----------------------------------------------------------------------------------------------------+
| DOMAIN               | VIEW ID         | FILE NAME                     | STATUS / SCOPE            |
+----------------------+-----------------+-------------------------------+---------------------------+
| 1. HOME & ACTIVITY   | overview        | OverviewView.tsx              | Dashboard & KPI summary   |
|                      | activity        | ActivityView.tsx              | Local action history feed |
+----------------------+-----------------+-------------------------------+---------------------------+
| 2. CONTENT & VIDEO   | curriculum      | CurriculumEditorView.tsx      | Course & syllabus tree    |
|                      | videos          | VideoLibraryView.tsx          | Bunny Stream video browser|
|                      | workspace       | CourseWorkspaceView.tsx       | Local asset & file explorer|
|                      | importer        | SmartCourseImporterView.tsx   | TUS 1.0.0 batch uploader  |
+----------------------+-----------------+-------------------------------+---------------------------+
| 3. LOCAL AI STUDIO   | studio          | SubtitleStudioView.tsx        | WebVTT editor & player    |
|                      | queue           | SubtitleQueueView.tsx         | Batch transcription queue |
|                      | models          | ModelManagerView.tsx          | Faster-Whisper models     |
|                      | history         | LocalHistoryView.tsx          | Local transcription ledger|
+----------------------+-----------------+-------------------------------+---------------------------+
| 4. PLATFORM OPS      | support         | SupportDeskView.tsx           | Support tickets queue     |
|                      | payments        | PaymentsLedgerView.tsx        | Payments ledger & wires   |
|                      | bank-accounts   | BankAccountsView.tsx          | Approved bank accounts    |
|                      | access-matrix   | AccessMatrixView.tsx          | Staff RBAC & remote device|
|                      | audit           | AuditLogExplorerView.tsx      | Forensic audit explorer   |
|                      | students        | StudentsView.tsx (Planned)    | Student directory lookup  |
|                      | health          | (Bridge to Web Health)        | System telemetry bridge   |
|                      | auth            | StaffAuthView.tsx             | PKCE loopback enrollment  |
+----------------------+-----------------+-------------------------------+---------------------------+
| 5. SYSTEM & ABOUT    | hardware        | HardwareStatusView.tsx        | RTX 5080 GPU & VRAM monitor|
|                      | settings        | SettingsView.tsx              | App & workstation config  |
|                      | roadmap         | RoadmapView.tsx               | Platform roadmap viewer   |
|                      | about           | AboutView.tsx                 | Version & diagnostics     |
+----------------------+-----------------+-------------------------------+---------------------------+
```

### Supporting Window Components & Overlays
- **TitleBar (`TitleBar.tsx`)**: Frameless Windows 11 title bar with draggable region, window controls (minimize, maximize, restore, close), active network connectivity beacon (Online / Reconnecting / Offline), trimodal theme toggle, and authenticated staff profile badge.
- **Sidebar (`Sidebar.tsx`)**: Collapsible navigation rail (72px collapsed icon-only to 240px expanded) with domain grouping, active route indicator, badge counts, and auth state trigger.
- **AdminQuickNav (`AdminQuickNav.tsx`)**: Desktop Command Palette (`Ctrl+K` shortcut) supporting rapid view jumping, search filtering, and external web console shortcuts.
- **LockedWelcomeScreen (`LockedWelcomeScreen.tsx`)**: Secure lock screen triggered on startup, expired session, or emergency device revocation.
- **PermissionDeniedState (`PermissionDeniedState.tsx`)**: Fail-closed state when an authenticated staff member lacks required capability for a view.

---

## 4. UI/UX Design Standards (Sovereign Amethyst for Windows Desktop)

### A. Trimodal Design Tokens Alignment
The desktop application must inherit the exact semantic tokens established in Phase 2.8 Batches 1–5:

| Token Category | Dark Mode (Primary) | Light Mode | Purpose |
|---|---|---|---|
| **Window Canvas** | `#09090d` | `#f9f8f6` | Root desktop application background |
| **Surface Card** | `#12121a` | `#ffffff` | View containers, panels, data cards |
| **Elevated Surface** | `#181824` | `#f4f4f5` | Drawers, modals, dropdowns, sticky headers |
| **Border Subtle** | `rgba(255, 255, 255, 0.08)` | `rgba(0, 0, 0, 0.08)` | Container dividers, high-density row borders |
| **Brand Primary** | `#8b5cf6` (Amethyst 500) | `#7c3aed` (Amethyst 600) | Primary buttons, active indicators, focus rings |
| **Brand Hover** | `#7c3aed` (Amethyst 600) | `#6d28d9` (Amethyst 700) | Hovered primary actions |
| **Precision Amber** | `#f59e0b` (Amber 500) | `#d97706` (Amber 600) | Simulation warnings, review states, break-glass |
| **Emerald Success** | `#10b981` (Emerald 500) | `#059669` (Emerald 600) | Active status, GPU connected, upload complete |
| **Rose Danger** | `#f43f5e` (Rose 500) | `#e11d48` (Rose 600) | Revocation, session expiry, error badges |

### B. High-Density Standards (DEC-020)
- Administrative and ledger views (`PaymentsLedgerView`, `AccessMatrixView`, `AuditLogExplorerView`, `StudentsView`) must enforce **36–40px row heights** (`h-10 / py-2 px-4`).
- Financial amounts, order numbers, transaction IDs, timestamps, and hashes must use clear **monospace typography** (`font-mono`).

### C. Native Desktop Ergonomics
- **Custom Windows 11 Title Bar**: Borderless integration with Windows DWM (`tauri-plugin-window-state`), smooth drag regions, and native snap layouts compatibility.
- **Window Scaling**: Support minimum resolution of `1024x768`, optimized for `1440x900` and `1920x1080` multi-monitor setups.
- **Tactile Feedback**: Subtle button press animations (`active:scale-[0.98]`), inner specular highlights, and smooth state transitions (150–200ms).
- **Reduced Motion Support**: Honor Windows system accessibility settings (`prefers-reduced-motion`).

---

## 5. Security Invariants & Fail-Closed Boundaries

1. **OAuth 2.0 PKCE Browser Delegation**: The desktop application strictly delegates password entry to the system browser. It never renders password input fields or collects credentials directly.
2. **60-Second Fail-Closed Watchdog**: Desktop access JWTs (15m TTL) are validated every 60 seconds against `/api/desktop/me`. Revoked devices or accounts fail closed immediately, evicting local credentials and locking the window.
3. **Instant SSE Telemetry (Phase 2.5)**: The desktop maintains a persistent SSE connection to `/api/desktop/events`. Revocation events (`DEVICE_REVOKED`, `SESSION_REVOKED`, `CAPABILITIES_CHANGED`) take effect in $< 100\text{ ms}$, immediately locking unauthorized views.
4. **Read-Only Operational Safety**: Privileged mutations (e.g. approving wire transfers, editing RBAC permissions, modifying database rows) are intentionally restricted to the web console. The desktop provides an authenticated single-click SSO launch bridge (`launchAdminPortal`).
5. **Zero Cloud AI Transcription Fees**: All speech-to-text inference runs strictly on local GPU hardware via Faster-Whisper. Zero audio bytes or API keys leave the workstation.

---

## 6. Phase 2.8 Batch 6 Staged Execution Proposal

To maintain stability and rigorous verification, Batch 6 executes under the proven 4-stage lifecycle:

### Stage 1: Design-First Prototype & Contract Verification (CURRENT MILESTONE)
- Author comprehensive desktop design specification (`brain/EDCLIPSE_PHASE_2_8_BATCH_6_DESIGN_SPECIFICATION.md`).
- Define visual proof mockups and screen-by-screen token mappings for all 21 desktop views.
- Audit desktop API contracts and enforce read-only safety invariants.
- Await founder review and explicit authorization before touching production desktop source code.

### Stage 2: Desktop Source Implementation & Component Refactoring
- Modernize `Sidebar.tsx`, `TitleBar.tsx`, and shared UI primitives in `apps/edclipse-desktop/src/components/ui/`.
- Modernize all 21 desktop views to Sovereign Amethyst dual-theme canvas (`dark:bg-[#09090d]`, `bg-[#f9f8f6]`).
- Implement high-density DEC-020 table rows across `PaymentsLedgerView`, `AccessMatrixView`, `AuditLogExplorerView`, and `StudentsView`.
- Maintain 100% test passing across the 144+ desktop Vitest test suite.

### Stage 3: Automated Verification, CodeRabbit Review & Draft PR
- Run full desktop Vitest test suite (`pnpm --prefix apps/edclipse-desktop test`).
- Run desktop TypeScript typecheck (`tsc --noEmit`).
- Run desktop production build (`pnpm --prefix apps/edclipse-desktop build`).
- Execute CodeRabbit automated review and remediate 100% of review findings.
- Create Draft Pull Request on GitHub and confirm GitHub Actions CI passes 100% green.

### Stage 4: Milestone Archival & Squash-Merge
- Create immutable archival branch and annotated Git tag on verified commit.
- Obtain founder authorization to squash-merge PR into `main`.
- Synchronize Rule 17 documentation and prepare next milestone.

---

## 7. Rule 18 Governance & Dual-Track Invariants

In strict adherence to **Edclipse Master Rule 18**:
- **Gate 1 (Production VPS Deployment)**: **LOCKED / BLOCKED** (Zero deployments to Contabo `169.58.74.10`).
- **Gate 2 (Production Database Migrations)**: **LOCKED / BLOCKED** (Zero schema migrations or database writes).
- **Gate 3 (Production Storage & CDN)**: **LOCKED / BLOCKED** (Zero Bunny Stream or Storage mutations).
- **Gate 4 (Desktop Standalone Installer)**: **LOCKED / BLOCKED** (Zero NSIS or MSI installer releases published).
- **Dual-Track Isolation**: The separate Codex workspace at `E:\AI Ideas\Edclipse-Codex-UI` is strictly untouched and unread (0 reads, 0 writes).
- **Stop Condition**: Execution stops after Stage 1 planning. No desktop production source code will be modified without explicit founder authorization.
