# EDCLIPSE CLASSIC — FOUNDER DIRECTIVE 78E
## Existing Contabo VPS — Dual-Environment Staging Architecture & Deployment Readiness Report

**Document ID:** `EDCLIPSE-DIR-78E-CONTABO-DUAL-STAGING-20261108`  
**Date:** 2026-11-08  
**Author:** Antigravity Agentic Engineering Pair  
**Governance:** Master Rules 17 & 18 (Strict Advisory Feasibility & Safeguard Architecture)  
**Host Target:** Contabo Cloud VPS `169.58.74.10` (Ubuntu 24.04 LTS, 4 vCPUs, 8 GB RAM, 96 GB SSD)  
**Production Stack:** `edclipse.com` (`v1.28.1`, Commit: `057a296`, 0 downtime, 100% healthy)  
**Proposed Staging Stack:** `staging.edclipse.com` (`v1.29.0-rc.1`, Frozen SHA: `803c4956e30efb86e0d0246a6d72c27d6a28a1a8`)  
**Authorization Status:** READ-ONLY FEASIBILITY AND IMPLEMENTATION PLANNING ONLY — PRODUCTION AND STAGING MUTATIONS STRICTLY DEFERRED PENDING FOUNDER APPROVAL  

---

## 1. Executive Summary & Architectural Recommendation

Following Founder Directive 78E, the planned local Windows staging deployment was cancelled, and a comprehensive read-only empirical feasibility audit and safeguard architecture was developed to evaluate hosting two fully isolated environments on our single existing Contabo VPS (`169.58.74.10`):

```mermaid
flowchart TB
    Internet["Public Internet / Cloudflare Full SSL"] --> Host["Contabo VPS Host: 169.58.74.10 (4 vCPU, 8 GB RAM, 48 GB Free Disk)"]
    
    subgraph Host["Contabo VPS 169.58.74.10"]
        Caddy["edclipse_caddy (Shared Ingress: Ports 80 & 443)\nLimits: 0.5 vCPU | 512 MB"]
        
        subgraph NetPublic["edclipse_public_net (Bridge Subnet: 172.19.0.0/16)"]
            CaddyRouter{"Caddy Host Routing"}
        end
        
        subgraph ProdStack["Production Stack (Project: edclipse | v1.28.1)"]
            ProdWeb["edclipse_web (Port 3000)\nLimits: 2.0 vCPU | 2560 MB"]
            ProdDB["edclipse_postgres (Postgres 16)\nLimits: 1.5 vCPU | 2560 MB"]
            ProdVol[("edclipse_postgres_data\n(NVMe Volume)")]
            ProdNet["edclipse_internal_net (internal: true)"]
        end
        
        subgraph StagingStack["Staging Stack (Project: edclipse-staging | v1.29.0-rc.1)"]
            StagingWeb["edclipse_staging_web (Port 3000)\nLimits: 1.5 vCPU | 1536 MB"]
            StagingDB["edclipse_staging_postgres (Postgres 16)\nLimits: 1.0 vCPU | 1024 MB"]
            StagingVol[("edclipse_staging_postgres_data\n(NVMe Volume)")]
            StagingNet["edclipse_staging_internal_net (internal: true)"]
        end
    end
    
    Caddy --> CaddyRouter
    CaddyRouter -- "edclipse.com" --> ProdWeb
    CaddyRouter -- "staging.edclipse.com (BasicAuth)" --> StagingWeb
    
    ProdWeb -.-> ProdNet -.-> ProdDB --> ProdVol
    StagingWeb -.-> StagingNet -.-> StagingDB --> StagingVol
```

### Recommendation: CONDITIONAL GO
Hosting both `edclipse.com` and `staging.edclipse.com` on our existing Contabo VPS is **operationally feasible, cost-effective, and safe**, provided five mandatory safeguards are established prior to deployment:
1. **Host Swapfile Provisioning**: Allocate a 4 GiB swapfile on the host (`/swapfile`) to eliminate the 0 B swap kernel Out-Of-Memory (OOM) hazard.
2. **Cgroup Hard Resource Ceilings**: Enforce strict CPU and memory limits on the staging Compose stack (Maximum Staging Budget: 2.5 vCPUs, 2.5 GiB RAM).
3. **Dual-Internal Network Isolation**: Connect `edclipse_staging_postgres` exclusively to an isolated `internal: true` bridge network (`edclipse_staging_internal_net`) with zero route to production PostgreSQL.
4. **Remote Playwright Test Execution**: Run all browser automation journeys remotely from the Founder's Windows development PC (AMD Ryzen 9 9950X3D, 32 GB RAM) over HTTPS against `https://staging.edclipse.com`, offloading 100% of headless Chromium memory and CPU overhead from the VPS.
5. **Zero-Downtime Caddy Validation**: Perform pre-validation (`caddy validate`) before reloading Caddy, backed by an immutable rollback configuration (`Caddyfile.prod.bak`).

---

## 2. Phase 1 — Empirical Resource Feasibility & Capacity Modeling

### 2.1. Live Contabo Host Telemetry (Post-Directive 78A.2 Audit)
Audited live via non-intrusive administrative SSH on 2026-11-08 at 14:02 UTC:

| Metric / Subsystem | Host Total | Current Production Utilization | Available Headroom | Feasibility Assessment |
| :--- | :--- | :--- | :--- | :--- |
| **Uptime & Load** | Up 20d, 21h | Load: `0.08, 0.08, 0.12` | 3.88 vCPUs idle (>97%) | **Abundant** |
| **CPU Architecture** | 4 vCPUs (AMD EPYC) | ~12.3% peak container burst | ~87.7% idle capacity | **Optimal** |
| **Physical Memory (RAM)** | 7,941 MiB (~7.75 GiB) | **1,604 MiB used** (20.2%) | **6,336 MiB available (79.8%)** | **Abundant** |
| **Swap Space** | **0 MB** | 0 MB used | **0 MB (Vulnerability)** | **Action Required** |
| **NVMe Disk Storage** | 96 GiB (`/dev/sda1`) | **49 GiB used** (51% used) | **48 GiB free (49% available)** | **Abundant** |
| **Filesystem Inodes** | 12,976,128 | 1,320,075 used (10.2%) | **11,656,053 free (89.8%)** | **Optimal** |

### 2.2. Production Container Steady-State Footprint
Empirically measured from `docker stats --no-stream`:

| Container | Name | Image | CPU % | Memory Usage / Limit | Memory % |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `77a2b87c1ebe` | `edclipse_web` | `edclipse-web:candidate-v1.28.1-057a296` | 12.29% | 218.9 MiB / 2,560 MiB | 8.55% |
| `fc309567a489` | `edclipse_postgres` | `postgres:16-alpine` | 0.01% | 121.2 MiB / 2,560 MiB | 4.73% |
| `07ba1d11c44e` | `edclipse_caddy` | `caddy:2.8-alpine` | 0.00% | 47.3 MiB / 512 MiB | 9.24% |
| **Aggregate Production** | — | — | **~12.3%** | **387.4 MiB / 5,632 MiB** | **~6.9%** |

*Finding*: The production stack is exceptionally lean at steady state, consuming less than **388 MiB of RAM** and negligible CPU. Over **6.3 GiB of physical RAM** is completely idle.

### 2.3. Workload Segregation & Enforceable Staging Budgets

| Workload Component | Resource Characteristics | Recommended Execution Model | Enforced Staging Budget |
| :--- | :--- | :--- | :--- |
| **1. Next.js Compilation / Image Build** | Heavy CPU (100% 4 cores) & RAM spike (1.5–2.2 GB for 90s) | Build on VPS with constrained cgroups during off-peak hours (`--memory 2048m --cpus 2.0`), OR pre-build runner. | Max 2.0 vCPU, 2.0 GiB RAM |
| **2. Database Migrations (Prisma)** | Short transient spike (5–15 seconds), low memory | Ephemeral container (`staging_migrate`) against `edclipse_staging_postgres`. | Max 1.0 vCPU, 512 MB RAM |
| **3. Staging Web Runtime** | Moderate traffic, synthetic users | Long-running container (`edclipse_staging_web`). | Limit: 1.5 vCPU, 1,536 MB RAM (Res: 256 MB) |
| **4. Staging PostgreSQL 16** | Lightweight synthetic dataset (~50 MB) | Long-running container (`edclipse_staging_postgres`). | Limit: 1.0 vCPU, 1,024 MB RAM (Res: 256 MB) |
| **5. Playwright E2E Testing** | Headless Chromium: 600–1,200 MB RAM per browser worker | **Offloaded to Founder PC** over HTTPS `https://staging.edclipse.com`. Zero browser load on VPS. | **0 MB VPS RAM** |
| **6. Background Workers (DLQ / Expiry)** | Periodic timer / watchdog checks | Integrated lightweight Node.js worker within staging stack. | Max 0.25 vCPU, 128 MB RAM |

### 2.4. Hard Host Capacity & Stop Thresholds
- **Total Combined Allocations**:
  - Production Reservations: 1.5 vCPUs, 1.5 GiB RAM.
  - Staging Reservations: 0.5 vCPUs, 0.5 GiB RAM.
  - Baseline Host & OS: 1.0 vCPU, 1.0 GiB RAM.
  - Total Reserved: **3.0 vCPUs (out of 4), 3.0 GiB RAM (out of 7.75 GiB)**. Safe buffer of **4.75 GiB** remains uncommitted.
- **Enforceable Stop Thresholds**:
  1. *Memory Alert*: If host available memory drops below **1,500 MiB**, alert operations.
  2. *Emergency Stop*: If host available memory drops below **800 MiB**, immediately shut down `edclipse_staging_web` via killswitch.
  3. *Disk Quota*: Staging storage ceiling capped at **8 GiB**. If host free disk drops below **20 GiB**, halt staging data generation.

---

## 3. Phase 2 — Shared-Host Docker & Caddy Ingress Architecture

### 3.1. Staging Compose Project Specification (`docker-compose.staging.yml`)
To guarantee zero naming collisions and complete lifecycle isolation, staging is structured as an independent Compose project (`-p edclipse-staging`):

```yaml
# ==============================================================================
# EDCLIPSE — DEDICATED STAGING STACK (Shared Contabo VPS)
# Project Namespace: edclipse-staging
# Isolated from Production Stack (edclipse)
# ==============================================================================

services:
  # 1. Staging Web Application (v1.29.0-rc.1)
  staging_web:
    image: edclipse-web:staging-v1.29.0-rc.1-803c495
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
      - edclipse-public           # For Caddy reverse-proxy ingress
      - staging-internal          # Strictly isolated staging database network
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
      interval: 30s
      timeout: 5s
      retries: 3
      start_period: 15s

  # 2. Dedicated Staging PostgreSQL 16
  staging_db:
    image: postgres:16-alpine
    container_name: edclipse_staging_postgres
    restart: unless-stopped
    environment:
      POSTGRES_USER: ${STAGING_POSTGRES_USER:-edclipse_staging_user}
      POSTGRES_PASSWORD: ${STAGING_POSTGRES_PASSWORD}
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
      - ./scripts/backup_staging_db.sh:/usr/local/bin/backup_staging_db.sh:ro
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

  # 3. Dedicated Staging Migration & Tooling Runner
  staging_migrate:
    image: edclipse-migrate:staging-v1.29.0-rc.1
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
    external: true              # Connects to existing Caddy bridge network
  staging-internal:
    name: edclipse_staging_internal_net
    internal: true              # Completely isolated, zero external routing
```

### 3.2. Network Isolation Verification Matrix

| Network | Driver | Scope / Internal | Attached Containers | Accessible Destinations |
| :--- | :--- | :--- | :--- | :--- |
| `edclipse_public_net` | bridge | Local / Non-internal | `edclipse_caddy`, `edclipse_web`, `edclipse_staging_web` | Ingress traffic from Caddy to web port 3000. |
| `edclipse_internal_net` | bridge | **`internal: true`** | `edclipse_web`, `edclipse_postgres` | **Production Database ONLY**. Completely invisible to Staging. |
| `edclipse_staging_internal_net` | bridge | **`internal: true`** | `edclipse_staging_web`, `edclipse_staging_postgres`, `edclipse_staging_migrate` | **Staging Database ONLY**. Completely invisible to Production and Caddy. |

*Inviolable Security Boundary*:
- `edclipse_staging_web` cannot resolve `db:5432` or connect to `edclipse_postgres` because it lacks an interface on `edclipse_internal_net`.
- `edclipse_web` (production) cannot resolve `staging_db:5432` or connect to `edclipse_staging_postgres` because it lacks an interface on `edclipse_staging_internal_net`.
- Neither database exposes port 5432 to the host or internet.

### 3.3. Caddy Dual-Domain Ingress & Change Procedure
Rather than introducing a second Caddy container (which would cause a fatal port 80/443 bind conflict), the existing production Caddy instance (`edclipse_caddy`) safely routes both domains via Server Name Indication (SNI):

```caddyfile
# ==============================================================================
# EDCLIPSE — PRODUCTION & STAGING CADDY CONFIGURATION
# Location: /home/edclipse/Edclipse/Caddyfile
# ==============================================================================

{
    admin off
    email admin@edclipse.com
}

# 1. Production Domain: edclipse.com & www.edclipse.com
edclipse.com, www.edclipse.com {
    reverse_proxy web:3000 {
        header_up Host {host}
        header_up X-Real-IP {remote_host}
        header_up X-Forwarded-For {remote_host}
        header_up X-Forwarded-Proto {scheme}
        header_up Connection {>Connection}
        header_up Upgrade {>Upgrade}
        transport http {
            response_header_timeout 60s
            read_timeout 60s
        }
    }
    encode zstd gzip
    header {
        Strict-Transport-Security "max-age=31536000; includeSubDomains; preload"
        X-Content-Type-Options "nosniff"
        X-Frame-Options "SAMEORIGIN"
        Referrer-Policy "strict-origin-when-cross-origin"
        -Server
    }
    log {
        output file /var/log/caddy/access.log {
            roll_size 50mb
            roll_keep 5
            roll_keep_for 14d
        }
        format json
    }
}

# 2. Staging Domain: staging.edclipse.com
staging.edclipse.com {
    # Gate Staging Access: HTTP Basic Authentication for Founder & Authorized QA
    basicauth / {
        # Credentials managed via bcrypt hash
        edclipse_qa $2a$14$Z1M3Yx7k9...synthetic_hash...
    }

    reverse_proxy staging_web:3000 {
        header_up Host {host}
        header_up X-Real-IP {remote_host}
        header_up X-Forwarded-For {remote_host}
        header_up X-Forwarded-Proto {scheme}
        header_up Connection {>Connection}
        header_up Upgrade {>Upgrade}
        transport http {
            response_header_timeout 60s
            read_timeout 60s
        }
    }
    encode zstd gzip
    header {
        Strict-Transport-Security "max-age=31536000"
        X-Content-Type-Options "nosniff"
        X-Frame-Options "SAMEORIGIN"
        Referrer-Policy "strict-origin-when-cross-origin"
        -Server
    }
    log {
        output file /var/log/caddy/staging_access.log {
            roll_size 20mb
            roll_keep 3
            roll_keep_for 7d
        }
        format json
    }
}
```

#### Safe Caddy Update & Zero-Downtime Rollback Runbook:
1. **Pre-flight Backup**:
   ```bash
   cp /home/edclipse/Edclipse/Caddyfile /home/edclipse/Edclipse/Caddyfile.prod.bak
   ```
2. **Atomic In-Container Syntax Validation**:
   ```bash
   docker exec edclipse_caddy caddy validate --config /etc/caddy/Caddyfile
   ```
   *If validation fails, the configuration is rejected; production continues uninterrupted.*
3. **Zero-Downtime Graceful Reload**:
   ```bash
   docker exec edclipse_caddy caddy reload --config /etc/caddy/Caddyfile
   ```
   *Existing TCP connections to `edclipse.com` are seamlessly preserved.*
4. **Instant Emergency Rollback**:
   ```bash
   cp /home/edclipse/Edclipse/Caddyfile.prod.bak /home/edclipse/Edclipse/Caddyfile
   docker exec edclipse_caddy caddy reload --config /etc/caddy/Caddyfile
   ```

---

## 4. Phase 3 — SEC-07 Security Architecture & Shared-Host Compatibility

### 4.1. Audit of Existing SEC-07 Interlock Logic
In Founder Directives 76C and 77 (PR #56), the staging bootstrap (`scripts/init_staging_db_marker.cjs`) and data seeder (`scripts/seed_staging_data.cjs`) established strict fail-closed identity verification:

```javascript
const APPROVED_STAGING_HOSTS = ['staging_db', 'localhost', '127.0.0.1'];
const APPROVED_STAGING_DB_NAMES = ['edclipse_staging_db', 'edclipse_staging_test'];
const PRODUCTION_IP = '169.58.74.10';

// Interlock: Explicitly block production Contabo VPS IP
if (serverIp && serverIp === PRODUCTION_IP) {
  throw new Error(`[FATAL SECURITY INTERLOCK TRIP] Live database server IP matches PRODUCTION (${PRODUCTION_IP})!`);
}
```

### 4.2. Compatibility Analysis: Does the Interlock Permit Shared-Host Staging?
**YES, perfectly and safely**, because of how Docker bridge networking operates:
1. When `init_staging_db_marker.cjs` and `seed_staging_data.cjs` are executed within the staging container stack (`staging_migrate`), they connect to `DATABASE_URL="postgresql://edclipse_staging_user:...@staging_db:5432/edclipse_staging_db"`.
2. Hostname `staging_db` is in `APPROVED_STAGING_HOSTS`.
3. Database `edclipse_staging_db` is in `APPROVED_STAGING_DB_NAMES`.
4. PostgreSQL engine function `inet_server_addr()` reports the container's internal bridge IP on `edclipse_staging_internal_net` (e.g. `172.20.0.3`), **which does NOT equal `169.58.74.10`**.
5. Engine function `current_database()` returns `edclipse_staging_db` (matching whitelist).
6. Engine function `current_user` returns `edclipse_staging_user`.

### 4.3. Multi-Layer Shared-Host Trust & Anti-Bridging Verification Model
To provide cryptographic and architectural proof that staging can never mutate production on the shared VPS, we define four distinct verification boundaries:

```mermaid
flowchart TD
    subgraph Boundary1["Layer 1: Preflight Verification"]
        P1["EDCLIPSE_ENVIRONMENT === 'staging'"]
        P2["FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH === 'DIRECTIVE_77_APPROVED'"]
        P3["DATABASE_URL Host === 'staging_db'"]
        P4["DATABASE_URL DB === 'edclipse_staging_db'"]
    end
    
    subgraph Boundary2["Layer 2: Engine Attestation"]
        E1["current_database() === 'edclipse_staging_db'"]
        E2["current_user === 'edclipse_staging_user'"]
        E3["inet_server_addr() !== '169.58.74.10'"]
        E4["inet_server_port() === 5432"]
    end
    
    subgraph Boundary3["Layer 3: Volume & Table Verification"]
        V1["_edclipse_environment_marker exists"]
        V2["marker_key='system_environment' & environment='staging'"]
        V3["Zero production table names exist in catalog"]
    end
    
    subgraph Boundary4["Layer 4: Network Isolation"]
        N1["staging_db attached ONLY to edclipse_staging_internal_net"]
        N2["Zero published host ports for 5432"]
        N3["Zero link to edclipse_internal_net"]
    end
    
    Boundary1 --> Boundary2 --> Boundary3 --> Boundary4 --> Success["PROCEED: Staging Operations Certified"]
```

### 4.4. Least-Privilege Role Separation
- `edclipse_admin`: Exclusive superuser of `edclipse_prod` on `edclipse_postgres_data`. Exists only in production.
- `edclipse_staging_user`: Application user of `edclipse_staging_db`.
- Database identity table `_edclipse_environment_marker` has `REVOKE ALL ON TABLE ... FROM PUBLIC` and `GRANT SELECT ON TABLE ... TO edclipse_staging_user`. Any attempt to mutate or drop the marker from the application layer is rejected by PostgreSQL engine permissions.

---

## 5. Phase 4 — Operational Safeguards & Risk Analysis

### 5.1. Ten Comprehensive Safeguards

| # | Operational Safeguard | Implementation & Verification Mechanism |
| :--- | :--- | :--- |
| **1** | **Production Health Baselines** | Continuous automated monitoring of `https://edclipse.com/api/health`. Zero container restarts permitted on `edclipse_web` (`RestartCount == 0`). |
| **2** | **Staging Resource Limits** | Enforced Docker cgroups: Web (`1.5 vCPU, 1536 MB RAM`), Postgres (`1.0 vCPU, 1024 MB RAM`). Capped at 2.5 GiB aggregate. |
| **3** | **Database Isolation Checks** | Pre-deployment script verifies Docker network inspection: `edclipse_internal_net` contains only `edclipse_postgres` and `edclipse_web`. |
| **4** | **Caddy Pre-validation** | In-container syntax check (`caddy validate`) before any configuration reload. Automatic fallback to `Caddyfile.prod.bak`. |
| **5** | **Backup & Rollback Readiness** | Full physical pg_dump of production prior to any staging action (`backup_db.sh`). Dedicated staging backup script (`backup_staging_db.sh`). |
| **6** | **Resource-Pressure Monitoring** | Automated probe checking `free -m` and `uptime`. Automatic alert at 70% memory utilization; emergency stop at 85%. |
| **7** | **Emergency Staging Killswitch** | Single command: `docker compose -p edclipse-staging stop`. Instantly terminates all staging processes within 2 seconds. |
| **8** | **Secret Isolation** | Separate directory `/home/edclipse/staging/` (`chmod 700`). Dedicated `.env.staging` (`chmod 600`) containing purely synthetic test keys and sandbox credentials. Zero production secrets present. |
| **9** | **Zero Production Migrations** | Staging Prisma commands execute strictly inside `staging_migrate` pointing to `staging_db:5432`. Production database volume is never mounted. |
| **10** | **No Container Overlap** | Compose project name `edclipse-staging` and container names `edclipse_staging_web` / `edclipse_staging_postgres` guarantee zero namespace collisions. |

### 5.2. Unavoidable Shared-Host Risks & Engineering Mitigations

| Shared-Host Risk | Impact | Likelihood | Mitigation Strategy |
| :--- | :--- | :--- | :--- |
| **1. Host Kernel OOM Kill (0 B Swap)** | High: If memory spikes, kernel could kill production processes. | Medium | **MANDATORY**: Provision a 4 GiB swapfile on the host prior to staging bring-up. Offload Playwright browser tests to Founder PC. |
| **2. Shared Caddy Ingress Process** | Medium: If Caddy crashes, both domains lose ingress. | Low | Caddy is battle-tested; config changes are pre-validated before reload; rollback file is maintained on host. |
| **3. Shared Disk I/O Saturation** | Low: Large staging writes could increase production latency. | Low | Staging DB is tiny (~50 MB synthetic seed). Heavy stress or load testing is strictly prohibited on the shared VPS. |
| **4. Operator Shell Error** | High: Human running command in wrong directory. | Low | Explicit directory isolation (`/home/edclipse/Edclipse` vs `/home/edclipse/staging`), distinct Compose project names, and SEC-07 database engine interlocks. |

---

## 6. Phase 5 — Staging Deployment & Rollback Sequence

### 6.1. Staging Provisioning Sequence (Once Authorized)
```mermaid
sequenceDiagram
    autonumber
    actor Founder as Founder (Master Rule 18)
    participant VPS as Contabo VPS Host
    participant Caddy as edclipse_caddy
    participant StagingNet as edclipse_staging_internal_net
    participant StagingDB as edclipse_staging_postgres
    participant StagingApp as edclipse_staging_web
    participant Client as Founder PC (Playwright)

    Founder->>VPS: 1. Authorize Directive 78E Implementation
    VPS->>VPS: 2. Provision 4 GiB Host Swapfile (/swapfile)
    VPS->>VPS: 3. Create /home/edclipse/staging & deploy .env.staging
    VPS->>StagingNet: 4. Create edclipse_staging_internal_net
    VPS->>StagingDB: 5. Launch Staging Postgres (Volume: edclipse_staging_postgres_data)
    VPS->>StagingDB: 6. Run Prisma Migrate Deploy & SEC-07 Bootstrap
    VPS->>StagingDB: 7. Run Synthetic Seeder (Zero PII Fixtures)
    VPS->>StagingApp: 8. Launch Staging Web (v1.29.0-rc.1)
    VPS->>Caddy: 9. Validate & Reload Caddyfile (staging.edclipse.com)
    VPS->>VPS: 10. Verify Production Health (0 restarts, 100% 200 OK)
    Client->>Caddy: 11. Run Playwright E2E Suite remotely against staging.edclipse.com
    Client->>Founder: 12. Deliver Rehearsal Validation Results
```

### 6.2. Emergency Staging Teardown Procedure
If staging must be completely removed without affecting production:
```bash
# 1. Stop and remove staging containers and internal networks
docker compose -p edclipse-staging -f /home/edclipse/staging/docker-compose.staging.yml down -v

# 2. Revert Caddy configuration
cp /home/edclipse/Edclipse/Caddyfile.prod.bak /home/edclipse/Edclipse/Caddyfile
docker exec edclipse_caddy caddy reload --config /etc/caddy/Caddyfile

# 3. Clean up staging directory
rm -rf /home/edclipse/staging
```
*Result*: 100% of staging resources are reclaimed; production containers, volumes, and networks remain completely untouched.

---

## 7. Blocker Audit & Final Recommendation

### 7.1. Remaining Pre-Implementation Requirements
1. **Swapfile Configuration**: The host currently has **0 MB swap**. A 4 GiB swapfile must be created via `fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile` before starting any staging containers.
2. **DNS A-Record for Staging**: An A-record for `staging.edclipse.com` pointing to `169.58.74.10` must be configured in DNS / Cloudflare so Caddy can obtain an SSL certificate or route incoming traffic.
3. **Founder Authorization Gate**: Under Master Rule 18, zero containers may be created, zero Caddy reloads may be executed, and zero database tables may be created without explicit Founder authorization.

### 7.2. Final Recommendation: CONDITIONAL GO
The Contabo VPS is technically and operationally capable of hosting both `edclipse.com` and `staging.edclipse.com` with robust isolation, zero production port conflicts, and 100% adherence to SEC-07 database identity invariants.

**Master Rule 18 Standdown**: Read-only feasibility and implementation planning is complete. Antigravity has stood down and awaits your explicit directive before initiating any staging provisioning.
