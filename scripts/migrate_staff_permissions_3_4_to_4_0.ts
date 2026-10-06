/**
 * ============================================================================
 * EDCLIPSE STAFF & PERMISSIONS 4.0 — MIGRATION CLI EXECUTABLE
 * ============================================================================
 *
 * Safe, transactional CLI tool for previewing and applying the 3.4 -> 4.0
 * permission migration.
 *
 * Usage:
 *   npx tsx scripts/migrate_staff_permissions_3_4_to_4_0.ts --dry-run   (DEFAULT: 0 DB mutations)
 *   npx tsx scripts/migrate_staff_permissions_3_4_to_4_0.ts --apply     (Transactional execution)
 */

import { prisma } from "../src/lib/db";
import {
  generateMigrationPlan,
  executeMigrationPlan,
  formatMigrationPreviewReport,
} from "../src/lib/permissions/migration-tool-4-0";

async function main() {
  const args = process.argv.slice(2);
  const isApply = args.includes("--apply");
  const isDryRun = !isApply || args.includes("--dry-run");

  console.log(`Starting Staff & Permissions 4.0 Migration Tool in ${isDryRun ? "DRY-RUN" : "APPLY"} mode...\n`);

  try {
    // 1. Generate Migration Plan
    const plan = await generateMigrationPlan(prisma, { dryRun: isDryRun });

    // 2. Output Migration Preview Report
    console.log(formatMigrationPreviewReport(plan));

    // 3. Execution Gate
    if (isDryRun) {
      console.log("\n[DRY-RUN FINISHED] Zero database rows were modified. Migration plan validated successfully.");
      process.exit(plan.canApply ? 0 : 1);
    }

    if (!plan.canApply) {
      console.error("\n[EXECUTION ABORTED] Migration plan contains blockers and cannot be applied safely.");
      process.exit(1);
    }

    // 4. Atomic Execution
    console.log("\n[EXECUTING LIVE MIGRATION] Commencing atomic database transaction...");
    const result = await executeMigrationPlan(prisma, plan);
    console.log(`[MIGRATION SUCCESS] ${result.message}`);
    console.log(JSON.stringify(result.mutationsApplied, null, 2));
    process.exit(0);
  } catch (err: any) {
    console.error(`\n[FATAL MIGRATION ERROR] ${err.message}`);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
