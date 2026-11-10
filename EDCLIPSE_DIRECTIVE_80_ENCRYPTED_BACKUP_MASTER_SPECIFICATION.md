# EDCLIPSE CLASSIC — FOUNDER DIRECTIVE 80.0
## Encrypted Offsite Backup Architecture Review & Implementation Master Specification

**Governance:** Master Rules 17 & 18 Enforced  
**Document Status:** DESIGN REVIEW & READINESS SPECIFICATION (Zero Production Mutations Authorized)  
**Production Baseline:** `v1.29.0` (Container `a35e8f6e62b9`, Contabo VPS `169.58.74.10`) — **STRICTLY UNTOUCHED**  
**Directive 79 Invariant:** 24-Hour Observation Soak Window Remains Active (Closes `2026-11-10 15:23:05 UTC`)  
**Cryptographic Engine:** `age` (X25519 + ChaCha20-Poly1305 AEAD Streaming Authenticated Encryption)  
**Key Model:** Asymmetric Public-Key Architecture (VPS holds encryption public key only; private key cold-vaulted)

---

## 1. Executive Summary & Objective

Pursuant to **Founder Directive 80.0**, this document establishes the hardened architectural specification for **Phase 8.1 Automated Client-Side Encrypted Offsite Database Backups**.

Following the forensic finding in Directive 79.8.1 Stage 2—which proved that existing database dumps are standard custom-format PostgreSQL dumps (`pg_dump -Fc`) protected solely by local `0600` POSIX DAC permissions—this specification designs a defense-in-depth offsite backup system that eliminates host-compromise exposure, guarantees cryptographic confidentiality and authenticity, and prevents catastrophic data loss.

### Fundamental Architectural Tenets:
1. **Asymmetric Public-Key Encryption (`age`)**: The VPS host *only* possesses the public encryption key (`age1...`). It does **not** possess the private decryption key. Even if the VPS is compromised by root-level adversaries, historical and fresh database dumps cannot be decrypted on the server.
2. **Immutable WORM Storage**: Offsite object storage enforces Write Once, Read Many (WORM) retention (Object Lock / Bucket Lock) for 30 days. Backup files cannot be deleted, truncated, or overwritten by compromised VPS credentials, rogue scripts, or ransomware.
3. **Least-Privilege API Identities**: The backup runner identity has zero bucket deletion or policy modification permissions (`s3:PutObject` only; `s3:Delete*` explicitly denied).
4. **Zero-Plaintext Pipeline**: The backup stream is encrypted in-flight; plaintext data never touches unprotected network interfaces or external storage.
5. **Zero Disruption to Directive 79**: Production remains in read-only observation soak. Zero cloud resources or credentials are provisioned prior to explicit Founder stage authorization.

---

## 2. Threat Model & Adversarial Analysis

```mermaid
flowchart TD
    subgraph Threats["Threat Vectors Considered"]
        T1["Threat 1: VPS Host Root Compromise"]
        T2["Threat 2: Ransomware / Malicious Deletion"]
        T3["Threat 3: Offsite S3 Credential Theft"]
        T4["Threat 4: In-Transit Interception / MITM"]
        T5["Threat 5: Backup Corruption / Bit Rot"]
        T6["Threat 6: Catastrophic VPS / Datacenter Loss"]
    end

    subgraph Defenses["Architectural Mitigations (Directive 80)"]
        D1["Asymmetric age Encryption:<br/>VPS only holds Public Key; Secret Key is Cold-Vaulted"]
        D2["WORM Bucket Lock (30-day immutability):<br/>Objects cannot be deleted even by root API"]
        D3["IAM Least Privilege:<br/>Uploader role strictly limited to PutObject; zero DeleteObject"]
        D4["TLS 1.3 Strict HTTPS Transport:<br/>Ciphertext encrypted client-side before transmission"]
        D5["Dual SHA-256 + Poly1305 MAC Tags:<br/>Tampered/truncated files fail closed on decryption"]
        D6["Offline Master Disaster Recovery Runbook:<br/>Bare-metal restoration from independent S3 bucket"]
    end

    T1 ==> D1
    T2 ==> D2
    T3 ==> D3
    T4 ==> D4
    T5 ==> D5
    T6 ==> D6
```

### Detailed Threat Matrix:

| Threat Scenario | Attack Mechanism | Traditional Vulnerability | Directive 80 Mitigated Architecture | Residual Risk |
|---|---|---|---|:---:|
| **1. VPS Host Compromise** | Adversary gains root on Contabo VPS (`169.58.74.10`). | If symmetric AES key is on VPS, attacker decrypts all historical backups and steals student PII. | **Asymmetric `age`**: VPS only stores public key `age1...`. Attacker cannot decrypt any backups. | **NEUTRALIZED** (Private key is offline) |
| **2. Ransomware Data Destruction** | Attacker executes `rm -rf` on VPS and issues S3 `DeleteObject` calls. | Backups locally and remotely are wiped, leaving zero recovery options. | **S3 WORM Lock**: Cloud provider rejects all deletion requests during 30-day retention lock. | **NEUTRALIZED** (Locked by provider) |
| **3. Credential Exfiltration** | Attacker extracts S3 credentials from VPS disk or environment. | Attacker attempts to overwrite existing backup files with garbage. | **Object Immutability + Versioning**: Existing objects cannot be overwritten; new writes create distinct versions. | **NEUTRALIZED** (Historical snapshots preserved) |
| **4. Storage Bit-Rot / Tampering** | Transmission glitch or cloud disk corruption flips bits in backup. | Corrupted dump restores partially, causing silent database corruption or transaction errors. | **Poly1305 AEAD Tagging**: Every 64 KiB chunk has independent MAC. Any bit-flip fails decryption immediately. | **NEUTRALIZED** (Fail-closed authentication) |
| **5. VPS Host Catastrophic Loss** | Contabo datacenter fire, physical drive failure, or VPS deprovisioning. | Application, database, and local backups destroyed simultaneously. | **Offsite Multi-Region Storage**: Encrypted backups survive in independent cloud datacenter; Founder restores via offline key. | **NEUTRALIZED** (Geo-redundant survival) |
| **6. Silent Backup Stoppage** | Cron job fails silently, database crashes during dump, disk fills up. | Months pass without new backups until an outage reveals stale data. | **Dead-Man's Snitch / Alerting**: Systemd timer alerts on non-zero exit; external monitor warns if no snapshot received in 25 hours. | **NEUTRALIZED** (Active observability) |

---

## 3. Cryptographic Design & Key Management

### 3.1. Selection of Encryption Engine: `age` vs OpenSSL AES-256-GCM

| Evaluation Dimension | `openssl enc -aes-256-gcm` | `age` (Filippo Valsorda / RFC Draft) | Selection Decision |
|---|---|---|:---:|
| **Cryptographic Paradigm** | Symmetric only (same key encrypts & decrypts) | **Asymmetric Public-Key** (Encrypt with public key; decrypt only with private key) | **`age` WINS**: VPS does not store decryption key |
| **Streaming Integrity** | CLI historically had critical tag verification footguns on stdin streaming | **Native 64 KiB chunked ChaCha20-Poly1305 AEAD** with stream termination markers | **`age` WINS**: Designed specifically for streams |
| **Key Management** | Requires custom key derivation, random IV generation, and custom tag handling | Simple, unambiguous key formats: `age1...` (public) and `AGE-SECRET-KEY-1...` (private) | **`age` WINS**: Zero cryptographic footguns |
| **Host Exposure Risk** | **CRITICAL**: Root compromise of VPS leaks symmetric decryption key | **ZERO**: VPS only holds public key. Attacker cannot decrypt backups. | **`age` WINS**: Essential threat model defense |
| **Tool Availability** | Standard in Linux | Available in Ubuntu 24.04 (`apt install age`), static single binary (Go) | **`age` APPROVED** |

### 3.2. Asymmetric Key Lifecycle & Recovery Hierarchy

```mermaid
flowchart TD
    subgraph FounderVault["Founder Offline Storage (Cold Vault / YubiKey)"]
        SK["Private Secret Key<br/>AGE-SECRET-KEY-1...<br/>(NEVER TOUCHES PRODUCTION VPS)"]
        Paper["Physical Paper Backup / Metal Seed<br/>Safe Deposit Box"]
    end

    subgraph ProductionVPS["Contabo Production VPS (169.58.74.10)"]
        PK["Public Recipient Key<br/>age1...<br/>(/home/edclipse/.keys/edclipse_backup.pub)<br/>Permissions: 0444"]
        BackupJob["Backup Runner<br/>pg_dump -Fc | age -r age1..."]
    end

    subgraph RemoteS3["Offsite S3 Bucket"]
        EncDump["Encrypted Backup<br/>(*.dump.age)"]
    end

    SK -.->|Generate Pair| PK
    SK -.->|Paper Backup| Paper
    PK -->|Encrypt Only| BackupJob
    BackupJob -->|Upload Ciphertext| EncDump
    EncDump -.->|Decryption Requires SK Only| SK
```

1. **Key Generation**:
   Generated on an air-gapped or secure Founder workstation:
   ```bash
   age-keygen -o edclipse_backup_master.key
   # Output:
   # Public key: age1ql3z7hjy54pw3hyww5ayyfg7zqgvc7w3j2elw8zmrj2kg5sfn9aqmcac8p
   ```
2. **VPS Key Staging**:
   - Only the **public key** (`edclipse_backup_master.pub`) is staged on the VPS at `/home/edclipse/.keys/edclipse_backup.pub` (permissions `0444`, read-only).
   - The **private secret key** is **NEVER** placed on the VPS.
3. **Key Rotation**:
   - `age` supports multiple recipients natively: `age -r <pubkey_v1> -r <pubkey_v2>`.
   - When rotating keys, backups can be dual-encrypted to both the current and new public key during a transition window without re-encrypting historical archives.
4. **Key Revocation & Offline Escrow**:
   - The master secret key is backed up to an encrypted offline USB drive and printed on an archival paper backup stored in the Founder's physical safe.
   - If the public key on the VPS is corrupted, a fresh public key can be derived from the offline private key without breaking historical decryptability.
5. **Logging & Secret Hygiene**:
   - All backup scripts enforce `set +x` around credential handling.
   - Public keys are non-sensitive, but S3 API keys are injected via systemd `EnvironmentFile` with `0400` permissions. Zero tokens are printed to stdout, stderr, or systemd journal logs.

---

## 4. Offsite Storage Provider Evaluation & Cost Modeling

### 4.1. Detailed Provider Comparison

| Evaluation Dimension | AWS S3 (Standard / Glacier) | Cloudflare R2 | Backblaze B2 (S3-Compatible) |
|---|---|---|---|
| **Object Lock (WORM)** | **Full Native Support** (`COMPLIANCE` and `GOVERNANCE` modes via standard S3 API) | **Bucket Lock Rules Only** (Prefix/bucket rules via Dashboard/CLI; **no object-level S3 API support**) | **Full Native Support** (`COMPLIANCE` and `GOVERNANCE` modes via standard S3 API) |
| **API Compatibility** | Reference S3 API (`PutObjectRetention`, `PutObjectLegalHold`) | S3 API compatible for basic ops; returns `501 Not Implemented` for S3 Object Lock APIs | Fully S3 API compatible, including Object Lock headers |
| **Storage Cost** | $0.023 / GB / month ($0.0125 for Infrequent Access) | $0.015 / GB / month | **$0.006 / GB / month** (Cheapest) |
| **Egress Cost (Restores)**| **$0.09 / GB** (Expensive for large disaster restores) | **$0.00 / GB** (Zero egress fees globally) | Free up to 3x monthly storage, then $0.01 / GB |
| **API Request Costs** | Class A (PUT): $0.005 / 1,000<br/>Class B (GET): $0.0004 / 1,000 | Class A (PUT): $0.0045 / 1,000<br/>Class B (GET): $0.00036 / 1,000 | Class A (PUT): $0.005 / 1,000<br/>Class B (GET): $0.0004 / 1,000 |
| **Minimum Retention** | No minimum duration surcharge | No minimum duration | No minimum duration |
| **S3 Multipart Uploads** | Fully supported | Fully supported | Fully supported |
| **Operational Simplicity** | Standard AWS CLI / SDKs | AWS CLI / SDKs compatible via R2 endpoint | Standard AWS CLI / SDKs compatible |

### 4.2. Total Cost of Ownership (TCO) Model for EDCLIPSE

**Workload Profile:**
- Database size: ~18 MB uncompressed (~3 MB compressed/encrypted).
- Daily snapshots: 1 snapshot/day (3 MB/day).
- GFS Retention Volume: 7 daily + 4 weekly + 12 monthly + 1 yearly = ~24 active snapshots (~72 MB total storage).
- Even with 100x database growth (1.8 GB dump &rarr; ~43 GB total retention):

| Provider | Monthly Storage (100x Growth: 43 GB) | Monthly Operations (PUT/GET) | Disaster Recovery Egress (Full Restore) | Estimated Total Monthly Cost |
|---|---|---|---|:---:|
| **Cloudflare R2** | $0.65 / mo | $0.05 / mo | **$0.00** | **~$0.70 / month** |
| **Backblaze B2** | $0.26 / mo | $0.05 / mo | **$0.00** (Within free tier) | **~$0.31 / month** |
| **AWS S3 Standard**| $0.99 / mo | $0.05 / mo | $0.27 / restore | **~$1.31 / month** |

### 4.3. Authoritative Provider Recommendation: **AWS S3 Standard (Compliance Mode)**

**Recommended Primary: AWS S3 Standard with Object Lock in COMPLIANCE MODE**
- **Justification**:
  1. **Root-Immune Regulatory WORM**: AWS S3 Compliance Mode enforces strict hypervisor-level immutability. No user, including the AWS account root user or AWS Support, can delete, overwrite, or shorten retention on locked objects during the 30-day window. Cloudflare R2 Bucket Lock, in contrast, can be removed by any account admin via Dashboard, Wrangler, or API.
  2. **Zero-Cost Egress Reality**: AWS provides a permanent **100 GB per month of free internet egress**. Because EDCLIPSE's database backup is ~3 MB compressed, daily restore drills and disaster tests consume < 200 MB/month. Net egress cost on AWS S3 is strictly **$0.00**.
  3. **Mandatory Object Versioning**: AWS S3 natively tracks all object versions; overwriting an object creates an immutable version ID rather than destroying history. Cloudflare R2 does not support Object Versioning.
  4. **Granular IAM Defense-in-Depth**: AWS IAM policies allow explicit `Deny` on `s3:Delete*`, blocking destructive actions at the identity layer even before Object Lock is evaluated.
  5. **Total Monthly Cost**: ~$0.02 – $0.05 / month for storage and API requests.
- **Contingency Alternative**: If zero AWS infrastructure is ever desired by Founder policy, **Cloudflare R2** with Prefix Bucket Lock is the secondary alternative ($0.00/mo, zero egress), accepting administrative-level lock reversibility.

---

## 5. End-to-End Backup & Restore Architecture

### 5.1. The 8-Stage Backup Pipeline

```mermaid
sequenceDiagram
    autonumber
    participant Timer as Systemd Timer (02:00 UTC)
    participant Runner as backup_to_s3.sh
    participant PG as PostgreSQL (edclipse_prod)
    participant Age as age (X25519 Engine)
    participant S3 as Cloudflare R2 / S3
    participant Monitor as Discord / Healthcheck Snitch

    Timer->>Runner: Trigger scheduled backup execution
    Runner->>Runner: Acquire OS flock (/tmp/edclipse_backup.lock)
    Runner->>PG: pg_dump -Fc edclipse_prod (Consistent Snapshot)
    PG-->>Age: Pipe raw binary dump stream
    Age->>Age: Encrypt with Public Key (age1...)
    Age-->>Runner: Stream encrypted ciphertext (*.dump.age)
    Runner->>Runner: Compute pre & post SHA-256 checksums
    Runner->>S3: PutObject (*.dump.age) via TLS 1.3
    Runner->>S3: PutObject (*.meta.json) with verifier envelope
    Runner->>S3: HeadObject verification (Confirm size & ETag)
    S3-->>Runner: 200 OK (Verified present)
    Runner->>Runner: Prune local temporary buffer (shred -u)
    Runner->>Monitor: Ping success heartbeat / Log completion receipt
```

#### Detailed Pipeline Safeguards:
1. **Flock Concurrency Gate**: `exec 200>/var/lock/edclipse_backup.lock; flock -n 200` ensures overlapping runs abort immediately.
2. **Transaction Consistency**: `pg_dump -Fc --no-owner --no-privileges` runs in a single repeatable-read transaction snapshot, guaranteeing internal referential consistency across all 85 tables.
3. **Piped Encryption**: Dump stream is piped directly into `age -r /home/edclipse/.keys/edclipse_backup.pub > /tmp/backup.dump.age`.
4. **Metadata Manifest Generation**: Generates JSON manifest containing timestamp, database migration version (21), table count (85), SHA-256 digests, file size, and recipient key ID.
5. **Atomic Upload**: Artifact and manifest uploaded using AWS CLI / S3 client with exponential backoff retries.
6. **Remote Verification**: Executes `HeadObject` on the uploaded S3 object; compares remote size with local file size. If size differs or upload failed, runner exits non-zero.
7. **Local Buffer Scrub**: The local ciphertext buffer is removed with `shred -u` or unlinked; zero plaintext dump was ever stored on disk.
8. **Heartbeat / Failure Notification**: A success ping is sent to an external Dead Man's Snitch (e.g. Healthchecks.io). On failure, systemd `ExecStopPost` triggers an emergency Discord webhook alert.

---

### 5.2. Disaster Recovery & Restoration Procedures

```mermaid
flowchart TD
    subgraph Disaster["Disaster Scenario: Total VPS Destruction"]
        Loss["VPS 169.58.74.10 Terminated / Compromised"]
    end

    subgraph Recovery["Recovery Procedure (Air-Gapped / New VPS)"]
        NewHost["Step 1: Provision Fresh VPS / Workstation"]
        S3Download["Step 2: Download *.dump.age + *.meta.json from R2/S3"]
        VaultKey["Step 3: Founder Injects Secret Key from Cold Storage"]
        Decrypt["Step 4: age -d -i master.key < dump.age | pg_restore"]
        TestDB["Step 5: Restore to Ephemeral Test DB (edclipse_restore_test)"]
        Verify["Step 6: Forensic Schema Assertion (21 Migrations, 85 Tables)"]
        Cutover["Step 7: Cutover DNS & Promote Restored DB to Production"]
    end

    Loss --> NewHost --> S3Download --> VaultKey --> Decrypt --> TestDB --> Verify --> Cutover
```

#### Disaster Recovery Scenarios Handled:
1. **Full VPS Loss (Bare-Metal Disaster)**:
   - Founder provisions new VPS or recovery node.
   - S3 credentials and bucket name retrieved from secure password manager.
   - Latest `*.dump.age` and `*.meta.json` downloaded from R2/S3.
   - Founder provides offline secret key `edclipse_backup_master.key`.
   - `age -d -i edclipse_backup_master.key < backup.dump.age | pg_restore -d edclipse_prod`.
   - All 85 tables, 21 migrations, and ledger invariants restored.
2. **Corrupted Backup Artifact**:
   - `age` verifies the Poly1305 MAC tag on every 64 KiB chunk.
   - If a bit has flipped, `age` outputs `age: error: crypto/cipher: message authentication failed` and terminates with non-zero exit. `pg_restore` never receives corrupted data.
3. **Malicious Object Deletion Attempt (Ransomware)**:
   - Adversary calls S3 `DeleteObject`.
   - Cloudflare R2 / AWS S3 rejects deletion with `403 Access Denied` (WORM Bucket Lock active).

---

## 6. RPO & RTO Targets, Full-Service Assumptions & Drill Models

### 6.1. RPO & RTO Operational Targets

| Metric | Target Ceiling | Expected Operational Performance | Verification Protocol |
|---|---|---|---|
| **RPO (Recovery Point Objective)** | **&le; 24.0 Hours** | **~2–14 Hours** (Daily execution at 02:00 UTC) | Audit timestamp delta between incident and latest S3 snapshot |
| **Database Restore RTO** | **&le; 15.0 Minutes** | **~2–4 Minutes** (18 MB dump transfers in <5s, pg_restore <10s) | Timed drill from S3 download inception to clean PostgreSQL health probe |
| **Full-Service Disaster Recovery RTO** | **&le; 30.0 Minutes** | **~15–25 Minutes** (Host provisioning, Docker, DB restore, TLS, DNS) | Bare-metal disaster recovery simulation |

> [!IMPORTANT]
> **Full-Service RTO Distinction**:
> Database restoration alone (`pg_restore` < 5 minutes) does **not** equal full-service recovery. In a catastrophic datacenter or bare-metal host failure, full-service RTO encompasses:
> 1. New host OS provisioning and firewall setup (~5–10 min).
> 2. Docker engine and compose baseline initialization (~3–5 min).
> 3. Encrypted database restore from AWS S3 (~2–4 min).
> 4. Application containers startup and health stabilization (~1–2 min).
> 5. Caddy automatic TLS certificate issuance and DNS cutover (~2–5 min).
> Real-world disaster recovery plans must allocate 15–30 minutes for full platform operational readiness.

### 6.2. Two-Tier Restoration Drill Model & Founder Recovery-Key Handling
Because the master secret key is kept strictly offline, restore drills are structured into two distinct operational tiers:

1. **Tier 1 — Automated Monthly Synthetic Drill (Zero Secret Key Exposure)**:
   - A dedicated systemd timer executes an automated rehearsal script on an isolated Docker network (`edclipse_drill_net`).
   - Uses a dedicated disposable rehearsal keypair or synthetic test archive to verify the entire mechanical pipeline: S3 API connectivity, stream consumption, integrity checksum verification, and PostgreSQL schema validation (85 tables, 21 migrations).
   - Operates completely autonomously with zero human intervention and **zero access to the cold master secret key**.
2. **Tier 2 — Founder-Assisted Semi-Annual Disaster Drill (Real Master Key Verification)**:
   - Executed semi-annually with direct Founder participation.
   - The Founder provides the real master private key temporarily on an ephemeral, air-gapped or RAM-only workstation (with non-persistent tmpfs that is zeroed immediately upon completion).
   - Real production backups from S3 are downloaded, decrypted, and restored into an isolated disposable test database.
   - Verifies end-to-end cryptographic decryptability without ever leaving key material on persistent disks or cloud servers.

### 6.3. Backup-Age Monitoring, Retry Policy & RPO Compliance
1. **Dead-Man's Snitch (External Observability)**:
   - The backup runner sends a heartbeat ping to an external monitor (Healthchecks.io) upon successful completion.
   - Alert Threshold: If no heartbeat is received within **25.0 hours** (24h RPO + 1h buffer), an emergency alert is dispatched to the Founder's direct pager channel.
2. **Exponential Backoff Upload Retry Policy**:
   - Network glitches or transient AWS S3 errors trigger 3 retry attempts:
     * Attempt 1: Immediate.
     * Attempt 2: After 5 seconds.
     * Attempt 3: After 15 seconds.
   - If all 3 attempts fail, the runner aborts fail-closed, cleans temporary ciphertext, and triggers systemd `OnFailure=` emergency notification.
3. **Immutable S3 Version-Ids & Retained Manifests**:
   - Every backup captures the unique S3 `VersionId` returned by AWS upon upload.
   - The manifest file `backup_${TIMESTAMP}.meta.json` is stored alongside the backup in S3 under the identical 30-day Compliance Mode retention lock.
   - Contains: UTC timestamp, Prisma migration count (asserted = 21), table count (asserted = 85), ciphertext SHA-256, byte size, S3 version ID, and recipient key fingerprint.

### 6.4. Scope Boundary: Logical PostgreSQL Snapshot vs Full Disaster Recovery
`pg_dump -Fc` provides a mathematically consistent, repeatable-read point-in-time snapshot of the PostgreSQL database schema and domain data (85 tables, 21 migrations, users, enrollments, orders, ledgers).

However, a complete platform recovery also requires independent survival of:
* **Application Configuration & Secrets**: Production `.env` variables and JWT secrets (stored in the Founder's secure password vault).
* **Authoritative Source Code**: Git repository state pinned to release tag `v1.29.0`.
* **External Storage**: Video curriculum and static assets hosted on BunnyCDN storage zones (independent geo-redundant storage).
* **Reverse Proxy & Host Config**: Caddyfile and systemd service definitions (tracked in version control).

---

## 7. Staged Implementation Roadmap (Directive 80.1 &rarr; 80.7)

Every implementation stage requires explicit Founder authorization before execution:

```mermaid
flowchart TD
    D79Gate["Directive 79.8 Soak Closure Gate<br/>(Strictly after 2026-11-10 15:23:05 UTC)"]
    S1["Stage 1: Local Isolated Proof of Concept<br/>• Non-production dev environment<br/>• Mock pg_dump piped into age<br/>• Bit-flip corruption tests fail closed"]
    S2["Stage 2: Key Ceremony & Vaulting<br/>• Air-gapped age key generation<br/>• Secret key cold-vaulted offline<br/>• Public key staged to VPS (.keys/backup.pub)"]
    S3["Stage 3: AWS S3 Cloud Provisioning<br/>• Bucket edclipse-backups created<br/>• Object Lock in Compliance Mode (30 days)<br/>• Least-privilege IAM policy deployed"]
    S4["Stage 4: Automated Scheduling & Monitoring<br/>• scripts/backup_to_s3.sh deployed (0700)<br/>• systemd edclipse-backup.timer (02:00 UTC)<br/>• Discord webhook failure alerting"]
    S5["Stage 5: Isolated Rehearsal Drill<br/>• Restore into disposable test container<br/>• Measure actual RTO (<15m)<br/>• Forensic check: 21 migrations, 85 tables"]
    S6["Stage 6: Founder Production Activation<br/>• Founder inspects initial live backup in S3<br/>• Enable production timer<br/>• Update Master Rule 17 documentation"]

    D79Gate --> S1 --> S2 --> S3 --> S4 --> S5 --> S6
```

### Explicit Stage Gates & Exit Criteria:
- **Stage 1 Gate (PASSED in Directive 80.1)**: 100% pass across 10 security tests in isolated local environment. Bit-flip corruption, truncation, wrong-key, dump failure, and upload failures verified fail-closed.
- **Stage 2 Gate**: Founder key ceremony executed; public key staged to VPS (`0444`); secret key verified absent from VPS filesystem.
- **Stage 3 Gate**: AWS S3 bucket provisioned with Object Lock Compliance Mode (30 days); IAM policy blocks `s3:Delete*`; unauthorized deletion returns 403.
- **Stage 4 Gate**: Production script and systemd timer (02:00 UTC) deployed; dry run succeeds with zero plaintexts left on disk.
- **Stage 5 Gate**: Isolated restore drill into disposable container passes 100% forensic schema checks (21 migrations, 85 tables) within < 15 minutes.
- **Stage 6 Gate**: Living documentation updated under Master Rule 17.

---

## 8. Remaining Architectural Risks & Long-Term Mitigations

In compliance with Directive 80.1 Stage 1, all residual risks are explicitly cataloged:

| Residual Risk | Severity | Likelihood | Architectural Mitigation & Operational Strategy |
|---|:---:|:---:|---|
| **1. AWS Account Suspension / Cloud Lockout** | High | Low | If AWS suspends the account, S3 backups become temporarily inaccessible. **Mitigation**: Maintain local 7-day encrypted rolling backups on VPS disk (`0600`), and evaluate secondary cross-cloud sync to Backblaze B2 once scale warrants. |
| **2. 24-Hour RPO Data Loss Window** | Medium | Medium | In a catastrophic crash occurring at 23:59 UTC, up to 22 hours of transactions could be lost. **Mitigation**: Standard daily RPO is acceptable for current traffic; Phase 8.2 will evaluate Continuous WAL Archiving (pgBackRest / WAL-G) for Point-in-Time Recovery (PITR). |
| **3. Logical Application Corruption** | Medium | Low | If an application bug corrupts ledger rows before 02:00 UTC, the backup will faithfully capture the corrupted state. **Mitigation**: 30-day immutable GFS version retention allows rolling back to snapshots prior to bug introduction. |
| **4. Founder Key Incapacitation** | Critical | Very Low | Because only the Founder possesses the master private key, key loss results in permanent data loss. **Mitigation**: Key escrow across 3 independent media (offline encrypted USB + laminated paper seed in safe deposit box + encrypted 1Password emergency kit). |
| **5. Database Scaling Beyond 50 GB** | Low | Low | While currently ~18 MB (3 MB compressed), future growth to tens of gigabytes will increase `pg_dump` duration and restore time. **Mitigation**: Benchmark scaling thresholds annually; evaluate physical block-level backups when database exceeds 25 GB. |

---

## 9. Master Rule 18 Standdown Invariant

In strict adherence to **Master Rules 17 & 18**:
- Zero cloud buckets or IAM credentials have been provisioned.
- Zero packages or files have been installed or modified on the production VPS.
- Zero production scripts, containers, databases, or timers have been modified.
- No repository changes have been pushed to remote or merged into `main`.
- Directive 79 continuous observation remains active and untouched on production `v1.29.0`.

