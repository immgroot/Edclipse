# Production Deployment Checklist & Environment Runbook — EDCLIPSE

This document specifies the authoritative production deployment requirements, environment variable configurations, pre-flight verification gates, and operational runbook for **EDCLIPSE** ("Premium learning. Within reach.").

---

## 1. Environment Variables Matrix

All production environment variables must be securely configured in `/home/edclipse/Edclipse/.env` on the Contabo Cloud VPS prior to deployment.

| Variable Name | Required | Default / Fallback (Dev) | Description & Security Constraints |
| :--- | :--- | :--- | :--- |
| `APP_URL` | **YES** | `http://localhost:3000` | Canonical production URL (`https://edclipse.com`). Trailing slashes are stripped. **Required** in production for email verification links and password resets. Never use `localhost` in production. |
| `DATABASE_URL` | **YES** | None | PostgreSQL 16 connection string pointing to the internal Docker network (`edclipse_postgres:5432`). |
| `DIRECT_URL` | Optional | None | Direct PostgreSQL 16 connection string for Prisma CLI migrations. |
| `SESSION_SECRET` | **YES** | Fail-closed (`>= 32` chars) | 256-bit high-entropy secret string (`>= 32` chars) used for signing authentication cookies (`edclipse_session`, `edclipse_account_status_token`). Fails closed in production if missing or short. |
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
npx tsc --noEmit
# Must output 0 errors.

# 2. Automated Payments 5.3.2 & Edclipse 7.0 Suites
npx tsx scripts/test_payments_5_3_2.ts
npx tsx scripts/test_edclipse_7_0_phase_1.ts
npx tsx scripts/test_edclipse_7_0_phase_2.ts
npx tsx scripts/verify_entitlement_repair_4_0.ts
# Must pass 100% with 0 failures.

# 3. Next.js Production Build
npm run build
# Must compile all static and dynamic routes cleanly with 0 syntax or bundling errors.
```

---

## 3. Database Migration & Data Preservation Rules

1. **Strictly Zero Reset**:
   - Never run `prisma migrate reset` or drop database tables.
   - All existing course lectures, user accounts, progress records, notes, bookmarks, and financial ledgers must be retained.
2. **Safe Additive Schema Updates**:
   - New columns must be either optional (`?`) or provide safe defaults.
   - Use `npx prisma migrate deploy` with `SET lock_timeout = '5s';` and online index creation (`CREATE INDEX CONCURRENTLY IF NOT EXISTS`) where appropriate.
3. **100% Foreign Key Index Coverage**:
   - All foreign key columns in `prisma/schema.prisma` must maintain B-Tree index coverage (`@@index` or `@@unique`).

---

## 4. Email Verification & URL Generation Verification

In `src/lib/tokens.ts` and `src/app/api/auth/verify-email/route.ts`:
- The server reads `process.env.APP_URL`.
- Trailing slashes are automatically sanitized using `const baseUrl = (process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '')`.
- Email links are constructed as `${baseUrl}/verify-email?token=${token}`.
- Tokens are SHA-256 hashed before storage; plaintext tokens are only transmitted in the email payload and expire after 24 hours.

---

## 5. Production Cutover & Health Check Runbook

See [`docs/PRODUCTION_DEPLOYMENT_RUNBOOK.md`](../docs/PRODUCTION_DEPLOYMENT_RUNBOOK.md) for the complete Contabo VPS Docker Compose deployment procedure.

---

## 6. Rollback Safety & Disaster Recovery Separation

- **Routine Application-Only Rollback**: If application errors occur post-deploy, re-tag the preserved Docker image (`docker tag edclipse-web:rollback-<sha> edclipse-web:latest`) and recreate `web` (`docker compose -f docker-compose.prod.yml up -d --no-deps web`). Leave the PostgreSQL 16 database untouched.
- **Strict Prohibition on Database Dump Restoration for Routine Rollbacks**: **NEVER** run `restore_db.sh`, `pg_restore --clean`, or `DROP SCHEMA public CASCADE` during an application rollback, as doing so permanently destroys live orders, verified payments, wallet balances, enrollments, and progress recorded after the backup timestamp.
- **Catastrophic Disaster Recovery (Restricted)**: Restoring a PostgreSQL backup dump is reserved strictly for unrecoverable storage hardware failure and requires explicit written Founder authorization plus post-restore payment webhook reconciliation.
