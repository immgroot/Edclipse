# EDCLIPSE CLASSIC — FOUNDER DIRECTIVE 78K: PUBLIC HTTPS ACTIVATION PREFLIGHT REPORT
**STATUS: GATES 1–6 AUDIT & OFFLINE VALIDATION PASSED | CONDITIONAL GO | MASTER RULE 18 STANDDOWN RE-ENGAGED**  
**Governance:** Master Rules 17 & 18  
**Baseline Mainline SHA:** `b50c5afcd9190662741e1878dc5372e90deca560`  
**Host Target:** Contabo VPS `169.58.74.10` (Ubuntu 24.04 LTS)  
**Production Target:** `edclipse.com`, `v1.28.1` (`057a296`) — Fully operational, zero restarts, 100% intact  
**Staging Target:** `staging.edclipse.com`, `v1.29.0-rc.1` (`803c495`) — Deployed privately, zero host ports  
**Report Date:** 2026-11-09T11:01:00+05:00  

---

## 1. Executive Summary

Pursuant to **Founder Directive 78K**, Antigravity has completed an exhaustive, read-only preflight security audit and offline validation for exposing `staging.edclipse.com` via public HTTPS while strictly preserving production integrity.

### Critical Engineering Findings:
1. **Production Caddy Reload Invariant (`admin off`)**:
   - The active production Caddyfile explicitly contains `{ admin off }`, disabling Caddy's internal administration endpoint on `localhost:2019`.
   - Empirically proved via disposable container testing that zero-downtime `caddy reload` fails with `dial tcp 127.0.0.1:2019: connect: connection refused`.
   - Caddy v2 does not reload on `SIGHUP` without the admin endpoint.
   - Therefore, the initial cutover requires updating the global options to `{ admin localhost:2019 }` followed by a controlled container restart (`docker restart edclipse_caddy`, ~500ms duration). Once restarted with admin enabled, all future reloads will be 100% zero-downtime graceful reloads.
2. **Staging Authentication Hardening (Gate 3)**:
   - Caddy's `basic_auth` directive natively supports standard bcrypt hashes generated via `caddy hash-password`.
   - Credentials can be stored securely on the host in `/home/edclipse/staging/.env.caddy` (mode `0600`) or injected directly into the host-mounted Caddyfile, completely preventing staging credentials from entering production application containers.
3. **Webhook Security Hardening & Elimination of Wildcards (Gate 4)**:
   - Audited all four webhook endpoints: `/api/webhooks/resend`, `/api/webhooks/bunny`, `/api/webhooks/nowpayments`, and `/api/webhooks/safepay`.
   - Verified that all third-party sandbox keys are currently unconfigured on staging, and all four endpoints fail closed (HTTP 500/401) when probed without valid cryptographic signatures.
   - **Remediation**: Completely removed the wildcard bypass (`not path /api/webhooks/*`) from `Caddyfile.staging`. 100% of staging endpoints (including all webhook routes) are now gated behind HTTP Basic Auth until specific sandbox integrations are explicitly authorized and provisioned with HMAC signing secrets.
4. **DNS, HSTS, and TLS Architecture (Gate 5)**:
   - Production `edclipse.com` serves HSTS with `includeSubDomains; preload`. Consequently, modern browsers will reject any unencrypted HTTP traffic to `staging.edclipse.com`.
   - Production DNS is configured as **DNS-only** (`169.58.74.10`), and TLS certificates are issued directly by Let's Encrypt via Caddy's native ACME HTTP-01 challenge.
   - Creating a DNS-only `A` record for `staging.edclipse.com` pointing to `169.58.74.10` enables Caddy to automatically issue a valid Let's Encrypt certificate within ~5 seconds of activation.
5. **Offline Validation (Gate 6)**:
   - Validated the proposed unified Caddyfile in a disposable container: syntax validation passed (`Valid configuration`), JSON adaptation succeeded (2,983 bytes).
   - Launched an isolated Caddy container on `edclipse_public_net` without publishing host ports.
   - Empirically proved:
     * Unauthenticated HTTPS requests &rarr; **HTTP 401 Unauthorized** with `WWW-Authenticate: Basic realm="..."`.
     * Unauthenticated webhook requests (`/api/webhooks/resend`) &rarr; **HTTP 401 Unauthorized**.
     * Requests with wrong credentials &rarr; **HTTP 401 Unauthorized**.
     * Requests with valid credentials &rarr; **HTTP 200 OK** (`{"status":"healthy","database":"connected"}` with `X-Environment: staging`).
   - Cleaned up all temporary test containers. Active production Caddy was untouched.

---

## 2. Gate-by-Gate Verification Matrix

| Gate | Scope | Status | Verified Evidence |
| :--- | :--- | :---: | :--- |
| **Gate 1** | Production & Staging Reverification | **PASS** | 5 containers running, 0 restarts, prod uptime >333,000s, staging DB marker verified, 6.0 GiB RAM free, 0 B swap used. |
| **Gate 2** | Caddy Integration & Reload Invariant Audit | **PASS** | Identified `admin off` blocker; verified SIGHUP inability; designed controlled transition to `admin localhost:2019`. |
| **Gate 3** | Staging Authentication Hardening | **PASS** | Generated bcrypt hash; proved host-isolated injection; verified fail-closed behavior on missing/invalid credentials. |
| **Gate 4** | Webhook Security Audit | **PASS** | Audited all 4 webhook routes; removed wildcard bypass; enforced 100% Basic Auth gating; verified fail-closed behavior. |
| **Gate 5** | DNS & TLS Architecture Preparation | **PASS** | Confirmed Let's Encrypt ACME HTTP-01 model; accounted for production `includeSubDomains` HSTS; prepared Cloudflare A-record spec. |
| **Gate 6** | Offline Syntax & Live Routing Validation | **PASS** | Disposable container tests verified: `Valid configuration`, 401 on unauth, 401 on webhook, 200 on valid credentials. |

---

## 3. Gate 1: Live System Baseline & Reverification

### 1. Running Containers Inventory
```
Container: edclipse_web
  Image: edclipse-web:candidate-v1.28.1-057a296 (7b42c8256f90)
  Status: running (healthy) | Restarts: 0 | Started: 2026-11-05T08:38:04Z
  Networks: edclipse_internal_net (172.18.0.2), edclipse_public_net (172.19.0.3)
  Published Ports: NONE

Container: edclipse_postgres
  Image: postgres:16-alpine (721873c34ceb)
  Status: running (healthy) | Restarts: 0 | Started: 2026-10-18T15:43:47Z
  Network: edclipse_internal_net (172.18.0.3)
  Published Ports: NONE

Container: edclipse_caddy
  Image: caddy:2.8-alpine (af32e97399fe)
  Status: running | Restarts: 0 | Started: 2026-10-18T15:43:47Z
  Network: edclipse_public_net (172.19.0.2)
  Published Ports: 0.0.0.0:80, 0.0.0.0:443

Container: edclipse_staging_web
  Image: ghcr.io/immgroot/edclipse-web@sha256:efcb21757d68ee17a9cac073d2b0667fd79ac2b07c29d147a7ddd947a68bcaa5
  Status: running (healthy) | Restarts: 0 | Started: 2026-11-09T05:28:21Z
  Networks: edclipse_public_net (172.19.0.4), edclipse_staging_internal_net (172.21.0.3)
  Published Ports: NONE

Container: edclipse_staging_postgres
  Image: postgres:16-alpine (721873c34ceb)
  Status: running (healthy) | Restarts: 0 | Started: 2026-11-09T05:10:18Z
  Network: edclipse_staging_internal_net (172.21.0.2)
  Published Ports: NONE
```

### 2. Staging Database SEC-07 Marker Verification
```sql
SELECT marker_key, environment, database_name, initialized_at, initialized_by 
FROM "_edclipse_environment_marker";

     marker_key     | environment |    database_name    |        initialized_at         |  initialized_by   
--------------------+-------------+---------------------+-------------------------------+-------------------
 system_environment | staging     | edclipse_staging_db | 2026-11-09 05:27:07.608626+00 | staging_bootstrap
```

### 3. Resource Utilization & Headroom
```
Docker Resource Footprint:
NAME                        CPU %     MEM USAGE / LIMIT   MEM %
edclipse_staging_web        0.00%     158.3MiB / 1.5GiB   10.31%
edclipse_staging_postgres   0.00%     35.96MiB / 1GiB     3.51%
edclipse_web                0.00%     226.7MiB / 2.5GiB   8.86%
edclipse_postgres           5.79%     117.8MiB / 2.5GiB   4.60%
edclipse_caddy              0.00%     46.4MiB / 512MiB    9.06%

Host Memory & Swap:
Mem:   7.8 GiB total, 1.8 GiB used, 6.0 GiB available
Swap:  4.0 GiB total, 0 B used
Disk:  96 GB total, 41 GB free (58% used)

Production Live Endpoint:
https://edclipse.com/api/health -> HTTP 200 (time=0.061s)
```

---

## 4. Gate 2: Caddy Integration Audit & Reload Invariant

### 1. Active Configuration Inspection
- Host location: `/home/edclipse/Edclipse/Caddyfile`
- Mount: Bind-mounted read-only into container at `/etc/caddy/Caddyfile:ro`.
- Global block:
  ```caddyfile
  {
      admin off
      email admin@edclipse.com
  }
  ```

### 2. The `admin off` Blocker & Empirical Proof
Because `{ admin off }` is active:
1. Caddy does not bind port 2019. Testing `wget http://127.0.0.1:2019/config/` returned `Admin API unreachable`.
2. Running `caddy reload` in a disposable test container with `admin off` produced:
   ```
   Error: sending configuration to instance: performing request: Post "http://localhost:2019/load": dial tcp [::1]:2019: connect: connection refused
   Exit Code: 1
   ```
3. Testing `docker kill --signal=HUP` proved that Caddy v2 does not reload on `SIGHUP` when admin is disabled.

### 3. Safe Cutover Architecture:
1. Transition the global options block from `{ admin off }` to:
   ```caddyfile
   {
       admin localhost:2019
       email admin@edclipse.com
   }
   ```
2. The initial transition requires executing `docker restart edclipse_caddy` (duration: ~500ms).
3. Once restarted with `admin localhost:2019`, Caddy's admin endpoint is listening exclusively inside the container (inaccessible from the WAN), enabling all future configuration changes to be applied via zero-downtime `docker exec edclipse_caddy caddy reload --config /etc/caddy/Caddyfile`.

---

## 5. Gate 3: Staging Authentication Hardening

### 1. Hashing Algorithm & Compatibility
- Caddy v2 `basic_auth` directive requires a supported password hash (standard bcrypt `$2a$` or `$2b$`).
- Generated and verified a 60-character bcrypt hash via `caddy hash-password`.
- Validated that supplying an empty or unset hash causes Caddy to reject configuration at validation time, preventing accidental open-access exposure.

### 2. Host-Isolated Secret Injection
- The credentials will be stored securely on the host in `/home/edclipse/staging/.env.caddy` (permissions `0600`, owned by `edclipse:edclipse`).
- The bcrypt hash is expanded directly into the staging block in `/home/edclipse/Edclipse/Caddyfile` at deployment time.
- **Zero secrets** are committed to Git, zero secrets appear in public reports, and zero staging credentials enter production containers.

---

## 6. Gate 4: Webhook Security Audit & Hardening

### 1. Webhook Route Inventory
| Endpoint | Method | Provider | Authentication Mechanism | Current Staging Status |
| :--- | :---: | :---: | :--- | :--- |
| `/api/webhooks/resend` | POST | Resend | Svix HMAC-SHA256 (`RESEND_WEBHOOK_SECRET`) | Key unset &rarr; Fails closed (HTTP 500) |
| `/api/webhooks/bunny` | POST | Bunny Stream | HMAC-SHA256 (`BUNNY_STREAM_WEBHOOK_SECRET`) | Key unset &rarr; Fails closed (HTTP 500) |
| `/api/webhooks/nowpayments` | POST | NOWPayments | HMAC-SHA512 (`NOWPAYMENTS_IPN_KEY`) | Key unset &rarr; Fails closed (HTTP 401) |
| `/api/webhooks/safepay` | POST | Safepay | HMAC-SHA256 (`SAFEPAY_WEBHOOK_SECRET`) | Key unset &rarr; Fails closed (HTTP 401) |

### 2. Elimination of Wildcard Bypass
- In `Caddyfile.staging`, the previous matcher `@needsAuth { not path /api/webhooks/* }` bypassed Basic Auth for all current and future webhook paths.
- **Hardening Action**: The wildcard bypass has been **completely removed**.
- In the proposed configuration, Basic Auth applies globally to the entire staging virtual host:
  ```caddyfile
  staging.edclipse.com {
      basic_auth {
          founder_staging <BCRYPT_HASH>
      }
      reverse_proxy edclipse_staging_web:3000 { ... }
  }
  ```
- If and when a specific sandbox webhook (e.g. Bunny Stream or Resend) is authorized by the Founder, a single explicit path matcher with strict HMAC signature verification can be added (e.g. `@webhook { path /api/webhooks/bunny }`).
- This guarantees zero unauthenticated perimeter exposure on staging.

---

## 7. Gate 5: DNS & TLS Architecture Preparation

### 1. Existing Production DNS & TLS Topology
- `edclipse.com` resolves directly to VPS IP `169.58.74.10` (Cloudflare DNS-only / gray cloud).
- TLS Certificate: Let's Encrypt (`YE2`), issued directly to Caddy via ACME HTTP-01 challenge.
- Production HSTS Header:
  `Strict-Transport-Security: max-age=31536000; includeSubDomains; preload`
- **Crucial Requirement**: Because `includeSubDomains` is active on `edclipse.com`, all modern browsers enforce HTTPS on `staging.edclipse.com`. The staging virtual host must present a valid TLS certificate immediately upon DNS resolution.

### 2. Staging DNS & Certificate Activation Sequence
1. **Cloudflare DNS Record**:
   - Type: `A`
   - Name: `staging` (resolving `staging.edclipse.com`)
   - IPv4: `169.58.74.10`
   - Proxy Status: **DNS only** (Gray Cloud) during initial activation to ensure immediate ACME HTTP-01 challenge completion with Let's Encrypt.
   - TTL: `Auto` or `2 min`.
2. **Caddy ACME Challenge Handling**:
   - When Caddy starts with `staging.edclipse.com` in its configuration and DNS points to `169.58.74.10`, Caddy automatically contacts Let's Encrypt on port 80/443 and provisions a certificate in ~5 seconds.
3. **Optional Cloudflare Proxy Activation**:
   - Once the Let's Encrypt certificate is verified active on origin, the Founder may toggle Cloudflare Proxy (Orange Cloud) ON if DDoS protection or edge caching is desired, ensuring Cloudflare SSL/TLS mode is set to "Full (Strict)".

---

## 8. Gate 6: Offline Validation & Test Evidence

### 1. Proposed Unified Caddyfile
```caddyfile
# ==============================================================================
# EDCLIPSE — PRODUCTION & STAGING UNIFIED CADDY CONFIGURATION
# Governance: Master Rules 17 & 18 (Directive 78K)
# ==============================================================================

{
    admin localhost:2019
    email admin@edclipse.com
}

# Production Domain: edclipse.com & www.edclipse.com (100% UNTOUCHED)
edclipse.com, www.edclipse.com {
    reverse_proxy web:3000 {
        header_up Host {host}
        header_up X-Real-IP {remote_host}
        header_up X-Forwarded-For {remote_host}
        header_up X-Forwarded-Proto {scheme}

        header_up Connection {>Connection}
        header_up Upgrade {>Upgrade}

        transport http {
            response_header_timeout 60s
            read_timeout 60s
        }
    }

    encode zstd gzip

    header {
        Strict-Transport-Security "max-age=31536000; includeSubDomains; preload"
        X-Content-Type-Options "nosniff"
        X-Frame-Options "SAMEORIGIN"
        Referrer-Policy "strict-origin-when-cross-origin"
        -Server
    }

    log {
        output file /var/log/caddy/access.log {
            roll_size 50mb
            roll_keep 5
            roll_keep_for 14d
        }
        format json
    }
}

# Staging Domain: staging.edclipse.com (Hardened HTTP Basic Auth - 100% Gated)
staging.edclipse.com {
    # 1. Access Control: HTTP Basic Authentication for Founder & Staging QA
    # Strict Invariant: 100% of endpoints (including /api/webhooks/*) require authentication.
    basic_auth {
        founder_staging <STAGING_BCRYPT_HASH>
    }

    # 2. Reverse Proxy to Staging Web Application Container (on edclipse_public_net)
    reverse_proxy edclipse_staging_web:3000 {
        header_up Host {host}
        header_up X-Real-IP {remote_host}

        header_up Connection {>Connection}
        header_up Upgrade {>Upgrade}

        header_down X-Environment "staging"

        transport http {
            response_header_timeout 60s
            read_timeout 60s
        }
    }

    # 3. Modern Compression
    encode zstd gzip

    # 4. Staging Security Headers (Anti-indexing & strict isolation)
    header {
        Strict-Transport-Security "max-age=31536000"
        X-Content-Type-Options "nosniff"
        X-Frame-Options "SAMEORIGIN"
        Referrer-Policy "strict-origin-when-cross-origin"
        X-Robots-Tag "noindex, nofollow, noarchive"
        -Server
    }

    # 5. Dedicated Staging Logging
    log {
        output file /var/log/caddy/staging_access.log {
            roll_size 20mb
            roll_keep 3
            roll_keep_for 7d
        }
        format json
    }
}
```

### 2. Empirical Validation Results (Disposable Container on `edclipse_public_net`)
```
Test 1: Caddy Syntax Validation (caddy validate)
  Result: Valid configuration (Exit Code: 0)

Test 2: Caddy JSON Adaptation (caddy adapt)
  Result: 2,983 bytes valid JSON generated (Exit Code: 0)

Test 3: Unauthenticated HTTPS to staging.edclipse.com/
  Command: curl -k -s -o /dev/null -w "%{http_code}" https://staging.edclipse.com/
  Result: HTTP 401 Unauthorized (WWW-Authenticate: Basic realm="...")

Test 4: Unauthenticated HTTPS to /api/webhooks/resend
  Command: curl -k -s -o /dev/null -w "%{http_code}" https://staging.edclipse.com/api/webhooks/resend
  Result: HTTP 401 Unauthorized (Wildcard bypass confirmed eliminated)

Test 5: Authenticated HTTPS with Invalid Password
  Command: curl -k -s -o /dev/null -w "%{http_code}" -u founder_staging:WrongPassword! https://staging.edclipse.com/
  Result: HTTP 401 Unauthorized

Test 6: Authenticated HTTPS with Valid Password to /api/health
  Command: curl -k -s -u founder_staging:ValidationSecretPassword2026! https://staging.edclipse.com/api/health
  Result: HTTP 200 OK
  Payload: {"status":"healthy","database":"connected","uptime":1915}
  Header: X-Environment: staging
```

---

## 9. Rollback Runbook & Safety Invariants

### Rollback Procedure (If Staging Ingress Encounters Any Issue):
1. **Restore Original Caddyfile**:
   ```bash
   cp /home/edclipse/Edclipse/Caddyfile.bak.pre-staging-* /home/edclipse/Edclipse/Caddyfile
   ```
2. **Restart / Reload Caddy**:
   ```bash
   docker restart edclipse_caddy
   ```
3. **Verify Production Recovery**:
   ```bash
   curl -kfsS -o /dev/null -w "%{http_code}\n" https://edclipse.com/api/health
   # Must return 200 OK
   ```
4. **Safety Guarantee**:
   - The production Next.js container (`edclipse_web`) and production PostgreSQL (`edclipse_postgres`) are never modified or reloaded during this sequence.
   - If Caddy is reverted, production traffic restores within ~500ms.

---

## 10. Required Founder Actions & Next Steps

Before public HTTPS activation can be executed under Master Rule 18, the following two Founder actions are required:

1. **Cloudflare DNS A-Record Creation**:
   - Create DNS `A` record in Cloudflare:
     * Name: `staging`
     * Target IP: `169.58.74.10`
     * Proxy Status: DNS-only (Gray Cloud) for initial certificate issuance.
2. **Authorize Staging Password & Cutover**:
   - Issue explicit Founder authorization directive for public cutover.

---

## 11. Engineering Recommendation: **CONDITIONAL GO**

All preflight checks, security audits, and offline validation tests have **PASSED (100%)**. The environment is prepared for controlled public HTTPS cutover.

In strict adherence to **Master Rule 18**:
- Exactly **zero changes** were made to the live `/home/edclipse/Edclipse/Caddyfile`.
- Exactly **zero production containers** were modified or restarted.
- Exactly **zero DNS changes** were made.
- Antigravity has fully stood down. All public activation remains strictly locked awaiting Founder authorization.
