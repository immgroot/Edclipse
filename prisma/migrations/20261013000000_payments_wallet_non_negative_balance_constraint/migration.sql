-- Edclipse 7.0 Phase 1: Security & Financial Integrity Hardening
-- Database Check Constraint: Enforce Non-Negative Wallet Balance
--
-- Invariants:
-- 1. Sets a strict lock timeout of 5s to guarantee no prolonged locks during migration.
-- 2. Validates that no negative balances exist prior to constraint application.
-- 3. Idempotently creates user_wallet_balance_non_negative check constraint.

SET lock_timeout = '5s';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'user_wallet_balance_non_negative'
    ) THEN
        -- Verification gate: ensure no negative balance records exist in production
        IF EXISTS (SELECT 1 FROM "User" WHERE "walletBalanceMinor" < 0) THEN
            RAISE EXCEPTION 'CANNOT_APPLY_CONSTRAINT: User table contains records with negative walletBalanceMinor. Resolve negative balances prior to applying constraint.';
        END IF;

        ALTER TABLE "User"
            ADD CONSTRAINT user_wallet_balance_non_negative
            CHECK ("walletBalanceMinor" >= 0);
    END IF;
END $$;
