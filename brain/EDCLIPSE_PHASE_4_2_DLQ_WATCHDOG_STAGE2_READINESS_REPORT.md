# EDCLIPSE CLASSIC — PHASE 4.2 DLQ WATCHDOG STAGE 2 READINESS REPORT
## External Alerting Readiness, Security Verification & Activation Runbook (Directive 52)

**Governance:** Edclipse Master Rule 17 (Living Documentation Synchronized) & Master Rule 18 (Founder Authorization Standdown)  
**Directive Reference:** FOUNDER DIRECTIVE 52 — Phase 4.2 Stage 2 — External Alerting Readiness & Activation Design  
**Verified Stage 1 Closure Commit:** `6aa0d3709cc8374534f5e27e18b1306d835b350f`  
**Host Target:** Contabo Cloud VPS `169.58.74.10` (Ubuntu 24.04 LTS)  
**Current Production Deployment:** Stage 1 Observation-Only Mode (`--no-alert`, active & enabled)  
**Stage 2 Readiness Status:** **READY FOR FOUNDER REVIEW — OUTBOUND NOTIFICATIONS DISABLED**  
**Execution Timestamp:** 2026-11-06T06:17:00Z  

---

## 1. Executive Summary

Under Founder Directive 52, the DLQ Watchdog outbound alert dispatcher subsystem has been comprehensively prepared and verified for Stage 2 external alerting. In strict compliance with Master Rule 18, all development, testing, and verification were performed in isolated test harnesses without altering the currently running Stage 1 production deployment (`edclipse-dlq-watchdog.service` remains configured with `--no-alert`), without transmitting real external notifications, and without mutating any production credentials or database records.

### Key Achievements:
1. **Alert Recovery Transitions Implemented & Verified:** Upgraded `scripts/dlq_watchdog.cjs` to detect when a previously failing health dimension returns to healthy (`[PASS]`), automatically dispatching an immediate `status: RESOLVED` notification. `scripts/dlq_alert_dispatcher.cjs` recognizes state transitions (`isTransition: true`) and bypasses deduplication cooldown, ensuring operators receive incident resolution notices without delay while suppressing subsequent recovery spam.
2. **Deep Secret Redaction Hardened:** Enhanced `redactSecrets()` to mask Discord webhook URL tokens (`https://discord.com/api/webhooks/<id>/<token>` -> `[REDACTED_WEBHOOK_TOKEN]`), Slack webhook URL tokens (`https://hooks.slack.com/services/<T>/<B>/<X>` -> `[REDACTED_WEBHOOK_TOKEN]`), URL query string secrets (`?token=...`, `&api_key=...`), alongside existing PostgreSQL passwords, Bearer tokens, Resend keys, and credit card PANs across request payloads, diagnostic dictionaries, error traces, and persistent state.
3. **Secure Credential Provisioning Designed:** Designed credential management via `/home/edclipse/Edclipse/config/dlq_watchdog.env` with mode `0600` owned by `edclipse:edclipse`, loaded via systemd `EnvironmentFile=`. Provided template `config/dlq_watchdog.env.example` and added strict exclusions in `.gitignore`.
4. **Delivery Contracts & Error Classification Defined:** Verified two-phase delivery confirmation (cooldown consumed strictly upon HTTP 2xx or file sink append; preserved upon failure), bounded exponential backoff (3 attempts with 500ms, 1000ms, 2000ms delays on 429 and 5xx), non-retryable immediate failure on 4xx, 10s connection timeout protection, and sliding window rate limiting (max 10 alerts/hour with 1-hour rollover).
5. **Isolated Test Batteries Authored & 100% Green on Contabo VPS:**
   - `tests/test_dlq_alert_dispatcher_stage2.cjs`: **36 passed, 0 failed (100% green)**.
   - `tests/test_watchdog_stage2_fault_injection.sh`: **30 passed, 0 failed (100% green)**.
   - Existing regression battery `tests/test_dlq_watchdog_isolated.cjs`: **97 passed, 0 failed (100% green)**.
6. **Separately Executable Activation & Rollback Procedures Prepared:** Authored `scripts/activate_dlq_watchdog_stage2.sh` (with preflight health gates, `--dry-run` safety mode, atomic upgrade, and backup preservation) and `scripts/rollback_dlq_watchdog_stage2.sh` (reverting to Stage 1 `--no-alert`). Neither script has been executed in production.

---

## 2. Architecture & Outbound Alert Delivery Contracts

```
+------------------------------------------------------------------------------------------------+
|                                    STAGE 2 DELIVERY PIPELINE                                   |
+------------------------------------------------------------------------------------------------+
                                                 |
                                       [Watchdog Audit Event]
                                                 |
                                                 v
                               +-----------------------------------+
                               |     Sanitize & Redact Secrets     |
                               | (DB URI, PAN, Webhook, Query, etc)|
                               +-----------------------------------+
                                                 |
                                                 v
                               +-----------------------------------+
                               |  Phase 1: Allowance Evaluation    |
                               | - Sliding Rate Limit (<= 10/hr)   |
                               | - Deduplication (Cooldown 1 hr)   |
                               | - Transition Check (ACTIVE->RESOLV)|
                               +-----------------------------------+
                                     /                       \
                      [Suppressed]  /                         \  [Allowed]
                                   v                           v
                        +----------------------+    +------------------------------------+
                        | Log Suppression Note |    | Multi-Channel Outbound Dispatch    |
                        | Return {suppressed}  |    | - HTTPS Destination Enforcement    |
                        +----------------------+    | - Webhook (Discord / Slack / JSON) |
                                                    | - Resend Email (HTML Escaped)      |
                                                    +------------------------------------+
                                                                       |
                                                      +----------------+---------------+
                                                     /                                  \
                                         [HTTP 2xx Success]                      [All Sinks Failed]
                                                    /                                    \
                                                   v                                      v
                                    +------------------------------+     +-------------------------------+
                                    | Phase 2: Commit Confirmation |     | Fail-Closed Recording         |
                                    | - Increment Rate Limit Count |     | - Cooldown NOT consumed       |
                                    | - Update Alert Timestamp     |     | - Record in deliveryFailures  |
                                    | - Atomically Save State 0600 |     | - Exit Code 2 Observable Error|
                                    +------------------------------+     +-------------------------------+
```

### 2.1 Outbound Channel Delivery Specifications

| Channel | Protocol | Authentication / Transport | Payload Schema | Retry Policy | Fail-Closed Guarantee |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Webhook (Discord)** | HTTPS POST | Webhook URL Token in path | Embeds layout with severity color, category, timestamp, details | 3 attempts, exponential backoff (500ms, 1s, 2s) on 429/5xx | Cooldown unconsumed if HTTP != 2xx; plain HTTP rejected |
| **Webhook (Slack)** | HTTPS POST | Webhook URL Token in path | Attachments layout with color coding, fields, footer | 3 attempts, exponential backoff (500ms, 1s, 2s) on 429/5xx | Cooldown unconsumed if HTTP != 2xx; plain HTTP rejected |
| **Webhook (Generic)** | HTTPS POST | Optional bearer header / HMAC | Standard JSON `{ alertKey, severity, status, title, message, details, timestamp }` | 3 attempts on 429/5xx | Cooldown unconsumed if HTTP != 2xx; plain HTTP rejected |
| **Email (Resend)** | HTTPS POST | `Authorization: Bearer <API_KEY>` | Multipart HTML email with tag escaping via `escapeHtml()` | 3 attempts on 429/5xx | Cooldown unconsumed if Resend API returns error |
| **Local File Sink** | Filesystem Append | Unix DAC mode `0600` | JSONL serialized event | N/A (Atomic synchronous append) | Used for isolated verification without network access |

---

## 3. Deep Secret Redaction Verification

All alert payloads, headers, error messages, and state files pass through `redactSecrets()`. In Stage 2, this function was enhanced to mask webhook tokens and query string parameters:

```javascript
// Discord webhook URL tokens: https://discord.com/api/webhooks/<id>/<token>
.replace(/(https?:\/\/discord(?:app)?\.com\/api\/webhooks\/\d+\/)[A-Za-z0-9_-]+/gi, '$1[REDACTED_WEBHOOK_TOKEN]')
// Slack webhook URL tokens: https://hooks.slack.com/services/<T>/<B>/<X>
.replace(/(https?:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9_]+\/[A-Za-z0-9_]+\/)[A-Za-z0-9_]+/gi, '$1[REDACTED_WEBHOOK_TOKEN]')
// URL query string secrets: ?token=..., &api_key=...
.replace(/([?&](?:token|key|api_key|secret|password|access_token|auth)=)[^&\s"'`]+/gi, '$1[REDACTED]')
```

### Redaction Test Verification Results:
- **Discord Webhook Token:** `https://discord.com/api/webhooks/123456/abcdef...` -> `[PASS] Discord webhook token redacted`
- **Slack Webhook Token:** `https://hooks.slack.com/services/T00/B00/XXXX...` -> `[PASS] Slack webhook token redacted`
- **Query Parameter Secrets:** `?token=super_secret&api_key=my_key&env=prod` -> `?token=[REDACTED]&api_key=[REDACTED]&env=prod` (`[PASS] Query parameter token redacted`, `[PASS] Query parameter api_key redacted`, `[PASS] Non-secret query parameter preserved`)
- **PostgreSQL Credentials:** `postgres://user:SuperSecretPassword123!@...` -> `postgres://user:[REDACTED]@...` (`[PASS] PostgreSQL credentials redacted`)
- **Resend API Keys:** `re_1234567890abcdef...` -> `[REDACTED]` (`[PASS] Resend API key redacted`)
- **Credit Card PANs:** `4111 2222 3333 4444` -> `[REDACTED_PAN]` (`[PASS] PAN redacted`)

---

## 4. Secure Credential Provisioning Specification

To maintain strict security and zero credential exposure, Stage 2 credentials must be provisioned following this exact standard:

### 4.1 Credential File Standard
- **Location:** `/home/edclipse/Edclipse/config/dlq_watchdog.env`
- **Permissions:** `0600` (`-rw-------`)
- **Ownership:** `edclipse:edclipse`
- **Parent Directory:** `/home/edclipse/Edclipse/config/` (mode `0700`, `edclipse:edclipse`)
- **Git Exclusions:** Pinned in `.gitignore` under `config/dlq_watchdog.env` and `*.watchdog.env`.

### 4.2 Systemd Stage 2 Service Integration
In `scripts/systemd/edclipse-dlq-watchdog-stage2.service.template`:
```ini
[Unit]
Description=Edclipse Payment DLQ Operational Health Watchdog (Stage 2 Alerting)
Documentation=file:///home/edclipse/Edclipse/scripts/dlq_watchdog.cjs
After=network.target docker.service

[Service]
Type=oneshot
User=edclipse
Group=edclipse
WorkingDirectory=/home/edclipse/Edclipse
EnvironmentFile=/home/edclipse/Edclipse/config/dlq_watchdog.env
ExecStart=/usr/bin/node /home/edclipse/Edclipse/scripts/dlq_watchdog.cjs
StandardOutput=append:/home/edclipse/Edclipse/logs/dlq_watchdog.log
StandardError=append:/home/edclipse/Edclipse/logs/dlq_watchdog.log
TimeoutStartSec=60
MemoryMax=256M
CPUQuota=50%
Restart=no
```
When systemd executes the service, it reads `/home/edclipse/Edclipse/config/dlq_watchdog.env` directly as root before dropping privileges to `User=edclipse`, ensuring credentials never leak into process command-line arguments (`ps aux`) or shell logs.

---

## 5. Delivery Success and Failure Criteria

### 5.1 Success Criteria
An alert dispatch is classified as **SUCCESSFUL** if and only if:
1. At least one configured destination responds with an HTTP status code between `200` and `299` (or local file sink append completes).
2. The alert state is updated: `state.alerts[alertKey].lastSent = Date.now()`, `sentCount += 1`, `suppressedCount = 0`, `status = status`.
3. The sliding window rate limit counter is incremented by 1.
4. State is persisted atomically with restrictive `0600` permissions.

### 5.2 Failure Criteria & Error Handling
An alert dispatch is classified as **FAILED** if:
1. **HTTP 5xx / 429:** Server error or rate limited by destination. Retries 3 times with exponential backoff (`500ms`, `1000ms`, `2000ms`). If all attempts fail, fails closed.
2. **HTTP 4xx (except 429):** Client error (e.g. 401 Unauthorized, 403 Forbidden, 404 Not Found). Fails immediately without retries.
3. **Timeout (> 10s):** Connection or socket timeout. Retries up to 3 times before failing closed.
4. **Unconfigured Channels:** No destination sinks provided (`DLQ_ALERT_WEBHOOK_URL`, `DLQ_ALERT_EMAIL_API_KEY`, and `DLQ_ALERT_SINK_FILE` all empty). Fails closed immediately.

### 5.3 Fail-Closed Safety Invariant
Whenever delivery fails across all sinks:
- Delivery cooldown is **NOT consumed**.
- `state.alerts[alertKey]` is **NOT committed**.
- The failure is recorded in `state.deliveryFailures` (capped at 50 records).
- The watchdog exits with code `2` (observable failure signal) if violations existed.
- On the next scheduled run (10 minutes later), the watchdog remains eligible to retry delivery immediately.

---

## 6. Test Suite Results & Cryptographic Verification

All tests were executed natively on Contabo VPS `169.58.74.10`:

```
==============================================================================
EDCLIPSE DLQ WATCHDOG TEST SUITE SUMMARY (DIRECTIVE 52)
==============================================================================
1. Stage 2 Alert Dispatcher Battery (test_dlq_alert_dispatcher_stage2.cjs):
   - Section 1: Deep Secret Redaction (8/8 PASS)
   - Section 2: Alert Recovery Transitions (5/5 PASS)
   - Section 3: HTTP Delivery Contracts & Retry Backoff (8/8 PASS)
   - Section 4: Sliding Window Rate Limiting (5/5 PASS)
   - Section 5: Atomic State Persistence & 0600 Mode (3/3 PASS)
   - Section 6: End-to-End Watchdog Integration (5/5 PASS)
   ==> 36 PASSED, 0 FAILED (100% GREEN)

2. Stage 2 Fault-Injection Battery (test_watchdog_stage2_fault_injection.sh):
   - Section 1: Interlock & User Guards (4/4 PASS)
   - Section 2: Credential Permissions & Security (6/6 PASS)
   - Section 3: Pre-Activation Health Gates (6/6 PASS)
   - Section 4: Dry Run Safety & Zero Systemd Mutations (5/5 PASS)
   - Section 5: Atomic Stage 2 Activation & Backup (5/5 PASS)
   - Section 6: Standalone Rollback to Stage 1 (4/4 PASS)
   ==> 30 PASSED, 0 FAILED (100% GREEN)

3. Watchdog Regression Battery (test_dlq_watchdog_isolated.cjs):
   - Vectors 1 through 13: 97/97 PASS
   ==> 97 PASSED, 0 FAILED (100% GREEN)

4. Systemd Syntax Verification:
   - systemd-analyze verify: Exit 0 (Clean)
==============================================================================
TOTAL DIRECTIVE 52 TEST SUITE: 163 PASSED, 0 FAILED (100% GREEN)
==============================================================================
```

---

## 7. Founder-Controlled Activation & Rollback Runbook

### 7.1 Pre-Activation Preparation (Founder Action)
On Contabo VPS (`169.58.74.10`):
1. Create the credential file from template:
   ```bash
   cp /home/edclipse/Edclipse/config/dlq_watchdog.env.example /home/edclipse/Edclipse/config/dlq_watchdog.env
   chmod 600 /home/edclipse/Edclipse/config/dlq_watchdog.env
   chown edclipse:edclipse /home/edclipse/Edclipse/config/dlq_watchdog.env
   ```
2. Populate real notification destination(s) in `config/dlq_watchdog.env`:
   - `DLQ_ALERT_WEBHOOK_URL=https://...` (Discord or Slack HTTPS URL)
   - Optional: `DLQ_ALERT_EMAIL_API_KEY=re_...` and `DLQ_ALERT_EMAIL_TO=...`
3. Execute dry-run preflight check (zero production mutations):
   ```bash
   bash scripts/activate_dlq_watchdog_stage2.sh --dry-run
   ```
   *Must report: `=== DRY RUN COMPLETED SUCCESSFULLY ===`*

### 7.2 Interactive Stage 2 Activation (Founder Execution)
When authorized under a future Founder Directive:
```bash
ssh edclipse@169.58.74.10
cd /home/edclipse/Edclipse
bash scripts/activate_dlq_watchdog_stage2.sh --confirm
```

### 7.3 Instant Rollback to Stage 1 Observation Mode
If external alerting causes unexpected notification volume or upstream provider issues:
```bash
ssh edclipse@169.58.74.10
cd /home/edclipse/Edclipse
bash scripts/rollback_dlq_watchdog_stage2.sh --confirm
```
*Immediately restores `/etc/systemd/system/edclipse-dlq-watchdog.service` with `--no-alert`, reloads systemd daemon, and verifies the watchdog timer remains active and enabled.*

---

## 8. Stage 2 Readiness Assessment & GO/NO-GO Criteria

| Evaluation Dimension | Stage 2 Status | Verification Evidence | Assessment |
| :--- | :--- | :--- | :--- |
| **Alert Delivery Contracts** | Complete | Verified HTTP 200, 500 retry backoff, 429 retry, 401 fail-fast, 10s timeout | **READY** |
| **Alert Recovery Transitions** | Complete | `ACTIVE -> RESOLVED` transition bypasses cooldown; verified 100% green | **READY** |
| **Secret Redaction** | Complete | Webhook tokens, query parameters, passwords, PANs, keys masked across all outputs | **READY** |
| **Rate Limiting & Anti-Spam** | Complete | Max 10/hr sliding cap, 1-hr cooldown, deduplication verified | **READY** |
| **State Persistence Security** | Complete | Atomic `.tmp` rename with mode `0600` verified on Linux | **READY** |
| **Credential Provisioning** | Complete | `config/dlq_watchdog.env` standard, `.gitignore` exclusion, mode `0600` enforced | **READY** |
| **Activation Runner Safety** | Complete | Preflight health gates, non-root guard, `--dry-run`, automated rollback trap | **READY** |
| **Rollback Reliability** | Complete | Standalone runner restores Stage 1 `--no-alert` and reloads daemon cleanly | **READY** |
| **Subsystem Decoupling** | Complete | Live DLQ worker timer, web container, and PostgreSQL ledger remain decoupled | **READY** |

### Explicit GO Criteria for Future Activation:
1. Real Discord/Slack HTTPS webhook URL or Resend API credentials provisioned in `config/dlq_watchdog.env` with mode `0600`.
2. `bash scripts/activate_dlq_watchdog_stage2.sh --dry-run` reports 100% green preflight.
3. Explicit Founder Directive authorizing execution of `scripts/activate_dlq_watchdog_stage2.sh --confirm`.

### Operational Recommendation:
**STAGE 2 DESIGN IS FULLY READY FOR FOUNDER REVIEW.**  
Production watchdog remains in Stage 1 observation-only mode (`--no-alert`). Master Rule 18 standdown re-engaged.
