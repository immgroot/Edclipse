-- ============================================================================
-- EDCLIPSE PHASE 3A — MULTI-FACTOR AUTHENTICATION (MFA) SCHEMA ROLLBACK
-- ============================================================================
-- Clean, non-destructive rollback script for Phase 3A MFA schema changes.
-- Safely removes Stage 3A tables and columns without affecting core LMS data.
-- ============================================================================

-- Step 1: Drop MfaEmailCode indexes and table
DROP INDEX IF EXISTS "MfaEmailCode_userId_expiresAt_idx";
DROP INDEX IF EXISTS "MfaEmailCode_codeHash_idx";
DROP TABLE IF EXISTS "MfaEmailCode";

-- Step 2: Remove added Stage 3A columns from User table
ALTER TABLE "User" DROP COLUMN IF EXISTS "mfaEnforcementDeadline";
ALTER TABLE "User" DROP COLUMN IF EXISTS "mfaRecoveryCodesGeneratedAt";
ALTER TABLE "User" DROP COLUMN IF EXISTS "mfaTotpEnabled";
ALTER TABLE "User" DROP COLUMN IF EXISTS "mfaEmailEnabled";
ALTER TABLE "User" DROP COLUMN IF EXISTS "totpLastUsedCounter";
ALTER TABLE "User" DROP COLUMN IF EXISTS "mfaPendingSecretEncrypted";
ALTER TABLE "User" DROP COLUMN IF EXISTS "mfaSecretEncrypted";
ALTER TABLE "User" DROP COLUMN IF EXISTS "mfaPreferredMethod";
