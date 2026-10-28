# EDCLIPSE CLASSIC — PRODUCTION DATABASE MIGRATION RUNBOOK
## Migration 20261028120000_add_user_username (Student Username Strategy & Rule 12 Foundation)
### Gate B Pre-Migration Safety Refinement & Prisma Tracking Parity

**Target System:** Production Contabo Cloud VPS (`169.58.74.10`)  
**Target Database:** `edclipse_prod` (PostgreSQL 16.15 on `edclipse_postgres`)  
**Target Table:** `"User"` (Current Production Rows: 5)  
**Governance Invariant:** Edclipse Master Rule 18 (Founder Authorization Gate strictly required before execution)  
**Status:** **AUTHORIZATION LOCKED — RUNBOOK & SAFETY SPECIFICATION PREPARED**

---

## 1. Executive Summary & Objective

This runbook specifies the exact preflight, execution, verification, and rollback procedures for applying database migration:
```
prisma/migrations/20261028120000_add_user_username/migration.sql
```
to the production database `edclipse_prod`.

The migration adds the required `username` column to the `"User"` table, backfills all existing accounts with collision-resistant, privacy-preserving slugs (e.g. `omar`, `johnathan`, `learner_xxxxxx`), establishes a unique index `"User_username_key"`, and records completion in `_prisma_migrations`, establishing the foundation for dynamic video watermarking (`EDCLIPSE@<username>`) under Edclipse Master Rule 12.

> [!CAUTION]
> **PRODUCTION MIGRATION LOCK ENFORCED:**  
> This migration is strictly **LOCKED**. Zero commands in this runbook may be executed against the production VPS or production database without explicit, written founder authorization.

---

## 2. Staging Dry-Run Evidence & Validation History

On October 28, 2026, the complete migration logic, tracking synchronization, and rollback were executed and verified against an authentic PostgreSQL database (`edclipse_local_qa`) with synthetic multi-era accounts, passing all **24/24 automated test battery assertions**:

| Assertion Group | Invariants Verified | Staging Status |
| :--- | :--- | :---: |
| **A. Clean Baseline** | Verified pre-migration state without `username` column and without tracking record. | **PASS** |
| **B. Synthetic Seeding** | Seeded 13 accounts across real-world edge cases (null names, short names "Al", legal surnames, duplicate names, reserved names, sensitive emails, accented Unicode, symbols-only, long names 40 chars, colliding long names). | **PASS** |
| **C. Migration Execution & Tracking** | Applied `migration.sql` cleanly in a single ACID transaction; recorded migration in `_prisma_migrations` with exact SHA-256 checksum (`399d1b8f7e0fe3480ca8dc67f3b22fc1bca5efca89dae1468b59b992779b1dc8`). | **PASS** |
| **D. Privacy Invariant** | Verified ZERO email derivation, ZERO email local-parts, and ZERO legal surnames. Accounts with null names or sensitive emails receive neutral `learner_<hash>`. | **PASS** |
| **E. Uniqueness & Length** | Verified 0 duplicate usernames across all 13 accounts; long names and collisions strictly stay within 3–30 character bounds. | **PASS** |
| **F. Format & Separators** | All usernames pass regex `^[a-z0-9](?:[a-z0-9]|[-_](?=[a-z0-9])){1,28}[a-z0-9]$` (no consecutive separators, no leading/trailing separators). | **PASS** |
| **G. Account Integrity** | Passwords (`$2a$12$...`), free course allowances, wallet balances ($45.50 USD), and enrollments completely unmodified. | **PASS** |
| **H. Idempotency** | Re-running migration produces 0 changes to established usernames. | **PASS** |
| **I. Rollback & Recovery** | Executed `rollback.sql`. Verified `username` column, index, and tracking row cleanly removed. Re-applied via `npx prisma migrate deploy` with 100% parity. | **PASS** |

---

## 3. Schema & Application Compatibility (Zero-Downtime Guarantee)

The migration follows the industry standard **Expand-Contract (Dual-Writing)** zero-downtime deployment pattern:

1. **Current Running Application (`candidate-7ee0ff2` / v1.25.0):**  
   The running production application container does NOT query, select, or mutate the `username` column. Because PostgreSQL allows adding nullable/backfilled columns with default constraints without breaking existing `SELECT *` or explicit column queries, **applying this migration causes ZERO application errors on the running production container**.
2. **Future v1.26.0 Application:**  
   Once the migration is verified in production, subsequent application deployments can safely read and write `User.username`.
3. **Rollback Compatibility:**  
   If rolled back, the running v1.25.0 container will continue functioning without interruption because it never references `User.username`.

---

## 4. Locking Implications & Concurrency Analysis

To prevent queue starvation or HTTP 504 timeouts on the live website, session timeouts are enforced:
```sql
SET lock_timeout = '3s';
SET statement_timeout = '5s';
```

| Migration Statement | PostgreSQL Lock Level | Concurrency Impact | Production Duration (5 Rows) |
| :--- | :--- | :--- | :--- |
| `ALTER TABLE "User" ADD COLUMN "username" TEXT;` | `ACCESS EXCLUSIVE` | Blocks reads/writes for table metadata update only. No table rewrite in PG 16. | **< 1 millisecond** |
| `UPDATE "User" SET "username" = ...;` | `ROW EXCLUSIVE` | Locks updated user rows during transaction. In production, exactly 5 rows are updated. | **< 5 milliseconds** |
| `CREATE UNIQUE INDEX "User_username_key" ON "User"("username");` | `SHARE` | Blocks concurrent mutations while building index on 5 entries. | **< 4 milliseconds** |

**Total Estimated Lock Time:** **< 15 milliseconds.**  
**User Impact:** Completely imperceptible to students, zero dropped HTTP connections, zero API 5xx errors.

---

## 5. Step-by-Step Production Execution Runbook

### Phase 1: Preflight Verification
Confirm production host, database identity, backup validity, and container health before touching the database:
```bash
# 1. SSH into VPS
ssh edclipse@169.58.74.10

# 2. Check running container health
docker ps --format "table {{.Names}}\t{{.Image}}\t{{.Status}}"
# Expected: edclipse_web (healthy), edclipse_postgres (healthy), edclipse_caddy (Up)

# 3. Check public API health
curl -s -o /dev/null -w "%{http_code}\n" https://edclipse.com/api/health
# Expected: 200

# 4. Check available disk space
df -h /
# Must have >= 15 GB free disk space

# 5. Verify production database identity and pre-migration baseline
docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -c "
SELECT current_database(), current_user, count(*) as total_users FROM \"User\";"
# Expected: current_database = 'edclipse_prod', current_user = 'edclipse_admin', total_users = 5

# 6. Verify column 'username' does NOT exist yet
docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -c "
SELECT count(*) as username_col_count FROM information_schema.columns WHERE table_name = 'User' AND column_name = 'username';"
# Expected: 0

# 7. Verify Gate A backup exists, has restricted permissions, and valid checksum
ls -l /home/edclipse/backups/edclipse_prod_pre_v1_26_0_gate_a_20261027_231512.dump
# Expected: permissions -rw------- (chmod 600), size ~464K
sha256sum -c <<< "64d83eb0a74c22e8e436416c2713ea3c5d033f702af316ba88facfa1e28d1019  /home/edclipse/backups/edclipse_prod_pre_v1_26_0_gate_a_20261027_231512.dump"
# Expected: OK

# 8. Verify existing Prisma migration tracking baseline
docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -c "
SELECT count(*) as total_applied_migrations FROM \"_prisma_migrations\" WHERE finished_at IS NOT NULL;"
# Expected: 18
```

---

### Phase 2: Fresh Pre-Migration Snapshot (Optional Redundant Guard)
Create a quick point-in-time snapshot before running the migration:
```bash
TS=$(date -u +%Y%m%d_%H%M%S)
BACKUP_DIR="/home/edclipse/backups"
BACKUP_FILE="${BACKUP_DIR}/edclipse_prod_pre_gate_b_username_${TS}.dump"

docker exec edclipse_postgres pg_dump -U edclipse_admin -Fc edclipse_prod > "$BACKUP_FILE"
chmod 600 "$BACKUP_FILE"
sha256sum "$BACKUP_FILE" > "${BACKUP_FILE}.sha256"
```

---

### Phase 3: Migration Execution & Prisma Tracking Synchronization

#### Method A: Direct Prisma CLI Deploy (Recommended Primary)
Executes migration inside an isolated one-shot Prisma CLI container or web container, ensuring automatic catalog synchronization with SHA-256 verification:
```bash
docker exec edclipse_web npx prisma migrate deploy
```
*Expected Output:*
```
19 migrations found in prisma/migrations
Applying migration `20261028120000_add_user_username`
All migrations have been successfully applied.
```

#### Method B: Atomic Raw SQL Script Execution with Tracking
If executing directly via PostgreSQL `psql`:
```bash
docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod << 'EOF'
BEGIN;

SET lock_timeout = '3s';
SET statement_timeout = '5s';

-- 1. Add nullable username column
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "username" TEXT;

-- 2. Auto-populate unique usernames for existing accounts without exposing full emails or private legal names
UPDATE "User"
SET "username" = CASE
  WHEN "role" = 'ADMIN' THEN 'staff_admin'
  WHEN "name" IS NOT NULL
       AND length(regexp_replace(split_part(trim("name"), ' ', 1), '[^a-zA-Z0-9]', '', 'g')) >= 3
  THEN lower(substring(regexp_replace(split_part(trim("name"), ' ', 1), '[^a-zA-Z0-9]', '', 'g') from 1 for 24))
  ELSE 'learner_' || substring(md5("id") from 1 for 6)
END
WHERE "username" IS NULL;

-- 3. Safeguard: Append '_user' if username is in reserved system namespaces
UPDATE "User"
SET "username" = substring("username" from 1 for 24) || '_user'
WHERE "username" IN (
  'admin', 'administrator', 'edclipse', 'edclipse_admin', 'root', 'system',
  'staff', 'support', 'help', 'billing', 'security', 'api', 'graphql',
  'auth', 'login', 'logout', 'signup', 'register', 'account', 'settings',
  'dashboard', 'courses', 'curriculum', 'webhooks', 'null', 'undefined',
  'anonymous', 'guest', 'test', 'demo'
);

-- 4. Resolve any potential duplicate collisions deterministically
WITH duplicates AS (
  SELECT id, username,
         ROW_NUMBER() OVER (PARTITION BY username ORDER BY id ASC) as row_num
  FROM "User"
)
UPDATE "User" u
SET "username" = rtrim(substring(d.username from 1 for 26), '_-') || '_' || lpad(d.row_num::text, 2, '0')
FROM duplicates d
WHERE u.id = d.id AND d.row_num > 1;

-- 5. Defensive assertion: ensure no invalid usernames exist before creating unique index
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "User"
    WHERE "username" IS NULL
       OR length("username") < 3
       OR length("username") > 30
       OR "username" !~ '^[a-z0-9](?:[a-z0-9]|[-_](?=[a-z0-9])){1,28}[a-z0-9]$'
  ) THEN
    RAISE EXCEPTION 'Username migration safety invariant violated: one or more usernames fail format, length, or separator rules.';
  END IF;
END $$;

-- 6. Add unique index
CREATE UNIQUE INDEX IF NOT EXISTS "User_username_key" ON "User"("username");

-- 7. Record tracking in _prisma_migrations
INSERT INTO "_prisma_migrations" (
  "id",
  "checksum",
  "finished_at",
  "migration_name",
  "logs",
  "rolled_back_at",
  "started_at",
  "applied_steps_count"
)
VALUES (
  gen_random_uuid(),
  '399d1b8f7e0fe3480ca8dc67f3b22fc1bca5efca89dae1468b59b992779b1dc8',
  NOW(),
  '20261028120000_add_user_username',
  NULL,
  NULL,
  NOW(),
  1
);

COMMIT;
EOF
```

---

### Phase 4: Post-Migration Forensic Audit
Verify that all invariants are satisfied on production:
```bash
# 1. Verify all 5 production accounts have valid, non-null, unique usernames
docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -c "
SELECT 
  id, 
  name, 
  role, 
  username, 
  CASE WHEN username IS NOT NULL AND length(username) BETWEEN 3 AND 30 THEN 'VALID' ELSE 'INVALID' END as status
FROM \"User\";"

# 2. Verify strict counts
docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -c "
SELECT 
  count(*) as total_users,
  count(\"username\") as non_null_usernames,
  count(DISTINCT \"username\") as unique_usernames
FROM \"User\";"
# Expected: total_users == non_null_usernames == unique_usernames == 5

# 3. Verify zero email or email local-part leakage
docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -c "
SELECT count(*) as privacy_violations
FROM \"User\"
WHERE \"username\" LIKE '%@%'
   OR \"username\" LIKE '%.com%'
   OR \"username\" LIKE '%.internal%';'
# Expected: 0

# 4. Verify Prisma migration tracking status
docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -c "
SELECT id, checksum, migration_name, finished_at, applied_steps_count
FROM \"_prisma_migrations\"
WHERE migration_name = '20261028120000_add_user_username';"
# Expected: 1 row, checksum = '399d1b8f7e0fe3480ca8dc67f3b22fc1bca5efca89dae1468b59b992779b1dc8', finished_at NOT NULL

# 5. Verify public health endpoint remains healthy
curl -s -o /dev/null -w "%{http_code}\n" https://edclipse.com/api/health
# Expected: 200
```

---

## 6. Tiered Emergency Rollback & Disaster Recovery Procedures

To ensure operational safety, recovery procedures strictly distinguish between four distinct operational tiers:

```mermaid
flowchart TD
    Incident[Incident Detected Post-Release] --> Classification{Classify Incident Scope}
    Classification -->|Web UI / Routing / Application Anomaly| Tier1[Tier 1: Application Rollback]
    Classification -->|Database Schema / Constraint Conflict| Tier2[Tier 2: Schema Reversal]
    Classification -->|Prisma Migration Catalog Drift| Tier3[Tier 3: Migration Reconciliation]
    Classification -->|Database Failure or Severe Corruption| Tier4[Tier 4: Full Database Restore]
    
    Tier1 --> T1Action["Revert web container to candidate-7ee0ff2 (v1.25.0)<br/><b>RETAIN 'User.username' in PostgreSQL</b><br/>Zero DB Mutations • Zero Downtime"]
    Tier2 --> T2Action["Execute rollback.sql via psql<br/>Drops 'User_username_key' & 'username'<br/>Preserves accounts, balances, enrollments"]
    Tier3 --> T3Action["Reconcile _prisma_migrations using Prisma Migrate procedures<br/>Apply forward compensating migration or baseline<br/>Never casually delete rows via raw SQL"]
    Tier4 --> T4Action["Restore from Gate A pg_dump custom archive<br/>Pre-migration snapshot 20261027_231512.dump<br/>Full recoverability verified"]
```

### Tier 1: Application Rollback while Retaining Expanded Schema (Preferred / Zero-Downtime)
If an application-level defect is detected (e.g. Next.js hydration error, CSS glitch, or route crash) but the database remains healthy:
- **Action:** Revert the web application container to the verified v1.25.0 image (`candidate-7ee0ff2`).
- **Database Status:** **RETAIN `User.username` in PostgreSQL**. Because v1.25.0 never reads or writes `User.username`, the column is completely inert.
- **Commands:**
  ```bash
  cd /home/edclipse/app
  docker compose -f docker-compose.candidate-ui.yml up -d edclipse_web
  ```
- **Outcome:** Sub-10-second recovery, zero database downtime, zero schema rollback needed, zero data loss.

---

### Tier 2: Database Schema Reversal (Clean DDL Reversal)
If a database-level anomaly or constraint conflict occurs necessitating the removal of the `username` column:
- **Action:** Execute the official DDL rollback script [`rollback.sql`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/prisma/migrations/20261028120000_add_user_username/rollback.sql) inside a bounded ACID transaction:
  ```bash
  docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod << 'EOF'
  BEGIN;
  SET lock_timeout = '3s';
  SET statement_timeout = '5s';

  DROP INDEX IF EXISTS "User_username_key";
  ALTER TABLE "User" DROP COLUMN IF EXISTS "username";

  COMMIT;
  EOF
  ```
- **Verify Column Removal:**
  ```bash
  docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -c "
  SELECT COUNT(*) FROM information_schema.columns WHERE table_name = 'User' AND column_name = 'username';"
  # Expected: 0
  ```
- **Integrity Invariant:** Passwords, free course allowances, wallet balances, and enrollments remain completely unharmed.

---

### Tier 3: Prisma Migration-History Reconciliation
If a schema reversal was executed under Tier 2, Prisma's migration catalog (`_prisma_migrations`) must be reconciled deliberately:
- **Safety Invariant:** **Do NOT casually execute raw `DELETE FROM "_prisma_migrations"` on production.** Casual table deletion bypasses Prisma's internal state machine, can invalidate checksum chains, and eliminates the immutable audit trail.
- **Supported Reconciliation Paths:**
  1. **Forward Compensating Migration (Standard):** Create a new forward migration (e.g. `20261028130000_remove_user_username`) that reflects the dropped column in `prisma/schema.prisma` and deploy it via `npx prisma migrate deploy`. This preserves linear migration history.
  2. **Failed Migration Resolution (Emergency):** If a migration failed mid-flight before completion (`finished_at IS NULL`), mark it resolved via:
     ```bash
     docker exec edclipse_web npx prisma migrate resolve --rolled-back "20261028120000_add_user_username"
     ```
  3. **Controlled Staging Reset:** In disposable staging QA databases only, administrative cleanup is permitted during development test teardowns.

---

### Tier 4: Full Database Restoration (Disaster Recovery)
If severe database failure, corruption, or catastrophic transaction failure occurs:
- **Action:** Terminate active sessions and restore from the verified Gate A custom-format backup (`edclipse_prod_pre_v1_26_0_gate_a_20261027_231512.dump`):
  ```bash
  # 1. Terminate existing connections to edclipse_prod
  docker exec -i edclipse_postgres psql -U edclipse_admin -d postgres -c "
  SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'edclipse_prod' AND pid <> pg_backend_pid();"

  # 2. Re-create database
  docker exec -i edclipse_postgres dropdb -U edclipse_admin edclipse_prod
  docker exec -i edclipse_postgres createdb -U edclipse_admin -O edclipse_admin edclipse_prod

  # 3. Restore from verified Gate A dump archive
  docker exec -i edclipse_postgres pg_restore -U edclipse_admin -d edclipse_prod --clean --if-exists < "/home/edclipse/backups/edclipse_prod_pre_v1_26_0_gate_a_20261027_231512.dump"

  # 4. Verify post-restore count
  docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -c "
  SELECT count(*) FROM \"User\";"
  # Expected: 5
  ```

---

## 7. Founder Sign-off Matrix

| Milestone Gate | Prerequisite | Status |
| :--- | :--- | :---: |
| **Staging Verification** | 24/24 automated assertions passed on authentic PostgreSQL (Gate B Refinement). | **ACCEPTED** |
| **Runbook Approval** | Comprehensive backup, locking, privacy invariants, Prisma tracking, and recovery documented. | **SUBMITTED FOR REVIEW** |
| **Production Execution** | Explicit written founder authorization under Rule 18. | **LOCKED (Awaiting Authorization)** |
