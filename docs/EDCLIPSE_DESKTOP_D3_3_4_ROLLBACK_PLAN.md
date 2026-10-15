# EDCLIPSE DESKTOP — PHASE D3.3.4
## OFFICIAL APPLICATION-ONLY ROLLBACK PLAN

**Target Host:** Contabo Cloud VPS  
**Rollback Architecture:** Zero-Database-Disruption Application Image Swap  
**Recovery Time Objective (RTO):** < 10 seconds  
**Recovery Point Objective (RPO):** Zero Transaction Loss (0s)  

---

## 1. APPLICATION-ONLY ROLLBACK PHILOSOPHY

> [!IMPORTANT]
> **MANDATORY POLICY — ZERO DATABASE DISRUPTION ON ROUTINE ROLLBACKS**:
> All database modifications in Phase D3.3.4 (migration `20261014120000_edclipse_7_0_phase_3_1_bunny_video_index`) consist strictly of an additive B-Tree index on `Lecture(bunnyVideoId)`.
> 
> B-Tree indexes are **100% backward-compatible**. Previous Next.js container images run against the indexed database without error.
> 
> **NEVER restore a database snapshot (`pg_restore`, `restore_db.sh`, or `DROP SCHEMA public CASCADE`) to roll back an application release.** Restoring a database snapshot permanently destroys all live student orders, course enrollments, lecture progress, and wallet transactions recorded after the snapshot was created.

---

## 2. STANDARD OPERATIONAL ROLLBACK PROCEDURE (FAST SWAP)

If any application defect, runtime regression, or unexpected behavior is detected after deployment, execute this 3-step rollback:

```bash
# 1. SSH into production host and navigate to deployment root
ssh deploy@edclipse-vps
cd /home/edclipse/Edclipse

# 2. Re-tag the preserved pre-deployment container image as latest
# (Note: PRE_DEPLOY_COMMIT is the short SHA captured during pre-deployment)
docker tag "edclipse-web:rollback-${PRE_DEPLOY_COMMIT}" edclipse-web:latest

# 3. Swap the running web container (takes ~2-5 seconds; leaves PostgreSQL completely untouched)
docker compose -f docker-compose.prod.yml up -d --no-deps web

# 4. Verify restored application health
curl -fsS http://127.0.0.1:3000/api/health
curl -fsS https://edclipse.com/api/health
```

---

## 3. POST-ROLLBACK VERIFICATION CHECKLIST

Verify immediate restoration of all core LMS functionality:

1. **System Health:** `curl -fsS https://edclipse.com/api/health` returns `{"status":"healthy","database":"connected"}`.
2. **Student Authentication:** Visit `https://edclipse.com/login` and verify web login works for student accounts.
3. **Course Catalog & Video Playback:** Verify that enrolled students can load courses and watch video lectures via the Bunny Player without errors.
4. **Admin Console:** Verify that staff can log into `https://edclipse.com/admin`.
5. **Database Integrity:** PostgreSQL data directory remains active and intact with zero transaction rollbacks.

---

## 4. OPTIONAL NON-BLOCKING INDEX REMOVAL

Because `Lecture_bunnyVideoId_idx` is a standard B-Tree index, it does not need to be removed during an application rollback. It will harmlessly speed up video queries.

However, if operators ever wish to remove the index after an application rollback:
```sql
-- Execute via psql on edclipse_prod (zero write locks acquired)
DROP INDEX CONCURRENTLY IF EXISTS "Lecture_bunnyVideoId_idx";
```

---

## 5. DISASTER RECOVERY (RESTRICTED — FOUNDER AUTHORIZATION REQUIRED)

> [!WARNING]
> **RESTRICTED DISASTER RECOVERY — EXPLICIT WRITTEN FOUNDER AUTHORIZATION REQUIRED**:
> Restoring from a historical database backup (`edclipse_pre_d334_*.dump`) is **strictly prohibited** during application rollbacks. It is reserved **exclusively** for catastrophic hardware destruction (e.g. unrecoverable NVMe failure) where the PostgreSQL data volume is physically lost.
>
> If catastrophic storage loss occurs, written Founder authorization is obtained, and data directory cannot be mounted:
> 1. Stop web and proxy ingress (`docker compose -f docker-compose.prod.yml stop web caddy`).
> 2. Restore PostgreSQL dump:
>    ```bash
>    docker exec -i edclipse_postgres pg_restore -U edclipse_admin -d edclipse_prod --clean --if-exists < "/home/edclipse/edclipse-backups/${BACKUP_FILE}"
>    ```
> 3. Perform financial reconciliation with Safepay, NOWPayments, and bank receipts for any transactions completed after the backup timestamp.
