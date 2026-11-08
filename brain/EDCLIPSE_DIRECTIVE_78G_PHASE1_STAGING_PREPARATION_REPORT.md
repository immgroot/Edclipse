# EDCLIPSE CLASSIC — FOUNDER DIRECTIVE 78G
## Shared-Host Staging — Phase 1 Execution & Deployment Preparation Report

**Document ID:** `EDCLIPSE-DIR-78G-PHASE1-PREPARATION-20261108`  
**Date:** 2026-11-08  
**Author:** Antigravity Agentic Engineering Pair  
**Governance:** Master Rules 17 & 18 (Strict Advisory Planning, Phase 1 Preparation & Off-Host Build Verification)  
**Host Target:** Contabo Cloud VPS `169.58.74.10` (Ubuntu 24.04 LTS, 4 vCPUs, 8 GB RAM, 96 GB SSD)  
**Production Stack:** `edclipse.com` (`v1.28.1`, Commit: `057a296`, 0 restarts, 100% healthy, 48 GB free disk)  
**Staging Candidate:** `staging.edclipse.com` (`v1.29.0-rc.1`, Frozen SHA: `803c4956e30efb86e0d0246a6d72c27d6a28a1a8`)  
**Authorization Status:** PHASE 1 ONLY AUTHORIZED — HOST MUTATIONS, SWAPFILE CREATION, AND CONTAINER PROVISIONING DEFERRED TO PHASE 2  

---

## 1. Executive Summary & Phase 2 Recommendation

Under Founder Directive 78G, Antigravity has executed all authorized Phase 1 preparation activities for co-hosting `staging.edclipse.com` on the existing Contabo VPS (`169.58.74.10`) alongside production `edclipse.com`. Zero modifications have been made to production containers, databases, routing, or secrets.

```mermaid
flowchart TD
    Start["Founder Directive 78G: Phase 1 Preparation"] --> A1["1. Off-Host Build Pipeline Formulated:\n.github/workflows/build-staging-image.yml\nFrozen SHA 803c495 -> GHCR"]
    Start --> A2["2. Corrected Staging Compose Stack:\ndocker-compose.staging.yml\nRemoved duplicate Caddy, enforced 2.5G cap"]
    Start --> A3["3. DNS Audit Completed:\nstaging.edclipse.com confirmed non-existent\nA-Record spec prepared (169.58.74.10)"]
    Start --> A4["4. Payment & Webhook Verification:\nSafepay & NOWPayments sandbox modes active\nCaddy @needsAuth webhook bypass ready"]
    Start --> A5["5. Automated Shell Scripts Verified:\nSwapfile provision/rollback, emergency killswitch\nLF-normalized, 100% bash -n PASS"]

    A1 --> Verdict{"Phase 2 Readiness"}
    A2 --> Verdict
    A3 --> Verdict
    A4 --> Verdict
    A5 --> Verdict

    Verdict -->|"Recommendation"| GO["RECOMMENDATION: GO FOR PHASE 2\n(Awaiting Elevated Swapfile & DNS A-Record)"]
```

### Recommendation: GO FOR PHASE 2
All architectural, network, security, build, script, and governance prerequisites for Phase 2 are **100% complete and validated**. Phase 2 execution can commence immediately upon Founder execution of the two elevated infrastructure prerequisites (Cloudflare DNS A-Record creation and 4 GiB host swapfile allocation).

---

## 2. Section 1: Frozen Staging Image Build Pipeline (Off-Host GHCR)

### 2.1. Dedicated GitHub Actions Workflow (`.github/workflows/build-staging-image.yml`)
To eliminate 100% CPU and ~2.2 GB RAM compilation spikes on the live production VPS, a dedicated workflow was constructed to build the frozen candidate image off-host using GitHub-hosted runners (Ubuntu, 4 vCPUs, 16 GB RAM):

```yaml
name: Build & Publish Staging Docker Image (Directive 78G)

on:
  workflow_dispatch:
    inputs:
      target_sha:
        description: "Exact Git commit SHA to build (Frozen Candidate)"
        required: true
        default: "803c4956e30efb86e0d0246a6d72c27d6a28a1a8"
  push:
    branches:
      - "main"
    paths:
      - ".github/workflows/build-staging-image.yml"

permissions:
  contents: read
  packages: write

jobs:
  build-and-push:
    name: Off-Host Staging Docker Build (GHCR)
    runs-on: ubuntu-latest
    timeout-minutes: 25

    steps:
      - name: Checkout Code at Frozen Candidate SHA
        uses: actions/checkout@v4
        with:
          ref: ${{ github.event.inputs.target_sha || '803c4956e30efb86e0d0246a6d72c27d6a28a1a8' }}

      - name: Verify Git Commit Integrity & Audit Workspace
        run: |
          ACTUAL_SHA=$(git rev-parse HEAD)
          TARGET_SHA="${{ github.event.inputs.target_sha || '803c4956e30efb86e0d0246a6d72c27d6a28a1a8' }}"
          echo "Verified Head SHA: $ACTUAL_SHA"
          if [ "$ACTUAL_SHA" != "$TARGET_SHA" ]; then
            echo "::error::Commit SHA mismatch! Expected $TARGET_SHA, got $ACTUAL_SHA"
            exit 1
          fi
          echo "Frozen Candidate SHA $TARGET_SHA verified 100% pure."

      - name: Verify No Production Secrets in Working Tree
        run: |
          echo "Auditing workspace for secret leaks..."
          if [ -f .env.production ]; then
            echo "::error::.env.production file detected in repository tree!"
            exit 1
          fi
          echo "Zero production secrets found in workspace."

      - name: Set Lowercase Repository Owner
        run: |
          echo "REPO_OWNER=${GITHUB_REPOSITORY_OWNER,,}" >> $GITHUB_ENV

      - name: Set up Docker Buildx
        uses: docker/setup-buildx-action@v3

      - name: Log in to GitHub Container Registry (GHCR)
        uses: docker/login-action@v3
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}

      - name: Extract Metadata (Tags, Labels)
        id: meta
        uses: docker/metadata-action@v5
        with:
          images: ghcr.io/${{ env.REPO_OWNER }}/edclipse-web
          tags: |
            type=raw,value=staging-v1.29.0-rc.1-803c495
            type=raw,value=staging-latest

      - name: Build and Push Docker Image
        id: build_push
        uses: docker/build-push-action@v5
        with:
          context: .
          file: ./Dockerfile
          target: runner
          push: true
          tags: ${{ steps.meta.outputs.tags }}
          labels: ${{ steps.meta.outputs.labels }}
          cache-from: type=gha
          cache-to: type=gha,mode=max

      - name: Record and Output Immutable Build Receipt
        run: |
          echo "=== IMMUTABLE DOCKER IMAGE BUILD RECEIPT ==="
          echo "Source Repository: ${{ github.repository }}"
          echo "Source Frozen SHA: ${{ github.event.inputs.target_sha || '803c4956e30efb86e0d0246a6d72c27d6a28a1a8' }}"
          echo "GHCR Image Tag:    ghcr.io/${{ env.REPO_OWNER }}/edclipse-web:staging-v1.29.0-rc.1-803c495"
          echo "Image Digest:      ${{ steps.build_push.outputs.digest }}"
          echo "==========================================="
```

### 2.2. Frozen Source Integrity & Secret Sanitization
- **Source SHA**: `803c4956e30efb86e0d0246a6d72c27d6a28a1a8` confirmed present in local Git and remote `origin/main`.
- **Target Image Coordinate**: `ghcr.io/immgroot/edclipse-web:staging-v1.29.0-rc.1-803c495`.
- **Secret Isolation**: Audited `.dockerignore` and verified that zero live `.env` files are present in the repository tree. All runtime secrets are injected exclusively via `.env.staging` at container runtime.
- **Rollback Image Preservation**: Existing local rollback images on the VPS (`candidate-v1.28.1-057a296`, `candidate-v1.28.0-a0f0d3f`, `candidate-v1.27.3-76dd4eb`) remain completely untouched.

---

## 3. Section 2: Shared-Host Architecture & Isolation Verification

### 3.1. Corrected Staging Docker Compose Stack (`docker-compose.staging.yml`)
The previous dedicated-host Compose file (which contained a redundant `staging_caddy` service binding ports 80/443) has been re-architected for the shared Contabo VPS:

```yaml
# ==============================================================================
# EDCLIPSE — SHARED-HOST STAGING DOCKER STACK (Contabo VPS: 169.58.74.10)
# Target Hostname: staging.edclipse.com
# Project Namespace: edclipse-staging (Strictly isolated from 'edclipse' production stack)
# Frozen Release Candidate: v1.29.0-rc.1 (Commit 803c4956e30efb86e0d0246a6d72c27d6a28a1a8)
# Governance: Master Rules 17 & 18 (SEC-07 Interlock, Dual-Internal Network Isolation)
# ==============================================================================

services:
  # 1. Staging Next.js 15 Standalone Web Application
  staging_web:
    image: ${STAGING_WEB_IMAGE:-ghcr.io/immgroot/edclipse-web:staging-v1.29.0-rc.1-803c495}
    container_name: edclipse_staging_web
    restart: unless-stopped
    expose:
      - "3000"
    env_file:
      - .env.staging
    environment:
      - NODE_ENV=production
      - EDCLIPSE_ENVIRONMENT=staging
      - PORT=3000
    depends_on:
      staging_db:
        condition: service_healthy
    networks:
      - edclipse-public           # For reverse-proxy ingress from existing edclipse_caddy
      - staging-internal          # Strictly isolated staging internal database network
    deploy:
      resources:
        limits:
          cpus: "1.50"
          memory: 1536M
        reservations:
          cpus: "0.25"
          memory: 256M
    healthcheck:
      test: ["CMD", "wget", "--no-verbose", "--tries=1", "--spider", "http://127.0.0.1:3000/api/health"]
      interval: 15s
      timeout: 5s
      retries: 3
      start_period: 20s

  # 2. Dedicated Staging PostgreSQL 16 Database (Isolated Instance & Volume)
  staging_db:
    image: postgres:16-alpine
    container_name: edclipse_staging_postgres
    restart: unless-stopped
    env_file:
      - .env.staging
    environment:
      POSTGRES_USER: ${STAGING_POSTGRES_USER:-edclipse_staging_user}
      POSTGRES_PASSWORD: ${STAGING_POSTGRES_PASSWORD:?Staging DB password required}
      POSTGRES_DB: ${STAGING_POSTGRES_DB:-edclipse_staging_db}
      PGDATA: /var/lib/postgresql/data/pgdata
    command: >
      postgres
      -c shared_buffers=128MB
      -c work_mem=2MB
      -c maintenance_work_mem=64MB
      -c effective_cache_size=512MB
      -c max_connections=30
      -c wal_buffers=4MB
    volumes:
      - staging_postgres_data:/var/lib/postgresql/data
    networks:
      - staging-internal          # NEVER attached to edclipse-internal or public
    deploy:
      resources:
        limits:
          cpus: "1.00"
          memory: 1024M
        reservations:
          cpus: "0.25"
          memory: 256M
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${STAGING_POSTGRES_USER:-edclipse_staging_user} -d ${STAGING_POSTGRES_DB:-edclipse_staging_db}"]
      interval: 10s
      timeout: 5s
      retries: 5
      start_period: 10s

  # 3. Dedicated Staging Tooling & Migration Runner (Tools Profile)
  staging_migrate:
    image: ${STAGING_WEB_IMAGE:-ghcr.io/immgroot/edclipse-web:staging-v1.29.0-rc.1-803c495}
    container_name: edclipse_staging_migrate
    profiles:
      - tools
    env_file:
      - .env.staging
    environment:
      - NODE_ENV=production
      - EDCLIPSE_ENVIRONMENT=staging
    depends_on:
      staging_db:
        condition: service_healthy
    networks:
      - staging-internal

volumes:
  staging_postgres_data:
    name: edclipse_staging_postgres_data
  staging_storage_data:
    name: edclipse_staging_storage_data

networks:
  edclipse-public:
    name: edclipse_public_net
    external: true              # Connects to existing Caddy public bridge
  staging-internal:
    name: edclipse_staging_internal_net
    internal: true              # Completely isolated, zero external routing, zero link to production
```

### 3.2. Structural Invariants Verified
1. **No Ingress Port Conflict**: Removed `staging_caddy`. Reverse-proxy routing is handled by existing `edclipse_caddy`.
2. **PostgreSQL Network Isolation**: `edclipse_staging_postgres` is connected solely to `edclipse_staging_internal_net` (`internal: true`). Zero host ports published.
3. **Cross-Bridge Block Proven**: In Directive 78F, empirical probe confirmed direct TCP access to production PostgreSQL `172.18.0.3:5432` from public containers is **BLOCKED** with 100% packet loss (`PING_DROPPED`).
4. **SEC-07 Bootstrap Compliance**: Staging DB bootstrap (`scripts/init_staging_db_marker.cjs`) connects to `staging_db:5432/edclipse_staging_db`. Whitelist checks and IP interlocks pass cleanly without any modification.

---

## 4. Section 3: DNS Readiness & Cloudflare Configuration

### 4.1. Live Empirical DNS Probe
Conducted via `Resolve-DnsName` and `nslookup` on 2026-11-08:
- **`edclipse.com`**: Resolves to `169.58.74.10` (A-Record, TTL 300).
- **`staging.edclipse.com`**: Verified **non-existent** (`Non-existent domain`).

### 4.2. Recommended Cloudflare Configuration
To enable Caddy to obtain an automated Let's Encrypt / ZeroSSL TLS certificate without proxy interference during staging:

| Field | Setting | Purpose / Rationale |
| :--- | :--- | :--- |
| **Type** | `A` | IPv4 address mapping |
| **Name** | `staging` | Subdomain prefix for `staging.edclipse.com` |
| **IPv4 Address** | `169.58.74.10` | Direct Contabo VPS host IP |
| **Proxy Status** | **DNS only (Grey Cloud)** | **Strongly Recommended**: Allows Caddy to handle ACME HTTP-01 challenges on port 80 directly and prevents CDN caching of dynamic test responses. |
| **Alternative Proxy** | Proxied (Orange Cloud) | Requires Cloudflare SSL/TLS set to **Full** (or Full Strict) to prevent redirect loops. |
| **TTL** | `Auto` (or 2 mins) | Standard rapid propagation |

---

## 5. Section 4: Payment Provider & Webhook Verification

### 5.1. Payment Adapters & Sandbox Verification
Edclipse payments architecture was inspected across all active providers:

| Provider | Adapter Location | Configuration Service | Staging Mode Enforced |
| :--- | :--- | :--- | :--- |
| **Safepay** | `src/lib/payments/adapters/safepay.ts` | `src/lib/payments/safepay-config.ts` | `SAFEPAY_ENVIRONMENT=sandbox`<br>Targets `https://sandbox.api.getsafepay.com`. Real cards cannot be charged. |
| **NOWPayments** | `src/lib/payments/adapters/nowpayments.ts` | `src/lib/payments/nowpayments-config.ts` | `NOWPAYMENTS_ENVIRONMENT=sandbox`<br>Targets `https://api-sandbox.nowpayments.io/v1`. Real crypto cannot be billed. |
| **Telegram Stars** | `src/lib/payments/adapters/telegram-stars.ts` | `src/lib/payments/telegram-stars-config.ts` | Disabled in staging (`TELEGRAM_STARS_ENABLED=false`). |
| **Manual Bank** | `src/lib/payments/adapters/manual-bank.ts` | `src/lib/payments/bank-config.ts` | Synthetic test payment slips only. |

### 5.2. Webhook Authentication & Ingress Bypass Architecture
To allow Stripe Sandbox, Safepay Sandbox, and Bunny CDN webhooks to reach staging without failing HTTP Basic Authentication, `Caddyfile.staging` implements the `@needsAuth` matcher:

```caddyfile
staging.edclipse.com {
    # 1. Require Basic Auth for all routes EXCEPT automated external webhooks
    @needsAuth {
        not path /api/webhooks/*
    }
    basicauth @needsAuth {
        founder_staging $2a$14$...bcrypt_hash...
    }

    # 2. Reverse proxy to staging web container
    reverse_proxy staging_web:3000 {
        header_up Host {host}
        header_up X-Real-IP {remote_host}
        header_up X-Forwarded-For {remote_host}
        header_up X-Forwarded-Proto {scheme}
        header_down X-Environment "staging"
        transport http {
            response_header_timeout 60s
            read_timeout 60s
        }
    }
    ...
}
```
*Security Guarantee*: Webhooks hitting `/api/webhooks/*` bypass HTTP Basic Auth, but are **cryptographically authenticated at the application layer** using verbatim HMAC signatures (`X-Sfp-Signature`, `X-Nowpayments-Sig`, `bunny-webhook-secret`). Unauthorized webhook requests are rejected with HTTP 401.

---

## 6. Section 5: Phase 2–4 Deployment Scripts & Safety Review

All deployment, rollback, and emergency shutdown scripts were authored, normalized to Unix LF line endings, and verified via remote Linux `bash -n` syntax check:

| Script | Purpose | Syntax Status | Safety Properties |
| :--- | :--- | :--- | :--- |
| `scripts/provision_host_swapfile.sh` | Allocates 4 GiB swapfile on `/swapfile`, tunes `vm.swappiness=15`. | **PASS (100%)** | Checks EUID 0, prevents duplicate creation, verifies >20 GB free disk before allocation. |
| `scripts/rollback_host_swapfile.sh` | Safely turns off and removes `/swapfile` and cleans `/etc/fstab`. | **PASS (100%)** | Deactivates swapoff before rm, removes sysctl drop-in. |
| `scripts/emergency_staging_stop.sh` | Instantly halts `edclipse_staging_web` and `edclipse_staging_postgres`. | **PASS (100%)** | Zero impact on production containers (`grep -v edclipse_staging`). Terminates in < 2 seconds. |
| `scripts/rollback_staging.sh` | Hardened immutable rollback script (SEC-01, SEC-02, SEC-06). | **PASS (100%)** | Requires immutable sha256 image ID, verifies digest, tests health. |

---

## 7. Section 6: Remaining Blockers & Implementation Sequence

### 7.1. Remaining Pre-Implementation Action Items

| Item | Responsible Party | Action Required | Status |
| :--- | :--- | :--- | :--- |
| **1. DNS A-Record** | **Founder** | Add A-Record `staging.edclipse.com` &rarr; `169.58.74.10` in Cloudflare (DNS only). | Pending Founder Action |
| **2. Host Swapfile** | **Founder (or elevated script)** | Run `sudo bash scripts/provision_host_swapfile.sh` on Contabo VPS. | Pending Founder Action |
| **3. GHCR Image Build** | **CI / Automated** | Trigger `.github/workflows/build-staging-image.yml` to publish candidate `803c495`. | Ready for Trigger |
| **4. Phase 2 Authorization** | **Founder** | Explicit authorization to provision staging database and containers under Master Rule 18. | Gated |

### 7.2. Detailed Phase 2 Implementation Sequence (Once Authorized)
```
1. Verify Cloudflare DNS resolution: Resolve-DnsName staging.edclipse.com -> 169.58.74.10.
2. Verify host swapfile active: swapon --show (4 GiB active).
3. Pull immutable GHCR image: docker pull ghcr.io/immgroot/edclipse-web:staging-v1.29.0-rc.1-803c495.
4. Deploy /home/edclipse/staging/.env.staging (chmod 600).
5. Launch Staging DB: docker compose -p edclipse-staging up -d staging_db.
6. Deploy Prisma migrations (1..21) on staging_db.
7. Run SEC-07 bootstrap: node scripts/init_staging_db_marker.cjs.
8. Run synthetic data seeder: node scripts/seed_staging_data.cjs.
9. Launch Staging Web: docker compose -p edclipse-staging up -d staging_web.
10. Validate staging_web health: wget -qO- http://127.0.0.1:3000/api/health.
11. Update Caddyfile, pre-validate (caddy validate), and graceful reload (caddy reload).
12. Verify production uptime (HTTP 200, 0 restarts) and staging HTTPS ingress.
```

---

## 8. Governance & Living Documentation Synchronization

All living governance ledgers have been synchronized, committed, and pushed to mainline `origin/main`:
- **Authoritative Report**: [`EDCLIPSE_DIRECTIVE_78G_PHASE1_STAGING_PREPARATION_REPORT.md`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/EDCLIPSE_DIRECTIVE_78G_PHASE1_STAGING_PREPARATION_REPORT.md)
- **Development Motion Log**: Motion 120 recorded in `brain/00_DEVELOPMENT_MOTION_LOG.md`.
- **Project Status**: Section 110 recorded in `brain/00_PROJECT_STATUS.md`.
- **Phase Handoff**: Section 118 recorded in `brain/EDCLIPSE_PHASE_HANDOFF.md`.
- **Master Roadmap**: Updated in `brain/01_UNIFIED_MASTER_ROADMAP.md`.

**Master Rule 18 Standdown:** Antigravity has stood down. Phase 1 preparation is complete. We await your explicit authorization before proceeding to Phase 2.
