import {
  PERMISSION_REGISTRY,
  DEFAULT_ROLE_PERMISSIONS_3_0,
  BRANCH_CEILINGS,
  getAllPrerequisites,
  getDependentPermissions,
} from "../src/lib/permissions/registry";
import { FRIENDLY_PERMISSION_CATEGORIES } from "../src/lib/permissions/friendly-sections";
import { ADMIN_NAV_REGISTRY } from "../src/lib/permissions/navigation";
import { getEffectivePermissions } from "../src/lib/permissions/service";
import { prisma } from "../src/lib/db";

type PermissionId = string;

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition: boolean, message: string) {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  [PASS] ${message}`);
  } else {
    failedTests++;
    console.error(`  [FAIL] ${message}`);
  }
}

async function runAudit() {
  console.log("============================================================");
  console.log("STAFF & PERMISSIONS 3.2 — PRECISION & INTEGRITY AUDIT SUITE");
  console.log("============================================================\n");

  // 1. REGISTRY COUNT & MEMBERSHIP
  console.log("--- 1. Permission Registry Inventory ---");
  assert(PERMISSION_REGISTRY.length === 79, `Expected exactly 79 permissions in registry, got ${PERMISSION_REGISTRY.length}`);

  const regMap = new Map(PERMISSION_REGISTRY.map((p) => [p.id, p]));

  const addedKeys = [
    "student.region.view",
    "users.sessions.view",
    "users.sessions.revoke",
    "membership.tiers.view",
    "membership.tiers.manage",
    "membership.access_matrix.view",
    "membership.access_matrix.manage",
  ];
  for (const k of addedKeys) {
    assert(regMap.has(k as PermissionId), `Added permission '${k}' exists in registry`);
  }

  const removedKeys = ["support.ticket.handover", "tracks.view", "tracks.manage"];
  for (const k of removedKeys) {
    assert(!regMap.has(k as PermissionId), `Removed permission '${k}' is NOT in registry`);
  }

  // 2. DEPENDENCY INTEGRITY
  console.log("\n--- 2. Permission Dependencies ---");
  const regionManage = regMap.get("student.region.manage");
  assert(
    Boolean(regionManage?.dependencies?.includes("student.region.view" as PermissionId)),
    "student.region.manage depends on student.region.view"
  );

  const sessionRevoke = regMap.get("users.sessions.revoke");
  assert(
    Boolean(sessionRevoke?.dependencies?.includes("users.sessions.view" as PermissionId)),
    "users.sessions.revoke depends on users.sessions.view"
  );

  const tiersManage = regMap.get("membership.tiers.manage");
  assert(
    Boolean(tiersManage?.dependencies?.includes("membership.tiers.view" as PermissionId)),
    "membership.tiers.manage depends on membership.tiers.view"
  );

  const accessMatrixManage = regMap.get("membership.access_matrix.manage");
  assert(
    Boolean(accessMatrixManage?.dependencies?.includes("membership.access_matrix.view" as PermissionId)),
    "membership.access_matrix.manage depends on membership.access_matrix.view"
  );

  const studentMemEdit = regMap.get("student.membership.edit");
  assert(
    Boolean(studentMemEdit?.dependencies?.includes("student.membership.view" as PermissionId)),
    "student.membership.edit depends on student.membership.view"
  );

  // 3. 6-DOMAIN CONSOLE ORGANIZATION
  console.log("\n--- 3. 6-Domain Permission Organization ---");
  const domainIds = FRIENDLY_PERMISSION_CATEGORIES.map((c) => c.id);
  const expectedDomains = ["support", "courses", "users", "memberships", "staff_security", "owner_only"];
  assert(
    JSON.stringify(domainIds) === JSON.stringify(expectedDomains),
    `Expected 6 canonical domains [${expectedDomains.join(", ")}], got [${domainIds.join(", ")}]`
  );

  const categoryPermIds = new Set<string>();
  let hasMissingInRegistry = false;
  FRIENDLY_PERMISSION_CATEGORIES.forEach((c) => {
    c.permissionIds.forEach((id) => {
      if (categoryPermIds.has(id)) {
        console.error(`Duplicate category permission: ${id}`);
      }
      categoryPermIds.add(id);
      if (!regMap.has(id as PermissionId)) {
        hasMissingInRegistry = true;
      }
    });
  });
  assert(!hasMissingInRegistry, "All category permission IDs resolve in registry");
  assert(categoryPermIds.size === 79, `All 79 permissions mapped across categories (got ${categoryPermIds.size})`);

  // 4. ROLE DEFAULTS MATRIX
  console.log("\n--- 4. Role Defaults & Invariant Checks ---");
  const expectedRoleCounts: Record<string, number> = {
    SUPPORT: 3,
    MODERATOR: 11,
    HEAD_MODERATOR: 21,
    ADMINISTRATOR: 44,
    HEAD_ADMINISTRATOR: 59,
    CO_FOUNDER: 60,
    FOUNDER: 79,
  };

  for (const [role, count] of Object.entries(expectedRoleCounts)) {
    const roleList = DEFAULT_ROLE_PERMISSIONS_3_0[role as keyof typeof DEFAULT_ROLE_PERMISSIONS_3_0] || [];
    assert(roleList.length === count, `${role} default count is exactly ${count} (got ${roleList.length})`);
  }

  const supportDefaults = new Set(DEFAULT_ROLE_PERMISSIONS_3_0["SUPPORT"]);
  assert(supportDefaults.has("support.ticket.view" as PermissionId), "SUPPORT default HAS support.ticket.view");
  assert(supportDefaults.has("support.ticket.reply" as PermissionId), "SUPPORT default HAS support.ticket.reply");
  assert(supportDefaults.has("student.basic_view" as PermissionId), "SUPPORT default HAS student.basic_view");
  assert(!supportDefaults.has("courses.view" as PermissionId), "SUPPORT default does NOT have courses.view (least privilege)");
  assert(!supportDefaults.has("courses.edit" as PermissionId), "SUPPORT default does NOT have courses.edit");
  assert(!supportDefaults.has("courses.create" as PermissionId), "SUPPORT default does NOT have courses.create");
  assert(!supportDefaults.has("courses.delete" as PermissionId), "SUPPORT default does NOT have courses.delete");
  assert(!supportDefaults.has("membership.tiers.view" as PermissionId), "SUPPORT default does NOT have membership.tiers.view");
  assert(!supportDefaults.has("membership.tiers.manage" as PermissionId), "SUPPORT default does NOT have membership.tiers.manage");
  assert(!supportDefaults.has("membership.access_matrix.view" as PermissionId), "SUPPORT default does NOT have membership.access_matrix.view");
  assert(!supportDefaults.has("membership.access_matrix.manage" as PermissionId), "SUPPORT default does NOT have membership.access_matrix.manage");
  assert(!supportDefaults.has("student.region.manage" as PermissionId), "SUPPORT default does NOT have student.region.manage");
  assert(!supportDefaults.has("student.region.view" as PermissionId), "SUPPORT default does NOT have student.region.view (least privilege)");
  assert(!supportDefaults.has("student.membership.view" as PermissionId), "SUPPORT default does NOT have student.membership.view (isolated to higher staff)");
  assert(!supportDefaults.has("users.sessions.revoke" as PermissionId), "SUPPORT default does NOT have users.sessions.revoke");

  // 5. BRANCH CEILINGS
  console.log("\n--- 5. Branch Ceilings Integrity ---");
  assert(BRANCH_CEILINGS["PLATFORM"].length === 44, `PLATFORM branch ceiling count: 44 (got ${BRANCH_CEILINGS["PLATFORM"].length})`);
  assert(BRANCH_CEILINGS["BILLING"].length === 33, `BILLING branch ceiling count: 33 (got ${BRANCH_CEILINGS["BILLING"].length})`);
  assert(BRANCH_CEILINGS["SUPPORT"].length === 18, `SUPPORT branch ceiling count: 18 (got ${BRANCH_CEILINGS["SUPPORT"].length})`);

  const supportCeiling = new Set(BRANCH_CEILINGS["SUPPORT"]);
  assert(!supportCeiling.has("membership.tiers.manage" as PermissionId), "SUPPORT ceiling does NOT allow membership.tiers.manage");
  assert(!supportCeiling.has("membership.access_matrix.manage" as PermissionId), "SUPPORT ceiling does NOT allow membership.access_matrix.manage");
  assert(!supportCeiling.has("student.region.manage" as PermissionId), "SUPPORT ceiling does NOT allow student.region.manage");

  // 6. NAVIGATION REGISTRY
  console.log("\n--- 6. Navigation Registry Alignment ---");
  const navIds = new Set(ADMIN_NAV_REGISTRY.map((n) => n.id));
  assert(!navIds.has("nav-tracks"), "nav-tracks is completely purged from ADMIN_NAV_REGISTRY");

  const navTiers = ADMIN_NAV_REGISTRY.find((n) => n.id === "nav-tiers");
  assert(
    Boolean(navTiers?.requiredAnyPermissions?.includes("membership.tiers.view")),
    "nav-tiers requires membership.tiers.view"
  );
  assert(navTiers?.visibilityPolicy === "HIDE", "nav-tiers has HIDE visibility policy");

  const navMatrix = ADMIN_NAV_REGISTRY.find((n) => n.id === "nav-access-matrix");
  assert(
    Boolean(navMatrix?.requiredAnyPermissions?.includes("membership.access_matrix.view")),
    "nav-access-matrix requires membership.access_matrix.view"
  );
  assert(navMatrix?.visibilityPolicy === "HIDE", "nav-access-matrix has HIDE visibility policy");

  for (const item of ADMIN_NAV_REGISTRY) {
    if (item.requiredAnyPermissions) {
      for (const p of item.requiredAnyPermissions) {
        assert(regMap.has(p as PermissionId), `Nav item '${item.id}' requiredAnyPermissions contains valid '${p}'`);
      }
    }
  }

  // 7. REAL DATABASE EVALUATION & OVERRIDES
  console.log("\n--- 7. Live Database Permission Evaluation & Overrides ---");

  // Locate founder and support user
  const founderUser = await prisma.user.findFirst({
    where: { role: "FOUNDER" },
    select: { id: true, email: true },
  });
  assert(Boolean(founderUser), `Found Founder user: ${founderUser?.email}`);

  const supportUser = await prisma.user.findFirst({
    where: {
      staffRole: { code: "SUPPORT" },
      status: "ACTIVE",
      staffStatus: "ACTIVE",
      role: { not: "FOUNDER" },
    },
    select: { id: true, email: true },
  });
  assert(Boolean(supportUser), `Found Support user: ${supportUser?.email}`);

  if (founderUser && supportUser) {
    // 7.1 Evaluate Support Default Permissions
    const supportEff = await getEffectivePermissions(supportUser.id);
    assert(supportEff.permissions["support.ticket.view"] === true, "Live SUPPORT user has support.ticket.view");
    assert(!supportEff.permissions["student.region.view"], "Live SUPPORT user does NOT have student.region.view (least privilege)");
    assert(!supportEff.permissions["student.region.manage"], "Live SUPPORT user does NOT have student.region.manage");
    assert(!supportEff.permissions["membership.tiers.view"], "Live SUPPORT user does NOT have membership.tiers.view");
    assert(!supportEff.permissions["membership.access_matrix.view"], "Live SUPPORT user does NOT have membership.access_matrix.view");
    assert(!supportEff.permissions["courses.edit"], "Live SUPPORT user does NOT have courses.edit");
    assert(!supportEff.permissions["users.sessions.revoke"], "Live SUPPORT user does NOT have users.sessions.revoke");

    // 7.2 Personal Override: Grant ALLOW for student.region.view (dependency student.basic_view is held)
    const override = await prisma.staffPermissionOverride.upsert({
      where: {
        userId_permission: {
          userId: supportUser.id,
          permission: "student.region.view",
        },
      },
      create: {
        userId: supportUser.id,
        permission: "student.region.view",
        effect: "ALLOW",
        reason: "QA Test Grant",
      },
      update: {
        effect: "ALLOW",
        reason: "QA Test Grant",
      },
    });

    const supportWithAllow = await getEffectivePermissions(supportUser.id);
    assert(supportWithAllow.permissions["student.region.view"] === true, "Live SUPPORT user with personal ALLOW gains student.region.view");
    assert(!supportWithAllow.permissions["student.region.manage"], "student.region.manage remains false (no leakage)");
    assert(!supportWithAllow.permissions["courses.delete"], "courses.delete remains false (no leakage)");

    // Clean up override
    await prisma.staffPermissionOverride.delete({
      where: { id: override.id },
    });

    const supportReverted = await getEffectivePermissions(supportUser.id);
    assert(!supportReverted.permissions["student.region.view"], "After override deletion, student.region.view reverts to false");

    // 7.3 Founder Unconditional Authority
    const founderEff = await getEffectivePermissions(founderUser.id);
    assert(founderEff.isOwner === true, "Founder is recognized as authoritative Platform Owner");
    assert(founderEff.permissions["courses.delete"] === true, "Founder holds courses.delete unconditionally");
    assert(founderEff.permissions["membership.tiers.manage"] === true, "Founder holds membership.tiers.manage unconditionally");
    assert(founderEff.permissions["security.break_glass"] === true, "Founder holds security.break_glass unconditionally");

    // 7.4 Preview Mode for Founder
    const previewAsSupport = await getEffectivePermissions(founderUser.id, {
      previewRole: "SUPPORT",
    });
    assert(previewAsSupport.permissions["support.ticket.view"] === true, "Preview as SUPPORT has support.ticket.view");
    assert(!previewAsSupport.permissions["student.region.view"], "Preview as SUPPORT does NOT have student.region.view");
    assert(!previewAsSupport.permissions["membership.tiers.view"], "Preview as SUPPORT does NOT have membership.tiers.view");
    assert(!previewAsSupport.permissions["courses.edit"], "Preview as SUPPORT does NOT have courses.edit");
  }

  // 8. PREREQUISITE DEPENDENCY CHAINS & INVARIANTS
  console.log("\n--- 8. Prerequisite Dependency Chains & Relations ---");
  const regionManagePrereqs = getAllPrerequisites("student.region.manage");
  assert(
    JSON.stringify(regionManagePrereqs) === JSON.stringify(["student.region.view", "student.basic_view"]),
    `student.region.manage resolves prerequisite chain: student.region.view -> student.basic_view`
  );

  const sessionRevokePrereqs = getAllPrerequisites("users.sessions.revoke");
  assert(
    JSON.stringify(sessionRevokePrereqs) === JSON.stringify(["users.sessions.view", "users.view"]),
    `users.sessions.revoke resolves prerequisite chain: users.sessions.view -> users.view`
  );

  const tiersManagePrereqs = getAllPrerequisites("membership.tiers.manage");
  assert(
    JSON.stringify(tiersManagePrereqs) === JSON.stringify(["membership.tiers.view"]),
    `membership.tiers.manage resolves prerequisite chain: membership.tiers.view`
  );

  const matrixManagePrereqs = getAllPrerequisites("membership.access_matrix.manage");
  assert(
    JSON.stringify(matrixManagePrereqs) === JSON.stringify(["membership.access_matrix.view"]),
    `membership.access_matrix.manage resolves prerequisite chain: membership.access_matrix.view`
  );

  const regionViewDependents = getDependentPermissions("student.region.view");
  assert(
    regionViewDependents.includes("student.region.manage"),
    `getDependentPermissions(student.region.view) includes student.region.manage`
  );

  const sessionViewDependents = getDependentPermissions("users.sessions.view");
  assert(
    sessionViewDependents.includes("users.sessions.revoke"),
    `getDependentPermissions(users.sessions.view) includes users.sessions.revoke`
  );

  const tiersViewDependents = getDependentPermissions("membership.tiers.view");
  assert(
    tiersViewDependents.includes("membership.tiers.manage"),
    `getDependentPermissions(membership.tiers.view) includes membership.tiers.manage`
  );

  const matrixViewDependents = getDependentPermissions("membership.access_matrix.view");
  assert(
    matrixViewDependents.includes("membership.access_matrix.manage"),
    `getDependentPermissions(membership.access_matrix.view) includes membership.access_matrix.manage`
  );

  console.log("\n============================================================");
  console.log(`TOTAL CHECKS: ${totalTests}`);
  console.log(`PASSED: ${passedTests}`);
  console.log(`FAILED: ${failedTests}`);
  console.log("============================================================");

  if (failedTests > 0) {
    process.exit(1);
  }
}

runAudit().catch((err) => {
  console.error("Audit error:", err);
  process.exit(1);
});
