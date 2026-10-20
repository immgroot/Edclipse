# EDCLIPSE — Premium Learning Platform

**EDCLIPSE** ("Premium learning. Within reach.") is a private, security-hardened learning management platform designed for serious learners, cohorts, and study partners. It couples a modern dark-first design system with an enterprise-grade commercial engine, server-authoritative regional pricing, and multi-rail cross-currency bank settlements.

---

## 🌟 Key Platform Highlights

- **Private Onboarding & Identity Verification**:
  - 3-stage lifecycle: `UNVERIFIED` &rarr; `PENDING` &rarr; `ACTIVE`.
  - Self-registration requires email verification using single-use, 24-hour cryptographically hashed tokens.
  - Explicit administrator review and approval required before learners can access courses or media.
- **Enterprise Authentication & Session Security**:
  - Secure HTTP-only, SameSite encrypted cookies powered by JOSE JWT.
  - Single active session per learner with instantaneous displacement detection (`sessionVersion` increments).
  - Trusted device fingerprinting, session revocation, and security audit log.
- **Dynamic Membership Tiers & Credit Economics**:
  - Four distinct tiers (Starter, Core, Plus, Elite) operating on standardized **30-day periods** ([Master Product Plan](brain/EDCLIPSE_MASTER_PRODUCT_PLAN.md)).
  - Inviolable fixed cost: **Exactly 1 credit per eligible course unlock** across all tiers; variable credit pricing strictly prohibited.
  - **Starter Free Tier**: 1 credit upon email verification, 1 credit per rolling 30-day cycle, strictly non-stacking (max balance 1). Supported by display & YouTube-style video ads (pre-roll + 50% mid-roll; **`PLANNED`** feature governed by System 5 & `OPEN-DEC-08`); **ads never award credits**.
  - **Paid Core, Plus & Elite Tiers**: 100% platform ad-free (**`PLANNED`** ad removal), admin-editable first-purchase and renewal allowances, and progressive course catalog access.
  - Authoritative entitlement resolution prevents subscription stacking, isolates wallet funds from credit ledgers, and preserves learning progress on expiry.
- **Server-Authoritative Regional Catalog Pricing**:
  - Accounts are irrevocably bound to their regional pricing denomination at registration:
    - **Pakistan (`PK`)**: Locked to **PKR** (Core: Rs 400.00, Plus: Rs 699.00, Elite: Rs 1,499.00).
    - **India (`IN`)**: Locked to **INR** (Admin-configured tier prices; never fabricated).
    - **Global / Other (`GLOBAL`)**: Locked to **USD** (Core: $2.49, Plus: $3.99, Elite: $7.49).
  - Network-verified GeoIP trust boundary fails closed to `GLOBAL` (USD) against direct client header spoofing.
  - Client currency toggles are disabled across all buyer surfaces; order creation rejects client currency overrides (`400 CLIENT_CURRENCY_OVERRIDE_FORBIDDEN`).
- **Payments 5.3.2 Cross-Currency Bank Settlement Engine**:
  - Decoupled settlement enables students to pay into any verified receiving bank account (USD, PKR, INR).
  - Converts base order prices via server-authoritative fixed-point exchange rates without substituting destination country discount prices (e.g. Global Elite $7.49 &rarr; PKR converts to Rs 2,086.00, NOT the local discount of Rs 1,499.00).
  - 64-bit integer micro arithmetic (`1 USD = fxRateMicros / 1,000,000`) with half-up rounding prevents floating-point drift.
  - Configurable quote time-to-live (`quoteExpiresAt`); expired quotes fail closed upon receipt upload (`409 FX_QUOTE_EXPIRED`) and require re-quoting.
  - Immutable attempts under staff review (`UNDER_REVIEW`).
- **Currency-Denominated Internal Wallets**:
  - Strict currency matching between wallet balance and order denomination (`WALLET_CURRENCY_MISMATCH`).
  - Multi-rail top-ups credit exact target currency units without double conversion.
  - Append-only double-entry ledger (`WalletTransaction`, `WalletEra`) with balance integrity validation.
- **Bunny Stream Video CDN Architecture & Direct Edge Offloading (Edclipse 7.0 Phase 3)**:
  - Production video delivery powered exclusively by Bunny Stream with official cryptographic token authentication (SHA-256 Embed View tokens and HMAC-SHA256 Token Auth V2 directory tokens).
  - Cascading directory token paths (`token_path=/{videoId}/`) authorize adaptive HLS playlists and child `.ts` segments seamlessly.
  - Zero application-server streaming: Next.js media chunk buffering eliminated in favor of direct HTTP 307 CDN edge redirects, eliminating Node.js socket exhaustion.
  - Server-authoritative 5-point playback authorization (active session, account standing, published lifecycle, course entitlement, and staff preview capabilities).
  - Bidirectional Player.js `window.postMessage` bridge for iframe playback resume, watched progress tracking, and one-way 90% auto-completion.
  - Graceful token expiration recovery overlay with single-click player refresh.
  - Pure native HTML5 player integration with fullscreen, subtitle tracks, quality switching, and anti-piracy video watermarking.
- **Capability-Based Staff RBAC**:
  - Hierarchical staff management (`OWNER`, `SUPER_ADMIN`, `ADMIN`, `MODERATOR`, `SUPPORT_LEAD`, `SUPPORT_AGENT`, `BILLING_ADMIN`).
  - Granular capability checks (`commerce.payments.manage`, `users.detail.region.manage`, `content.curriculum.edit`).
- **Real-Time Support Desk**:
  - Integrated student support system with Server-Sent Events (SSE) and adaptive polling.
  - Private image attachments with magic-byte validation and automated 5-hour post-resolution disk purge.

---

## 🛠️ Technology Stack

| Layer | Technology | Version | Purpose |
| :--- | :--- | :--- | :--- |
| **Framework** | Next.js (App Router, Standalone) | 15.1.7 | Server-side rendering, API routes, edge middleware |
| **UI Library** | React | 19.0.0 | Concurrent React component tree |
| **Language** | TypeScript | 5.7.3 | Static type safety and strict type checks |
| **Styling** | Tailwind CSS | 3.4.17 | Dark-first design system and layout |
| **Database** | PostgreSQL | 16-alpine | ACID transactional persistence on persistent NVMe volume |
| **ORM** | Prisma Client | 6.4.1 | Schema migrations, type-safe queries, relation modeling |
| **Reverse Proxy** | Caddy | 2.8-alpine | Automatic TLS certificates, HTTP/2, Zstandard compression |
| **Containerization**| Docker Compose | v2+ | Multi-container orchestration (Caddy, Next.js, PostgreSQL) |
| **Video CDN** | Bunny Stream | Native | Signed token streaming, responsive delivery |
| **Session Security**| JOSE | 6.0.8 | Stateless encrypted JWT session cookies |

---

## 🚀 Development Quick Start

### 1. Prerequisites
- **Node.js**: v22+ (tested on Node v22 and v24)
- **Package Manager**: `pnpm` (v10+) or `npm`
- **Database**: PostgreSQL 16 (local installation or Docker container)

### 2. Clone & Install Dependencies
```bash
git clone https://github.com/immgroot/Edclipse.git
cd Edclipse
pnpm install
```

### 3. Environment Configuration
Copy the development environment template:
```bash
cp .env.example .env.local
```

Ensure the following variables are configured (using your local development credentials):
```env
# Application
NODE_ENV="development"
PORT=3000
NEXT_PUBLIC_APP_NAME="EDCLIPSE"
SESSION_SECRET="your_secure_random_session_secret_at_least_32_chars"
NEXTAUTH_SECRET="your_secure_random_nextauth_secret_at_least_32_chars"

# Database (PostgreSQL 16)
DATABASE_URL="postgresql://edclipse_dev:password@localhost:5432/edclipse_dev?schema=public"

# GeoIP & Trust Boundary
TRUST_CLOUDFLARE_GEO_HEADERS="false"
CLOUDFLARE_ORIGIN_SECRET="your_development_origin_secret"

# Email Delivery (Resend)
RESEND_API_KEY="re_placeholder_api_key"
EMAIL_FROM="Edclipse <onboarding@resend.dev>"

# Bunny Stream Video CDN
BUNNY_STREAM_LIBRARY_ID="your_library_id"
BUNNY_STREAM_API_KEY="your_api_key"
BUNNY_STREAM_TOKEN_KEY="your_token_key"
BUNNY_STREAM_PULL_ZONE="video.edclipse.com"
```

### 4. Database Setup & Seeding
```bash
# Push Prisma schema to local database
pnpm exec prisma db push

# Seed membership tiers, course catalog, and exchange rate defaults
node prisma/seed.js
```

### 5. Start Development Server
```bash
pnpm run dev
```
Open **[http://localhost:3000](http://localhost:3000)** in your browser.

---

## 🧪 Testing & Verification Suites

Edclipse contains comprehensive automated test batteries verifying payments, wallet concurrency, row locks, database index coverage, pagination, and permissions against PostgreSQL 16:

```bash
# Run Edclipse 7.0 Phase 2 Database & Performance Optimization Suite (80 assertions)
npx tsx scripts/test_edclipse_7_0_phase_2.ts

# Run Edclipse 7.0 Phase 1 Security & Concurrency Suite (129 assertions)
npx tsx scripts/test_edclipse_7_0_phase_1.ts

# Run Payments 5.3.2 Cross-Currency Integration Suite (67 assertions)
npx tsx scripts/test_payments_5_3_2.ts

# Run Entitlement 4.0 Verification Suite (139 assertions)
npx tsx scripts/verify_entitlement_repair_4_0.ts

# Run Real PostgreSQL 16 Wallet Atomicity Suite (45 assertions)
npx tsx scripts/test_wallet_real_postgres_integration.ts

# Run Payment Methods & Bank Top-Up Suite (48 assertions)
npx tsx scripts/test_payment_methods_and_topup.ts

# Run Core Payments Real PostgreSQL Integration Suite (66 assertions)
npx tsx scripts/test_payments_real_postgres_integration.ts

# Run Payments 5.1 QA Scenarios Battery (66 assertions)
npx tsx scripts/test_payments_5_1_refinements.ts

# Run TypeScript Static Type Check (0 errors required)
npx tsc --noEmit

# Run Next.js Production Build Validation
npm run build
```

---

## 🏗️ Production Architecture & Deployment

Edclipse runs in production on a dedicated **Contabo Cloud VPS** running Ubuntu 24.04, orchestrated via Docker Compose:

```mermaid
flowchart TD
    Client["Student / Staff Browser"]
    Cloudflare["Cloudflare Edge (WAF & Proxy)"]
    
    subgraph ContaboVPS["Contabo VPS (Host)"]
        Caddy["Caddy Reverse Proxy (:80, :443)\n(Automatic TLS, Zstandard, Proxy Headers)"]
        
        subgraph DockerNetwork["Internal Docker Bridge Network"]
            App["Next.js 15 Standalone Container (:3000)\n(edclipse_web)"]
            DB["PostgreSQL 16 Container (:5432)\n(edclipse_postgres)"]
            Volume["Persistent NVMe Volume\n(/var/lib/postgresql/data)"]
        end
    end

    Bunny["Bunny Stream CDN\n(Signed Video Deliveries)"]

    Client -->|HTTPS Traffic| Cloudflare
    Cloudflare -->|Validated Origin Secret + CIDR| Caddy
    Caddy -->|Internal Reverse Proxy| App
    App -->|Database Connection Pool| DB
    DB --> Volume
    App -.->|Signed Embed Tokens| Bunny
    Client -->|Stream Playback| Bunny
```

### Production Stack Components:
1. **`caddy` (`caddy:2.8-alpine`)**: Handles automatic TLS certificate management, forwards real client IP headers, and terminates public traffic.
2. **`web` (`Dockerfile` &rarr; `edclipse_web`)**: Next.js 15 standalone multi-stage container running Node 22 with non-privileged user `nextjs`.
3. **`db` (`postgres:16-alpine` &rarr; `edclipse_postgres`)**: PostgreSQL 16 engine tuned for NVMe SSD storage with memory allocations (`shared_buffers=512MB`, `work_mem=4MB`, `maintenance_work_mem=128MB`) and 100% B-Tree index coverage across all 93 foreign keys plus composite query paths.
4. **Bunny Stream**: CDN delivery for high-bitrate video streaming with token signing.

---

## 🔒 Security & Performance Architecture

- **Zero-Trust Server Authorization**: Route authorization checks (`src/lib/auth-server.ts`) execute server-side on every request; single-pass session validation joins `UserSession` and `User` in one query (`requireAuthenticatedUser()`).
- **Financial & Session Row-Level Locks**: Checkout, wallet debits, balance updates, and single-device session creation acquire PostgreSQL row locks (`SELECT ... FOR UPDATE`) inside database transactions, backed by a database-level `CHECK ("walletBalanceMinor" >= 0)` constraint.
- **Database-Level Catalog Pagination & Query Efficiency**: Course catalog and enrolled library endpoints (`GET /api/courses`, `getPaginatedUserCourseEntitlements`) push `skip`/`take` pagination and deterministic tie-breaker sorting (`sortOrder ASC, id ASC`) to PostgreSQL with narrow column projection and page-scoped progress/enrollment queries.
- **Network-Verified Trust Boundary**: GeoIP headers are trusted only when incoming requests match configured origin secrets or arrive from verified Cloudflare CIDR blocks. Client spoofing fails closed to `GLOBAL` (USD).
- **Magic-Byte Upload Validation**: Receipt uploads and support attachments validate binary magic bytes on the server before writing files to private storage.
- **Audit Trails**: Critical mutations (admin approvals, suspensions, permanent account deletions, rate overrides) write immutable records to `AuditLog`, `AccountAction`, and `FxRateHistory`.

---

## 💾 Backup, Rollback & Disaster Recovery

- **Automated Database Backups**: Executed via `pg_dump -Fc` / `scripts/backup_db.sh` with archive table-of-contents verification.
- **Application-Only Rollback Policy**: Routine release rollbacks swap only the `edclipse_web` Docker container image (`edclipse-web:rollback-*`) while leaving the live PostgreSQL 16 database untouched. Destructive database snapshot restores (`restore_db.sh`, `pg_restore --clean`, or `DROP SCHEMA public CASCADE`) are strictly prohibited during routine rollbacks to protect live financial transactions.
- **Zero-Data-Loss Migration Policy**: Production schema updates execute via additive migrations (`npx prisma migrate deploy`) with `SET lock_timeout = '5s';` and online index creation (`CREATE INDEX CONCURRENTLY IF NOT EXISTS`).

---

## 📚 Key Architectural Documentation

- **Universal UI/UX Redesign & Governance (Phase 2.8 PLANNED)**: [`brain/EDCLIPSE_MASTER_PRODUCT_PLAN.md`](brain/EDCLIPSE_MASTER_PRODUCT_PLAN.md#8-platform-uiux-redesign--universal-design-system-governance-dec-013)
- **Design System Invariants (Rule 18)**: [`brain/00_MASTER_RULES.md`](brain/00_MASTER_RULES.md)
- **Master Product Plan & Business Rules**: [`brain/EDCLIPSE_MASTER_PRODUCT_PLAN.md`](brain/EDCLIPSE_MASTER_PRODUCT_PLAN.md)
- **Development Motion Log & Phase Ledger**: [`brain/00_DEVELOPMENT_MOTION_LOG.md`](brain/00_DEVELOPMENT_MOTION_LOG.md)
- **Audited Platform Decision Register**: [`brain/EDCLIPSE_DECISION_REGISTER.md`](brain/EDCLIPSE_DECISION_REGISTER.md)
- **Portable Phase Handoff & Constraints**: [`brain/EDCLIPSE_PHASE_HANDOFF.md`](brain/EDCLIPSE_PHASE_HANDOFF.md)
- **Master Documentation Index & Sitemap**: [`brain/00_DOCUMENTATION_INDEX.md`](brain/00_DOCUMENTATION_INDEX.md)
- **Authoritative Master Project Status**: [`brain/00_PROJECT_STATUS.md`](brain/00_PROJECT_STATUS.md)
- **Unified Master Development Roadmap**: [`brain/01_UNIFIED_MASTER_ROADMAP.md`](brain/01_UNIFIED_MASTER_ROADMAP.md)
- **Feature Implementation Inventory (16 Domains)**: [`brain/02_FEATURE_IMPLEMENTATION_INVENTORY.md`](brain/02_FEATURE_IMPLEMENTATION_INVENTORY.md)
- **Website vs Desktop Integration Matrix**: [`brain/03_WEBSITE_DESKTOP_INTEGRATION_MATRIX.md`](brain/03_WEBSITE_DESKTOP_INTEGRATION_MATRIX.md)
- **Master Architectural Rules & Invariants**: [`brain/00_MASTER_RULES.md`](brain/00_MASTER_RULES.md)
- **System Architecture (Web + Desktop + AI)**: [`brain/01_ARCHITECTURE.md`](brain/01_ARCHITECTURE.md)
- **Database Schema Specification (78 Models)**: [`brain/02_DATABASE_SCHEMA.md`](brain/02_DATABASE_SCHEMA.md)
- **Authentication, Identity & MFA Specification**: [`brain/03_AUTHENTICATION_AND_ACCOUNTS.md`](brain/03_AUTHENTICATION_AND_ACCOUNTS.md)
- **Testing, CI & Release Status**: [`brain/13_TESTING_AND_RELEASE_STATUS.md`](brain/13_TESTING_AND_RELEASE_STATUS.md)
- **Security & Technical Debt Register**: [`brain/15_SECURITY_AND_TECHNICAL_DEBT_REGISTER.md`](brain/15_SECURITY_AND_TECHNICAL_DEBT_REGISTER.md)
- **Changelog**: [`CHANGELOG.md`](CHANGELOG.md)
- **Production Deployment & Rollback Runbook**: [`docs/PRODUCTION_DEPLOYMENT_RUNBOOK.md`](docs/PRODUCTION_DEPLOYMENT_RUNBOOK.md)

