-- ==============================================================================
-- EDCLIPSE PHASE 3.1: RECONCILE MEMBERSHIP TIER RENEWAL ALLOWANCES (HB-04)
-- Migration: 20261023210000_reconcile_membership_tier_slug_renewal_allowances
-- ==============================================================================
-- Forward-only reconciliation for actual production tier slugs ('edclipse-core',
-- 'edclipse-plus', 'edclipse-elite') and canonical baseline slugs ('core', 'plus', 'elite').
--
-- Invariants (DEC-007 / DEC-030):
-- - Core:  Renewal allowance = 1
-- - Plus:  Renewal allowance = 3
-- - Elite: Renewal allowance = 5
--
-- Safety:
-- - 100% Forward-only, auditable migration.
-- - Leaves migration 20261022200000 untouched to preserve migration immutability.
-- - Idempotent WHERE clause matching both prefixed and unprefixed slugs.
-- ==============================================================================

BEGIN;
UPDATE "MembershipTier" SET "renewalAllowance" = 3 WHERE "slug" IN ('plus', 'edclipse-plus');
UPDATE "MembershipTier" SET "renewalAllowance" = 5 WHERE "slug" IN ('elite', 'edclipse-elite');
UPDATE "MembershipTier" SET "renewalAllowance" = 1 WHERE "slug" IN ('core', 'edclipse-core', 'starter');
COMMIT;
