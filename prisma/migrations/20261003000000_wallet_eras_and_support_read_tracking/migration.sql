-- ==============================================================================
-- EDCLIPSE MIGRATION: 20261003000000_wallet_eras_and_support_read_tracking
--
-- Summary of Additive Schema Changes & Idempotent Backfill:
-- 1. CreateTable "WalletEra" for historical regional financial immutability
-- 2. Enforce UNIQUE("userId", "eraNumber") to guarantee distinct era numbers per user
-- 3. Enforce partial UNIQUE index on "userId" WHERE "closedAt" IS NULL (at most 1 active era)
-- 4. AddColumn "walletEraId" to "WalletTransaction"
-- 5. AddColumn "walletEraId" to "Payment"
-- 6. AddColumn "lastStudentReadAt" and "lastStaffReadAt" to "SupportConversation"
-- 7. Idempotent backfill of Era 1 for all existing users
-- 8. Idempotent linking of unlinked historical transactions and payments to Era 1
-- 9. Safe backfill of read timestamps (prevents historical tickets from becoming unread)
-- ==============================================================================

-- 1. Create WalletEra Table
CREATE TABLE IF NOT EXISTS "WalletEra" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "eraNumber" INTEGER NOT NULL DEFAULT 1,
    "region" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),
    "closingBalanceMinor" INTEGER DEFAULT 0,
    "reason" TEXT,
    "adminId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WalletEra_pkey" PRIMARY KEY ("id")
);

-- Indexes for WalletEra
CREATE INDEX IF NOT EXISTS "WalletEra_userId_idx" ON "WalletEra"("userId");
CREATE INDEX IF NOT EXISTS "WalletEra_userId_eraNumber_idx" ON "WalletEra"("userId", "eraNumber");

-- Strict Uniqueness Protection:
-- A. A user can only have one era for a given eraNumber (e.g. Era 1 cannot duplicate)
CREATE UNIQUE INDEX IF NOT EXISTS "WalletEra_userId_eraNumber_key" ON "WalletEra"("userId", "eraNumber");

-- B. Exactly at most ONE active/open era per user (closedAt IS NULL)
CREATE UNIQUE INDEX IF NOT EXISTS "WalletEra_userId_active_unique_idx" ON "WalletEra"("userId") WHERE "closedAt" IS NULL;

-- Foreign Key: WalletEra -> User (CASCADE on delete)
ALTER TABLE "WalletEra" DROP CONSTRAINT IF EXISTS "WalletEra_userId_fkey";
ALTER TABLE "WalletEra" ADD CONSTRAINT "WalletEra_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 2. Add walletEraId to WalletTransaction
ALTER TABLE "WalletTransaction" ADD COLUMN IF NOT EXISTS "walletEraId" TEXT;
CREATE INDEX IF NOT EXISTS "WalletTransaction_walletEraId_idx" ON "WalletTransaction"("walletEraId");

ALTER TABLE "WalletTransaction" DROP CONSTRAINT IF EXISTS "WalletTransaction_walletEraId_fkey";
ALTER TABLE "WalletTransaction" ADD CONSTRAINT "WalletTransaction_walletEraId_fkey"
    FOREIGN KEY ("walletEraId") REFERENCES "WalletEra"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 3. Add walletEraId to Payment
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "walletEraId" TEXT;
CREATE INDEX IF NOT EXISTS "Payment_walletEraId_idx" ON "Payment"("walletEraId");

ALTER TABLE "Payment" DROP CONSTRAINT IF EXISTS "Payment_walletEraId_fkey";
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_walletEraId_fkey"
    FOREIGN KEY ("walletEraId") REFERENCES "WalletEra"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 4. Add read tracking timestamps to SupportConversation
ALTER TABLE "SupportConversation" ADD COLUMN IF NOT EXISTS "lastStudentReadAt" TIMESTAMP(3);
ALTER TABLE "SupportConversation" ADD COLUMN IF NOT EXISTS "lastStaffReadAt" TIMESTAMP(3);

-- 5. Safe Data Initialization for Read Cursors
-- Guarantees historical handled/closed tickets do NOT appear as unread notifications
UPDATE "SupportConversation"
SET
    "lastStudentReadAt" = COALESCE("updatedAt", "createdAt", CURRENT_TIMESTAMP),
    "lastStaffReadAt" = COALESCE("updatedAt", "createdAt", CURRENT_TIMESTAMP)
WHERE "lastStudentReadAt" IS NULL OR "lastStaffReadAt" IS NULL;

-- 6. Canonical Idempotent Backfill: Provision Era 1 for existing users
-- Ensures every pre-existing user has an authentic Era 1 matching their registration region and currency
INSERT INTO "WalletEra" ("id", "userId", "eraNumber", "region", "currency", "openedAt", "closedAt", "closingBalanceMinor", "reason", "createdAt", "updatedAt")
SELECT
    'era_' || md5(u."id" || '_era1'),
    u."id",
    1,
    COALESCE(u."pricingRegion", 'GLOBAL'),
    COALESCE(u."walletCurrency", CASE WHEN u."pricingRegion" = 'PK' THEN 'PKR' WHEN u."pricingRegion" = 'IN' THEN 'INR' ELSE 'USD' END),
    COALESCE(u."createdAt", CURRENT_TIMESTAMP),
    NULL,
    0,
    'Canonical initial billing era from user registration',
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM "User" u
WHERE NOT EXISTS (
    SELECT 1 FROM "WalletEra" we WHERE we."userId" = u."id"
);

-- 7. Selective Truthful Historical Linking: Link to Era 1 ONLY when provable evidence exists
-- Invariant: Currency must match Era 1, and user must NOT have historical region update logs.
-- If currency is unknown/conflicting or user had historical region updates, walletEraId remains NULL (unclassified/legacy).
UPDATE "WalletTransaction" wt
SET "walletEraId" = we."id"
FROM "WalletEra" we
WHERE wt."userId" = we."userId"
  AND we."eraNumber" = 1
  AND wt."walletEraId" IS NULL
  -- Authoritative currency match: The transaction's recorded currency must match Era 1
  AND UPPER(wt."currency") = UPPER(we."currency")
  -- Guarantee no historical region changes occurred for this user
  AND NOT EXISTS (
      SELECT 1 FROM "AuditLog" al
      WHERE al."userId" = wt."userId"
        AND al."action" IN ('PRICING_REGION_UPDATED', 'REGION_CHANGED')
  )
  AND NOT EXISTS (
      SELECT 1 FROM "AccountAction" aa
      WHERE aa."userId" = wt."userId"
        AND aa."action" IN ('PRICING_REGION_UPDATED', 'REGION_CHANGED')
  )
  -- If linked to a Payment, payment currency must also match
  AND NOT EXISTS (
      SELECT 1 FROM "Payment" p
      WHERE p."id" = wt."paymentId"
        AND UPPER(p."currency") != UPPER(we."currency")
  );

-- 8. Selective Truthful Payment Linking: Link to Era 1 ONLY when provable evidence exists
UPDATE "Payment" p
SET "walletEraId" = we."id"
FROM "WalletEra" we
WHERE p."userId" = we."userId"
  AND we."eraNumber" = 1
  AND p."walletEraId" IS NULL
  -- Authoritative currency match
  AND UPPER(p."currency") = UPPER(we."currency")
  -- Region compatibility (if recorded)
  AND (p."pricingRegion" IS NULL OR UPPER(p."pricingRegion") = UPPER(we."region"))
  -- Guarantee no historical region changes occurred for this user
  AND NOT EXISTS (
      SELECT 1 FROM "AuditLog" al
      WHERE al."userId" = p."userId"
        AND al."action" IN ('PRICING_REGION_UPDATED', 'REGION_CHANGED')
  )
  AND NOT EXISTS (
      SELECT 1 FROM "AccountAction" aa
      WHERE aa."userId" = p."userId"
        AND aa."action" IN ('PRICING_REGION_UPDATED', 'REGION_CHANGED')
  );
