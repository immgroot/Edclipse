# EDCLIPSE — PRODUCTION DEPLOYMENT & ROLLBACK RUNBOOK

**Target Infrastructure**: Contabo Cloud VPS (Ubuntu 24.04 LTS, 4 vCPU, 8 GB RAM, NVMe SSD)  
**Orchestration**: Docker Compose v2 (`docker-compose.prod.yml`)  
**Stack**: Caddy 2.8 Reverse Proxy, Next.js 15 Standalone Web Container (`edclipse_web`), PostgreSQL 16 Database Container (`edclipse_postgres`)  
**Release**: Payments 5.3.2 (PR #13)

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
cd /opt/edclipse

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

## 3. Pre-Deployment Database Backup & Integrity Check

Never apply database migrations or deploy new application code without an authoritative, verified backup:

```bash
# 1. Trigger containerized database backup script
docker compose -f docker-compose.prod.yml exec -T db /usr/local/bin/backup_db.sh

# 2. Locate the generated backup archive on the host volume
LATEST_BACKUP=$(ls -t /var/backups/edclipse_db/edclipse_prod_*.sql.gz | head -n 1)
echo "Latest verified backup: ${LATEST_BACKUP}"

# 3. Verify gzip integrity and non-zero size
gzip -t "${LATEST_BACKUP}"
du -h "${LATEST_BACKUP}"
```

> [!CAUTION]
> **Data Loss Risk on Database Restores**:
> In a live commercial platform, never restore an old database snapshot over live financial transactions unless experiencing unrecoverable hardware or catalog corruption. Restoring a snapshot permanently wipes out all orders, wallet transactions, ledger entries, and audit logs recorded between the backup timestamp and the incident.

---

## 4. Environment Variable Validation

Confirm that `.env.production` contains all necessary variables for Payments 5.3.2:

```bash
# Ensure required production variables are set
grep -q "DATABASE_URL" .env.production || exit 1
grep -q "SESSION_SECRET" .env.production || exit 1
grep -q "CLOUDFLARE_ORIGIN_SECRET" .env.production || exit 1
grep -q "BUNNY_STREAM_API_KEY" .env.production || exit 1
```

*Note: Payments 5.3.2 introduces optional FX provider controls (`fxAutoProviderUrl`, `fxQuoteDurationMinutes`), all of which have safe server-level database defaults (`SiteSetting`). No new mandatory environment variables are required.*

---

## 5. Production Deployment Procedure

### Step 1: Fast-Forward Repository to Approved Commit
```bash
git fetch origin
git checkout main
git pull --ff-only origin main

# Confirm SHA matches PR #13 approved merge commit
git rev-parse HEAD
```

### Step 2: Build the Next.js Production Docker Image
Building the image before applying migrations ensures that the image build succeeds without prolonging the deployment window:
```bash
docker compose -f docker-compose.prod.yml build web
```

### Step 3: Apply Prisma Database Migrations with Lock-Timeout Precautions
Run `prisma migrate deploy` using an ephemeral container attached to the production database:
```bash
docker compose -f docker-compose.prod.yml run --rm web npx prisma migrate deploy
```

#### Migration Operational Impact & Lock Analysis:
- **Migration**: `20261011120000_payments_5_3_2_fx_controls_and_audit`
- **Schema DDL**:
  - 5 columns added to `SiteSetting` (`fxAutoProviderEnabled`, `fxAutoProviderUrl`, `fxManualOverridePKR`, `fxManualOverrideINR`, `fxQuoteDurationMinutes`) with default values.
  - 1 new table created: `FxRateHistory` with 2 non-unique B-tree indices.
- **PostgreSQL Lock Queue Mechanics**:
  - In PostgreSQL 16, `ALTER TABLE ... ADD COLUMN ... DEFAULT ...` updates table catalog metadata without rewriting heap pages ($O(1)$ catalog update).
  - However, `ALTER TABLE` requires an `ACCESS EXCLUSIVE` lock on `SiteSetting`. If concurrent long-running transactions or queries hold shared locks on `SiteSetting`, the DDL statement must wait in the lock queue.
  - Crucially, while an `ACCESS EXCLUSIVE` request waits in the lock queue, PostgreSQL **queues all subsequent queries** (including `SELECT`) behind it.
  - **Lock-Timeout Precaution**: Always ensure DDL operations do not wait indefinitely. For high-volume environments, execute migrations during low-traffic maintenance windows, or set `SET lock_timeout = '5s';` in session parameters. If the lock cannot be obtained within the timeout, the migration aborts cleanly without starving production traffic.
  - **No Unrealistic Lock Guarantees**: Migration lock acquisition times depend on concurrent connection activity and query durations. Do not assume or guarantee sub-5ms lock acquisition in production environments.

### Step 4: Swap Application Container (Maintenance Window Window)
Replace the running web container with the newly built image:
```bash
docker compose -f docker-compose.prod.yml up -d --no-deps web
```

#### Single-Container Downtime Characteristics:
- In a single-instance Docker Compose architecture, `docker compose up -d --no-deps web` stops the old container and launches the new container on the internal bridge network.
- **Downtime Notice**: This operation does **not** provide zero-downtime blue/green deployment. A brief disruption window of 2–5 seconds occurs while the Next.js Node process boots and binds to port 3000. In-flight HTTP requests during this window may receive TCP connection resets or HTTP 502 Bad Gateway errors from Caddy.
- This is expected behavior for single-container topologies and is why container swaps must occur within scheduled maintenance windows.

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
docker compose -f docker-compose.prod.yml logs --tail=50 -f web
```

### Functional Smoke Tests:
1. **Catalog Regional Pricing**:
   - Access `https://edclipse.com/api/membership/tiers` as unauthenticated client. Confirm `pricingRegion: "GLOBAL"` and `currency: "USD"` ($2.49 / $3.99 / $7.49).
   - Access from Pakistani IP / with verified headers. Confirm Core is Rs 400.00, Plus is Rs 699.00, Elite is Rs 1,499.00.
2. **Admin Exchange Rates**:
   - Navigate to `/admin/payments` &rarr; Exchange Rates tab.
   - Confirm baseline USD/PKR (e.g. 278.50) and USD/INR rates are visible.
   - Confirm audit history table loads without error.
3. **Wallet Integrity**:
   - Navigate to `/wallet`. Confirm student wallet balance matches assigned currency without NaN or missing symbols.

---

## 7. Rollback Procedure & Limitations

If severe issues occur in the application layer post-deployment, follow these procedures:

### Scenario A: Application-Level Rollback (Recommended Safe Path)
Because migration `20261011120000_payments_5_3_2_fx_controls_and_audit` is strictly additive with safe defaults, **the previous application release (Payments 5.3.1) can run against the updated database schema without errors**.

```bash
# 1. Check out previous release commit or tag
git checkout <previous-commit-sha>

# 2. Rebuild the previous web image
docker compose -f docker-compose.prod.yml build web

# 3. Replace the running web container
docker compose -f docker-compose.prod.yml up -d --no-deps web

# 4. Verify service health
curl -fsS http://127.0.0.1:3000/api/health
```

### Explicit Rollback Limitations & Warnings:
1. **Never Drop Columns During Rollback**:
   Do **not** run destructive SQL (`ALTER TABLE "SiteSetting" DROP COLUMN ...` or `DROP TABLE "FxRateHistory"`) during a rollback. Dropping columns:
   - Incurs heavy table locks.
   - Irrevocably destroys any FX rate audit records or admin configuration changes saved during the release.
   - Breaks forward compatibility if re-deploying after a fix.
2. **Catastrophic Database Disaster Recovery Limitations**:
   Restoring from a database backup (`restore_db.sh`) must **never** be used for ordinary application bugs or rollback scenarios:
   ```bash
   # DANGER: Strictly reserved for catastrophic hardware loss or irrecoverable data corruption!
   docker compose -f docker-compose.prod.yml exec -T db /usr/local/bin/restore_db.sh /var/backups/edclipse_db/<chosen_backup>.sql.gz
   ```
   **Consequences of Database Snapshot Restore**:
   - Every order placed, payment completed, bank receipt uploaded, and wallet ledger change that occurred since the backup timestamp will be permanently deleted.
   - Student balances will roll back to historical states, creating severe financial ledger discrepancies.
   - Application-level rollback (Scenario A) must always be used instead.
