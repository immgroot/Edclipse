-- AlterTable
ALTER TABLE "MembershipTier" ADD COLUMN IF NOT EXISTS "renewalAllowance" INTEGER NOT NULL DEFAULT 1;
