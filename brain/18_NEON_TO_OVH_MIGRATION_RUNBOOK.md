# Neon to OVH VPS-2 Database Migration Runbook — EDCLIPSE
> [!NOTE] HISTORICAL / SUPERSEDED RUNBOOK
> This runbook is a historical document from an earlier infrastructure evaluation.
> Current Edclipse production architecture is deployed on a **Contabo VPS** (Docker, Docker Compose, PostgreSQL in Docker, Caddy reverse proxy, Next.js web container) with **Bunny Stream** video delivery.

**Target Server**: OVHcloud VPS-2 (Germany/Limburg, 4 vCores, 8 GB RAM, 75 GB NVMe, Ubuntu 24.04 LTS) [Historical]
**Source Database**: Neon Serverless PostgreSQL [Historical]
**Destination Database**: Self-Hosted PostgreSQL 16 (Docker persistent volume on NVMe SSD)
**Execution Status**: HISTORICAL / ARCHIVED. Current production runs on Contabo VPS + Docker + PostgreSQL + Bunny Stream.

---

## 1. Pre-Migration Planning & Maintenance Window

1. **Schedule Maintenance Window**:
   - Select a low-traffic window (e.g. 02:00–04:00 UTC).
   - Announce planned 30-minute maintenance to students via site banner or Discord.
2. **Read-Only Maintenance State**:
   - Temporarily disable new purchases, wallet top-ups, and enrollments by setting `MAINTENANCE_MODE=true` on Vercel.
   - Flush active queues and verify no pending financial transactions are in-flight.

---

## 2. Neon Database Export (Source Backup)

1. **Obtain Direct (Non-Pooled) Neon Connection String**:
   - Access Neon Console -> Project Dashboard -> Connection Details.
   - Select **Direct Connection** (port 5432, not connection-pooled port 6543) to prevent timeouts during large sequential dumps.
2. **Run Source Plain SQL Gzipped Dump**:
   ```bash
   pg_dump \
     -d "postgres://[USER]:[PASSWORD]@[NEON_HOST]/neondb?sslmode=require" \
     -F p \
     --clean \
     --if-exists \
     --no-owner \
     --no-privileges \
     | gzip -9 > "edclipse_neon_snapshot_$(date +%Y%m%d_%H%M%S).sql.gz"
   ```
3. **Verify Dump Integrity & Checksums**:
   ```bash
   gzip -t edclipse_neon_snapshot_*.sql.gz
   sha256sum edclipse_neon_snapshot_*.sql.gz > checksum.txt
   ls -lh edclipse_neon_snapshot_*.sql.gz
   ```

---

## 3. Target PostgreSQL Setup on OVH VPS

1. **Launch PostgreSQL 16 Container with Persistent Storage & Conservative Resources**:
   - Initial safe parameters configured in `docker-compose.prod.yml`:
     - `shared_buffers = 512MB`
     - `work_mem = 4MB`
     - `maintenance_work_mem = 128MB`
     - `effective_cache_size = 1536MB`
     - `max_connections = 60`
     - `wal_buffers = 16MB`
   ```bash
   docker compose -f docker-compose.prod.yml up -d db
   ```
2. **Verify Database Health & Connectivity**:
   ```bash
   docker compose -f docker-compose.prod.yml exec db pg_isready -U edclipse_admin -d edclipse_prod
   ```

---

## 4. Database Restore & Import

1. **Transfer Snapshot to VPS**:
   ```bash
   scp edclipse_neon_snapshot_*.sql.gz user@vps_ip:/var/backups/edclipse_db/
   ```
2. **Execute Safe Restore Tool**:
   - The script performs automated `gzip -t` verification, checks the SQL header, prints target host details, and requires typing `RESTORE-DATABASE-OVERWRITE`.
   ```bash
   ./scripts/restore_db.sh /var/backups/edclipse_db/edclipse_neon_snapshot_[TIMESTAMP].sql.gz
   ```

---

## 5. Prisma Schema & Migration Verification

1. **Run Prisma Migration Status against VPS Database**:
   ```bash
   npx prisma migrate status --schema=./prisma/schema.prisma
   ```
2. **Confirm Schema Synchronization**:
   Ensure `prisma migrate status` reports "Database schema is up to date".

---

## 6. Table Row Count Sanity Checks

Execute a SQL comparison query between Neon and OVH PostgreSQL:

```sql
SELECT 'Course' AS tbl, count(*) FROM "Course"
UNION ALL SELECT 'Section', count(*) FROM "Section"
UNION ALL SELECT 'Lecture', count(*) FROM "Lecture"
UNION ALL SELECT 'User', count(*) FROM "User"
UNION ALL SELECT 'Progress', count(*) FROM "Progress"
UNION ALL SELECT 'Enrollment', count(*) FROM "Enrollment"
UNION ALL SELECT 'Payment', count(*) FROM "Payment"
UNION ALL SELECT 'WalletTransaction', count(*) FROM "WalletTransaction"
UNION ALL SELECT 'SubscriptionPeriod', count(*) FROM "SubscriptionPeriod"
UNION ALL SELECT 'UserSession', count(*) FROM "UserSession"
UNION ALL SELECT 'AuditLog', count(*) FROM "AuditLog";
```

**Required Sanity Baselines**:
- `Lecture`: Exactly **142** records (zero lost lectures).
- `Course`: Exactly **1** record.
- `User`: Matches source count (at least 3 records).
- All table counts must match Neon counts 1:1.

---

## 7. Deep Financial & Entitlement Data Verification

Row counts alone are insufficient for financial data. Perform invariant consistency checks:

```sql
-- 1. Total User Wallet Balances
SELECT sum("walletBalanceMinor") AS total_wallet_balance_cents FROM "User";

-- 2. Ledger Transaction Volume & Minor Unit Sums by Type
SELECT "type", count(*) AS count, sum("amountMinor") AS total_cents 
FROM "WalletTransaction" 
GROUP BY "type";

-- 3. Invariant: Ledger Reconciliation
-- Sum(PAYMENT_CREDIT + REWARD_CREDIT + ADMIN_ADJUSTMENT_CREDIT) - Sum(PURCHASE_DEBIT + ADMIN_ADJUSTMENT_DEBIT)
-- Must reconcile with total_wallet_balance_cents across all users.

-- 4. Payment Statuses & Totals
SELECT "purpose", "status", count(*), sum("amountMinor") 
FROM "Payment" 
GROUP BY "purpose", "status";

-- 5. Active Subscriptions & Allowances
SELECT count(*) AS active_subscriptions 
FROM "SubscriptionPeriod" 
WHERE "status" = 'ACTIVE';

SELECT "membershipType", count(*) 
FROM "User" 
GROUP BY "membershipType";

-- 6. Course Entitlements
SELECT count(*) AS total_enrollments FROM "Enrollment";
SELECT count(*) AS active_trials FROM "User" WHERE "trialUsed" = true;
```

---

## 8. Test Application Container Against VPS Database

1. **Start Next.js Web Container against VPS Database**:
   ```bash
   docker compose -f docker-compose.prod.yml up -d web
   ```
2. **Verify Safe Health Endpoint**:
   ```bash
   curl -s http://127.0.0.1:3000/api/health
   # Must return HTTP 200 OK: {"status": "healthy", "timestamp": "...", "database": "connected"}
   ```
3. **Smoke Test Core Functionality**:
   - Log in as student.
   - Load course lecture.
   - Verify watermark renders `EDCLIPSE@username` (no decoration, no email).
   - Verify Google Drive player plays with native CC and timeline unblocked.
   - Verify player selector outside video works properly.
   - Verify student wallet balance and transaction ledger match exactly.

---

## 9. Switchover & Production Routing

1. **Update Production Environment**:
   - Ensure `.env.production` has strong random `SESSION_SECRET`, database credentials, Resend keys, and empty Bunny credentials (until purchased).
2. **Start Full Docker Compose Stack**:
   ```bash
   docker compose -f docker-compose.prod.yml up -d
   ```
3. **Cloudflare DNS Cutover**:
   - Lower Cloudflare DNS TTL to 120 seconds ahead of cutover.
   - Point `edclipse.com` A record to the OVH VPS-2 public IPv4.
   - Point `edclipse.com` AAAA record to VPS IPv6 (if configured).
   - Ensure Cloudflare Proxy (orange cloud) is enabled for DDoS mitigation.
4. **Caddy Reverse Proxy & SSL Validation**:
   - Access `https://edclipse.com`.
   - Verify Caddy automatically provisions TLS certificate and proxies to `web:3000`.
5. **Lift Maintenance Mode**:
   - Remove maintenance restriction; platform is live on VPS.

---

## 10. Automated Backups & Off-Server Strategy

1. **Local Automated Backups**:
   - Run `scripts/backup_db.sh` via nightly cron on VPS (`0 3 * * *`).
   - Retains 14 days of gzipped plain SQL backups in `/var/backups/edclipse_db/`.
2. **Off-Server Backup Requirement (Mandatory for Production)**:
   - Storing backups solely on the VPS creates a single point of failure if the NVMe drive or VPS instance fails.
   - Configure encrypted synchronization to off-site object storage (e.g. Bunny Storage, Cloudflare R2, or Backblaze B2) using `rclone` or AWS CLI.

---

## 11. Comprehensive Rollback Strategy: Dual Windows

A safe rollback strategy must recognize whether data divergence has occurred.

### WINDOW A: BEFORE VPS ACCEPTS NEW WRITES (Pre-Cutover / Initial Cutover Abort)
- **Applies When**: Discrepancy discovered during pre-flight checks, row count mismatches, health endpoint failure, or application boot errors before public DNS cutover.
- **Data State**: Neon database is 100% authoritative; zero writes occurred on VPS.
- **Rollback Procedure**:
  1. Abort VPS deployment (`docker compose -f docker-compose.prod.yml down`).
  2. If DNS had already been switched, immediately revert Cloudflare A/AAAA records back to Vercel (`cname.vercel-dns.com`).
  3. Ensure Vercel `DATABASE_URL` continues pointing to Neon.
  4. Disable maintenance mode on Vercel.
  5. Service is restored within ~120 seconds with **zero data divergence or data loss**.

### WINDOW B: AFTER VPS ACCEPTS NEW WRITES (Post-Cutover Live Incident)
- **Applies When**: VPS was live and students/admins performed actions (wallet top-ups, payments, enrollments, course progress, bookmarks, notes, registrations) before an incident occurred.
- **Critical Risk**: Reverting DNS back to the old Neon snapshot alone **WILL SILENTLY DESTROY all writes made on the VPS**.
- **Conceptual Safe Rollback & Reconciliation Procedure**:
  1. **Activate Strict Maintenance Mode**: Immediately route all incoming traffic to a maintenance screen on Cloudflare or Caddy to halt all new writes.
  2. **Stop Application Writes**: Stop the Next.js container (`docker compose stop web`) to ensure zero concurrent transactions.
  3. **Snapshot Current VPS State**: Create an immediate emergency backup of the VPS database:
     ```bash
     ./scripts/backup_db.sh
     ```
  4. **Determine Write Divergence**: Identify the cutover timestamp ($T_{\text{cutover}}$). Isolate all records created or modified after $T_{\text{cutover}}$:
     - `WalletTransaction` (credits, debits)
     - `Payment` (verified top-ups, subscriptions)
     - `SubscriptionPeriod` (new or renewed periods)
     - `Enrollment` (new course access)
     - `Progress` (lecture completions, timestamps)
     - `Note` & `Bookmark` (student notes/bookmarks)
     - `User` (balance changes, new registrations, password updates)
     - `UserSession` (revocations, logins)
  5. **Backport / Synchronize Delta to Neon**:
     - Dump the delta tables from VPS PostgreSQL using `pg_dump` with `--data-only` and timestamp filters, or execute an authoritative reconciliation script.
     - Restore delta records into Neon PostgreSQL.
  6. **Reconcile Financial Consistency on Neon**:
     - Verify `sum("walletBalanceMinor")` matches total ledger transactions.
     - Verify all verified payments have corresponding ledger entries.
     - Verify no orphaned subscription periods or enrollments exist.
  7. **Verify Course Content Integrity**:
     - Confirm all 142 lectures remain present and intact.
  8. **Redirect Traffic to Neon / Vercel**:
     - Point Cloudflare DNS back to Vercel.
     - Verify Vercel connects cleanly to Neon.
  9. **Post-Rollback Health & Audit**:
     - Query `/api/health`.
     - Notify any students who had transactions in-flight during the maintenance window.
