-- Rollback: 20261028120000_add_user_username
-- Description: Deterministic rollback DDL script for username column & index removal
-- Governance: Edclipse Master Rule 18 (Founder Authorization Gate).
--
-- RECOVERY PROCEDURE NOTE:
-- Following execution of this DDL rollback script, reconcile Prisma migration tracking
-- using Prisma's official recovery command rather than raw table deletion:
--   npx prisma migrate resolve --rolled-back "20261028120000_add_user_username"
-- This records rolled_back_at in _prisma_migrations while maintaining audit integrity.

DROP INDEX IF EXISTS "User_username_key";
ALTER TABLE "User" DROP COLUMN IF EXISTS "username";
