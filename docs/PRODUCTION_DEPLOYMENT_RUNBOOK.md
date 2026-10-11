# EDCLIPSE — PRODUCTION DEPLOYMENT & ROLLBACK RUNBOOK

**Target Infrastructure**: Contabo Cloud VPS (Ubuntu 24.04 LTS, 4 vCPU, 8 GB RAM, NVMe SSD)  
**Orchestration**: Docker Compose v2 (`docker-compose.prod.yml`)  
**Stack**: Caddy 2.8 Reverse Proxy, Next.js 15 Standalone Web Container (`edclipse_web`), PostgreSQL 16 Database Container (`edclipse_postgres`)  
**Release**: Payments 5.3.2 (PR #13)

---

## 1. Pre-Deployment Readiness & Health Checks

Before touching any production containers, verify host and service health on the Contabo VPS:

```bash
# 1. SSH into production host
ssh deploy@edclipse-vps

# 2. Navigate to deployment root
cd /opt/edclipse

# 3. Check disk and memory capacity
df -h /
free -m

# 4. Confirm current container statuses
docker compose -f docker-compose.prod.yml ps

# 5. Check live health endpoint
curl -fsS http://127.0.0.1:3000/api/health || { echo "CRITICAL: Live web container is unhealthy!"; exit 1; }
```

---

## 2. Pre-Deployment Database Backup & Integrity Check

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

> [!IMPORTANT]
> **Data Preservation Invariant**: In a live commercial platform, never restore an old database snapshot over live financial transactions unless experiencing unrecoverable data corruption. Live orders, wallet transactions, and payment attempts created between the backup and the incident would be permanently wiped out.

---

## 3. Environment Variable Validation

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

## 4. Production Deployment Procedure

### Step 1: Fast-Forward Repository to Approved Commit
```bash
git fetch origin
git checkout main
git pull --ff-only origin main

# Confirm SHA matches PR #13 approved merge commit
git rev-parse HEAD
```

### Step 2: Build the Next.js Production Docker Image
Building the image before applying migrations ensures that the build is completely successful without causing downtime:
```bash
docker compose -f docker-compose.prod.yml build web
```

### Step 3: Apply Prisma Database Migrations
Run `prisma migrate deploy` using an ephemeral container attached to the production database:
```bash
docker compose -f docker-compose.prod.yml run --rm web npx prisma migrate deploy
```

#### Migration Operational Impact Analysis:
- Migration: `20261011120000_payments_5_3_2_fx_controls_and_audit`
- Changes:
  - 5 columns added to `SiteSetting` (`fxAutoProviderEnabled`, `fxAutoProviderUrl`, `fxManualOverridePKR`, `fxManualOverrideINR`, `fxQuoteDurationMinutes`) with default values.
  - 1 new table created: `FxRateHistory` with 2 non-unique B-tree indices.
- **Locking & Downtime**: In PostgreSQL 16, `ALTER TABLE ... ADD COLUMN ... DEFAULT ...` executes in constant time ($O(1)$) by updating catalog metadata without rewriting the table. It acquires a brief `ACCESS EXCLUSIVE` lock for under 5 milliseconds. The migration causes **zero table rewrite downtime**.

### Step 4: Gracefully Replace the Application Container
Replace the web container without terminating PostgreSQL or Caddy:
```bash
docker compose -f docker-compose.prod.yml up -d --no-deps web
```

Docker Compose starts the new container, verifies the `wget http://127.0.0.1:3000/api/health` healthcheck, and replaces the running instance. Caddy continues serving HTTP/HTTPS traffic.

---

## 5. Post-Deployment Verification

Execute these verification checks immediately after deployment:

```bash
# 1. Check container health status
docker compose -f docker-compose.prod.yml ps

# 2. Verify API health
curl -fsS https://edclipse.com/api/health

# 3. Check real-time application logs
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

## 6. Rollback Procedure

If severe issues occur in the application layer post-deployment:

### Scenario A: Application-Level Rollback (Recommended)
Since migration `20261011120000_payments_5_3_2_fx_controls_and_audit` is strictly additive with safe defaults, **the previous application release can run against the updated database schema without errors**.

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

*Do not drop columns or reverse migrations while the application is processing traffic.*

### Scenario B: Catastrophic Database Disaster Recovery
Only to be executed in the event of hardware corruption or catastrophic data loss:
```bash
# CAUTION: Will replace current database with backup file!
docker compose -f docker-compose.prod.yml exec -T db /usr/local/bin/restore_db.sh /var/backups/edclipse_db/<chosen_backup>.sql.gz
```
