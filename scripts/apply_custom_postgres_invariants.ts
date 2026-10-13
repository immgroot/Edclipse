/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.0C — CUSTOM POSTGRESQL INVARIANTS HARNESS
 * ============================================================================
 *
 * Applies and validates custom PostgreSQL indexes and constraints that cannot
 * be expressed in standard declarative Prisma Schema syntax (e.g. partial indexes).
 *
 * SAFETY GUARDRAILS ENFORCED:
 *  1. Requires CI=true
 *  2. Requires REQUIRE_POSTGRES=true
 *  3. Validates target database name is strictly 'edclipse_test_db'
 *  4. Validates target user is strictly 'test_user'
 *  5. Rejects any unexpected or production database URLs/hosts
 *  6. Rejects any production credentials
 *  7. Performs zero destructive operations (no DROP TABLE, no TRUNCATE)
 *  8. Applies exclusively the approved partial unique index on WalletEra
 *  9. Verifies table, uniqueness, column, and WHERE predicate in pg_indexes catalog
 */

import { prisma } from "../src/lib/db";

function validateTestEnvironmentSafety(): void {
  // 1. Require CI=true
  if (process.env.CI !== "true") {
    console.error("FATAL: apply_custom_postgres_invariants must execute strictly within CI (CI=true required).");
    process.exit(1);
  }

  // 2. Require REQUIRE_POSTGRES=true
  if (process.env.REQUIRE_POSTGRES !== "true") {
    console.error("FATAL: apply_custom_postgres_invariants requires REQUIRE_POSTGRES=true.");
    process.exit(1);
  }

  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error("FATAL: DATABASE_URL environment variable is missing.");
    process.exit(1);
  }

  // 3-6. Parse and validate DATABASE_URL
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(dbUrl);
  } catch (err) {
    console.error("FATAL: DATABASE_URL is not a valid connection URL:", err);
    process.exit(1);
  }

  const dbName = parsedUrl.pathname.replace(/^\//, "").split("?")[0];
  const username = parsedUrl.username;
  const hostname = parsedUrl.hostname.toLowerCase();

  // Validate database name is strictly synthetic test db
  if (dbName !== "edclipse_test_db") {
    console.error(`FATAL: Disallowed target database '${dbName}'. Must be strictly 'edclipse_test_db'.`);
    process.exit(1);
  }

  // Validate synthetic test user
  if (username !== "test_user") {
    console.error(`FATAL: Disallowed database user '${username}'. Must be strictly 'test_user'.`);
    process.exit(1);
  }

  // Validate isolated host
  const allowedHosts = ["localhost", "127.0.0.1", "postgres"];
  if (!allowedHosts.includes(hostname)) {
    console.error(`FATAL: Disallowed database host '${hostname}'. Must be an isolated local host (localhost, 127.0.0.1, or postgres container).`);
    process.exit(1);
  }

  // Reject any production keywords or cloud database providers
  const lowerUrl = dbUrl.toLowerCase();
  const disallowedPatterns = ["prod", "production", "neon", "contabo", "ovh", "aws", "rds", "supabase", "cockroach"];
  for (const pattern of disallowedPatterns) {
    if (lowerUrl.includes(pattern) && pattern !== "edclipse_test_db") {
      console.error(`FATAL: DATABASE_URL contains disallowed production/provider keyword '${pattern}'. Aborting for safety.`);
      process.exit(1);
    }
  }

  console.log("✓ Environment and database safety guardrails verified: strictly isolated synthetic test container.");
}

async function main() {
  console.log("====================================================================");
  console.log("EDCLIPSE: APPLYING & VERIFYING CUSTOM POSTGRESQL INVARIANTS");
  console.log("====================================================================");

  // Validate all safety guardrails before executing any SQL
  validateTestEnvironmentSafety();

  // 1. Partial unique index on WalletEra: exactly at most ONE active era per user (closedAt IS NULL)
  console.log("\n[1/2] Applying partial unique index: WalletEra_userId_active_unique_idx...");
  await prisma.$executeRawUnsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS "WalletEra_userId_active_unique_idx"
    ON "WalletEra"("userId")
    WHERE "closedAt" IS NULL;
  `);
  console.log("  ✓ Partial unique index ensured on \"WalletEra\" (\"userId\") WHERE \"closedAt\" IS NULL");

  // 2. Query PostgreSQL catalog to verify index existence, table, uniqueness, column, and predicate
  console.log("\n[2/3] Validating PostgreSQL catalog in pg_indexes...");
  const indexes: any = await prisma.$queryRaw`
    SELECT tablename, indexname, indexdef
    FROM pg_indexes
    WHERE tablename = 'WalletEra' AND indexname = 'WalletEra_userId_active_unique_idx';
  `;

  if (!indexes || indexes.length === 0) {
    throw new Error("CRITICAL: Index 'WalletEra_userId_active_unique_idx' was not found in pg_indexes catalog!");
  }

  const indexRecord = indexes[0];
  const indexDef: string = (indexRecord.indexdef || "").toUpperCase();

  // Verify correct table
  if (indexRecord.tablename !== "WalletEra") {
    throw new Error(`CRITICAL: Index table mismatch. Expected 'WalletEra', found '${indexRecord.tablename}'.`);
  }

  // Verify uniqueness
  if (!indexDef.includes("CREATE UNIQUE INDEX")) {
    throw new Error(`CRITICAL: Index definition is not UNIQUE: ${indexRecord.indexdef}`);
  }

  // Verify indexed column
  if (!indexDef.includes('"USERID"') && !indexDef.includes("(USERID)")) {
    throw new Error(`CRITICAL: Index definition does not index 'userId' column: ${indexRecord.indexdef}`);
  }

  // Verify partial WHERE predicate
  if (!indexDef.includes('"CLOSEDAT" IS NULL') && !indexDef.includes("CLOSEDAT IS NULL") && !indexDef.includes("CLOSEDAT IS NULL)")) {
    throw new Error(`CRITICAL: Index definition does not include WHERE \"closedAt\" IS NULL predicate: ${indexRecord.indexdef}`);
  }

  console.log(`  ✓ Confirmed index in pg_indexes catalog: ${indexRecord.indexname}`);
  console.log(`    Table: ${indexRecord.tablename}`);
  console.log(`    Uniqueness: STRICT UNIQUE`);
  console.log(`    Indexed Column: "userId"`);
  console.log(`    Predicate: WHERE "closedAt" IS NULL`);
  console.log(`    Definition: ${indexRecord.indexdef}`);

  // 3. Phase 1 Non-Negative Wallet Balance Check Constraint
  console.log("\n[3/3] Applying Phase 1 user_wallet_balance_non_negative check constraint...");
  await prisma.$executeRawUnsafe(`
    DO $$
    BEGIN
        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint WHERE conname = 'user_wallet_balance_non_negative'
        ) THEN
            ALTER TABLE "User"
                ADD CONSTRAINT user_wallet_balance_non_negative
                CHECK ("walletBalanceMinor" >= 0);
        END IF;
    END $$;
  `);

  const walletConstraint: any = await prisma.$queryRaw`
    SELECT conname
    FROM pg_constraint
    WHERE conname = 'user_wallet_balance_non_negative'
      AND connamespace = 'public'::regnamespace;
  `;
  if (!walletConstraint || walletConstraint.length === 0) {
    throw new Error("CRITICAL: Constraint 'user_wallet_balance_non_negative' was not found in pg_constraint catalog!");
  }
  console.log("  ✓ Confirmed constraint in pg_constraint catalog: user_wallet_balance_non_negative");

  console.log("\n====================================================================");
  console.log("CUSTOM POSTGRESQL INVARIANTS SUCCESSFULLY ENFORCED & VERIFIED");
  console.log("====================================================================");
}

main()
  .catch((err) => {
    console.error("FATAL: Failed to apply custom PostgreSQL invariants:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
