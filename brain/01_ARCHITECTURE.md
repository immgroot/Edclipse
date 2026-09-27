# System Architecture — VAULT LEARN

This document details the high-level architectural design, component layers, deployment model, and technology stack of **VAULT LEARN**.

---

## 1. High-Level Architecture Overview

```mermaid
flowchart TD
    Client["Client Browser\n(Desktop / Mobile)"]

    subgraph EdgeLayer["Edge / Middleware Layer"]
        MW["Next.js Edge Middleware\n(src/middleware.ts)"]
    end

    subgraph AppLayer["Next.js 15 App Router (Node.js Runtime)"]
        subgraph StudentUI["Student UI Routes"]
            Dashboard["/ (My Learning)"]
            CourseOverview["/courses/[slug]"]
            PlayerPage["/learn/[slug]/[lectureId]"]
            AccountPage["/account"]
            SupportPage["/support (Student Support Desk)"]
            AuthPages["/login, /register, /pending-approval, /invite/accept"]
        end

        subgraph AdminUI["Admin Console Routes"]
            AdminDash["/admin"]
            AdminUsers["/admin/users, /admin/users/[id]"]
            AdminStaff["/admin/platform-team (Staff & Permissions)"]
            AdminSupport["/admin/support (Support Desk Queue)"]
            AdminFeatures["/admin/features (Feature Control Center)"]
            AdminOwnerClaim["/admin/claim-owner (Super Admin Setup)"]
            AdminCourses["/admin/courses"]
            AdminContent["/admin/content"]
            AdminPayments["/admin/payments"]
        end

        subgraph APILayer["API Route Handlers"]
            AuthAPIs["/api/auth/* (login, register, me, change-password, invitation)"]
            StaffAPIs["/api/admin/staff/* (list, invite, permissions)"]
            OwnerClaimAPIs["/api/admin/owner-claim/* (start, mfa-init, complete, status)"]
            SupportAPIs["/api/support/* (student tickets), /api/admin/support (staff queue)"]
            FeatureAPIs["/api/admin/features (flags, circuit breakers)"]
            CourseAPIs["/api/courses/* (catalog, overview, enroll)"]
            MediaAPIs["/api/video/*, /api/embed/*, /api/attachments/*"]
            UserAPIs["/api/progress, /api/notes, /api/bookmarks"]
            AdminAPIs["/api/admin/* (users, courses, payments, stats)"]
        end

        AuthServer["Central Authorization Engine\n(src/lib/auth-server.ts)"]
    end

    subgraph DataLayer["Persistence Layer"]
        Prisma["Prisma ORM Client (v6.19.3)"]
        Postgres["Neon PostgreSQL Database\n(Serverless with Connection Pooling)"]
    end

    subgraph ExternalSources["External Video / Media Storage"]
        GDrive["Google Drive Video Storage"]
        DirectCDN["Direct Video Streams / Uploads"]
    end

    Client -->|HTTPS Request| MW
    MW -->|Authorized Route| AppLayer
    StudentUI --> APILayer
    AdminUI --> APILayer
    APILayer --> AuthServer
    AuthServer --> Prisma
    Prisma --> Postgres
    MediaAPIs -->|Stream Proxy (HTTP Range)| GDrive
    MediaAPIs -->|Stream Proxy| DirectCDN
```

---

## 2. Technology Stack

| Layer | Technology | Version | Purpose |
| :--- | :--- | :--- | :--- |
| **Framework** | Next.js (App Router) | 15.5.26 | Server-rendered React framework, Edge routing, Server Actions |
| **UI Library** | React | 19.0.0 | Component rendering, hooks, hydration |
| **Styling** | Tailwind CSS | 3.4.1 | Utility-first styling with dark theme palette |
| **Icons** | Lucide React | 0.469.0 | Iconography across student and admin interfaces |
| **Database** | PostgreSQL (Neon) | PostgreSQL 16 | Serverless relational database with pooling |
| **ORM** | Prisma | 6.19.3 | Schema management, type-safe queries, migrations |
| **Auth & Security** | bcryptjs & jose | bcryptjs 2.4.3, jose 5.9.6 | Password hashing & JWT token signing/verification |
| **Deployment** | Vercel | Production | Serverless hosting with automatic edge routing |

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

