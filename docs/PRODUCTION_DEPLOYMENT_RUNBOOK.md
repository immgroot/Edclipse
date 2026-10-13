# EDCLIPSE — PRODUCTION DEPLOYMENT & ROLLBACK RUNBOOK

**Target Infrastructure**: Contabo Cloud VPS (Ubuntu 24.04 LTS, 4 vCPU, 8 GB RAM, NVMe SSD)  
**Orchestration**: Docker Compose v2 (`docker-compose.prod.yml`)  
**Stack**: Caddy 2.8 Reverse Proxy (`edclipse_caddy`), Next.js 15 Standalone Web Container (`edclipse_web`), PostgreSQL 16 Database Container (`edclipse_postgres`)  
**Releases Covered**: Payments 5.3.2 (PR #13), Edclipse 7.0 Phase 1 (PR #14), Edclipse 7.0 Phase 2 (PR #15), Edclipse 7.0 Phase 3 (Secure Bunny Stream Delivery)

---

## 1. Maintenance Window & Scheduling Policy

> [!IMPORTANT]
> **Scheduled Maintenance Window Required**:
> - Container restarts and database DDL operations must be scheduled during designated low-traffic maintenance windows (recommended: **02:00–04:00 UTC / 07:00–09:00 PKT**).
> - While additive database migrations and container swaps execute rapidly, single-container Docker Compose deployments do **not** provide zero-downtime blue/green guarantees. Brief socket disruptions (typically 2–5 seconds) may affect in-flight HTTP requests during container recreation.
> - Notify platform administrators and post maintenance notices for scheduled windows.

---

## 2. Pre-Deployment Readiness & Health Checks

Before touching any production containers, verify host and service health on the Contabo VPS:

```bash
# 1. SSH into production host
ssh deploy@edclipse-vps

# 2. Navigate to deployment root
cd /home/edclipse/Edclipse

# 3. Check disk, memory, and CPU capacity
df -h /
free -m
uptime

# 4. Confirm current container statuses
docker compose -f docker-compose.prod.yml ps

# 5. Check live health endpoint & database readiness
curl -fsS http://127.0.0.1:3000/api/health || { echo "CRITICAL: Live web container is unhealthy!"; exit 1; }
```

---

## 3. Pre-Deployment Rollback Image Tagging & Database Backup

Never apply database migrations or deploy new application code without preserving the active container image and taking an authoritative, verified backup:

```bash
# 1. Preserve current running web container image for instant application-only rollback
CURRENT_COMMIT=$(git rev-parse --short HEAD)
docker tag edclipse-web:latest "edclipse-web:rollback-${CURRENT_COMMIT}"

# 2. Create verified PostgreSQL custom-format dump on host backup directory
mkdir -p /home/edclipse/edclipse-backups
BACKUP_FILE="/home/edclipse/edclipse-backups/edclipse_pre_deploy_$(date +%Y%m%d_%H%M%S).dump"
docker exec edclipse_postgres pg_dump -U edclipse_admin -d edclipse_prod -Fc > "${BACKUP_FILE}"

# 3. Verify non-zero size and archive table-of-contents integrity
ls -lh "${BACKUP_FILE}"
docker exec -i edclipse_postgres pg_restore --list < "${BACKUP_FILE}" | head -n 25
```

> [!CAUTION]
> **STRICT PROHIBITION ON DATABASE SNAPSHOT RESTORATION FOR ROUTINE ROLLBACKS**:
> Backups created in Step 2 exist strictly as an insurance policy against catastrophic NVMe hardware loss or unrecoverable PostgreSQL cluster corruption. **NEVER restore a historical database backup (`pg_restore --clean`, `restore_db.sh`, or `DROP SCHEMA public CASCADE`) to roll back an application release.** Restoring a snapshot permanently wipes out all student orders, verified payments, wallet top-ups, ledger transactions, enrollments, and progress recorded after the backup timestamp.

---

## 4. Environment Variable Validation

Confirm that `.env` / `.env.production` contains all mandatory variables with sufficient entropy:

```bash
# Ensure required production variables are set without printing secret values
grep -q "^DATABASE_URL=" .env || exit 1
grep -q "^SESSION_SECRET=" .env || exit 1
grep -q "^CLOUDFLARE_ORIGIN_SECRET=" .env || exit 1
grep -q "^BUNNY_STREAM_API_KEY=" .env || exit 1

# Verify SESSION_SECRET length >= 32 characters (Edclipse 7.0 Phase 1 fail-closed requirement)
SECRET_LEN=$(grep "^SESSION_SECRET=" .env | cut -d'=' -f2- | tr -d '"' | tr -d "'" | wc -c)
if [ "$SECRET_LEN" -lt 32 ]; then
  echo "CRITICAL: SESSION_SECRET is shorter than 32 characters!"
  exit 1
fi
```

---

## 5. Production Deployment Procedure

### Step 1: Fast-Forward Repository to Approved Commit
```bash
git fetch origin
git checkout main
git pull --ff-only origin main

# Confirm SHA matches approved merge commit
git rev-parse HEAD
```

### Step 2: Build the Next.js Production Docker Image
Building the image before applying migrations ensures that compilation succeeds without prolonging the maintenance window:
```bash
docker compose -f docker-compose.prod.yml build web
```

### Step 3: Apply Database Migrations & Performance Indexes Safely

#### A. Architecture & Rollout Strategy Overview
Migration `20261013120000_edclipse_7_0_phase_2_performance_indexes` defines **45 B-Tree indexes** (29 single-column foreign-key indexes + 16 multi-column composite query indexes, covering 32 previously unindexed foreign keys and achieving 100% foreign-key index coverage: 93/93).
Every statement executes with strict safety timeouts:
```sql
SET lock_timeout = '5s';
SET statement_timeout = '30s';
```

##### Prisma Migrate Transaction Behavior & Lock Mechanics:
- **Empirical Transaction Verification**: When a migration file contains multiple statements or starts with session configuration statements (e.g. `SET lock_timeout = '5s';`), Prisma Migrate executes the script within a PostgreSQL transaction block (`BEGIN ... COMMIT`).
- **PostgreSQL Rule**: PostgreSQL prohibits `CREATE INDEX CONCURRENTLY` inside any transaction block (throwing `ERROR: 25001 CREATE INDEX CONCURRENTLY cannot run inside a transaction block`). Therefore, `migration.sql` intentionally utilizes standard transactional `CREATE INDEX IF NOT EXISTS` statements with explicit `lock_timeout = '5s'`.
- **Lock Behavior**: Standard `CREATE INDEX IF NOT EXISTS` acquires a `SHARE` lock on the target table:
  - Concurrent `SELECT` reads continue uninterrupted.
  - Concurrent writes (`INSERT`, `UPDATE`, `DELETE`) are briefly paused during index creation.
  - On existing production tables (< 50,000 rows), all 45 indexes build in a few seconds total during the scheduled maintenance window.
  - If any lock cannot be acquired within 5 seconds, PostgreSQL aborts and rolls back the migration cleanly, preventing prolonged lock queues or connection starvation.
- **Realistic Duration & Downtime Bounds**: Execution time is governed by table cardinality, disk I/O, and current connection traffic. Sub-5ms migration execution and unconditional zero-downtime guarantees are explicitly disclaimed. Deploy during designated off-peak maintenance windows.

---

#### B. Execution Workflows (Choose Workflow 1 or Workflow 2)

##### Workflow 1: Compose-Native `migrate` Service (Recommended Stack Method)
The production Compose stack (`docker-compose.prod.yml`) defines a dedicated `migrate` service (built from Dockerfile `deps` stage with `profiles: ["tools"]`), providing the Prisma CLI, schema, and Node/tsx runtimes without adding overhead to application boots:

1. **(Optional Online Pre-Build for Zero Write Locks)**:
   If operators wish to pre-build all 45 indexes online without table write locks before applying migration history:
   ```bash
   docker compose -f docker-compose.prod.yml run --rm migrate npx tsx scripts/deploy_phase2_indexes_concurrently.ts
   ```
2. **Apply Migration History**:
   ```bash
   docker compose -f docker-compose.prod.yml run --rm migrate npx prisma migrate deploy
   ```
3. **Audit Index Definitions, Validity & Schema Integrity**:
   ```bash
   docker compose -f docker-compose.prod.yml run --rm migrate npx tsx scripts/verify_phase2_indexes.ts
   ```

##### Workflow 2: Dedicated Standalone Container `edclipse-prisma-migrate:5.2` (Verified VPS Workflow)
Directly leverages the existing dedicated image `edclipse-prisma-migrate:5.2` on `edclipse_internal_net`:

1. **(Optional Online Pre-Build for Zero Write Locks)**:
   ```bash
   docker run --rm \
     --network edclipse_internal_net \
     --env-file .env.production \
     -v "$PWD/prisma:/app/prisma:ro" \
     -v "$PWD/scripts:/app/scripts:ro" \
     edclipse-prisma-migrate:5.2 \
     node scripts/deploy_phase2_indexes_concurrently.cjs
   ```
2. **Apply Migration History**:
   ```bash
   docker run --rm \
     --network edclipse_internal_net \
     --env-file .env.production \
     -v "$PWD/prisma:/app/prisma:ro" \
     edclipse-prisma-migrate:5.2 \
     ./node_modules/.bin/prisma migrate deploy
   ```
3. **Audit Index Definitions, Validity & Schema Integrity**:
   ```bash
   docker run --rm \
     --network edclipse_internal_net \
     --env-file .env.production \
     -v "$PWD/prisma:/app/prisma:ro" \
     -v "$PWD/scripts:/app/scripts:ro" \
     edclipse-prisma-migrate:5.2 \
     node scripts/verify_phase2_indexes.cjs
   ```

#### C. Post-Migration Verification Checklist
The verification scripts (`scripts/verify_phase2_indexes.ts` and `scripts/verify_phase2_indexes.cjs`) execute a 4-point forensic validation:
1. **Index Existence & Exact Definitions**: Audits that all 45 indexes exist, `indisvalid = true`, `indisready = true`, and their actual catalog definition (`pg_get_indexdef`) matches the target table and column order.
2. **Zero Invalid Indexes**: Scans `pg_index` across the public schema for any invalid indexes (`indisvalid = false`) left by prior interrupted runs.
3. **100% Foreign Key Index Coverage**: Queries `pg_constraint` to confirm all 93 foreign keys have a leading-column index.
4. **Financial Invariants**: Verifies that constraint `user_wallet_balance_non_negative` is active in `pg_constraint`.

### Step 4: Swap Application Container (Maintenance Window)
Replace the running web container with the newly built image:
```bash
docker compose -f docker-compose.prod.yml up -d --no-deps web
```

#### Single-Container Downtime Characteristics:
- In a single-instance Docker Compose architecture, `docker compose up -d --no-deps web` stops the old container and launches the new container on the internal bridge network.
- **Downtime Notice**: This operation does **not** provide zero-downtime blue/green deployment. A brief disruption window of 2–5 seconds occurs while the Next.js Node process boots and binds to port 3000.

---

## 6. Post-Deployment Verification & Health Checks

Execute these verification checks immediately after deployment:

```bash
# 1. Check container health status (ensure healthy, not restarting)
docker compose -f docker-compose.prod.yml ps

# 2. Verify Next.js and PostgreSQL connectivity via API health endpoint
curl -fsS http://127.0.0.1:3000/api/health

# 3. Check public domain through Caddy reverse proxy
curl -fsS https://edclipse.com/api/health

# 4. Check real-time application logs for runtime anomalies
docker compose -f docker-compose.prod.yml logs --tail=50 web
```

---

## 7. Application-Only Rollback Procedure (Standard Operational Rollback)

If an application defect or performance regression occurs after deployment, **always perform an Application-Only Rollback**.

Because all Payments 5.3.2, Edclipse 7.0 Phase 1, and Edclipse 7.0 Phase 2 database changes (new columns with defaults, non-negative wallet balance check constraint, and B-Tree performance indexes) are 100% additive and backward-compatible, **previous application container images run against the updated database schema without modification**.

```bash
# 1. Re-tag the preserved pre-deployment Docker image as latest
docker tag "edclipse-web:rollback-${CURRENT_COMMIT}" edclipse-web:latest

# 2. Swap the running web container (takes ~2-5 seconds; leaves PostgreSQL untouched)
docker compose -f docker-compose.prod.yml up -d --no-deps web

# 3. Verify service health
curl -fsS http://127.0.0.1:3000/api/health
```

### Mandatory Rollback Safety Rules:
1. **NEVER Restore a Database Dump for Routine Rollbacks**:
   Do **not** run `restore_db.sh`, `pg_restore --clean`, or `DROP SCHEMA public CASCADE` when rolling back application code. Doing so permanently destroys all live financial transactions, orders, wallet top-ups, enrollments, and progress recorded after the backup was taken.
2. **NEVER Drop Columns or Tables During Rollback**:
   Do **not** run destructive SQL (`ALTER TABLE ... DROP COLUMN` or `DROP TABLE`). Additive columns, constraints, and B-Tree indexes do not interfere with prior application code.
3. **Optional Non-Blocking Index Removal (Only if an Index Regresses a Query Plan)**:
   If PostgreSQL's query planner ever selects a newly added B-Tree index that causes a suboptimal plan, drop only that specific index online without locking writes:
   ```sql
   DROP INDEX CONCURRENTLY IF EXISTS "<index_name>";
   ```

---

## 8. Catastrophic Disaster Recovery Procedure (Restricted — Founder Authorization Required)

> [!WARNING]
> **RESTRICTED DISASTER RECOVERY — EXPLICIT WRITTEN FOUNDER AUTHORIZATION REQUIRED**:
> Restoring from a historical database backup (`restore_db.sh` or `pg_restore`) is **strictly prohibited** during normal operations or release rollbacks. It may **only** be executed in the event of catastrophic hardware failure (e.g., unrecoverable NVMe disk loss) or severe database cluster corruption where the live PostgreSQL data directory cannot be mounted.

If catastrophic storage loss occurs and written Founder authorization is obtained:
1. **Halt Ingress**: Stop `edclipse_caddy` and `edclipse_web` to prevent any new requests or webhook deliveries from reaching the host.
2. **Preserve Forensic Evidence**: Copy any remaining `/var/lib/postgresql/data` files and container logs to a separate forensic directory before initializing a replacement volume.
3. **Execute Controlled Restore**:
   ```bash
   # RESTRICTED: Requires explicit Founder authorization
   docker exec -i edclipse_postgres pg_restore -U edclipse_admin -d edclipse_prod --clean --if-exists < "${BACKUP_FILE}"
   ```
4. **Mandatory Financial & Webhook Reconciliation**:
   Before restarting `edclipse_web` and `edclipse_caddy`, audit external payment gateway dashboards (Safepay, NOWPayments, and bank transfer support tickets) for any settlements completed after `${BACKUP_FILE}` was created, and replay/reconcile those transactions so student balances and entitlements remain 100% accurate.

---

## 9. Edclipse 7.0 Phase 3 — Secure Bunny Stream Delivery Configuration

### Bunny Stream Dashboard Checklist:
1. **Video Library Token Authentication**:
   - Navigate to Bunny Stream -> Video Library (`763761`) -> **API & Token Authentication**.
   - Confirm **Token Authentication** is toggled **ON**.
   - Copy the library **Token Authentication Key** (URL Token Authentication Key).
   - Set as `BUNNY_STREAM_TOKEN_AUTH_KEY` in production environment.
2. **Linked Pull Zone Token Authentication**:
   - Navigate to Bunny CDN -> Pull Zones -> Linked Video Pull Zone (e.g., `vz-*.b-cdn.net`).
   - Confirm **Token Authentication** is enabled.
   - Verify the Token Authentication Key matches the stream signing key.
3. **Allowed Referrers & Security**:
   - Set Allowed Referrers to `https://edclipse.com`, `https://*.edclipse.com`.
   - Block Direct URL Access if not signed with token authentication.
4. **Environment Variables**:
   - `BUNNY_STREAM_LIBRARY_ID`: `763761`
   - `BUNNY_STREAM_API_KEY`: Production read/write API key for library management
   - `BUNNY_STREAM_TOKEN_AUTH_KEY`: URL token authentication signing key (must be kept secret)
   - `BUNNY_STREAM_CDN_HOST`: Edge pull zone hostname (e.g., `vz-763761.b-cdn.net`)
   - `BUNNY_STREAM_TOKEN_EXPIRATION_SECONDS`: Optional override (defaults to 14,400 seconds / 4 hours)

### Fail-Closed Signing & Player Message Security Invariants:
- **Fail-Closed Execution**: If `BUNNY_STREAM_TOKEN_AUTH_KEY` is missing or invalid, playback resolution immediately fails closed with HTTP 500 (`STREAM_SIGNING_NOT_CONFIGURED`). The system strictly prohibits emitting unsigned paid-course playback URLs (`UNSIGNED_PLAYBACK_PROHIBITED`).
- **Timing-Safe Digest Verification**: Token verification in `verifyBunnyEmbedToken` enforces strict 64-char hex format, finite future expiration, 32-byte digest length, and uses `crypto.timingSafeEqual` exclusively without string fallbacks.
- **Strict Player Origin Matching**: `VideoPlayer.tsx` restricts Player.js message processing strictly to verified player hosts (`TRUSTED_BUNNY_PLAYER_ORIGINS`: `https://iframe.mediadelivery.net` and `https://player.mediadelivery.net`). Substring matching is prohibited.
- **Iframe Identity Verification**: `event.source` must strictly match the active iframe's `contentWindow` to reject messages from unrelated windows or stale iframes. All `postMessage` commands target the verified origin rather than `*`.

### Outstanding Pre-Deployment Release Prerequisite:
> [!WARNING]
> **MANDATORY LIVE INTEGRATION VERIFICATION PREREQUISITE**:
> Local automated regression test suites run against mock cryptographic fixtures and isolated PostgreSQL 16 databases. **Live Bunny Stream API and CDN playback verification** (fetching an actual encrypted HLS stream and embedding via live Bunny player tokens) has not been run against live production infrastructure due to the isolation of the development environment.
> **Before enabling Phase 3 in production:**
> 1. Verify `BUNNY_STREAM_TOKEN_AUTH_KEY` matches the production Bunny dashboard URL Token Authentication Key.
> 2. Perform end-to-end playback smoke test on a test student account on staging or within the maintenance window.
> 3. Verify that the video plays smoothly without 403 Forbidden errors and that seeking, resume, and 90% auto-completion register accurately.

### Operational Validation:
- Verify that `/api/video/[lectureId]` returns an HTTP 307 redirect directly to the signed CDN URL rather than proxying video bytes.
- Verify that unauthenticated requests to `/api/video/[lectureId]` and `/api/embed/[lectureId]` receive HTTP 401.
- Verify that unenrolled requests receive HTTP 403 (`NOT_ENROLLED`).
- Verify that draft lectures return HTTP 404 to students and HTTP 200/307 to staff admins.
- Verify that iframe embeds recover gracefully via the "Refresh Player" overlay upon token expiration.



