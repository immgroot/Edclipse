/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.3.2 — MIGRATION VERIFICATION & IDEMPOTENCY HARNESS
 * ============================================================================
 *
 * Validates that migration 20261011120000_payments_5_3_2_fx_controls_and_audit:
 *  1. Executes successfully against PostgreSQL 16
 *  2. Is strictly idempotent (re-execution succeeds without error)
 *  3. Creates all required columns on SiteSetting
 *  4. Creates FxRateHistory table with appropriate indexes
 *
 * SAFETY GUARDRAILS ENFORCED:
 *  1. Requires CI=true
 *  2. Requires REQUIRE_POSTGRES=true
 *  3. Validates target database name is strictly 'edclipse_test_db'
 *  4. Validates target user is strictly 'test_user'
 *  5. Rejects any unexpected or production database URLs/hosts
 */

import fs from "fs";
import path from "path";
import { prisma } from "../src/lib/db";

function validateTestEnvironmentSafety(): void {
  if (process.env.CI !== "true") {
    console.error("FATAL: validate_payments_5_3_2_migration must execute strictly within CI (CI=true required).");
    process.exit(1);
  }

  if (process.env.REQUIRE_POSTGRES !== "true") {
    console.error("FATAL: validate_payments_5_3_2_migration requires REQUIRE_POSTGRES=true.");
    process.exit(1);
  }

  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error("FATAL: DATABASE_URL environment variable is missing.");
    process.exit(1);
  }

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

  if (dbName !== "edclipse_test_db") {
    console.error(`FATAL: Disallowed target database '${dbName}'. Must be strictly 'edclipse_test_db'.`);
    process.exit(1);
  }

  if (username !== "test_user") {
    console.error(`FATAL: Disallowed database user '${username}'. Must be strictly 'test_user'.`);
    process.exit(1);
  }

  const allowedHosts = ["localhost", "127.0.0.1", "postgres"];
  if (!allowedHosts.includes(hostname)) {
    console.error(`FATAL: Disallowed database host '${hostname}'. Must be an isolated local host.`);
    process.exit(1);
  }

  console.log("✓ Environment and database safety guardrails verified: strictly isolated synthetic test container.");
}

async function main() {
  console.log("====================================================================");
  console.log("EDCLIPSE: VALIDATING PAYMENTS 5.3.2 DATABASE MIGRATION");
  console.log("====================================================================");

  validateTestEnvironmentSafety();

  const migrationDir = path.join(process.cwd(), "prisma", "migrations", "20261011120000_payments_5_3_2_fx_controls_and_audit");
  const sqlFile = path.join(migrationDir, "migration.sql");

  if (!fs.existsSync(sqlFile)) {
    throw new Error(`FATAL: Migration file not found at ${sqlFile}`);
  }

  const sql = fs.readFileSync(sqlFile, "utf-8");
  console.log(`\n[1/4] Loaded migration file: 20261011120000_payments_5_3_2_fx_controls_and_audit/migration.sql (${sql.length} bytes)`);

  // Split into statements
  const statements = sql
    .split(";")
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !s.startsWith("--"));

  console.log(`\n[2/4] Executing ${statements.length} migration statements against PostgreSQL 16...`);
  for (let i = 0; i < statements.length; i++) {
    const stmt = statements[i];
    await prisma.$executeRawUnsafe(stmt);
    console.log(`  ✓ Executed statement ${i + 1}/${statements.length}`);
  }

  // 3. Catalog Verifications
  console.log("\n[3/4] Verifying PostgreSQL catalog structure...");

  // Verify columns on SiteSetting
  const requiredSiteSettingCols = [
    "fxAutoProviderEnabled",
    "fxAutoProviderUrl",
    "fxManualOverridePKR",
    "fxManualOverrideINR",
    "fxQuoteDurationMinutes",
  ];

  for (const col of requiredSiteSettingCols) {
    const res: any = await prisma.$queryRaw`
      SELECT column_name, data_type
      FROM information_schema.columns
      WHERE table_name = 'SiteSetting' AND column_name = ${col};
    `;
    if (!res || res.length === 0) {
      throw new Error(`CRITICAL: Column '${col}' not found on 'SiteSetting' table!`);
    }
    console.log(`  ✓ Verified column 'SiteSetting.${col}' (${res[0].data_type})`);
  }

  // Verify FxRateHistory table
  const tableRes: any = await prisma.$queryRaw`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_name = 'FxRateHistory';
  `;
  if (!tableRes || tableRes.length === 0) {
    throw new Error("CRITICAL: Table 'FxRateHistory' not found in information_schema.tables!");
  }
  console.log("  ✓ Verified table 'FxRateHistory' exists");

  // Verify indexes on FxRateHistory
  const requiredIndexes = [
    "FxRateHistory_targetCurrency_idx",
    "FxRateHistory_createdAt_idx",
  ];

  for (const idx of requiredIndexes) {
    const idxRes: any = await prisma.$queryRaw`
      SELECT indexname, tablename
      FROM pg_indexes
      WHERE tablename = 'FxRateHistory' AND indexname = ${idx};
    `;
    if (!idxRes || idxRes.length === 0) {
      throw new Error(`CRITICAL: Index '${idx}' not found on 'FxRateHistory'!`);
    }
    console.log(`  ✓ Verified index '${idx}' on 'FxRateHistory'`);
  }

  // 4. Test Idempotency: Re-execute the migration statements
  console.log("\n[4/4] Testing migration idempotency (re-executing all statements)...");
  for (let i = 0; i < statements.length; i++) {
    const stmt = statements[i];
    await prisma.$executeRawUnsafe(stmt);
  }
  console.log("  ✓ Strict idempotency verified: re-execution produced zero errors or duplicates");

  console.log("\n====================================================================");
  console.log("PAYMENTS 5.3.2 MIGRATION VERIFICATION COMPLETE: ALL PASS");
  console.log("====================================================================");
}

main()
  .catch((err) => {
    console.error("FATAL: Payments 5.3.2 migration verification failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
