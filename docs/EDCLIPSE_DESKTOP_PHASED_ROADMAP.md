# EDCLIPSE 7.0 — DESKTOP CONTROL CENTER
# SIX-PHASE PRODUCT DELIVERY ROADMAP

**Document Version:** 1.0.0  
**Target Platform:** Windows 10 / Windows 11 (64-bit)  
**Governance:** Phased Delivery Contract — Single-Phase Execution Boundary Enforced

---

## ROADMAP OVERVIEW & IMPLEMENTATION BOUNDARY

The development of **Edclipse Desktop** is organized into six strictly sequenced phases. Each phase establishes prerequisites for subsequent milestones.

```
+--------------------------------------------------------------------------------------------------+
| [PHASE D1: IMPLEMENTED NOW]                                                                      |
| Desktop Foundation + Local AI Subtitle Studio                                                    |
| * Tauri v2 Windows shell           * Local Faster-Whisper & CTranslate2                          |
| * React 19 / TypeScript UI         * Hardware detection (Ryzen 9 / RTX 5080)                     |
| * Local settings & local history   * WebVTT / SRT export & Edclipse subtitle parser validation   |
+--------------------------------------------------------------------------------------------------+
                                                 |
                                                 v
+--------------------------------------------------------------------------------------------------+
| [PHASE D2: FUTURE PHASE ONLY]                                                                    |
| Staff Authentication & Secure API Foundation                                                     |
| * OAuth 2.0 PKCE browser flow      * Windows DPAPI secure token storage                          |
| * Server-authoritative RBAC 4.0    * Dynamic permission cache invalidation & audit logging       |
+--------------------------------------------------------------------------------------------------+
                                                 |
                                                 v
+--------------------------------------------------------------------------------------------------+
| [PHASE D3: FUTURE PHASE ONLY]                                                                    |
| Curriculum & Bunny Stream Management                                                             |
| * Native Curriculum Manager        * Direct TUS uploads with authoritative completion            |
| * Bunny video picker & bulk import * Captions sync & shared video collision protection           |
+--------------------------------------------------------------------------------------------------+
                                                 |
                                                 v
+--------------------------------------------------------------------------------------------------+
| [PHASE D4: FUTURE PHASE ONLY]                                                                    |
| Platform Administration Console                                                                  |
| * KPI & operations dashboard       * Students, enrollments, and support ticket center            |
| * Memberships, tiers & purchases   * Staff roles, overrides, and security audit log inspection   |
+--------------------------------------------------------------------------------------------------+
                                                 |
                                                 v
+--------------------------------------------------------------------------------------------------+
| [PHASE D5: FUTURE PHASE ONLY]                                                                    |
| Distributed Multi-Staff AI Worker Network                                                        |
| * Opt-in staff transcription grid  * Atomic Redis/Postgres job leases & heartbeats               |
| * Human-in-the-loop review queue   * Worker device registration & remote revocation              |
+--------------------------------------------------------------------------------------------------+
                                                 |
                                                 v
+--------------------------------------------------------------------------------------------------+
| [PHASE D6: FUTURE PHASE ONLY]                                                                    |
| Production Release & Security Hardening                                                          |
| * Windows Authenticode EV signing  * Edclipse-signed auto-updater with rollback                  |
| * Software Bill of Materials (SBOM)* Staged staff rollout & threat model verification            |
+--------------------------------------------------------------------------------------------------+
```

---

## PHASE DETAILS & ACCEPTANCE CRITERIA

### PHASE D1: DESKTOP FOUNDATION + LOCAL AI STUDIO (ACTIVE SCOPE)
* **Objective:** Deliver a functional, self-contained desktop application providing local AI transcription on Windows without requiring cloud authentication or server infrastructure.
* **Key Deliverables:**
  - Standalone desktop workspace (`apps/edclipse-desktop/`).
  - Tauri v2 + React 19 + TypeScript desktop shell.
  - Hardware detection module (CPU model, RAM, NVIDIA GPU model, VRAM, driver, CUDA UMD version).
  - FFmpeg integration for media validation and mono 16kHz WAV extraction.
  - Faster-Whisper / CTranslate2 Python transcription sidecar.
  - Model management interface for `tiny`, `base`, `small`, `medium`, and `large-v3` models.
  - Subtitle review and interactive cue editor with real-time text query filtering.
  - WebVTT and SubRip (.srt) exporters verified against Edclipse's server-side subtitle parser.
  - Local SQLite / encrypted file storage for user settings and job history.
  - Child process supervisor preventing orphaned FFmpeg/Python instances on exit.
* **Exit Criteria:**
  - [x] Hardware accurately detected on host machine without hardcoded fallbacks.
  - [x] End-to-end local transcription verified on real media file.
  - [x] Exported WebVTT accepted by Edclipse 7.0 subtitle parser (`src/lib/subtitles.ts`).
  - [x] Zero network connections to production Edclipse backend or Bunny CDN.

---

### PHASE D2: AUTHENTICATION + SECURE API FOUNDATION (FUTURE)
* **Objective:** Connect the desktop client to the authoritative Edclipse server using modern, passwordless desktop authentication standards.
* **Key Deliverables:**
  - Secure browser-based authentication flow (Authorization Code Flow with Proof Key for Code Exchange — PKCE, RFC 7636).
  - Loopback redirect receiver (`http://127.0.0.1:<random-port>/callback`) or custom URI protocol (`edclipse://auth`).
  - Windows Data Protection API (DPAPI) encrypted storage for refresh tokens and session identifiers.
  - Server-authoritative RBAC 4.0 synchronization (staff role, default permissions, ALLOW/DENY overrides).
  - Dynamic permission invalidation: desktop client polls or listens for permission revocation events.
  - Mutual TLS / TLS 1.3 encrypted API channel with pinning.
* **Entry Criteria:** Phase D1 verified and approved by platform owner.
* **Forbidden in D2:** Storing plaintext staff passwords in desktop memory or disk; simulating web login forms inside desktop webviews.

---

### PHASE D3: CURRICULUM + BUNNY MANAGEMENT (FUTURE)
* **Objective:** Enable authorized staff to create, edit, organize, and publish course curriculum and manage Bunny Stream video assets directly from the desktop.
* **Key Deliverables:**
  - Curriculum Manager desktop interface matching web features (drag-and-drop reordering, section management, lecture editing).
  - Bunny Stream Video Picker desktop integration with unassigned filtering.
  - Direct TUS resumable uploads from desktop with server-side upload completion integrity verification.
  - Bulk video import wizard with advisory-locked gapless sequence ordering.
  - Subtitle management: review, upload, edit, and delete caption tracks on Bunny CDN.
  - Shared Bunny GUID collision protection: desktop dialogs enforcing explicit acknowledgment before mutating shared video tracks.
* **Entry Criteria:** Phase D2 authenticated API client operational.

---

### PHASE D4: PLATFORM ADMINISTRATION CONSOLE (FUTURE)
* **Objective:** Expand the desktop control center to cover platform administrative domains.
* **Key Deliverables:**
  - **Executive Dashboard:** Course metrics, student growth, support backlog, and authorized revenue analytics.
  - **Student Management:** Learner search, progress inspection, enrollment grants/revocations, and account actions.
  - **Memberships & Tiers:** Subscription plan overview, student entitlement checks, and administrative overrides.
  - **Payments & Billing:** Transaction audit logs, manual verification workflows, and authorized refund requests.
  - **Support Center:** Real-time support inbox, ticket assignment, and student dialogue history.
  - **Staff & Permissions:** RBAC 4.0 user administration, personal ALLOW/DENY override management, and device inventory.
  - **Security & Audit Logs:** Immutable system audit viewer with filtering and forensic timeline export.
* **Entry Criteria:** Phase D3 verified; backend RBAC 4.0 endpoints prepared.

---

### PHASE D5: DISTRIBUTED MULTI-STAFF AI WORKER NETWORK (FUTURE)
* **Objective:** Form a voluntary, distributed transcription compute grid powered by staff workstations.
* **Key Deliverables:**
  - Explicit worker opt-in toggle (manual activation default; strictly no background auto-start).
  - Background task claimer querying backend job queue with atomic database advisory locks.
  - Worker lease management: 10-minute lease TTL with 30-second heartbeat pings.
  - Automatic crash recovery: unheartbeated jobs automatically released back to queue.
  - Pre-signed ephemeral audio download URLs (worker never holds permanent media storage credentials).
  - WebVTT payload submission to backend staging queue with human-in-the-loop review requirements.
  - Worker security policy: no remote desktop control, no remote shell execution, no forced processing.
* **Entry Criteria:** Phase D4 staff device registry operational.

---

### PHASE D6: PRODUCTION RELEASE HARDENING (FUTURE)
* **Objective:** Package, sign, and verify the production-grade Windows application for general staff deployment.
* **Key Deliverables:**
  - Microsoft Authenticode Extended Validation (EV) code signing for binaries and NSIS installers.
  - Cryptographically signed auto-update mechanism using Edclipse public key infrastructure.
  - Software Bill of Materials (SBOM) generation (CycloneDX / SPDX) and automated dependency vulnerability scans.
  - Windows Defender / SmartScreen reputation baseline establishment.
  - Staged staff rollout ring configuration (Canary, Staff Beta, Production Stable).
  - Incident response documentation and emergency remote application killswitch.
* **Entry Criteria:** Phases D1–D5 verified and penetration-tested.
