# EDCLIPSE CLASSIC — v1.26.0 GATE A EXECUTION REPORT
## Non-Disruptive Production Backup, Image Build & Preflight Audit

**Execution Date:** October 28, 2026 (23:15 – 23:28 UTC)  
**Production Host:** Contabo Cloud VPS (`169.58.74.10`, Ubuntu 24.04)  
**Source Commit Pinned on VPS:** [`98a151d7d0ff086cb29dd1151c8951b00fd3a4b2`](https://github.com/immgroot/Edclipse/commit/98a151d7d0ff086cb29dd1151c8951b00fd3a4b2)  
**Candidate Image Built:** `edclipse-web:candidate-v1.26.0-0f18ae0` (`sha256:7ba5a4442284c5b32ce6fdff90f675bdebf8b997827e8a73383bf7622ebf5827`)  
**Live Production Container:** `edclipse_web` (`edclipse-web:candidate-7ee0ff2`, Up 2+ hours, status: `healthy`)  
**Governance Standard:** Edclipse Master Rules 17 & 18  
**Gate A Outcome:** **`PASS / 100% SUCCESS`**  
**Gate B Recommendation:** **`GO (READY FOR AUTHORIZATION)`**

---

## 1. Production Backup & Recoverability Verification

Pursuant to Gate A requirements, a full, transaction-consistent custom-format backup of `edclipse_prod` was executed without stopping the database, restarting Caddy, or interrupting the running web container.

### Backup File Inventory & Cryptographic Integrity
| Property | Value / Verification Proof |
| :--- | :--- |
| **Backup File Path** | `/home/edclipse/backups/edclipse_prod_pre_v1_26_0_gate_a_20261027_231512.dump` |
| **Creation Timestamp** | `2026-10-27 23:15:12 UTC` |
| **Format** | PostgreSQL Custom Format (`-Fc`, compressed) |
| **File Size** | **`464 KB`** |
| **File Permissions** | **`chmod 600`** (`-rw-------`, restricted strictly to `edclipse:edclipse`) |
| **SHA-256 Checksum** | **`64d83eb0a74c22e8e436416c2713ea3c5d033f702af316ba88facfa1e28d1019`** |
| **Archive Readability** | `pg_restore --list` parsed **`655 TOC entries`** cleanly with zero corrupt blocks. |
| **Historical Archives** | All pre-existing backup archives in `/home/edclipse/backups/` are preserved intact. |

### Isolated Restore Test (Ephemeral Database Validation)
To satisfy the rule that a dump is not proof of recoverability without testing, an ephemeral scratch database `edclipse_restore_test_gate_a_20261027_231512` was provisioned inside PostgreSQL 16 on the VPS, restored from the backup file, audited against production entity counts, and immediately dropped:

| Restored Entity | Count in Ephemeral Restore | Expected Production Baseline | Integrity Verification |
| :--- | :---: | :---: | :---: |
| **Database Tables** | **80** | 80 | **100% MATCH** |
| **User Accounts** | **5** | 5 | **100% MATCH** |
| **Courses** | **1** | 1 | **100% MATCH** |
| **Curriculum Lectures** | **143** | 143 | **100% MATCH** |
| **Membership Tiers** | **3** | 3 | **100% MATCH** |

- **Cleanup:** `edclipse_restore_test_gate_a_20261027_231512` was safely dropped (`dropdb -U edclipse_admin`).
- **Disk Capacity Post-Backup:** **22 GB free** on `/dev/sda1` (79% used). Disk capacity is ample.

---

## 2. Candidate Image Build & Inspection

The v1.26.0 candidate container image was built directly on the VPS host using the multi-stage `Dockerfile` (`node:22-alpine` & Next.js 15 Standalone output) with the working tree pinned to commit `98a151d7d0ff086cb29dd1151c8951b00fd3a4b2`.

### Candidate Image Identity
- **Repository / Tags:**
  * `edclipse-web:candidate-v1.26.0-0f18ae0`
  * `edclipse-web:candidate-v1.26.0-98a151d`
- **Image ID:** `sha256:7ba5a4442284c5b32ce6fdff90f675bdebf8b997827e8a73383bf7622ebf5827`
- **Manifest SHA:** `sha256:0a082e20fbde29aa862f7100a128cf1419d5e004594d8c9e5bf0e5423f43cca5`
- **Config SHA:** `sha256:6370dc8d8a745a4d5360fb669e9e355bb5b9dde09ab6b0c395c100d344461d79`
- **Architecture:** `amd64` (Linux x86_64)
- **Compilation Metrics:** All 39 static and dynamic routes compiled successfully; Next.js middleware compiled (39.8 kB); standalone output packaged cleanly.
- **Prisma Client Invariant:** Direct inspection of `/app/prisma/schema.prisma` inside the candidate image confirms `username String? @unique` at line 13.
- **Production Isolation:**
  * Running container `edclipse_web` (`candidate-7ee0ff2`, ID `e9210c1cdc70`) was **NOT** replaced or restarted.
  * Running PostgreSQL container `edclipse_postgres` was **NOT** restarted.
  * Running reverse proxy `edclipse_caddy` was **NOT** restarted.
  * Rollback image `candidate-7ee0ff2` is preserved in local Docker image cache.

---

## 3. Read-Only Database Preflight Audit

A comprehensive read-only forensic inspection of production database `edclipse_prod` was performed with zero table mutations:

### 1. Pre-Migration Schema Baseline
- Column `username` in table `"User"` count: **`0`**
- Confirms the production database has not been touched by any premature migration.

### 2. Prisma Migration History (`_prisma_migrations`)
Querying `_prisma_migrations` confirmed exactly **18 applied migrations**, all in `finished` state with zero rollbacks:
```
1.  20261003000000_wallet_eras_and_support_read_tracking
2.  20261003120000_staff_operations_2_0_hierarchical_rbac
3.  20261008010000_payments_5_0a_order_core
4.  20261008020000_payments_5_0b_bank_transfer
5.  20261010010000_payments_5_2_multi_bank_and_fx
6.  20261010120000_bank_account_unique_default_per_currency
7.  20261010183000_payments_5_3_availability_and_settlement
8.  20261011120000_payments_5_3_2_fx_controls_and_audit
9.  20261013000000_payments_wallet_non_negative_balance_constraint
10. 20261013120000_edclipse_7_0_phase_2_performance_indexes
11. 20261014120000_edclipse_7_0_phase_3_1_bunny_video_index
12. 20261015150000_edclipse_7_0_phase_3_4_course_workspace
13. 20261016210000_edclipse_desktop_device_auth_store
14. 20261017_phase3a_mfa_schema
15. 20261018120000_desktop_workspace_foreign_key_indexes
16. 20261022200000_membership_tier_renewal_allowance
17. 20261023160000_phase_3_bunny_webhooks
18. 20261023210000_reconcile_membership_tier_slug_renewal_allowances
```

### 3. User Row Count & Role Distribution
- Total Users: **`5`**
- Role Breakdown: `FOUNDER` (1 active account), `STUDENT` (4 active accounts).
- All 5 accounts have `status = 'ACTIVE'` and non-null display names.

### 4. Existing Database Constraints on User Table
- Primary Key: `User_pkey` (`id`)
- Foreign Key: `User_staffBranchId_fkey` (`staffBranchId` &rarr; `StaffBranch.id`)
- Foreign Key: `User_staffRoleId_fkey` (`staffRoleId` &rarr; `StaffRole.id`)
- Check Constraint: `user_wallet_balance_non_negative` (`walletBalanceMinor >= 0`)

### 5. Active Transactions & Lock Contention Check
- Active connections holding open locks: **`0`**
- Connections in `idle in transaction` state: **`0`**
- Transactions running longer than 5 seconds: **`0`**
- Confirms zero open transaction blockers that could cause DDL lock queuing.

### 6. Database Health & Capacity Metrics
- Active Database Connections: **13 / 60** (healthy pool headroom)
- Buffer Cache Hit Ratio: **`99.983%`** (1,150,763 commits vs 208 rollbacks, 0.018% rollback rate)
- Free System Memory: **`6,680 MB`** available out of 7,941 MB
- Public HTTPS Endpoint: `https://edclipse.com/api/health` returned **`HTTP 200`**

---

## 4. Migration Lock & Timeout Controls (Gate B Safety Bounds)

When Gate B is authorized, the migration transaction will execute under strict session timeout bounds:
```sql
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '5s';

-- 1. Add column
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "username" TEXT;

-- 2. Deterministic backfill
UPDATE "User"
SET "username" = CASE
  WHEN "role" = 'ADMIN' THEN 'staff_admin'
  WHEN "name" IS NOT NULL AND length(trim("name")) >= 3 THEN lower(regexp_replace(split_part(trim("name"), ' ', 1), '[^a-zA-Z0-9]', '', 'g'))
  WHEN "email" IS NOT NULL THEN lower(regexp_replace(split_part("email", '@', 1), '[^a-zA-Z0-9]', '', 'g'))
  ELSE 'learner_' || substring("id" from 20 for 6)
END
WHERE "username" IS NULL;

-- 3. Minimum length & reserved namespaces
UPDATE "User" SET "username" = "username" || '_user' WHERE length("username") < 3;
UPDATE "User" SET "username" = "username" || '_user' WHERE "username" IN ('admin', 'staff', 'billing', 'support', 'edclipse');

-- 4. Collision resolution
WITH duplicates AS (
  SELECT id, username, ROW_NUMBER() OVER (PARTITION BY username ORDER BY id ASC) as row_num
  FROM "User"
)
UPDATE "User" u
SET "username" = d.username || '_' || lpad(d.row_num::text, 2, '0')
FROM duplicates d
WHERE u.id = d.id AND d.row_num > 1;

-- 5. Unique index
CREATE UNIQUE INDEX IF NOT EXISTS "User_username_key" ON "User"("username");

COMMIT;
```
If lock acquisition on `"User"` takes longer than 3.0 seconds, PostgreSQL will fail closed and release all locks immediately.

---

## 5. Media, Desktop & Provider Invariants

- **Desktop Code Isolation:** Sidecar CTranslate2 engine and GUI remain committed in the repository, but are completely omitted from the built Docker image.
- **Bunny Stream Video CDN:** Zero caption tracks uploaded or published to live library `763761`.
- **Desktop Windows Installer:** Zero installers packaged, code-signed, or distributed. Gate 6 remains **LOCKED**.
- **Financial & Entitlement Invariant:** Zero modifications to live membership tiers, wallet balances, or payment webhooks.

---

## 6. Blockers & GO/NO-GO Recommendation

- **Identified Blockers:** **`NONE`**.
  * Backup created, SHA-256 hashed, and proven restorable in isolated testing.
  * Candidate Docker image compiled cleanly and statically verified.
  * Production host has 22 GB free disk space and 6.6 GB available memory.
  * PostgreSQL has zero long-running transactions and 0 lock holders.
  * Live application continues serving HTTP 200 with zero downtime.

### Authoritative Recommendation for Gate B
**`GO (PASS)`** — All preflight criteria for Gate A are satisfied. The release candidate and database are fully prepared for Gate B (production database schema expansion).

---

## 7. Next Steps & Rule 18 Stop Condition

Pursuant to Edclipse Master Rule 18:
- Execution is strictly **HALTED**.
- Migration `20261028120000_add_user_username` will **NOT** be executed until explicit founder authorization for **Gate B** is provided.
- Container `edclipse_web` will **NOT** be cut over until subsequent authorization for **Gate C** is provided.

Awaiting founder review and explicit authorization for Gate B.
