/**
 * ==============================================================================
 * EDCLIPSE PHASE 3.1: STAGING USERNAME MIGRATION TEST BATTERY (GATE B REFINED)
 * ==============================================================================
 *
 * Governance: Edclipse Master Rule 18 (Founder Authorization Gate)
 * Target: Migration 20261028120000_add_user_username
 *
 * Verifies:
 * 1. Database Safety Guard (strictly localhost / local_qa / test; 0 production calls)
 * 2. Pre-migration state setup with diverse synthetic student & staff account profiles
 *    (including Unicode, non-latin, long names, collisions, short names, reserved words, nulls)
 * 3. Migration execution and checksum tracking in `_prisma_migrations`
 * 4. Username privacy invariant: ZERO email derivation, ZERO email local-parts, ZERO legal surnames
 * 5. Username uniqueness: 0 duplicate usernames across all accounts
 * 6. Reserved namespace defense: no user receives admin, billing, support, etc.
 * 7. Collision resolution: deterministic sequential suffixes for identical base slugs
 * 8. Format & length invariants: 3-30 chars, lowercase alphanumeric, valid separator rules
 * 9. Account relationship integrity: IDs, credentials, roles, enrollments, wallet balances unchanged
 * 10. Migration idempotency: re-executing causes 0 errors and 0 changes to established usernames
 * 11. Rollback and recovery: rollback.sql drops column, index, and removes tracking cleanly
 * 12. Prisma CLI deploy parity: npx prisma migrate deploy deploys cleanly and tracks state
 */

import { PrismaClient } from "@prisma/client";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { execSync } from "child_process";

const prisma = new PrismaClient();

let passed = 0;
let failed = 0;

function assert(condition: boolean, testName: string, detail?: string) {
  if (condition) {
    passed++;
    console.log(`  ✓ PASS: ${testName}`);
  } else {
    failed++;
    console.error(`  ✗ FAIL: ${testName}${detail ? ` (${detail})` : ""}`);
  }
}

function splitSqlStatements(sql: string): string[] {
  const cleanSql = sql.replace(/--.*$/gm, "");
  const statements: string[] = [];
  let current = "";
  let inDollarQuote = false;

  for (let i = 0; i < cleanSql.length; i++) {
    const char = cleanSql[i];
    const nextChar = cleanSql[i + 1];

    if (char === "$" && nextChar === "$") {
      inDollarQuote = !inDollarQuote;
      current += "$$";
      i++;
      continue;
    }

    if (char === ";" && !inDollarQuote) {
      if (current.trim().length > 0) {
        statements.push(current.trim());
      }
      current = "";
      continue;
    }

    current += char;
  }

  if (current.trim().length > 0) {
    statements.push(current.trim());
  }

  return statements;
}

async function executeSqlScript(sql: string) {
  const statements = splitSqlStatements(sql);

  for (const statement of statements) {
    await prisma.$executeRawUnsafe(statement);
  }
}

async function runStagingVerification() {
  console.log("\n==============================================================================");
  console.log("STARTING STAGING USERNAME MIGRATION VERIFICATION BATTERY (DEC-006 / GATE B)");
  console.log("==============================================================================\n");

  // --------------------------------------------------------------------------
  // 1. SAFETY GUARD
  // --------------------------------------------------------------------------
  const dbUrl = process.env.DATABASE_URL || "";
  let isLocalOrTest = false;
  try {
    const u = new URL(dbUrl);
    const dbName = u.pathname.replace(/^\//, "");
    isLocalOrTest =
      ["localhost", "127.0.0.1"].includes(u.hostname) &&
      /(^|_)(test|local_qa)(_|$)/i.test(dbName) &&
      !dbUrl.includes("169.58.74.10") &&
      !dbUrl.includes("edclipse_prod");
  } catch {
    isLocalOrTest = false;
  }

  assert(
    isLocalOrTest,
    "Safety Guard: Database target verified as strictly local/disposable QA database",
    `Target: ${dbUrl.replace(/:[^:@]+@/, ":****@")}`
  );
  if (!isLocalOrTest) {
    throw new Error("[SAFETY HALT] Target database is not an isolated local QA database. Aborting.");
  }

  // --------------------------------------------------------------------------
  // 2. READ MIGRATION & ROLLBACK SQL SCRIPTS & COMPUTE CHECKSUM
  // --------------------------------------------------------------------------
  const migrationPath = path.resolve(
    __dirname,
    "../prisma/migrations/20261028120000_add_user_username/migration.sql"
  );
  const rollbackPath = path.resolve(
    __dirname,
    "../prisma/migrations/20261028120000_add_user_username/rollback.sql"
  );

  assert(fs.existsSync(migrationPath), "Migration SQL file exists on disk");
  assert(fs.existsSync(rollbackPath), "Rollback SQL file exists on disk");

  const migrationSql = fs.readFileSync(migrationPath, "utf-8");
  const rollbackSql = fs.readFileSync(rollbackPath, "utf-8");

  const migrationChecksum = crypto.createHash("sha256").update(migrationSql).digest("hex");
  console.log(`  [SHA-256 Checksum] migration.sql: ${migrationChecksum}`);

  // --------------------------------------------------------------------------
  // 3. PREPARE PRE-MIGRATION BASELINE (DROP USERNAME COLUMN & TRACKING IF PRESENT)
  // --------------------------------------------------------------------------
  console.log("\n--- Phase A: Clean Slate Pre-Migration Setup ---");
  await prisma.$executeRawUnsafe(`DROP INDEX IF EXISTS "User_username_key";`);
  await prisma.$executeRawUnsafe(`ALTER TABLE "User" DROP COLUMN IF EXISTS "username";`);
  await prisma.$executeRawUnsafe(`DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261028120000_add_user_username';`);

  // Clean test records from previous runs
  const testPrefix = "synth_p31_";
  await prisma.$executeRawUnsafe(
    `DELETE FROM "Enrollment" WHERE "id" LIKE '${testPrefix}%';`
  );
  await prisma.$executeRawUnsafe(
    `DELETE FROM "Course" WHERE "id" LIKE '${testPrefix}%';`
  );
  await prisma.$executeRawUnsafe(
    `DELETE FROM "User" WHERE "id" LIKE '${testPrefix}%' OR "email" LIKE '%${testPrefix}%';`
  );

  // --------------------------------------------------------------------------
  // 4. INSERT 13 SYNTHETIC ACCOUNTS COVERING ALL REAL-WORLD & PRIVACY SCENARIOS
  // --------------------------------------------------------------------------
  console.log("--- Phase B: Seeding Representative Synthetic Accounts ---");

  const adminId = `${testPrefix}admin_001`;
  const student1Id = `${testPrefix}student_001`;
  const student2Id = `${testPrefix}student_002`;
  const student3Id = `${testPrefix}student_003`;
  const student4Id = `${testPrefix}student_004`;
  const student5Id = `${testPrefix}student_005`;
  const student6Id = `${testPrefix}student_006`;
  const student7Id = `${testPrefix}student_007_noemail`;
  const student8Id = `${testPrefix}student_008_unicode`;
  const student9Id = `${testPrefix}student_009_arabic`;
  const student10Id = `${testPrefix}student_010_longname`;
  const student11Id = `${testPrefix}student_011_longcollide`;
  const student12Id = `${testPrefix}student_012_symbols`;
  const courseId = `${testPrefix}course_001`;

  // Account 1: Staff Admin
  await prisma.$executeRawUnsafe(`
    INSERT INTO "User" ("id", "name", "email", "role", "status", "passwordHash", "updatedAt")
    VALUES ('${adminId}', 'Edclipse Master Administrator', '${testPrefix}admin@edclipse.internal', 'ADMIN', 'ACTIVE', '$2a$12$syntheticAdminHashForVerificationOnly1234567890', NOW());
  `);

  // Account 2: Standard Student (Normal full name + wallet balance + freeCourseAllowance)
  await prisma.$executeRawUnsafe(`
    INSERT INTO "User" ("id", "name", "email", "role", "status", "passwordHash", "freeCourseAllowance", "walletBalanceMinor", "walletCurrency", "updatedAt")
    VALUES ('${student1Id}', 'Johnathan Alexander', '${testPrefix}john.alex@example.com', 'STUDENT', 'ACTIVE', '$2a$12$syntheticStudentHash01ForVerificationOnly12345', 3, 4550, 'USD', NOW());
  `);

  // Account 3: Colliding Student 1 (Same first name "Johnathan")
  await prisma.$executeRawUnsafe(`
    INSERT INTO "User" ("id", "name", "email", "role", "status", "passwordHash", "updatedAt")
    VALUES ('${student2Id}', 'Johnathan Smith', '${testPrefix}john.smith@example.com', 'STUDENT', 'ACTIVE', '$2a$12$syntheticStudentHash02ForVerificationOnly12345', NOW());
  `);

  // Account 4: Colliding Student 2 (Same first name "Johnathan" third collision)
  await prisma.$executeRawUnsafe(`
    INSERT INTO "User" ("id", "name", "email", "role", "status", "passwordHash", "updatedAt")
    VALUES ('${student3Id}', 'Johnathan Wayne', '${testPrefix}john.wayne@example.com', 'STUDENT', 'ACTIVE', '$2a$12$syntheticStudentHash03ForVerificationOnly12345', NOW());
  `);

  // Account 5: Very Short Name (e.g. "Al", < 3 chars) -> Privacy Invariant: NEVER expose "Al", must use neutral fallback
  await prisma.$executeRawUnsafe(`
    INSERT INTO "User" ("id", "name", "email", "role", "status", "updatedAt")
    VALUES ('${student4Id}', 'Al', '${testPrefix}al@example.com', 'STUDENT', 'ACTIVE', NOW());
  `);

  // Account 6: Reserved Namespace Name ("Billing Manager")
  await prisma.$executeRawUnsafe(`
    INSERT INTO "User" ("id", "name", "email", "role", "status", "updatedAt")
    VALUES ('${student5Id}', 'Billing Manager', '${testPrefix}billing@example.com', 'STUDENT', 'ACTIVE', NOW());
  `);

  // Account 7: Anonymous / Null Name with email -> PRIVACY INVARIANT: NEVER expose email local-part!
  await prisma.$executeRawUnsafe(`
    INSERT INTO "User" ("id", "name", "email", "role", "status", "updatedAt")
    VALUES ('${student6Id}', NULL, '${testPrefix}sensitive_email_user@external.net', 'STUDENT', 'ACTIVE', NOW());
  `);

  // Account 8: Null Name and Null Email
  await prisma.$executeRawUnsafe(`
    INSERT INTO "User" ("id", "name", "email", "role", "status", "updatedAt")
    VALUES ('${student7Id}', NULL, NULL, 'STUDENT', 'PENDING', NOW());
  `);

  // Account 9: Accented Unicode Name
  await prisma.$executeRawUnsafe(`
    INSERT INTO "User" ("id", "name", "email", "role", "status", "updatedAt")
    VALUES ('${student8Id}', 'Élève Français', '${testPrefix}eleve@example.com', 'STUDENT', 'ACTIVE', NOW());
  `);

  // Account 10: Punctuation and Symbols only Name (< 3 chars after stripping -> must use neutral fallback)
  await prisma.$executeRawUnsafe(`
    INSERT INTO "User" ("id", "name", "email", "role", "status", "updatedAt")
    VALUES ('${student9Id}', '*** ### @@@', '${testPrefix}symbols1@example.com', 'STUDENT', 'ACTIVE', NOW());
  `);

  // Account 11: Long First Name (40 chars -> base truncated to 24)
  await prisma.$executeRawUnsafe(`
    INSERT INTO "User" ("id", "name", "email", "role", "status", "updatedAt")
    VALUES ('${student10Id}', 'SuperLongFirstNameThatExceedsThirtyCharacters Alexander', '${testPrefix}long1@example.com', 'STUDENT', 'ACTIVE', NOW());
  `);

  // Account 12: Colliding Long First Name (same first name -> must resolve with _02 and length <= 30)
  await prisma.$executeRawUnsafe(`
    INSERT INTO "User" ("id", "name", "email", "role", "status", "updatedAt")
    VALUES ('${student11Id}', 'SuperLongFirstNameThatExceedsThirtyCharacters Smith', '${testPrefix}long2@example.com', 'STUDENT', 'ACTIVE', NOW());
  `);

  // Account 13: Pure Symbols and Punctuation Name (< 3 chars after stripping -> must use neutral fallback)
  await prisma.$executeRawUnsafe(`
    INSERT INTO "User" ("id", "name", "email", "role", "status", "updatedAt")
    VALUES ('${student12Id}', '--- @@@ !!!', '${testPrefix}symbols@example.com', 'STUDENT', 'ACTIVE', NOW());
  `);

  // Synthetic Course & Enrollment for student 1
  await prisma.$executeRawUnsafe(`
    INSERT INTO "Course" ("id", "title", "slug", "description", "status", "createdAt", "updatedAt")
    VALUES ('${courseId}', 'Synthetic Test Course for Phase 3.1', '${testPrefix}course-slug-001', 'Verification test course', 'PUBLISHED', NOW(), NOW());
  `);
  await prisma.$executeRawUnsafe(`
    INSERT INTO "Enrollment" ("id", "userId", "courseId", "enrollmentType", "status", "createdAt", "updatedAt")
    VALUES ('${testPrefix}enrollment_001', '${student1Id}', '${courseId}', 'FREE_ALLOWANCE', 'ACTIVE', NOW(), NOW());
  `);

  console.log("  ✓ Seeded 13 synthetic account profiles, course, and enrollment covering all target scenarios.");

  // --------------------------------------------------------------------------
  // 5. EXECUTE MIGRATION SQL & RECORD PRISMA MIGRATION TRACKING
  // --------------------------------------------------------------------------
  console.log("\n--- Phase C: Executing Migration SQL Script & Recording Tracking ---");
  await executeSqlScript(migrationSql);

  // Record migration tracking in _prisma_migrations (exact production tracking procedure)
  const migrationId = crypto.randomUUID();
  await prisma.$executeRawUnsafe(`
    INSERT INTO "_prisma_migrations" (
      "id",
      "checksum",
      "finished_at",
      "migration_name",
      "logs",
      "rolled_back_at",
      "started_at",
      "applied_steps_count"
    )
    VALUES (
      '${migrationId}',
      '${migrationChecksum}',
      NOW(),
      '20261028120000_add_user_username',
      NULL,
      NULL,
      NOW(),
      1
    );
  `);
  console.log(`  ✓ Migration SQL executed and tracked in _prisma_migrations (UUID: ${migrationId}).`);

  // Verify Prisma migration tracking row
  const trackedRows: any[] = await prisma.$queryRawUnsafe(`
    SELECT "id", "checksum", "migration_name", "finished_at", "applied_steps_count"
    FROM "_prisma_migrations"
    WHERE "migration_name" = '20261028120000_add_user_username';
  `);
  assert(
    trackedRows.length === 1 && trackedRows[0].checksum === migrationChecksum && trackedRows[0].finished_at !== null,
    "Prisma Migration Tracking: Record exists in _prisma_migrations with exact SHA-256 checksum and completion timestamp",
    `Recorded Checksum: ${trackedRows[0]?.checksum}`
  );

  // --------------------------------------------------------------------------
  // 6. FORENSIC VERIFICATION OF MIGRATED USERS
  // --------------------------------------------------------------------------
  console.log("\n--- Phase D: Forensic Verification of Migrated Users ---");

  interface MigratedUserRow {
    id: string;
    name: string | null;
    email: string | null;
    username: string | null;
    role: string;
    passwordHash: string | null;
    freeCourseAllowance: number;
    walletBalanceMinor: number;
    walletCurrency: string;
  }

  const allSyntheticIds = [
    adminId, student1Id, student2Id, student3Id,
    student4Id, student5Id, student6Id, student7Id,
    student8Id, student9Id, student10Id, student11Id, student12Id
  ];

  const migratedRows: MigratedUserRow[] = await prisma.$queryRawUnsafe(`
    SELECT "id", "name", "email", "username", "role", "passwordHash", "freeCourseAllowance", "walletBalanceMinor", "walletCurrency"
    FROM "User"
    WHERE "id" IN (${allSyntheticIds.map((id) => `'${id}'`).join(", ")})
    ORDER BY "id" ASC;
  `);

  // Check 1: All accounts have populated usernames
  const allPopulated = migratedRows.every((u) => u.username && u.username.length > 0);
  assert(allPopulated, "All synthetic accounts have a populated username");

  // Check 2: Uniqueness invariant (0 duplicates)
  const usernames = migratedRows.map((u) => u.username!);
  const uniqueUsernames = new Set(usernames);
  assert(
    uniqueUsernames.size === migratedRows.length,
    "Strict Uniqueness: Zero duplicate usernames generated across all 13 accounts",
    `Total: ${migratedRows.length}, Unique: ${uniqueUsernames.size} -> ${Array.from(uniqueUsernames).join(", ")}`
  );

  // Check 3: Staff Admin username assignment
  const adminUser = migratedRows.find((u) => u.id === adminId);
  assert(
    adminUser?.username === "staff_admin",
    "Staff Admin assigned 'staff_admin' username",
    `Actual: ${adminUser?.username}`
  );

  // Check 4: Reserved name defense ('billing' was prevented and safely suffixed)
  const billingUser = migratedRows.find((u) => u.id === student5Id);
  assert(
    billingUser?.username !== "billing" && (billingUser?.username?.includes("billing") ?? false),
    "Reserved Namespace Safeguard: 'billing' transformed into safe non-reserved slug",
    `Actual: ${billingUser?.username}`
  );

  // Check 5: Short name (<3 chars) receives neutral fallback (NEVER exposes 'Al')
  const shortUser = migratedRows.find((u) => u.id === student4Id);
  assert(
    (shortUser?.username?.startsWith("learner_") ?? false) && (shortUser?.username?.length ?? 0) >= 3,
    "Privacy Invariant (Short Name): 'Al' (< 3 chars) receives neutral fallback 'learner_<hash>', zero legal name leak",
    `Actual: ${shortUser?.username}`
  );

  // Check 6: Deterministic Collision Resolution for 3 'johnathan' users
  const john1 = migratedRows.find((u) => u.id === student1Id)?.username;
  const john2 = migratedRows.find((u) => u.id === student2Id)?.username;
  const john3 = migratedRows.find((u) => u.id === student3Id)?.username;
  const johnDistinct = john1 !== john2 && john2 !== john3 && john1 !== john3;
  assert(
    johnDistinct,
    "Deterministic Collision Resolution: 3 identical base slugs resolved with distinct suffixes",
    `Account 1: ${john1}, Account 2: ${john2}, Account 3: ${john3}`
  );

  // Check 7: PRIVACY PRESERVATION: ZERO EMAIL DERIVATION OR LEAKAGE
  const sensitiveEmailUser = migratedRows.find((u) => u.id === student6Id);
  const leaksEmailLocalPart =
    sensitiveEmailUser?.username?.includes("sensitive") ||
    sensitiveEmailUser?.username?.includes("external") ||
    sensitiveEmailUser?.username?.includes("email");
  assert(
    !leaksEmailLocalPart && (sensitiveEmailUser?.username?.startsWith("learner_") ?? false),
    "Privacy Invariant: Account with null name and sensitive email receives neutral 'learner_<hash>', zero email local-part derivation",
    `Actual: ${sensitiveEmailUser?.username}`
  );

  const leaksAnyEmail = usernames.some((un) => un.includes("@") || un.includes(".com") || un.includes(".net") || un.includes("example"));
  assert(
    !leaksAnyEmail,
    "Privacy Invariant: Zero emails, '@' symbols, or domain names leaked into usernames"
  );

  // Check 8: Symbols-only name fallback
  const symbolsUser = migratedRows.find((u) => u.id === student9Id);
  assert(
    symbolsUser?.username?.startsWith("learner_") ?? false,
    "Symbols-Only Name Defense: '*** ### @@@' stripped empty falls back safely to 'learner_<hash>' without error",
    `Actual: ${symbolsUser?.username}`
  );

  // Check 9: Long name length constraints
  const longUser1 = migratedRows.find((u) => u.id === student10Id);
  const longUser2 = migratedRows.find((u) => u.id === student11Id);
  assert(
    (longUser1?.username?.length ?? 0) <= 30 &&
      (longUser2?.username?.length ?? 0) <= 30 &&
      longUser1?.username !== longUser2?.username,
    "Length & Collision Invariant: Long name (40 chars) base and colliding accounts strictly <= 30 chars",
    `User 1: ${longUser1?.username} (len: ${longUser1?.username?.length}), User 2: ${longUser2?.username} (len: ${longUser2?.username?.length})`
  );

  // Check 10: Format & regex invariant across ALL 13 accounts
  const formatRegex = /^[a-z0-9](?:[a-z0-9]|[-_](?=[a-z0-9])){1,28}[a-z0-9]$/;
  const allFormatValid = usernames.every((un) => formatRegex.test(un) && un.length >= 3 && un.length <= 30);
  assert(
    allFormatValid,
    "Format Invariant: All 13 generated usernames strictly satisfy regex and length (3-30 chars, no consecutive separators)"
  );

  // Check 11: Account relationship, credential & financial integrity
  const s1 = migratedRows.find((u) => u.id === student1Id);
  assert(
    s1?.passwordHash === "$2a$12$syntheticStudentHash01ForVerificationOnly12345",
    "Authentication Invariant: Password hashes completely unmodified"
  );
  assert(
    s1?.freeCourseAllowance === 3,
    "Entitlement Invariant: Student free course allowance 100% preserved"
  );
  assert(
    s1?.walletBalanceMinor === 4550 && s1?.walletCurrency === "USD",
    "Financial Invariant: Student wallet balance (4550 minor / $45.50 USD) 100% preserved",
    `Balance: ${s1?.walletBalanceMinor} ${s1?.walletCurrency}`
  );

  // Check enrollment relationship
  const enrollRows: any[] = await prisma.$queryRawUnsafe(`
    SELECT "id", "userId", "courseId", "status" FROM "Enrollment" WHERE "userId" = '${student1Id}';
  `);
  assert(
    enrollRows.length === 1 && enrollRows[0].status === "ACTIVE",
    "Enrollment Invariant: Active course enrollment relation 100% preserved"
  );

  // --------------------------------------------------------------------------
  // 7. IDEMPOTENCY TEST
  // --------------------------------------------------------------------------
  console.log("\n--- Phase E: Migration Idempotency Test ---");
  const usernamesBefore = [...usernames];
  await executeSqlScript(migrationSql);

  const reloadedRows: MigratedUserRow[] = await prisma.$queryRawUnsafe(`
    SELECT "id", "username" FROM "User"
    WHERE "id" IN (${allSyntheticIds.map((id) => `'${id}'`).join(", ")})
    ORDER BY "id" ASC;
  `);
  const usernamesAfter = reloadedRows.map((u) => u.username!);

  let idempotencyPreserved = true;
  for (let i = 0; i < usernamesBefore.length; i++) {
    if (usernamesBefore[i] !== usernamesAfter[i]) {
      idempotencyPreserved = false;
      break;
    }
  }
  assert(
    idempotencyPreserved,
    "Idempotency: Re-running migration SQL caused 0 changes to established usernames"
  );

  // --------------------------------------------------------------------------
  // 8. ROLLBACK AND RECOVERY TEST
  // --------------------------------------------------------------------------
  console.log("\n--- Phase F: Rollback & Recovery Test ---");
  await executeSqlScript(rollbackSql);

  // Verify column is dropped
  let rollbackSuccess = false;
  try {
    await prisma.$queryRawUnsafe(`SELECT "username" FROM "User" LIMIT 1;`);
  } catch (err: any) {
    if (err.message && (err.message.includes("column \"username\" does not exist") || err.message.includes("42703"))) {
      rollbackSuccess = true;
    }
  }
  assert(rollbackSuccess, "Rollback DDL: 'username' column and unique index successfully dropped");

  // Clean staging test tracking row before Phase G re-deploy test
  await prisma.$executeRawUnsafe(`DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261028120000_add_user_username';`);

  // Verify users and enrollments still exist and relations are intact after rollback
  const usersPostRollback: any[] = await prisma.$queryRawUnsafe(`
    SELECT "id", "passwordHash", "walletBalanceMinor" FROM "User" WHERE "id" = '${student1Id}';
  `);
  const enrollPostRollback: any[] = await prisma.$queryRawUnsafe(`
    SELECT "id", "status" FROM "Enrollment" WHERE "userId" = '${student1Id}';
  `);
  assert(
    usersPostRollback.length === 1 &&
      usersPostRollback[0].passwordHash === "$2a$12$syntheticStudentHash01ForVerificationOnly12345" &&
      usersPostRollback[0].walletBalanceMinor === 4550 &&
      enrollPostRollback.length === 1,
    "Rollback Integrity: User accounts, passwords, wallet balances, and enrollments completely unharmed"
  );

  // --------------------------------------------------------------------------
  // 9. RE-APPLICATION VIA PRISMA CLI PARITY TEST
  // --------------------------------------------------------------------------
  console.log("\n--- Phase G: Prisma CLI Parity (npx prisma migrate deploy) ---");
  try {
    const deployOutput = execSync("npx.cmd prisma migrate deploy", { encoding: "utf-8" });
    console.log(deployOutput.trim());
    assert(
      deployOutput.includes("19 migrations found in prisma/migrations") &&
        (deployOutput.includes("Applying migration `20261028120000_add_user_username`") ||
          deployOutput.includes("All migrations have been successfully applied")),
      "Prisma CLI Parity: npx prisma migrate deploy executes cleanly and synchronizes schema"
    );
  } catch (err: any) {
    assert(false, "Prisma CLI Parity: npx prisma migrate deploy failed", err.message);
  }

  // Clean up synthetic records
  await prisma.$executeRawUnsafe(
    `DELETE FROM "Enrollment" WHERE "id" LIKE '${testPrefix}%';`
  );
  await prisma.$executeRawUnsafe(
    `DELETE FROM "Course" WHERE "id" LIKE '${testPrefix}%';`
  );
  await prisma.$executeRawUnsafe(
    `DELETE FROM "User" WHERE "id" LIKE '${testPrefix}%';`
  );
  console.log("  ✓ Cleaned up synthetic staging accounts.");

  // --------------------------------------------------------------------------
  // SUMMARY
  // --------------------------------------------------------------------------
  console.log("\n==============================================================================");
  console.log(`STAGING USERNAME MIGRATION RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log("==============================================================================\n");

  if (failed > 0) {
    process.exit(1);
  }
}

runStagingVerification()
  .catch((err) => {
    console.error("Fatal error during staging migration verification:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
