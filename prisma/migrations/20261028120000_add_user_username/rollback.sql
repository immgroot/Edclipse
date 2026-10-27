-- Rollback: 20261028120000_add_user_username
-- Description: Deterministic rollback script for username column removal
-- Governance: Edclipse Master Rule 18

DROP INDEX IF EXISTS "User_username_key";
ALTER TABLE "User" DROP COLUMN IF EXISTS "username";
