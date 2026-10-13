# Quality Assurance (QA) & Verification System — EDCLIPSE

> [!IMPORTANT]
> **QA stands for Quality Assurance.**
> Quality Assurance in EDCLIPSE is the disciplined, automated, and continuous verification process ensuring platform reliability, data preservation, financial ledger integrity, cryptographic security, and flawless learner experience.

---

## 1. QA Core Principles & Inviolable Rules

1. **Zero Database Reset / Zero Data Loss**:
   - Production test suites and verification scripts must NEVER drop tables, reset schemas, or delete production data.
   - All 142 lectures, real courses, existing users, enrollments, notes, progress, and audit logs must remain completely intact.
2. **Deterministic Test Isolation**:
   - Automated tests create uniquely namespaced test fixtures (e.g. `qa.student.${Date.now()}@edclipse.internal`) and clean up only their own temporary artifacts in a `finally` block.
3. **Atomic Financial & Entitlement Assertions**:
   - Wallet balances (integer cents), payments, allowances, and entitlements must be verified before and after each state change.
   - Unrelated payments must never mutate subscription allowances (verified $1/4 \to 1/4$).

---

## 2. Testing Categories & Coverage Matrix

| Test Category | Description | Verification Scripts |
| :--- | :--- | :--- |
| **Product Model & Lifecycle** | Registration Free Tier defaults, Admin Approval (no auto 45-day membership), Session Stability. | `scripts/verify_master_expansion_suite.js`, `scripts/verify_lifecycle_and_deletion.js` |
| **Course Trial Lifecycle** | One-time 24-hour course trial activation, anti-abuse (single lifetime limit), expiration locking, progress preservation. | `scripts/verify_master_expansion_suite.js` |
| **Payments & Student Wallet** | Purpose selection (`WALLET_CREDIT`, `COURSE_PURCHASE`, `SUBSCRIPTION_PURCHASE`), integer cents ledger, concurrency protection, payment voiding with reversal. | `scripts/verify_payment_wallet_suite.js` |
| **Entitlement Architecture** | Centralized evaluation (`NONE`, `ACTIVE_TRIAL`, `ACTIVE_SUBSCRIPTION`, `ACTIVE_PAID`, `ACTIVE_COMPLIMENTARY`, `EXPIRED_ONLY`), duplicate purchase blocking. | `scripts/verify_payment_wallet_suite.js` |
| **Loyalty & Referrals** | Anti-stacking rules, referral qualification strictly on paid subscription (+50 pts), Admin Reward Manager fulfillment. | `scripts/verify_referral_rewards_watermark_suite.js`, `scripts/verify_e2e_subscription_loyalty_and_fixes.js` |
| **Media & Anti-Piracy Security** | Authenticated video stream proxying, Google Drive embed HUD, dynamic drifting watermark (`EDCLIPSE pa***@gmail.com • USR-XXXX`), Fullscreen API on player container. | `scripts/verify_master_expansion_suite.js` |
| **Course Materials & Attachments** | Authorization checks, safe link protocol validation, doc/docx and PDF stream proxying, in-app text preview. | `scripts/verify_master_expansion_suite.js` |
| **Cryptographic & Admin MFA** | RFC 6238 TOTP engine, Base32 encode/decode, timing-safe evaluation, mandatory login challenge. | `scripts/test_mfa.js`, `scripts/verify_master_expansion_suite.js` |
| **Notification Center & UX** | Internal notifications, mark-as-read updates, timed dismissible promotional popup (7–8s) with persistent 24h dismissal. | `scripts/verify_master_expansion_suite.js` |

---

## 3. Automated Test Suite Execution

All test suites can be executed via Node.js in the terminal:

```bash
# 1. Master Product Expansion & QA Suite (Trial, Free Tier, Watermark, Notifications, MFA)
node scripts/verify_master_expansion_suite.js

# 2. Payment & Student Wallet Suite (Entitlement preservation, integer cents ledger, voiding)
node scripts/verify_payment_wallet_suite.js

# 3. Referral, Rewards & Anti-Stacking Suite
node scripts/verify_referral_rewards_watermark_suite.js

# 4. TypeScript Type Safety Check
node ./node_modules/typescript/bin/tsc --noEmit

# 5. Production Build Verification
node ./node_modules/next/dist/bin/next build
```

---

## 4. Verification Checkpoints for Release

Before any production deployment to the Contabo Cloud VPS (`docker-compose.prod.yml`):
- [x] All lectures and curriculum records verified intact in PostgreSQL 16.
- [x] Zero database drop or reset commands executed.
- [x] `tsc --noEmit` exits with 0 errors.
- [x] `next build` compiles all routes successfully.
- [x] Payments 5.3.2, Edclipse 7.0 Phase 1, Edclipse 7.0 Phase 2, and Entitlement 4.0 verification suites report 100% pass rate.
