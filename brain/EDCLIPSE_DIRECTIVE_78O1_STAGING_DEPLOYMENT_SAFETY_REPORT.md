# EDCLIPSE CLASSIC — FOUNDER DIRECTIVE 78O.1
## Staging Deployment Runbook Safety Correction & Real-Browser Acceptance Plan

**STATUS: OFFLINE PREPARATION COMPLETE — LIVE DEPLOYMENT ON HOLD UNDER MASTER RULE 18**  
**Governance:** Master Rules 17 & 18  
**Live Production (`edclipse.com`):** `v1.28.1` (`057a296`) — Online & 100% Healthy (Continuous Uptime: >352,600s, 0 restarts)  
**Live Staging (`staging.edclipse.com`):** `v1.29.0-rc.1` (`803c495`) — Live HTTPS with Caddy Basic Auth (Untouched on VPS)  
**Baseline Git SHA:** `98f141ea42cc1b0584e1128656094636bf2a85e7`  
**Target Candidate Release:** `v1.29.0-rc.2` (Phase 1 Basic Auth Remediation)  

---

### Executive Summary

Under **Founder Directive 78O.1**, Antigravity audited the exact live configuration of `edclipse_staging_web` on Contabo VPS `169.58.74.10`, discarded the simplified raw `docker run` deployment approach, and established a configuration-preserving, Compose-native deployment and rollback runbook.

In strict accordance with Master Rule 18:
- **Zero production modifications** were made.
- **Zero Caddy restarts or configuration edits** were performed.
- **Zero staging container modifications** were executed on the VPS.
- **Zero database writes or migrations** were initiated.
- Staging container replacement will incur ~5–10 seconds of transient staging downtime during container restart; production will experience continuous zero downtime.

---

### Gate 1 — Live Staging Configuration Audit & Invariants

A full forensic audit of the live `edclipse_staging_web` container on Contabo VPS `169.58.74.10` was conducted using read-only Docker inspection:

```mermaid
flowchart TD
    subgraph Host["Contabo VPS (169.58.74.10)"]
        subgraph CaddyLayer["Caddy Gateway Layer"]
            CADDY["edclipse_caddy (Caddy 2.8)"]
        end

        subgraph StagingStack["Compose Stack: edclipse-staging (/home/edclipse/staging)"]
            WEB["edclipse_staging_web (Next.js 15)\nImage: ghcr.io/immgroot/edclipse-web@sha256:efcb..."]
            DB["edclipse_staging_postgres (Postgres 16)\nZero Host Ports Published"]
        end

        subgraph Networks["Docker Bridge Networks"]
            PUB_NET["edclipse_public_net (External Bridge)"]
            INT_NET["edclipse_staging_internal_net (Internal Bridge - No Gateway)"]
        end

        CADDY -->|Reverse Proxy :3000| PUB_NET
        PUB_NET -->|Alias: staging_web, edclipse_staging_web| WEB
        WEB -->|DATABASE_URL :5432| INT_NET
        INT_NET -->|Alias: staging_db, edclipse_staging_postgres| DB
    end

    subgraph ProductionIsolation["SEC-07 Isolation Boundary"]
        PROD_DB[("edclipse_postgres (Production DB)\nNetwork: edclipse_internal_net")]
    end

    WEB -.->|STRICTLY PROHIBITED - NO ROUTE| PROD_DB
```

#### 1. Container Identity & Immutable Image Provenance
- **Container Name**: `edclipse_staging_web`
- **Active Container ID**: `fbdbf2cdb7fd354b6770f4b3a4a15a01fb9be59ce2ee46c3b060d4b008d51eb9`
- **Active Image Reference**: `ghcr.io/immgroot/edclipse-web@sha256:efcb21757d68ee17a9cac073d2b0667fd79ac2b07c29d147a7ddd947a68bcaa5`
- **Active Image ID**: `sha256:efcb21757d68ee17a9cac073d2b0667fd79ac2b07c29d147a7ddd947a68bcaa5`
- **Git Commit Baseline**: `803c4956e30efb86e0d0246a6d72c27d6a28a1a8` (`v1.29.0-rc.1`)

#### 2. Docker Compose Project Ownership
- **Compose Project Namespace**: `edclipse-staging`
- **Compose Working Directory**: `/home/edclipse/staging`
- **Compose Config File**: `/home/edclipse/staging/docker-compose.staging.yml`
- **Service Name**: `staging_web`
- **File Ownership & Permissions**: `edclipse:edclipse`, directories mode `0750`, YAML mode `0644`.

#### 3. Environment Configuration & Secret Protection
- **Unprivileged Runtime Environment File**: `/home/edclipse/staging/.env.staging.web` (mode `0600`)
- **Staging Stack Environment File**: `/home/edclipse/staging/.env.staging` (mode `0600`)
- **Default Environment Symlink**: `/home/edclipse/staging/.env -> .env.staging`
- **Audited Environment Variable Keys (Zero Secret Values Disclosed)**:
  * *Runtime & Base*: `NODE_ENV`, `EDCLIPSE_ENVIRONMENT`, `PORT`, `APP_URL`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_APP_NAME`, `NEXT_TELEMETRY_DISABLED`
  * *Database (Unprivileged Role)*: `DATABASE_URL`, `STAGING_APP_USER`, `STAGING_APP_PASSWORD`
  * *Session & Auth Secrets*: `SESSION_SECRET`, `NEXTAUTH_SECRET`, `NEXTAUTH_URL`, `STUDENT_PASSCODE`, `STUDENT_PASSCODE_2`, `ADMIN_PASSCODE`
  * *Payment & Cryptography*: `PAYMENT_INTERNAL_PROOF_SECRET`, `PAYMENT_PROOF_HMAC_SECRET`, `LEMON_SQUEEZY_TEST_MODE`, `LEMON_SQUEEZY_STORE_ID`, `LEMON_SQUEEZY_API_KEY`, `LEMON_SQUEEZY_WEBHOOK_SECRET`
  * *Media & Storage*: `BUNNY_STREAM_LIBRARY_ID`, `NEXT_PUBLIC_BUNNY_STREAM_LIBRARY_ID`, `BUNNY_STREAM_API_KEY`, `BUNNY_STREAM_READ_ONLY_API_KEY`, `BUNNY_STREAM_TOKEN_AUTH_KEY`, `BUNNY_STREAM_SECURITY_KEY`, `BUNNY_STREAM_CDN_HOSTNAME`, `BUNNY_STREAM_WEBHOOK_SECRET`, `BUNNY_STAGING_PREVIEW_GUID`, `BUNNY_STAGING_PROTECTED_GUID`
  * *Email & Support*: `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `EMAIL_FROM`, `SUPPORT_EMAIL`
  * *Security & Telemetry*: `MFA_ENCRYPTION_KEY`, `MFA_HMAC_SECRET`, `DLQ_ALERT_WEBHOOK_URL`, `DLQ_ALERT_SINK_FILE`

#### 4. Dual-Network Membership & Routing Aliases
`edclipse_staging_web` is connected strictly to two networks:
1. `edclipse_public_net` (External bridge `172.19.0.0/16`):
   * Network ID: `490123f22f9e...`
   * Container Aliases: `staging_web`, `edclipse_staging_web`
   * Purpose: Permits `edclipse_caddy` to reverse-proxy `staging.edclipse.com` traffic to `http://edclipse_staging_web:3000`.
2. `edclipse_staging_internal_net` (Internal bridge `172.21.0.0/16`):
   * Network ID: `d9d06b3f0166...`
   * Container Aliases: `staging_web`, `edclipse_staging_web`
   * Purpose: Connects `edclipse_staging_web` to `edclipse_staging_postgres:5432`.

#### 5. SEC-07 Isolation Controls
- `edclipse_staging_web` has **ZERO connection** to `edclipse_internal_net` (the production database network).
- `edclipse_staging_postgres` has **ZERO published host ports** (port `5432` is reachable solely via `edclipse_staging_internal_net`).
- `edclipse_staging_web` has **ZERO published host ports** (port `3000` is reachable solely via `edclipse_public_net` from Caddy).

#### 6. Resource Limits & Healthcheck Contract
- **CPU Limits**: `1.50` CPUs max, `0.25` CPU reservation.
- **Memory Limits**: `1536M` max, `256M` reservation.
- **Restart Policy**: `unless-stopped`.
- **Healthcheck**: `["CMD", "wget", "--no-verbose", "--tries=1", "--spider", "http://127.0.0.1:3000/api/health"]`
  * Interval: `15s`
  * Timeout: `5s`
  * Start Period: `20s`
  * Retries: `3`

---

### Gate 2 — Safe Staging Deployment & Rollback Runbook

> [!IMPORTANT]
> The simplified `docker run` command sketched in previous documentation is **OBSOLETE AND PROHIBITED**.
> All staging container updates must use the native Compose command:
> `docker compose -p edclipse-staging -f /home/edclipse/staging/docker-compose.staging.yml up -d --no-deps staging_web`
> This preserves all networks, aliases, environment variables, mounts, and resource constraints automatically.

#### Downtime Invariant
- **Production (`edclipse.com`)**: **100% Zero Downtime**. Production web, production database, and Caddy remain untouched and active.
- **Staging (`staging.edclipse.com`)**: **5–10 Seconds of Planned Staging Downtime** during the moment Docker Compose stops `edclipse_staging_web` and launches the new candidate container until the Next.js process binds to port 3000.

#### Step-by-Step Staging Upgrade Runbook (When Authorized)

```bash
# ==============================================================================
# PHASE 1: BUILD & PUBLISH CANDIDATE IMAGE (LOCAL WORKSPACE)
# ==============================================================================
# 1. Build immutable candidate container image from verified commit 98f141e:
docker build -t ghcr.io/immgroot/edclipse-web:staging-v1.29.0-rc.2-98f141e -f Dockerfile .

# 2. Push image to private GitHub Container Registry using read-only package token:
docker push ghcr.io/immgroot/edclipse-web:staging-v1.29.0-rc.2-98f141e

# 3. Obtain immutable sha256 digest:
docker inspect ghcr.io/immgroot/edclipse-web:staging-v1.29.0-rc.2-98f141e --format '{{index .RepoDigests 0}}'
# Recorded Digest Format: ghcr.io/immgroot/edclipse-web@sha256:<CANDIDATE_DIGEST>

# ==============================================================================
# PHASE 2: CAPTURE & BACKUP STAGING STATE ON VPS (169.58.74.10)
# ==============================================================================
# 1. SSH to Contabo VPS:
ssh edclipse@169.58.74.10

# 2. Re-verify production health:
curl -s --resolve edclipse.com:443:169.58.74.10 https://edclipse.com/api/health
# Expected: {"status":"healthy",...,"database":"connected"}

# 3. Record baseline image digest:
PREV_DIGEST=$(docker inspect edclipse_staging_web --format '{{.Image}}')
echo "Previous Staging Digest: $PREV_DIGEST"
# Stored baseline: sha256:efcb21757d68ee17a9cac073d2b0667fd79ac2b07c29d147a7ddd947a68bcaa5

# 4. Back up current staging environment file:
cp -p /home/edclipse/staging/.env.staging /home/edclipse/staging/.env.staging.bak_rc1

# ==============================================================================
# PHASE 3: PULL CANDIDATE DIGEST & ATOMIC COMPOSE UPGRADE
# ==============================================================================
# 1. Authenticate temporarily to GHCR and pull immutable digest:
docker pull ghcr.io/immgroot/edclipse-web@sha256:<CANDIDATE_DIGEST>
docker logout ghcr.io

# 2. Update STAGING_WEB_IMAGE in /home/edclipse/staging/.env.staging:
sed -i 's|^STAGING_WEB_IMAGE=.*|STAGING_WEB_IMAGE=ghcr.io/immgroot/edclipse-web@sha256:<CANDIDATE_DIGEST>|' /home/edclipse/staging/.env.staging

# 3. Execute atomic Compose upgrade of staging_web ONLY:
cd /home/edclipse/staging
docker compose -p edclipse-staging -f docker-compose.staging.yml up -d --no-deps staging_web

# ==============================================================================
# PHASE 4: POST-DEPLOYMENT VERIFICATION GATES
# ==============================================================================
# 1. Wait 20 seconds for container startup and healthcheck:
sleep 20
docker inspect edclipse_staging_web --format 'Status: {{.State.Status}} | Health: {{.State.Health.Status}}'
# Expected: Status: running | Health: healthy

# 2. Verify network memberships:
docker inspect edclipse_staging_web --format 'Networks: {{json .NetworkSettings.Networks}}'
# Expected: edclipse_public_net AND edclipse_staging_internal_net present

# 3. Verify SEC-07 database isolation:
docker exec edclipse_staging_web node -e "
const { PrismaClient } = require('@prisma/client');
const p = new PrismaClient();
p.\$queryRaw\`SELECT current_database(), inet_server_port();\`.then(r => {
  console.log('CONNECTED DB:', r);
  process.exit(0);
}).catch(e => { console.error(e.message); process.exit(1); });
"
# Expected: edclipse_staging_db on port 5432

# 4. Confirm production health remains 100% online:
curl -s --resolve edclipse.com:443:169.58.74.10 https://edclipse.com/api/health
```

#### Deterministic Rollback Runbook (<30 Seconds)

If health checks fail, or if any unexpected behavior occurs, rollback is executed in two commands:

```bash
# 1. Restore previous image digest in .env.staging:
sed -i 's|^STAGING_WEB_IMAGE=.*|STAGING_WEB_IMAGE=ghcr.io/immgroot/edclipse-web@sha256:efcb21757d68ee17a9cac073d2b0667fd79ac2b07c29d147a7ddd947a68bcaa5|' /home/edclipse/staging/.env.staging

# 2. Re-apply Compose configuration to recreate container from previous digest:
cd /home/edclipse/staging
docker compose -p edclipse-staging -f docker-compose.staging.yml up -d --no-deps staging_web

# 3. Confirm previous container is healthy:
sleep 15
docker inspect edclipse_staging_web --format '{{.State.Health.Status}}'
```

---

### Gate 3 — Real-Browser Regression Acceptance Plan

The final sign-off for Phase 1 must be performed in an actual browser session. The Founder will execute the following 9-step test protocol:

| Step # | Verification Item | Action & Test Procedure | Expected Real-Browser Behavior |
| :---: | :--- | :--- | :--- |
| **1** | **Production Baseline** | Visit `https://edclipse.com/api/health` | Returns HTTP 200 `{"status":"healthy","database":"connected"}`. |
| **2** | **Fresh Browser Session** | Open a fresh Chrome Incognito window (empty HTTP auth cache). | No cached credentials exist for `staging.edclipse.com`. |
| **3** | **Gateway Authentication** | Navigate to `https://staging.edclipse.com/`. | Browser displays the HTTP Basic Authentication prompt once. |
| **4** | **Credential Ingestion** | Enter valid staging credentials (`founder_staging` / approved password). | Staging storefront loads cleanly with 200 OK. |
| **5** | **Absence of 3–4s Prompt Loop** | Wait 30 seconds on the homepage without clicking. | **NO repeated Basic Auth modal dialog appears.** (Previously triggered within 3–4 seconds). |
| **6** | **Metadata Verification** | Open Chrome DevTools (`Network` tab) & reload. Filter by `manifest`. | `/site.webmanifest` loads with HTTP 200 OK (sent with credentials). |
| **7** | **RSC Prefetch Gating** | In DevTools `Network` tab, observe background fetches for `/subscribe` and `/faq`. | Return HTTP 204 No Content with **zero 307 redirects** and zero Caddy 401 challenges. |
| **8** | **In-App Navigation & Refresh** | Click "Catalog" (`/courses`), then "Help & FAQ", then refresh (`F5`). | Routes navigate smoothly; page refresh reloads with **zero Basic Auth re-prompts**. |
| **9** | **Support Widget Gating** | In DevTools `Network` tab, monitor for 60 seconds while unauthenticated. | **Zero calls to `/api/support`.** (Previously polled every 15s). |

---

### Gate 4 — Private Platform Requirements (Transitional Clarification)

> [!IMPORTANT]
> The current public storefront and public course catalog APIs (`/courses`, `/api/courses`) are **temporary transitional bridges** inherited from the Phase 2.8 Batch 2 baseline (`DEC-025`).

Before the Sovereign Private Academy milestone can be approved, access to course content and learner APIs must be restricted:

1. **Unauthenticated Access Boundary**:
   - Unauthenticated visitors must be strictly prevented from browsing course catalogs, course curriculums, lecture details, trial mechanisms, or learner dashboards.
   - The public entry surface will be restricted exclusively to:
     * Branded Private Welcome Hero (`/`)
     * Request Access Application (`/request-access`)
     * Email Verification Checkpoint (`/verify-email`)
     * Pending Approval Status (`/pending-approval`)
     * Member Sign In (`/login`)
     * Static Legal Pages (`/terms`, `/privacy`, `/copyright`, `/contact`)
2. **Founder Approval Invariant**:
   - Prospective members must submit an application and verify email ownership (`UNVERIFIED` &rarr; `PENDING`).
   - Only a Founder/Admin approval in `/admin/users` transitions an account to `ACTIVE` and issues a one-time onboarding link (`/auth/setup-account`).
3. **Preservation Invariant**:
   - All existing accounts, RBAC roles, course enrollments, progress records, and payment entitlements will remain 100% preserved.

---

### Gate 5 — Final Assessment & Governance Recommendations

#### 1. Deliverables & Commit Summary
- **Baseline Git SHA**: `98f141ea42cc1b0584e1128656094636bf2a85e7`
- **Candidate Release Tag**: `v1.29.0-rc.2`
- **Automated Tests**: 33/33 tests passing (`tests/test_directive_78o_regression.ts`), 50/50 tests passing (`tests/test_middleware_routing_dec_025.ts`).
- **Production Build**: `next build` 39/39 routes compiled successfully.

#### 2. Engineering GO / NO-GO Recommendation
- **Verdict**: **GO FOR STAGING IMAGE BUILD & COMPOSE UPGRADE PENDING FOUNDER DIRECTIVE**
- **Rationale**: The live staging configuration audit confirms that Docker Compose (`docker-compose.staging.yml`) natively preserves all 41 environment variables, dual networks, and SEC-07 isolation controls. The candidate fixes resolve the root causes of the Basic Auth prompt loop without touching production or modifying Caddy.

#### 3. Governance Ledgers Synchronized
- `brain/00_DEVELOPMENT_MOTION_LOG.md`: Phase 2.8 Motion 135 appended.
- `brain/00_PROJECT_STATUS.md`: Section 125 appended.
- `brain/EDCLIPSE_PHASE_HANDOFF.md`: Section 133 appended.
- `brain/01_UNIFIED_MASTER_ROADMAP.md`: Phase 2.8 Directive 78O.1 registered.

---

### Master Rule 18 Invariant Standdown

In strict adherence to Master Rule 18, Antigravity has stood down. No deployments, container restarts, or Caddy modifications have been made on the VPS. Awaiting your directive to build the candidate image and execute the staging upgrade.
