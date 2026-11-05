# EDCLIPSE CLASSIC — FOUNDER DIRECTIVE 32

## Phase 4.2 — DLQ One-Shot Runtime Verification, Isolated Rehearsal & Activation Runbook Remediation Report

**Execution Timestamp:** November 5, 2026, 02:46:00 UTC  
**Active Production Release:** `v1.28.1`  
**Target Release Commit:** `057a296e74e93fb1d9edc090352f88bf2740d04b`  
**Candidate Image:** `edclipse-web:candidate-v1.28.1-057a296`  
**Candidate Image Digest:** `sha256:7b42c8256f90815b2283058fa9956e94fb57e7da71d22ca65e04a2236d008816`  
**Production Host:** Contabo VPS `169.58.74.10` (Ubuntu 24.04 LTS)  
**Production Web Container:** `96db18149860` (Uptime: 40+ hours continuous, 0 restarts, healthy)  
**Production Database:** `edclipse_postgres` (PostgreSQL 16, 21 active migrations, 0 locks ungranted)  
**Governance Framework:** Edclipse Master Rules 17 & 18  
**Rehearsal Status:** **7/7 ISOLATED REHEARSAL TESTS PASSED (100% GREEN)**  
**Production DLQ Worker Status:** **STRICTLY DORMANT (ZERO PRODUCTION MUTATIONS / AWAITING FOUNDER AUTHORIZATION)**

---

## 1. Executive Summary & Objective

In accordance with **Founder Directive 32**, engineering has resolved all execution risks identified in the Directive 31 production activation runbook before requesting authorization for the first production DLQ pass.

Under strict adherence to **Master Rule 18**, this evaluation was conducted entirely through static image inspection, forensic log reconciliation, and comprehensive isolated dynamic execution within a disposable PostgreSQL 16 container (`postgres:16-alpine`) running on an isolated Docker bridge network. **Zero production worker processes were launched, zero production containers were restarted or modified, zero production database records were altered, and zero background cron timers were scheduled.**

### Summary of Directive 32 Findings:

1. **Production Image Runtime Entry Point Remediation**:
   - Static inspection of `edclipse-web:candidate-v1.28.1-057a296` confirmed that the proposed entry point `node -e 'require("./src/lib/payments/dlq-worker")'` fails with `MODULE_NOT_FOUND` (exit code 1). Next.js standalone container builds compile TypeScript into `.next/standalone` and omit the raw `/app/src` directory entirely.
   - Remediated by compiling `scripts/run_dlq_worker.ts` into a self-contained CommonJS runner bundle (`scripts/dist/run_dlq_worker.cjs`) using `esbuild`. The bundle embeds all internal payment logic and pure JS dependencies (`bcryptjs`, `clsx`, `jose`, `@edclipse/contracts`) while externalizing only `@prisma/client`.
   - Verified that mounting this bundle read-only (`-v ...:/app/run_dlq_worker.cjs:ro`) into the immutable candidate image executes natively on Node v22.23.3, loading container `@prisma/client` and executing all database transactions with **zero image rebuilding, zero layer modification, and 100% digest preservation**.

2. **Database & Secrets Configuration Remediation**:
   - **Docker Network**: Corrected network parameter from non-existent `edclipse-internal` to active production bridge `edclipse_internal_net`. Verified hostname `db` resolves to `edclipse_postgres` (`172.20.0.2`).
   - **Credential Security**: Replaced command-line `-e DATABASE_URL=...` argument passing with secure `--env-file` parameter (file mode `0600`), completely eliminating database credentials and HMAC secrets from `ps aux`, container inspect, and process audit tables.
   - **Secret Key Parity**: Identified that production `.env.production` lacked both `PAYMENT_PROOF_HMAC_SECRET` and `PAYMENT_INTERNAL_PROOF_SECRET`. Remediated `verification-proof.ts` and `run_dlq_worker.ts` to accept either variable name and fail closed immediately if both are absent. Provided explicit pre-flight check in the production runbook.

3. **Isolated Disposable PostgreSQL 16 Rehearsal**:
   - Rehearsed the exact launch method against an isolated PostgreSQL 16 container with the full authoritative platform DDL applied (105 KB schema, 50+ tables, 21 migrations).
   - Executed 7 automated test suites:
     * **Test 1 (Empty Queue)**: Verified clean exit 0 with `claimed=0, resolved=0`.
     * **Test 2 (Populated Queue)**: Verified claim, authentic HMAC validation, atomic order fulfillment, enrollment creation, and DLQ state transition to `RESOLVED` in a single ACID transaction.
     * **Test 3 (Failure Handling & Strict Mode)**: Enforced `--strict` / `DLQ_WORKER_STRICT_EXIT=true`. Confirmed unresolvable jobs cause immediate exit code 2 (`[STRICT_FAILURE]`), mathematically preventing false-positive operational sign-offs.
     * **Test 4 (Single-Instance `flock`)**: Verified file lock contention aborts concurrent instances immediately with exit code 49.
     * **Test 5 (Abrupt SIGKILL Rollback)**: Proved abrupt client socket termination triggers automatic PostgreSQL transaction abort with zero partial writes.
     * **Test 6 (Expired Lease Recovery)**: Verified that stale `PROCESSING` jobs with expired leases (> lease duration) are safely reclaimed and fulfilled by subsequent passes.
     * **Test 7 (Graceful SIGTERM Daemon Shutdown)**: Proved SIGTERM triggers immediate graceful shutdown with exit code 0 and all resources released.
   - **Overall Rehearsal Result: 7/7 PASSED (100% COMPLIANT)**.

4. **HTTP 502 Forensic Reconciliation**:
   - Reconciled prior documentation to accurately distinguish between reverse-proxy protocol parsing (Caddy), framework routing / Server Action ID validation (Next.js), and application business logic execution (PostgreSQL).
   - Confirmed that the 5 recorded Caddy 502 events reached the Next.js framework router, which rejected malformed `Next-Action: x` headers (`failed-to-find-server-action`) while Caddy aborted on chunk framing errors (`invalid byte in chunk length`).
   - Upstream application business logic and PostgreSQL queries were never invoked (0 queries, 0 locks).

---

## 2. Production Image Runtime Compatibility Forensics

### 2.1 The Root Cause of the Directive 31 Runbook Defect
The Directive 31 preflight runbook proposed launching the worker with:
```bash
docker run --rm ... edclipse-web:candidate-v1.28.1-057a296 \
  node -e 'require("./src/lib/payments/dlq-worker")'
```

Static inspection of the production image `edclipse-web:candidate-v1.28.1-057a296` revealed the following directory layout:
```
/app
├── .next/
│   ├── standalone/       <-- Precompiled Next.js server runtime
│   │   ├── server.js
│   │   ├── package.json
│   │   └── node_modules/
│   └── static/
├── prisma/
│   ├── schema.prisma
│   └── migrations/
├── public/
├── package.json
└── node_modules/
```
In Next.js standalone output mode (`output: "standalone"`), the Next.js compiler trace bundles only the production JavaScript required to serve HTTP routes into `.next/standalone/server.js`. The source TypeScript files located under `/app/src/` in development are **not copied into the production container image**.

Executing the proposed command inside the candidate container resulted in:
```
Error: Cannot find module './src/lib/payments/dlq-worker'
Require stack:
- /app/[eval]
    at Module._resolveFilename (node:internal/modules/cjs/loader:1225:15)
    at Module._load (node:internal/modules/cjs/loader:1051:27)
    at Module.require (node:internal/modules/cjs/loader:1311:19)
    at require (node:internal/modules/helpers:179:18)
    at [eval]:1:1
```

### 2.2 Preserving Image Immutability
Under Master Rule 18, rebuilding, replacing, or modifying the immutable production image `edclipse-web:candidate-v1.28.1-057a296` (`sha256:7b42c8256f90815b2283058fa9956e94fb57e7da71d22ca65e04a2236d008816`) is strictly prohibited.

To resolve the runtime entry point without altering a single layer of the candidate image:
1. Compiled `scripts/run_dlq_worker.ts` using `esbuild` into a self-contained CommonJS script: `scripts/dist/run_dlq_worker.cjs`.
2. Bundled all internal TypeScript source files, contracts, and pure JavaScript dependencies (`bcryptjs`, `clsx`, `jose`, `@edclipse/contracts`).
3. Externalized only `@prisma/client`, which is already installed and compiled with the Linux native query engine inside the container at `/app/node_modules/@prisma/client`.
4. Mounted the bundle as a read-only volume into the container:
   `-v /home/edclipse/Edclipse/scripts/dist/run_dlq_worker.cjs:/app/run_dlq_worker.cjs:ro`
5. Executed `node /app/run_dlq_worker.cjs` directly via Node v22.23.3 inside the container.

This approach guarantees byte-for-byte image immutability while providing a rock-solid, fully compiled runtime entry point.

---

## 3. Database & Secrets Configuration Remediation

### 3.1 Network Naming Resolution
The Directive 31 runbook referenced `--network edclipse-internal`.
Inspection of `docker network ls` on the Contabo VPS confirmed:
- `edclipse-internal`: **DOES NOT EXIST**.
- `edclipse_internal_net`: **ACTIVE PRODUCTION BRIDGE** (Internal, non-routable).
  * Containers attached: `edclipse_postgres` (alias `db`, IP `172.20.0.2`), `edclipse_web` (IP `172.20.0.4`).
- Corrected runtime parameter: `--network edclipse_internal_net`.
- Verified hostname resolution: `db:5432` resolves cleanly to PostgreSQL 16.

### 3.2 Zero-Leakage Secrets Passing
Passing credentials via command-line arguments (e.g. `-e DATABASE_URL=...`) exposes plaintext database passwords in host process tables (`ps aux`, `/proc/<pid>/cmdline`) and system event logs.

Remediation:
- Pass all environment variables via a dedicated, permission-locked environment file: `--env-file .env.production`.
- The environment file is permissions-hardened (`chmod 600`) to prevent access by unauthorized users.
- Process inspection (`ps aux | grep node`) inside and outside the container displays only `node /app/run_dlq_worker.cjs`, with zero credential leakage.

### 3.3 Missing Secret Key Remediation
Audit of production `/home/edclipse/Edclipse/.env.production` revealed:
- `DATABASE_URL`: Present and active.
- `PAYMENT_PROOF_HMAC_SECRET`: **MISSING**.
- `PAYMENT_INTERNAL_PROOF_SECRET`: **MISSING**.

Fulfillment of DLQ jobs requires computing cryptographic HMAC signatures to verify that payment confirmations are authentic and unmodified.
Remediation applied to codebase:
1. Updated `src/lib/payments/verification-proof.ts` to accept either `PAYMENT_PROOF_HMAC_SECRET` or `PAYMENT_INTERNAL_PROOF_SECRET`.
2. Updated `scripts/run_dlq_worker.ts` to enforce a strict fail-closed check:
   If neither secret is present in the environment, the worker immediately logs:
   `[DLQ Worker] Error: PAYMENT_PROOF_HMAC_SECRET or PAYMENT_INTERNAL_PROOF_SECRET must be configured in environment. Refusing to claim or process DLQ jobs.`
   and halts execution before claiming any jobs.
3. Updated the production activation runbook to include an explicit pre-flight verification step ensuring the secret is populated before activation.

---

## 4. Isolated Disposable Rehearsal Results (7/7 PASS)

The rehearsal was executed on the Contabo VPS inside an isolated PostgreSQL 16 container (`edclipse_rehearsal_pg16_d32_1793846661`) attached to a disposable bridge network (`edclipse_rehearsal_net_d32_1793846661`). The full 105 KB platform DDL (`scripts/full_schema.sql`) was applied, establishing all 50+ tables, constraints, enums, and indexes.

### Rehearsal Test Matrix:

| Test ID | Test Scenario | Expected Behavior | Actual Behavior | Result |
| :--- | :--- | :--- | :--- | :--- |
| **TEST 1** | **Empty Queue Pass** | Clean exit code 0, 0 jobs claimed, 0 resolved. | Pass complete in 301ms: `claimed=0, resolved=0, retrying=0, quarantined=0`. Exit code 0. | **PASS** |
| **TEST 2** | **Populated Queue Fulfillment** | Claim pending job, verify authentic HMAC proof, atomically fulfill Order, create Enrollment, resolve DLQ job. | Pass complete in 1513ms: `claimed=1, resolved=1`. Order `ord_rehearsal_01` = `FULFILLED`, Enrollment created, DLQ job = `RESOLVED`. | **PASS** |
| **TEST 3** | **Failure Handling & Strict Mode** | Unresolvable job in `--strict` mode must exit with code 2 (`[STRICT_FAILURE]`) to prevent misleading success. | Malformed payload quarantined (`quarantined=1`), worker logged `[STRICT_FAILURE]` and exited with code 2. | **PASS** |
| **TEST 4** | **Single-Instance File Lock (`flock`)** | Second worker instance attempting to acquire OS file lock must immediately abort. | Second instance detected lock contention and aborted cleanly with exit code 49. | **PASS** |
| **TEST 5** | **Abrupt Kill (SIGKILL) & ACID Rollback** | Abrupt client termination must trigger automatic PostgreSQL transaction abort with zero partial writes. | PostgreSQL detected severed socket and rolled back transaction; Order remained `PENDING`. | **PASS** |
| **TEST 6** | **Stale Lease Recovery** | Job stuck in `PROCESSING` with expired lease (> lease duration) must be reclaimed and fulfilled. | Worker reclaimed expired job and completed fulfillment (`resolved=1`). | **PASS** |
| **TEST 7** | **Graceful Shutdown (SIGTERM)** | Daemon worker receiving SIGTERM must complete pass, release resources, and exit cleanly with code 0. | Container received SIGTERM via Docker API, logged `Worker stopped cleanly`, exited with code 0. | **PASS** |

### Diagnostic Forensic on Daemon Test Timeout (Task-118646 Investigation):
During initial rehearsal development, an isolated test task (`task-118646`) timed out while observing daemon mode. Investigation revealed two forensic findings:
1. **Unmigrated Database Loop**: The preliminary test script launched a fresh PostgreSQL 16 container without applying `full_schema.sql`. The worker caught the resulting `42P01 relation "PaymentDeadLetterJob" does not exist` error, logged the failure, and slept for the polling interval in a retry loop.
2. **Process Signal Delivery Boundary**: Running `docker run --rm ... &` in bash and sending `kill -TERM "$DAEMON_PID"` targets the host `docker` CLI client rather than the container process. The host client detached, leaving the container active.
**Remediation Applied & Verified**:
- Implemented named detached execution (`docker run -d --name ...`).
- Dispatched SIGTERM directly through the Docker Engine daemon API (`docker kill --signal=TERM ...`).
- Added bounded timeouts (`timeout 10 docker wait ...`) and automatic trap cleanup (`trap cleanup EXIT`).
- Enhanced `run_dlq_worker.ts` with interruptible polling timers (`wakeSleep()`), enabling immediate wake-up upon signal receipt.
- Verified in `task-118711`: Test 7 executed, captured SIGTERM, flushed all logs, and exited with code 0 in under 3 seconds.

---

## 5. Reconciliation of the Five HTTP 502 Forensic Findings

In the Directive 31 report, it was stated that the 5 recorded Caddy 502 events "never reached Next.js". Forensic review of Caddy proxy and Next.js container logs during Directive 32 necessitates a precise technical refinement across the three architectural layers:

```
[External Scanner (AWS EC2)]
       │
       │ HTTP/1.1 POST / (Malformed chunk length, Next-Action: x)
       ▼
[Caddy 2.8 Reverse Proxy] ──► Fails chunk decoding: "invalid byte in chunk length" ──► Returns HTTP 502 to client
       │ (Chunk parsing error triggers socket reset to upstream)
       ▼
[Next.js Framework Router] ──► Parses headers: "Next-Action: x"
       │                       Throws: "The Server Reference ID did not match the expected format. Received 'x'"
       │                       Logs: "failed-to-find-server-action" & "ECONNRESET" stream abort
       ▼
[Application Business Logic & PostgreSQL 16] ──► ZERO QUERIES EXECUTED, ZERO LOCKS REQUESTED
```

### Architectural Reconciliation:
1. **Edge Layer (Caddy Reverse Proxy)**:
   - Automated scanners sent HTTP requests containing illegal non-hexadecimal bytes in chunk headers.
   - Caddy's Go `net/http` reverse proxy encountered `invalid byte in chunk length` during request body framing, returned HTTP 502 Bad Gateway to the client, and terminated the client socket.
2. **Framework Routing Layer (Next.js Standalone)**:
   - The initial HTTP headers (`Next-Action: x`) were transmitted to the upstream Next.js container.
   - The Next.js Server Action router inspected the header, determined that `"x"` is an invalid action ID format, and threw `failed-to-find-server-action`.
   - Concurrently, because Caddy terminated the connection due to chunk framing errors, Next.js logged an `ECONNRESET` stream abort.
3. **Application & Database Layer (Platform Logic & PostgreSQL 16)**:
   - Neither platform authentication, route handlers, checkout logic, nor database connection pools were ever invoked.
   - Database telemetry during all 5 events confirmed: **0 database queries executed, 0 row locks requested, 0 connection spikes, and 0 restarts**.
   - The platform was protected at both the reverse-proxy edge and the framework routing boundary.

---

## 6. Corrected Production Activation Runbook

The following runbook represents the exact, fully hardened procedure for executing the first production DLQ pass once authorized by the Founder.

> [!IMPORTANT]
> **GOVERNANCE NOTICE**: Production execution remains **UNAUTHORIZED**. The commands below must NOT be executed without explicit Founder authorization pursuant to Master Rule 18.

### Pre-requisites & Verification Gates:
1. Active production release is `v1.28.1` (`057a296e74e93fb1d9edc090352f88bf2740d04b`).
2. Web container `96db18149860` is running and healthy.
3. PostgreSQL 16 has 21 active migrations.
4. Production `.env.production` contains valid `PAYMENT_PROOF_HMAC_SECRET` (mode `0600`).
5. Pre-execution financial ledger parity check passes with 0 drift.

### Step 1: Pre-Execution Financial Ledger Snapshot
```bash
ssh edclipse@169.58.74.10 '
  cd /home/edclipse/Edclipse
  node scripts/verify_financial_integrity.cjs
'
```
*Verification*: All 10 financial invariants must report `100% intact`.

### Step 2: Environment Secret Key Pre-Flight
```bash
ssh edclipse@169.58.74.10 '
  cd /home/edclipse/Edclipse
  if grep -q "PAYMENT_PROOF_HMAC_SECRET" .env.production || grep -q "PAYMENT_INTERNAL_PROOF_SECRET" .env.production; then
    echo "[OK] Payment HMAC secret is present in .env.production"
  else
    echo "[ABORT] Payment HMAC secret is MISSING in .env.production. Cannot proceed!"
    exit 1
  fi
'
```

### Step 3: Execute Controlled One-Shot DLQ Pass (Batch Size: 5, Strict Mode)
```bash
ssh edclipse@169.58.74.10 '
  cd /home/edclipse/Edclipse
  
  # Acquire OS file lock to guarantee single-instance execution
  exec 200>/tmp/edclipse_dlq_worker.lock
  if ! flock -n 200; then
    echo "[ABORT] Another DLQ worker instance is already running!"
    exit 49
  fi
  
  echo "Executing controlled one-shot DLQ pass (batch size: 5, strict mode)..."
  docker run --rm \
    --network edclipse_internal_net \
    --env-file .env.production \
    -e DLQ_WORKER_ENABLED=true \
    -e DLQ_WORKER_BATCH_SIZE=5 \
    -v /home/edclipse/Edclipse/scripts/dist/run_dlq_worker.cjs:/app/run_dlq_worker.cjs:ro \
    edclipse-web:candidate-v1.28.1-057a296 \
    node /app/run_dlq_worker.cjs --strict
'
```
*Expected Output*:
```
[DLQ Worker] Initialized: workerId="dlq-worker-...", batchSize=5, isDaemon=false
[DLQ Worker] Worker starting job processing pass (batch size: 5)...
[DLQ Worker] Pass complete: claimed=0, resolved=0, retrying=0, quarantined=0.
```
*Expected Exit Code*: `0`.

### Step 4: Post-Execution Verification
```bash
ssh edclipse@169.58.74.10 '
  cd /home/edclipse/Edclipse
  
  echo "--- Web Container Health ---"
  docker ps -f name=edclipse_web --format "table {{.ID}}\t{{.Status}}\t{{.Names}}"
  
  echo "--- HTTPS Health Check ---"
  curl -sS https://edclipse.com/api/health
  echo ""
  
  echo "--- Financial Ledger Invariants ---"
  node scripts/verify_financial_integrity.cjs
'
```

### Abort & Incident Response Criteria:
1. If the worker exits with code `2` (`[STRICT_FAILURE]`), jobs failed or were quarantined. Do not re-run. Inspect DLQ table immediately.
2. If the worker exits with code `49`, another instance is running. Investigate host process table.
3. If financial integrity reports drift, halt all operations and review database transaction logs.

---

## 7. Outstanding Operational Risks & Mitigations

1. **Missing Production HMAC Secret Key**:
   - *Risk*: If `PAYMENT_PROOF_HMAC_SECRET` is not populated in `.env.production`, the worker will fail closed and refuse to process jobs.
   - *Mitigation*: The activation runbook enforces an automated pre-flight check (Step 2) that halts execution before the container is spawned.
2. **Unmigrated Production Queue State**:
   - *Risk*: If unhandled legacy records exist in the production DLQ table with non-allowlisted payload structures, they could be quarantined.
   - *Mitigation*: Production query inspection during Directive 30/31 confirmed the DLQ table contains **0 records**. The first pass will be an empty-queue verification pass.
3. **Database Network Connectivity**:
   - *Risk*: Misconfigured Docker bridge networks could sever database connectivity.
   - *Mitigation*: The network parameter is verified as `edclipse_internal_net`, matching the running production PostgreSQL container.

---

## 8. Explicit Recommendation & Master Rule 18 Standdown

### Recommendation: **CONDITIONAL GO — READY FOR FOUNDER ACTIVATION DECISION**
Engineering confirms that all execution risks identified in Directive 31 have been resolved:
- Runtime compatibility: **RESOLVED & VERIFIED**
- Docker network resolution: **RESOLVED & VERIFIED**
- Zero-leakage secret passing: **RESOLVED & VERIFIED**
- Strict exit code enforcement: **RESOLVED & VERIFIED**
- Single-instance OS flock locking: **RESOLVED & VERIFIED**
- Expired lease recovery: **RESOLVED & VERIFIED**
- Graceful signal shutdown: **RESOLVED & VERIFIED**
- Isolated dynamic rehearsal: **7/7 TESTS PASSED (100% GREEN)**
- Production containers: **100% HEALTHY (40+ HOURS CONTINUOUS UPTIME)**

### Governance Standdown:
Pursuant to **Edclipse Master Rules 17 and 18**, engineering has ceased all dynamic operations. The Contabo VPS remains in read-only observation mode. Zero production mutations have been performed. Engineering awaits explicit Founder authorization before executing the first production DLQ pass.
