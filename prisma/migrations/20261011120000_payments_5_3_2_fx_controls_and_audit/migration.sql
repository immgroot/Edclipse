-- Edclipse Payments 5.3.2: FX Configuration, Provider Automation & Multi-Currency Overrides

-- 1. Add FX configuration columns to SiteSetting with safe defaults
ALTER TABLE "SiteSetting" ADD COLUMN IF NOT EXISTS "fxAutoProviderEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "SiteSetting" ADD COLUMN IF NOT EXISTS "fxAutoProviderUrl" TEXT DEFAULT 'https://open.er-api.com/v6/latest/USD';
ALTER TABLE "SiteSetting" ADD COLUMN IF NOT EXISTS "fxManualOverridePKR" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "SiteSetting" ADD COLUMN IF NOT EXISTS "fxManualOverrideINR" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "SiteSetting" ADD COLUMN IF NOT EXISTS "fxQuoteDurationMinutes" INTEGER NOT NULL DEFAULT 60;

-- 2. Create FxRateHistory table
CREATE TABLE IF NOT EXISTS "FxRateHistory" (
    "id" TEXT NOT NULL,
    "baseCurrency" TEXT NOT NULL DEFAULT 'USD',
    "targetCurrency" TEXT NOT NULL,
    "rate" DOUBLE PRECISION NOT NULL,
    "rateMicros" INTEGER NOT NULL,
    "source" TEXT NOT NULL,
    "adminId" TEXT,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FxRateHistory_pkey" PRIMARY KEY ("id")
);

-- 3. Indexes for FxRateHistory
CREATE INDEX IF NOT EXISTS "FxRateHistory_targetCurrency_idx" ON "FxRateHistory"("targetCurrency");
CREATE INDEX IF NOT EXISTS "FxRateHistory_createdAt_idx" ON "FxRateHistory"("createdAt");
