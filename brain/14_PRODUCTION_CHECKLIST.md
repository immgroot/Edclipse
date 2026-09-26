# Production Deployment Checklist & Environment Runbook — EDCLIPSE

This document specifies the authoritative production deployment requirements, environment variable configurations, pre-flight verification gates, and operational runbook for **EDCLIPSE** ("Premium learning. Within reach.").

---

## 1. Environment Variables Matrix

All production environment variables must be securely configured in the hosting environment (e.g., Vercel Project Settings) prior to deployment.

| Variable Name | Required | Default / Fallback (Dev) | Description & Security Constraints |
| :--- | :--- | :--- | :--- |
| `APP_URL` | **YES** | `http://localhost:3000` | Canonical production URL (e.g. `https://edclipse.com`). Trailing slashes are stripped. **Required** in production for email verification links and password resets. Never use `localhost` in production. |
| `DATABASE_URL` | **YES** | None | PostgreSQL connection string with SSL (`sslmode=require`), hosted on Neon. Must support connection pooling (PgBouncer). |
| `DIRECT_URL` | Optional | None | Direct PostgreSQL connection string for Prisma CLI migrations bypassing transaction pooler. |
| `SESSION_SECRET` | **YES** | Fallback warning | 256-bit high-entropy secret string used for signing authentication cookies (`edclipse_session`, `edclipse_account_status_token`). |
| `RESEND_API_KEY` | **YES** | None | Resend transactional email API key (`re_...`) for verification emails and account notifications. |
| `RESEND_FROM_EMAIL` | Optional | `Edclipse <onboarding@resend.dev>` | Verified domain sender address (e.g. `Edclipse <noreply@edclipse.com>`). |
| `NEXT_PUBLIC_APP_NAME` | Optional | `EDCLIPSE` | Public application name string rendered across client metadata. |
| `ADMIN_EMAIL` | Optional | `admin@edclipse.internal` | Bootstrap seed email for primary system administrator. |
| `ADMIN_PASSWORD` | Optional | Managed via database | Bootstrap seed password; must be changed immediately upon first login. |
| `MFA_ISSUER` | Optional | `EDCLIPSE` | Label displayed in Google Authenticator, 1Password, or Bitwarden for TOTP setup. |
| `NODE_ENV` | Automatic | `production` | Enables React production optimizations, enforces HTTPS-only cookies (`Secure`), and disables debug endpoints. |

---

## 2. Pre-Deployment Verification Gates

Every build must pass all automated verification checks before merging or promoting to production:

```bash
# 1. TypeScript Static Typecheck
npm run tsc -- --noEmit
# Must output 0 errors.

# 2. Automated Financial & Entitlement Suite
node scripts/verify_payment_wallet_suite.js
# Must pass 28/28 tests with 0 failures.

# 3. Master Product Expansion & Security Suite
node scripts/verify_master_expansion_suite.js
# Must pass 13/13 tests with 0 failures.

# 4. Next.js Production Build
npm run build
# Must compile all static and dynamic routes cleanly with 0 syntax or bundling errors.
```

---

## 3. Database Migration & Data Preservation Rules

1. **Strictly Zero Reset**:
   - Never run `prisma migrate reset` or drop database tables.
   - All 142 existing course lectures, user accounts, progress records, notes, bookmarks, and financial ledgers must be retained.
2. **Safe Additive Schema Updates**:
   - New columns must be either optional (`?`) or provide safe defaults (e.g. `trialUsed Boolean @default(false)`).
   - Use `npx prisma db push` or sequential non-destructive migration scripts.
3. **Connection Pooling**:
   - Production workloads on Neon must connect via PgBouncer endpoints to prevent exhausting serverless connection limits.

---

## 4. Email Verification & URL Generation Verification

In `src/lib/tokens.ts` and `src/app/api/auth/verify-email/route.ts`:
- The server reads `process.env.APP_URL`.
- Trailing slashes are automatically sanitized using `const baseUrl = (process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '')`.
- Email links are constructed as `${baseUrl}/verify-email?token=${token}`.
- Tokens are SHA-256 hashed before storage; plaintext tokens are only transmitted in the email payload and expire after 24 hours.

---

## 5. Production Cutover & Health Check Runbook

### Step 1: Pre-Flight Check
1. Confirm all environment variables are saved in Vercel.
2. Verify domain DNS records for custom domain and Resend SPF/DKIM/DMARC records.
3. Run `npm run build` locally or in CI/CD pipeline.

### Step 2: Database Synchronization
1. Execute safe schema synchronization:
   ```bash
   npx prisma db push
   ```
2. Inspect log to ensure no existing columns or tables were dropped.

### Step 3: Post-Deployment Smoke Test
1. **Health & Homepage**: Navigate to `https://<domain>/` — check logo, brand styling ("Premium learning. Within reach."), course catalog, and pricing.
2. **Registration & Email Flow**:
   - Register a test learner account on `/register`.
   - Verify email received in inbox with correct domain URL (`https://<domain>/verify-email?token=...`).
   - Click link and confirm redirection to `/account-status?verified=true`.
3. **Admin Review & Approval**:
   - Log into `/admin/users` using admin credentials + MFA TOTP.
   - Verify pending applicant is visible.
   - Approve account. Confirm applicant enters **Free Tier** (`membershipType: NONE`, `allowance: 0`).
4. **Student Experience**:
   - Sign in as the newly approved student.
   - Verify Free Tier badge and Navbar Wallet pill (`$0.00`).
   - Click "Activate 24-Hour Free Trial" on a course. Confirm video streams with dynamic moving watermark (`EDCLIPSE user***@domain • USR-XXXX`).
   - Confirm trial banner shows 24h countdown.
   - Attempt activating trial on a second course — confirm rejection ("Trial already used").
5. **Subscription & Wallet**:
   - Credit test wallet balance ($10.00). Confirm Navbar displays `$10.00`.
   - Purchase Welcome Offer ($5.99). Confirm wallet deducts to `$4.01` and 5 course allowances granted.
   - Select 1 course with allowance — verify allowance decrements to 4 and course access unlocks.
6. **Single Active Session Test**:
   - Log into the same account in an Incognito window.
   - Confirm original window detects displaced session within 10-20 seconds and redirects to `/login?reason=session_expired`.

---

## 6. Disaster Recovery & Rollback Plan

- **Vercel Instant Rollback**: If application errors occur post-deploy, instantly promote the previous successful deployment in the Vercel dashboard.
- **Neon Branching & Point-in-Time Restore**: Neon provides automated continuous WAL backups and branch points. If accidental data corruption occurs, restore to the timestamp immediately preceding deployment.
- **Account Recovery**: If admin loses TOTP authenticator device, recovery can be performed via server console or database query clearing `mfaSecret` and setting `mfaEnabled = false` for the admin user ID.
