import { PrismaClient } from "@prisma/client";
import {
  STAFF_ROLES_3_0,
  ROLE_METADATA_3_0,
  DEFAULT_ROLE_PERMISSIONS_3_0,
  PERMISSION_REGISTRY,
} from "../src/lib/permissions/registry";

const prisma = new PrismaClient();

async function main() {
  console.log("== Seeding Staff & Permissions 3.0 ==");

  // 1. Ensure default StaffBranch exists
  let branch = await prisma.staffBranch.findFirst({
    where: { code: "PLATFORM" },
  });

  if (!branch) {
    branch = await prisma.staffBranch.create({
      data: {
        code: "PLATFORM",
        name: "Platform Operations",
        description: "Primary operational branch for staff and administration",
        ceilingJson: JSON.stringify(PERMISSION_REGISTRY.map((p) => p.id)),
      },
    });
    console.log("Created PLATFORM branch:", branch.id);
  } else {
    console.log("Found existing PLATFORM branch:", branch.id);
  }

  // 2. Archive legacy roles
  const legacyRoleCodes = [
    "PLATFORM_ADMIN",
    "PLATFORM_MANAGER",
    "CONTENT_MANAGER",
    "PLATFORM_MODERATOR",
    "BILLING_ADMIN",
    "BILLING_MANAGER",
    "PAYMENTS_SPECIALIST",
    "BILLING_SUPPORT",
    "SUPPORT_ADMIN",
    "SUPPORT_MANAGER",
    "SUPPORT_AGENT",
    "SUPPORT_SPECIALIST",
    "SENIOR_SUPPORT_AGENT",
    "FINANCE_CONTROLLER",
  ];

  await prisma.staffRole.updateMany({
    where: {
      code: { in: legacyRoleCodes },
    },
    data: {
      isArchived: true,
    },
  });
  console.log("Archived legacy roles:", legacyRoleCodes);

  // 3. Upsert the 7 Canonical Roles
  const createdRoles: Record<string, string> = {};

  for (const roleCode of STAFF_ROLES_3_0) {
    const meta = ROLE_METADATA_3_0[roleCode];
    const roleRecord = await prisma.staffRole.upsert({
      where: { code: roleCode },
      update: {
        name: meta.name,
        description: meta.description,
        branchId: branch.id,
        hierarchyLevel: meta.hierarchyLevel,
        isSystemRole: true,
        isArchived: false,
      },
      create: {
        code: roleCode,
        name: meta.name,
        description: meta.description,
        branchId: branch.id,
        hierarchyLevel: meta.hierarchyLevel,
        isSystemRole: true,
        isArchived: false,
      },
    });

    createdRoles[roleCode] = roleRecord.id;
    console.log(`Seeded Canonical Role: ${roleCode} -> ${roleRecord.id}`);

    // Seed RolePermission table
    const defaultPerms = DEFAULT_ROLE_PERMISSIONS_3_0[roleCode] || [];

    // Delete existing permissions for this role and insert fresh defaults
    await prisma.rolePermission.deleteMany({
      where: { role: roleCode },
    });

    if (defaultPerms.length > 0) {
      await prisma.rolePermission.createMany({
        data: defaultPerms.map((perm) => ({
          role: roleCode,
          permission: perm,
          enabled: true,
        })),
        skipDuplicates: true,
      });
    }
    console.log(`  -> Assigned ${defaultPerms.length} default permissions for ${roleCode}`);
  }

  // 4. Update the Founder/Owner user
  const founderUser = await prisma.user.findFirst({
    where: {
      OR: [
        { role: "SUPER_ADMIN" },
        { email: "admin@edclipse.local" },
        { role: "FOUNDER" },
      ],
    },
  });

  if (founderUser) {
    await prisma.user.update({
      where: { id: founderUser.id },
      data: {
        role: "FOUNDER",
        staffRoleId: createdRoles["FOUNDER"],
        staffBranchId: branch.id,
        staffStatus: "ACTIVE",
        superAdminClaimedAt: founderUser.superAdminClaimedAt ?? new Date(),
      },
    });
    console.log(`Mapped Founder/Owner user: ${founderUser.email} to FOUNDER role (claimed: ${founderUser.superAdminClaimedAt ?? "now"})`);
  }

  // 5. Map test staff users to canonical roles
  // 5a. Support agents -> SUPPORT
  const supportUsers = await prisma.user.findMany({
    where: {
      role: { in: ["SUPPORT_AGENT", "SUPPORT_SPECIALIST", "BILLING_SUPPORT"] },
    },
  });

  for (const u of supportUsers) {
    await prisma.user.update({
      where: { id: u.id },
      data: {
        role: "SUPPORT",
        staffRoleId: createdRoles["SUPPORT"],
        staffBranchId: branch.id,
      },
    });
  }
  console.log(`Migrated ${supportUsers.length} support users to SUPPORT canonical role`);

  // 5b. Moderators -> MODERATOR
  const modUsers = await prisma.user.findMany({
    where: {
      role: { in: ["PLATFORM_MODERATOR", "CONTENT_MANAGER"] },
    },
  });

  for (const u of modUsers) {
    await prisma.user.update({
      where: { id: u.id },
      data: {
        role: "MODERATOR",
        staffRoleId: createdRoles["MODERATOR"],
        staffBranchId: branch.id,
      },
    });
  }
  console.log(`Migrated ${modUsers.length} moderator users to MODERATOR canonical role`);

  // 5c. Senior agents & managers -> HEAD_MODERATOR
  const headModUsers = await prisma.user.findMany({
    where: {
      role: { in: ["SENIOR_SUPPORT_AGENT", "SUPPORT_MANAGER", "PLATFORM_MANAGER"] },
    },
  });

  for (const u of headModUsers) {
    await prisma.user.update({
      where: { id: u.id },
      data: {
        role: "HEAD_MODERATOR",
        staffRoleId: createdRoles["HEAD_MODERATOR"],
        staffBranchId: branch.id,
      },
    });
  }
  console.log(`Migrated ${headModUsers.length} supervisor users to HEAD_MODERATOR canonical role`);

  // 5d. Admins & billing -> ADMINISTRATOR
  const adminUsers = await prisma.user.findMany({
    where: {
      role: { in: ["BILLING_ADMIN", "FINANCE_CONTROLLER", "BILLING_MANAGER", "PAYMENTS_SPECIALIST", "PLATFORM_ADMIN", "SUPPORT_ADMIN"] },
    },
  });

  for (const u of adminUsers) {
    await prisma.user.update({
      where: { id: u.id },
      data: {
        role: "ADMINISTRATOR",
        staffRoleId: createdRoles["ADMINISTRATOR"],
        staffBranchId: branch.id,
      },
    });
  }
  console.log(`Migrated ${adminUsers.length} administrative users to ADMINISTRATOR canonical role`);

  console.log("== Seeding Completed Successfully ==");
}

main()
  .catch((err) => {
    console.error("Seeding failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
