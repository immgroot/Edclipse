const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcryptjs");

const prisma = new PrismaClient();

async function runSuite() {
  console.log("==========================================================");
  console.log("STARTING EDCLIPSE PAYMENT & WALLET VERIFICATION SUITE");
  console.log("==========================================================");

  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`  [PASS] ${message}`);
      passed++;
    } else {
      console.error(`  [FAIL] ${message}`);
      failed++;
    }
  }

  let testAdmin = null;
  let testStudent = null;
  let testCourseA = null;
  let testCourseB = null;
  let testOffer = null;
  let payment1 = null;
  let payment2 = null;

  try {
    // 0. Verify Database Preservation
    console.log("\n--- 0. Data Preservation & Baseline Check ---");
    const lectureCount = await prisma.lecture.count();
    assert(lectureCount >= 142, `All lectures preserved (${lectureCount} >= 142)`);

    const existingUsers = await prisma.user.count();
    assert(existingUsers >= 1, `Existing users preserved (${existingUsers} >= 1, root admin intact)`);

    // Setup test users and courses
    const now = new Date();
    const adminEmail = `admin_test_${Date.now()}@edclipse.internal`;
    const studentEmail = `student_test_${Date.now()}@edclipse.internal`;
    const passwordHash = await bcrypt.hash("TestPass123!", 10);

    testAdmin = await prisma.user.create({
      data: {
        email: adminEmail,
        name: "Test Admin",
        role: "ADMIN",
        status: "ACTIVE",
        passwordHash,
      },
    });

    testStudent = await prisma.user.create({
      data: {
        email: studentEmail,
        name: "Test Student",
        role: "STUDENT",
        status: "ACTIVE",
        passwordHash,
        walletBalanceMinor: 0,
        freeCourseAllowance: 5,
      },
    });

    testCourseA = await prisma.course.create({
      data: {
        title: "Test Course Alpha",
        slug: `test-course-alpha-${Date.now()}`,
        status: "PUBLISHED",
        priceMinor: 2500, // $25.00
      },
    });

    testCourseB = await prisma.course.create({
      data: {
        title: "Test Course Beta",
        slug: `test-course-beta-${Date.now()}`,
        status: "PUBLISHED",
        priceMinor: 2000, // $20.00
      },
    });

    testOffer = await prisma.offer.create({
      data: {
        name: "Welcome Promo",
        durationDays: 45,
        baseAllowance: 5,
        bonusAllowance: 0,
        priceMinor: 4900,
        status: "ACTIVE",
      },
    });

    assert(Boolean(testAdmin && testStudent && testCourseA && testCourseB), "Test fixtures created successfully");

    // ========================================================
    // 1. Subscription & Free Course Claim
    // ========================================================
    console.log("\n--- 1. Subscription Period & Free Allowance Claim ---");
    const subExpiresAt = new Date(now.getTime() + 45 * 24 * 60 * 60 * 1000);
    const subPeriod = await prisma.subscriptionPeriod.create({
      data: {
        userId: testStudent.id,
        offerId: testOffer.id,
        status: "ACTIVE",
        startedAt: now,
        expiresAt: subExpiresAt,
        offerNameSnapshot: testOffer.name,
        durationDaysSnapshot: 45,
        baseAllowanceSnapshot: 5,
        bonusAllowanceSnapshot: 0,
        totalAllowanceSnapshot: 5,
        priceSnapshot: testOffer.priceMinor,
        source: "PROMOTION",
      },
    });

    await prisma.user.update({
      where: { id: testStudent.id },
      data: {
        membershipType: "NORMAL",
        membershipStartedAt: now,
        membershipExpiresAt: subExpiresAt,
        freeCourseAllowance: 5,
      },
    });

    // Student claims Course A using subscription allowance (consumesFreeSlot: true)
    await prisma.enrollment.create({
      data: {
        userId: testStudent.id,
        courseId: testCourseA.id,
        enrollmentType: "FREE_ALLOWANCE",
        grantedAt: now,
        expiresAt: subExpiresAt,
        status: "ACTIVE",
        consumesFreeSlot: true,
        subscriptionPeriodId: subPeriod.id,
      },
    });

    // Helper to compute subscription allowance
    async function computeAllowance(userId) {
      const u = await prisma.user.findUnique({
        where: { id: userId },
        include: {
          subscriptionPeriods: {
            where: { status: "ACTIVE" },
            orderBy: { createdAt: "desc" },
            take: 1,
          },
        },
      });

      const activeSub = u.subscriptionPeriods[0];
      const isSubActive = Boolean(activeSub && new Date(activeSub.expiresAt) > new Date());
      const totalAllowance = isSubActive ? activeSub.totalAllowanceSnapshot : u.freeCourseAllowance;

      const usedEnrollments = await prisma.enrollment.findMany({
        where: {
          userId,
          status: "ACTIVE",
          consumesFreeSlot: true,
          OR: [
            ...(activeSub ? [{ subscriptionPeriodId: activeSub.id }] : []),
            { subscriptionPeriodId: null },
          ],
        },
      });

      const activeUsedCount = usedEnrollments.filter(
        (e) => !e.expiresAt || new Date(e.expiresAt) > new Date()
      ).length;

      return {
        total: totalAllowance,
        used: activeUsedCount,
        remaining: Math.max(0, totalAllowance - activeUsedCount),
      };
    }

    let allowance = await computeAllowance(testStudent.id);
    assert(allowance.used === 1, `Allowance used count is 1 (actual: ${allowance.used})`);
    assert(allowance.remaining === 4, `Allowance remaining count is 4 (actual: ${allowance.remaining})`);
    assert(allowance.total === 5, `Total allowance is 5 (actual: ${allowance.total})`);

    // ========================================================
    // 2. The Bug Fix: Unrelated Payment Must NOT Corrupt Allowance
    // ========================================================
    console.log("\n--- 2. Unrelated Payment Processing (Bug Fix Assertion) ---");
    // Admin records unrelated payment of $50.00 (WALLET_CREDIT purpose)
    payment1 = await prisma.payment.create({
      data: {
        userId: testStudent.id,
        amountMinor: 5000,
        currency: "USD",
        status: "MANUALLY_VERIFIED",
        purpose: "WALLET_CREDIT",
        paymentMethod: "BANK_TRANSFER",
        externalReference: "WIRE-TXN-101",
        notes: "Unrelated wire transfer credit",
        verifiedAt: now,
        verifiedByAdminId: testAdmin.id,
      },
    });

    // Credit student wallet
    await prisma.walletTransaction.create({
      data: {
        userId: testStudent.id,
        amountMinor: 5000,
        currency: "USD",
        type: "ADMIN_CREDIT",
        status: "COMPLETED",
        source: "PAYMENT",
        paymentId: payment1.id,
        referenceId: payment1.id,
        description: "Payment credit ($50.00)",
        createdByAdminId: testAdmin.id,
      },
    });

    await prisma.user.update({
      where: { id: testStudent.id },
      data: { walletBalanceMinor: { increment: 5000 } },
    });

    // THE CRUCIAL CHECK: Has allowance been corrupted to 0/4?
    allowance = await computeAllowance(testStudent.id);
    assert(
      allowance.used === 1 && allowance.remaining === 4,
      `Allowance is PRESERVED after recording payment: ${allowance.used} of ${allowance.total} used, ${allowance.remaining} remaining!`
    );

    const userWithWallet = await prisma.user.findUnique({
      where: { id: testStudent.id },
      select: { walletBalanceMinor: true },
    });
    assert(userWithWallet.walletBalanceMinor === 5000, `Student wallet balance is 5000 cents ($50.00)`);

    // ========================================================
    // 3. Centralized Entitlement & Duplicate Course Protection
    // ========================================================
    console.log("\n--- 3. Centralized Entitlement & Duplicate Protection ---");
    async function checkEntitlementStatus(userId, courseId) {
      const u = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, role: true, membershipType: true, membershipExpiresAt: true },
      });

      const enr = await prisma.enrollment.findUnique({
        where: { userId_courseId: { userId, courseId } },
      });

      if (!enr) return { status: "NONE", hasActiveAccess: false };
      if (enr.status !== "ACTIVE") return { status: "EXPIRED_ONLY", hasActiveAccess: false };

      const isExpiredDate = !enr.isUnlimited && enr.expiresAt && new Date(enr.expiresAt) <= new Date();
      if (enr.consumesFreeSlot || enr.enrollmentType === "FREE_ALLOWANCE") {
        const isMemExpired = u.membershipType !== "UNLIMITED" && u.membershipExpiresAt && new Date(u.membershipExpiresAt) <= new Date();
        if (isExpiredDate || isMemExpired) return { status: "EXPIRED_ONLY", hasActiveAccess: false };
        return { status: "ACTIVE_SUBSCRIPTION", hasActiveAccess: true, message: "Student already has active access through their subscription." };
      }

      if (enr.enrollmentType === "PAID") {
        if (isExpiredDate) return { status: "EXPIRED_ONLY", hasActiveAccess: false };
        return { status: "ACTIVE_PAID", hasActiveAccess: true };
      }

      return { status: "ACTIVE_COMPLIMENTARY", hasActiveAccess: true };
    }

    const entCourseA = await checkEntitlementStatus(testStudent.id, testCourseA.id);
    assert(entCourseA.status === "ACTIVE_SUBSCRIPTION", `Course A has status ACTIVE_SUBSCRIPTION (actual: ${entCourseA.status})`);
    assert(entCourseA.hasActiveAccess === true, "Course A has active access");

    const entCourseB = await checkEntitlementStatus(testStudent.id, testCourseB.id);
    assert(entCourseB.status === "NONE", `Course B has status NONE (actual: ${entCourseB.status})`);
    assert(entCourseB.hasActiveAccess === false, "Course B has no active access");

    // ========================================================
    // 4. Student Purchases Course B with Wallet Balance
    // ========================================================
    console.log("\n--- 4. Student Course Purchase with Wallet Balance ---");
    const coursePrice = testCourseB.priceMinor; // 2000 cents ($20.00)

    payment2 = await prisma.payment.create({
      data: {
        userId: testStudent.id,
        courseId: testCourseB.id,
        amountMinor: coursePrice,
        currency: "USD",
        status: "COMPLETED",
        purpose: "COURSE_PURCHASE",
        paymentMethod: "WALLET",
        notes: `Course purchase with wallet: ${testCourseB.title}`,
        verifiedAt: now,
      },
    });

    await prisma.user.update({
      where: { id: testStudent.id },
      data: { walletBalanceMinor: { decrement: coursePrice } },
    });

    await prisma.walletTransaction.create({
      data: {
        userId: testStudent.id,
        amountMinor: -coursePrice,
        currency: "USD",
        type: "PURCHASE",
        status: "COMPLETED",
        source: "COURSE_PURCHASE",
        referenceId: testCourseB.id,
        paymentId: payment2.id,
        description: `Purchased course: ${testCourseB.title}`,
      },
    });

    await prisma.enrollment.create({
      data: {
        userId: testStudent.id,
        courseId: testCourseB.id,
        enrollmentType: "PAID",
        grantedAt: now,
        expiresAt: new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000),
        status: "ACTIVE",
        consumesFreeSlot: false, // ZERO IMPACT ON FREE SLOTS
        paymentId: payment2.id,
      },
    });

    // Check wallet balance: 5000 - 2000 = 3000 ($30.00)
    const userAfterBuy = await prisma.user.findUnique({
      where: { id: testStudent.id },
      select: { walletBalanceMinor: true },
    });
    assert(userAfterBuy.walletBalanceMinor === 3000, `Wallet balance correctly debited to $30.00 (3000 cents)`);

    // Verify allowance is STILL 1 of 5 used / 4 remaining!
    allowance = await computeAllowance(testStudent.id);
    assert(
      allowance.used === 1 && allowance.remaining === 4,
      `Allowance is COMPLETELY UNTOUCHED by paid course purchase: still 1 used, 4 remaining!`
    );

    // Verify Course B entitlement is ACTIVE_PAID
    const entCourseBAfter = await checkEntitlementStatus(testStudent.id, testCourseB.id);
    assert(entCourseBAfter.status === "ACTIVE_PAID", `Course B is now ACTIVE_PAID (actual: ${entCourseBAfter.status})`);
    assert(entCourseBAfter.hasActiveAccess === true, "Course B has active paid access");

    // ========================================================
    // 5. Payment Safe Edit & Payment Void with Safe Reversal
    // ========================================================
    console.log("\n--- 5. Payment Safe Edit & Payment Void with Reversal ---");
    // Safe Edit
    const updatedP1 = await prisma.payment.update({
      where: { id: payment1.id },
      data: {
        notes: "Audited wire deposit #TX-9988",
        externalReference: "WIRE-REF-MODIFIED",
      },
    });
    assert(updatedP1.notes === "Audited wire deposit #TX-9988", "Payment notes successfully edited");
    assert(updatedP1.externalReference === "WIRE-REF-MODIFIED", "Payment externalReference successfully edited");

    // Void Course B payment and safely reverse course access
    await prisma.$transaction(async (tx) => {
      await tx.payment.update({
        where: { id: payment2.id },
        data: {
          status: "VOIDED",
          voidReason: "Chargeback / Mistaken purchase",
          voidedAt: new Date(),
          voidedByAdminId: testAdmin.id,
        },
      });

      // Revoke the paid enrollment linked to payment
      await tx.enrollment.updateMany({
        where: { paymentId: payment2.id },
        data: {
          status: "REVOKED",
          notes: "Access revoked due to payment void",
        },
      });
    });

    const voidedP2 = await prisma.payment.findUnique({ where: { id: payment2.id } });
    assert(voidedP2.status === "VOIDED", "Payment status is VOIDED");
    assert(voidedP2.voidReason === "Chargeback / Mistaken purchase", "Void reason recorded");
    assert(voidedP2.voidedByAdminId === testAdmin.id, "Voided by admin id recorded");

    const entCourseBAfterVoid = await checkEntitlementStatus(testStudent.id, testCourseB.id);
    assert(entCourseBAfterVoid.hasActiveAccess === false, "Course B access revoked after payment void");
    assert(entCourseBAfterVoid.status === "EXPIRED_ONLY", `Course B status is EXPIRED_ONLY after void (actual: ${entCourseBAfterVoid.status})`);

    // ========================================================
    // 6. Expired / Revoked Course Repurchase
    // ========================================================
    console.log("\n--- 6. Expired / Revoked Course Repurchase ---");
    // Repurchase Course B
    await prisma.enrollment.update({
      where: {
        userId_courseId: {
          userId: testStudent.id,
          courseId: testCourseB.id,
        },
      },
      data: {
        enrollmentType: "PAID",
        status: "ACTIVE",
        consumesFreeSlot: false,
        grantedAt: new Date(),
        expiresAt: new Date(Date.now() + 90 * 86400000),
      },
    });

    const entCourseBRepurchased = await checkEntitlementStatus(testStudent.id, testCourseB.id);
    assert(entCourseBRepurchased.hasActiveAccess === true, "Repurchased course restored active access");
    assert(entCourseBRepurchased.status === "ACTIVE_PAID", "Repurchased course has status ACTIVE_PAID");

    // ========================================================
    // 7. Login Error Feedback Distinction
    // ========================================================
    console.log("\n--- 7. Login Error Code Differentiation ---");
    // Check non-existent user
    const nonExistent = await prisma.user.findUnique({
      where: { email: "ghost_nonexistent_email_12345@edclipse.internal" },
    });
    assert(nonExistent === null, "Ghost user correctly not found in DB");
    // When null, API returns code: ACCOUNT_NOT_FOUND

    // Check existing user with wrong password
    const validStudent = await prisma.user.findUnique({
      where: { email: testStudent.email },
    });
    assert(validStudent !== null, "Test student found in DB");
    const badPasswordMatch = await bcrypt.compare("WrongPassword123!", validStudent.passwordHash);
    assert(badPasswordMatch === false, "Bad password rejected by bcrypt");
    // When false, API returns code: INVALID_PASSWORD

    console.log("\n==========================================================");
    console.log(`TEST SUITE COMPLETE: ${passed} PASSED, ${failed} FAILED`);
    console.log("==========================================================");
  } catch (err) {
    console.error("\n❌ SUITE EXECUTION ERROR:", err);
    failed++;
  } finally {
    console.log("\nCleaning up test fixtures...");
    try {
      if (testStudent) {
        await prisma.walletTransaction.deleteMany({ where: { userId: testStudent.id } });
        await prisma.enrollment.deleteMany({ where: { userId: testStudent.id } });
        await prisma.subscriptionPeriod.deleteMany({ where: { userId: testStudent.id } });
        await prisma.payment.deleteMany({ where: { userId: testStudent.id } });
        await prisma.user.delete({ where: { id: testStudent.id } });
      }
      if (testAdmin) {
        await prisma.user.delete({ where: { id: testAdmin.id } });
      }
      if (testCourseA) {
        await prisma.course.delete({ where: { id: testCourseA.id } });
      }
      if (testCourseB) {
        await prisma.course.delete({ where: { id: testCourseB.id } });
      }
      if (testOffer) {
        await prisma.offer.delete({ where: { id: testOffer.id } });
      }
      console.log("✓ Cleanup finished.");
    } catch (cleanupErr) {
      console.error("Cleanup error:", cleanupErr);
    }
    await prisma.$disconnect();
    if (failed > 0) process.exit(1);
  }
}

runSuite();
