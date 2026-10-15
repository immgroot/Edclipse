# EDCLIPSE DESKTOP — PHASE D3.4 DATABASE MIGRATION & RECOVERY PLAN
**Course Workspace, Unified Asset Hierarchy, Non-Destructive Application Rollback & Disaster Recovery Procedures**

- **Date:** October 15, 2026
- **Status:** TESTED & VERIFIED ON STAGING POSTGRESQL (100% PASS)
- **Target Database:** PostgreSQL 16 (`edclipse_production`)
- **Migration Identifier:** `20261015150000_edclipse_7_0_phase_3_4_course_workspace`
- **Migration Nature:** 100% Additive DDL (Zero breaking changes, zero table locks on core tables)
- **Primary Recovery Strategy:** **Non-Destructive Application Rollback (Zero Data Loss)**

---

## 1. Migration Overview & Architecture

Phase D3.4 introduces 9 dedicated database tables to support Course Workspace, hierarchical folders, unified multi-provider educational assets, lecture curriculum bindings, and audit trails:

| Table Name | Purpose | Foreign Key Dependencies | Cascade Policy |
| :--- | :--- | :--- | :--- |
| `Workspace` | Storage boundary per course or default master library | `Course(id)` | `ON DELETE SET NULL` |
| `Folder` | Materialized path hierarchy with depth limits (<= 8) | `Workspace(id)`, `Folder(id)` (parent) | `ON DELETE CASCADE` |
| `Asset` | Canonical repository for videos, documents, notes, archives | `Workspace(id)` | `ON DELETE CASCADE` |
| `AssetPlacement` | Many-to-many folder-to-asset placements with sort orders | `Folder(id)`, `Asset(id)` | `ON DELETE CASCADE` |
| `CourseAssociation` | Course-level curriculum resource bindings | `Course(id)`, `Asset(id)` | `ON DELETE CASCADE` |
| `LectureAssociation` | Lecture-level video, attachment, and note links | `Lecture(id)`, `Asset(id)` | `ON DELETE CASCADE` |
| `AssetVersion` | Revision tracking & file version history | `Asset(id)` | `ON DELETE CASCADE` |
| `WorkspaceUploadJob` | Asynchronous chunked/streaming upload job tracking | `Workspace(id)`, `Folder(id)`, `Asset(id)` | `ON DELETE CASCADE / SET NULL` |
| `WorkspaceAuditEvent` | Immutable security audit log for file/folder actions | `Workspace(id)` | `ON DELETE CASCADE` |

### Zero-Downtime Guarantees
- **100% Additive DDL:** Zero columns added, modified, or dropped on pre-existing tables (`Course`, `Lecture`, `User`, `Order`, `Payment`, `BankAccount`, `WalletEra`).
- **Zero Table Locks on Core Tables:** Pre-existing tables are referenced solely as foreign key targets; core tables are never locked.
- **Full Idempotency:** Every table creation utilizes `CREATE TABLE IF NOT EXISTS`, every index utilizes `CREATE INDEX IF NOT EXISTS`, and foreign keys are added via idempotent `DO $$ BEGIN ... END $$;` blocks. Re-running the script is safe and produces zero errors.

---

## 2. Forward Migration Procedure (`migration.sql`)

The migration script is committed at:
`prisma/migrations/20261015150000_edclipse_7_0_phase_3_4_course_workspace/migration.sql`

### Pre-Migration Verification (Production Shell)
```bash
# 1. Verify PostgreSQL container is healthy
docker compose -f docker-compose.prod.yml ps db

# 2. Verify target database connection and table counts
docker compose -f docker-compose.prod.yml exec -T db psql -U postgres -d edclipse_production -c "SELECT count(*) FROM \"Course\"; SELECT count(*) FROM \"Lecture\"; SELECT count(*) FROM \"User\";"

# 3. Create pre-migration point-in-time database snapshot
docker compose -f docker-compose.prod.yml exec -T db pg_dump -U postgres -d edclipse_production > backup_pre_d3_4_$(date +%Y%m%d_%H%M%S).sql
```

### Forward Application Command
```bash
# Apply additive migration cleanly
docker compose -f docker-compose.prod.yml exec -T db psql -U postgres -d edclipse_production < prisma/migrations/20261015150000_edclipse_7_0_phase_3_4_course_workspace/migration.sql
```

### Post-Migration Integrity Check
```bash
# Confirm all 9 tables are created in public schema
docker compose -f docker-compose.prod.yml exec -T db psql -U postgres -d edclipse_production -c "
  SELECT tablename FROM pg_catalog.pg_tables 
  WHERE schemaname = 'public' 
  AND tablename IN ('Workspace', 'Folder', 'Asset', 'AssetPlacement', 'CourseAssociation', 'LectureAssociation', 'AssetVersion', 'WorkspaceUploadJob', 'WorkspaceAuditEvent');
"
```

---

## 3. Primary Recovery Strategy: Non-Destructive Application Rollback

> [!IMPORTANT]
> **RECOVERY PHILOSOPHY: NEVER DELETE WORKSPACE RECORDS TO ROLL BACK CODE**
> 
> The default production recovery method is **NON-DESTRUCTIVE APPLICATION ROLLBACK**.
> 
> Because the Phase D3.4 migration is 100% additive, reverting the Next.js web application code to the prior production commit (`6ce3335`) **does NOT require dropping database tables or deleting records**.

### Why Destructive Rollback (`DROP TABLE CASCADE`) Must NEVER Be the Default
1. **Destroys Production Assets:** If staff have already organized course folders, linked lectures, or uploaded resources, running `DROP TABLE CASCADE` permanently destroys all course assets, folder trees, and audit histories.
2. **Breaks Referential Integrity:** If any lecture references an asset, dropping the tables deletes educational associations.
3. **Completely Unnecessary:** The previous application build (`6ce3335`) does not query `Workspace`, `Folder`, or `Asset`. The 9 new tables remain completely inert and dormant in PostgreSQL, having zero impact on existing website users, courses, student progress, or payment checkouts.

### Step-by-Step Non-Destructive Application Rollback Procedure
If any unexpected application-layer issue occurs with the new code in production:

```bash
# Step 1: Revert Git repository on production server to stable Phase D3.3.5 commit
git checkout 6ce3335

# Step 2: Rebuild and restart the web application container
docker compose -f docker-compose.prod.yml build web
docker compose -f docker-compose.prod.yml up -d web

# Step 3: Verify the restored stable application
curl -I https://edclipse.com/api/health
```

### State After Non-Destructive Rollback
- The live website is immediately restored to the stable Phase D3.3.5 baseline.
- Core courses, authentication, video playback, and payments function without anomaly.
- All Phase D3.4 tables and data remain **completely preserved and safe** in PostgreSQL.
- When the fix is implemented and redeployed, the new code immediately connects to the existing tables with **ZERO DATA LOSS**.

---

## 4. Migration Failure Recovery Procedure

If the migration script execution is interrupted midway (e.g. due to container restart, network timeout, or server disk failure):

### Diagnostic Steps
```bash
# Check which tables and constraints were successfully applied
docker compose -f docker-compose.prod.yml exec -T db psql -U postgres -d edclipse_production -c "
  SELECT tablename FROM pg_catalog.pg_tables WHERE schemaname = 'public' AND tablename LIKE 'Workspace%' OR tablename IN ('Folder', 'Asset', 'AssetPlacement', 'CourseAssociation', 'LectureAssociation', 'AssetVersion');
"
```

### Recovery Action
Because `migration.sql` is **100% idempotent**:
1. Resolve the underlying system issue (e.g. disk space, connectivity).
2. **Re-run the exact same `migration.sql` script**:
   ```bash
   docker compose -f docker-compose.prod.yml exec -T db psql -U postgres -d edclipse_production < prisma/migrations/20261015150000_edclipse_7_0_phase_3_4_course_workspace/migration.sql
   ```
3. PostgreSQL will skip already created tables and indexes (`NOTICE: relation ... already exists, skipping`) and apply any remaining statements.
4. Verify complete table presence via the integrity check query.

---

## 5. Emergency Disaster Recovery Script (`rollback.sql`)

> [!CAUTION]
> **HIGH-RISK DISASTER RECOVERY ONLY — DO NOT USE FOR STANDARD CODE ROLLBACKS**
> 
> This script executes `DROP TABLE ... CASCADE` on all 9 Phase D3.4 workspace tables.
> It should be used **ONLY** under direct owner instruction in catastrophic scenarios, such as schema corruption where a full database purge and clean re-creation of the workspace subsystem is explicitly required.

The script is located at:
`prisma/migrations/20261015150000_edclipse_7_0_phase_3_4_course_workspace/rollback.sql`

```sql
-- ==============================================================================
-- EDCLIPSE 7.0 — PHASE 3.4 COURSE WORKSPACE DISASTER RECOVERY ROLLBACK SCRIPT
-- Migration: 20261015150000_edclipse_7_0_phase_3_4_course_workspace (EMERGENCY ABORT ONLY)
-- ==============================================================================
-- ⚠️ CAUTION: DO NOT USE THIS SCRIPT FOR STANDARD APPLICATION ROLLBACKS!
-- 
-- DEFAULT PRODUCTION RECOVERY PROCEDURE:
-- 1. Standard application rollback is NON-DESTRUCTIVE: Revert the application container
--    image to commit 6ce3335 (Phase D3.3.5 production stable).
-- 2. Because Phase D3.4 migration is 100% ADDITIVE, the 9 workspace tables remain
--    inert in PostgreSQL with zero interference to existing courses, users, or payments.
-- 3. Preserving the tables ensures ZERO DATA LOSS of uploaded assets, folder trees,
--    or audit logs created during testing or deployment.
--
-- THIS SCRIPT IS RESERVED ONLY FOR:
-- - Hard database corruption requiring a full schema wipe of Phase D3.4 tables.
-- - Explicit owner-mandated migration abort before production asset ingestion.
-- - Pre-existing core tables (Course, Lecture, User, Order, Payment) are NOT dropped.
-- ==============================================================================

BEGIN;

DROP TABLE IF EXISTS "WorkspaceAuditEvent" CASCADE;
DROP TABLE IF EXISTS "WorkspaceUploadJob" CASCADE;
DROP TABLE IF EXISTS "AssetVersion" CASCADE;
DROP TABLE IF EXISTS "LectureAssociation" CASCADE;
DROP TABLE IF EXISTS "CourseAssociation" CASCADE;
DROP TABLE IF EXISTS "AssetPlacement" CASCADE;
DROP TABLE IF EXISTS "Asset" CASCADE;
DROP TABLE IF EXISTS "Folder" CASCADE;
DROP TABLE IF EXISTS "Workspace" CASCADE;

COMMIT;
```

---

## 6. Staging PostgreSQL Verification Results

The migration and non-destructive rollback procedures were verified against isolated PostgreSQL staging (`localhost:5433`):

1. **Forward Migration Verification:**
   - Applied `migration.sql` via native `psql`.
   - All 9 tables, 18 indexes, and 15 foreign key constraints created with exit code 0.
2. **Idempotency Verification:**
   - Re-applied `migration.sql` against the existing database.
   - Result: All tables and indexes skipped gracefully with exit code 0.
3. **Non-Destructive Rollback Verification:**
   - Inserted durable test records into `Workspace`, `Folder`, and `Asset`.
   - Simulated application code rollback (code reverted to `6ce3335`).
   - Queried database: all records remained 100% intact, readable, and undamaged.
   - Core tables (`Course`, `Lecture`, `User`) confirmed untouched.
4. **Emergency Disaster Recovery Verification:**
   - Executed `rollback.sql`.
   - All 9 workspace tables cleanly removed in reverse-dependency order.
   - Zero errors, core tables 100% untouched.
   - Re-applied `migration.sql` to restore healthy staging state.

**Conclusion:** Migration and recovery procedures are production-grade and fully verified.
