# Security & Technical Debt Register — EDCLIPSE

**Audited Date:** October 17, 2026  
**Auditor:** Antigravity AI Engineering Pair  
**Baseline Branch:** `feat/edclipse-desktop-d3-4-hotfix-d3-5-importer` (Commit `962cdc7`)  

---

## 1. Active Security Controls & Protections

The Edclipse platform enforces multi-layered defense-in-depth across identity, storage, networking, and execution:

```mermaid
flowchart TD
    subgraph EdgeDefenses ["Edge & Ingress Defense"]
        CaddyTLS["Caddy 2.8 Automatic Let's Encrypt TLS"]
        CSPHeaders["Strict Security Headers (CSP, nosniff, SAMEORIGIN)"]
        RateLimit["Rate Limiting on all Auth & Mutation Endpoints"]
    end

    subgraph AuthSecurity ["Identity & Session Hardening"]
        DualMFA["Dual-Method MFA (TOTP + Email OTP)"]
        AESSecrets["AES-256-GCM Envelope Encryption for Secrets at Rest"]
        Codes64["64-Bit Recovery Codes (Salted Bcrypt Storage)"]
        StepUp["5-Minute Step-Up MFA Re-Authentication"]
        SessionLimits["Staff 5-Session Cap / Student Single-Session Policy"]
        Watchdog["Desktop 60-Second Fail-Closed Watchdog"]
    end

    subgraph DataIntegrity ["Financial & Relational Integrity"]
        PessimisticLocks["PostgreSQL Row Locks (SELECT FOR UPDATE)"]
        CheckBalance["DB-Level Check: walletBalanceMinor >= 0"]
        ZeroCryptoLeak["Zero Automatic Crypto Overpayment Credit"]
        OneWayProgress["One-Way Lecture Progress Completion Invariant"]
    end

    subgraph MediaSovereignty ["Media & AI Sovereignty"]
        LocalAI["100% Local RTX 5080 Whisper (Zero Cloud AI Fees)"]
        SignedTUS["SHA-256 Presigned Direct Video TUS Uploads"]
        Watermarking["Dynamic Anti-Piracy Watermarking (EDCLIPSE@username)"]
        StandbyCollateral["Standby Local Workspace Collateral Staging"]
    end

    EdgeDefenses --> AuthSecurity
    AuthSecurity --> DataIntegrity
    DataIntegrity --> MediaSovereignty
```

---

## 2. Technical Debt & Architectural Risk Register

| Risk / Debt ID | Domain | Severity | Description | Current Impact | Mitigation Plan | Target Milestone |
|---|---|:---:|---|---|---|:---:|
| **TD-01** | Git Repository | **CRITICAL** | Production running from feature branch `feat/edclipse-desktop-d3-4-hotfix-d3-5-importer` which is 12 commits ahead of `main`. | Developers deploying from `main` would deploy an obsolete build lacking MFA and desktop security. | Execute fast-forward Pull Request from feature branch into `main` and tag `v1.3.1-production`. | **Phase 1.1** (Pending Merge) |
| **TD-02** | Database Migrations | **HIGH** | Migration `20261017_phase3a_mfa_schema` applied via direct DDL; not recorded in `_prisma_migrations`. | Future `npx prisma migrate deploy` in container builds could fail or attempt to re-apply DDL. | Run `npx prisma migrate resolve --applied "20261017_phase3a_mfa_schema"` in production container. | **Phase 1.2** (Pending Resolve) |
| **TD-03** | Desktop Testing | **RESOLVED (P1A)** | `apps/edclipse-desktop/package.json` previously lacked an automated test script (`"test"` missing). | **RESOLVED**: Configured Vitest + React Testing Library; 35/35 automated unit tests pass across 6 test suites. | Automated regression test battery added (`npm test`). | **Phase 1A** (Completed) |
| **TD-04** | Desktop Bundle Size | **RESOLVED (P1A)** | Single uncompressed JavaScript bundle `index-Bfvz0tln.js` was 787.45 kB (194 kB gzip). | **RESOLVED**: Code-split via `React.lazy()` + `<Suspense>` and Rollup manual chunks; reduced initial chunk by 84% to 126 kB. | Dynamic view chunking eliminates Vite >500 kB chunk warning. | **Phase 1A** (Completed) |
| **TD-05** | Shared Type Contracts| **LOW** | TypeScript definitions duplicated between `src/lib/types.ts` and `apps/edclipse-desktop/src/types.ts`. | Risk of silent contract drift when backend APIs add or alter response fields. | Extract shared DTOs into `packages/contracts` workspace package. | **Phase 2.3** |
| **TD-06** | Desktop Admin Access | **MEDIUM** | Desktop Control Center currently lacks 16 of the 20 web admin consoles (Payments, Support, RBAC). | Staff must juggle separate browser sessions. | Implement interim SSO deep-links, followed by permanent native Desktop admin views (`SupportDeskView`, `PaymentsLedgerView`, etc.). | **Phase 2.1 & 2.2** |
| **TD-07** | Desktop Packaging | **MEDIUM** | Desktop requires developer tools to build and run (`npm run tauri`). | Non-technical curriculum creators cannot easily install the desktop software. | Build GitHub Actions CI pipeline creating code-signed Windows NSIS/MSI installers with bundled Python/CUDA. | **Phase 4.1** |
| **TD-08** | Payment Webhooks | **LOW** | Failed webhook deliveries require manual database inspection. | Asynchronous network failures during webhook delivery could delay payment fulfillment. | Implement Dead-Letter Queue (DLQ) with exponential backoff worker and admin alert dashboard. | **Phase 4.2** |
| **TD-09** | Video Transcoding Sync| **LOW** | Lecture duration and readiness status after Bunny 1080p encoding requires manual sync. | Staff must periodically check video library to confirm encoding completion. | Add `/api/webhooks/bunny-stream` endpoint to auto-update lecture status and duration on transcode complete. | **Phase 3.2** |

---

## 3. Security Invariants for Future Development

1. **Zero Client-Side Authorization Trust**: Never rely on hidden UI tabs or disabled buttons. Every endpoint must call `requireAuthenticatedUser()`, `requireActiveUser()`, or `requireDesktopStaff()`.
2. **Secret Non-Exposure**: Never expose `BUNNY_STREAM_API_KEY`, `MFA_ENCRYPTION_KEY`, `MFA_HMAC_SECRET`, `SESSION_SECRET`, or `NEXTAUTH_SECRET` in client-accessible bundles or API responses.
3. **Pessimistic Financial Locks**: Every debit, top-up, order fulfillment, and refund must execute within a database transaction holding an exclusive PostgreSQL lock (`SELECT ... FOR UPDATE`).
4. **Local Hardware Whisper Priority**: Subtitle generation and speech-to-text transcription must remain on local GPU hardware (NVIDIA RTX 5080); cloud AI transcription services are strictly disallowed.
