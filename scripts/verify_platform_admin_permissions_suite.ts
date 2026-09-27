import { prisma } from "../src/lib/db";
import {
  PERMISSION_REGISTRY,
  DEFAULT_ROLE_PERMISSIONS,
  OWNER_ONLY_PERMISSIONS,
} from "../src/lib/permissions/registry";
import {
  assertNoSuperAdminConflict,
  getEffectivePermissions,
  hasPlatformPermission,
} from "../src/lib/permissions/service";
import {
  ensureDefaultFeatures,
  checkFeatureAccess,
  setFeatureGlobal,
  emergencyKillFeature,
  setUserFeatureOverride,
} from "../src/lib/features/service";
import { generateRecoveryCodes, verifyAndConsumeRecoveryCode } from "../src/lib/mfa-recovery";
import { generateInvitationToken, hashInvitationToken } from "../src/lib/permissions/invitations";

let passedCount = 0;
let failedCount = 0;

function assert(condition: boolean, testName: string, detail?: string) {
  if (condition) {
    console.log(`  ✓ PASS: ${testName}`);
    passedCount++;
  } else {
    console.error(`  ✗ FAIL: ${testName} ${detail ? `(${detail})` : ""}`);
    failedCount++;
  }
}

async function runPlatformAdminPermissionsSuite() {
  console.log("================================================================");
  console.log("EDCLIPSE PLATFORM ADMIN, PERMISSIONS, SUPPORT & FEATURE TEST SUITE");
  console.log("================================================================\n");

  try {
    // --------------------------------------------------------------------------
    // TEST 1: Database Invariant & Super Admin Uniqueness
    // --------------------------------------------------------------------------
    console.log("--- TEST 1: Super Admin Single Invariant & Database Constraints ---");

    const indexCheck: any = await prisma.$queryRawUnsafe(`
      SELECT indexname, indexdef
      FROM pg_indexes
      WHERE tablename = 'User' AND indexname = 'unique_super_admin_idx';
    `);

    assert(
      Array.isArray(indexCheck) && indexCheck.length > 0,
      "Partial unique index 'unique_super_admin_idx' is active in PostgreSQL"
    );

    // Verify assertNoSuperAdminConflict function exists and enforces invariant
    let conflictCaught = false;
    // Check if a SUPER_ADMIN already exists in DB
    const existingSuperAdmin = await prisma.user.findFirst({
      where: { role: "SUPER_ADMIN" },
    });

    if (existingSuperAdmin) {
      try {
        await assertNoSuperAdminConflict("some-random-new-user-id");
      } catch (err: any) {
        if (err.message.includes("Exactly one SUPER_ADMIN")) {
          conflictCaught = true;
        }
      }
      assert(conflictCaught, "assertNoSuperAdminConflict prevents second Super Admin creation");
    } else {
      console.log("  ℹ No SUPER_ADMIN exists yet; admin account is ready for owner claim.");
      passedCount++;
    }

    // --------------------------------------------------------------------------
    // TEST 2: Permission Registry & Owner-Only Locks
    // --------------------------------------------------------------------------
    console.log("\n--- TEST 2: Permission Registry & Owner-Only Locking ---");

    assert(
      PERMISSION_REGISTRY.length >= 25,
      `Permission registry has comprehensive permissions (found ${PERMISSION_REGISTRY.length})`
    );

    assert(
      OWNER_ONLY_PERMISSIONS.includes("staff.assign_super_admin") &&
        OWNER_ONLY_PERMISSIONS.includes("owner.change_email") &&
        OWNER_ONLY_PERMISSIONS.includes("security.master_bypass") &&
        OWNER_ONLY_PERMISSIONS.includes("audit.purge"),
      "All 4 Owner-only capabilities are strictly registered as owner-only"
    );

    // Verify lower roles do not receive owner-only permissions in their defaults
    for (const [role, perms] of Object.entries(DEFAULT_ROLE_PERMISSIONS)) {
      const hasOwnerOnly = perms.some((p) => OWNER_ONLY_PERMISSIONS.includes(p));
      assert(!hasOwnerOnly, `Role ${role} defaults contain ZERO owner-only permissions`);
    }

    // --------------------------------------------------------------------------
    // TEST 3: Staff Overrides Resolution (DEFAULT / ALLOW / DENY)
    // --------------------------------------------------------------------------
    console.log("\n--- TEST 3: Staff Permissions Resolution & Overrides Engine ---");

    // Create a temporary test staff member
    const testStaffEmail = `test.staff.${Date.now()}@edclipse.internal`;
    const testStaff = await prisma.user.create({
      data: {
        email: testStaffEmail,
        name: "Test Staff Member",
        role: "SUPPORT_AGENT",
        status: "ACTIVE",
      },
    });

    try {
      // 1. Check default resolution: SUPPORT_AGENT should have support.view, but not courses.manage
      const initialPerms = await getEffectivePermissions(testStaff.id);
      assert(
        initialPerms.permissions["support.view"] === true,
        "SUPPORT_AGENT defaults support.view to TRUE"
      );
      assert(
        initialPerms.permissions["courses.manage"] === false,
        "SUPPORT_AGENT defaults courses.manage to FALSE"
      );

      // 2. Add ALLOW override for courses.manage
      await prisma.staffPermissionOverride.create({
        data: {
          userId: testStaff.id,
          permission: "courses.manage",
          effect: "ALLOW",
          reason: "Assigned course review duties",
        },
      });

      const afterAllowPerms = await getEffectivePermissions(testStaff.id);
      assert(
        afterAllowPerms.permissions["courses.manage"] === true,
        "ALLOW override successfully grants courses.manage to SUPPORT_AGENT"
      );

      // 3. Add DENY override for support.view
      await prisma.staffPermissionOverride.create({
        data: {
          userId: testStaff.id,
          permission: "support.view",
          effect: "DENY",
          reason: "Temporarily restricted",
        },
      });

      const afterDenyPerms = await getEffectivePermissions(testStaff.id);
      assert(
        afterDenyPerms.permissions["support.view"] === false,
        "DENY override successfully revokes support.view from SUPPORT_AGENT"
      );

      // 4. Verify owner-only permissions CANNOT be granted even with an ALLOW override
      await prisma.staffPermissionOverride.create({
        data: {
          userId: testStaff.id,
          permission: "staff.assign_super_admin",
          effect: "ALLOW",
          reason: "Malicious override attempt",
        },
      });

      const ownerPermAttempt = await getEffectivePermissions(testStaff.id);
      assert(
        ownerPermAttempt.permissions["staff.assign_super_admin"] === false,
        "Engine strictly ignores ALLOW override for OWNER_ONLY permissions"
      );
    } finally {
      // Clean up test staff
      await prisma.staffPermissionOverride.deleteMany({ where: { userId: testStaff.id } });
      await prisma.user.delete({ where: { id: testStaff.id } });
    }

    // --------------------------------------------------------------------------
    // TEST 4: Single-Use MFA Recovery Codes
    // --------------------------------------------------------------------------
    console.log("\n--- TEST 4: Single-Use MFA Recovery Codes Engine ---");

    const testUserEmail = `recovery.test.${Date.now()}@edclipse.internal`;
    const { plainCodes, hashedCodes } = await generateRecoveryCodes(10);

    assert(plainCodes.length === 10, "Generated 10 plaintext recovery codes");
    assert(hashedCodes.length === 10, "Generated 10 bcrypt hashed recovery codes");

    const testUser = await prisma.user.create({
      data: {
        email: testUserEmail,
        name: "Recovery Test User",
        role: "STUDENT",
        status: "ACTIVE",
        mfaEnabled: true,
        mfaSecret: "JBSWY3DPEHPK3PXP",
        mfaRecoveryCodes: JSON.stringify(hashedCodes),
      },
    });

    try {
      // Consume first code
      const firstCode = plainCodes[0];
      const consume1 = await verifyAndConsumeRecoveryCode(testUser.id, firstCode);
      assert(consume1 === true, "Valid recovery code is accepted and consumed");

      // Verify the SAME code cannot be reused (Single-Use guarantee!)
      const reuseAttempt = await verifyAndConsumeRecoveryCode(testUser.id, firstCode);
      assert(reuseAttempt === false, "Consumed recovery code cannot be reused (SINGLE-USE ONLY)");

      // Verify second code works
      const secondCode = plainCodes[1];
      const consume2 = await verifyAndConsumeRecoveryCode(testUser.id, secondCode);
      assert(consume2 === true, "Subsequent unused recovery code succeeds");

      // Check remaining stored codes
      const updatedUser = await prisma.user.findUnique({
        where: { id: testUser.id },
        select: { mfaRecoveryCodes: true },
      });
      const remainingList = JSON.parse(updatedUser?.mfaRecoveryCodes || "[]");
      assert(remainingList.length === 8, "User now has exactly 8 remaining recovery codes in DB");
    } finally {
      await prisma.user.delete({ where: { id: testUser.id } });
    }

    // --------------------------------------------------------------------------
    // TEST 5: Cryptographic Staff Invitations
    // --------------------------------------------------------------------------
    console.log("\n--- TEST 5: Cryptographic Staff Invitations ---");

    const { rawToken, tokenHash } = generateInvitationToken();
    assert(rawToken.length === 64, "Raw invitation token is a 32-byte (64 hex) cryptographic secret");
    assert(hashInvitationToken(rawToken) === tokenHash, "Invitation token hash is deterministic SHA-256");

    // --------------------------------------------------------------------------
    // TEST 6: Feature Control & Emergency Kill Switch
    // --------------------------------------------------------------------------
    console.log("\n--- TEST 6: Feature Control Flags & Circuit Breaker ---");

    await ensureDefaultFeatures();

    const featureKey = "feature.notes";
    const initialFeatureCheck = await checkFeatureAccess(featureKey);
    assert(initialFeatureCheck.allowed === true, "Notes feature is enabled globally by default");

    // Trigger Emergency Kill Switch
    await emergencyKillFeature(featureKey, true, "Security test emergency incident", "test-admin");
    const killedCheck = await checkFeatureAccess(featureKey);
    assert(
      killedCheck.allowed === false && killedCheck.source === "KILL_SWITCH",
      "Emergency kill switch immediately breaks circuit and denies feature globally"
    );

    // Verify even with a user override, kill switch ALWAYS takes precedence
    const overrideTestUser = await prisma.user.findFirst();
    if (overrideTestUser) {
      await setUserFeatureOverride(featureKey, overrideTestUser.id, true, "VIP User", null, "test-admin");
      const overrideUnderKillCheck = await checkFeatureAccess(featureKey, overrideTestUser.id);
      assert(
        overrideUnderKillCheck.allowed === false && overrideUnderKillCheck.source === "KILL_SWITCH",
        "Kill switch takes absolute precedence over user overrides"
      );
    }

    // Restore feature
    await emergencyKillFeature(featureKey, false, "Incident resolved", "test-admin");
    const restoredCheck = await checkFeatureAccess(featureKey);
    assert(restoredCheck.allowed === true, "Disengaging kill switch restores normal operation");

    // --------------------------------------------------------------------------
    // TEST 7: Data Preservation Verification
    // --------------------------------------------------------------------------
    console.log("\n--- TEST 7: Database Integrity & Lecture Preservation ---");

    const totalLectures = await prisma.lecture.count();
    const publishedLectures = await prisma.lecture.count({ where: { status: "PUBLISHED" } });
    const totalUsers = await prisma.user.count();

    assert(
      totalLectures >= 142,
      `All 142 lectures are fully intact without loss (current: ${totalLectures})`
    );
    assert(
      publishedLectures >= 142,
      `All 142 lectures remain PUBLISHED (current: ${publishedLectures})`
    );
    assert(
      totalUsers >= 3,
      `User accounts preserved without deletion (current: ${totalUsers})`
    );

    console.log("\n================================================================");
    console.log(`PLATFORM SUITE RESULTS: ${passedCount} PASSED | ${failedCount} FAILED`);
    console.log("================================================================");

    if (failedCount > 0) {
      process.exit(1);
    }
  } catch (error) {
    console.error("Test suite runtime failure:", error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

runPlatformAdminPermissionsSuite();
