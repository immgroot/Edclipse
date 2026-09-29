-- Edclipse Idempotent Additive Migration: Regional Pricing Columns
-- Adds regional pricing columns to User, Course, MembershipTier, and Payment tables.
-- Safe to run repeatedly; will not alter or drop any existing columns or data.

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "pricingRegion" text DEFAULT 'GLOBAL';
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "detectedRegistrationCountry" text;

ALTER TABLE "Course" ADD COLUMN IF NOT EXISTS "pricePKRMinor" integer;
ALTER TABLE "Course" ADD COLUMN IF NOT EXISTS "priceINRMinor" integer;

ALTER TABLE "MembershipTier" ADD COLUMN IF NOT EXISTS "pricePKRMinor" integer;
ALTER TABLE "MembershipTier" ADD COLUMN IF NOT EXISTS "priceINRMinor" integer;

ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "pricingRegion" text;
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "regionalRuleSnapshot" text;
