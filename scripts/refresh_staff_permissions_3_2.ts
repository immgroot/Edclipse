import { PrismaClient } from "@prisma/client";
import {
  STAFF_ROLES_3_0,
  ROLE_METADATA_3_0,
  DEFAULT_ROLE_PERMISSIONS_3_0,
  PERMISSION_REGISTRY,
  StaffRoleCode3,
} from "../src/lib/permissions/registry";

const prisma = new PrismaClient();

const OBSOLETE_PERMISSIONS = [
  "tracks.view",
  "tracks.manage",
  "support.ticket.handover",
];

async function main() {
  const isDryRun = process.argv.includes("--dry-run");

  console.log("============================================================");
  console.log(`EDCLIPSE 3.2 — ${isDryRun ? "DRY-RUN (SIMULATION)" : "IDEMPOTENT PRODUCTION"} PERMISSION REFRESH`);
  console.log("============================================================\n");

  if (isDryRun) {
    console.log(">>> NOTICE: RUNNING IN DRY-RUN MODE — ZERO MUTATIONS WILL OCCUR <<<\n");
  }

  const validPermissionIds = new Set(PERMISSION_REGISTRY.map((p) => p.id));
  console.log(`[Registry] Total active registered permissions in 3.2: ${validPermissionIds.size}`);

  // 1. Verify Founder / Super Admin Protection
  const founder = await prisma.user.findFirst({
    where: {
      OR: [
        { role: "FOUNDER" },
        { role: "SUPER_ADMIN" },
      ],
    },
    select: {
      id: true,
      email: true,
      role: true,
      superAdminClaimedAt: true,
    },
  });

  if (!founder) {
    throw new Error("[CRITICAL] No Founder / Super Admin account discovered! Halting refresh.");
  }
  console.log(`[Invariant] Verified platform Founder: ${founder.email} (ID: ${founder.id}, Role: ${founder.role})`);
  console.log(`  -> superAdminClaimedAt: ${founder.superAdminClaimedAt ? founder.superAdminClaimedAt.toISOString() : "None"} (PRESERVED)`);

  const founderCount = await prisma.user.count({
    where: {
      OR: [
        { role: "FOUNDER" },
        { role: "SUPER_ADMIN" },
      ],
    },
  });
  console.log(`  -> Total Founder / Super Admin user records in database: ${founderCount} (Protected invariant)`);

  // 2. Count Obsolete vs Valid Permissions across RolePermission and StaffPermissionOverride
  console.log("\n[Cleanup & Preservation Audit]");
  const obsoleteRolePermCount = await prisma.rolePermission.count({
    where: { permission: { in: OBSOLETE_PERMISSIONS } },
  });
  const obsoleteOverrideCount = await prisma.staffPermissionOverride.count({
    where: { permission: { in: OBSOLETE_PERMISSIONS } },
  });

  const validAllowOverrides = await prisma.staffPermissionOverride.count({
    where: { effect: "ALLOW", permission: { notIn: OBSOLETE_PERMISSIONS } },
  });
  const validDenyOverrides = await prisma.staffPermissionOverride.count({
    where: { effect: "DENY", permission: { notIn: OBSOLETE_PERMISSIONS } },
  });
  const totalValidOverrides = validAllowOverrides + validDenyOverrides;

  console.log(`  -> Obsolete RolePermission rows to prune: ${obsoleteRolePermCount} (${OBSOLETE_PERMISSIONS.join(", ")})`);
  console.log(`  -> Obsolete StaffPermissionOverride rows to prune: ${obsoleteOverrideCount}`);
  console.log(`  -> Valid StaffPermissionOverride rows PRESERVED: ${totalValidOverrides} (ALLOW: ${validAllowOverrides}, DENY: ${validDenyOverrides})`);

  if (!isDryRun) {
    if (obsoleteRolePermCount > 0) {
      const delRole = await prisma.rolePermission.deleteMany({
        where: { permission: { in: OBSOLETE_PERMISSIONS } },
      });
      console.log(`     [EXECUTED] Pruned ${delRole.count} rows from RolePermission`);
    }
    if (obsoleteOverrideCount > 0) {
      const delOver = await prisma.staffPermissionOverride.deleteMany({
        where: { permission: { in: OBSOLETE_PERMISSIONS } },
      });
      console.log(`     [EXECUTED] Pruned ${delOver.count} rows from StaffPermissionOverride`);
    }
  } else {
    console.log(`     [DRY-RUN] Pruning simulated. 0 rows deleted.`);
  }

  // 3. StaffRole Table Metadata Sync
  console.log("\n[StaffRole] Syncing canonical 3.2 role metadata...");
  let platformBranch = await prisma.staffBranch.findFirst({
    where: { code: "PLATFORM" },
  });

  if (!platformBranch && !isDryRun) {
    platformBranch = await prisma.staffBranch.create({
      data: {
        code: "PLATFORM",
        name: "Platform Operations",
        description: "Primary operational branch for staff and administration",
        ceilingJson: JSON.stringify(Array.from(validPermissionIds)),
      },
    });
    console.log(`  -> Created PLATFORM branch: ${platformBranch.id}`);
  } else if (!platformBranch && isDryRun) {
    console.log(`  -> [DRY-RUN] Would create PLATFORM branch`);
  } else {
    console.log(`  -> Found existing PLATFORM branch: ${platformBranch?.id}`);
  }

  const roleRecordMap: Record<string, string> = {};

  for (const roleCode of STAFF_ROLES_3_0) {
    const meta = ROLE_METADATA_3_0[roleCode];
    if (!isDryRun && platformBranch) {
      const roleRecord = await prisma.staffRole.upsert({
        where: { code: roleCode },
        update: {
          name: meta.name,
          description: meta.description,
          hierarchyLevel: meta.hierarchyLevel,
          isSystemRole: true,
          isArchived: false,
        },
        create: {
          code: roleCode,
          name: meta.name,
          description: meta.description,
          branchId: platformBranch.id,
          hierarchyLevel: meta.hierarchyLevel,
          isSystemRole: true,
          isArchived: false,
        },
      });
      roleRecordMap[roleCode] = roleRecord.id;
      console.log(`  -> Synced StaffRole: ${roleCode} (Level ${meta.hierarchyLevel})`);
    } else {
      console.log(`  -> [DRY-RUN] Would upsert StaffRole: ${roleCode} (Level ${meta.hierarchyLevel})`);
    }
  }

  // 4. RolePermission Table Current vs Proposed Comparison
  console.log("\n[RolePermission] Evaluating Current vs Proposed Role Permissions...");
  const currentRolePermGroups = await prisma.rolePermission.groupBy({
    by: ["role"],
    _count: { permission: true },
  });
  const currentCountMap: Record<string, number> = {};
  currentRolePermGroups.forEach((r) => {
    currentCountMap[r.role] = r._count.permission;
  });

  for (const roleCode of STAFF_ROLES_3_0) {
    const defaultPerms = DEFAULT_ROLE_PERMISSIONS_3_0[roleCode] || [];
    const currentCount = currentCountMap[roleCode] || 0;
    const proposedCount = defaultPerms.length;

    // Verify all permissions in default preset are valid 3.2 permissions
    for (const p of defaultPerms) {
      if (!validPermissionIds.has(p)) {
        throw new Error(`[CRITICAL] Invalid permission code '${p}' configured in default preset for ${roleCode}!`);
      }
    }

    if (!isDryRun) {
      // Replace role permissions atomically for this role
      await prisma.$transaction(async (tx) => {
        await tx.rolePermission.deleteMany({
          where: { role: roleCode },
        });

        if (defaultPerms.length > 0) {
          await tx.rolePermission.createMany({
            data: defaultPerms.map((perm) => ({
              role: roleCode,
              permission: perm,
              enabled: true,
            })),
          });
        }
      });
      console.log(`  -> Role '${roleCode.padEnd(19)}': ${currentCount.toString().padStart(2)} current -> ${proposedCount.toString().padStart(2)} synced`);
    } else {
      console.log(`  -> [DRY-RUN] Role '${roleCode.padEnd(19)}': ${currentCount.toString().padStart(2)} current -> ${proposedCount.toString().padStart(2)} proposed`);
    }
  }

  // 5. StaffBranch Ceilings Sync
  console.log("\n[StaffBranch] Evaluating branch ceiling policies...");
  const allPermIds = Array.from(validPermissionIds);
  const branches = await prisma.staffBranch.findMany();

  for (const b of branches) {
    let existingCeiling: string[] = [];
    try {
      existingCeiling = JSON.parse(b.ceilingJson || "[]");
    } catch {
      existingCeiling = [];
    }

    // Filter out obsolete permissions
    let updatedCeiling = existingCeiling.filter((p) => !OBSOLETE_PERMISSIONS.includes(p) && validPermissionIds.has(p));

    // If PLATFORM branch, ensure all 79 permissions are available in ceiling
    if (b.code === "PLATFORM") {
      updatedCeiling = allPermIds;
    }

    if (!isDryRun) {
      await prisma.staffBranch.update({
        where: { id: b.id },
        data: {
          ceilingJson: JSON.stringify(updatedCeiling),
        },
      });
      console.log(`  -> Branch '${b.code.padEnd(10)}': ${existingCeiling.length.toString().padStart(2)} current -> ${updatedCeiling.length.toString().padStart(2)} updated permissions`);
    } else {
      console.log(`  -> [DRY-RUN] Branch '${b.code.padEnd(10)}': ${existingCeiling.length.toString().padStart(2)} current -> ${updatedCeiling.length.toString().padStart(2)} proposed permissions`);
    }
  }

  // 6. Verification and Sanity Audit
  console.log("\n============================================================");
  console.log(`SANITY VERIFICATION & AUDIT (${isDryRun ? "DRY-RUN" : "POST-REFRESH"})`);
  console.log("============================================================");

  if (!isDryRun) {
    const postRolePermCounts = await prisma.rolePermission.groupBy({
      by: ["role"],
      _count: { permission: true },
    });
    const postCountMap: Record<string, number> = {};
    postRolePermCounts.forEach((r) => {
      postCountMap[r.role] = r._count.permission;
    });

    console.log("Database RolePermission Counts:");
    for (const roleCode of STAFF_ROLES_3_0) {
      const expected = DEFAULT_ROLE_PERMISSIONS_3_0[roleCode]?.length || 0;
      const actual = postCountMap[roleCode] || 0;
      const match = expected === actual ? "MATCH [PASS]" : `MISMATCH [FAIL] (expected ${expected})`;
      console.log(`  ${roleCode.padEnd(20)}: ${actual.toString().padStart(2)} permissions -> ${match}`);
      if (expected !== actual) {
        throw new Error(`Sanity check failed for role ${roleCode}!`);
      }
    }

    const leftoverRole = await prisma.rolePermission.count({
      where: { permission: { in: OBSOLETE_PERMISSIONS } },
    });
    const leftoverOverride = await prisma.staffPermissionOverride.count({
      where: { permission: { in: OBSOLETE_PERMISSIONS } },
    });

    console.log(`\nObsolete permission remnants in RolePermission: ${leftoverRole} (Expected: 0)`);
    console.log(`Obsolete permission remnants in StaffPermissionOverride: ${leftoverOverride} (Expected: 0)`);

    if (leftoverRole > 0 || leftoverOverride > 0) {
      throw new Error("[CRITICAL] Obsolete permission remnants remain in database!");
    }
  } else {
    console.log("Database Mutation Check:");
    console.log("  [DRY-RUN CONFIRMED] 0 rows created, updated, or deleted.");
    console.log("  [SAFETY GUARANTEE] User accounts, audit logs, and overrides intact.");
  }

  console.log("\n============================================================");
  console.log(`SUCCESS: 3.2 Database Permission ${isDryRun ? "Simulation" : "Refresh"} Completed Cleanly!`);
  console.log("============================================================");
}

main()
  .catch((err) => {
    console.error("[FATAL] Refresh failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
