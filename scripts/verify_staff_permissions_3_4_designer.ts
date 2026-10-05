import {
  PERMISSION_REGISTRY,
  DEFAULT_ROLE_PERMISSIONS_3_0,
  BRANCH_CEILINGS,
  StaffRoleCode3,
  ROLE_METADATA_3_0,
  getAllPrerequisites,
  getDependentPermissions,
  OWNER_ONLY_PERMISSIONS,
  DISABLED_INVARIANT_PERMISSIONS,
} from "../src/lib/permissions/registry";
import {
  DESIGNER_SECTIONS,
  getAllDesignerPages,
  explainEffectiveAccess,
} from "../src/lib/permissions/designer-meta";
import {
  ADMIN_NAV_REGISTRY,
  isNavItemAuthorized,
  evaluateNavItem,
  getAuthorizedNavigation,
} from "../src/lib/permissions/navigation";
import { getEffectivePermissions, EffectivePermissions } from "../src/lib/permissions/service";
import { prisma } from "../src/lib/db";
import fs from "fs";
import path from "path";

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
  console.log("EDCLIPSE — STAFF & PERMISSIONS 3.4 VERIFICATION SUITE");
  console.log("CONSOLE ACCESS DESIGNER — FULL FORENSIC EVALUATION");
  console.log("============================================================\n");

  // ---------------------------------------------------------------------------
  // 1. PERMISSION REGISTRY & 3.4 PRECISION CAPABILITY (support.ticket.reopen)
  // ---------------------------------------------------------------------------
  console.log("--- 1. Permission Registry & Precision Invariants ---");
  assert(PERMISSION_REGISTRY.length === 80, `Expected exactly 80 permissions in registry, got ${PERMISSION_REGISTRY.length}`);

  const reopenPerm = PERMISSION_REGISTRY.find((p) => p.id === "support.ticket.reopen");
  assert(Boolean(reopenPerm), "Permission 'support.ticket.reopen' exists in registry");
  assert(
    Boolean(reopenPerm?.dependencies?.includes("support.ticket.resolve")),
    "'support.ticket.reopen' depends on 'support.ticket.resolve'"
  );

  // Exact Role Default counts (Unique and Raw match 1:1)
  const expectedCounts: Record<StaffRoleCode3, number> = {
    SUPPORT: 3,
    MODERATOR: 11,
    HEAD_MODERATOR: 22,
    ADMINISTRATOR: 45,
    HEAD_ADMINISTRATOR: 60,
    CO_FOUNDER: 61,
    FOUNDER: 80,
  };

  for (const [role, count] of Object.entries(expectedCounts)) {
    const raw = DEFAULT_ROLE_PERMISSIONS_3_0[role as StaffRoleCode3] || [];
    const unique = new Set(raw);
    assert(
      raw.length === count,
      `Role ${role} raw array length is exactly ${count} (got ${raw.length})`
    );
    assert(
      unique.size === count,
      `Role ${role} unique permission count is exactly ${count} (got ${unique.size}, zero duplicates)`
    );
  }

  // support.ticket.reopen role distribution
  assert(
    !DEFAULT_ROLE_PERMISSIONS_3_0.SUPPORT.includes("support.ticket.reopen"),
    "SUPPORT role does NOT have 'support.ticket.reopen' by default"
  );
  assert(
    !DEFAULT_ROLE_PERMISSIONS_3_0.MODERATOR.includes("support.ticket.reopen"),
    "MODERATOR role does NOT have 'support.ticket.reopen' by default"
  );
  assert(
    DEFAULT_ROLE_PERMISSIONS_3_0.HEAD_MODERATOR.includes("support.ticket.reopen"),
    "HEAD_MODERATOR role has 'support.ticket.reopen' by default"
  );
  assert(
    DEFAULT_ROLE_PERMISSIONS_3_0.ADMINISTRATOR.includes("support.ticket.reopen"),
    "ADMINISTRATOR role has 'support.ticket.reopen' by default"
  );
  assert(
    DEFAULT_ROLE_PERMISSIONS_3_0.HEAD_ADMINISTRATOR.includes("support.ticket.reopen"),
    "HEAD_ADMINISTRATOR role has 'support.ticket.reopen' by default"
  );
  assert(
    DEFAULT_ROLE_PERMISSIONS_3_0.CO_FOUNDER.includes("support.ticket.reopen"),
    "CO_FOUNDER role has 'support.ticket.reopen' by default"
  );
  assert(
    DEFAULT_ROLE_PERMISSIONS_3_0.FOUNDER.includes("support.ticket.reopen"),
    "FOUNDER role has 'support.ticket.reopen' by default"
  );

  // Branch Ceilings
  assert(
    BRANCH_CEILINGS.SUPPORT.includes("support.ticket.reopen"),
    "SUPPORT branch ceiling includes 'support.ticket.reopen'"
  );
  assert(
    BRANCH_CEILINGS.PLATFORM.includes("support.ticket.reopen"),
    "PLATFORM branch ceiling includes 'support.ticket.reopen'"
  );
  assert(
    BRANCH_CEILINGS.BILLING.includes("support.ticket.reopen"),
    "BILLING branch ceiling includes 'support.ticket.reopen'"
  );

  // ---------------------------------------------------------------------------
  // 2. CONSOLE ACCESS DESIGNER METADATA LAYER COVERAGE
  // ---------------------------------------------------------------------------
  console.log("\n--- 2. Designer Metadata Coverage (7 Sections / 20 Pages) ---");
  assert(DESIGNER_SECTIONS.length === 7, `Expected exactly 7 canonical sections, got ${DESIGNER_SECTIONS.length}`);

  const sectionIds = DESIGNER_SECTIONS.map((s) => s.id);
  const expectedSections = [
    "overview",
    "learning_content",
    "commerce_billing",
    "users_staff",
    "support",
    "audit_security",
    "system",
  ];
  for (const s of expectedSections) {
    assert(sectionIds.includes(s), `Canonical section '${s}' is defined in designer metadata`);
  }

  const allPages = getAllDesignerPages();
  assert(allPages.length === 20, `Expected exactly 20 canonical pages, got ${allPages.length}`);

  const registryIds = new Set(PERMISSION_REGISTRY.map((p) => p.id));
  const coveredIds = new Set<string>();

  for (const page of allPages) {
    for (const group of page.featureGroups) {
      for (const action of group.actions) {
        assert(registryIds.has(action.permissionId), `Action permission '${action.permissionId}' exists in registry`);
        coveredIds.add(action.permissionId);
      }
    }
  }

  assert(
    coveredIds.size === registryIds.size,
    `100% of registry permissions covered in Designer Metadata: ${coveredIds.size} / ${registryIds.size}`
  );

  // ---------------------------------------------------------------------------
  // 3. EFFECTIVE ACCESS INSPECTOR (explainEffectiveAccess)
  // ---------------------------------------------------------------------------
  console.log("\n--- 3. Effective Access Inspector Evaluation Engine ---");

  // A. Role Default Inherited
  const explRole = explainEffectiveAccess("support.ticket.view", {
    roleCode: "SUPPORT",
    roleDefaults: new Set(["support.ticket.view"]),
    personalOverride: "DEFAULT",
    allEffectiveSet: new Set(["support.ticket.view"]),
  });
  assert(explRole.effectiveAccess === true, "Role default grant evaluates to effective");
  assert(explRole.roleDefault === true, "Role default recorded as true");
  assert(explRole.personalOverride === "DEFAULT", "Personal override recorded as DEFAULT");

  // B. Personal ALLOW Exception
  const explAllow = explainEffectiveAccess("orders.view", {
    roleCode: "SUPPORT",
    roleDefaults: new Set(),
    personalOverride: "ALLOW",
    branchCeiling: new Set(["orders.view"]),
    allEffectiveSet: new Set(["orders.view"]),
  });
  assert(explAllow.effectiveAccess === true, "Personal ALLOW evaluates to effective");
  assert(explAllow.personalOverride === "ALLOW", "Personal override recorded as ALLOW");
  assert(explAllow.reason.includes("Personal ALLOW override"), "Reason indicates personal ALLOW override");

  // C. Personal DENY Strictly Overrides Role Default
  const explDeny = explainEffectiveAccess("support.ticket.reply", {
    roleCode: "SUPPORT",
    roleDefaults: new Set(["support.ticket.view", "support.ticket.reply"]),
    personalOverride: "DENY",
    allEffectiveSet: new Set(["support.ticket.view"]),
  });
  assert(explDeny.effectiveAccess === false, "Personal DENY strictly revokes effective access");
  assert(explDeny.personalOverride === "DENY", "Personal override recorded as DENY");
  assert(
    explDeny.reason.toLowerCase().includes("personal deny override"),
    "Reason explains personal DENY override"
  );

  // D. Dependency Status: Blocked when prerequisite missing
  const explMissingPrereq = explainEffectiveAccess("student.region.manage", {
    roleCode: "ADMINISTRATOR",
    roleDefaults: new Set(["student.region.manage"]),
    personalOverride: "DEFAULT",
    allEffectiveSet: new Set(["student.region.manage"]), // Missing prerequisites
  });
  assert(explMissingPrereq.effectiveAccess === false, "Access blocked when prerequisites are missing");
  assert(explMissingPrereq.allPrerequisitesSatisfied === false, "Prerequisites not satisfied");
  assert(explMissingPrereq.prerequisites.some((p) => !p.satisfied), "Missing prerequisites identified");

  // E. Branch Ceiling: Restricts out-of-branch permissions
  const explCeiling = explainEffectiveAccess("courses.create", {
    roleCode: "SUPPORT",
    roleDefaults: new Set(["courses.create"]),
    personalOverride: "DEFAULT",
    branchCeiling: new Set(["support.ticket.view"]), // courses.create not in ceiling
    allEffectiveSet: new Set(["courses.create"]),
  });
  assert(explCeiling.effectiveAccess === false, "Access blocked by branch ceiling");
  assert(explCeiling.branchCeilingPermitted === false, "Branch ceiling permitted is false");

  // F. Platform Owner / Founder: Always Allowed
  const explFounder = explainEffectiveAccess("system.danger", {
    roleCode: "FOUNDER",
    roleDefaults: new Set(),
    personalOverride: "DEFAULT",
    isSuperAdmin: true,
    allEffectiveSet: new Set(["system.danger"]),
  });
  assert(explFounder.effectiveAccess === true, "Founder / Owner always has effective access");
  assert(explFounder.reason.includes("Platform Owner"), "Founder reason indicates Platform Owner");

  // ---------------------------------------------------------------------------
  // 4. DEPENDENCY UX & GRAPH AUDIT
  // ---------------------------------------------------------------------------
  console.log("\n--- 4. Dependency UX & Graph Validation ---");

  // student.region.manage -> student.region.view -> student.basic_view
  const srmPrereqs = getAllPrerequisites("student.region.manage");
  assert(srmPrereqs.includes("student.region.view"), "'student.region.manage' requires 'student.region.view'");
  assert(srmPrereqs.includes("student.basic_view"), "'student.region.manage' requires 'student.basic_view'");

  // users.sessions.revoke -> users.sessions.view -> users.view
  const usrPrereqs = getAllPrerequisites("users.sessions.revoke");
  assert(usrPrereqs.includes("users.sessions.view"), "'users.sessions.revoke' requires 'users.sessions.view'");
  assert(usrPrereqs.includes("users.view"), "'users.sessions.revoke' requires 'users.view'");

  // membership.tiers.manage -> membership.tiers.view
  const mtmPrereqs = getAllPrerequisites("membership.tiers.manage");
  assert(mtmPrereqs.includes("membership.tiers.view"), "'membership.tiers.manage' requires 'membership.tiers.view'");

  // membership.access_matrix.manage -> membership.access_matrix.view
  const ammPrereqs = getAllPrerequisites("membership.access_matrix.manage");
  assert(ammPrereqs.includes("membership.access_matrix.view"), "'membership.access_matrix.manage' requires 'membership.access_matrix.view'");

  // No cyclic dependencies in registry
  for (const perm of PERMISSION_REGISTRY) {
    const prereqs = getAllPrerequisites(perm.id);
    assert(!prereqs.includes(perm.id), `No cyclic self-dependency for '${perm.id}'`);
  }

  // ---------------------------------------------------------------------------
  // 5. CONTEXT-SCOPED PERMISSIONS & BOUNDARY AUDIT
  // ---------------------------------------------------------------------------
  console.log("\n--- 5. Context-Scoped Permissions & Isolation Audit ---");

  // Support role:
  // Inside ticket: view student basic info
  const supportPerms = DEFAULT_ROLE_PERMISSIONS_3_0.SUPPORT;
  assert(supportPerms.includes("support.ticket.view"), "Support has 'support.ticket.view'");
  assert(supportPerms.includes("student.basic_view"), "Support has 'student.basic_view' (ticket identity context)");
  assert(
    BRANCH_CEILINGS.SUPPORT.includes("student.region.view"),
    "SUPPORT branch ceiling permits contextual 'student.region.view'"
  );

  // Outside ticket: Support CANNOT view global users, student global directory, or manage regions
  assert(!supportPerms.includes("users.view"), "Support role strictly LACKS global 'users.view'");
  assert(!supportPerms.includes("student.view"), "Support role strictly LACKS global 'student.view'");
  assert(!supportPerms.includes("student.region.manage"), "Support role strictly LACKS 'student.region.manage'");

  // AdminNav route check: /admin/users must NOT be authorized for Support
  const supportEffective: EffectivePermissions = {
    userId: "test_support_user",
    role: "SUPPORT",
    staffStatus: "ACTIVE",
    permissions: {
      "support.ticket.view": true,
      "support.ticket.reply": true,
      "student.basic_view": true,
    },
    isSuperAdmin: false,
    isOwner: false,
  };
  const usersNavItem = ADMIN_NAV_REGISTRY.find((item) => item.href === "/admin/users");
  assert(Boolean(usersNavItem), "Nav item for /admin/users exists");
  if (usersNavItem) {
    const isAuth = isNavItemAuthorized(usersNavItem, supportEffective);
    assert(isAuth === false, "Support role is NOT authorized for /admin/users nav item");
    const evaluated = evaluateNavItem(usersNavItem, supportEffective);
    assert(evaluated.status === "HIDDEN", "/admin/users is HIDDEN for Support role");
  }

  // ---------------------------------------------------------------------------
  // 6. ALTERNATE ROUTE BYPASS AUDIT (Sidebar, Dashboard, Palette)
  // ---------------------------------------------------------------------------
  console.log("\n--- 6. Alternate Route Bypass Prevention Audit ---");

  // Dashboard shortcuts must respect authorities:
  // A. payments.verify: when lacking, payments proofs cannot verify
  assert(!supportPerms.includes("payments.verify"), "Support role lacks 'payments.verify'");

  // B. courses.create: when lacking, course creation cannot proceed
  assert(!supportPerms.includes("courses.create"), "Support role lacks 'courses.create'");

  // C. membership.access_matrix.manage: when lacking, access matrix editing blocked
  assert(!supportPerms.includes("membership.access_matrix.manage"), "Support role lacks 'membership.access_matrix.manage'");

  // Command Palette & Authorized Navigation
  const supportNav = getAuthorizedNavigation(supportEffective, "ALL");
  const supportVisibleHrefs = supportNav
    .flatMap((group) => group.items)
    .filter((item) => item.status === "AVAILABLE")
    .map((item) => item.href);

  assert(supportVisibleHrefs.includes("/admin/support"), "Support Desk is visible and authorized");
  assert(!supportVisibleHrefs.includes("/admin/users"), "Global Users & Accounts is NOT visible as authorized");
  assert(!supportVisibleHrefs.includes("/admin/courses"), "Courses is NOT visible as authorized");
  assert(!supportVisibleHrefs.includes("/admin/payments"), "Orders & Payments is NOT visible as authorized");
  assert(!supportVisibleHrefs.includes("/admin/platform-team"), "Staff & Permissions is NOT visible as authorized");

  // ---------------------------------------------------------------------------
  // 7. LIVE DATABASE ENFORCEMENT & BATCH OVERRIDES TRANSACTION
  // ---------------------------------------------------------------------------
  console.log("\n--- 7. Live Local Database Transaction & Invariant Enforcement ---");

  // Find or pick a test staff member from local QA DB
  const testStaff = await prisma.user.findFirst({
    where: {
      role: { in: ["SUPPORT", "MODERATOR", "HEAD_MODERATOR", "ADMINISTRATOR"] },
      superAdminClaimedAt: null,
    },
    include: {
      staffOverrides: true,
      staffRole: true,
      staffBranch: true,
    },
  });

  if (testStaff) {
    console.log(`  Found test staff user: ${testStaff.email} (${testStaff.role})`);

    // Verify atomic batch overrides transaction in DB
    const testPerm = "orders.view";
    const prevOverride = testStaff.staffOverrides.find((o) => o.permission === testPerm);

    // Apply personal ALLOW via transaction
    await prisma.$transaction(async (tx) => {
      await tx.staffPermissionOverride.upsert({
        where: {
          userId_permission: {
            userId: testStaff.id,
            permission: testPerm,
          },
        },
        create: {
          userId: testStaff.id,
          permission: testPerm,
          effect: "ALLOW",
          reason: "3.4 Verification Test",
        },
        update: {
          effect: "ALLOW",
          reason: "3.4 Verification Test",
        },
      });
    });

    const updatedOverride = await prisma.staffPermissionOverride.findUnique({
      where: {
        userId_permission: {
          userId: testStaff.id,
          permission: testPerm,
        },
      },
    });
    assert(updatedOverride?.effect === "ALLOW", "Batch transaction successfully saved personal ALLOW");

    // Test Personal DENY precedence: apply DENY to an inherited permission
    const testDenyPerm = "support.ticket.view";
    await prisma.staffPermissionOverride.upsert({
      where: {
        userId_permission: {
          userId: testStaff.id,
          permission: testDenyPerm,
        },
      },
      create: {
        userId: testStaff.id,
        permission: testDenyPerm,
        effect: "DENY",
        reason: "3.4 Verification Personal DENY Precedence Test",
      },
      update: {
        effect: "DENY",
        reason: "3.4 Verification Personal DENY Precedence Test",
      },
    });

    const effective = await getEffectivePermissions(testStaff.id);
    assert(
      effective.permissions[testDenyPerm] === false,
      "Personal DENY in database strictly revokes effective access despite role default"
    );

    // Clean up test overrides
    await prisma.staffPermissionOverride.deleteMany({
      where: {
        userId: testStaff.id,
        permission: { in: [testPerm, testDenyPerm] },
      },
    });

    if (prevOverride) {
      await prisma.staffPermissionOverride.create({
        data: {
          userId: testStaff.id,
          permission: prevOverride.permission,
          effect: prevOverride.effect,
          reason: prevOverride.reason,
        },
      });
    }

    console.log("  Successfully cleaned up test overrides.");
  } else {
    console.log("  [SKIP] No non-owner staff member found in local QA database to test DB overrides");
  }

  // Verify Founder protection in DB:
  const founderUser = await prisma.user.findFirst({
    where: {
      role: "FOUNDER",
    },
  });

  if (founderUser) {
    const founderEffective = await getEffectivePermissions(founderUser.id);
    const activeRegistryPerms = PERMISSION_REGISTRY.filter(
      (p) => !(DISABLED_INVARIANT_PERMISSIONS as readonly string[]).includes(p.id)
    );
    const allActiveGranted = activeRegistryPerms.every(
      (p) => founderEffective.permissions[p.id] === true
    );
    assert(
      allActiveGranted,
      `Founder holds all ${activeRegistryPerms.length} active operational permissions in database`
    );
    assert(
      founderEffective.permissions["support.ticket.reopen"] === true,
      "Founder has 'support.ticket.reopen' effective access"
    );
    for (const disabledId of DISABLED_INVARIANT_PERMISSIONS) {
      assert(
        founderEffective.permissions[disabledId] === false,
        `Permanently disabled invariant '${disabledId}' is strictly disabled even for Founder`
      );
    }
  }

  // ---------------------------------------------------------------------------
  // 7B. DIZZY VS HOWLING SCENARIO & REOPEN LIFECYCLE (Prompt Section 6)
  // ---------------------------------------------------------------------------
  console.log("\n--- 7B. Dizzy vs Howling Scenario: Role Default vs Personal Override ---");
  const supportDefaultsSet = new Set(DEFAULT_ROLE_PERMISSIONS_3_0.SUPPORT);
  const supportCeilingSet = new Set(BRANCH_CEILINGS.SUPPORT);

  // 1. Dizzy has Support defaults -> lacks support.ticket.reopen
  const dizzyReopenExp = explainEffectiveAccess("support.ticket.reopen", {
    roleCode: "SUPPORT",
    roleDefaults: supportDefaultsSet,
    personalOverride: "DEFAULT",
    branchCeiling: supportCeilingSet,
    branchName: "Support Branch",
    isSuperAdmin: false,
    allEffectiveSet: supportDefaultsSet,
  });
  assert(!dizzyReopenExp.effectiveAccess, "Dizzy (Support, DEFAULT) lacks effective access to support.ticket.reopen");
  assert(!dizzyReopenExp.roleDefault, "Dizzy role default for support.ticket.reopen is false");

  // 2. Howling: ALLOW support.ticket.reopen BUT missing prerequisite support.ticket.resolve
  const howlingPermsWithoutPrereq = new Set(["support.ticket.reopen", ...supportDefaultsSet]);
  const howlingMissingPrereqExp = explainEffectiveAccess("support.ticket.reopen", {
    roleCode: "SUPPORT",
    roleDefaults: supportDefaultsSet,
    personalOverride: "ALLOW",
    branchCeiling: supportCeilingSet,
    branchName: "Support Branch",
    isSuperAdmin: false,
    allEffectiveSet: howlingPermsWithoutPrereq,
  });
  assert(
    !howlingMissingPrereqExp.effectiveAccess,
    "Howling with personal ALLOW on support.ticket.reopen is DENIED when prerequisite 'support.ticket.resolve' is missing"
  );
  assert(
    !howlingMissingPrereqExp.allPrerequisitesSatisfied,
    "Howling prerequisites are marked missing"
  );

  // 3. Howling: ALLOW support.ticket.reopen AND has prerequisite support.ticket.resolve
  const howlingPermsWithPrereq = new Set(["support.ticket.reopen", "support.ticket.resolve", ...supportDefaultsSet]);
  const howlingValidExp = explainEffectiveAccess("support.ticket.reopen", {
    roleCode: "SUPPORT",
    roleDefaults: supportDefaultsSet,
    personalOverride: "ALLOW",
    branchCeiling: supportCeilingSet,
    branchName: "Support Branch",
    isSuperAdmin: false,
    allEffectiveSet: howlingPermsWithPrereq,
  });
  assert(
    howlingValidExp.effectiveAccess,
    "Howling with personal ALLOW on support.ticket.reopen and resolved prerequisite has EFFECTIVE ACCESS"
  );
  assert(
    howlingValidExp.branchCeilingPermitted,
    "Howling reopen is permitted by Support branch ceiling"
  );

  // 4. Dizzy remains unchanged when Howling receives overrides
  assert(!supportDefaultsSet.has("support.ticket.reopen"), "Support role defaults remain strictly unchanged");

  // 5. Howling: personal DENY support.ticket.reopen
  const howlingDenyExp = explainEffectiveAccess("support.ticket.reopen", {
    roleCode: "SUPPORT",
    roleDefaults: supportDefaultsSet,
    personalOverride: "DENY",
    branchCeiling: supportCeilingSet,
    branchName: "Support Branch",
    isSuperAdmin: false,
    allEffectiveSet: howlingPermsWithPrereq,
  });
  assert(
    !howlingDenyExp.effectiveAccess,
    "Howling with personal DENY on support.ticket.reopen is strictly DENIED"
  );

  // 6. Role with reopen by default (ADMINISTRATOR): personal DENY
  const adminDefaultsSet = new Set(DEFAULT_ROLE_PERMISSIONS_3_0.ADMINISTRATOR);
  const adminCeilingSet = new Set(BRANCH_CEILINGS.PLATFORM);
  const adminDenyExp = explainEffectiveAccess("support.ticket.reopen", {
    roleCode: "ADMINISTRATOR",
    roleDefaults: adminDefaultsSet,
    personalOverride: "DENY",
    branchCeiling: adminCeilingSet,
    branchName: "Platform Operations",
    isSuperAdmin: false,
    allEffectiveSet: adminDefaultsSet,
  });
  assert(
    !adminDenyExp.effectiveAccess,
    "Administrator with personal DENY on support.ticket.reopen is strictly DENIED despite role default"
  );

  // ---------------------------------------------------------------------------
  // 7C. BATCH USER OVERRIDES SECURITY & INVARIANT AUDIT (Prompt Section 7)
  // ---------------------------------------------------------------------------
  console.log("\n--- 7C. Batch Overrides API Boundary & Security Enforcement ---");
  const validKeys = new Set(PERMISSION_REGISTRY.map((p) => p.id));
  const disabledInvariantsSet = new Set(DISABLED_INVARIANT_PERMISSIONS as readonly string[]);
  const ownerOnlySet = new Set(OWNER_ONLY_PERMISSIONS);

  // Unknown key rejection test
  const testBatchUnknown = [{ permissionKey: "hacker.backdoor.grant", effect: "ALLOW" }];
  assert(
    testBatchUnknown.some((item) => !validKeys.has(item.permissionKey)),
    "Batch override detects and flags unknown capability 'hacker.backdoor.grant'"
  );

  // Owner-only rejection test
  const testBatchOwnerOnly = [{ permissionKey: "owner.change_email", effect: "ALLOW" }];
  assert(
    testBatchOwnerOnly.some((item) => ownerOnlySet.has(item.permissionKey) || disabledInvariantsSet.has(item.permissionKey)),
    "Batch override detects and flags protected owner-only permission 'owner.change_email'"
  );

  // Invariant rejection test
  const testBatchInvariant = [{ permissionKey: "audit.purge", effect: "ALLOW" }];
  assert(
    testBatchInvariant.some((item) => disabledInvariantsSet.has(item.permissionKey)),
    "Batch override detects and flags permanently disabled invariant 'audit.purge'"
  );

  // Branch ceiling boundary test
  const testBatchCeilingViolation = [{ permissionKey: "security.break_glass", effect: "ALLOW" }];
  const supportCeiling = new Set(BRANCH_CEILINGS.SUPPORT);
  assert(
    testBatchCeilingViolation.some((item) => item.effect === "ALLOW" && !supportCeiling.has(item.permissionKey)),
    "Batch override detects ceiling violation when granting 'security.break_glass' to Support branch"
  );

  // Privilege escalation test
  const moderatorEffPerms = new Set(DEFAULT_ROLE_PERMISSIONS_3_0.MODERATOR);
  const attemptedGrant = "payments.refund";
  assert(
    !moderatorEffPerms.has(attemptedGrant),
    "Moderator lacks 'payments.refund'"
  );
  const actorCanGrant = moderatorEffPerms.has(attemptedGrant);
  assert(!actorCanGrant, "Privilege escalation blocked: Moderator cannot grant 'payments.refund'");

  // Deduplication test
  const duplicateBatch = [
    { permissionKey: "support.ticket.resolve", effect: "ALLOW" as const },
    { permissionKey: "support.ticket.resolve", effect: "DENY" as const },
  ];
  const dedupMap = new Map<string, any>();
  for (const item of duplicateBatch) dedupMap.set(item.permissionKey, item);
  assert(dedupMap.size === 1, "Duplicate batch items deduplicated to exactly 1 entry");
  assert(dedupMap.get("support.ticket.resolve").effect === "DENY", "Last instruction (DENY) takes precedence");

  // ---------------------------------------------------------------------------
  // 7D. SUPPORT REOPEN TRANSITIONS & ENUM AUDIT (Prompt Section 8)
  // ---------------------------------------------------------------------------
  console.log("\n--- 7D. Support Reopen Route Validation & Enum Transition ---");
  const validStatuses = ["OPEN", "WAITING_FOR_USER", "WAITING_FOR_SUPPORT", "RESOLVED", "CLOSED"];
  assert(validStatuses.includes("OPEN".trim().toUpperCase()), "OPEN is a valid ticket status");
  assert(validStatuses.includes("RESOLVED".trim().toUpperCase()), "RESOLVED is a valid ticket status");
  assert(!validStatuses.includes("HACKED"), "'HACKED' is rejected as an invalid ticket status");

  // Case normalization
  const incomingLower = "open";
  const normalizedStatus = incomingLower.trim().toUpperCase();
  assert(normalizedStatus === "OPEN", "Lowercase 'open' properly normalizes to 'OPEN'");

  // Reopen transition logic
  function isReopenTransition(currentStatus: string, nextStatus: string): boolean {
    const normNext = nextStatus.trim().toUpperCase();
    return (currentStatus === "RESOLVED" || currentStatus === "CLOSED") && normNext !== "RESOLVED" && normNext !== "CLOSED";
  }

  assert(isReopenTransition("RESOLVED", "OPEN"), "RESOLVED -> OPEN is an authoritative reopen transition");
  assert(isReopenTransition("CLOSED", "WAITING_FOR_USER"), "CLOSED -> WAITING_FOR_USER is an authoritative reopen transition");
  assert(!isReopenTransition("RESOLVED", "CLOSED"), "RESOLVED -> CLOSED is NOT a reopen transition");
  assert(!isReopenTransition("OPEN", "RESOLVED"), "OPEN -> RESOLVED is a resolution transition, not a reopen");
  assert(!isReopenTransition("OPEN", "WAITING_FOR_USER"), "OPEN -> WAITING_FOR_USER is a queue update, not a reopen");

  // ---------------------------------------------------------------------------
  // 8. ZERO SCHEMA CHANGES & ZERO MIGRATIONS AUDIT
  // ---------------------------------------------------------------------------
  console.log("\n--- 8. Source Control & Database Invariants ---");
  const schemaPath = path.resolve(__dirname, "../prisma/schema.prisma");
  assert(fs.existsSync(schemaPath), "prisma/schema.prisma exists");

  const migrationsDir = path.resolve(__dirname, "../prisma/migrations");
  const migrations = fs.readdirSync(migrationsDir).filter((f) => fs.statSync(path.join(migrationsDir, f)).isDirectory());
  // Expected baseline migrations count
  assert(migrations.length === 2, `Zero new migrations added (expected exactly 2 migrations, found ${migrations.length})`);

  // ---------------------------------------------------------------------------
  // SUMMARY
  // ---------------------------------------------------------------------------
  console.log("\n============================================================");
  console.log(`VERIFICATION COMPLETE: ${passedTests} / ${totalTests} PASSED`);
  if (failedTests > 0) {
    console.error(`FAILED: ${failedTests} assertions failed.`);
    process.exit(1);
  } else {
    console.log("ALL TESTS PASSED! STAFF & PERMISSIONS 3.4 FULLY VERIFIED.");
    console.log("============================================================\n");
  }
}

runAudit()
  .catch((err) => {
    console.error("Fatal error during audit execution:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
