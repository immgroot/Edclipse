# System Architecture Specification — EDCLIPSE

This document details the architectural design, component layers, deployment model, and technology stack of **EDCLIPSE** ("Premium learning. Within reach.") and the **Edclipse Desktop Control Center**.

---

## 1. High-Level Architecture Overview

```mermaid
flowchart TD
    subgraph ClientLayer ["Client Layer"]
        StudentBrowser["Student Browser (Desktop / Mobile)\n(Chrome, Safari, Firefox, Edge)"]
        StaffBrowser["Staff Admin Browser\n(20 Dedicated Admin Sub-consoles)"]
        DesktopApp["Edclipse Desktop Control Center (v1.2.3)\n(Tauri v2 + Windows 11 x64)"]
    end

    subgraph DesktopNativeRuntime ["Desktop Workstation Runtime (Windows 11 x64)"]
        TauriCore["Tauri v2 Rust Core Runtime\n(30 Native IPC Commands, AppState Guard)"]
        WhisperSidecar["Faster-Whisper Sidecar (engine.py)\n(CTranslate2 4.8.3, cuBLAS 12, cuDNN 9, PyAV)"]
        LocalGPU["Local NVIDIA GeForce RTX 5080 (16GB VRAM)\n(cuBLAS 12, float16 / bfloat16 / int8)"]
        LocalCPU["AMD Ryzen 9 9950X3D (32 Cores Fallback)\n(AVX2 / AVX-512 Vectorization)"]
        LocalFS["Local File System\n(%LOCALAPPDATA%/EdclipseDesktop)"]

        DesktopApp <--> TauriCore
        TauriCore <--> WhisperSidecar
        WhisperSidecar --> LocalGPU
        WhisperSidecar --> LocalCPU
        TauriCore <--> LocalFS
    end

    subgraph ProductionVPS ["Contabo Cloud VPS (169.58.74.10, Ubuntu 24.04)"]
        Caddy["Caddy 2.8 Reverse Proxy (:80, :443)\n(Automated Let's Encrypt TLS, HTTP/2, Zstandard)"]

        subgraph DockerComposeStack ["Multi-Service Docker Network"]
            NextWeb["Next.js 15 Standalone Web Container (:3000)\n(React 19, TypeScript, Edge Middleware, 155 REST Routes)"]
            Postgres["PostgreSQL 16 Container (:5432)\n(edclipse_postgres, 78 Models, NVMe Volume)"]
        end

        Caddy --> NextWeb
        NextWeb --> Postgres
    end

    subgraph ExternalCloudServices ["External Cloud Services"]
        BunnyStream["Bunny Stream CDN (Library 763761)\n(Direct TUS Uploads & Signed Playback)"]
        BunnyStorage["Bunny Storage (Support Attachments)\n(Private Authenticated Streaming Proxy)"]
        PaymentRails["Payment Gateways\n(Safepay, NOWPayments Crypto, Bank Wire)"]
    end

    StudentBrowser -->|HTTPS / WSS| Caddy
    StaffBrowser -->|HTTPS / WSS| Caddy
    DesktopApp -->|Direct Resumable TUS Upload| BunnyStream
    TauriCore -->|OAuth 2.0 PKCE / REST API| Caddy
    NextWeb -->|Video Metadata & Presigned Keys| BunnyStream
    NextWeb --> BunnyStorage
    NextWeb --> PaymentRails
    StudentBrowser -.->|HLS Video Streaming| BunnyStream
```

---

## 2. Technology Stack Breakdown

| Subsystem / Layer | Technology | Version | Purpose & Invariants |
| :--- | :--- | :--- | :--- |
| **Full-Stack Web App** | Next.js (App Router, Standalone) | 15.1.7 | Server-rendered React framework, Edge routing, Server Actions |
| **Frontend Framework** | React | 19.0.0 | Concurrent hydration, Server Components, client hooks |
| **Styling & Icons** | Tailwind CSS & Lucide React | 3.4.17 / 1.16.0 | Dark theme palette (`#09090b`), responsive design system |
| **Database Engine** | PostgreSQL (Docker Container) | 16-alpine | ACID relational database on persistent NVMe volume |
| **Database ORM** | Prisma ORM | 6.4.1 | 78 models, type-safe queries, migration management |
| **Auth & Security** | bcryptjs, jose, maxmind, qrcode | 3.0.2 / 6.0.8 | AES-256-GCM, HMAC-SHA256, RFC 6238 TOTP, JWT, GeoIP |
| **Reverse Proxy** | Caddy | 2.8-alpine | Automated Let's Encrypt TLS certificates, HTTP/2, Zstandard |
| **Production Host** | Contabo Cloud VPS | Ubuntu 24.04 | IP `169.58.74.10`, Docker Compose architecture |
| **Video CDN** | Bunny Stream | Library 763761 | SHA-256 signed tokens, responsive HLS, anti-piracy watermarking |
| **Desktop Framework** | Tauri v2.0 | 2.0.0 | Rust native core, Windows 10/11 x64 desktop execution |
| **Desktop Frontend** | React 19 + TypeScript + Vite | Vite 6.2.0 | 15 specialized views, custom Windows titlebar, 10 services |
| **Local AI Engine** | Faster-Whisper + CTranslate2 | 4.8.3 | Speech-to-text neural transcription on local NVIDIA RTX 5080 |
| **Hardware Target** | NVIDIA GeForce RTX 5080 | 16GB VRAM | cuBLAS 12, cuDNN 9, PyAV decoding, zero cloud transcription fees |

---

## 3. Directory Layout & Module Structure

```
Udemy AI Website/
├── apps/
│   └── edclipse-desktop/        # Windows Tauri v2 Desktop Control Center
│       ├── package.json         # Desktop dependencies (React 19, Vite, Lucide)
│       ├── sidecar/             # Local Faster-Whisper Python engine
│       │   ├── engine.py        # CTranslate2 / CUDA RTX 5080 transcription daemon
│       │   └── venv/            # Python 3.12 virtual environment (cuBLAS, cuDNN)
│       ├── src/
│       │   ├── App.tsx          # Desktop root view container with session watchdog
│       │   ├── components/      # UI components (TitleBar, modals, tabs)
│       │   ├── services/        # 10 frontend service modules (Auth, Importer, TUS, Video)
│       │   ├── types.ts         # Desktop TypeScript contract definitions
│       │   ├── version.ts       # Unified desktop version single source of truth (v1.2.3)
│       │   └── views/           # 15 specialized desktop views
│       └── src-tauri/           # Tauri Rust native backend
│           ├── Cargo.toml       # Rust dependencies
│           ├── tauri.conf.json  # Tauri app configuration & security permissions
│           └── src/lib.rs       # 30 native Rust commands & AppState session guard
├── brain/                       # Authoritative platform documentation & architecture
├── prisma/
│   ├── schema.prisma            # Relational database schema with 78 models
│   └── migrations/              # 14 on-disk migration steps
├── scripts/                     # Automated migration, seed, and verification test suites
├── src/
│   ├── app/
│   │   ├── (auth)/              # Authentication & onboarding routes
│   │   ├── account/             # Student profile, security, MFA, sessions, devices
│   │   ├── admin/               # 20 Platform Admin sub-consoles
│   │   ├── api/                 # 155 protected & public REST API route handlers
│   │   │   ├── admin/           # 57 administrative routes (RBAC, payments, support)
│   │   │   ├── auth/            # 23 identity, session, and MFA routes
│   │   │   ├── desktop/         # 24 native desktop gateway endpoints
│   │   │   ├── checkout/        # Payments 5.0 checkout and attempt routes
│   │   │   ├── orders/          # Order history and verified receipts
│   │   │   ├── support/         # Student support ticketing and attachments
│   │   │   ├── courses/         # Storefront discovery, syllabus, reviews
│   │   │   └── webhooks/        # Safepay & NOWPayments webhook handlers
│   │   ├── courses/             # Public/enrolled course syllabus & details
│   │   ├── learn/               # Immersive HLS video player with dynamic watermarks
│   │   ├── my-learning/         # Student enrolled library & progress dashboard
│   │   ├── wallet/              # Multi-currency wallet balance & top-up
│   │   └── page.tsx             # Private LMS root page with dynamic storefront
│   ├── components/              # Shared UI components (Navbar, Footer, Player, Admin)
│   ├── lib/                     # Server-side business logic & service engines
│   │   ├── payments/            # Payments 5.0 state machine, fulfillment, adapters
│   │   ├── permissions/         # RBAC 4.0 capability registry (4,221 lines) & evaluator
│   │   ├── auth-server.ts       # Central server session validation & audit logs
│   │   ├── bunny.ts             # Bunny Stream client & signed embed tokens
│   │   ├── mfa.ts               # Two-Factor authentication engine (TOTP + Email)
│   │   ├── regional.ts          # Multi-currency formatting & FX rate resolver
│   │   └── workspace-service.ts # Course workspace & asset staging hierarchy
│   └── middleware.ts            # Edge routing, session verification, loopback allowlist
└── tests/                       # Automated regression, security & integration suites
```

---

## 4. Key Subsystem Boundaries

### 4.1. Authentication, Sessions & Security
- **Dual-Method MFA**: Authenticator App (RFC 6238 TOTP with AES-256-GCM encrypted secrets) and Email OTP (HMAC-SHA256).
- **Session Limits**: Enforces 5 concurrent sessions for Staff (FIFO eviction) and 1 or 2 concurrent sessions for Students (`SINGLE_DEVICE` / `TWO_DEVICES` policy).
- **Desktop Loopback PKCE**: System browser OAuth 2.0 PKCE loopback binding on `127.0.0.1` or `localhost`.
- **Desktop Watchdog**: 60-second online revalidation against `/api/desktop/me`; revoked devices are kicked to the welcome screen in < 60s.

### 4.2. Local Whisper AI & Subtitle Studio
- **Local Neural Execution**: Faster-Whisper model runs inside a dedicated Python subprocess (`engine.py`) using `ctranslate2 4.8.3`.
- **GPU Acceleration**: Utilizes local NVIDIA GeForce RTX 5080 with 16GB of VRAM and cuBLAS 12 / cuDNN 9 libraries.
- **Audio Decoding**: Native FFmpeg container decoding and 16kHz resampling via PyAV.
- **Zero Cloud Costs**: All speech-to-text processing occurs on-premise on workstation hardware; zero third-party transcription fees.

### 4.3. Payments & Commerce 5.0
- **Canonical State Machine**: Enforces strict transitions across `PENDING`, `PROCESSING`, `PAID`, `FULFILLED`, `CANCELLED`, `FAILED`, `REFUNDED`.
- **Atomic Fulfillment**: Database-level pessimistic locking (`SELECT ... FOR UPDATE`) prevents double-credit race conditions.
- **Multi-Currency Support**: USD base currency with regional PKR (`Rs`) and INR (`₹`) rules, quote expiration, and historical FX audits.
- **Non-Negative Balance Constraint**: Enforced at the PostgreSQL level (`CHECK ("walletBalanceMinor" >= 0)`).

### 4.4. Video Delivery & Anti-Piracy Watermarking
- **Bunny Stream Integration**: Direct resumable TUS uploads using SHA-256 presigned signatures.
- **Signed Embed Tokens**: Direct video stream URLs are never exposed in unauthenticated payloads.
- **Dynamic Watermark**: Real-time canvas overlay rendering `EDCLIPSE@<username>` derived strictly from authenticated student profile name.
