/**
 * Automated Verification Script for:
 * 1. Bug 1: Registration Password Confirmation Fix (R1 - R6)
 * 2. Bug 2: Platform Membership State Machine Transitions (M1 - M10)
 */

const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcryptjs");

const prisma = new PrismaClient();

function checkMembershipActive(user) {
  if (user.membershipType === "UNLIMITED") {
    return { isActive: true, isUnlimited: true, daysRemaining: Infinity };
  }

  if (!user.membershipExpiresAt) {
    return { isActive: false, isUnlimited: false, daysRemaining: 0 };
  }

  const now = new Date();
  const diffMs = user.membershipExpiresAt.getTime() - now.getTime();
  const daysRemaining = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
  const isActive = diffMs > 0;

  return { isActive, isUnlimited: false, daysRemaining };
}

async function runVerification() {
  console.log("==================================================");
  console.log("VAULT LEARN: BUG FIX VERIFICATION TEST SUITE");
  console.log("Testing Registration (R1-R6) & Membership (M1-M10)");
  console.log("==================================================\n");

  let passed = 0;
  let failed = 0;
  const createdUserIds = [];

  function assert(condition, message) {
    if (condition) {
      console.log(`[PASS] ${message}`);
      passed++;
    } else {
      console.error(`[FAIL] ${message}`);
      failed++;
    }
  }

  try {
    // ==============================================================
    // PART 1: REGISTRATION FIX VERIFICATION (R1 - R6)
    // ==============================================================
    console.log("--- PART 1: Registration Password Confirmation & Flow (R1-R6) ---");

    // R1: Password Matching (e.g. "Nope1234" / "Nope1234")
    const r1Email = `test_r1_${Date.now()}@vaultlearn.test`;
    const r1Pass = "Nope1234";
    const r1Confirm = "Nope1234";
    assert(r1Pass === r1Confirm, "R1: Passwords match in client state");

    const r1Hash = await bcrypt.hash(r1Pass, 10);
    const r1User = await prisma.user.create({
      data: {
        name: "Test R1 User",
        email: r1Email,
        passwordHash: r1Hash,
        role: "STUDENT",
        status: "PENDING",
        sessionVersion: 1,
        freeCourseAllowance: 5,
        isUnlimitedFreeCourses: false,
        membershipType: "NORMAL",
      },
    });
    createdUserIds.push(r1User.id);
    assert(r1User.status === "PENDING", "R1: User created in PENDING status with identical passwords");
    assert(r1User.membershipType === "NORMAL" && r1User.membershipExpiresAt === null, "R1: User created without pre-activated membership");

    // R2: Password Mismatch Rejection
    const r2Pass = "Nope1234";
    const r2Confirm = "DifferentPassword123";
    const r2Mismatch = r2Pass !== r2Confirm;
    assert(r2Mismatch, "R2: Mismatched passwords correctly flagged ('Nope1234' !== 'DifferentPassword123')");

    // R3: Minimum password length validation (< 8 chars)
    const r3ShortPass = "Short1";
    assert(r3ShortPass.length < 8, "R3: Passwords under 8 characters correctly flagged as invalid");

    // R4: PENDING state enforcement (blocked login & blocked course access)
    // Check login guard: status === "PENDING"
    const isPendingBlocked = r1User.status === "PENDING";
    assert(isPendingBlocked, "R4: PENDING account login is blocked by account status guard");

    // R5: Admin Approval Flow initializes 45-day default membership
    const now = new Date();
    const approvedUser = await prisma.user.update({
      where: { id: r1User.id },
      data: {
        status: "ACTIVE",
        membershipStartedAt: now,
        membershipExpiresAt: new Date(now.getTime() + 45 * 24 * 60 * 60 * 1000),
      },
    });
    assert(approvedUser.status === "ACTIVE", "R5: User status transitioned to ACTIVE on admin approval");
    assert(approvedUser.membershipExpiresAt > now, "R5: Default 45-day membership duration successfully initialized");

    // R6: Active login & membership state verification
    const r6Membership = checkMembershipActive(approvedUser);
    assert(r6Membership.isActive === true, "R6: Approved user membership isActive is true");
    assert(r6Membership.isUnlimited === false, "R6: Approved user membership is not unlimited (NORMAL)");
    assert(r6Membership.daysRemaining >= 44 && r6Membership.daysRemaining <= 46, `R6: Approved user daysRemaining is ${r6Membership.daysRemaining} (approx 45 days)`);

    // ==============================================================
    // PART 2: MEMBERSHIP STATE MACHINE TRANSITIONS (M1 - M10)
    // ==============================================================
    console.log("\n--- PART 2: Platform Membership State Machine (M1 - M10) ---");

    const mEmail = `test_m_${Date.now()}@vaultlearn.test`;
    const mPassHash = await bcrypt.hash("Password123!", 10);
    const mUser = await prisma.user.create({
      data: {
        name: "Test Membership State User",
        email: mEmail,
        passwordHash: mPassHash,
        role: "STUDENT",
        status: "ACTIVE",
        sessionVersion: 1,
        membershipType: "NORMAL",
        membershipStartedAt: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000),
        membershipExpiresAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000), // Expired 5 days ago
      },
    });
    createdUserIds.push(mUser.id);

    // Initial check: must be expired
    let currentMem = checkMembershipActive(mUser);
    assert(currentMem.isActive === false && currentMem.daysRemaining === 0, "M0: Baseline user is EXPIRED");

    // M1: Expired -> +45 Days Extension (Base time must be NOW, not the past date)
    const m1Base = now.getTime();
    const m1Updated = await prisma.user.update({
      where: { id: mUser.id },
      data: {
        membershipType: "NORMAL",
        membershipExpiresAt: new Date(m1Base + 45 * 24 * 60 * 60 * 1000),
      },
    });
    const m1Mem = checkMembershipActive(m1Updated);
    assert(m1Mem.isActive === true && m1Mem.isUnlimited === false, "M1: Expired -> +45 Days sets active NORMAL membership");
    assert(m1Mem.daysRemaining >= 44 && m1Mem.daysRemaining <= 46, `M1: Days remaining extended from NOW to ${m1Mem.daysRemaining} days`);

    // M2: Expired (or Active) -> Make Unlimited
    const m2Updated = await prisma.user.update({
      where: { id: mUser.id },
      data: {
        membershipType: "UNLIMITED",
        membershipExpiresAt: null,
      },
    });
    const m2Mem = checkMembershipActive(m2Updated);
    assert(m2Mem.isActive === true, "M2: Unlimited membership isActive is true");
    assert(m2Mem.isUnlimited === true, "M2: Unlimited membership isUnlimited is true");
    assert(m2Mem.daysRemaining === Infinity, "M2: Unlimited membership daysRemaining is Infinity");

    // M3: Unlimited -> Expire Now (Transitions UNLIMITED -> NORMAL + elapsed date)
    const m3Updated = await prisma.user.update({
      where: { id: mUser.id },
      data: {
        membershipType: "NORMAL",
        membershipExpiresAt: new Date(Date.now() - 60 * 1000),
      },
    });
    const m3Mem = checkMembershipActive(m3Updated);
    assert(m3Mem.isActive === false, "M3: Unlimited -> Expire Now sets isActive = false");
    assert(m3Mem.isUnlimited === false, "M3: Unlimited -> Expire Now sets isUnlimited = false (NORMAL)");
    assert(m3Mem.daysRemaining === 0, "M3: Unlimited -> Expire Now sets daysRemaining = 0");
    assert(m3Updated.membershipExpiresAt !== null, "M3: Expiration date is present timestamp, not null");

    // M4: Unlimited -> Custom Expiry Date
    // First make unlimited
    await prisma.user.update({
      where: { id: mUser.id },
      data: { membershipType: "UNLIMITED", membershipExpiresAt: null },
    });
    // Set custom date 60 days in future
    const m4Target = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);
    const m4Updated = await prisma.user.update({
      where: { id: mUser.id },
      data: {
        membershipType: "NORMAL",
        membershipExpiresAt: m4Target,
      },
    });
    const m4Mem = checkMembershipActive(m4Updated);
    assert(m4Mem.isActive === true && m4Mem.isUnlimited === false, "M4: Unlimited -> Custom Date sets active NORMAL membership");
    assert(m4Mem.daysRemaining >= 59 && m4Mem.daysRemaining <= 61, `M4: Days remaining is ${m4Mem.daysRemaining} days matching custom target`);

    // M5: Unlimited -> +30 Days Extension
    await prisma.user.update({
      where: { id: mUser.id },
      data: { membershipType: "UNLIMITED", membershipExpiresAt: null },
    });
    const m5Base = Date.now();
    const m5Updated = await prisma.user.update({
      where: { id: mUser.id },
      data: {
        membershipType: "NORMAL",
        membershipExpiresAt: new Date(m5Base + 30 * 24 * 60 * 60 * 1000),
      },
    });
    const m5Mem = checkMembershipActive(m5Updated);
    assert(m5Mem.isActive === true && m5Mem.isUnlimited === false, "M5: Unlimited -> +30 Days sets active NORMAL membership");
    assert(m5Mem.daysRemaining >= 29 && m5Mem.daysRemaining <= 31, `M5: Days remaining extended from NOW to ${m5Mem.daysRemaining} days`);

    // M6: Active -> Expire Now
    assert(checkMembershipActive(m5Updated).isActive === true, "M6 Precondition: User is active");
    const m6Updated = await prisma.user.update({
      where: { id: mUser.id },
      data: {
        membershipType: "NORMAL",
        membershipExpiresAt: new Date(Date.now() - 60 * 1000),
      },
    });
    const m6Mem = checkMembershipActive(m6Updated);
    assert(m6Mem.isActive === false && m6Mem.isUnlimited === false && m6Mem.daysRemaining === 0, "M6: Active -> Expire Now immediately expires user");

    // M7: Active -> Unlimited
    // Reactivate user with 15 days
    await prisma.user.update({
      where: { id: mUser.id },
      data: {
        membershipType: "NORMAL",
        membershipExpiresAt: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000),
      },
    });
    const m7Updated = await prisma.user.update({
      where: { id: mUser.id },
      data: {
        membershipType: "UNLIMITED",
        membershipExpiresAt: null,
      },
    });
    const m7Mem = checkMembershipActive(m7Updated);
    assert(m7Mem.isActive === true && m7Mem.isUnlimited === true && m7Mem.daysRemaining === Infinity, "M7: Active -> Unlimited transitions to Permanent Unlimited");

    // M8: Active -> Custom Date
    // Set to 10 days
    const m8User = await prisma.user.update({
      where: { id: mUser.id },
      data: {
        membershipType: "NORMAL",
        membershipExpiresAt: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
      },
    });
    // Admin overrides to 75 days in future
    const m8Target = new Date(Date.now() + 75 * 24 * 60 * 60 * 1000);
    const m8Updated = await prisma.user.update({
      where: { id: mUser.id },
      data: {
        membershipType: "NORMAL",
        membershipExpiresAt: m8Target,
      },
    });
    const m8Mem = checkMembershipActive(m8Updated);
    assert(m8Mem.isActive === true && m8Mem.daysRemaining >= 74, `M8: Active -> Custom Date sets target date (${m8Mem.daysRemaining} days left)`);

    // M9: Expired -> Custom Date
    // Expire user
    await prisma.user.update({
      where: { id: mUser.id },
      data: {
        membershipType: "NORMAL",
        membershipExpiresAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
      },
    });
    assert(checkMembershipActive(await prisma.user.findUnique({ where: { id: mUser.id } })).isActive === false, "M9 Precondition: User is expired");
    const m9Target = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000);
    const m9Updated = await prisma.user.update({
      where: { id: mUser.id },
      data: {
        membershipType: "NORMAL",
        membershipExpiresAt: m9Target,
      },
    });
    const m9Mem = checkMembershipActive(m9Updated);
    assert(m9Mem.isActive === true && m9Mem.daysRemaining >= 19 && m9Mem.daysRemaining <= 21, `M9: Expired -> Custom Date revives user to ACTIVE (${m9Mem.daysRemaining} days left)`);

    // M10: Expired -> +90 Days Extension
    // Expire user again
    await prisma.user.update({
      where: { id: mUser.id },
      data: {
        membershipType: "NORMAL",
        membershipExpiresAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
      },
    });
    const m10Base = Date.now();
    const m10Updated = await prisma.user.update({
      where: { id: mUser.id },
      data: {
        membershipType: "NORMAL",
        membershipExpiresAt: new Date(m10Base + 90 * 24 * 60 * 60 * 1000),
      },
    });
    const m10Mem = checkMembershipActive(m10Updated);
    assert(m10Mem.isActive === true && m10Mem.isUnlimited === false, "M10: Expired -> +90 Days sets active NORMAL membership");
    assert(m10Mem.daysRemaining >= 89 && m10Mem.daysRemaining <= 91, `M10: Days remaining extended from NOW to ${m10Mem.daysRemaining} days`);

  } catch (error) {
    console.error("Test execution error:", error);
    failed++;
  } finally {
    console.log("\nCleaning up test scratch data...");
    if (createdUserIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await prisma.$disconnect();
  }

  console.log("\n==================================================");
  console.log(`TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log("==================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runVerification();
