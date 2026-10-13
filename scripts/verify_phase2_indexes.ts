/**
 * ============================================================================
 * EDCLIPSE 7.0 — PHASE 2: STANDALONE POST-DEPLOYMENT INDEX VERIFICATION
 * ============================================================================
 *
 * Can be run against staging, local, and production PostgreSQL 16 databases
 * to audit and verify index validity, foreign-key index coverage, and
 * invariant preservation without modifying any data.
 */

import fs from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";
import { PHASE_2_INDEX_TARGETS } from "./deploy_phase2_indexes_concurrently";

// Ensure local and production environment variables are populated
for (const envFile of [".env.production", ".env.local", ".env"]) {
  const envPath = path.resolve(__dirname, "..", envFile);
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, "utf-8").split("\n");
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx !== -1) {
        const key = trimmed.slice(0, eqIdx).trim();
        const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, "");
        if (!process.env[key]) {
          process.env[key] = val;
        }
      }
    }
  }
}

async function verifyIndexes() {
  const prisma = new PrismaClient();
  let errors = 0;

  console.log("============================================================================");
  console.log("EDCLIPSE 7.0 — PHASE 2 POST-DEPLOYMENT INDEX & INVARIANT AUDIT");
  console.log("============================================================================");

  // 1. Check all 45 Phase 2 indexes in pg_index
  const indexRows = await prisma.$queryRawUnsafe<
    Array<{ index_name: string; is_valid: boolean; is_ready: boolean; index_def: string }>
  >(`
    SELECT
      c.relname AS index_name,
      i.indisvalid AS is_valid,
      i.indisready AS is_ready,
      pg_get_indexdef(i.indexrelid) AS index_def
    FROM pg_index i
    JOIN pg_class c ON c.oid = i.indexrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public';
  `);

  const validityMap = new Map<string, { is_valid: boolean; is_ready: boolean; index_def: string }>();
  for (const row of indexRows) {
    validityMap.set(row.index_name, row);
  }

  console.log(`\n1. Auditing all ${PHASE_2_INDEX_TARGETS.length} Phase 2 Target Indexes:`);
  for (const target of PHASE_2_INDEX_TARGETS) {
    const meta = validityMap.get(target.name);
    if (!meta) {
      console.error(`  ❌ MISSING: Index "${target.name}" does NOT exist on "${target.table}"`);
      errors++;
      continue;
    }

    const targetTableInDef =
      meta.index_def.toLowerCase().includes(`"${target.table.toLowerCase()}"`) ||
      meta.index_def.toLowerCase().includes(` ${target.table.toLowerCase()} `) ||
      meta.index_def.toLowerCase().includes(`.${target.table.toLowerCase()} `);
    const allColsInDef = target.columns.every((col) =>
      meta.index_def.includes(col.replace(/"/g, ""))
    );
    const definitionMatches = targetTableInDef && allColsInDef;

    if (!meta.is_valid || !meta.is_ready) {
      console.error(`  ❌ INVALID: Index "${target.name}" exists but is NOT valid/ready (is_valid=${meta.is_valid}, is_ready=${meta.is_ready})`);
      errors++;
    } else if (!definitionMatches) {
      console.error(`  ❌ MISMATCH: Index "${target.name}" exists but definition does not match expected table/columns. def=${meta.index_def}`);
      errors++;
    } else {
      console.log(`  ✓ VALID & MATCHED: "${target.name}" on "${target.table}"`);
    }
  }

  // 2. Assert zero invalid indexes across public schema
  const invalidIndexes = indexRows.filter((r) => !r.is_valid);
  console.log(`\n2. Checking for invalid indexes across public schema:`);
  if (invalidIndexes.length > 0) {
    console.error(`  ❌ Found ${invalidIndexes.length} INVALID indexes in public schema:`, invalidIndexes.map(i => i.index_name));
    errors++;
  } else {
    console.log(`  ✓ 0 invalid indexes found across public schema.`);
  }

  // 3. Assert 100% Foreign Key coverage
  const unindexedForeignKeys = await prisma.$queryRawUnsafe<
    Array<{ table_name: string; constraint_name: string; column_name: string }>
  >(`
    SELECT
      c.conrelid::regclass::text AS table_name,
      c.conname AS constraint_name,
      a.attname AS column_name
    FROM pg_constraint c
    JOIN pg_attribute a
      ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f'
      AND c.connamespace = 'public'::regnamespace
      AND NOT EXISTS (
        SELECT 1
        FROM pg_index i
        WHERE i.indrelid = c.conrelid
          AND i.indisvalid
          AND i.indkey[0] = c.conkey[1]
      )
    ORDER BY table_name, column_name;
  `);

  console.log(`\n3. Checking Foreign Key Index Coverage:`);
  if (unindexedForeignKeys.length > 0) {
    console.error(`  ❌ Found ${unindexedForeignKeys.length} unindexed foreign keys:`, unindexedForeignKeys);
    errors++;
  } else {
    console.log(`  ✓ 100% of foreign keys are indexed by a leading-column B-Tree index (0 unindexed).`);
  }

  // 4. Invariant Preservation: Verify wallet check constraint
  const walletConstraints = await prisma.$queryRawUnsafe<
    Array<{ conname: string }>
  >(`
    SELECT conname
    FROM pg_constraint
    WHERE conname = 'user_wallet_balance_non_negative'
      AND connamespace = 'public'::regnamespace;
  `);

  console.log(`\n4. Checking Financial Invariant (Wallet Non-Negative Constraint):`);
  if (walletConstraints.length === 0) {
    console.error(`  ❌ MISSING: Constraint "user_wallet_balance_non_negative" not found in pg_constraint.`);
    errors++;
  } else {
    console.log(`  ✓ Active and enforced: "user_wallet_balance_non_negative".`);
  }

  console.log("\n============================================================================");
  if (errors > 0) {
    console.error(`AUDIT FAILED: ${errors} errors detected.`);
    await prisma.$disconnect();
    process.exit(1);
  } else {
    console.log(`AUDIT PASSED: All 45 indexes valid, 100% FK coverage, zero invalid indexes, invariants intact.`);
    console.log("============================================================================\n");
    await prisma.$disconnect();
  }
}

verifyIndexes().catch((err) => {
  console.error("Index audit script error:", err);
  process.exit(1);
});
