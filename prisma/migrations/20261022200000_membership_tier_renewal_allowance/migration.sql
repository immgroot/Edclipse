-- AlterTable
ALTER TABLE "MembershipTier" ADD COLUMN IF NOT EXISTS "renewalAllowance" INTEGER NOT NULL DEFAULT 1;
-- Backfill baseline renewal allowances for canonical tiers (DEC-030)
UPDATE "MembershipTier" SET "renewalAllowance" = 3 WHERE "slug" = 'plus';
UPDATE "MembershipTier" SET "renewalAllowance" = 5 WHERE "slug" = 'elite';
UPDATE "MembershipTier" SET "renewalAllowance" = 1 WHERE "slug" IN ('core', 'starter');
