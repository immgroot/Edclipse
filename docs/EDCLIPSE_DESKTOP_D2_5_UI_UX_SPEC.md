# EDCLIPSE DESKTOP CONTROL CENTER
# PHASE D2.5 — UI/UX ARCHITECTURAL SPECIFICATION
## Application Shell, Navigation Hierarchy, Workspace Dashboard & Modular Views

---

## 1. APPLICATION SHELL ARCHITECTURE

The desktop shell provides the foundational frame for all desktop operations, prioritizing workspace efficiency, accessibility, and clear spatial hierarchy.

```
+---------------------------------------------------------------------------------------------------------+
| TitleBar (48px)                                                                                          |
| [Edclipse Icon] [Breadcrumbs: Home > Overview]     [Search Ctrl+K] [RTX 5080 float16] [Theme] [Staff Pill]|
+-------------------+-------------------------------------------------------------------------------------+
| Sidebar (w-64/w-16)| Main Content Workspace (Scrollable)                                                  |
|                   |                                                                                     |
| [HOME]            | Page Header: Title, Description, Context Action Buttons                             |
|  • Overview       |                                                                                     |
|  • Activity       | +---------------------------------------------------------------------------------+ |
|                   | | Dynamic Workspace Cards (Telemetry, Quick Actions, Jobs, Activity)             | |
| [CONTENT]         | +---------------------------------------------------------------------------------+ |
|  • Subtitle Studio|                                                                                     |
|  • Local History  | +---------------------------------------------------------------------------------+ |
|  • Videos [D3]    | | Detailed View Area (Cue Editor / Capability Matrix / Hardware Inspection)       | |
|  • Curriculum [D4]| +---------------------------------------------------------------------------------+ |
|                   |                                                                                     |
| [ADMINISTRATION]  |                                                                                     |
|  • Staff & Auth   |                                                                                     |
|  • Audit Logs [D4]|                                                                                     |
|                   |                                                                                     |
| [SYSTEM]          |                                                                                     |
|  • Hardware       |                                                                                     |
|  • Settings       |                                                                                     |
|  • About          |                                                                                     |
|                   |                                                                                     |
| [Collapse Toggle] |                                                                                     |
+-------------------+-------------------------------------------------------------------------------------+
```

---

## 2. NAVIGATION HIERARCHY & DOMAIN MODULES

To mirror the existing Edclipse LMS administrative structure while respecting implementation boundaries, the sidebar organizes navigation into five clear domains:

### 2.1 Domain Grouping & Capability Mappings

| Domain | Navigation Item | Target Phase | Required Capability (RBAC 4.0) | Initial State / Behavior |
| :--- | :--- | :--- | :--- | :--- |
| **HOME** | **Overview** | D1 / D2.5 | None (Universal) | Adaptive workspace dashboard (Staff or Offline mode). |
| **HOME** | **Activity Stream** | D2.5 | None (Universal) | Local job history & authenticated audit feed. |
| **CONTENT** | **AI Subtitle Studio** | D1 / D2.5 | None (Universal Local) | Faster-Whisper local transcription studio & cue editor. |
| **CONTENT** | **Local History** | D1 / D2.5 | None (Universal Local) | Completed local transcriptions table with export buttons. |
| **CONTENT** | **Video Library** | **Phase D3** | `content.curriculum.video.browse` | Placeholder view explaining upcoming D3 cloud picker. |
| **CONTENT** | **Curriculum Manager**| **Phase D4** | `content.curriculum.view` | Placeholder view explaining upcoming D4 lecture editor. |
| **MANAGEMENT** | **Students** | **Future** | `users.directory.view` | Placeholder view for user management. |
| **MANAGEMENT** | **Payments** | **Future** | `commerce.payments.view` | Placeholder view for commerce management. |
| **ADMINISTRATION** | **Staff & Identity** | D2 / D2.5 | None (Universal Login) | Staff browser authentication, device trust & RBAC matrix. |
| **ADMINISTRATION** | **Audit Logs** | **Phase D4** | `security.audit.view` | Placeholder view for security audit logs. |
| **SYSTEM** | **Hardware & Telemetry**| D1 / D2.5 | None (Universal Local) | CPU/GPU specs, CTranslate2 version, VRAM monitoring. |
| **SYSTEM** | **Settings** | D1 / D2.5 | None (Universal Local) | Application preferences, inference defaults, theme selection. |
| **SYSTEM** | **About & Credits** | D1 / D2.5 | None (Universal Local) | Build info, release hashes, open-source acknowledgments. |

### 2.2 Unimplemented Module Policy
In strict compliance with the Phase D2.5 directive:
- Unimplemented modules are **NEVER** labeled `ACTIVE`.
- Unimplemented modules display a distinct milestone tag (e.g. `Phase D3`, `Phase D4`).
- Clicking an unimplemented module renders a clean **Future Phase Placeholder Card** explaining:
  1. The target milestone roadmap.
  2. The server capability required once implemented.
  3. The current offline/staging availability.

---

## 3. WORKSPACE DASHBOARD (HOMEPAGE) SPECIFICATION

The Overview view serves as an adaptive operational cockpit rather than a static marketing page.

### 3.1 Authenticated Staff Mode
When `authState === "AUTHENTICATED"` and a valid `DesktopSession` is present:
1. **Staff Greeting & Status Banner:**
   - Displays avatar, staff full name, canonical role badge (e.g. `ADMINISTRATOR`, `FOUNDER`, `MODERATOR`), and assigned branch code.
   - Shows live server connection status (`Connected to LMS Staging/Production`).
2. **Authorized Quick Action Grid:**
   - Evaluates `session.capabilities`:
     - If user has `content.curriculum.subtitles.manage`: *"Launch AI Subtitle Studio"*.
     - If user has `security.audit.view`: *"Inspect Audit Trail"*.
     - If user has `hardware`: *"Check GPU Telemetry"*.
3. **Inference & Device Health Split Cards:**
   - **Workstation Acceleration:** Live GPU status (`NVIDIA RTX 5080 CUDA float16` or `Ryzen 9 CPU int8`) with model memory usage.
   - **Device Security & Session:** Client device label, IP, registration date, and live 15-minute access token TTL countdown.
4. **Recent Local Processing Stream:**
   - Compact table of the last 3-5 processed subtitle jobs with duration, model, language, and direct export actions.

### 3.2 Offline / Signed-Out Mode
When `authState === "SIGNED_OUT"`:
1. **Offline Autonomy Banner:**
   - Reassures user that the application is fully operational for speech-to-text without internet or cloud connection.
2. **Primary Actions:**
   - Primary CTA: *"Launch AI Subtitle Studio"* (direct jump to file transcription).
   - Secondary CTA: *"Sign In with Staff Account"* (opens browser authentication).
3. **Hardware Engine Snapshot:**
   - Real-time probe results (NVIDIA RTX 5080 detected, CUDA verified, Whisper models available).
4. **Recent Local History:**
   - Preserves completed local jobs from local database/store.

---

## 4. AUTHENTICATION & DEVICE TRUST UX SPECIFICATION

### 4.1 Strict Distinction of Real vs Simulated Modes
- **Real Browser Sign-In:**
  - Initiated via *"Sign In via Default Browser"*.
  - Calls native loopback listener on `127.0.0.1:<port>`.
  - Redirects to `/auth/desktop-authorize` on the LMS server.
  - Exchanges single-use auth code for real 15m JWT and 30d refresh token.
- **Development Simulation Mode:**
  - Used exclusively for offline development, automated screenshot capture, and UI design testing.
  - When triggered (via UI button or `auto_auth` URL parameter), the UI explicitly displays an amber warning banner:
    > `[DEVELOPMENT PREVIEW MODE] Simulated Administrator Session Loaded for UI Inspection.`
  - In production builds (`import.meta.env.PROD`), the simulation trigger is completely disabled and omitted from the bundle.

### 4.2 Credential Health & Revocation UX
- Real-time countdown timer showing remaining seconds for the 15-minute access token.
- Refresh action button (`RefreshCw`) with rotating spinner.
- *"Revoke Device Trust"* button opening a modal with destructive confirmation:
  - Explains that revocation severs access immediately across both desktop and web consoles.
  - Confirmation button requires deliberate user click (`"Yes, Revoke This Device"`).

---

## 5. ACCESSIBILITY & KEYBOARD NAVIGATION

1. **Focus Rings:** All interactive elements (`Button`, `Input`, `Select`, sidebar nav items) provide high-visibility focus indicators (`focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:outline-none`).
2. **Keyboard Shortcuts:**
   - `Ctrl + K`: Open Global Search.
   - `Alt + 1` through `Alt + 6`: Direct navigation to primary sections.
   - `Escape`: Close modals and drawers.
3. **Screen Readers:** ARIA attributes (`aria-label`, `aria-expanded`, `aria-busy`, `role="status"`) on icon buttons and dynamic indicators.
4. **Windows Scaling:** Relative units (`rem`) with minimum font sizes (11px) to prevent truncation at 125% and 150% DPI scaling.
