# EDCLIPSE CLASSIC — DEDICATED STAGING ARCHITECTURE SPECIFICATION & REHEARSAL RUNBOOK
## Release Candidate v1.29.0-rc.1 Preflight & Operational Runbook

**Governance:** Mandatory Invariant Rules 17 and 18 ([`brain/00_MASTER_RULES.md`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/brain/00_MASTER_RULES.md))  
**Founder Directive:** Directive 75  
**Candidate Release Identifier:** `v1.29.0-rc.1`  
**Frozen Candidate Commit SHA:** `803c4956e30efb86e0d0246a6d72c27d6a28a1a8`  
**Mainline HEAD Commit SHA:** `8fd69a15c6bd4757cd9d077794dea26cfcb3f6a2`  
**Dedicated Staging Domain:** `staging.edclipse.com`  
**Authorization Status:** Staging architecture design, sizing evaluation, preflight verification, and runbook preparation AUTHORIZED. VPS purchasing, provisioning, DNS mutation, and production deployment NOT AUTHORIZED.

---

## 1. Release Candidate Identity & Baseline Verification

### 1.1 SHA Reconciliation & Freezing
- **Verified Candidate Commit SHA:** `803c4956e30efb86e0d0246a6d72c27d6a28a1a8`  
  Incorporates the squash-free merge of PR #55 (`654e4513202082c3c2d07341a902963e5127804e`), containing all 18 modified application files in `src/`, DLQ watchdog remediation (PR #54), Storefront UI (PR #53), and Discord Rich Alerts (PR #51, PR #52).
- **Current Mainline (`main`) HEAD SHA:** `8fd69a15c6bd4757cd9d077794dea26cfcb3f6a2`  
  Direct git diff verification (`git diff --stat 803c4956e30efb86e0d0246a6d72c27d6a28a1a8 8fd69a15c6bd4757cd9d077794dea26cfcb3f6a2`) confirms that **only 4 living-documentation files** were modified:
  - `brain/00_DEVELOPMENT_MOTION_LOG.md` (+67 lines)
  - `brain/00_PROJECT_STATUS.md` (+109 lines)
  - `brain/01_UNIFIED_MASTER_ROADMAP.md` (1 line updated)
  - `brain/EDCLIPSE_PHASE_HANDOFF.md` (+73 lines)
- **Code Invariant:** Exactly **0 application files, 0 dependencies, 0 database schemas, and 0 configuration files** differ between the proposed release candidate (`803c495`) and current `main` (`8fd69a1`).
- **Release Artifact Freeze:** The staging container artifact is strictly frozen to commit `803c4956e30efb86e0d0246a6d72c27d6a28a1a8`. Later commits will not be silently included. Release tagging and GitHub release publishing remain strictly locked.

---

## 2. Infrastructure Sizing & Cost Review

### 2.1 Actual EDCLIPSE Workload Analysis
Under operational load, the EDCLIPSE platform consists of five primary resource consumers:
1. **Next.js 15 Standalone Node.js SSR Process (`edclipse_staging_web`)**:
   - Baseline memory: ~220 MB – 350 MB RSS.
   - Peak during concurrent SSR page rendering & caching: ~500 MB RSS.
2. **PostgreSQL 16 Engine (`edclipse_staging_postgres`)**:
   - Shared buffers (256 MB) + work memory + client connections: ~250 MB – 450 MB RSS.
3. **Caddy 2.8 Reverse Proxy (`edclipse_staging_caddy`)**:
   - TLS termination, zstd/gzip compression, HTTP/2 & HTTP/3 multiplexing: ~35 MB – 60 MB RSS.
4. **Host System & Background daemons (Ubuntu 24.04, Docker Engine, systemd, journald)**:
   - Base operating system footprint: ~380 MB – 450 MB RAM.
5. **Headless Chromium Playwright E2E Suite & Container Extraction**:
   - Running responsive automated browser testing (Chromium desktop, tablet, mobile) on the host or inside a test container requires ~1,400 MB – 1,800 MB peak RAM.
   - Container image build/decompression layers require ~1,500 MB – 2,500 MB peak memory.

### 2.2 Sizing Specifications & Headroom Comparison

| Sizing Tier | Allocation (vCPU / RAM / Disk) | Workload Feasibility | Resource Headroom | Production Parity |
| :--- | :--- | :--- | :--- | :--- |
| **Minimum Feasible** | 2 vCPU / 4 GB RAM / 40 GB NVMe | Tight: Base stack runs (~1.1 GB), but running Playwright headless Chromium or Docker image extractions pushes system to ~3.2 GB RAM (under 800 MB safety margin; risks OOM or swap thrashing). | ~20% headroom under test load | 50% RAM parity with production |
| **Recommended VPS** | **4 vCPU / 8 GB RAM / 80–100 GB NVMe** | **Optimal**: Complete stack (~1.1 GB) + Playwright test battery (~1.6 GB) leaves over 5.3 GB free. Zero risk of memory thrashing, zero OOM risk. | **~66% headroom under full test load** | **100% hardware & memory parity with production** |

### 2.3 Cloud Hosting Provider Pricing & Evaluation (2026 Telemetry)

```mermaid
graph TD
    A[Staging Cloud VPS Requirements: 4 vCPU / 8 GB RAM] --> B[Option A1: Hetzner Cloud CX33]
    A --> C[Option A2: Contabo Cloud VPS 1]
    A --> D[Alternative: DigitalOcean / Linode]
    
    B --> B1[Cost: €8.99/mo ~$9.70/mo]
    B --> B2[Setup Fee: €0.00]
    B --> B3[Billing: Hourly €0.013/hr]
    B --> B4[Location: Falkenstein/Nuremberg DE or Helsinki FI]
    
    C --> C1[Cost: ~$5.28–$6.50/mo]
    C --> C2[Setup Fee: $0 on standard terms]
    C --> C3[Billing: Monthly]
    C --> C4[Location: Germany EU or US Central]
    
    D --> D1[Cost: $48.00/mo]
    D --> D2[Excessive cost for staging]
```

1. **Hetzner Cloud CX33 (Recommended for Rehearsal Lifecycle)**:
   - **Specs:** 4 vCPUs (AMD/Intel), 8 GB RAM, 80 GB NVMe SSD, 20 TB Traffic, 1 Gbps port.
   - **Primary IPv4:** Included standard.
   - **Pricing:** **€8.99 per month** (~$9.70 USD/mo).
   - **Hourly Billing:** **~€0.013/hour**.
     > [!TIP]
     > Because Hetzner bills hourly with zero setup fees, spinning up the CX33 instance solely for a 72-hour staging rehearsal window costs **less than €1.00 total** if decommissioned post-certification, or €8.99/mo if retained for persistent staging.
   - **Automated Snapshots / Backups:** +20% (€1.80/mo).
   - **Initial Setup Fee:** **€0.00 ($0)**.
2. **Contabo Cloud VPS 1 (Recommended for Virtualization Parity)**:
   - **Specs:** 4 vCPUs, 6–8 GB RAM, 100 GB NVMe SSD, 32 TB Traffic.
   - **Pricing:** **~$5.28 – $6.50 per month**.
   - **Initial Setup Fee:** $0 on standard multi-month terms; ~$5.00–$6.00 if 1-month commitment.
   - **Parity:** Identical virtualization platform and kernel environment to the production host (`169.58.74.10`).
3. **Storage & Network Requirements**:
   - Ubuntu 24.04 OS: ~5 GB
   - Docker daemon, runtime caches & candidate image layers: ~12 GB
   - PostgreSQL 16 staging database & synthetic seed records: ~5 GB
   - Staging logs & Caddy rolling access logs: ~5 GB
   - Swapfile (safety allocation): 4 GB
   - Free Storage Headroom (>50% buffer): ~49 GB
   - Bandwidth: 20 TB monthly allocation (staging rehearsal consumes < 200 GB).

---

## 3. Dedicated Staging Architecture & Isolation Matrix

```mermaid
flowchart TD
    subgraph WAN [Public Internet]
        StudentBrowser[Tester Browser / Playwright]
        BunnySandbox[Bunny Stream Sandbox CDN]
        LemonSandbox[Lemon Squeezy Webhooks Sandbox]
        ResendSandbox[Resend Email Sandbox API]
    end

    subgraph Host [Dedicated Staging Cloud VPS - Ubuntu 24.04 LTS]
        UFW[UFW Firewall - Ports 22, 80, 443 Only]
        
        subgraph DockerBridgePublic [Docker Network: staging-public-net]
            Caddy[Caddy 2.8 Reverse Proxy<br/>staging.edclipse.com<br/>Let's Encrypt TLS]
            Web[Next.js 15 App Container<br/>edclipse_staging_web:3000<br/>Frozen Candidate v1.29.0-rc.1]
        end

        subgraph DockerBridgeInternal [Docker Network: staging-internal-net - internal: true]
            DB[(PostgreSQL 16 Container<br/>edclipse_staging_postgres<br/>edclipse_staging_db<br/>Zero Public Route)]
        end

        subgraph HostServices [Host Logging & Sinks]
            Watchdog[staging_dlq_watchdog.cjs]
            AlertSink[(staging_alerts.json)]
        end
    end

    StudentBrowser -->|HTTPS 443| UFW
    LemonSandbox -->|HTTPS 443| UFW
    UFW --> Caddy
    Caddy -->|Reverse Proxy HTTP 3000| Web
    Web -->|Internal TCP 5432| DB
    Web -->|Outbound HTTPS| BunnySandbox
    Web -->|Outbound HTTPS| ResendSandbox
    Watchdog --> Web
    Watchdog --> DB
    Watchdog --> AlertSink
```

### 3.1 Strict Security & Secret Isolation Matrix

| Secret / Config Parameter | Production Environment (`edclipse.com`) | Dedicated Staging Environment (`staging.edclipse.com`) | Isolation Guarantee |
| :--- | :--- | :--- | :--- |
| **Host IP & DNS** | `169.58.74.10` (`edclipse.com`) | Dedicated Cloud VPS IP (`staging.edclipse.com`) | 100% network and host isolation |
| **Database Host & Name** | `169.58.74.10` / `edclipse_prod` | `staging_db:5432` / `edclipse_staging_db` | Zero shared DB network route; separate container volume |
| **Database Credentials** | Production secret | `edclipse_staging_user` / Unique random staging password | Zero credential reuse |
| **PII & User Records** | Live real students, hashed credentials | Pure synthetic test records only (`*.test@edclipse.com`) | Zero PII present in staging DB |
| **Session Secret** | Production JWT key | Distinct 64-character hex staging key | Staging sessions invalid on production |
| **Proof HMAC Secret** | Production HMAC key | Distinct staging HMAC key | Signatures cannot cross environments |
| **Payment Processor** | Live Lemon Squeezy Production | Lemon Squeezy Test Mode (`LEMON_SQUEEZY_TEST_MODE=true`) | Zero live credit cards charged |
| **Transactional Email** | Live Resend API key | Resend Sandbox key (`EMAIL_FROM=onboarding@resend.dev`) | Zero real user email inbox pollution |
| **Video Delivery** | Production Bunny Stream library | Dedicated Staging Bunny Stream library | Production video assets untouchable |
| **Alerting Webhook** | Production `#alerts-critical` Discord | Dedicated staging test Discord channel or local file sink | Zero operational alert noise in production |

---

## 4. Ten-Workstream Executable Rehearsal Runbook

> [!IMPORTANT]
> The following procedures are preflight specifications. In strict accordance with **Master Rule 18**, no commands modifying remote infrastructure or executing purchasing shall be run until explicit Founder authorization is granted under Directive 76.

---

### Workstream 1 (WS1) — Infrastructure Bootstrap
- **Objective:** Provision host operating system, apply baseline hardening, configure UFW firewall, install Docker Engine & Compose v2, and set up the staging directory tree.
- **Prerequisites:** Dedicated VPS provisioned (Ubuntu 24.04 LTS), operator SSH public key injected, public IPv4 assigned.
- **Executable Procedure:**
  ```bash
  # 1. Update system packages
  apt-get update && apt-get upgrade -y
  
  # 2. Configure Hostname and Timezone
  hostnamectl set-hostname staging.edclipse.com
  timedatectl set-timezone UTC
  
  # 3. Create unprivileged deploy user and configure SSH keys
  useradd -m -s /bin/bash -G sudo,docker deploy
  mkdir -p /home/deploy/.ssh && cp /root/.ssh/authorized_keys /home/deploy/.ssh/
  chown -R deploy:deploy /home/deploy/.ssh && chmod 700 /home/deploy/.ssh && chmod 600 /home/deploy/.ssh/authorized_keys
  
  # 4. SSH Hardening (/etc/ssh/sshd_config.d/hardening.conf)
  echo -e "PermitRootLogin prohibit-password\nPasswordAuthentication no\nPubkeyAuthentication yes" > /etc/ssh/sshd_config.d/hardening.conf
  systemctl restart sshd
  
  # 5. UFW Firewall Configuration
  ufw default deny incoming
  ufw default allow outgoing
  ufw allow 22/tcp comment "SSH administrative access"
  ufw allow 80/tcp comment "HTTP ACME challenge"
  ufw allow 443/tcp comment "HTTPS public traffic"
  ufw --force enable
  
  # 6. Install Docker Engine & Docker Compose v2 via official Docker apt repository
  apt-get install -y ca-certificates curl gnupg
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg | gpg --dearmor -o /etc/apt/keyrings/docker.gpg
  chmod a+r /etc/apt/keyrings/docker.gpg
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu $(lsb_release -cs) stable" > /etc/apt/sources.list.d/docker.list
  apt-get update && apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  
  # 7. Establish Staging Deployment Directory Structure
  mkdir -p /opt/edclipse-staging/{scripts,backups,logs}
  chown -R deploy:deploy /opt/edclipse-staging
  ```
- **Expected Results:** `ufw status` shows ports 22, 80, 443 active; `docker --version` outputs Docker 26+; deploy user has non-root sudo access.
- **Failure Conditions:** SSH port locked out; UFW blocking DNS/HTTPS egress; Docker daemon failing to start.
- **Evidence Requirements:** Output of `ufw status verbose`, `docker info`, and `systemctl status docker`.

---

### Workstream 2 (WS2) — Release Artifact Integrity
- **Objective:** Verify and freeze container image artifact `edclipse-web:staging-v1.29.0-rc.1-803c495` built directly from commit `803c4956e30efb86e0d0246a6d72c27d6a28a1a8`.
- **Prerequisites:** Clean checkout of commit `803c4956e30efb86e0d0246a6d72c27d6a28a1a8`.
- **Executable Procedure:**
  ```bash
  # 1. Assert git commit boundary
  test "$(git rev-parse HEAD)" = "803c4956e30efb86e0d0246a6d72c27d6a28a1a8" || { echo "ERROR: Not on candidate SHA"; exit 1; }
  
  # 2. Build immutable release candidate container image
  docker build \
    --label "org.opencontainers.image.revision=803c4956e30efb86e0d0246a6d72c27d6a28a1a8" \
    --label "org.opencontainers.image.version=v1.29.0-rc.1" \
    --tag edclipse-web:staging-v1.29.0-rc.1-803c495 .
  
  # 3. Export image digest and SHA256 checksum
  docker inspect --format='{{index .Id}}' edclipse-web:staging-v1.29.0-rc.1-803c495 > /opt/edclipse-staging/candidate_image_digest.txt
  cat /opt/edclipse-staging/candidate_image_digest.txt
  ```
- **Expected Results:** Image built cleanly with exit code 0; image digest starts with `sha256:...`; labels match candidate metadata.
- **Failure Conditions:** Docker build failure; git working directory uncommitted changes; incorrect revision label.
- **Evidence Requirements:** Build transcript and SHA256 image digest.

---

### Workstream 3 (WS3) — Database Setup, Identity Bootstrap & Synthetic Seeding
- **Objective:** Initialize the containerized PostgreSQL 16 database, run Prisma migrations to establish the schema, execute the explicit administrative database marker bootstrap (`scripts/init_staging_db_marker.cjs`), and seed synthetic non-PII test fixtures (`scripts/seed_staging_data.cjs`) under SEC-03 and SEC-05 fail-closed identity verification.
- **Prerequisites:** `docker-compose.staging.yml` and `.env.staging` staged in `/opt/edclipse-staging/`.
- **Executable Procedure:**
  ```bash
  cd /opt/edclipse-staging
  
  # 1. Start staging PostgreSQL container
  docker compose --env-file .env.staging -f docker-compose.staging.yml up -d staging_db
  
  # 2. Await PostgreSQL container healthy state
  docker compose --env-file .env.staging -f docker-compose.staging.yml exec staging_db pg_isready -U edclipse_staging_user -d edclipse_staging_db
  
  # 3. Apply Prisma migrations to the isolated staging database
  docker compose --env-file .env.staging -f docker-compose.staging.yml run --rm staging_web npx prisma migrate deploy
  
  # 4. Verify migration state
  docker compose --env-file .env.staging -f docker-compose.staging.yml run --rm staging_web npx prisma migrate status
  
  # 5. Execute explicit administrative database identity bootstrap (SEC-05 & SEC-07)
  # Mandates STAGING_ALLOW_MARKER_INIT=true and FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH=DIRECTIVE_77_APPROVED;
  # establishes immutable _edclipse_environment_marker table and enforces role privilege isolation
  docker compose --env-file .env.staging -f docker-compose.staging.yml run --rm \
    -e STAGING_ALLOW_MARKER_INIT=true \
    -e FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH=DIRECTIVE_77_APPROVED \
    staging_web node scripts/init_staging_db_marker.cjs
  
  # 6. Execute synthetic data seeder (SEC-03, SEC-05 & SEC-07: Fails closed if marker is missing; zero DDL)
  docker compose --env-file .env.staging -f docker-compose.staging.yml run --rm staging_web node scripts/seed_staging_data.cjs
  
  # 7. Audit database table counts and verify immutable marker
  docker compose --env-file .env.staging -f docker-compose.staging.yml exec staging_db psql -U edclipse_staging_user -d edclipse_staging_db -c "SELECT COUNT(*) FROM \"User\"; SELECT COUNT(*) FROM \"Course\"; SELECT COUNT(*) FROM \"Lecture\"; SELECT * FROM \"_edclipse_environment_marker\";"
  ```
- **Database Identity Architecture & Fail-Closed Invariants (SEC-03, SEC-05 & SEC-07):**
  - **Two-Phase Lifecycle Separation:** The seeder (`seed_staging_data.cjs`) NEVER creates or alters the environment marker table. Staging identity must be explicitly stamped beforehand by the dedicated administrative bootstrap tool (`init_staging_db_marker.cjs`).
  - **SEC-07 Founder Authorization Gate:** Bootstrap strictly fails closed unless `FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH=DIRECTIVE_77_APPROVED` (or `STAGING_FOUNDER_BOOTSTRAP_APPROVED=true`) is explicitly injected into the execution context.
  - **SEC-07 Independent Destination & Production Interlock:** Queries live PostgreSQL runtime `SELECT current_database(), current_user, inet_server_addr()::text, inet_server_port()`. Asserts database is in approved staging names (`edclipse_staging_db`, `edclipse_staging_test`). If `inet_server_addr()` matches Contabo production host `169.58.74.10`, the interlock immediately trips and halts execution.
  - **SEC-07 Localhost Tunnel Attestation:** Arbitrary localhost/127.0.0.1 tunnels cannot certify staging identity. Access over local loopback mandates an authentic `STAGING_INFRASTRUCTURE_ATTESTATION_TOKEN` (min 32 characters) to prove genuine infrastructure control.
  - **SEC-07 Marker Consistency & No Silent Repair:** Valid canonical markers (`system_environment = 'staging'`, `database_name = currentDb`) are verified idempotently with zero modification. Contradictory, missing, or malformed markers fail closed immediately with zero silent repair or overwrite.
  - **SEC-07 Part C Database Privilege Isolation:** The identity marker is owned by administrative role (`edclipse_staging_admin`). All permissions on `_edclipse_environment_marker` are revoked from `PUBLIC`. The application and seeder role (`edclipse_staging_user`) is granted strictly `SELECT`-only privileges; `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, and `DROP` are hard-denied at the database engine level.
  - **Strict Pre-Execution Assertions:** Requires `EDCLIPSE_ENVIRONMENT === 'staging'` and `STAGING_ALLOW_SEED === 'true'`. Hostname and database name are strictly whitelisted (`staging_db`, `localhost`, `127.0.0.1` and `edclipse_staging_db`, `edclipse_staging_test`).
  - **Engine Self-Identification:** Queries live PostgreSQL server `SELECT current_database()` to ensure the active database matches staging whitelists.
  - **Fail-Closed Marker Assertion:** Queries `_edclipse_environment_marker`. If the table does not exist, is empty, lacks `system_environment`, contains any non-staging value (e.g. `production`), or has a recorded database name that contradicts the active database, the seeder halts immediately with a fatal exit code.
  - **Localhost Tunneling Protection:** Access through a local SSH tunnel (`localhost:5432`) cannot pass merely because the hostname is `localhost`; it must target an approved staging database name, the live server must confirm the name, and the pre-existing immutable staging marker must be present.
- **Trust Boundary & Security Limitations:**
  - *Trust Boundary:* The database identity boundary relies on three independent isolation tiers: (1) physical/container network isolation (PostgreSQL on internal bridge net with 0 host ports mapped), (2) cryptographic credential isolation (unique staging database credentials and distinct JWT/HMAC keys), and (3) two-phase administrative marker verification (administrative initialization separated from application and seeder runtimes).
  - *Remaining Limitations:* An attacker or rogue script with direct superuser/DDL access to the staging PostgreSQL daemon could theoretically manipulate tables. Therefore, staging database credentials must never be shared or stored near production environments.
- **Expected Results:** `prisma migrate status` reports "Database schema is up to date"; marker bootstrap stamps `system_environment = 'staging'`; seeder populates 4 synthetic users, 2 courses, 2 lectures, and 4 tiers; zero connection to production host `169.58.74.10`.
- **Failure Conditions:** Migration error; connection to wrong database host; foreign key violation during seeding; seeder identity check failure; missing or malformed marker.
- **Evidence Requirements:** Output of `prisma migrate status`, marker bootstrap log, synthetic row count table, and `_edclipse_environment_marker` verification.
---

### Workstream 4 (WS4) — Web Application & HTTPS Deployment
- **Objective:** Deploy the web application container and Caddy reverse proxy; acquire automatic TLS certificate for `staging.edclipse.com`.
- **Prerequisites:** DNS A record for `staging.edclipse.com` propagated to the staging VPS IPv4; WS3 database operational; `.env.staging` present.
- **Executable Procedure:**
  ```bash
  cd /opt/edclipse-staging
  
  # 1. Launch staging web and Caddy containers (explicit --env-file for compose interpolation)
  docker compose --env-file .env.staging -f docker-compose.staging.yml up -d staging_web staging_caddy
  
  # 2. Monitor startup logs
  docker compose --env-file .env.staging -f docker-compose.staging.yml logs -f staging_web &
  sleep 15; kill %1
  
  # 3. Probe internal healthcheck
  docker compose --env-file .env.staging -f docker-compose.staging.yml exec staging_web wget -qO- http://127.0.0.1:3000/api/health
  
  # 4. Probe external HTTPS endpoint
  curl -Iv https://staging.edclipse.com/api/health
  ```
- **Docker Compose Environment Invariant (SEC-04):**
  - Passing `--env-file .env.staging` explicitly to all `docker compose` commands guarantees environment variables (e.g. `${STAGING_POSTGRES_PASSWORD}`) interpolate into service definitions, while `env_file: - .env.staging` populates container runtimes.
- **Expected Results:** HTTP 200 OK returned on both internal and external probes; Caddy provisions valid Let's Encrypt TLS certificate; `X-Environment: staging` header present.
- **Failure Conditions:** Caddy ACME challenge failure (DNS mismatch); Next.js container crashing or timing out on healthcheck.
- **Evidence Requirements:** Output of `curl -Iv https://staging.edclipse.com/api/health` showing valid certificate and headers.
---

### Workstream 5 (WS5) — Authentication & Role Verification
- **Objective:** Verify role-based access control, active session validation, suspended account locking, and unauthenticated redirects on staging.
- **Prerequisites:** WS4 running; synthetic accounts seeded (`student.test@edclipse.com`, `staff.test@edclipse.com`, `suspended.test@edclipse.com`).
- **Executable Procedure:**
  ```bash
  # 1. Test unauthenticated request to protected student dashboard
  curl -s -o /dev/null -w "%{http_code}\n" https://staging.edclipse.com/learn
  # Expected: 307 or 302 redirect to /auth/login
  
  # 2. Test synthetic student authentication & session cookie acquisition
  curl -s -c /tmp/student_cookie.txt -X POST https://staging.edclipse.com/api/auth/login \
    -H "Content-Type: application/json" \
    -d '{"email":"student.test@edclipse.com","passcode":"StagingStudentPasscode2026!"}'
  
  # 3. Test authenticated student access to dashboard
  curl -s -b /tmp/student_cookie.txt -o /dev/null -w "%{http_code}\n" https://staging.edclipse.com/learn
  # Expected: 200 OK
  
  # 4. Test student access to staff admin route (forbidden)
  curl -s -b /tmp/student_cookie.txt -o /dev/null -w "%{http_code}\n" https://staging.edclipse.com/admin
  # Expected: 403 Forbidden or redirect to locked shell
  
  # 5. Test suspended account authentication attempt
  curl -s -o /dev/null -w "%{http_code}\n" -X POST https://staging.edclipse.com/api/auth/login \
    -H "Content-Type: application/json" \
    -d '{"email":"suspended.test@edclipse.com","passcode":"StagingStudentPasscode2026!"}'
  # Expected: 403 Forbidden with account suspended reason
  ```
- **Expected Results:** Strict RBAC enforcement; unauthenticated redirected; students isolated from admin; suspended users blocked.
- **Failure Conditions:** Student able to view `/admin`; suspended user obtaining session cookie.
- **Evidence Requirements:** HTTP status codes and response bodies for all 5 test cases.

---

### Workstream 6 (WS6) — Learning Space & Bunny Playback Verification
- **Objective:** Verify the Batch 3 learning space refinements on staging: CourseOverviewClient, Free Preview streaming, Server-Authoritative Entitlement gating, paywall overlay, drifting watermark rendering, and strict timestamp seeking (`?t=`).
- **Prerequisites:** WS5 authenticated student session; synthetic course and lectures.
- **Bunny Stream Staging Asset Strategy:**
  - Dedicated staging video identifiers (`BUNNY_STAGING_PREVIEW_GUID` and `BUNNY_STAGING_PROTECTED_GUID`) isolate staging playback from production assets.
  - Staging tests operate strictly against non-production video GUIDs or an isolated test library. Under zero circumstances are production video assets mutated or deleted.
  - When optional Bunny API credentials are intentionally omitted during staging rehearsal, the API safely handles missing tokens without crashing, maintaining strict fail-closed gating on protected lectures.
- **Executable Procedure:**
  ```bash
  # 1. Request course overview
  curl -s -b /tmp/student_cookie.txt https://staging.edclipse.com/courses/staging-course-web-dev | grep -q "Modern Web Architecture" && echo "PASS: Overview rendered"
  
  # 2. Request Free Preview lecture (Lecture 1)
  curl -s -b /tmp/student_cookie.txt https://staging.edclipse.com/api/courses/staging-course-web-dev | grep -q "module-1-introduction" && echo "PASS: Preview lecture present"
  
  # 3. Verify video stream credentials returned for Free Preview
  # (Returns signed Bunny Stream token for preview lecture if configured, or clean preview metadata)
  
  # 4. Request Protected lecture (Lecture 2) without course purchase
  # Must return isEntitled: false, withholding signed playback token and attachments
  curl -s -b /tmp/student_cookie.txt https://staging.edclipse.com/api/courses/staging-course-web-dev | grep -q "\"isEntitled\":false" && echo "PASS: Entitlement gate enforced"
  
  # 5. Verify watermark configuration response
  # Must contain safe username Alex Rivera, zero PII, 24s drift cycle
  ```
- **Expected Results:** Free preview accessible; protected lecture paywalled; watermark parameters conform to Sovereign Amethyst specification; timestamp seeks cleanly.
- **Failure Conditions:** Protected lecture leaking signed Bunny video token; watermark exposing student email or internal database UUID.
- **Evidence Requirements:** JSON payloads of `/api/courses/staging-course-web-dev` for preview vs protected lectures.
---

### Workstream 7 (WS7) — Payment & Membership Sandbox Rehearsal
- **Objective:** Execute test-mode course purchase, simulate inbound sandbox webhook fulfillment, verify HMAC signature validation, and test 1-credit course redemption under DEC-028/DEC-030 rules.
- **Prerequisites:** Lemon Squeezy sandbox credentials configured; test student account.
- **Executable Procedure:**
  ```bash
  # 1. Generate synthetic Lemon Squeezy webhook payload for course purchase
  cat << 'EOF' > /tmp/test_webhook_payload.json
  {
    "meta": {
      "event_name": "order_created",
      "custom_data": {
        "user_id": "SYNTHETIC_STUDENT_ID",
        "course_slug": "staging-course-web-dev"
      }
    },
    "data": {
      "id": "staging_order_9999",
      "attributes": {
        "status": "paid",
        "total": 4999,
        "currency": "USD"
      }
    }
  }
  EOF
  
  # 2. Compute HMAC-SHA256 signature using STAGING_LEMON_SQUEEZY_WEBHOOK_SECRET
  SIG=$(openssl dgst -sha256 -hmac "staging-lemon-webhook-secret-here" /tmp/test_webhook_payload.json | awk '{print $2}')
  
  # 3. Post simulated webhook to staging endpoint
  curl -s -X POST https://staging.edclipse.com/api/webhooks/lemonsqueezy \
    -H "Content-Type: application/json" \
    -H "X-Signature: $SIG" \
    --data-binary @/tmp/test_webhook_payload.json
  
  # 4. Verify course entitlement was granted to student
  # 5. Re-send identical payload -> verify HTTP 200 with idempotent skip (no double fulfillment)
  # 6. Test 1-credit redemption endpoint for Explorer tier student
  ```
- **Expected Results:** Webhook accepted (HTTP 200); entitlement granted; replay protection blocks double fulfillment; 1-credit redemption sets 30-day duration (DEC-028).
- **Failure Conditions:** Webhook rejected on valid HMAC; replay allowing duplicate credits; membership expiration revoking permanent purchase.
- **Evidence Requirements:** Webhook delivery logs, transaction database record, entitlement row.

---

### Workstream 8 (WS8) — DLQ Worker & Staging Watchdog Rehearsal
- **Objective:** Validate DLQ watchdog fail-closed behavior, worker timeout handling, and isolated alert sink delivery in the staging context.
- **Prerequisites:** `scripts/dlq_watchdog_staging.cjs` present on staging host; staging alert sink file configured.
- **Executable Procedure:**
  ```bash
  # 1. Run staging watchdog check under normal operational conditions
  node /opt/edclipse-staging/scripts/dlq_watchdog_staging.cjs
  # Expected: Web=true, DB=true, Caddy=true, alert sink updated
  
  # 2. Simulate stopped staging web container (fault injection)
  docker stop edclipse_staging_web
  
  # 3. Run staging watchdog check during failure
  node /opt/edclipse-staging/scripts/dlq_watchdog_staging.cjs
  # Expected: Web=false, Alert logged to staging sink, zero production Discord traffic
  
  # 4. Restore staging web container
  docker start edclipse_staging_web
  sleep 10
  node /opt/edclipse-staging/scripts/dlq_watchdog_staging.cjs
  # Expected: All systems recovered
  ```
- **Expected Results:** Watchdog cleanly detects down container; fail-closed behavior verified; staging alert sink logs event; production Discord remains 100% silent.
- **Failure Conditions:** Watchdog reporting container healthy when stopped; alert sent to production Discord channel.
- **Evidence Requirements:** Staging alert log JSON file contents before, during, and after fault injection.

---

### Workstream 9 (WS9) — Browser & Security Regression Battery
- **Objective:** Execute automated Playwright E2E suites and strict API security regression batteries directly against `https://staging.edclipse.com`.
- **Prerequisites:** Local or CI workstation with Playwright installed and network egress to staging VPS.
- **Executable Procedure:**
  ```bash
  # 1. Run Playwright E2E suite against staging URL
  APP_URL=https://staging.edclipse.com npx tsx tests/test_batch_3_playwright_e2e.ts
  
  # 2. Execute Batch 3 UI & Navigation Regression Battery
  APP_URL=https://staging.edclipse.com npx tsx tests/test_batch_3_learner_space_ui.ts
  
  # 3. Execute Storefront UI Regression Battery
  APP_URL=https://staging.edclipse.com npx tsx tests/test_batch_2_storefront_ui.ts
  
  # 4. Execute Strict Numeric ?t= Timestamp Seeker Verification Battery (8 Vectors)
  # Vector 1: Valid positive integer (?t=124) -> Must accept and seek to 124s
  curl -s "https://staging.edclipse.com/learn/staging-course-web-dev/staging-lec-001?t=124" -o /dev/null -w "%{http_code}\n"
  
  # Vector 2: Valid zero timestamp (?t=0) -> Must accept and seek to 0s
  curl -s "https://staging.edclipse.com/learn/staging-course-web-dev/staging-lec-001?t=0" -o /dev/null -w "%{http_code}\n"
  
  # Vector 3: Decimal timestamp (?t=124.5) -> Must STRICTLY REJECT (regex ^\d+$ fails), seek defaults to null
  curl -s "https://staging.edclipse.com/learn/staging-course-web-dev/staging-lec-001?t=124.5" -o /dev/null -w "%{http_code}\n"
  
  # Vector 4: Negative integer (?t=-5) -> Must STRICTLY REJECT, seek defaults to null
  curl -s "https://staging.edclipse.com/learn/staging-course-web-dev/staging-lec-001?t=-5" -o /dev/null -w "%{http_code}\n"
  
  # Vector 5: Alphabetic string (?t=abc) -> Must STRICTLY REJECT, seek defaults to null
  curl -s "https://staging.edclipse.com/learn/staging-course-web-dev/staging-lec-001?t=abc" -o /dev/null -w "%{http_code}\n"
  
  # Vector 6: Trailing alphanumeric (?t=12a) -> Must STRICTLY REJECT, seek defaults to null
  curl -s "https://staging.edclipse.com/learn/staging-course-web-dev/staging-lec-001?t=12a" -o /dev/null -w "%{http_code}\n"
  
  # Vector 7: Exceeding 24h ceiling (?t=999999) -> Must STRICTLY REJECT (> 86,400s), seek defaults to null
  curl -s "https://staging.edclipse.com/learn/staging-course-web-dev/staging-lec-001?t=999999" -o /dev/null -w "%{http_code}\n"
  
  # Vector 8: Duration clamping (?t=500 on 360s lecture) -> Must clamp seek to lecture duration (360s)
  curl -s "https://staging.edclipse.com/learn/staging-course-web-dev/staging-lec-001?t=500" -o /dev/null -w "%{http_code}\n"
  ```
- **Expected Results:** All 32 Playwright assertions pass across responsive viewports; strict numeric timestamp seeker accepts valid integers (`124`, `0`), rejects decimals (`124.5`), negatives, letters, and ceiling overflows without NaN or crash, and clamps seeks exceeding duration to the lecture limit.
- **Failure Conditions:** Any test failure in Playwright suite; layout breaking on mobile/tablet viewports; JavaScript console exception; non-integer timestamp parsed or accepted.
- **Evidence Requirements:** Test runner execution logs and Playwright trace output.

---

### Workstream 10 (WS10) — Cutover & Rollback Simulation
- **Objective:** Simulate an operational release deployment, trigger an emergency rollback using immutable Docker Image IDs, measure exact switchover durations with monotonic wall-clock timing, and verify zero data corruption.
- **Prerequisites:** WS1–WS9 complete and passing; baseline image ID recorded in `/opt/edclipse-staging/baseline_image_id.txt`.
- **Executable Procedure:**
  ```bash
  cd /opt/edclipse-staging
  
  # 1. Assert pre-rollback baseline health
  curl -s -f http://127.0.0.1:3000/api/health > /dev/null || { echo "ERROR: Service unhealthy before test"; exit 1; }
  
  # 2. Record pre-rollback baseline immutable Docker Image ID (sha256:<64 hex chars>)
  docker inspect --format='{{.Image}}' edclipse_staging_web > /opt/edclipse-staging/baseline_image_id.txt
  EXPECTED_BASELINE=$(cat /opt/edclipse-staging/baseline_image_id.txt)
  echo "Recorded baseline immutable image ID: ${EXPECTED_BASELINE}"
  
  # 3. Simulate deploying an unviable candidate revision (v1.29.1-simulated-fault)
  docker tag edclipse-web:staging-v1.29.0-rc.1-803c495 edclipse-web:simulated-fault
  STAGING_WEB_IMAGE=edclipse-web:simulated-fault docker compose --env-file .env.staging -f docker-compose.staging.yml up -d --no-deps --force-recreate staging_web
  
  # 4. Trigger explicit immutable rollback via script
  # Uses docker-compose.staging.rollback.yml to explicitly override staging_web image to baseline ID
  # Enforces SEC-01 image ID validation, SEC-02 zero mutable fallbacks, and monotonic wall-clock timing
  bash /opt/edclipse-staging/scripts/rollback_staging.sh
  ```
- **Hardened Rollback Invariants (SEC-01, SEC-02, SEC-06 & Part B):**
  - **SEC-01 (Digest Verification):** Reads `/opt/edclipse-staging/baseline_image_id.txt`, validates format `sha256:[a-f0-9]{64}`, pre-inspects daemon cache, and verifies `ACTUAL_CONTAINER_IMAGE_ID=$(docker inspect --format='{{.Image}}' edclipse_staging_web)` strictly equals `EXPECTED_IMAGE_ID` post-rollback.
  - **SEC-02 (Zero Mutable Fallbacks):** Completely eliminates mutable image tag fallbacks. Missing, unreadable, or malformed baseline ID files immediately fail closed.
  - **SEC-06 (Configuration Consistency):** Unifies Compose configuration across deployment, healthcheck, and database schema compatibility checks via `COMPOSE_BASE_CMD` and `STAGING_ROLLBACK_IMAGE`. Ensures `prisma migrate status` runs inside the exact baseline container environment.
  - **Part B (Monotonic Elapsed Time Accounting):** Measures real elapsed wall-clock seconds (`NOW=$(date +%s); ELAPSED=$((NOW - LOOP_START))`), guaranteeing the 45-second timeout is accurate without arbitrary interval math. Switchover duration is logged with millisecond precision only upon verified success.
- **Expected Results:** Switchover completes cleanly; running container image matches recorded baseline ID (`baseline_image_id.txt`); container returns HTTP 200 OK; measured rollback duration recorded (millisecond precision); zero database schema rollback or corruption.
- **Failure Conditions:** Rollback fails to restore HTTP 200 within 45 seconds; container running unexpected image ID; database inconsistency.
- **Evidence Requirements:** Exact millisecond-precision timestamps, measured switchover duration log, and `docker inspect` image ID verification output from `rollback_staging.sh`.
---

## 5. Critical Release Safety Gates (Pre-Execution Checklist)

Before issuing Founder Directive 76B to execute any remote infrastructure commands:

```
[ ] GATE 1: Founder explicit approval granted for VPS provider, instance tier, and recurring cost.
[ ] GATE 2: Domain DNS A record for staging.edclipse.com configured and verified pointing to staging VPS IPv4.
[ ] GATE 3: Approved resource configuration verified on host (4 vCPU / 8 GB RAM / 80+ GB NVMe).
[ ] GATE 4: Release artifact frozen to candidate commit 803c4956e30efb86e0d0246a6d72c27d6a28a1a8.
[ ] GATE 5: Synthetic dataset confirmed zero-PII; production database connection strings strictly blocked.
[ ] GATE 6: Isolated sandbox credentials configured for Lemon Squeezy, Bunny Stream, and Resend.
[ ] GATE 7: Staging Discord webhook configured to isolated staging channel (zero prod alert pollution).
[ ] GATE 8: Independent review fallback confirmed (0 Critical, 0 Major security findings).
[ ] GATE 9: Production host 169.58.74.10 confirmed untouched and in healthy soak mode.
[ ] GATE 10: Explicit rollback mechanism verified via immutable image IDs (SEC-01, SEC-02, monotonic timing; zero mutable tag fallbacks).
[ ] GATE 11: Master Rule 18 standdown re-engaged pending explicit Founder execution directive.
```

---

## 6. Living Documentation Commit & Directive 76 Action Items

### 6.1 Authorized Actions Requiring Explicit Founder Approval under Directive 77:
1. **VPS Purchase & Provisioning:** Authorize creating the Hetzner CX33 instance (€8.99/mo, $0 setup, hourly) or Contabo Cloud VPS 1 instance.
2. **DNS Configuration:** Authorize adding DNS A record for `staging.edclipse.com` in Cloudflare / authoritative DNS.
3. **Staging Execution:** Authorize running WS1 through WS10 on the newly provisioned staging host.
4. **Staging Certification Review:** Authorize formal review of staging telemetry and rollback duration evidence prior to any production cutover consideration.
