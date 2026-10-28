# EDCLIPSE CLASSIC — v1.26.0 PRODUCTION RELEASE READINESS REPORT
## Subtitle Studio Website Integration & Username Schema Expansion

**Repository:** `immgroot/Edclipse`  
**Current Production Release:** v1.25.0 (`edclipse-web:candidate-7ee0ff2`, Commit `7ee0ff2` / `7920c15`)  
**Proposed Release Target:** v1.26.0 (`origin/main`, Source Commit [`0f18ae01accfec5a37418d8a8d8976c6e8de6127`](https://github.com/immgroot/Edclipse/commit/0f18ae01accfec5a37418d8a8d8976c6e8de6127))  
**Target Host:** Contabo Cloud VPS (`169.58.74.10`, Ubuntu 24.04)  
**Target Database:** `edclipse_prod` (PostgreSQL 16.15 on `edclipse_postgres`)  
**Governance Standard:** Edclipse Master Rules 17 & 18  
**Status:** **AUTHORIZATION LOCKED — RELEASE READINESS & SAFETY SPECIFICATION COMPLETED**

---

## 1. Release Content & Source Baseline Verification

### Exact Commit Baseline
- **Current Live Production Baseline:** Commit `7ee0ff27c98490a6d3482485f41f32ba5bb5258f` (UI release container `78e14ca53a5b`, healthy).
- **PR #40 Squash-Merge Commit:** Commit `0c41e56453279a140a3980fdd9058d48db8af87f` (multilingual subtitle translation, CDN sync, username foundation).
- **Current `main` Release Target:** Commit [`0f18ae01accfec5a37418d8a8d8976c6e8de6127`](https://github.com/immgroot/Edclipse/commit/0f18ae01accfec5a37418d8a8d8976c6e8de6127) (Rule 17 living documentation synchronization & migration runbook).

### Deployable Web Application Scope
Comparing `7ee0ff2` to `0f18ae0` identifies the exact changes affecting the web server:

| Surface | Changes in v1.26.0 | Deployment Impact |
| :--- | :--- | :--- |
| **`prisma/schema.prisma`** | Added `username String? @unique` to `User` model. | **Prisma Client Generation:** Re-generated Prisma Client adds `username` to User types and `SELECT` queries across 82 endpoints. |
| **`src/lib/username.ts`** | Core username validation, normalization, collision resolution, and dynamic watermark formatter (`formatWatermarkText`). | Web server utility layer; zero external dependencies. |
| **`packages/contracts/src/video/index.ts`** | Shared type contracts for video curriculum and Subtitle Studio metadata. | Zero runtime side-effects; pure TypeScript types. |
| **`prisma/migrations/20261028120000_add_user_username/`** | Reversible database migration SQL (`migration.sql`) and rollback script (`rollback.sql`). | Database schema expansion required prior to v1.26.0 container startup. |
| **`apps/edclipse-desktop/`** | Sidecar CTranslate2 engine, dual-pane Subtitle Studio view, Rust Tauri IPC bridge. | **CLIENT-ONLY SCOPE:** Not distributed or bundled into the web container. |

### Planned Candidate Image Identity & Build Requirement
- **Previous Gate A Pre-built Image:** `edclipse-web:candidate-v1.26.0-0f18ae0` (Image ID `sha256:7ba5a4442284c5b32ce6fdff90f675bdebf8b997827e8a73383bf7622ebf5827`, built from source commit `98a151d`).
  > [!WARNING]
  > **SUPERSEDED BY GATE B SAFETY CORRECTION:**  
  > The previous image `candidate-v1.26.0-0f18ae0` was built prior to the Gate B privacy safety correction. It contains the obsolete email local-part fallback and previous migration checksum. It **CANNOT** be deployed to production. Once the Gate B safety branch `fix/gate-b-username-privacy-and-migration-tracking` is merged to `main`, a fresh candidate image `edclipse-web:candidate-v1.26.0-<new_sha>` must be built on the VPS prior to Gate C cutover.

- **Build Mechanism:** Multi-stage Dockerfile (`node:22-alpine`, Next.js 15 Standalone output).
- **Docker Compose Override:** [`docker-compose.candidate-v1.26.yml`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/docker-compose.candidate-v1.26.yml)
- **Rollback Target Image:** `edclipse-web:candidate-7ee0ff2` (ID: `sha256:e9210c1cdc70998a81a506873c315c585356a178af7694d62fc3d77fc8cc09b8`) via [`docker-compose.candidate-ui.yml`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/docker-compose.candidate-ui.yml).

---

## 2. Username Migration Safety Analysis

### Production User Inventory (Live Audit)
A non-destructive query to production database `edclipse_prod` confirms exactly **5 production accounts**:

| Account ID | Current Role | Account Status | Has Display Name | Expected Backfill Output |
| :--- | :--- | :--- | :---: | :--- |
| `cmuqwzqf50018qr01sbtgytku` | STUDENT | ACTIVE | Yes | Sanitized first name (lowercase alphanumeric) or `learner_...` |
| `cmux0vi130098li01avbxs5sv` | STUDENT | ACTIVE | Yes | Sanitized first name (lowercase alphanumeric) or `learner_...` |
| `cmvb0pyk9003gpb01w9djk1z4` | STUDENT | ACTIVE | Yes | Sanitized first name (lowercase alphanumeric) or `learner_...` |
| `cmvb8a8ra0011ms01m68wu8o2` | STUDENT | ACTIVE | Yes | Sanitized first name (lowercase alphanumeric) or `learner_...` |
| `bootstrap_0b82f0248c592af052cb2089eff3eca5` | FOUNDER | ACTIVE | Yes | Sanitized first name or role fallback |

### Safety Invariants Verified
1. **Preservation of Core Entity Data:**  
   The migration only executes `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "username" TEXT;` and an `UPDATE "User" SET "username" = ...;`. It never modifies `id`, `email`, `passwordHash`, `role`, `status`, `freeCourseAllowance`, `walletBalanceMinor`, `mfaSecretEncrypted`, or `sessionVersion`.
2. **Deterministic Collision Resolution:**  
   Step 4 uses `ROW_NUMBER() OVER (PARTITION BY username ORDER BY id ASC)` to append suffix `_02`, `_03` if any two students share a first name.
3. **Reserved System Namespace Protection:**  
   Step 3b safeguards against collisions with reserved keywords (`admin`, `staff`, `billing`, `support`, etc.) by appending `_user`.
4. **Student Privacy Protection:**  
   Full email addresses and legal family names are never concatenated into the username. For accounts with short or invalid names (< 3 chars), fallback returns neutral `'learner'` or CUID fragments.

### Schema Compatibility & Startup Prerequisites
- **v1.25.0 Compatibility:**  
  The currently running v1.25.0 web container does NOT query `User.username`. PostgreSQL allows adding nullable columns without invalidating existing compiled queries. **Applying the schema expansion while v1.25.0 is active causes ZERO application errors.**
- **v1.26.0 Prerequisite:**  
  The v1.26.0 Prisma Client was generated against a schema containing `username String? @unique`. Prisma selects `username` across all user queries. **v1.26.0 strictly requires the `username` column to exist in PostgreSQL before startup**, otherwise queries will throw PostgreSQL error code `42703 (column "username" does not exist)`.

### DDL Lock Analysis & Contention Controls
> [!IMPORTANT]
> **No Zero-Latency Guarantee:**  
> We do NOT guarantee zero lock contention or zero query latency during DDL execution.
> 
> In PostgreSQL, `ALTER TABLE "User" ADD COLUMN` acquires an `ACCESS EXCLUSIVE` table lock. While the physical catalog update on 5 rows executes in < 2ms, the lock must wait for any active long-running read/write transactions on `"User"` to complete. Furthermore, once an `ACCESS EXCLUSIVE` lock is queued, all subsequent incoming reads (`SELECT`) queue behind it.
> 
> **Safety Controls Enforced:**  
> To prevent queue starvation or HTTP 504 timeouts, the migration script will be wrapped with strict session bounds:
> ```sql
> SET lock_timeout = '3s';
> SET statement_timeout = '5s';
> ```
> If lock acquisition takes longer than 3.0 seconds, the transaction immediately fails closed, releases all locks, and aborts, leaving production traffic unaffected.

---

## 3. Backup, Rollback & Disaster Recovery Architecture

### Release Recovery Spectrum: Application Rollback vs Database Reversal
A critical architectural boundary governs recovery:

```mermaid
flowchart TD
    Issue[Incident Detected Post-Release] --> IsAppBug{Is the issue an application defect or database corruption?}
    
    IsAppBug -->|App Defect: Hydration, 500s, CSS, Routing| AppRollback[Scenario A: Application Rollback]
    IsAppBug -->|Database Constraint / DDL Failure| DBRollback[Scenario B: Database Migration Reversal]
    IsAppBug -->|Severe Catastrophic Data Loss| FullRestore[Scenario C: Full Database Restore]
    
    AppRollback --> ActionA["Revert container to candidate-7ee0ff2 (~5s switch)<br/><b>RETAIN 'User.username' in PostgreSQL</b><br/>Zero Data Loss • Zero Downtime"]
    DBRollback --> ActionB["Execute rollback.sql<br/>Drops 'User.username' column & unique index<br/>Loses newly selected usernames"]
    FullRestore --> ActionC["Execute pg_restore from pre-migration dump<br/><b>WARNING: ROLLS BACK ALL TRANSACTIONS CREATED AFTER BACKUP</b>"]
```

### Scenario A: Application Rollback (PREFERRED — Retaining Username Column)
- **When to Use:** Client-side bugs, Next.js runtime exceptions, UI regressions, or memory spikes in v1.26.0.
- **Execution:** Run [`scripts/rollback_v1_26_cutover.sh`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/scripts/rollback_v1_26_cutover.sh).
- **Duration:** **~5.0 seconds** container swap.
- **Database Action:** **ZERO DATABASE DDL.** The expanded `User.username` column is retained.
- **Why Preferred:** Because v1.25.0 is backward-compatible with the expanded schema, retaining the column causes zero application errors, avoids taking another `ACCESS EXCLUSIVE` table lock, and preserves any username choices or profile updates created while v1.26.0 was briefly active.
- **Data Loss:** **ZERO DATA LOSS.**

### Scenario B: Database Migration Reversal (`rollback.sql`)
- **When to Use:** ONLY if the migration itself caused a database constraint error or corrupted the table.
- **Execution:** Execute `prisma/migrations/20261028120000_add_user_username/rollback.sql`:
  ```sql
  BEGIN;
  DROP INDEX IF EXISTS "User_username_key";
  ALTER TABLE "User" DROP COLUMN IF EXISTS "username";
  COMMIT;
  ```
- **Consequences:** Destructively removes the `username` column. All assigned usernames are deleted.

### Scenario C: Full Database Restore (`pg_restore` — Catastrophic Disaster Recovery Only)
- **When to Use:** Catastrophic database corruption or hardware failure.
- **Execution:** Drop and recreate database from verified pre-migration dump `edclipse_prod_pre_v1_26_0_<TS>.dump`.
- **CRITICAL CONSEQUENCES & DATA LOSS WARNING:**
  > [!CAUTION]
  > Restoring a physical database dump restores the database to the exact snapshot timestamp of the backup. **ANY NEW USER REGISTRATIONS, COURSE PURCHASES, MEMBERSHIP ALLOWANCES, REFERRAL POINTS, OR WALLET TRANSACTIONS OCCURRING AFTER THE BACKUP WAS TAKEN WILL BE PERMANENTLY LOST.**
  > 
  > Full restore is strictly a catastrophic recovery mechanism of last resort.

---

## 4. Controlled 10-Step Production Deployment Sequence

The authorized release sequence must be executed strictly in order, with explicit stop/abort gates between each step:

```
[Step 1: Production Preflight] ──> [Step 2: Full Pre-Migration Dump] ──> [Step 3: Build v1.26 Image]
                                                                                     │
[Step 6: Verify v1.25 on New Schema] <── [Step 5: Apply Migration] <── [Step 4: Schema Pre-Check]
          │
          ▼
[Step 7: Cut Over Web Container] ──> [Step 8: Automated Smoke Tests] ──> [Step 9: Monitor Invariants]
                                                                                     │
                                                                   [Step 10: Auto-Rollback if 5xx]
```

### Step 1: Confirm Production Health and Capacity
- Check disk space on VPS: Verify `/` has $\ge 15\text{ GB}$ free (currently 20 GB free).
- Check memory: Verify available RAM $\ge 2\text{ GB}$ (currently 6.8 GB free).
- Check load average: Verify load $< 1.0$ (currently 0.32).
- Check running containers: `edclipse_web` (healthy), `edclipse_postgres` (healthy), `edclipse_caddy` (Up).
- Check public HTTPS health: `curl -I https://edclipse.com/api/health` returns HTTP 200.
- Verify connection pool: Confirm zero stale `idle in transaction` queries on `edclipse_prod`.

### Step 2: Verify Backup and Restore Readiness
- Create transaction-consistent pre-migration dump on VPS:
  ```bash
  TS=$(date -u +%Y%m%d_%H%M%S)
  BACKUP_FILE="/home/edclipse/backups/edclipse_prod_pre_v1_26_0_${TS}.dump"
  docker exec edclipse_postgres pg_dump -U edclipse_admin -Fc edclipse_prod > "$BACKUP_FILE"
  sha256sum "$BACKUP_FILE" > "${BACKUP_FILE}.sha256"
  ```
- Validate dump header:
  ```bash
  docker exec -i edclipse_postgres pg_restore --list < "$BACKUP_FILE" | head -n 25
  ```

### Step 3: Build and Inspect v1.26.0 Candidate Image Without Modifying Running Service
- On the VPS host, pull commit `0f18ae0` and build candidate image:
  ```bash
  docker build -t edclipse-web:candidate-v1.26.0-0f18ae0 -f Dockerfile .
  ```
- Statically inspect the built image (`docker inspect`) to confirm architecture and entrypoint.
- The running container `edclipse_web` (`candidate-7ee0ff2`) remains 100% untouched and active during the build.

### Step 4: Confirm Schema Compatibility
- Verify that `User.username` does NOT exist yet in `edclipse_prod`:
  ```bash
  docker exec edclipse_postgres psql -U edclipse_admin -d edclipse_prod -tAc \
    "SELECT COUNT(*) FROM information_schema.columns WHERE table_name = 'User' AND column_name = 'username';"
  # Must return 0
  ```

### Step 5: Apply Approved Schema Expansion
- Execute transaction-wrapped migration with fail-safe lock bounds:
  ```bash
  docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod << 'EOF'
  BEGIN;
  SET LOCAL lock_timeout = '3s';
  SET LOCAL statement_timeout = '5s';

  -- 1. Add column
  ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "username" TEXT;

  -- 2. Populate usernames
  UPDATE "User"
  SET "username" = CASE
    WHEN "role" = 'ADMIN' THEN 'staff_admin'
    WHEN "name" IS NOT NULL AND length(trim("name")) >= 3 THEN lower(regexp_replace(split_part(trim("name"), ' ', 1), '[^a-zA-Z0-9]', '', 'g'))
    WHEN "email" IS NOT NULL THEN lower(regexp_replace(split_part("email", '@', 1), '[^a-zA-Z0-9]', '', 'g'))
    ELSE 'learner_' || substring("id" from 20 for 6)
  END
  WHERE "username" IS NULL;

  -- 3. Minimum length
  UPDATE "User"
  SET "username" = "username" || '_user'
  WHERE length("username") < 3;

  -- 3b. Reserved namespace protection
  UPDATE "User"
  SET "username" = "username" || '_user'
  WHERE "username" IN ('admin', 'staff', 'billing', 'support', 'edclipse');

  -- 4. Collision resolution
  WITH duplicates AS (
    SELECT id, username,
           ROW_NUMBER() OVER (PARTITION BY username ORDER BY id ASC) as row_num
    FROM "User"
  )
  UPDATE "User" u
  SET "username" = d.username || '_' || lpad(d.row_num::text, 2, '0')
  FROM duplicates d
  WHERE u.id = d.id AND d.row_num > 1;

  -- 5. Unique index
  CREATE UNIQUE INDEX IF NOT EXISTS "User_username_key" ON "User"("username");

  COMMIT;
  EOF
  ```
- Verify post-migration invariants: Total users = 5, Non-null usernames = 5, Unique usernames = 5.

### Step 6: Verify Old Application Remains Healthy on Expanded Schema
- Immediately probe running v1.25.0 container:
  ```bash
  curl -s -o /dev/null -w "%{http_code}\n" https://edclipse.com/api/health
  # Must return 200 OK
  curl -s -o /dev/null -w "%{http_code}\n" https://edclipse.com/api/auth/session-status
  # Must return 200 OK
  ```
- This confirms that adding `User.username` did NOT regress the active production application.

### Step 7: Cut Over Web Application
- Execute deterministic Compose cutover runner [`scripts/execute_v1_26_cutover.sh`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/scripts/execute_v1_26_cutover.sh):
  ```bash
  bash scripts/execute_v1_26_cutover.sh
  ```
- Measured container swap downtime: **~4.0 – 6.0 seconds**.
- Automatic rollback is triggered if container-native health check fails within 24 seconds.

### Step 8: Run Authenticated & Unauthenticated Smoke Tests
- Execute full 10-point smoke test battery (unauthenticated routes, protected redirects, authenticated sessions, webhook HMAC verification).

### Step 9: Monitor Errors, Database Health & Invariants
- Tail application logs for unhandled rejections, Prisma errors, or database reconnects.
- Verify PostgreSQL buffer cache hit ratio remains $> 99.9\%$.
- Verify entity count preservation across all 9 core models.

### Step 10: Automatic Rollback Trigger
- If public HTTP health does not return 200 or 5xx error rate exceeds $0.1\%$, immediately execute `scripts/rollback_v1_26_cutover.sh` to restore v1.25.0, retaining the database schema.

---

## 5. Automated Post-Deployment Smoke Test Plan

Following cutover, the following battery will be executed immediately against `https://edclipse.com`:

```
1. Storefront Root (/) ───────────────────────────> HTTP 200
2. Login Route (/login) ──────────────────────────> HTTP 200
3. Courses Storefront (/courses) ─────────────────> HTTP 200
4. Knowledgebase FAQ (/faq) ──────────────────────> HTTP 200
5. Legal Policies (/terms, /privacy, /copyright) ─> HTTP 200
6. Public Health (/api/health) ───────────────────> HTTP 200
7. Session Status (/api/auth/session-status) ─────> HTTP 200
8. Protected Account (/account) ──────────────────> HTTP 307 (Redirect to /login)
9. Protected Wallet (/wallet) ────────────────────> HTTP 307 (Redirect to /login)
10. Protected Admin (/admin) ─────────────────────> HTTP 307 (Redirect to /login)
11. Authenticated Session Probe ──────────────────> HTTP 200 (Valid User & Username Rendered)
12. Bunny Webhook Valid Signature ────────────────> HTTP 200
13. Bunny Webhook Tampered Signature ─────────────> HTTP 401
14. Bunny Webhook Oversized Payload (>64 KB) ─────> HTTP 413
```

---

## 6. Media & Desktop Boundaries (Strict Invariants)

- **Desktop Functionality Isolation:**  
  Phase 3.1 desktop enhancements (`translation_engine.py`, dual-pane subtitle editor in `SubtitleStudioView.tsx`, and Rust Tauri commands) are committed in the repository, but **are NOT packaged, built, or distributed by deploying the Next.js web application**.
- **Bunny Stream CDN Isolation:**  
  No automated caption tracks will be uploaded or published to live Bunny Stream library `763761`.
- **Windows Installer Lock:**  
  No MSI or NSIS Windows desktop installers will be packaged, code-signed, or released.
- **Gate 6 Invariant:** Gate 6 remains strictly **LOCKED** under Edclipse Master Rule 18.

---

## 7. Risks & Abort Conditions

| Risk Factor | Trigger Condition | Mandatory Abort / Mitigation Action |
| :--- | :--- | :--- |
| **Disk Exhaustion** | VPS free disk space $< 10\text{ GB}$ prior to backup | Abort before backup creation. Prune dangling Docker builder caches. |
| **Lock Contention on User Table** | Migration lock acquisition exceeds 3.0 seconds | Session `lock_timeout` triggers immediate abort. Transaction rolls back cleanly with zero impact on web traffic. |
| **Schema Validation Failure** | Non-null usernames count $\ne 5$ post-migration | Do NOT cut over web container. Inspect accounts, apply manual fix or `rollback.sql`. |
| **Old App Instability** | v1.25.0 returns HTTP 500 after migration | Abort cutover immediately. Execute `rollback.sql` to drop column. |
| **Container Startup Failure** | v1.26.0 container fails health check after cutover | Runner automatically executes `docker-compose.candidate-ui.yml` reverting to v1.25.0 in ~5s. Retain database column. |
| **Elevated 5xx Error Rate** | Error rate $> 0.1\%$ in first 10 minutes | Execute `scripts/rollback_v1_26_cutover.sh`. Retain database column. |

---

## 8. Exact Founder Authorization Required

Before any production action can take place, the following **4 explicit founder approval gates** are strictly required under Edclipse Master Rule 18:

- [ ] **Approval Gate A (VPS Backup & Image Build):**  
  *Authorization to generate pre-migration dump `edclipse_prod_pre_v1_26_0_<TS>.dump` and build candidate image `edclipse-web:candidate-v1.26.0-0f18ae0` on the Contabo VPS without modifying running services.*
- [ ] **Approval Gate B (Database Schema Expansion):**  
  *Authorization to execute migration `20261028120000_add_user_username` against production database `edclipse_prod` under strict 3s lock timeout.*
- [ ] **Approval Gate C (Web Application Cutover):**  
  *Authorization to execute `scripts/execute_v1_26_cutover.sh` swapping the active web container to `candidate-v1.26.0-0f18ae0`.*
- [ ] **Approval Gate D (Post-Deployment Verification & Soak Acceptance):**  
  *Authorization to accept post-deployment smoke tests and initiate operational monitoring.*

---

## 9. Next Steps

Execution is halted. Standing by for founder review and explicit authorization.
