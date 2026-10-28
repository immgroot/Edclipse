-- Migration: 20261028120000_add_user_username
-- Description: Adds collision-resistant unique username to User model for watermark derivation (Rule 12 / OPEN-DEC-06 / Gate B)
-- Governance: Edclipse Master Rule 18 (Founder Authorization Gate).

-- 1. Add nullable username column
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "username" TEXT;

-- 2. Auto-populate unique usernames for existing accounts without exposing full emails or private legal names
-- Zero email local-part fallback: missing, short (<3), or unsuitable names fall back to privacy-safe 'learner_<hash>'
UPDATE "User"
SET "username" = CASE
  WHEN "role" = 'ADMIN' THEN 'staff_admin'
  WHEN "name" IS NOT NULL
       AND length(regexp_replace(split_part(trim("name"), ' ', 1), '[^a-zA-Z0-9]', '', 'g')) >= 3
  THEN lower(substring(regexp_replace(split_part(trim("name"), ' ', 1), '[^a-zA-Z0-9]', '', 'g') from 1 for 24))
  ELSE 'learner_' || substring(md5("id") from 1 for 6)
END
WHERE "username" IS NULL;

-- 3. Safeguard: Append '_user' if username is in reserved system namespaces
UPDATE "User"
SET "username" = substring("username" from 1 for 24) || '_user'
WHERE "username" IN (
  'admin', 'administrator', 'edclipse', 'edclipse_admin', 'root', 'system',
  'staff', 'support', 'help', 'billing', 'security', 'api', 'graphql',
  'auth', 'login', 'logout', 'signup', 'register', 'account', 'settings',
  'dashboard', 'courses', 'curriculum', 'webhooks', 'null', 'undefined',
  'anonymous', 'guest', 'test', 'demo'
);

-- 4. Resolve any potential duplicate collisions deterministically (ensuring total length <= 30 chars)
WITH duplicates AS (
  SELECT id, username,
         ROW_NUMBER() OVER (PARTITION BY username ORDER BY id ASC) as row_num
  FROM "User"
)
UPDATE "User" u
SET "username" = rtrim(substring(d.username from 1 for 26), '_-') || '_' || lpad(d.row_num::text, 2, '0')
FROM duplicates d
WHERE u.id = d.id AND d.row_num > 1;

-- 5. Verification check: ensure no invalid usernames exist before creating unique index
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "User"
    WHERE "username" IS NULL
       OR length("username") < 3
       OR length("username") > 30
       OR "username" !~ '^[a-z0-9](?:[a-z0-9]|[-_](?=[a-z0-9])){1,28}[a-z0-9]$'
  ) THEN
    RAISE EXCEPTION 'Username migration safety invariant violated: one or more usernames fail format, length, or separator rules.';
  END IF;
END $$;

-- 6. Add unique index
CREATE UNIQUE INDEX IF NOT EXISTS "User_username_key" ON "User"("username");
