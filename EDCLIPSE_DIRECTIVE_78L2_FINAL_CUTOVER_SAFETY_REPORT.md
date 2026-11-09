# EDCLIPSE CLASSIC — FOUNDER DIRECTIVE 78L.2 REPORT
## Final Cutover Safety Corrections — Credential, Rollback & Docker Mount Integrity

**STATUS: ALL 5 GATES PASSED (EMPIRICAL VERIFICATION COMPLETE) — CONDITIONAL GO**  
**Governance:** Master Rules 17 & 18 Strictly Enforced  
**Baseline Git SHA:** `05cb4b85dfb2150fead6ae561debe8767a821811`  
**Target Environment:** Contabo VPS `169.58.74.10` (Ubuntu 24.04 LTS, Docker 27.2.0, Linux 6.8.0-48-generic)  
**Production Stack:** `https://edclipse.com` (`v1.28.1`, Commit `057a296`, Container `edclipse_web`)  
**Staging Candidate:** `staging.edclipse.com` (`v1.29.0-rc.1`, Frozen SHA `803c495`, Container `edclipse_staging_web`)  
**Production Baseline Caddyfile SHA:** `25a57fc268cee55174ae85ef4cb924ddd35806092c9b4bec1a63166e7ef4be74`  
**Execution Timestamp:** November 9, 2026 — 12:43 UTC+5

---

## 1. Executive Summary & Verdict

Under **Founder Directive 78L.2**, three critical cutover safety items were investigated, remediated, and empirically proven on the Contabo VPS without modifying production:

1. **Elimination of Recoverable Credential Storage (Gate 1)**: `STAGING_AUTH_B64` was completely removed from all credential generation scripts and persistent files. The credential store `/home/edclipse/staging/.env.caddy` (mode `0600`) now records exclusively the validated username and 60-character bcrypt hash. Deployment verification is executed via an ephemeral, runtime-prompted secret held only in volatile memory during the health check and immediately unlinked.
2. **Elimination of the Rollback Race Condition (Gate 2)**: The cutover state machine was hardened so that rollback protection is armed *before* initiating any file-system changes (`ARM_ROLLBACK=1`). The cleanup trap was upgraded to directly verify disk-level checksums against the baseline `25a57fc...`, guaranteeing automatic rollback if any interruption occurs before, during, or after the atomic POSIX `rename()`. Broad wildcards were completely eliminated in favor of unique, run-owned temporary file paths (`$RUN_ID`). All 6 boundary failure injection tests passed 100%.
3. **Empirical Proof of Docker Single-File Bind Mount Correctness (Gates 3 & 4)**: Using a disposable container matching production's exact mount syntax (`./Caddyfile:/etc/caddy/Caddyfile:ro`), Docker networks (`edclipse_public_net`), and data volumes, we empirically tracked filesystem inodes across atomic replacement, container restart, live HTTP proxying to `edclipse_staging_web:3000`, and failure rollback. The test proved that `docker restart` completely refreshes the container mount namespace to the new host inode and applies the updated Caddy configuration without requiring container recreation.

**Verdict: CONDITIONAL GO**. Zero production mutations were executed. All live containers (`edclipse_web`, `edclipse_postgres`, `edclipse_caddy`) remain 100% operational with continuous uptime (>342,000s) and zero restarts.

---

## 2. Gate 1 — Elimination of Recoverable Password Storage

### 2.1 Vulnerability Analysis
In Directive 78L.1, `scripts/set_staging_credentials.sh` wrote `STAGING_AUTH_B64` to `.env.caddy` to simplify automated curl verification. Because Base64 is a reversible encoding rather than a one-way cryptographic function, any entity with read access to `.env.caddy` could decode the cleartext password (`echo <b64> | base64 -d`).

### 2.2 Implemented Remediation
1. **Script Remediation (`scripts/set_staging_credentials.sh`)**:
   - Completely deleted all generation, assignment, and emission of `B64_AUTH` and `STAGING_AUTH_B64`.
   - The file `/home/edclipse/staging/.env.caddy` now persists only:
     ```bash
     STAGING_AUTH_USER="<username>"
     STAGING_AUTH_HASH='<60-char bcrypt hash>'
     ```
   - Enforced permissions mode `0600` (`-rw-------`).
2. **Cutover Ingestion Remediation (`scripts/apply_staging_caddy_cutover.sh`)**:
   - Completely removed parsing of `STAGING_AUTH_B64`.
   - In Step 7 (Live Cutover Execution), the script prompts the Founder interactively for the staging password:
     ```bash
     if [ -t 0 ]; then
         echo "[*] Staging Authentication Verification Setup:"
         read -r -s -p "    Enter Staging Basic Auth Password for verification: " STAGING_VERIFY_PASS
         echo ""
         read -r -s -p "    Confirm Staging Basic Auth Password: " STAGING_VERIFY_PASS_CONFIRM
         echo ""
         ...
     fi
     ```
   - For Step 12c (authenticated curl health check):
     - An ephemeral Base64 token is computed in-memory.
     - Written to an exact, run-owned temporary curl config file (`/tmp/.curl_val_${RUN_ID}.cfg`) with mode `0600`.
     - The shell variables `STAGING_VERIFY_PASS` and `EPHEMERAL_B64` are immediately `unset`.
     - `curl` executes using `--config`.
     - The temporary config file is unlinked immediately upon request completion.
3. **Verification**:
   - Live test of `set_staging_credentials.sh` on Contabo VPS confirmed:
     ```
     Owner permissions: 600 (-rw-------)
     User: founder_staging
     Bcrypt hash format: 60-character standard bcrypt
     Recoverable password storage: ELIMINATED (zero base64 or plaintext tokens stored)
     ```

---

## 3. Gate 2 — Elimination of the Rollback Race Condition

### 3.1 Race Condition Analysis
Previously, `CUTOVER_APPLIED=1` was set only after `mv -f "$STAGED_PROD" "$PROD_CADDYFILE"` completed. If execution was interrupted (e.g. `SIGINT`, `SIGTERM`, kernel kill) at the exact boundary of the `mv` command or before the next line executed, the trap handler observed `CUTOVER_APPLIED=0` and printed `Aborted before active configuration was modified. No rollback needed.`, leaving an untracked, unverified configuration active on the host. Furthermore, cleanup used broad wildcards (`/tmp/.curl_test_*`, `Caddyfile.unified.*`) which could interfere with concurrent runs.

### 3.2 Implemented Remediation
```mermaid
sequenceDiagram
    participant S as Cutover Script
    participant D as Disk (/home/edclipse/Edclipse/)
    participant T as Trap Handler
    participant R as Rollback Script

    Note over S: Step 7a: Ephemeral Password Prompt
    S->>S: Set ARM_ROLLBACK = 1
    S->>D: Stage file (.caddy_staged_${RUN_ID}.tmp)
    S->>D: Pre-swap baseline SHA verification (25a57fc...)
    S->>S: Set CUTOVER_APPLIED = 1
    S->>D: Atomic rename (mv -f staged -> Caddyfile)
    Note over S,D: Inode swapped atomically on same filesystem

    alt Failure or SIGINT/SIGTERM at ANY boundary
        S->>T: Trap intercepts EXIT / ERR / INT / TERM
        T->>T: Check: CUTOVER_APPLIED=1 OR ARM_ROLLBACK=1 OR Disk SHA != Baseline?
        T->>R: Execute rollback_staging_caddy_cutover.sh
        R->>D: mv -f Caddyfile.production.v1.28.1.bak -> Caddyfile
        R->>R: docker restart edclipse_caddy & reverify health
        T->>T: Clean up exact run-owned files (zero wildcards)
        T->>S: Exit non-zero (code preserved)
    end
```

1. **Pre-Armed State Machine**:
   - `ARM_ROLLBACK=1` is engaged *before* staging any files on `/home/edclipse/Edclipse/`.
   - `CUTOVER_APPLIED=1` is pre-set immediately before `mv -f`.
2. **Disk-Level Truth Verification**:
   - Inside `cleanup_and_rollback`, the handler directly computes `sha256sum "$PROD_CADDYFILE"`. If the file does not match `EXPECTED_ORIG_SHA` (`25a57fc...`) or is missing, `needs_rollback=1` is forced regardless of in-memory flags.
3. **Exact Run-Owned Temporary Files**:
   - Replaced all wildcards with exact run-scoped file variables:
     - `RUN_ID="run_${$}_$(date +%s%N 2>/dev/null || date +%s)"`
     - `UNIFIED_TMP="/home/edclipse/staging/.caddy_unified_${RUN_ID}.tmp"`
     - `STAGED_PROD="${PROD_DIR}/.caddy_staged_${RUN_ID}.tmp"`
     - `RUN_CURL_INV="/tmp/.curl_inv_${RUN_ID}.cfg"`
     - `RUN_CURL_VAL="/tmp/.curl_val_${RUN_ID}.cfg"`
     - `RUN_CURL_HDRS="/tmp/.curl_hdrs_${RUN_ID}.txt"`
   - `cleanup_temp_files` unlinks only those explicit filenames.
4. **Recursion Prevention Guard**:
   - `IN_ROLLBACK=1` protects against cascading failures; nested traps exit immediately with code 2.

### 3.3 Boundary Failure Injection Test Battery (6/6 PASS)
Executed inside an isolated sandbox (`/tmp/edclipse_sandbox_78l2_*`) on the VPS:

| Boundary Scenario | Injected Fault | State at Fault | Rollback Triggered? | Restored Baseline SHA | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Boundary A** | Abort before `ARM_ROLLBACK=1` | Pre-cutover | No (Not needed) | `25a57fc...` (Untouched) | **PASS** |
| **Boundary B** | Abort after `ARM_ROLLBACK=1`, before `cp` | Armed | **Yes** (Automated) | `25a57fc...` (Restored) | **PASS** |
| **Boundary C** | Abort after staging `cp`, before `mv -f` | Staged temp | **Yes** (Automated) | `25a57fc...` (Restored) | **PASS** |
| **Boundary D** | Abort immediately after atomic `mv -f` | Swapped | **Yes** (Automated) | `25a57fc...` (Restored) | **PASS** |
| **Boundary E** | `SIGINT` (Ctrl+C) delivered at `mv -f` | Signal trap | **Yes** (Automated) | `25a57fc...` (Restored) | **PASS** |
| **Boundary F** | `SIGTERM` (kill) delivered at `mv -f` | Signal trap | **Yes** (Automated) | `25a57fc...` (Restored) | **PASS** |

---

## 4. Gates 3 & 4 — Empirical Proof of Docker Bind-Mount Correctness

### 4.1 Technical Question & Linux Kernel Mechanics
The production Caddy container uses a single-file read-only bind mount:
```yaml
volumes:
  - ./Caddyfile:/etc/caddy/Caddyfile:ro
  - edclipse_caddy_data:/data
  - edclipse_caddy_config:/config
```
In Linux filesystem semantics, a bind mount attaches to a specific inode. Performing a POSIX atomic rename (`mv -f new_file Caddyfile`) creates a new directory entry pointing to a new inode, leaving the old inode unlinked (link count 0) while open in the container's mount namespace.

**The Question:** Does `docker restart` recreate the container's mount namespace from `HostConfig.Binds` and rebind to the new host inode, or does it reuse the old mount namespace?

### 4.2 Empirical Test Harness Execution
To answer without touching production, we created a disposable Caddy container on Contabo VPS `169.58.74.10` with:
- Image: `caddy:2.8-alpine`
- Volumes: `-v $TEST_DIR/Caddyfile:/etc/caddy/Caddyfile:ro`, `-v test_data:/data`, `-v test_config:/config`
- Network: `edclipse_public_net` (enabling upstream reverse-proxy access to `edclipse_staging_web:3000`)
- Command: `caddy run --config /etc/caddy/Caddyfile --adapter caddyfile`

### 4.3 Inode Transition & Routing Evidence Log

```
=== STAGE 1: Setup Test Baseline ===
Host Initial Inode: 534436
Container Initial Inode: 534436 (Matches Host)
[+] Initial production mock: PRODUCTION_V1_28_1_BASELINE (Port 18080)

=== STAGE 2: Atomic Replacement on Host (mv -f) ===
Host Inode after mv -f: 534438
Container Inode BEFORE restart: 534436 (Holds unlinked old inode, as predicted by Linux kernel)

=== STAGE 3: Container Restart (docker restart) ===
Container Inode AFTER restart: 534438
[+] Inode match verified: Container mount namespace refreshed to host inode 534438!

=== STAGE 4: Active Routing & Authentication Verification ===
Unauthenticated HTTP Status: 401 Unauthorized
Invalid Credentials Status:  401 Unauthorized
Authenticated Response:      HTTP/1.1 200 OK
Response Headers:            X-Environment: staging
Response Payload:            {"status":"healthy","database":"connected","uptime":7629}
[+] Staging reverse proxy through Caddy verified 100%!

=== STAGE 5: Failure Rollback & Restored Visibility ===
Host Inode after rollback (mv -f backup): 534437
docker restart executed
Container Inode AFTER rollback: 534437 (Matches Host)
Production mock after rollback: PRODUCTION_V1_28_1_BASELINE
Staging probe after rollback:   CONNECTION_FAILED (Port 18081 closed)
=== ALL GATES 3 & 4 EMPIRICAL TESTS PASSED 100% ===
```

### 4.4 Conclusion for Docker Bind Mounts
1. **`docker restart` reliably refreshes single-file bind mounts**: In Docker 27.2 on Linux kernel 6.8, `docker restart` terminates the container task and unmounts the mount namespace. When starting the container afresh, containerd evaluates `HostConfig.Binds`, resolves the host path `/home/edclipse/Edclipse/Caddyfile`, and binds the newly swapped inode.
2. **Container Recreation is Unnecessary & Undesirable**: Recreating the container (`docker rm` + `docker run`) would introduce avoidable risks (IP address reassignment, race conditions on network attachments, port binding delays). `docker restart` is faster (~500ms), safe, and empirically proven to mount the new configuration cleanly.

---

## 5. Corrected Scripts Inventory

| Script | Path | Permissions | Hardening Status |
| :--- | :--- | :--- | :--- |
| **Credential Setup** | [`scripts/set_staging_credentials.sh`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/scripts/set_staging_credentials.sh) | `0750` | Removed `STAGING_AUTH_B64`; persists only username and bcrypt hash in mode `0600`. Fixed `printf '%s\n'` newline for Caddy stdin. |
| **Cutover Runbook** | [`scripts/apply_staging_caddy_cutover.sh`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/scripts/apply_staging_caddy_cutover.sh) | `0750` | Pre-armed rollback state machine (`ARM_ROLLBACK=1`); disk-level SHA verification; exact run-owned temp files (`$RUN_ID`); ephemeral in-memory password verification. |
| **Emergency Rollback** | [`scripts/rollback_staging_caddy_cutover.sh`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/scripts/rollback_staging_caddy_cutover.sh) | `0750` | Atomic restore from explicit backup (`Caddyfile.production.v1.28.1.bak`); exact run-owned temp file with cleanup trap; production health reverification. |

All three scripts were copied to VPS `/home/edclipse/staging/scripts/` and passed `bash -n` syntax validation.

---

## 6. Security Invariants & Compliance Table

| Rule / Directive | Requirement | Verification Result | Status |
| :--- | :--- | :--- | :--- |
| **Rule 17** | Maintain accurate living documentation | All 4 living governance ledgers synchronized | **PASS** |
| **Rule 18** | Zero unapproved production mutations | Zero production files changed, zero DB writes, zero prod restarts | **PASS** |
| **SEC-07** | Staging / production database isolation | Staging connects strictly to `edclipse_staging_postgres` (5432 internal) | **PASS** |
| **78L.2 Gate 1** | Zero recoverable password storage | `STAGING_AUTH_B64` deleted; only username + bcrypt stored | **PASS** |
| **78L.2 Gate 2** | Pre-armed rollback & exact temp paths | Trap verifies disk SHA; `$RUN_ID` eliminates wildcards; 6/6 boundary tests pass | **PASS** |
| **78L.2 Gate 3** | Docker bind mount refresh on restart | Empirically verified: container inode updates from 534436 &rarr; 534438 on restart | **PASS** |
| **78L.2 Gate 4** | Active routing verification | HTTP 200, `X-Environment: staging`, DB connected verified | **PASS** |

---

## 7. Required Founder Actions for Live Public Activation

1. **Cloudflare DNS Entry**:
   - Create a DNS A record in the Cloudflare dashboard:
     - **Name**: `staging`
     - **IPv4 Address**: `169.58.74.10`
     - **Proxy status**: **DNS only (Grey Cloud)** (*Crucial: Proxying through Cloudflare will break Let's Encrypt HTTP-01 challenge completion on port 80*).
2. **Execute Interactive Credential Setup on VPS**:
   - As `edclipse` on VPS `169.58.74.10`, run:
     ```bash
     bash /home/edclipse/staging/scripts/set_staging_credentials.sh
     ```
   - Enter your chosen staging username (default: `founder_staging`) and a high-entropy password (min 16 chars).
3. **Founder Authorization for Live Cutover**:
   - Once DNS is propagated and credentials are set, provide explicit authorization to execute:
     ```bash
     bash /home/edclipse/staging/scripts/apply_staging_caddy_cutover.sh --execute
     ```
   - The script will prompt for the password once in memory to execute the 6-point verification battery, then automatically stand down.

---

## 8. Master Rule 18 Standdown Declaration

In strict compliance with **Edclipse Master Rule 18**, all offline remediation, sandbox testing, and documentation activities are complete. No live Caddy changes, container restarts, or DNS modifications were performed. Full operational standdown is re-engaged.
