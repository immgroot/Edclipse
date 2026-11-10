# EDCLIPSE CLASSIC — FOUNDER DIRECTIVE 80.0.1
## Final Backup Architecture Validation & Implementation Readiness Report

**Governance:** Master Rules 17 & 18 Enforced  
**Document Status:** FINAL ARCHITECTURAL VALIDATION & READINESS PACKAGE  
**Production Baseline:** `v1.29.0` (Container `a35e8f6e62b9`, Contabo VPS `169.58.74.10`) — **STRICTLY UNTOUCHED**  
**Directive 79 Invariant:** 24-Hour Observation Soak Active (Inception `2026-11-09 15:23:05 UTC`; Boundary `2026-11-10 15:23:05 UTC`)  
**Recommended Storage Provider:** **AWS S3 Standard with Object Lock in COMPLIANCE MODE**  
**Cryptographic Engine:** `age` (X25519 + ChaCha20-Poly1305 AEAD Streaming Authenticated Encryption)  
**Recommendation:** **CONDITIONAL GO** for Phase 8.1 Development (Execution staged post-Directive 79 soak closure)  

---

## 1. Executive Summary & Scope

Pursuant to **Founder Directive 80.0.1**, this report presents the rigorous architectural validation and implementation readiness assessment for **Phase 8.1 Automated Client-Side Encrypted Offsite Database Backups**.

Following the forensic finding in Directive 79.8.1 Stage 2—which proved that existing database dumps are standard unencrypted custom-format PostgreSQL dumps (`pg_dump -Fc`) protected solely by local `0600` POSIX DAC permissions—this review finalizes the technical design, resolves the storage provider trade-off, details disaster recovery workflows across 6 adversarial failure vectors, and establishes a phased implementation plan with strict safety gates.

### Core Architecture Invariants Validated:
1. **Asymmetric Key Separation**: The production VPS holds **only the public encryption key** (`age1...`). Decryption key (`AGE-SECRET-KEY-1...`) remains air-gapped on the Founder's offline vault. A root compromise of the production VPS provides zero capability to decrypt any backup.
2. **True Regulatory WORM Immutability**: AWS S3 Object Lock in **Compliance Mode** enforces Write Once, Read Many retention for 30 days. Objects cannot be overwritten, altered, or deleted by any identity, including the AWS account root user or AWS Support.
3. **Zero Plaintext In-Transit or At-Rest**: The backup pipeline streams binary PostgreSQL dumps directly through `age` authenticated encryption in memory/pipe. No unencrypted dump file ever touches persistent host storage or network interfaces.
4. **Non-Destructive Observation Coexistence**: Zero cloud resources have been provisioned and zero production containers have been modified. Directive 79 continuous observation soak remains active and uninterrupted.

---

## 2. Stage 1 — Verification of Backup Cryptographic Design

```mermaid
flowchart LR
    subgraph Host["Contabo Production VPS (169.58.74.10)"]
        direction TB
        PG["PostgreSQL 16 Engine<br/>(edclipse_prod)"]
        Dump["pg_dump -Fc<br/>(Repeatable Read Snapshot)"]
        Pipe["Unix Pipe (In-Memory)"]
        Age["age v1.2+ CLI<br/>(X25519 + ChaCha20-Poly1305)"]
        PubKey["Public Key: age1...<br/>(/home/edclipse/.keys/edclipse_backup.pub)<br/>Permissions: 0444 (Read-Only)"]
        Ciphertext["Encrypted Buffer<br/>(/tmp/backup_*.dump.age)<br/>Permissions: 0600"]
        Shred["shred -u<br/>(Instant Buffer Purge)"]
    end

    subgraph AWS["AWS S3 Cloud Infrastructure"]
        S3Bucket["s3://edclipse-backups/backups/<br/>(Object Lock: COMPLIANCE MODE)<br/>30-Day Mandatory Retention"]
        Manifest["Metadata Manifest<br/>(*.meta.json)"]
    end

    subgraph OfflineVault["Founder Offline Cold Vault"]
        SecKey["Master Private Secret Key<br/>AGE-SECRET-KEY-1...<br/>(NEVER TOUCHES PRODUCTION VPS)"]
        PaperSeed["Laminated Paper / Metal Backup<br/>(Physical Safe)"]
    end

    PG -->|Snapshot| Dump
    Dump --> Pipe
    PubKey --> Age
    Pipe --> Age
    Age --> Ciphertext
    Ciphertext -->|TLS 1.3 Upload| S3Bucket
    Ciphertext --> Shred
    Ciphertext -.->|Decryption Requires SK Only| SecKey
    SecKey -.-> PaperSeed
```

### 2.1. Cryptographic Primitive Verification (`age`)
* **Specification**: Filippo Valsorda / RFC Draft specification (`age-encryption.org/v1`).
* **Key Exchange**: X25519 (Curve25519 Diffie-Hellman) for asymmetric recipient key encapsulation.
* **Payload Cipher**: ChaCha20-Poly1305 AEAD in 64 KiB independent chunks.
* **Stream Integrity & Anti-Truncation**:
  * Each 64 KiB chunk contains an independent 16-byte Poly1305 MAC tag calculated over the ciphertext chunk and chunk sequence counter.
  * The final chunk is flagged with an explicit terminator byte (`0x01` instead of `0x00`).
  * **Fail-Closed Authenticity**: If any byte is modified, swapped, reordered, or truncated, `age -d` immediately aborts with exit code `1` and emits:
    ```
    age: error: crypto/cipher: message authentication failed
    ```
  * Corrupted data is never passed to `pg_restore`.

### 2.2. Asymmetric Key Separation & Vaulting Hierarchy
* **VPS Key Staging**:
  * Location: `/home/edclipse/.keys/edclipse_backup.pub`
  * Format: Public Bech32 string (`age1ql3z...`)
  * Ownership: `edclipse:edclipse`, permissions `0444` (read-only).
* **Master Secret Key Cold Vaulting**:
  * Location: Stored **exclusively offline** on Founder's air-gapped storage media (encrypted USB drive / YubiKey hardware token).
  * Redundant Physical Escrow: Laminated paper backup or stamped metal seed stored in a secure physical safe.
  * Invariant: The secret key **never** touches the production VPS filesystem, memory, or environment variables.

### 2.3. Key Generation & Seamless Rotation Procedures
* **Air-Gapped Key Generation**:
  ```bash
  # Executed on an offline / secure Founder workstation
  age-keygen -o edclipse_backup_master_v1.key
  # Derives public recipient:
  age-keygen -y edclipse_backup_master_v1.key > edclipse_backup_master_v1.pub
  ```
* **Dual-Recipient Rotation Window**:
  * `age` natively supports multiple recipient flags in a single command without performance penalty:
    ```bash
    age -r "$(cat v1.pub)" -r "$(cat v2.pub)"
    ```
  * During a planned key rotation, backups are encrypted to both the existing and new public keys.
  * After verifying test restores with the new key in a sandboxed drill, `v1.pub` is retired from the VPS.
  * Historical archives encrypted under `v1.pub` remain safely restorable via the vaulted `v1.key` throughout the 30-day retention window.

### 2.4. Zero-Plaintext Streaming Pipeline
* The backup script executes `pg_dump` and pipes stdout directly into `age`:
  ```bash
  docker exec edclipse_postgres pg_dump \
    -U edclipse_admin \
    -Fc \
    --no-owner \
    --no-privileges \
    edclipse_prod | age -r "$(cat /home/edclipse/.keys/edclipse_backup.pub)" > /tmp/backup_${TIMESTAMP}.dump.age
  ```
* No unencrypted `.dump`, `.sql`, or `.tar` file is ever written to disk.
* Immediately upon upload verification, `/tmp/backup_${TIMESTAMP}.dump.age` is sanitized using `shred -u` or securely unlinked.

### 2.5. Consistent PostgreSQL Snapshots
* `pg_dump -Fc` operates under PostgreSQL's **`REPEATABLE READ`** transaction isolation level.
* At transaction inception, PostgreSQL establishes an atomic snapshot across all 85 tables and 21 migrations.
* Active web requests, student enrollments, and wallet transactions continue operating without deadlocks; `pg_dump` takes only lightweight `ACCESS SHARE` table locks that never block concurrent `SELECT`, `INSERT`, `UPDATE`, or `DELETE`.

### 2.6. Fail-Closed Error Handling & Audit Logging
* Shell Strict Mode: `set -euo pipefail`. Any failure in `pg_dump`, `age`, or `aws s3` aborts the pipeline immediately.
* Atomic OS Locking: `flock -n /var/lock/edclipse_backup.lock` prevents overlapping runs.
* Verification Manifest: Every backup generates a signed companion envelope `backup_${TIMESTAMP}.meta.json` containing:
  * Backup UTC timestamp
  * Prisma migration count (asserted = 21)
  * Schema table count (asserted = 85)
  * SHA-256 checksum of the `.dump.age` ciphertext
  * Byte size of the ciphertext
  * Public recipient key fingerprint
* Remote Audit Verification: Immediately following upload, the runner executes `aws s3api head-object` to verify remote object presence, byte size, and ETag match before declaring success.
* Failure Notification: Systemd `OnFailure=edclipse-backup-failure@%n.service` triggers an emergency alert to Discord if any step exits non-zero.

---

## 3. Stage 2 — Storage Provider Verification: AWS S3 vs Cloudflare R2

Founder Directive 80.0.1 explicitly instructed: *"Compare Cloudflare R2 and AWS S3. Confirm actual immutability guarantees, retention capabilities, least-privilege permissions, versioning, recovery procedures, and pricing. Do not assume Cloudflare R2 Bucket Lock is equivalent to AWS S3 Object Lock Compliance Mode. Recommend one provider with evidence and explain the tradeoffs."*

### 3.1. Deep Comparative Matrix

| Architectural Dimension | AWS S3 Standard (with Object Lock) | Cloudflare R2 (with Bucket Lock) | Winner & Security Impact |
|---|---|---|:---:|
| **Immutability Mode** | **True Compliance Mode (WORM)**<br/>Enforced at AWS hypervisor/service level. No user—including the AWS root account or AWS Support—can alter, shorten, or delete locked objects during the retention window. | **Administrative Bucket Lock**<br/>Enforced at Cloudflare edge policy layer. An account administrator or compromised Cloudflare API token can modify or delete lock rules via Dashboard, Wrangler, or API. | **AWS S3 WINS**<br/>R2 does NOT offer root-immune Compliance Mode. |
| **Object Versioning** | **Mandatory & Native**<br/>Object Lock strictly requires S3 Versioning. Overwriting an object creates a distinct immutable Version ID. Old versions cannot be destroyed. | **Not Supported**<br/>R2 does **not** support S3 Object Versioning. Overwriting an unlocked object permanently replaces it. Locked objects return `409 Conflict`. | **AWS S3 WINS**<br/>Native version history protects against name collisions. |
| **S3 API Compatibility** | **Reference Implementation**<br/>Full support for S3 Object Lock headers (`PutObjectRetention`, `PutObjectLegalHold`, default bucket retention). | **Partial / Non-Compliant**<br/>Returns `501 Not Implemented` for S3 Object Lock APIs. Bucket Lock must be managed out-of-band via Wrangler CLI or Cloudflare Dashboard. | **AWS S3 WINS**<br/>Native standard tooling; zero API workarounds. |
| **Least-Privilege IAM** | **Granular Action Policies**<br/>Dedicated IAM user can be granted `s3:PutObject` while explicitly denying `s3:DeleteObject`, `s3:DeleteObjectVersion`, and `s3:DeleteBucket`. | **Coarse Token Permissions**<br/>R2 API tokens offer "Object Read & Write". Deletion permissions cannot be selectively stripped from the token; must rely entirely on Bucket Lock. | **AWS S3 WINS**<br/>Defense-in-depth: IAM blocks delete even before WORM checks. |
| **Legal Holds** | Supported independently of retention timer (`PutObjectLegalHold`). | Not supported. | **AWS S3 WINS** |
| **Regulatory Compliance** | Certified SEC Rule 17a-4(f), FINRA Rule 4511, CFTC 1.31. | Not certified for regulatory WORM compliance. | **AWS S3 WINS** |
| **Monthly Storage Cost** | $0.023 / GB / month ($0.0125 for Infrequent Access). | $0.015 / GB / month. | Negligible difference (~$0.01/mo for EDCLIPSE). |
| **Egress Bandwidth Cost** | **$0.00 / month**<br/>(AWS provides **100 GB/month FREE internet egress** globally; EDCLIPSE restores use <1 GB). | **$0.00 / month**<br/>(Zero egress fees globally). | **TIED ($0.00)**<br/>Zero egress cost for EDCLIPSE on both providers. |
| **Operational Tooling** | Official AWS CLI (`aws s3 cp`), battle-tested across decades. | AWS CLI compatible via custom endpoint URL (`--endpoint-url`). | **AWS S3 WINS** |

### 3.2. Authoritative Provider Recommendation: **AWS S3 Standard (Compliance Mode)**

#### Evidence & Justification:
1. **The Immutability Reality**:
   Cloudflare R2 Bucket Lock is functionally equivalent to AWS S3 **Governance Mode**, *not* Compliance Mode. If an attacker gains access to Cloudflare account credentials, they can execute `npx wrangler r2 bucket lock remove` or disable the rule in the Cloudflare dashboard, and subsequently purge all backup data. In contrast, AWS S3 **Compliance Mode** makes it cryptographically and operationally impossible for *anyone*—even with AWS account root credentials—to delete locked objects until the 30-day retention timer expires.
2. **The Egress Myth for Database Backups**:
   The primary marketing argument for Cloudflare R2 is "zero egress fees." However, AWS provides a permanent **100 GB per month of free egress** to the internet per account. Because EDCLIPSE's compressed database backup is ~3 MB, even daily restore rehearsals and disaster drills consume less than 200 MB per month—well within AWS's free tier. The net egress cost on AWS S3 is strictly **$0.00**.
3. **Defense-in-Depth IAM**:
   AWS IAM allows creating a dedicated user `edclipse-backup-runner` with a policy that contains an explicit `Deny` on `s3:Delete*`. Even if an attacker steals the backup credentials from the VPS, the AWS API rejects deletion requests at the IAM layer before Object Lock is even evaluated.
4. **Native S3 Object Lock & Versioning**:
   AWS S3 applies default retention automatically upon object creation. No proprietary Wrangler scripts or out-of-band Cloudflare dashboard configurations are required.

**Verdict**: **AWS S3 Standard with Object Lock in Compliance Mode is the selected authoritative storage provider.**

---

## 4. Stage 3 — Disaster Recovery Design & Forensic Workflows

```mermaid
sequenceDiagram
    autonumber
    actor Founder as Founder / Recovery Operator
    participant Vault as Offline Vault (1Password / USB)
    participant FreshHost as Replacement Host / VPS
    participant AWS as AWS S3 (Compliance Mode)
    participant PG as PostgreSQL 16 Target

    Founder->>FreshHost: Provision fresh OS & Docker runtime
    Founder->>Vault: Retrieve AWS read-only credentials & age master secret key
    Founder->>FreshHost: Stage temporary restore script & AWS credentials
    FreshHost->>AWS: aws s3 cp s3://edclipse-backups/backups/latest.dump.age
    AWS-->>FreshHost: Stream encrypted ciphertext (*.dump.age)
    FreshHost->>AWS: aws s3 cp s3://edclipse-backups/backups/latest.meta.json
    AWS-->>FreshHost: Manifest file (SHA-256, migration count = 21, table count = 85)
    FreshHost->>FreshHost: Compute local SHA-256 and assert match with manifest
    Founder->>FreshHost: Inject age master secret key (pipe/stdin)
    FreshHost->>PG: age -d -i secret.key < dump.age | pg_restore -d edclipse_prod
    PG-->>FreshHost: 21 Migrations, 85 Tables Restored (100% Intact)
    FreshHost->>FreshHost: Sanitize secret key & memory buffers
    Founder->>FreshHost: Promote DB to production & repoint Caddy/DNS
```

### 4.1. Workflows Across the 6 Adversarial Vectors

#### Scenario 1: Total VPS Host Destruction (Hardware / Datacenter Loss)
* **Impact**: Contabo host `169.58.74.10` permanently lost; all local containers and DAC-protected backups destroyed.
* **Recovery Workflow**:
  1. Provision a new VPS or recovery server running Ubuntu 24.04 and Docker.
  2. Retrieve AWS S3 read-only credentials and bucket name from Founder's offline vault.
  3. Install `awscli` and `age` on the recovery node.
  4. Fetch the latest backup and manifest:
     ```bash
     aws s3 cp s3://edclipse-backups/backups/backup_latest.dump.age /tmp/restore.dump.age
     aws s3 cp s3://edclipse-backups/backups/backup_latest.meta.json /tmp/restore.meta.json
     ```
  5. Verify SHA-256 checksum against manifest envelope.
  6. Retrieve the master secret key `edclipse_backup_master.key` from Founder's offline cold storage.
  7. Restore into a fresh PostgreSQL 16 container:
     ```bash
     docker run -d --name edclipse_postgres -e POSTGRES_DB=edclipse_prod ... postgres:16-alpine
     age -d -i /path/to/edclipse_backup_master.key < /tmp/restore.dump.age | \
       docker exec -i edclipse_postgres pg_restore -U edclipse_admin -d edclipse_prod --clean --if-exists
     ```
  8. Assert 21 Prisma migrations and 85 public tables.
  9. Point DNS / Caddy to new server IP.
* **RTO Performance**: Target &le; 15 minutes. (Transfer: ~2s; Decryption & Restore: ~4s; Validation: ~10s).

#### Scenario 2: Lost Backup Credentials (VPS AWS IAM Key Corrupted / Lost)
* **Impact**: VPS timer cannot upload new backups.
* **Security Resilience**: Existing offsite backups are in Compliance Mode and completely safe.
* **Recovery Workflow**:
  1. Founder logs into AWS Console using MFA root/admin credentials.
  2. Deactivate the lost IAM access key for `edclipse-backup-runner`.
  3. Generate a fresh access key pair with the same restricted IAM policy.
  4. Update `/etc/edclipse/backup.env` on VPS (permissions `0400`).
  5. Test execution via `systemctl start edclipse-backup.service` and verify 200 OK.

#### Scenario 3: Corrupted Backup Objects (Bit-Rot or In-Flight Truncation)
* **Impact**: S3 object bit flip or incomplete network upload.
* **Cryptographic Defense**: `age` enforces strict ChaCha20-Poly1305 AEAD chunk verification.
* **Recovery Workflow**:
  1. `age -d` immediately rejects any modified or truncated ciphertext with:
     `age: error: crypto/cipher: message authentication failed` and exit code `1`.
  2. Because of `set -euo pipefail`, `pg_restore` never receives malformed input; the target database remains untouched.
  3. Automated retry falls back to the previous day's snapshot `backup_${TIMESTAMP_T_MINUS_1}.dump.age` (well within 24h RPO).

#### Scenario 4: Compromised Production Host (Root Attacker on VPS)
* **Attacker Capabilities**:
  * Attacker gains root on Contabo VPS.
  * Reads public key `/home/edclipse/.keys/edclipse_backup.pub` &rarr; **Useless** (cannot decrypt).
  * Reads AWS credentials in `/etc/edclipse/backup.env` and attempts `aws s3 rm s3://edclipse-backups/ --recursive` &rarr; **Rejected** by IAM policy and S3 Compliance Mode WORM lock (`403 AccessDenied`).
  * Attempts to overwrite existing backups &rarr; **Rejected** by S3 Object Lock.
* **Recovery Workflow**:
  1. Immediately sever network connection or destroy compromised VPS.
  2. Deactivate stolen IAM access key in AWS Console.
  3. Deploy fresh VPS instance from clean Git baseline.
  4. Restore database from immutable S3 backup using offline secret key.

#### Scenario 5: Encryption-Key Rotation
* **Workflow**:
  1. Founder generates keypair `v2` on air-gapped workstation:
     `age-keygen -o edclipse_backup_v2.key`
  2. Deploy `v2.pub` alongside `v1.pub` on VPS.
  3. Backup runner encrypts to both recipients:
     `age -r "$(cat v1.pub)" -r "$(cat v2.pub)"`
  4. Test decryption in disposable staging container using `v2.key`.
  5. Remove `v1.pub` from VPS.
  6. Archive `v1.key` in cold storage (retained to decrypt historical backups within the 30-day window).

#### Scenario 6: Non-Destructive Isolated Restoration (Monthly Rehearsal Drills)
* **Architecture**:
  * An automated monthly systemd timer `edclipse-backup-drill.timer` triggers `scripts/rehearse_s3_restore.sh`.
  * Runs on an ephemeral, isolated Docker network `edclipse_drill_net`.
  * Spins up disposable container `edclipse_restore_rehearsal_db` using a dedicated drill subkey (or mock restore).
  * Executes full restore and runs forensic assertions:
    1. `SELECT count(*) FROM _prisma_migrations` strictly equals 21.
    2. `SELECT count(*) FROM information_schema.tables WHERE table_schema='public'` strictly equals 85.
    3. User and order ledger rows exist.
  * Shuts down and prunes the disposable container with zero contact to production database.

### 4.2. RPO & RTO Operational Targets

| Target Metric | Contractual Ceiling | Projected Real-World Performance | Status |
|---|---|---|:---:|
| **RPO (Recovery Point Objective)** | **&le; 24.0 Hours** | **~2–14 Hours** (Daily execution at 02:00 UTC) | **Target** (To be proven in Stage F) |
| **RTO (Recovery Time Objective)** | **&le; 15.0 Minutes** | **~2–4 Minutes** (18 MB uncompressed / 3 MB ciphertext) | **Target** (To be proven in Stage F) |

---

## 5. Stage 4 — Phase 8.1 Implementation Plan & Safety Gates

Phase 8.1 implementation is structured into 6 sequential, isolated stages. Each stage requires explicit Founder review and signoff prior to advancing.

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

### Stage Breakdown & Explicit Acceptance Criteria:

#### Stage 1: Local Isolated Proof of Concept
* **Environment**: Local developer workstation (zero VPS/cloud contact).
* **Actions**:
  * Install `age` CLI.
  * Generate temporary mock keypair.
  * Pipe sample database dump through `age` into mock encrypted file.
  * Execute 3 negative tests:
    1. Bit-flip corruption test (`dd if=/dev/urandom of=corrupt.dump.age seek=100 count=1 bs=1 conv=notrunc`): Confirm `age -d` fails closed with exit code 1.
    2. Stream truncation test: Confirm `age -d` detects missing final chunk and fails closed.
    3. Wrong key test: Confirm `age -d` with invalid identity fails closed.
* **Exit Gate**: 100% pass on negative and positive cryptographic assertions.

#### Stage 2: Founder Key Ceremony & Vaulting
* **Environment**: Founder's air-gapped / secure workstation.
* **Actions**:
  * Founder executes `age-keygen -o edclipse_backup_master.key`.
  * Extracts public key: `age-keygen -y edclipse_backup_master.key > edclipse_backup_master.pub`.
  * Private key stored on encrypted USB drive and laminated paper/metal backup in physical safe.
  * Public key staged to production VPS at `/home/edclipse/.keys/edclipse_backup.pub` (`0444`).
* **Exit Gate**: Founder confirms private key is safely archived offline; audit verifies secret key does NOT exist on VPS.

#### Stage 3: AWS S3 Cloud Provisioning (Founder-Executed)
* **Environment**: AWS Console / AWS CLI.
* **Actions**:
  * Create S3 bucket: `edclipse-backups` (Region: `us-east-1` or `eu-central-1`).
  * Enable **Object Lock in COMPLIANCE MODE** with **30-day default retention**.
  * Enable **Default Encryption (SSE-S3)** and **Block All Public Access**.
  * Create IAM Policy `EdclipseBackupUploaderPolicy`:
    ```json
    {
      "Version": "2012-10-17",
      "Statement": [
        {
          "Sid": "AllowBackupUploads",
          "Effect": "Allow",
          "Action": [
            "s3:PutObject",
            "s3:AbortMultipartUpload",
            "s3:GetBucketLocation",
            "s3:ListBucket"
          ],
          "Resource": [
            "arn:aws:s3:::edclipse-backups",
            "arn:aws:s3:::edclipse-backups/backups/*"
          ]
        },
        {
          "Sid": "ExplicitDenyDestructiveActions",
          "Effect": "Deny",
          "Action": [
            "s3:DeleteObject",
            "s3:DeleteObjectVersion",
            "s3:DeleteBucket",
            "s3:PutLifecycleConfiguration",
            "s3:BypassGovernanceRetention"
          ],
          "Resource": "*"
        }
      ]
    }
    ```
  * Create IAM user `edclipse-backup-runner` and attach policy.
  * Stage credentials to `/etc/edclipse/backup.env` on VPS (`chmod 0400`).
* **Exit Gate**: Attempt manual `aws s3 rm` using runner credentials; verify S3 returns `403 AccessDenied`.

#### Stage 4: Automated Scheduling & Monitoring
* **Environment**: Production VPS host.
* **Actions**:
  * Deploy `scripts/backup_to_s3.sh` (`0700` owned by `root`).
  * Deploy systemd unit `/etc/systemd/system/edclipse-backup.service` and `/etc/systemd/system/edclipse-backup.timer` (scheduled daily at `02:00:00 UTC`).
  * Deploy failure alerting unit `/etc/systemd/system/edclipse-backup-failure@.service` with Discord webhook.
* **Exit Gate**: Dry-run execution succeeds; zero plaintext files remain on disk.

#### Stage 5: Isolated Restore Drill & Forensic Verification
* **Environment**: VPS isolated Docker network `edclipse_drill_net`.
* **Actions**:
  * Spin up disposable container `edclipse_restore_rehearsal_db`.
  * Stream latest backup from S3, decrypt via rehearsal subkey, and restore.
  * Time full operation (Verify RTO &le; 15m).
  * Assert 21 Prisma migrations, 85 tables, and core row integrity.
  * Terminate and purge test container.
* **Exit Gate**: Full forensic audit passes with 100% green assertions; zero impact on production container `a35e8f6e62b9`.

#### Stage 6: Founder Production Activation
* **Environment**: Production VPS and AWS S3 Console.
* **Actions**:
  * Founder reviews initial automated backup in S3 Console (verifies Compliance Mode retention lock icon).
  * Enable systemd timer permanently: `systemctl enable --now edclipse-backup.timer`.
  * Update living ledgers under Master Rule 17.
* **Exit Gate**: Phase 8.1 declared complete.

---

## 6. Stage 5 — Executive Deliverables, Unresolved Risks & Recommendation

### 6.1. Final Provider Recommendation
* **Primary Recommendation**: **AWS S3 Standard with Object Lock in COMPLIANCE MODE**.
* **Total Estimated Monthly Cost**: **~$0.02 to $0.05 / month** (within AWS 100 GB/month free egress tier).

### 6.2. Unresolved Risks & Mitigations

| Risk | Likelihood | Impact | Architectural Mitigation |
|---|:---:|:---:|---|
| **1. Database Lock Contention during `pg_dump`** | Very Low | High | `pg_dump -Fc` operates with `ACCESS SHARE` locks only. Active transactions and payments proceed without blocking. |
| **2. Host `/tmp` Disk Exhaustion** | Low | Medium | Encrypted ciphertext is ~3 MB. Host currently has 71 GB free (27% used). Disk space check precedes every dump; runner aborts if free space < 5 GB. |
| **3. Master Secret Key Loss by Founder** | Very Low | Critical | Dual-vaulting: 1x offline encrypted USB drive + 1x physical laminated paper seed in safe deposit box + 1x 1Password cold vault. |
| **4. Cloud Account Takeover** | Very Low | High | AWS S3 **Compliance Mode** prevents even the AWS account root user from deleting or shortening retention on locked objects. |

### 6.3. Authoritative Recommendation for Beginning Phase 8.1 Development

**Recommendation**: **CONDITIONAL GO**

#### Conditions Precedent:
1. **Directive 79 Soak Invariant**: No implementation actions (Stage 1 through 6) may begin until the full 24-hour observation soak window has elapsed and received formal operational closure (**November 10, 2026, 15:23:05 UTC**).
2. **Founder Key Ceremony**: Founder must execute the air-gapped key generation before any public key is staged to the VPS.
3. **Master Rule 18 Invariant**: All cloud provisioning (S3 bucket, IAM user) must be executed manually by the Founder or explicitly authorized under an implementation directive.

---

## 7. Directive 79.8 Soak Window Synchronization Check

* **Observation Inception**: `2026-11-09 15:23:05 UTC`
* **Current Timestamp**: `2026-11-09 17:34:00 UTC`
* **Observation Elapsed**: 2 hours 11 minutes
* **Observation Remaining**: 21 hours 49 minutes
* **Earliest Authorized Closure**: **`2026-11-10 15:23:05 UTC`**
* **Production Status**: `edclipse_web` (healthy, 0 restarts), `edclipse_postgres` (healthy, 0 restarts, 21 migrations), `edclipse_caddy` (0 5xx errors).
* **Standdown Status**: **MASTER RULE 18 STANDDOWN REMAINS STRICTLY ACTIVE.**
