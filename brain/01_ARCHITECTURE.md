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
├── brain/                       # Permanent architectural & operational documentation (18 files)
├── prisma/
│   └── schema.prisma            # Database schema with 11 core models
├── scripts/
│   ├── migrate_existing_users.js# Migration script for existing accounts
│   └── verify_access_system_e2e.js # End-to-end automated verification suite
├── src/
│   ├── app/
│   │   ├── (auth)/
│   │   │   ├── login/           # Email & password login
│   │   │   ├── register/        # Account application
│   │   │   └── pending-approval/# Waiting room for admin review
│   │   ├── account/             # Student profile, membership, quota, password
│   │   ├── admin/               # Admin console (users, courses, content, payments)
│   │   ├── api/                 # 30+ server API route handlers
│   │   ├── courses/[slug]/      # Public/enrolled course syllabus & overview
│   │   ├── learn/[slug]/[lectureId]/ # Dual-engine player experience
│   │   ├── layout.tsx           # Root HTML and metadata layout
│   │   └── page.tsx             # Student dashboard (My Learning)
│   ├── components/
│   │   ├── admin/AdminNav.tsx   # Admin navigation sidebar
│   │   ├── player/VideoPlayer.tsx # Dual-engine video player component
│   │   ├── ui/                  # Reusable UI primitives (Modal, ProgressBar, etc.)
│   │   └── Navbar.tsx           # Student navigation bar
│   ├── lib/
│   │   ├── auth-server.ts       # Central authorization and entitlement engine
│   │   ├── auth.ts              # Session and token utilities
│   │   ├── db.ts                # Prisma client singleton
│   │   ├── types.ts             # TypeScript interface definitions
│   │   └── video-providers.ts   # Video URL parsers and proxy extractors
│   └── middleware.ts            # Edge session validation and redirection
└── package.json
```
