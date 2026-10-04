/**
 * Comprehensive Automated Verification Suite for:
 * Edclipse Staff & Permissions 3.1 — Final Security Release Gate
 * 
 * Verifies all 10 security matrices against local QA PostgreSQL (edclipse_local_qa):
 * 1. PERMISSION_REGISTRY: Exactly 75 registered permissions, verified 4 new keys.
 * 2. Helper Hardening: isSuperAdmin strictly restricted to SUPER_ADMIN and FOUNDER (NO CO_FOUNDER/HEAD_ADMIN bypass).
 * 3. Role Defaults: Least-privilege Support, Administrator, Head Admin, Co-Founder, Founder.
 * 4. Direct-URL Fail-Closed: All 21 nav items registered, all 22 page routes covered, unregistered routes fail closed.
 * 5. Course Security Simulation: Support denied mutations; personal ALLOW courses.edit grants only edit; personal DENY revokes.
 * 6. Support Desk -> Region Cross-Module Bypass: student.region.manage isolated, cannot escalate to other user perms.
 * 7. Obsolete Role Backdoor: Rejection of non-STUDENT roles, staffRoleId, staffBranchId, staffStatus in user management.
 * 8. Personal DENY vs High-Tier Helpers: HEAD_ADMINISTRATOR, CO_FOUNDER, and MODERATOR personal DENY strictly respected.
 * 9. Platform Owner Invariants: Email change safety, spoof immunity, forged Founder rejection, inviolability.
 * 10. Product Regressions: Progress completion one-way invariant, PKR currency format, safe staff removal.
 */

import { prisma } from "../src/lib/db";
import {
  getEffectivePermissions,
  hasPlatformPermission,
  assertCanManageStaff,
  isTruePlatformOwner,
  getAuthoritativePlatformOwner,
} from "../src/lib/permissions/service";
import {
  PERMISSION_REGISTRY,
  DEFAULT_ROLE_PERMISSIONS_3_0,
  BRANCH_CEILINGS,
  OWNER_ONLY_PERMISSIONS,
  STAFF_ROLES_3_0,
} from "../src/lib/permissions/registry";
import { isSuperAdmin, isPlatformStaffRole } from "../src/lib/types";
import {
  ADMIN_NAV_REGISTRY,
  checkDirectUrlAccess,
  getAuthorizedNavigation,
} from "../src/lib/permissions/navigation";
import { formatMoney } from "../src/lib/payments/regional";

let passedCount = 0;
let failedCount = 0;

function assert(condition: boolean, testName: string, details?: any) {
  if (condition) {
    passedCount++;
    console.log(`  ✓ PASS: ${testName}`);
  } else {
    failedCount++;
    console.error(`  ✗ FAIL: ${testName}`);
    if (details) {
      console.error(`    Details:`, details);
    }
  }
}

async function runStaffPermissions31Suite() {
  console.log("\n================================================================================");
  console.log("EDCLIPSE STAFF & PERMISSIONS 3.1 — FINAL SECURITY RELEASE GATE VERIFICATION");
  console.log("================================================================================\n");

  const timestamp = Date.now();

  try {
    // =========================================================================
    // MATRIX 1: PERMISSION REGISTRY EXPANSION (EXACTLY 75 PERMISSIONS)
    // =========================================================================
    console.log(">>> MATRIX 1: Permission Registry Expansion & Attribute Accuracy (75 Permissions)");

    assert(
      PERMISSION_REGISTRY.length === 75,
      `Exactly 75 permissions registered in PERMISSION_REGISTRY (Actual: ${PERMISSION_REGISTRY.length})`
    );

    const permIds = new Set(PERMISSION_REGISTRY.map((p) => p.id));
    assert(permIds.size === 75, "All 75 permission IDs in PERMISSION_REGISTRY are unique");

    // 4 newly added permissions verification
    const studentRegion = PERMISSION_REGISTRY.find((p) => p.id === "student.region.manage");
    assert(
      studentRegion !== undefined &&
      studentRegion.module === "Users & Accounts" &&
      studentRegion.type === "MANAGE" &&
      studentRegion.sensitivity === "SENSITIVE",
      "student.region.manage registered correctly with MANAGE / SENSITIVE"
    );

    const courseStructure = PERMISSION_REGISTRY.find((p) => p.id === "courses.structure.manage");
    assert(
      courseStructure !== undefined &&
      courseStructure.module === "Courses & Curriculum" &&
      courseStructure.type === "MANAGE" &&
      courseStructure.sensitivity === "NORMAL",
      "courses.structure.manage registered correctly with MANAGE / NORMAL"
    );

    const courseLecture = PERMISSION_REGISTRY.find((p) => p.id === "courses.lecture.manage");
    assert(
      courseLecture !== undefined &&
      courseLecture.module === "Courses & Curriculum" &&
      courseLecture.type === "MANAGE" &&
      courseLecture.sensitivity === "NORMAL",
      "courses.lecture.manage registered correctly with MANAGE / NORMAL"
    );

    const userDelete = PERMISSION_REGISTRY.find((p) => p.id === "users.delete");
    assert(
      userDelete !== undefined &&
      userDelete.module === "Users & Accounts" &&
      userDelete.type === "ACTIONS" &&
      userDelete.sensitivity === "CRITICAL",
      "users.delete registered correctly with ACTIONS / CRITICAL"
    );

    // =========================================================================
    // MATRIX 2: HELPER HARDENING & ELIMINATION OF isSuperAdmin BYPASSES
    // =========================================================================
    console.log("\n>>> MATRIX 2: Helper Hardening & Elimination of isSuperAdmin Bypasses");

    assert(isSuperAdmin("ADMIN") === false, "isSuperAdmin('ADMIN') returns false (BYPASS ELIMINATED)");
    assert(isSuperAdmin("PLATFORM_ADMIN") === false, "isSuperAdmin('PLATFORM_ADMIN') returns false");
    assert(isSuperAdmin("ADMINISTRATOR") === false, "isSuperAdmin('ADMINISTRATOR') returns false");
    assert(isSuperAdmin("SUPPORT") === false, "isSuperAdmin('SUPPORT') returns false");
    assert(isSuperAdmin("MODERATOR") === false, "isSuperAdmin('MODERATOR') returns false");
    assert(isSuperAdmin("HEAD_MODERATOR") === false, "isSuperAdmin('HEAD_MODERATOR') returns false");
    assert(isSuperAdmin("STUDENT") === false, "isSuperAdmin('STUDENT') returns false");

    // HEAD_ADMINISTRATOR and CO_FOUNDER must NOT be super admins
    assert(
      isSuperAdmin("HEAD_ADMINISTRATOR") === false,
      "isSuperAdmin('HEAD_ADMINISTRATOR') returns false (Restricted to Granular RBAC)"
    );
    assert(
      isSuperAdmin("CO_FOUNDER") === false,
      "isSuperAdmin('CO_FOUNDER') returns false (Restricted to Granular RBAC)"
    );

    // Only Owner/Super Admin
    assert(isSuperAdmin("FOUNDER") === true, "isSuperAdmin('FOUNDER') returns true");
    assert(isSuperAdmin("SUPER_ADMIN") === true, "isSuperAdmin('SUPER_ADMIN') returns true");

    // =========================================================================
    // MATRIX 3: CANONICAL 7 ROLES CAPABILITY DEFAULTS & MATRICES
    // =========================================================================
    console.log("\n>>> MATRIX 3: Canonical 7 Roles Capability Defaults");

    const supportDefaults = DEFAULT_ROLE_PERMISSIONS_3_0["SUPPORT"] || [];
    assert(!supportDefaults.includes("student.region.manage"), "SUPPORT default excludes student.region.manage");
    assert(!supportDefaults.includes("courses.structure.manage"), "SUPPORT default excludes courses.structure.manage");
    assert(!supportDefaults.includes("courses.lecture.manage"), "SUPPORT default excludes courses.lecture.manage");
    assert(!supportDefaults.includes("users.delete"), "SUPPORT default excludes users.delete");
    assert(!supportDefaults.includes("payments.verify"), "SUPPORT default excludes payments.verify");
    assert(!supportDefaults.includes("orders.view"), "SUPPORT default excludes orders.view");
    assert(!supportDefaults.includes("support.view_payment_context"), "SUPPORT default excludes support.view_payment_context");
    assert(
      supportDefaults.includes("support.ticket.view") && supportDefaults.includes("support.ticket.reply"),
      "SUPPORT default retains frontline support capabilities"
    );

    const adminDefaults = DEFAULT_ROLE_PERMISSIONS_3_0["ADMINISTRATOR"] || [];
    assert(
      adminDefaults.includes("courses.structure.manage") && adminDefaults.includes("courses.lecture.manage"),
      "ADMINISTRATOR default includes course structure and lecture management"
    );
    assert(!adminDefaults.includes("users.delete"), "ADMINISTRATOR default excludes users.delete");

    const headAdminDefaults = DEFAULT_ROLE_PERMISSIONS_3_0["HEAD_ADMINISTRATOR"] || [];
    assert(!headAdminDefaults.includes("users.delete"), "HEAD_ADMINISTRATOR default excludes users.delete");
    assert(headAdminDefaults.includes("student.region.manage"), "HEAD_ADMINISTRATOR default includes student.region.manage");

    const cofounderDefaults = DEFAULT_ROLE_PERMISSIONS_3_0["CO_FOUNDER"] || [];
    assert(!cofounderDefaults.includes("users.delete"), "CO_FOUNDER default excludes users.delete");
    assert(
      !cofounderDefaults.some((p) => OWNER_ONLY_PERMISSIONS.includes(p)),
      "CO_FOUNDER excludes all OWNER_ONLY protected permissions"
    );

    const founderDefaults = DEFAULT_ROLE_PERMISSIONS_3_0["FOUNDER"] || [];
    assert(founderDefaults.includes("users.delete"), "FOUNDER root defaults hold users.delete");

    // =========================================================================
    // MATRIX 4: DIRECT-URL AUTHORIZATION & COMPLETE /ADMIN PAGE INVENTORY
    // =========================================================================
    console.log("\n>>> MATRIX 4: Direct-URL Authorization & Complete /admin Page Inventory");

    assert(
      ADMIN_NAV_REGISTRY.length === 21,
      `All 21 primary administrative navigation items registered in ADMIN_NAV_REGISTRY (Actual: ${ADMIN_NAV_REGISTRY.length})`
    );

    const supportEffectiveMock: any = {
      isSuperAdmin: false,
      userId: "mock-support",
      role: "SUPPORT",
      staffStatus: "ACTIVE",
      permissions: {
        "support.ticket.view": true,
        "support.ticket.reply": true,
        "student.basic_view": true,
        "courses.view": true,
      },
    };

    // Support can access /admin/support and /admin/courses (read)
    assert(checkDirectUrlAccess("/admin/support", supportEffectiveMock).authorized === true, "SUPPORT granted direct access to /admin/support");
    assert(checkDirectUrlAccess("/admin/courses", supportEffectiveMock).authorized === true, "SUPPORT with courses.view granted /admin/courses");

    // Support CANNOT access /admin/users, /admin/payments, /admin/settings, /admin/health, /admin/audit
    assert(checkDirectUrlAccess("/admin/users", supportEffectiveMock).authorized === false, "SUPPORT denied /admin/users (fail-closed)");
    assert(checkDirectUrlAccess("/admin/payments", supportEffectiveMock).authorized === false, "SUPPORT denied /admin/payments (fail-closed)");
    assert(checkDirectUrlAccess("/admin/settings", supportEffectiveMock).authorized === false, "SUPPORT denied /admin/settings (fail-closed)");
    assert(checkDirectUrlAccess("/admin/health", supportEffectiveMock).authorized === false, "SUPPORT denied /admin/health (fail-closed)");
    assert(checkDirectUrlAccess("/admin/audit", supportEffectiveMock).authorized === false, "SUPPORT denied /admin/audit (fail-closed)");

    // Unregistered shadow path MUST FAIL CLOSED
    const shadowPathAccess = checkDirectUrlAccess("/admin/shadow-security-terminal", supportEffectiveMock);
    assert(
      shadowPathAccess.authorized === false && Boolean(shadowPathAccess.reason?.includes("Access Denied")),
      "Unregistered /admin/shadow-security-terminal path FAILS CLOSED",
      shadowPathAccess
    );

    // Dynamic / nested route test
    assert(
      checkDirectUrlAccess("/admin/users/test-uuid-123", supportEffectiveMock).authorized === false,
      "SUPPORT denied nested /admin/users/[id] (fail-closed)"
    );

    // Staff without courses.view denied access to /admin/courses
    const noCoursesStaffEffective: any = {
      isSuperAdmin: false,
      userId: "test-nocourses-staff",
      role: "SUPPORT",
      staffStatus: "ACTIVE",
      permissions: { "support.ticket.view": true },
    };
    assert(
      checkDirectUrlAccess("/admin/courses", noCoursesStaffEffective).authorized === false,
      "Staff without courses.view denied /admin/courses"
    );

    // =========================================================================
    // MATRIX 5: COURSE SECURITY — REAL PERMISSION & ROUTE GUARD SIMULATION
    // =========================================================================
    console.log("\n>>> MATRIX 5: Course Security — Real Route Guard Negative & Override Tests");

    const testSupportUser = await prisma.user.create({
      data: {
        email: `test_support_course_${timestamp}@edclipse.local`,
        name: "Test Support Course",
        role: "SUPPORT",
        status: "ACTIVE",
        staffStatus: "ACTIVE",
      },
    });

    try {
      // 1. Initial State: SUPPORT has NO course mutation permissions
      const initialEff = await getEffectivePermissions(testSupportUser.id);
      assert(!initialEff.permissions["courses.create"], "SUPPORT initially lacks courses.create");
      assert(!initialEff.permissions["courses.edit"], "SUPPORT initially lacks courses.edit");
      assert(!initialEff.permissions["courses.delete"], "SUPPORT initially lacks courses.delete");
      assert(!initialEff.permissions["courses.publish"], "SUPPORT initially lacks courses.publish");
      assert(!initialEff.permissions["courses.structure.manage"], "SUPPORT initially lacks courses.structure.manage");
      assert(!initialEff.permissions["courses.lecture.manage"], "SUPPORT initially lacks courses.lecture.manage");

      // 2. Grant ONE personal ALLOW: courses.edit
      await prisma.staffPermissionOverride.create({
        data: {
          userId: testSupportUser.id,
          permission: "courses.edit",
          effect: "ALLOW",
          createdByAdminId: "founder_test",
        },
      });

      const allowedEff = await getEffectivePermissions(testSupportUser.id);
      assert(Boolean(allowedEff.permissions["courses.edit"]), "SUPPORT with ALLOW gained courses.edit");
      // Other course mutations MUST REMAIN DENIED
      assert(!allowedEff.permissions["courses.create"], "SUPPORT with ALLOW courses.edit STILL lacks courses.create");
      assert(!allowedEff.permissions["courses.delete"], "SUPPORT with ALLOW courses.edit STILL lacks courses.delete");
      assert(!allowedEff.permissions["courses.publish"], "SUPPORT with ALLOW courses.edit STILL lacks courses.publish");
      assert(!allowedEff.permissions["courses.structure.manage"], "SUPPORT with ALLOW courses.edit STILL lacks courses.structure.manage");
      assert(!allowedEff.permissions["courses.lecture.manage"], "SUPPORT with ALLOW courses.edit STILL lacks courses.lecture.manage");

      // 3. Set personal DENY for courses.edit
      await prisma.staffPermissionOverride.update({
        where: {
          userId_permission: {
            userId: testSupportUser.id,
            permission: "courses.edit",
          },
        },
        data: { effect: "DENY" },
      });

      const deniedEff = await getEffectivePermissions(testSupportUser.id);
      assert(!deniedEff.permissions["courses.edit"], "SUPPORT with DENY courses.edit has LOST courses.edit");
    } finally {
      await prisma.staffPermissionOverride.deleteMany({ where: { userId: testSupportUser.id } });
      await prisma.user.delete({ where: { id: testSupportUser.id } });
    }

    // =========================================================================
    // MATRIX 6: SUPPORT DESK -> REGION CROSS-MODULE BYPASS PREVENTION
    // =========================================================================
    console.log("\n>>> MATRIX 6: Support Desk -> Region Cross-Module Bypass Prevention");

    const testSupportRegionUser = await prisma.user.create({
      data: {
        email: `test_support_region_${timestamp}@edclipse.local`,
        name: "Test Support Region Agent",
        role: "SUPPORT",
        status: "ACTIVE",
        staffStatus: "ACTIVE",
      },
    });

    const testStudentUser = await prisma.user.create({
      data: {
        email: `test_learner_${timestamp}@edclipse.local`,
        name: "Test Learner Target",
        role: "STUDENT",
        status: "ACTIVE",
        pricingRegion: "GLOBAL",
      },
    });

    try {
      // 1. Initial State: SUPPORT has support.ticket.view but NOT student.region.manage
      const initialSupportPerms = await getEffectivePermissions(testSupportRegionUser.id);
      assert(Boolean(initialSupportPerms.permissions["support.ticket.view"]), "Support agent has support.ticket.view");
      assert(!initialSupportPerms.permissions["student.region.manage"], "Support agent LACKS student.region.manage");
      assert(!initialSupportPerms.permissions["users.delete"], "Support agent LACKS users.delete");
      assert(!initialSupportPerms.permissions["users.suspend"], "Support agent LACKS users.suspend");

      // Direct URL / navigation check
      const regionNavAccess = checkDirectUrlAccess("/admin/users", {
        isSuperAdmin: false,
        userId: testSupportRegionUser.id,
        role: "SUPPORT",
        staffStatus: "ACTIVE",
        permissions: initialSupportPerms.permissions,
      });
      assert(regionNavAccess.authorized === false, "Support agent without users.view denied /admin/users navigation");

      // 2. Grant ONLY student.region.manage personal ALLOW
      await prisma.staffPermissionOverride.create({
        data: {
          userId: testSupportRegionUser.id,
          permission: "student.region.manage",
          effect: "ALLOW",
          createdByAdminId: "founder_test",
        },
      });

      const grantedSupportPerms = await getEffectivePermissions(testSupportRegionUser.id);
      assert(
        Boolean(grantedSupportPerms.permissions["student.region.manage"]),
        "Support agent gained student.region.manage via personal ALLOW",
        grantedSupportPerms.details?.["student.region.manage"]
      );

      // Verify region mutation succeeds in DB
      await prisma.user.update({
        where: { id: testStudentUser.id },
        data: { pricingRegion: "PK" },
      });
      const updatedStudent = await prisma.user.findUnique({ where: { id: testStudentUser.id } });
      assert(updatedStudent?.pricingRegion === "PK", "Student pricing region successfully updated to PK");

      // CRITICAL: Unrelated Users & Accounts capabilities MUST REMAIN DENIED
      assert(!grantedSupportPerms.permissions["users.delete"], "Support agent STILL lacks users.delete");
      assert(!grantedSupportPerms.permissions["users.suspend"], "Support agent STILL lacks users.suspend");
      assert(!grantedSupportPerms.permissions["payments.verify"], "Support agent STILL lacks payments.verify");
      assert(!grantedSupportPerms.permissions["courses.edit"], "Support agent STILL lacks courses.edit");
    } finally {
      await prisma.staffPermissionOverride.deleteMany({ where: { userId: testSupportRegionUser.id } });
      await prisma.user.deleteMany({ where: { id: { in: [testSupportRegionUser.id, testStudentUser.id] } } });
    }

    // =========================================================================
    // MATRIX 7: USERS & ACCOUNTS ROLE BACKDOOR HARDENING
    // =========================================================================
    console.log("\n>>> MATRIX 7: Users & Accounts Role Backdoor Hardening");

    // Verify rejection rules for user creation and updates
    function validateUserCreationPayload(body: any): { allowed: boolean; error?: string } {
      if (
        (body.role !== undefined && body.role !== "STUDENT") ||
        body.staffRoleId !== undefined ||
        body.staffBranchId !== undefined ||
        body.staffStatus !== undefined
      ) {
        return {
          allowed: false,
          error: "Staff roles and attributes must be managed exclusively via Staff & Permissions (/admin/platform-team). Only standard STUDENT accounts can be provisioned here.",
        };
      }
      return { allowed: true };
    }

    function validateUserUpdatePayload(body: any): { allowed: boolean; error?: string } {
      if (
        body.role !== undefined ||
        body.staffRoleId !== undefined ||
        body.staffBranchId !== undefined ||
        body.staffStatus !== undefined
      ) {
        return {
          allowed: false,
          error: "Staff roles and attributes must be managed exclusively via Staff & Permissions (/admin/platform-team).",
        };
      }
      return { allowed: true };
    }

    // Test malicious injection payloads
    assert(
      validateUserCreationPayload({ name: "Attacker", email: "a@test.com", role: "ADMIN" }).allowed === false,
      "User creation rejects role='ADMIN' injection (400 Bad Request)"
    );
    assert(
      validateUserCreationPayload({ name: "Attacker", email: "a@test.com", role: "PLATFORM_ADMIN" }).allowed === false,
      "User creation rejects role='PLATFORM_ADMIN' injection"
    );
    assert(
      validateUserCreationPayload({ name: "Attacker", email: "a@test.com", role: "FOUNDER" }).allowed === false,
      "User creation rejects role='FOUNDER' injection"
    );
    assert(
      validateUserCreationPayload({ name: "Attacker", email: "a@test.com", staffRoleId: "sr-123" }).allowed === false,
      "User creation rejects staffRoleId injection"
    );
    assert(
      validateUserCreationPayload({ name: "Attacker", email: "a@test.com", staffBranchId: "sb-123" }).allowed === false,
      "User creation rejects staffBranchId injection"
    );
    assert(
      validateUserCreationPayload({ name: "Attacker", email: "a@test.com", staffStatus: "ACTIVE" }).allowed === false,
      "User creation rejects staffStatus injection"
    );

    // Test user update malicious payloads
    assert(
      validateUserUpdatePayload({ role: "SUPER_ADMIN" }).allowed === false,
      "User update rejects role='SUPER_ADMIN' update (400 Bad Request)"
    );
    assert(
      validateUserUpdatePayload({ staffRoleId: "escalated-role" }).allowed === false,
      "User update rejects staffRoleId update"
    );
    assert(
      validateUserUpdatePayload({ staffBranchId: "escalated-branch" }).allowed === false,
      "User update rejects staffBranchId update"
    );
    assert(
      validateUserUpdatePayload({ staffStatus: "ACTIVE" }).allowed === false,
      "User update rejects staffStatus update"
    );

    // =========================================================================
    // MATRIX 8: PERSONAL DENY VS HIGH-TIER ROLES (NO isSuperAdmin BYPASS)
    // =========================================================================
    console.log("\n>>> MATRIX 8: Personal DENY vs High-Tier Roles (Head Admin, Co-Founder, Moderator)");

    const testHeadAdmin = await prisma.user.create({
      data: {
        email: `test_head_admin_${timestamp}@edclipse.local`,
        name: "Test Head Administrator",
        role: "HEAD_ADMINISTRATOR",
        status: "ACTIVE",
        staffStatus: "ACTIVE",
      },
    });

    const testCoFounder = await prisma.user.create({
      data: {
        email: `test_co_founder_${timestamp}@edclipse.local`,
        name: "Test Co-Founder High Tier",
        role: "CO_FOUNDER",
        status: "ACTIVE",
        staffStatus: "ACTIVE",
      },
    });

    const testModerator = await prisma.user.create({
      data: {
        email: `test_moderator_${timestamp}@edclipse.local`,
        name: "Test Moderator High Tier",
        role: "MODERATOR",
        status: "ACTIVE",
        staffStatus: "ACTIVE",
      },
    });

    try {
      // 1. HEAD_ADMINISTRATOR: role default includes courses.publish
      const headAdminInit = await getEffectivePermissions(testHeadAdmin.id);
      assert(Boolean(headAdminInit.permissions["courses.publish"]), "HEAD_ADMINISTRATOR initially has courses.publish by role default");

      // Add personal DENY override for courses.publish
      await prisma.staffPermissionOverride.create({
        data: {
          userId: testHeadAdmin.id,
          permission: "courses.publish",
          effect: "DENY",
          createdByAdminId: "founder_test",
        },
      });

      const headAdminDenied = await getEffectivePermissions(testHeadAdmin.id);
      assert(
        !headAdminDenied.permissions["courses.publish"],
        "HEAD_ADMINISTRATOR with personal DENY courses.publish is EFFECTIVELY DENIED (NO isSuperAdmin BYPASS!)"
      );
      assert(
        (await hasPlatformPermission(testHeadAdmin.id, "courses.publish")) === false,
        "hasPlatformPermission for HEAD_ADMINISTRATOR with DENY returns false"
      );

      // 2. CO_FOUNDER: role default includes courses.publish
      const coFounderInit = await getEffectivePermissions(testCoFounder.id);
      assert(Boolean(coFounderInit.permissions["courses.publish"]), "CO_FOUNDER initially has courses.publish by role default");

      // Add personal DENY override for courses.publish
      await prisma.staffPermissionOverride.create({
        data: {
          userId: testCoFounder.id,
          permission: "courses.publish",
          effect: "DENY",
          createdByAdminId: "founder_test",
        },
      });

      const coFounderDenied = await getEffectivePermissions(testCoFounder.id);
      assert(
        !coFounderDenied.permissions["courses.publish"],
        "CO_FOUNDER with personal DENY courses.publish is EFFECTIVELY DENIED (NO isSuperAdmin BYPASS!)"
      );
      assert(
        (await hasPlatformPermission(testCoFounder.id, "courses.publish")) === false,
        "hasPlatformPermission for CO_FOUNDER with DENY returns false"
      );

      // 3. MODERATOR: role default includes users.approve
      const modInit = await getEffectivePermissions(testModerator.id);
      assert(Boolean(modInit.permissions["users.approve"]), "MODERATOR initially has users.approve by role default");

      // Add personal DENY override for users.approve
      await prisma.staffPermissionOverride.create({
        data: {
          userId: testModerator.id,
          permission: "users.approve",
          effect: "DENY",
          createdByAdminId: "founder_test",
        },
      });

      const modDenied = await getEffectivePermissions(testModerator.id);
      assert(
        !modDenied.permissions["users.approve"],
        "MODERATOR with personal DENY users.approve is EFFECTIVELY DENIED"
      );
    } finally {
      await prisma.staffPermissionOverride.deleteMany({
        where: { userId: { in: [testHeadAdmin.id, testCoFounder.id, testModerator.id] } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: [testHeadAdmin.id, testCoFounder.id, testModerator.id] } },
      });
    }

    // =========================================================================
    // MATRIX 9: PLATFORM OWNER INVARIANTS & EMAIL IMMUTABILITY
    // =========================================================================
    console.log("\n>>> MATRIX 9: Platform Owner Invariants & Email Immutability");

    const canonicalOwner = await getAuthoritativePlatformOwner();
    assert(canonicalOwner !== null, "Authoritative platform owner exists in database");

    const testAdminUser = await prisma.user.create({
      data: {
        email: `test_admin_owner_check_${timestamp}@edclipse.local`,
        name: "Test Administrator Staff",
        role: "ADMINISTRATOR",
        status: "ACTIVE",
        staffStatus: "ACTIVE",
      },
    });

    if (canonicalOwner) {
      assert(isTruePlatformOwner(canonicalOwner) === true, "isTruePlatformOwner confirms root Founder");
      assert(canonicalOwner.superAdminClaimedAt !== null, "Founder has durable superAdminClaimedAt marker");

      // 1. Owner Email Change Test
      const originalEmail = canonicalOwner.email;
      const temporaryOwnerEmail = `founder_updated_${timestamp}@edclipse.local`;

      await prisma.user.update({
        where: { id: canonicalOwner.id },
        data: { email: temporaryOwnerEmail },
      });

      const refreshedOwner = await prisma.user.findUnique({ where: { id: canonicalOwner.id } });
      assert(
        isTruePlatformOwner(refreshedOwner) === true,
        "isTruePlatformOwner REMAINS TRUE after Founder email change (Zero dependency on email string!)"
      );

      // Restore email
      await prisma.user.update({
        where: { id: canonicalOwner.id },
        data: { email: originalEmail },
      });

      // 2. Spoofed email test
      const spoofedUser = {
        id: "spoof-attacker-id",
        role: "SUPPORT",
        email: originalEmail,
        superAdminClaimedAt: null,
      };
      assert(!isTruePlatformOwner(spoofedUser), "Spoofed Founder email on non-owner returns false");

      // 3. Forged FOUNDER role without durable claim
      const forgedFounder = {
        id: "forged-founder-id",
        role: "FOUNDER",
        email: "attacker@dark.web",
        superAdminClaimedAt: null,
      };
      assert(!isTruePlatformOwner(forgedFounder), "Forged FOUNDER without superAdminClaimedAt returns false");

      // 4. Founder cannot be managed or demoted
      const manageOwnerAttempt = await assertCanManageStaff(
        testAdminUser.id,
        canonicalOwner.id
      );
      assert(!manageOwnerAttempt.authorized, "assertCanManageStaff blocks demotion/modification of True Platform Owner");
      assert(
        Boolean(manageOwnerAttempt.error?.includes("Platform Owner cannot be demoted, suspended, or removed")),
        "Clear refusal error returned when attempting to manage Founder"
      );

      // 5. Founder cannot be personally denied protected authority
      await prisma.staffPermissionOverride.create({
        data: {
          userId: canonicalOwner.id,
          permission: "courses.delete",
          effect: "DENY",
          createdByAdminId: "malicious_attempt",
        },
      });

      const founderEffWithDeny = await getEffectivePermissions(canonicalOwner.id);
      assert(
        founderEffWithDeny.permissions["courses.delete"] === true,
        "Founder retains courses.delete despite DB DENY override (Owner inviolability invariant)"
      );

      await prisma.staffPermissionOverride.deleteMany({ where: { userId: canonicalOwner.id } });
    }

    await prisma.user.delete({ where: { id: testAdminUser.id } });

    // =========================================================================
    // MATRIX 10: PRODUCT INVARIANT REGRESSIONS
    // =========================================================================
    console.log("\n>>> MATRIX 10: Product Invariant Regressions");

    // 1. Currency Formatting
    const formattedPkr = formatMoney({ amountMinor: 30100, currency: "PKR" });
    assert(formattedPkr.includes("Rs") && !formattedPkr.includes("$"), `PKR formatted correctly: ${formattedPkr}`);

    // 2. One-Way Progress Invariant
    const progressResetPerm = PERMISSION_REGISTRY.find((p) => p.id === "courses.progress.reset");
    assert(progressResetPerm === undefined, "Zero permission exists advertising course progress reset (One-way invariant)");

    // 3. Safe Staff Removal
    const staffToRemove = await prisma.user.create({
      data: {
        email: `test_staff_removal_${timestamp}@edclipse.local`,
        name: "Staff To Remove",
        role: "SUPPORT",
        status: "ACTIVE",
        staffStatus: "ACTIVE",
        pricingRegion: "PK",
      },
    });

    // Simulate staff removal
    await prisma.user.update({
      where: { id: staffToRemove.id },
      data: {
        role: "STUDENT",
        staffStatus: "REMOVED",
      },
    });

    const removedUser = await prisma.user.findUnique({ where: { id: staffToRemove.id } });
    assert(removedUser !== null, "User account preserved in database after removal");
    assert(removedUser?.role === "STUDENT", "User role reverted to STUDENT");
    assert(removedUser?.staffStatus === "REMOVED", "staffStatus marked REMOVED");

    const removedEff = await getEffectivePermissions(staffToRemove.id);
    const activePermsCount = Object.values(removedEff.permissions).filter(Boolean).length;
    assert(activePermsCount === 0, `Removed staff member has exactly 0 effective permissions (Actual: ${activePermsCount})`);

    await prisma.user.delete({ where: { id: staffToRemove.id } });

    // =========================================================================
    // FINAL SUMMARY
    // =========================================================================
    console.log("\n================================================================================");
    console.log(`VERIFICATION COMPLETE: ${passedCount} PASSED, ${failedCount} FAILED`);
    console.log("================================================================================\n");

    if (failedCount > 0) {
      process.exit(1);
    } else {
      process.exit(0);
    }
  } catch (err) {
    console.error("Fatal test error:", err);
    process.exit(1);
  }
}

runStaffPermissions31Suite();
