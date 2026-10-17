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
| `MFA_ENCRYPTION_KEY` | **YES** | Fail-closed (`>= 32` chars) | 256-bit encryption key used for AES-256-GCM envelope encryption of TOTP secrets at rest (`enc:v1:<iv>:<tag>:<ciphertext>`). Never print or expose in logs. |
| `MFA_HMAC_SECRET` | **YES** | Fail-closed (`>= 32` chars) | 256-bit secret used for HMAC-SHA256 digests of single-use 6-digit Email OTP codes. |
| `BUNNY_STREAM_API_KEY` | **YES** | None | Bunny Stream management API key used for library queries, signed embed token generation, and direct TUS ticket issuance. |
| `BUNNY_STREAM_LIBRARY_ID`| **YES** | `763761` | Canonical Bunny Stream video library ID. |
| `MFA_ISSUER` | Optional | `EDCLIPSE` | Label displayed in Google Authenticator, 1Password, or Bitwarden for TOTP setup. |
| `NODE_ENV` | Automatic | `production` | Enables React production optimizations, enforces HTTPS-only cookies (`Secure`), and disables debug endpoints. |

---

## 2. Pre-Deployment Verification Gates

Every build must pass all automated verification checks before merging or promoting to production:

```bash
# 1. Root TypeScript & Security Suites
npx tsc --noEmit
npx tsx tests/test_auth_mfa_desktop_sessions_master_hotfix.ts   # 64/64 PASS
npx tsx tests/test_focused_security_verification_hotfix_v2.ts    # 46/46 PASS

# 2. Automated Payments 5.3.2 & Platform CI Suites
npx tsx scripts/test_payments_5_3_2.ts
npx tsx scripts/test_edclipse_7_0_phase_1.ts
npx tsx scripts/test_edclipse_7_0_phase_2.ts

# 3. Desktop Application Frontend Suite & Production Build (apps/edclipse-desktop)
npm test                                                        # 35/35 PASS
npm run build                                                   # 0 errors, 126 kB entry, 0 warnings

# 4. Desktop Native Rust Core Suite (apps/edclipse-desktop/src-tauri)
cargo test                                                      # 4/4 PASS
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

---

## 7. Phase 1B: Release Preparation & Migration Safety Gate

The following operations are verified, documented, and staged awaiting explicit Founder authorization:

### 7.1 Git Fast-Forward Merge (`feat/edclipse-desktop-d3-4-hotfix-d3-5-importer` -> `main`)
- **Status**: Verified clean ancestor relationship (`ca8c7ac` is direct ancestor of `962cdc7`).
- **Conflict Risk**: 0% (zero divergent commits on `main`).
- **Prerequisite**: Review and commit local Phase 1A changes on the feature branch.
- **Commands**:
  ```bash
  # Step 1: Clean commit of Phase 1A work on feature branch
  git add apps/edclipse-desktop/ CHANGELOG.md README.md brain/
  git commit -m "feat(desktop): Phase 1A safe stabilization - automated Vitest suite & bundle code-splitting"

  # Step 2: Switch to main and fast-forward
  git checkout main
  git merge --ff-only feat/edclipse-desktop-d3-4-hotfix-d3-5-importer

  # Step 3: Apply authoritative production release tag
  git tag -a v1.3.1-production -m "Production Release 1.3.1: Master Hotfix v2 and Phase 1A Foundation"

  # Step 4: Push to GitHub (Requires Founder Approval)
  # git push origin main --tags
  ```

### 7.2 Production PostgreSQL Migration Reconciliation
- **Migration**: `20261017_phase3a_mfa_schema` (14th migration).
- **Physical Schema Status**: Already physically created in production PostgreSQL during Stage 3C deployment.
- **Safety**: 100% non-destructive. Modifies zero tables, runs zero DDL, adds single tracking row to `_prisma_migrations`.
- **Pre-execution Backup**: Preserved at `/home/edclipse/edclipse-backups/edclipse_prod_pre_master_hotfix_v2_20261017_175046.dump` (457 KB, 634 TOC items).
- **Commands**:
  ```bash
  # Execute inside running 'edclipse_web' container on Contabo VPS
  docker compose exec web npx prisma migrate resolve --applied "20261017_phase3a_mfa_schema"

  # Verify migration status
  docker compose exec web npx prisma migrate status
  # Expected: "Database schema is up to date!"
  ```
