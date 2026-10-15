# EDCLIPSE DESKTOP CONTROL CENTER
# FUTURE UX & PERMISSION ENHANCEMENT PROPOSALS
## Architectural Proposals for Owner Review — Zero Production Activation

---

## 1. NOTICE & GOVERNANCE DISCLAIMER

> [!IMPORTANT]
> **THIS DOCUMENT IS AN ADVISORY PROPOSAL ONLY.**
> None of the permissions or features described in this document have been implemented, registered, or activated in Phase D2.5.
> The existing Edclipse Staff & Permissions RBAC 4.0 registry remains 100% unaltered.
> Implementing any proposed capability requires explicit written authorization from the Platform Owner.

---

## 2. PROPOSED FUTURE CAPABILITY SPECIFICATIONS

### Proposal 1: `desktop.device.remote_wipe` (High-Risk Device Security)
- **Problem Statement:** Currently, when an administrator revokes a device via `/api/desktop/device/revoke`, the server severs session tokens, but the local workstation retain cached files (e.g. locally exported subtitle transcripts) until manually deleted.
- **Proposed Capability ID:** `desktop.device.remote_wipe`
- **What It Protects:** Authorizes an administrator to issue an authenticated cryptographic wipe command that instructs the desktop app to purge local history, cached model weights, and sensitive transcripts upon next connection.
- **Backend Routes Affected:** `POST /api/desktop/device/wipe-signal`
- **Candidate Roles:** `FOUNDER`, `HEAD_ADMINISTRATOR` only (`OWNER_ONLY` or `HIGH_RISK`).
- **Security Risks:** Malicious invocation could cause accidental deletion of unsaved local subtitle work on a staff PC.
- **Mitigation & Invariants:** Requires dual-confirmation modal with administrator password re-entry; only purges application-specific AppData folders, never user documents.

### Proposal 2: `desktop.network.worker_node` (Distributed Staff Transcription Network)
- **Problem Statement:** In Phase D5, staff workstations with powerful NVIDIA GPUs (e.g. RTX 5080) will be able to opt-in as background transcription nodes for the platform. Not all staff should have the authority to register their machine as a network worker.
- **Proposed Capability ID:** `desktop.network.worker_node`
- **What It Protects:** Authorizes a staff workstation to accept transcription jobs queued by other instructors or staff members.
- **Backend Routes Affected:** `POST /api/desktop/network/jobs/claim`, `POST /api/desktop/network/jobs/complete`
- **Candidate Roles:** `ADMINISTRATOR`, `HEAD_ADMINISTRATOR`, `FOUNDER`, `INSTRUCTOR` with explicit administrator approval.
- **Security Risks:** Exposes audio snippets to worker nodes.
- **Mitigation & Invariants:** End-to-end encrypted job payloads; strict worker verification; audit logging of every node execution.

### Proposal 3: `desktop.telemetry.view_fleet` (Centralized Fleet Telemetry)
- **Problem Statement:** Platform administrators cannot currently see the hardware health or Whisper model status of staff desktop installations across the organization.
- **Proposed Capability ID:** `desktop.telemetry.view_fleet`
- **What It Protects:** Authorizes viewing an aggregated dashboard of enrolled desktop client hardware, driver versions, and compute capacity.
- **Backend Routes Affected:** `GET /api/desktop/telemetry/fleet`
- **Candidate Roles:** `ADMINISTRATOR`, `HEAD_ADMINISTRATOR`, `FOUNDER`.
- **Security Risks:** Potential disclosure of staff hardware configurations.
- **Mitigation & Invariants:** Zero collection of personal files, MAC addresses, or non-workstation telemetry.

---

## 3. PROPOSED UX ENHANCEMENTS FOR FUTURE PHASES

1. **Permission Visual Diff Tool:** A side-by-side comparison modal in the Staff & Permissions console showing exactly how an individual staff member's effective capabilities differ from their role baseline due to personal ALLOW/DENY overrides and branch ceilings.
2. **Subtitles Live Waveform Visualizer:** Integrating a WebAudio/Canvas audio waveform into the AI Subtitle Studio cue editor to allow visual snapping of subtitle cue start/end boundaries to speech pauses.
3. **Multi-File Batch Queue:** Expanding the Subtitle Studio to accept an entire folder of course lecture videos, sequentially transcribing them via the RTX 5080 GPU with queue reordering and automatic VTT export.
