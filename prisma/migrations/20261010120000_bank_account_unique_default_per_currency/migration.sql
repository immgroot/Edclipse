-- Edclipse Payments 5.2 — Enforce at most one non-archived default BankAccount per currency
-- Reconcile any pre-existing duplicate active default accounts per currency (keep most recently updated)
WITH ranked_defaults AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      PARTITION BY UPPER("currency")
      ORDER BY "updatedAt" DESC, "createdAt" DESC, "id" DESC
    ) AS rn
  FROM "BankAccount"
  WHERE "isDefault" = true AND "isArchived" = false
)
UPDATE "BankAccount"
SET "isDefault" = false
WHERE "id" IN (
  SELECT "id" FROM ranked_defaults WHERE rn > 1
);

CREATE UNIQUE INDEX IF NOT EXISTS "BankAccount_currency_default_active_key"
ON "BankAccount"("currency")
WHERE "isDefault" = true AND "isArchived" = false;
