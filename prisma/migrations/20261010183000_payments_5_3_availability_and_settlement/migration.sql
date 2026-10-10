-- Edclipse Payments 5.3: Payment Method Availability Controls & Cross-Currency Settlement Snapshots

-- 1. Add cross-currency settlement snapshot columns to Order
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "settlementAmountMinor" INTEGER;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "settlementCurrency" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "fxRateMicros" INTEGER;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "fxRateSource" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "fxRoundingMode" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "quoteExpiresAt" TIMESTAMP(3);

-- 2. Add cross-currency settlement & subMethod columns to PaymentAttempt
ALTER TABLE "PaymentAttempt" ADD COLUMN IF NOT EXISTS "subMethod" TEXT;
ALTER TABLE "PaymentAttempt" ADD COLUMN IF NOT EXISTS "baseAmountMinor" INTEGER;
ALTER TABLE "PaymentAttempt" ADD COLUMN IF NOT EXISTS "baseCurrency" TEXT;
ALTER TABLE "PaymentAttempt" ADD COLUMN IF NOT EXISTS "settlementAmountMinor" INTEGER;
ALTER TABLE "PaymentAttempt" ADD COLUMN IF NOT EXISTS "settlementCurrency" TEXT;
ALTER TABLE "PaymentAttempt" ADD COLUMN IF NOT EXISTS "fxRateMicros" INTEGER;
ALTER TABLE "PaymentAttempt" ADD COLUMN IF NOT EXISTS "fxRateSource" TEXT;
ALTER TABLE "PaymentAttempt" ADD COLUMN IF NOT EXISTS "fxRoundingMode" TEXT;

-- 3. Create PaymentMethodAvailability table
CREATE TABLE IF NOT EXISTS "PaymentMethodAvailability" (
    "id" TEXT NOT NULL,
    "methodKey" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "subMethod" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "displayName" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'MANUAL_TRANSFER',
    "adminStatus" TEXT NOT NULL DEFAULT 'AVAILABLE',
    "customMessage" TEXT,
    "maintenanceStartsAt" TIMESTAMP(3),
    "maintenanceEndsAt" TIMESTAMP(3),
    "maintenanceTimezone" TEXT DEFAULT 'UTC',
    "starsPriceConfigJson" TEXT,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "updatedByAdminId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentMethodAvailability_pkey" PRIMARY KEY ("id")
);

-- 4. Indexes & Unique Constraints for PaymentMethodAvailability
CREATE UNIQUE INDEX IF NOT EXISTS "PaymentMethodAvailability_methodKey_key" ON "PaymentMethodAvailability"("methodKey");
CREATE INDEX IF NOT EXISTS "PaymentMethodAvailability_method_currency_idx" ON "PaymentMethodAvailability"("method", "currency");
CREATE INDEX IF NOT EXISTS "PaymentMethodAvailability_category_displayOrder_idx" ON "PaymentMethodAvailability"("category", "displayOrder");
CREATE INDEX IF NOT EXISTS "PaymentMethodAvailability_adminStatus_idx" ON "PaymentMethodAvailability"("adminStatus");
