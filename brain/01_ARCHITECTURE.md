# System Architecture — EDCLIPSE

This document details the high-level architectural design, component layers, deployment model, and technology stack of **EDCLIPSE**.

---

## 1. High-Level Architecture Overview

```mermaid
flowchart TD
    Client["Client Browser\n(Desktop / Mobile)"]
    Cloudflare["Cloudflare Edge\n(WAF & Proxy)"]

    subgraph HostServer["Contabo Cloud VPS (Ubuntu 24.04)"]
        Caddy["Caddy 2.8 Reverse Proxy (:80, :443)\n(Automatic TLS, Zstandard, Proxy Headers)"]

        subgraph DockerBridge["Internal Docker Network"]
            subgraph AppLayer["Next.js 15 Standalone Web Container (:3000)"]
                MW["Next.js Edge Middleware\n(src/middleware.ts)"]
                AuthServer["Central Authorization Engine\n(src/lib/auth-server.ts)"]
                Regional["Payments 5.3.2 Regional & FX Engine\n(src/lib/payments/regional.ts)"]
                APIs["API Route Handlers (/api/*)"]
                UI["App Router Pages & Server Components"]
            end

            subgraph DataLayer["Persistence Layer"]
                Prisma["Prisma ORM Client (v6.4.1)"]
                Postgres["PostgreSQL 16 Container (:5432)\n(edclipse_postgres on NVMe Volume)"]
            end
        end
    end

    subgraph VideoCDN["External Video Infrastructure"]
        Bunny["Bunny Stream Video CDN\n(Signed Embed Tokens & Native Player)"]
    end

    Client -->|HTTPS Traffic| Cloudflare
    Cloudflare -->|Verified Origin Secret + CIDR| Caddy
    Caddy -->|Reverse Proxy| MW
    MW --> UI
    MW --> APIs
    APIs --> AuthServer
    APIs --> Regional
    AuthServer --> Prisma
    Regional --> Prisma
    Prisma --> Postgres
    Client -.->|Direct Stream Playback| Bunny
```

---

## 2. Technology Stack

| Layer | Technology | Version | Purpose |
| :--- | :--- | :--- | :--- |
| **Framework** | Next.js (App Router, Standalone) | 15.1.7 | Server-rendered React framework, Edge routing, Server Actions |
| **UI Library** | React | 19.0.0 | Component rendering, hooks, concurrent hydration |
| **Styling** | Tailwind CSS | 3.4.17 | Utility-first styling with dark theme palette |
| **Icons** | Lucide React | 1.16.0 | Iconography across student and admin interfaces |
| **Database** | PostgreSQL | 16-alpine | ACID relational database on persistent NVMe volume |
| **ORM** | Prisma | 6.4.1 | Schema management, type-safe queries, migrations |
| **Auth & Security** | bcryptjs & jose | bcryptjs 3.0.2, jose 6.0.8 | Password hashing & JWT token signing/verification |
| **Reverse Proxy** | Caddy | 2.8-alpine | Automatic TLS certificates, HTTP/2, Zstandard compression |
| **Deployment** | Contabo Cloud VPS | Ubuntu 24.04 | Containerized multi-service Docker Compose stack |
| **Video CDN** | Bunny Stream | Native | Signed token streaming, responsive delivery |

---

## 3. Directory Layout

```
Udemy AI Website/
├── brain/                       # Permanent architectural & operational documentation
├── prisma/
│   └── schema.prisma            # Database schema with 26 models (including Tag, CourseTag, SiteSetting)
├── scripts/                     # Automated migration, seed, and verification test suites
├── src/
│   ├── app/
│   │   ├── (auth)/              # Authentication & onboarding routes
│   │   ├── account/             # Student profile, membership, wallet, security, help
│   │   ├── admin/               # Platform Admin suite (users, courses, content, payments, staff, settings)
│   │   ├── api/                 # 40+ protected & public API route handlers
│   │   │   ├── admin/tags/      # Tag CRUD & course-tag associations
│   │   │   ├── courses/search/  # Debounced autocomplete search API
│   │   │   ├── embed/[lectureId]# Server-side validated dual-engine embed endpoint
│   │   │   └── settings/        # Public & admin authoritative site settings
│   │   ├── contact/             # Public contact page with ticket & discord links
│   │   ├── copyright/           # Copyright & DMCA policy
│   │   ├── courses/[slug]/      # Public/enrolled course syllabus & overview
│   │   ├── faq/                 # Dynamic FAQ & student guide
│   │   ├── learn/[slug]/[lectureId]/ # Dual-engine player experience with 2-row action bar
│   │   ├── privacy/             # Comprehensive privacy policy
│   │   ├── terms/               # Terms of Service
│   │   ├── layout.tsx           # Root layout with Navbar, FloatingSupportWidget
│   │   └── page.tsx             # Student dashboard (My Learning) with live search & tags
│   ├── components/
│   │   ├── Footer.tsx           # Universal dynamic footer reading from SiteSettings
│   │   ├── support/
│   │   │   └── FloatingSupportWidget.tsx # Bottom-right quick support launcher
│   │   ├── player/VideoPlayer.tsx # Video player with presentation mask & empty state
│   │   └── Navbar.tsx           # Student navigation bar
│   ├── hooks/
│   │   └── useSiteSettings.ts   # Cached client hook for authoritative site settings
│   ├── lib/
│   │   ├── auth-server.ts       # Central authorization and entitlement engine
│   │   ├── site-settings.ts     # Authoritative site settings types, defaults, validation
│   │   ├── tags.ts              # Normalized tag helpers and slugification
│   │   └── video-providers.ts   # Video source resolution & extraction
│   └── middleware.ts            # Edge session validation and redirection
└── package.json
```

---

## 4. Subsystem Architectures

### 4.1 Global Site Settings Single Source of Truth
- **Database Model**: `SiteSetting` key-value pairs with typed schema keys (`supportDisplayName`, `supportEmail`, `supportOfflineMessage`, `discordInviteUrl`, `footerTagline`, `copyrightText`, `platformTitle`).
- **Server Module** (`src/lib/site-settings.ts`): Provides `getAuthoritativeSiteSettings()` with fallback defaults and `validateSiteSettings(input)` with strict URL/email validation.
- **Client Hook** (`src/hooks/useSiteSettings.ts`): Caches settings in memory with in-flight deduplication to avoid repetitive fetches.
- **Propagation**: UI components (`Footer`, `FloatingSupportWidget`, `/contact`, `/faq`, `/account`) consume settings reactively. Updates in `/admin/settings` take effect immediately platform-wide.

### 4.2 Normalized Course Tag System
- **Models**:
  - `Tag`: `id`, `name`, `slug` (unique lowercase), `colorHex`, timestamps.
  - `CourseTag`: `courseId`, `tagId` with composite primary key `@@id([courseId, tagId])`.
- **Search & Filtering**: `/api/courses/search?q=...` performs indexed case-insensitive lookups across course titles, descriptions, categories, and normalized tag names. My Learning dashboard provides tag filter chips and debounced autocomplete suggestions.

### 4.3 Video Provider Availability & Player Architecture
- **Dual-Engine Architecture**: Bunny Stream (Engine A) and Google Drive (Engine B).
- **Adaptive Provider Availability**:
  - Automatically identifies existing streams per lecture.
  - Defaults to Bunny when available; falls back to Google Drive when Bunny is absent; displays clear "Video unavailable" empty state when neither exists.
  - Remembers user's manual engine choice only when both options exist.
- **Mobile Responsive Action Bar**:
  - Two-row structure on mobile devices: Row 1 carries provider dropdown, Mark Done (`whitespace-nowrap`), and Save; Row 2 carries Previous and Next buttons.
  - Google Drive presentation mask prevents unauthorized pop-outs on touch and pointer interactions.

