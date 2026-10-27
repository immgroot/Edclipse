-- Migration: 20261028120000_add_user_username
-- Description: Adds collision-resistant unique username to User model for watermark derivation (Rule 12 / OPEN-DEC-06)
-- Governance: Edclipse Master Rule 18 (Local Development / Staging Plan ONLY. Production execution NOT authorized).

-- 1. Add nullable username column
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "username" TEXT;

-- 2. Auto-populate unique usernames for existing accounts without exposing full emails or private legal names
UPDATE "User"
SET "username" = CASE
  WHEN "role" = 'ADMIN' THEN 'staff_admin'
  WHEN "name" IS NOT NULL AND length(trim("name")) >= 3 THEN lower(regexp_replace(split_part(trim("name"), ' ', 1), '[^a-zA-Z0-9]', '', 'g'))
  WHEN "email" IS NOT NULL THEN lower(regexp_replace(split_part("email", '@', 1), '[^a-zA-Z0-9]', '', 'g'))
  ELSE 'learner_' || substring("id" from 20 for 6)
END
WHERE "username" IS NULL;

-- 3. Ensure all populated usernames meet minimum 3-character invariant
UPDATE "User"
SET "username" = "username" || '_user'
WHERE length("username") < 3;

-- 3b. Safeguard: Append '_user' if username is in reserved system namespaces
UPDATE "User"
SET "username" = "username" || '_user'
WHERE "username" IN (
  'admin', 'administrator', 'edclipse', 'edclipse_admin', 'root', 'system',
  'staff', 'support', 'help', 'billing', 'security', 'api', 'graphql',
  'auth', 'login', 'logout', 'signup', 'register', 'account', 'settings',
  'dashboard', 'courses', 'curriculum', 'webhooks', 'null', 'undefined',
  'anonymous', 'guest', 'test', 'demo'
);

-- 4. Resolve any potential duplicate collisions deterministically
WITH duplicates AS (
  SELECT id, username,
         ROW_NUMBER() OVER (PARTITION BY username ORDER BY id ASC) as row_num
  FROM "User"
)
UPDATE "User" u
SET "username" = d.username || '_' || lpad(d.row_num::text, 2, '0')
FROM duplicates d
WHERE u.id = d.id AND d.row_num > 1;

-- 5. Add unique index
CREATE UNIQUE INDEX IF NOT EXISTS "User_username_key" ON "User"("username");
