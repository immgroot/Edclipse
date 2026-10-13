/**
 * ============================================================================
 * EDCLIPSE 7.0 — PHASE 2: CONCURRENT ONLINE INDEX ROLLOUT & VALIDATION HELPER
 * (CommonJS Standalone Runner for Native Node.js Environments)
 * ============================================================================
 */

const fs = require("fs");
const path = require("path");
const { PrismaClient } = require("@prisma/client");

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

const PHASE_2_INDEX_TARGETS = [
  // 1. User
  { name: "User_staffBranchId_idx", table: "User", columns: ['"staffBranchId"'] },
  { name: "User_staffRoleId_idx", table: "User", columns: ['"staffRoleId"'] },
  { name: "User_role_status_idx", table: "User", columns: ['"role"', '"status"'] },
  { name: "User_status_createdAt_idx", table: "User", columns: ['"status"', '"createdAt"'] },

  // 2. Course
  { name: "Course_status_sortOrder_idx", table: "Course", columns: ['"status"', '"sortOrder"'] },
  { name: "Course_status_category_idx", table: "Course", columns: ['"status"', '"category"'] },

  // 3. Section & Lecture
  { name: "Section_courseId_status_sortOrder_idx", table: "Section", columns: ['"courseId"', '"status"', '"sortOrder"'] },
  { name: "Lecture_sectionId_status_sortOrder_idx", table: "Lecture", columns: ['"sectionId"', '"status"', '"sortOrder"'] },

  // 4. Progress, Note, Bookmark, Attachment
  { name: "Progress_lectureId_idx", table: "Progress", columns: ['"lectureId"'] },
  { name: "Progress_userId_lastWatchedAt_idx", table: "Progress", columns: ['"userId"', '"lastWatchedAt"'] },
  { name: "Note_userId_updatedAt_idx", table: "Note", columns: ['"userId"', '"updatedAt"'] },
  { name: "Note_lectureId_idx", table: "Note", columns: ['"lectureId"'] },
  { name: "Note_courseId_idx", table: "Note", columns: ['"courseId"'] },
  { name: "Bookmark_userId_courseId_idx", table: "Bookmark", columns: ['"userId"', '"courseId"'] },
  { name: "Bookmark_lectureId_idx", table: "Bookmark", columns: ['"lectureId"'] },
  { name: "Bookmark_courseId_idx", table: "Bookmark", columns: ['"courseId"'] },
  { name: "Attachment_lectureId_idx", table: "Attachment", columns: ['"lectureId"'] },

  // 5. Commerce, Entitlements & Wallet
  { name: "Enrollment_userId_status_idx", table: "Enrollment", columns: ['"userId"', '"status"'] },
  { name: "Enrollment_paymentId_idx", table: "Enrollment", columns: ['"paymentId"'] },
  { name: "Payment_courseId_idx", table: "Payment", columns: ['"courseId"'] },
  { name: "Payment_offerId_idx", table: "Payment", columns: ['"offerId"'] },
  { name: "Payment_tierId_idx", table: "Payment", columns: ['"tierId"'] },
  { name: "Order_courseId_idx", table: "Order", columns: ['"courseId"'] },
  { name: "Order_tierId_idx", table: "Order", columns: ['"tierId"'] },
  { name: "Order_offerId_idx", table: "Order", columns: ['"offerId"'] },
  { name: "WalletTransaction_userId_createdAt_idx", table: "WalletTransaction", columns: ['"userId"', '"createdAt"'] },
  { name: "WalletTransaction_paymentId_idx", table: "WalletTransaction", columns: ['"paymentId"'] },
  { name: "SubscriptionPeriod_userId_status_expiresAt_idx", table: "SubscriptionPeriod", columns: ['"userId"', '"status"', '"expiresAt"'] },
  { name: "SubscriptionPeriod_offerId_idx", table: "SubscriptionPeriod", columns: ['"offerId"'] },
  { name: "SubscriptionPeriod_tierId_idx", table: "SubscriptionPeriod", columns: ['"tierId"'] },
  { name: "SubscriptionPeriod_paymentId_idx", table: "SubscriptionPeriod", columns: ['"paymentId"'] },

  // 6. Referral, Reward, Notification
  { name: "Referral_paymentId_idx", table: "Referral", columns: ['"paymentId"'] },
  { name: "RewardRedemption_subscriptionPeriodId_idx", table: "RewardRedemption", columns: ['"subscriptionPeriodId"'] },
  { name: "Notification_userId_isRead_idx", table: "Notification", columns: ['"userId"', '"isRead"'] },
  { name: "Notification_userId_createdAt_idx", table: "Notification", columns: ['"userId"', '"createdAt"'] },

  // 7. Staff Operations 2.0 & Support Desk
  { name: "PlatformInvitation_invitedByAdminId_idx", table: "PlatformInvitation", columns: ['"invitedByAdminId"'] },
  { name: "StaffTeam_teamLeadId_idx", table: "StaffTeam", columns: ['"teamLeadId"'] },
  { name: "TemporaryPermissionGrant_grantorId_idx", table: "TemporaryPermissionGrant", columns: ['"grantorId"'] },
  { name: "TemporaryPermissionGrant_revokedById_idx", table: "TemporaryPermissionGrant", columns: ['"revokedById"'] },
  { name: "PermissionRequest_reviewedById_idx", table: "PermissionRequest", columns: ['"reviewedById"'] },
  { name: "StaffDelegation_delegatorId_idx", table: "StaffDelegation", columns: ['"delegatorId"'] },
  { name: "SensitiveActionApproval_requesterId_idx", table: "SensitiveActionApproval", columns: ['"requesterId"'] },
  { name: "SensitiveActionApproval_approverId_idx", table: "SensitiveActionApproval", columns: ['"approverId"'] },
  { name: "SupportConversation_userId_updatedAt_idx", table: "SupportConversation", columns: ['"userId"', '"updatedAt"'] },
  { name: "SupportMessage_conversationId_isInternalNote_createdAt_idx", table: "SupportMessage", columns: ['"conversationId"', '"isInternalNote"', '"createdAt"'] },
];

async function deployPhase2IndexesConcurrently(prismaClient) {
  const prisma = prismaClient || new PrismaClient();
  let createdCount = 0;
  let alreadyValidCount = 0;
  let repairedCount = 0;

  console.log("============================================================================");
  console.log("EDCLIPSE 7.0 — PHASE 2 CONCURRENT INDEX ROLLOUT & INTEGRITY VERIFICATION");
  console.log("============================================================================");
  console.log(`Target Indexes Count: ${PHASE_2_INDEX_TARGETS.length}`);

  for (let i = 0; i < PHASE_2_INDEX_TARGETS.length; i++) {
    const target = PHASE_2_INDEX_TARGETS[i];
    const prefix = `[${i + 1}/${PHASE_2_INDEX_TARGETS.length}] ${target.name}`;

    // 1. Inspect pg_index for existing index state
    const indexMeta = await prisma.$queryRawUnsafe(`
      SELECT
        c.relname AS index_name,
        i.indisvalid AS is_valid,
        i.indisready AS is_ready,
        pg_get_indexdef(i.indexrelid) AS index_def
      FROM pg_index i
      JOIN pg_class c ON c.oid = i.indexrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = '${target.name}';
    `);

    if (indexMeta.length > 0) {
      const meta = indexMeta[0];
      const targetTableInDef =
        meta.index_def.toLowerCase().includes(`"${target.table.toLowerCase()}"`) ||
        meta.index_def.toLowerCase().includes(` ${target.table.toLowerCase()} `) ||
        meta.index_def.toLowerCase().includes(`.${target.table.toLowerCase()} `);
      const allColsInDef = target.columns.every((col) =>
        meta.index_def.includes(col.replace(/"/g, ""))
      );
      const definitionMatches = targetTableInDef && allColsInDef;

      if (!meta.is_valid) {
        console.warn(`⚠️  ${prefix}: Detected INVALID index from previous run. Cleaning up...`);
        await prisma.$executeRawUnsafe(`DROP INDEX CONCURRENTLY IF EXISTS "${target.name}";`);
        repairedCount++;
      } else if (!definitionMatches) {
        console.warn(`⚠️  ${prefix}: Detected index definition MISMATCH (${meta.index_def}). Dropping and rebuilding...`);
        await prisma.$executeRawUnsafe(`DROP INDEX CONCURRENTLY IF EXISTS "${target.name}";`);
        repairedCount++;
      } else {
        console.log(`✓  ${prefix}: Already exists, definition matches, and VALID. Skipping.`);
        alreadyValidCount++;
        continue;
      }
    }

    // 2. Concurrently create index online
    const ddl = `CREATE INDEX CONCURRENTLY IF NOT EXISTS "${target.name}" ON "${target.table}"(${target.columns.join(", ")});`;
    console.log(`⚡ ${prefix}: Executing CREATE INDEX CONCURRENTLY...`);
    const startTime = Date.now();
    await prisma.$executeRawUnsafe(ddl);
    const durationMs = Date.now() - startTime;

    // 3. Post-creation validity & definition verification
    const verifyMeta = await prisma.$queryRawUnsafe(`
      SELECT
        i.indisvalid AS is_valid,
        i.indisready AS is_ready,
        pg_get_indexdef(i.indexrelid) AS index_def
      FROM pg_index i
      JOIN pg_class c ON c.oid = i.indexrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = '${target.name}';
    `);

    if (verifyMeta.length === 0 || !verifyMeta[0].is_valid || !verifyMeta[0].is_ready) {
      throw new Error(
        `FATAL: Index "${target.name}" failed verification after creation. is_valid=${verifyMeta[0]?.is_valid}, is_ready=${verifyMeta[0]?.is_ready}`
      );
    }
    const def = verifyMeta[0].index_def;
    const allColsInDef = target.columns.every((col) => def.includes(col.replace(/"/g, "")));
    if (!allColsInDef) {
      throw new Error(`FATAL: Index "${target.name}" created but column definition mismatch. def=${def}`);
    }

    console.log(`✓  ${prefix}: Successfully built & verified VALID in ${durationMs}ms`);
    createdCount++;
  }

  // 4. Overall invalid index check in public schema
  const invalidIndexes = await prisma.$queryRawUnsafe(`
    SELECT
      c.relname AS index_name,
      i.indisvalid AS is_valid
    FROM pg_index i
    JOIN pg_class c ON c.oid = i.indexrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND NOT i.indisvalid;
  `);

  if (invalidIndexes.length > 0) {
    throw new Error(
      `FATAL: Schema contains ${invalidIndexes.length} invalid indexes: ${invalidIndexes.map((x) => x.index_name).join(", ")}`
    );
  }

  console.log("============================================================================");
  console.log(`ROLLOUT COMPLETE:`);
  console.log(`  Newly Created & Validated: ${createdCount}`);
  console.log(`  Pre-existing & Verified:   ${alreadyValidCount}`);
  console.log(`  Repaired / Cleaned up:     ${repairedCount}`);
  console.log(`  Total Phase 2 Indexes:     ${PHASE_2_INDEX_TARGETS.length} (100% VALID & READY)`);
  console.log("============================================================================\n");

  if (!prismaClient) {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  deployPhase2IndexesConcurrently().catch((err) => {
    console.error("Concurrent index deployment error:", err);
    process.exit(1);
  });
}

module.exports = {
  PHASE_2_INDEX_TARGETS,
  deployPhase2IndexesConcurrently,
};
