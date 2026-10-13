# EDCLIPSE — PRODUCTION DEPLOYMENT & ROLLBACK RUNBOOK

**Target Infrastructure**: Contabo Cloud VPS (Ubuntu 24.04 LTS, 4 vCPU, 8 GB RAM, NVMe SSD)  
**Orchestration**: Docker Compose v2 (`docker-compose.prod.yml`)  
**Stack**: Caddy 2.8 Reverse Proxy (`edclipse_caddy`), Next.js 15 Standalone Web Container (`edclipse_web`), PostgreSQL 16 Database Container (`edclipse_postgres`)  
**Releases Covered**: Payments 5.3.2 (PR #13), Edclipse 7.0 Phase 1 (PR #14), Edclipse 7.0 Phase 2 (Database & Performance Optimization)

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

#### A. Edclipse 7.0 Phase 2 — Database Performance Indexes Rollout Strategy
Migration `20261013120000_edclipse_7_0_phase_2_performance_indexes` defines **45 B-Tree indexes** (29 single-column foreign-key indexes + 16 multi-column composite query indexes, covering 32 previously unindexed foreign keys and achieving 100% foreign-key index coverage: 93/93).
Every statement executes with strict safety timeouts:
```sql
SET lock_timeout = '5s';
SET statement_timeout = '30s';
```

##### Standard Deployment (Default — Transactional, Atomic):
Prisma Migrate runs migration files inside a PostgreSQL transaction block (`BEGIN ... COMMIT`). Standard `CREATE INDEX IF NOT EXISTS` acquires a `SHARE` lock on the target table:
- Concurrent `SELECT` reads continue uninterrupted.
- Concurrent writes (`INSERT`, `UPDATE`, `DELETE`) are briefly paused during index creation.
- On production tables (< 50,000 rows), all 45 indexes build in a few seconds total during the maintenance window.
- If any lock cannot be acquired within 5 seconds, PostgreSQL aborts and rolls back the migration cleanly, leaving no orphaned or broken indexes.

##### Optional High-Traffic Zero-Write-Lock Pre-Build:
On live, high-traffic deployments where even a momentary write lock must be eliminated, operators can pre-build and validate all 45 indexes online outside a transaction block using the idempotent rollout helper:
```bash
docker compose -f docker-compose.prod.yml run --rm migrate npx tsx scripts/deploy_phase2_indexes_concurrently.ts
```
**Why use the helper script instead of raw SQL or `sed`?**
- `CREATE INDEX CONCURRENTLY` cannot run inside a transaction block.
- If a concurrent index build fails or times out, PostgreSQL leaves behind an **INVALID index** (`indisvalid = false` in `pg_index`). An invalid index degrades write throughput and is never used for queries. Crucially, subsequent `CREATE INDEX IF NOT EXISTS` commands will see the relation exists and skip creation, leaving the broken index indefinitely!
- The helper script audits `pg_index`, automatically drops broken invalid indexes with `DROP INDEX CONCURRENTLY`, builds missing indexes via `CREATE INDEX CONCURRENTLY`, and verifies that `indisvalid = true` and `indisready = true` for all 45 indexes.
- When `prisma migrate deploy` subsequently runs (Step 3B), PostgreSQL detects the existing valid indexes via `CREATE INDEX IF NOT EXISTS` and completes quickly as catalog metadata checks without rebuilding them.

#### B. Run `prisma migrate deploy`
Execute the Prisma migration deploy command to apply pending migrations and record migration history in `_prisma_migrations`:
```bash
docker compose -f docker-compose.prod.yml run --rm migrate npx prisma migrate deploy
```

#### C. Post-Migration Index & Invariant Verification
Immediately verify that all 45 indexes are valid, 100% of foreign keys are indexed, and financial invariants remain intact:
```bash
docker compose -f docker-compose.prod.yml run --rm migrate npx tsx scripts/verify_phase2_indexes.ts
```

#### D. PostgreSQL Lock Queue Mechanics & Precautions
- **Lock-Timeout Enforcement**: Phase 1 (`20261013000000_payments_wallet_non_negative_balance_constraint`) and Phase 2 (`20261013120000_edclipse_7_0_phase_2_performance_indexes`) explicitly set `SET lock_timeout = '5s';` to guarantee the migration never queues indefinitely behind long-running client transactions.
- **Realistic Timing Guarantees**: Migration execution time depends on table cardinality, disk I/O, and current connection activity. Never assume or promise sub-5ms completion times; deploy during off-peak hours and monitor connection pools during execution.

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

