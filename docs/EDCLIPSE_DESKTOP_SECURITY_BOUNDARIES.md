# EDCLIPSE 7.0 — DESKTOP CONTROL CENTER
# SECURITY ARCHITECTURE & PRIVACY BOUNDARIES

**Document Version:** 1.0.0  
**Classification:** Security Architecture Baseline  
**Scope:** Windows Desktop Host (Rust), Webview (React), Python Sidecar, and Network Interfaces

---

## 1. THREAT MODEL & FUNDAMENTAL SECURITY POSTURE

Edclipse Desktop operates under a **Zero-Trust Client Model**. Because the desktop application runs on workstations owned or managed by various staff members, the client runtime environment cannot be inherently trusted by the Edclipse production server.

```
+---------------------------------------------------------------------------------------------------+
|                                     UNTRUSTED CLIENT BOUNDARY                                     |
|                                                                                                   |
|   +--------------------------------------------------------------------------------------------+  |
|   |                       WORKSTATION ENVIRONMENT (STAFF WINDOWS PC)                           |  |
|   |                                                                                            |  |
|   |   +------------------------------------------------------------------------------------+   |  |
|   |   |                                 EDCLIPSE DESKTOP                                   |   |  |
|   |   |                                                                                    |   |  |
|   |   |   [UI Layer: React / HTML5]   <--- IPC (Typed RPC) --->   [Core Host: Rust/Tauri]  |   |  |
|   |   |                                                               |                    |   |  |
|   |   +---------------------------------------------------------------|--------------------+   |  |
|   |                                                                   |                        |  |
|   |   [Controlled Temp Storage] <--- Standard I/O Pipe ---> [Python Sidecar: Faster-Whisper]  |  |
|   +-------------------------------------------------------------------|------------------------+  |
+-----------------------------------------------------------------------|---------------------------+
                                                                        |
                                         (Strictly TLS 1.3 / Enforced Mutual Authentication)
                                                                        v
+---------------------------------------------------------------------------------------------------+
|                                       TRUSTED SERVER BOUNDARY                                     |
|                                                                                                   |
|   * Authoritative RBAC 4.0 Permission Engine            * PostgreSQL 16 Private Network          |
|   * Per-User Explicit ALLOW / DENY Overrides            * Bunny Stream Direct API Master Keys     |
|   * Device Session Registry & Remote Revocation         * Cryptographic Nonce & Confirmation Srv  |
|   * Immutable Append-Only Audit Logging                 * Payment Gateway Private Credentials     |
+---------------------------------------------------------------------------------------------------+
```

---

## 2. SERVER-AUTHORITATIVE RBAC 4.0 INTEGRATION

1. **Client UI State is Advisory Only:** Hiding or disabling buttons in the desktop interface is strictly an ergonomic UX measure. The desktop UI does not represent a security perimeter.
2. **Mandatory Server Verification:** Every administrative operation transmitted by the desktop client is verified server-side against:
   - Valid, unexpired, unrevoked JWT session token.
   - Staff membership role status (`role: "ADMIN" | "FOUNDER" | "STAFF"`).
   - Default role capability matrix (e.g., `curriculum.manage`, `subtitles.manage`, `users.view`).
   - Personal per-user `StaffPermissionOverride` records (`ALLOW` or `DENY`).
   - Organizational and branch ceilings.
   - Object-level ownership constraints (e.g., instructor course scope).
3. **No Local Privilege Escalation:** An unprivileged user running Edclipse Desktop on their local machine cannot grant themselves administrative permissions, bypass denied capabilities, or forge API calls.
4. **No Direct Database Connections:** The desktop client possesses zero database driver logic or credentials to connect to production PostgreSQL. All data queries and mutations must flow through authoritative HTTP endpoints.

---

## 3. CLOUD CREDENTIALS & SECRET ISOLATION

To prevent catastrophic credential exfiltration from staff workstations:
* **Zero Cloud Secrets in Desktop Binaries:**
  - Bunny Stream API keys, Video Library access tokens, and storage passwords are never embedded in the desktop executable, configuration files, or local storage.
  - Stripe, PayPal, Safepay, and NOWPayments API keys are strictly retained within server-side environment variables.
  - JWT signing secrets (`NEXTAUTH_SECRET`) and database connection strings are never distributed to clients.
* **Ephemeral Pre-Signed Media Operations:**
  - Video uploads use short-lived presigned TUS signatures generated dynamically by the backend (`POST /api/admin/videos/bunny`).
  - Video playback uses expiring signed embed tokens with IP and referer binding (`/api/embed/[lectureId]`).

---

## 4. LOCAL PRIVACY GUARANTEES & CLIENT RESTRICTIONS

Edclipse Desktop adheres to strict privacy and operational constraints:

| Category | Forbidden Behavior | Enforced Guarantee |
|---|---|---|
| **Audio / Video Surveillance** | No screen capture, webcam, or microphone access | Zero permissions requested in Tauri capability manifests; no media capture APIs integrated |
| **Data Scraping** | No browser cookie extraction, browser history reading, or credential harvesting | Application executes strictly in its own isolated user-data container (`%LOCALAPPDATA%\EdclipseDesktop`) |
| **Filesystem Boundaries** | No scanning of user personal folders (Desktop, Documents, Pictures, Downloads) | Only files explicitly selected by the staff member via native Windows Open File Dialogs are accessed |
| **Background Processing** | No hidden background tasks, autostart on Windows boot, or unmonitored processing | AI processing runs strictly upon explicit manual staff initiation; zero startup registry entries |
| **Hardware Tampering** | No GPU overclocking, voltage adjustments, or fan curve tampering | Hardware monitoring queries WMI/NVML strictly in read-only telemetry mode |
| **Cryptocurrency** | No mining or unauthorized compute cycles | Engine runs solely user-directed Faster-Whisper inference tasks |

---

## 5. PYTHON SIDECAR HARDENING & SUBPROCESS SUPERVISION

The local transcription engine runs in a dedicated Python sidecar supervised by the Rust host:

1. **Anonymous Pipe IPC (Zero Network Ports):**
   - The sidecar communicates exclusively through anonymous standard I/O pipes (`stdin` and `stdout`).
   - No TCP or HTTP listener is bound on `127.0.0.1` or `0.0.0.0`. This prevents any other process or malware on the local machine from communicating with or hijacking the Python sidecar.
2. **Whitelist-Only Structured Command Protocol:**
   - The Python sidecar processes only strictly schema-validated JSON commands:
     - `PROBE_HARDWARE`: Query CPU, RAM, and CUDA device compatibility.
     - `LIST_MODELS`: Return installed and available model inventory.
     - `DOWNLOAD_MODEL`: Download verified Whisper weights from trusted HuggingFace repositories.
     - `TRANSCRIBE`: Process an extracted audio file with specified model and compute parameters.
     - `CANCEL`: Abort an active inference task immediately.
   - Dynamic code evaluation (`eval()`, `exec()`, `importlib.import_module` on user input) is strictly prohibited.
3. **Shell-Free Execution:**
   - FFmpeg and Python sidecars are spawned using direct Windows Win32 API calls (`CreateProcessW`) with `CREATE_NO_WINDOW` flags.
   - No shell (`cmd.exe` or `powershell.exe`) is invoked, eliminating command interpolation attacks.
4. **Windows Job Object Termination Guarantee:**
   - The Rust host assigns all spawned child processes (Python and FFmpeg) to a Windows **Job Object** configured with `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`.
   - If the main desktop process exits or is killed, Windows kernel guarantees instantaneous termination of all sidecars.
5. **Temporary Storage Sanitation:**
   - Audio extracted by FFmpeg is written to `%LOCALAPPDATA%\EdclipseDesktop\temp\edclipse_<uuid>.wav`.
   - Temporary files are wiped immediately upon task completion, task failure, cancellation, or application startup/shutdown.

---

## 6. WINDOWS EXECUTION & INTEGRITY BOUNDARIES

1. **Standard User Privileges (Least Privilege):**
   - Edclipse Desktop executes with standard unprivileged user credentials.
   - It does not require or request UAC administrative elevation (`requireAdministrator` is disabled in the application manifest).
2. **No Kernel Drivers:**
   - The application does not install kernel-mode drivers, filter drivers, or root certificates.
3. **Secure Credential Storage:**
   - In Phases D2+, session tokens and device identifiers will be encrypted on disk using the **Windows Data Protection API (DPAPI)** via `CryptProtectData`, binding secrets to the local Windows user account and hardware TPM.
