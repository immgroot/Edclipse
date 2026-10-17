-- ============================================================================
-- EDCLIPSE PHASE 3A — MULTI-FACTOR AUTHENTICATION (MFA) SCHEMA MIGRATION
-- ============================================================================
-- Non-destructive, idempotent schema extension for Phase 3A MFA Architecture.
-- 
-- Adds:
-- 1. Envelope-encrypted TOTP secret storage and replay-defense counter to User.
-- 2. Role-based MFA preferences and 14-day staff grace period enforcement deadline.
-- 3. Dedicated MfaEmailCode table with HMAC-SHA256 digests and brute-force tracking.
-- ============================================================================

-- Step 1: Extend User table with Stage 3A MFA fields
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "mfaPreferredMethod" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "mfaSecretEncrypted" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "mfaPendingSecretEncrypted" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "totpLastUsedCounter" BIGINT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "mfaEmailEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "mfaTotpEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "mfaRecoveryCodesGeneratedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "mfaEnforcementDeadline" TIMESTAMP(3);

-- Step 2: Create MfaEmailCode table for HMAC-SHA256 Email OTP codes
CREATE TABLE IF NOT EXISTS "MfaEmailCode" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "attemptsCount" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MfaEmailCode_pkey" PRIMARY KEY ("id")
);

-- Step 3: Add foreign key constraint to User(id) with CASCADE deletion
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'MfaEmailCode_userId_fkey'
    ) THEN
        ALTER TABLE "MfaEmailCode" 
            ADD CONSTRAINT "MfaEmailCode_userId_fkey" 
            FOREIGN KEY ("userId") 
            REFERENCES "User"("id") 
            ON DELETE CASCADE 
            ON UPDATE CASCADE;
    END IF;
END $$;

-- Step 4: Add high-performance indexes for lookup and garbage cleanup
CREATE INDEX IF NOT EXISTS "MfaEmailCode_userId_expiresAt_idx" ON "MfaEmailCode"("userId", "expiresAt");
CREATE INDEX IF NOT EXISTS "MfaEmailCode_codeHash_idx" ON "MfaEmailCode"("codeHash");

-- Step 5: Atomically stamp the 14-day enrollment grace period deadline (NOW() + 14 days)
-- for all existing staff accounts who do not yet have an enforcement deadline.
-- IDEMPOTENT: Subsequent executions only affect records where mfaEnforcementDeadline IS NULL,
-- ensuring existing staff deadlines are permanently preserved and NOT restarted or extended.
UPDATE "User"
SET "mfaEnforcementDeadline" = NOW() + INTERVAL '14 days'
WHERE ("role" IN (
    'FOUNDER', 'CO_FOUNDER', 'SUPER_ADMIN', 'ADMIN',
    'ADMINISTRATOR', 'HEAD_ADMINISTRATOR', 'PLATFORM_ADMIN',
    'BILLING_ADMIN', 'SUPPORT_AGENT', 'SUPPORT', 'MODERATOR', 'HEAD_MODERATOR'
))
AND "mfaEnforcementDeadline" IS NULL;
