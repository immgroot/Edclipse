-- ==============================================================================
-- EDCLIPSE PAYMENTS 5.0B — MILESTONE 1 MIGRATION: MANUAL BANK TRANSFER
-- ==============================================================================
-- Additive DDL ONLY:
-- 1. Adds bank transfer configuration fields to SiteSetting
-- 2. Adds receipt URL and storage key fields to PaymentAttempt
-- Zero DROP TABLE, zero DROP COLUMN, zero historical ledger mutations.
-- ==============================================================================

-- AlterTable
ALTER TABLE "SiteSetting" ADD COLUMN IF NOT EXISTS "bankTransferEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "SiteSetting" ADD COLUMN IF NOT EXISTS "bankName" TEXT;
ALTER TABLE "SiteSetting" ADD COLUMN IF NOT EXISTS "bankAccountTitle" TEXT;
ALTER TABLE "SiteSetting" ADD COLUMN IF NOT EXISTS "bankAccountNumber" TEXT;
ALTER TABLE "SiteSetting" ADD COLUMN IF NOT EXISTS "bankIban" TEXT;
ALTER TABLE "SiteSetting" ADD COLUMN IF NOT EXISTS "bankSwiftCode" TEXT;
ALTER TABLE "SiteSetting" ADD COLUMN IF NOT EXISTS "bankRaastId" TEXT;

-- AlterTable
ALTER TABLE "PaymentAttempt" ADD COLUMN IF NOT EXISTS "receiptUrl" TEXT;
ALTER TABLE "PaymentAttempt" ADD COLUMN IF NOT EXISTS "receiptKey" TEXT;
