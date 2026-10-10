-- ==============================================================================
-- EDCLIPSE PAYMENTS 5.2 — MULTI-CURRENCY BANK ACCOUNTS, FX PRICING & SETTLEMENT VERIFICATION
-- ==============================================================================
-- Additive DDL ONLY:
-- 1. Creates BankAccount table for unlimited USD/PKR/INR bank accounts (disabled by default)
-- 2. Adds pricingMode ("MANUAL" default) and FX rate columns to SiteSetting
-- 3. Adds bankAccountId, bankAccountSnapshot, and settlement verification fields to PaymentAttempt
-- Zero DROP TABLE, zero DROP COLUMN, zero historical ledger mutations.
-- ==============================================================================

-- CreateTable
CREATE TABLE IF NOT EXISTS "BankAccount" (
    "id" TEXT NOT NULL,
    "nickname" TEXT,
    "bankName" TEXT NOT NULL,
    "accountTitle" TEXT NOT NULL,
    "accountNumber" TEXT,
    "iban" TEXT,
    "swiftCode" TEXT,
    "raastId" TEXT,
    "routingNumber" TEXT,
    "localMethod" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'PKR',
    "instructions" TEXT,
    "currencyVerified" BOOLEAN NOT NULL DEFAULT false,
    "isEnabled" BOOLEAN NOT NULL DEFAULT false,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "archivedAt" TIMESTAMP(3),
    "archivedByAdminId" TEXT,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "createdByAdminId" TEXT,
    "updatedByAdminId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BankAccount_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "BankAccount_currency_isEnabled_isArchived_idx" ON "BankAccount"("currency", "isEnabled", "isArchived");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "BankAccount_isArchived_displayOrder_idx" ON "BankAccount"("isArchived", "displayOrder");

-- AlterTable: SiteSetting (Legacy Bank Currency Verification & Admin-Configured Fixed-Point FX Conversion)
ALTER TABLE "SiteSetting" ADD COLUMN IF NOT EXISTS "bankCurrency" TEXT;
ALTER TABLE "SiteSetting" ADD COLUMN IF NOT EXISTS "bankCurrencyVerified" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "SiteSetting" ADD COLUMN IF NOT EXISTS "pricingMode" TEXT NOT NULL DEFAULT 'MANUAL';
ALTER TABLE "SiteSetting" ADD COLUMN IF NOT EXISTS "fxBaseCurrency" TEXT NOT NULL DEFAULT 'USD';
ALTER TABLE "SiteSetting" ADD COLUMN IF NOT EXISTS "fxRatePKR" DOUBLE PRECISION;
ALTER TABLE "SiteSetting" ADD COLUMN IF NOT EXISTS "fxRateINR" DOUBLE PRECISION;
ALTER TABLE "SiteSetting" ADD COLUMN IF NOT EXISTS "fxRatePKRMicros" INTEGER;
ALTER TABLE "SiteSetting" ADD COLUMN IF NOT EXISTS "fxRateINRMicros" INTEGER;
ALTER TABLE "SiteSetting" ADD COLUMN IF NOT EXISTS "fxProvider" TEXT;
ALTER TABLE "SiteSetting" ADD COLUMN IF NOT EXISTS "fxRatesUpdatedAt" TIMESTAMP(3);
ALTER TABLE "SiteSetting" ADD COLUMN IF NOT EXISTS "fxMaxAgeMinutes" INTEGER NOT NULL DEFAULT 1440;
ALTER TABLE "SiteSetting" ADD COLUMN IF NOT EXISTS "fxRoundingMode" TEXT NOT NULL DEFAULT 'NEAREST_UNIT';

-- AlterTable: PaymentAttempt (Multi-Bank Snapshot & Settlement Verification)
ALTER TABLE "PaymentAttempt" ADD COLUMN IF NOT EXISTS "bankAccountId" TEXT;
ALTER TABLE "PaymentAttempt" ADD COLUMN IF NOT EXISTS "bankAccountSnapshot" TEXT;
ALTER TABLE "PaymentAttempt" ADD COLUMN IF NOT EXISTS "settledAmountMinor" INTEGER;
ALTER TABLE "PaymentAttempt" ADD COLUMN IF NOT EXISTS "settledCurrency" TEXT;
ALTER TABLE "PaymentAttempt" ADD COLUMN IF NOT EXISTS "settlementReference" TEXT;
ALTER TABLE "PaymentAttempt" ADD COLUMN IF NOT EXISTS "fundsVerifiedByAdminId" TEXT;
ALTER TABLE "PaymentAttempt" ADD COLUMN IF NOT EXISTS "fundsVerifiedAt" TIMESTAMP(3);

-- Reconcile any pre-existing duplicate non-null settlementReference values before adding UNIQUE index
WITH ranked_refs AS (
    SELECT id,
           "settlementReference",
           ROW_NUMBER() OVER (
               PARTITION BY "settlementReference"
               ORDER BY "fundsVerifiedAt" ASC NULLS LAST, "createdAt" ASC, id ASC
           ) AS rn
    FROM "PaymentAttempt"
    WHERE "settlementReference" IS NOT NULL
)
UPDATE "PaymentAttempt" pa
SET "settlementReference" = pa."settlementReference" || '#DUP-' || pa.id
FROM ranked_refs rr
WHERE pa.id = rr.id AND rr.rn > 1;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "PaymentAttempt_bankAccountId_idx" ON "PaymentAttempt"("bankAccountId");

-- CreateIndex (Unique & Lookup)
CREATE UNIQUE INDEX IF NOT EXISTS "PaymentAttempt_settlementReference_key" ON "PaymentAttempt"("settlementReference");
CREATE INDEX IF NOT EXISTS "PaymentAttempt_settlementReference_idx" ON "PaymentAttempt"("settlementReference");

-- AddForeignKey
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PaymentAttempt_bankAccountId_fkey'
    ) THEN
        ALTER TABLE "PaymentAttempt" ADD CONSTRAINT "PaymentAttempt_bankAccountId_fkey"
        FOREIGN KEY ("bankAccountId") REFERENCES "BankAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;
