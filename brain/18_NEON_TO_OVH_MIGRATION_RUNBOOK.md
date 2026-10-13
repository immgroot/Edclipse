# Contabo Cloud VPS PostgreSQL 16 Container Migration & Backup Runbook — EDCLIPSE

> [!NOTE]
> This runbook documents the containerized PostgreSQL 16 architecture on the **Contabo Cloud VPS** (`docker-compose.prod.yml`), backup verification procedures, online index pre-building, and strict separation between Application-Only Rollbacks and Restricted Catastrophic Disaster Recovery.

**Production Infrastructure**: Contabo Cloud VPS (Ubuntu 24.04 LTS, 4 vCPU, 8 GB RAM, NVMe SSD)  
**Database Engine**: PostgreSQL 16 (`postgres:16-alpine` / container `edclipse_postgres`)  
**Storage Volume**: Persistent NVMe Docker volume (`/var/lib/postgresql/data`)  
**Reverse Proxy & Web**: Caddy 2.8 (`edclipse_caddy`) + Next.js 15 Standalone (`edclipse_web`)  
**Video Delivery**: Bunny Stream CDN

---

## 1. Pre-Deployment Backup & Rollback Image Tagging

Before any schema migration or container release:

1. **Tag Current Web Image for Instant Application-Only Rollback**:
   ```bash
   cd /home/edclipse/Edclipse
   CURRENT_COMMIT=$(git rev-parse --short HEAD)
   docker tag edclipse-web:latest "edclipse-web:rollback-${CURRENT_COMMIT}"
   ```
2. **Create Verified Custom-Format Database Backup**:
   ```bash
   mkdir -p /home/edclipse/edclipse-backups
   BACKUP_FILE="/home/edclipse/edclipse-backups/edclipse_pre_deploy_$(date +%Y%m%d_%H%M%S).dump"
   docker exec edclipse_postgres pg_dump -U edclipse_admin -d edclipse_prod -Fc > "${BACKUP_FILE}"
   ```
3. **Verify Backup Archive Integrity**:
   ```bash
   ls -lh "${BACKUP_FILE}"
   docker exec -i edclipse_postgres pg_restore --list < "${BACKUP_FILE}" | head -n 25
   ```

---

## 2. Safe Additive Schema Migrations & Online Index Creation

1. **Lock-Timeout Protection**:
   All DDL migrations must enforce `SET lock_timeout = '5s';` so that `ALTER TABLE` or `CREATE INDEX` statements never stall behind long-running queries or block PostgreSQL's lock queue.
2. **Online Index Pre-Creation (`CREATE INDEX CONCURRENTLY IF NOT EXISTS`)**:
   For index migrations on growing tables (`20261013120000_edclipse_7_0_phase_2_performance_indexes`), build indexes online outside a transaction block before invoking `prisma migrate deploy`:
   ```bash
   sed 's/CREATE INDEX IF NOT EXISTS/CREATE INDEX CONCURRENTLY IF NOT EXISTS/g' \
     prisma/migrations/20261013120000_edclipse_7_0_phase_2_performance_indexes/migration.sql \
     | grep -v "lock_timeout" \
     | docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod
   ```
3. **Record Migration via Prisma**:
   ```bash
   docker compose -f docker-compose.prod.yml run --rm migrate npx prisma migrate deploy
   ```

---

## 3. Routine Application-Only Rollback vs. Catastrophic Disaster Recovery

> [!CAUTION]
> **NEVER RESTORE A DATABASE BACKUP FOR ROUTINE APPLICATION ROLLBACKS**:
> Executing `restore_db.sh`, `pg_restore --clean`, or `DROP SCHEMA public CASCADE` to roll back an application release will **permanently destroy** all live orders, verified payments, wallet top-ups, ledger transactions, enrollments, and student progress created after the backup timestamp.

### A. Routine Application-Only Rollback (Standard Procedure)
```bash
docker tag "edclipse-web:rollback-${CURRENT_COMMIT}" edclipse-web:latest
docker compose -f docker-compose.prod.yml up -d --no-deps web
curl -fsS http://127.0.0.1:3000/api/health
```

### B. Catastrophic Hardware / Storage Disaster Recovery (Restricted — Founder Authorization Required)
Reserved strictly for unrecoverable NVMe storage loss or cluster corruption with explicit written Founder authorization:
1. Stop `edclipse_caddy` and `edclipse_web`.
2. Preserve forensic copy of `/var/lib/postgresql/data`.
3. Restore verified backup archive (`pg_restore -U edclipse_admin -d edclipse_prod --clean --if-exists < "${BACKUP_FILE}"`).
4. Reconcile all external payment gateway webhooks (Safepay, NOWPayments, manual bank receipts) processed after the backup timestamp before reopening public traffic.
