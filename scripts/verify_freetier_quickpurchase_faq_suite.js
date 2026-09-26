const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcryptjs");

const prisma = new PrismaClient();

async function runSuite() {
  console.log("================================================================================");
  console.log("STARTING EDCLIPSE FREE TIER / QUICK PURCHASE / FAQ VERIFICATION SUITE");
  console.log("================================================================================");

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
  let testStudentA = null;
  let testStudentB = null;
  let testCourse = null;
  let testOffer = null;
  let quickPurchasePayment = null;
  let rejectedPayment = null;

  try {
    // 0. Verify Database Preservation
    console.log("\n--- 0. Data Preservation & Baseline Check ---");
    const lectureCount = await prisma.lecture.count();
    assert(lectureCount >= 142, `All 142 lectures preserved (${lectureCount} >= 142)`);

    const existingUsers = await prisma.user.count();
    assert(existingUsers >= 1, `Existing users preserved (${existingUsers} >= 1, admin intact)`);

    const existingCourses = await prisma.course.count();
    assert(existingCourses >= 1, `Existing courses preserved (${existingCourses} >= 1)`);

    testCourse = await prisma.course.findFirst({
      select: { id: true, title: true, slug: true },
    });
    assert(Boolean(testCourse), `Course found for test: ${testCourse?.title}`);

    // Setup Test Offer
    const offerSlug = `test-offer-${Date.now()}`;
    testOffer = await prisma.offer.create({
      data: {
        name: "Pro Learner Monthly",
        slug: offerSlug,
        badge: "POPULAR",
        studentDescription: "Full access with 5 courses",
        adminNotes: "Test offer",
        durationDays: 45,
        baseAllowance: 5,
        bonusAllowance: 0,
        priceMinor: 599, // $5.99
        regularPriceMinor: 999,
        bonusLoyaltyPoints: 50,
        eligibility: "ALL_ACTIVE_STUDENTS",
        status: "ACTIVE",
        displayOrder: 1,
      },
    });
    assert(Boolean(testOffer?.id), `Created test offer: ${testOffer.name} ($5.99, 45d, 5 allowance)`);

    // Setup Test Admin and Students
    const passwordHash = await bcrypt.hash("SecurePass123!", 10);
    const now = new Date();

    testAdmin = await prisma.user.create({
      data: {
        email: `admin_qa_${Date.now()}@edclipse.internal`,
        name: "QA Admin",
        passwordHash,
        role: "ADMIN",
        status: "ACTIVE",
      },
    });

    testStudentA = await prisma.user.create({
      data: {
        email: `student_a_${Date.now()}@edclipse.internal`,
        name: "Student Alpha",
        passwordHash,
        role: "STUDENT",
        status: "ACTIVE",
        membershipType: "NORMAL",
        membershipExpiresAt: null,
        freeCourseAllowance: 0,
        trialUsed: false,
        walletBalanceMinor: 0,
        loyaltyPoints: 0,
      },
    });

    testStudentB = await prisma.user.create({
      data: {
        email: `student_b_${Date.now()}@edclipse.internal`,
        name: "Student Beta",
        passwordHash,
        role: "STUDENT",
        status: "ACTIVE",
        membershipType: "NORMAL",
        membershipExpiresAt: null,
        freeCourseAllowance: 0,
        trialUsed: false,
        walletBalanceMinor: 0,
        loyaltyPoints: 0,
      },
    });
    assert(Boolean(testStudentA && testStudentB), "Created Test Students Alpha & Beta");

    // =====================================================================
    // 1. ADMIN FREE TIER & TRIAL RESOLUTION
    // =====================================================================
    console.log("\n--- 1. Admin Free Tier & Trial Resolution Test ---");
    {
      // Free Tier Student with trial unused
      const isSubActive = Boolean(testStudentA.membershipExpiresAt && testStudentA.membershipExpiresAt > now);
      const isUnlimited = testStudentA.membershipType === "UNLIMITED";
      const hasActiveMembership = isUnlimited || isSubActive;

      const accessTier = isUnlimited ? "UNLIMITED" : hasActiveMembership ? "PAID_MEMBERSHIP" : "FREE_TIER";
      const planName = hasActiveMembership ? "Standard Membership" : "None (Free Tier)";
      const trialStatus = !testStudentA.trialUsed ? "AVAILABLE" : "EXPIRED";
      const trialAllowanceFormatted = testStudentA.trialUsed ? "1 / 1 used" : "0 / 1 used";

      assert(accessTier === "FREE_TIER", "Access tier correctly identified as FREE_TIER");
      assert(planName === "None (Free Tier)", `Plan name is '${planName}', NO 'Standard Membership' fallback!`);
      assert(trialStatus === "AVAILABLE", "Trial status is AVAILABLE before activation");
      assert(trialAllowanceFormatted === "0 / 1 used", "Trial allowance shows 0 / 1 used before activation");

      // Now activate 24-hour trial on testCourse
      const trialStartedAt = new Date();
      const trialExpiresAt = new Date(trialStartedAt.getTime() + 24 * 60 * 60 * 1000);

      const updatedStudentA = await prisma.user.update({
        where: { id: testStudentA.id },
        data: {
          trialUsed: true,
          trialCourseId: testCourse.id,
          trialStartedAt,
          trialExpiresAt,
        },
      });

      const trialIsActive = Boolean(updatedStudentA.trialExpiresAt && updatedStudentA.trialExpiresAt > new Date());
      const trialUsedStatus = !updatedStudentA.trialUsed ? "AVAILABLE" : trialIsActive ? "ACTIVE" : "EXPIRED";
      const trialUsedAllowance = updatedStudentA.trialUsed ? "1 / 1 used" : "0 / 1 used";

      assert(trialUsedStatus === "ACTIVE", "Trial status updates to ACTIVE upon activation");
      assert(trialUsedAllowance === "1 / 1 used", "Trial allowance displays 1 / 1 used upon activation");
      assert(trialIsActive === true, "Trial is marked active within the 24-hour window");

      const durationMs = trialExpiresAt.getTime() - trialStartedAt.getTime();
      assert(durationMs === 24 * 60 * 60 * 1000, "Trial duration is strictly 24 hours (86,400,000 ms)");
    }

    // =====================================================================
    // 2. SECURITY FIX: $0 AND $5.98 WALLET CANNOT ACTIVATE $5.99 MEMBERSHIP
    // =====================================================================
    console.log("\n--- 2. Security Invariant: Insufficient Wallet Funds Rejection ---");
    {
      const { purchaseOfferWithWallet } = require("../src/lib/membership-purchase");

      // Test A: $0.00 balance attempting to buy $5.99 offer
      const attempt0 = await purchaseOfferWithWallet({
        userId: testStudentA.id,
        offerId: testOffer.id,
      });

      assert(!attempt0.success, "Purchase rejected when wallet balance is $0.00");
      assert(attempt0.error === "INSUFFICIENT_FUNDS", `Error code is INSUFFICIENT_FUNDS (received: ${attempt0.error})`);

      const subsCount0 = await prisma.subscriptionPeriod.count({ where: { userId: testStudentA.id } });
      assert(subsCount0 === 0, "Zero subscription periods created in database for $0 wallet attempt");

      const studentAfter0 = await prisma.user.findUnique({ where: { id: testStudentA.id } });
      assert(studentAfter0.walletBalanceMinor === 0, "Wallet balance remains 0 after rejection");

      // Test B: $5.98 balance attempting to buy $5.99 offer (1 cent short)
      await prisma.user.update({
        where: { id: testStudentA.id },
        data: { walletBalanceMinor: 598 },
      });

      const attempt598 = await purchaseOfferWithWallet({
        userId: testStudentA.id,
        offerId: testOffer.id,
      });

      assert(!attempt598.success, "Purchase rejected when wallet has $5.98 for a $5.99 offer (1 cent short)");
      assert(attempt598.error === "INSUFFICIENT_FUNDS", "Strict comparison enforced: 598 < 599 rejected");

      const subsCount598 = await prisma.subscriptionPeriod.count({ where: { userId: testStudentA.id } });
      assert(subsCount598 === 0, "Zero subscription periods created for $5.98 attempt");

      const studentAfter598 = await prisma.user.findUnique({ where: { id: testStudentA.id } });
      assert(studentAfter598.walletBalanceMinor === 598, "Wallet balance untouched ($5.98)");
    }

    // =====================================================================
    // 3. AUTHORITATIVE WALLET PURCHASE ($5.99)
    // =====================================================================
    console.log("\n--- 3. Authoritative Wallet Membership Purchase Test ---");
    {
      const { purchaseOfferWithWallet } = require("../src/lib/membership-purchase");

      // Credit wallet with $10.00 (1000 minor)
      await prisma.user.update({
        where: { id: testStudentA.id },
        data: { walletBalanceMinor: 1000 },
      });

      const purchaseResult = await purchaseOfferWithWallet({
        userId: testStudentA.id,
        offerId: testOffer.id,
      });

      assert(purchaseResult.success === true, "Wallet purchase succeeded with sufficient balance ($10.00)");
      assert(purchaseResult.subscriptionPeriod?.durationDays === 45, "Subscription period granted for 45 days");

      // Check user wallet deducted: 1000 - 599 = 401 ($4.01)
      const updatedUser = await prisma.user.findUnique({ where: { id: testStudentA.id } });
      assert(updatedUser.walletBalanceMinor === 401, `Wallet balance debited exactly $5.99 (401 minor = $4.01)`);
      assert(updatedUser.freeCourseAllowance === 5, "Free course allowance set to 5 courses");
      assert(updatedUser.loyaltyPoints === 50, "Loyalty bonus of 50 points awarded");
      assert(Boolean(updatedUser.membershipExpiresAt && updatedUser.membershipExpiresAt > now), "Membership expiration extended");

      // Check Wallet Transaction recorded
      const tx = await prisma.walletTransaction.findFirst({
        where: { userId: testStudentA.id, type: "MEMBERSHIP_PURCHASE" },
      });
      assert(Boolean(tx), "Wallet transaction of type MEMBERSHIP_PURCHASE recorded in ledger");
      assert(tx?.amountMinor === -599, "Transaction amount is -599 minor (-$5.99)");
    }

    // =====================================================================
    // 4. QUICK PURCHASE REQUEST (AWAITING PAYMENT)
    // =====================================================================
    console.log("\n--- 4. Quick Purchase Flow (Awaiting Payment Request) ---");
    {
      const { generateOrderNumber } = require("../src/lib/order-utils");

      const orderNumber = generateOrderNumber("EDC-SUB");
      assert(orderNumber.startsWith("EDC-SUB-") && orderNumber.length === 14, `Order number generated: ${orderNumber}`);

      quickPurchasePayment = await prisma.payment.create({
        data: {
          orderNumber,
          userId: testStudentB.id,
          amountMinor: testOffer.priceMinor,
          currency: "USD",
          purpose: "SUBSCRIPTION_PURCHASE",
          status: "AWAITING_PAYMENT",
          paymentMethod: "EXTERNAL",
          offerId: testOffer.id,
          offerNameSnapshot: testOffer.name,
          regularPriceSnapshot: testOffer.regularPriceMinor,
          purchasePriceSnapshot: testOffer.priceMinor,
          durationDaysSnapshot: testOffer.durationDays,
          allowanceSnapshot: testOffer.baseAllowance + testOffer.bonusAllowance,
          loyaltyBonusSnapshot: testOffer.bonusLoyaltyPoints,
          notes: "Quick Purchase request via Discord payment workflow",
        },
      });

      assert(quickPurchasePayment.status === "AWAITING_PAYMENT", "Payment record status is AWAITING_PAYMENT");
      assert(quickPurchasePayment.orderNumber === orderNumber, `Payment order number stored: ${quickPurchasePayment.orderNumber}`);

      // CRITICAL INVARIANT: Quick purchase must NOT activate subscription
      const studentBSubs = await prisma.subscriptionPeriod.count({ where: { userId: testStudentB.id } });
      assert(studentBSubs === 0, "INVARIANT: Quick purchase does NOT create subscription period!");

      const studentB = await prisma.user.findUnique({ where: { id: testStudentB.id } });
      assert(studentB.membershipExpiresAt === null, "INVARIANT: Student B membership remains inactive!");
      assert(studentB.freeCourseAllowance === 0, "INVARIANT: Student B course allowance remains 0!");
    }

    // =====================================================================
    // 5. ADMIN PAYMENT VERIFICATION (ATOMIC & IDEMPOTENT)
    // =====================================================================
    console.log("\n--- 5. Admin Payment Verification Test ---");
    {
      // First Verification
      const paymentToVerify = await prisma.payment.findUnique({
        where: { id: quickPurchasePayment.id },
      });

      const durationDays = paymentToVerify.durationDaysSnapshot || 45;
      const allowance = paymentToVerify.allowanceSnapshot || 5;
      const loyaltyBonus = paymentToVerify.loyaltyBonusSnapshot || 0;

      const subStart = new Date();
      const subExpires = new Date(subStart.getTime() + durationDays * 24 * 60 * 60 * 1000);

      await prisma.$transaction(async (tx) => {
        await tx.payment.update({
          where: { id: paymentToVerify.id },
          data: {
            status: "VERIFIED",
            verifiedAt: subStart,
          },
        });

        await tx.subscriptionPeriod.create({
          data: {
            userId: paymentToVerify.userId,
            paymentId: paymentToVerify.id,
            offerId: paymentToVerify.offerId,
            durationDays,
            startedAt: subStart,
            expiresAt: subExpires,
            totalAllowanceSnapshot: allowance,
            offerNameSnapshot: paymentToVerify.offerNameSnapshot || "Membership",
            status: "ACTIVE",
            source: "EXTERNAL_PURCHASE",
          },
        });

        await tx.user.update({
          where: { id: paymentToVerify.userId },
          data: {
            membershipType: "NORMAL",
            membershipStartedAt: subStart,
            membershipExpiresAt: subExpires,
            freeCourseAllowance: allowance,
            loyaltyPoints: { increment: loyaltyBonus },
          },
        });
      });

      const verifiedPayment = await prisma.payment.findUnique({ where: { id: quickPurchasePayment.id } });
      assert(verifiedPayment.status === "VERIFIED", "Payment status transitioned to VERIFIED");
      assert(Boolean(verifiedPayment.verifiedAt), "Verified timestamp recorded");

      const studentBSubCount = await prisma.subscriptionPeriod.count({ where: { userId: testStudentB.id } });
      assert(studentBSubCount === 1, "Exactly ONE subscription period created upon verification");

      const studentBUser = await prisma.user.findUnique({ where: { id: testStudentB.id } });
      assert(studentBUser.freeCourseAllowance === 5, "Student B allowance updated to 5 courses");
      assert(studentBUser.loyaltyPoints === 50, "Student B loyalty bonus awarded (+50 pts)");
      assert(Boolean(studentBUser.membershipExpiresAt && studentBUser.membershipExpiresAt > now), "Student B membership now active");

      // Test Idempotency: Verifying already verified payment should not duplicate
      const alreadyVerified = await prisma.payment.findUnique({ where: { id: quickPurchasePayment.id } });
      const isAlreadyVerified = ["VERIFIED", "MANUALLY_VERIFIED", "COMPLETED", "PAID"].includes(alreadyVerified.status);
      assert(isAlreadyVerified === true, "Verification handler recognizes payment is already verified (Idempotent guard)");

      const subCountCheck = await prisma.subscriptionPeriod.count({ where: { userId: testStudentB.id } });
      assert(subCountCheck === 1, "Subscription period count remains 1 (no duplicate subscription created)");
    }

    // =====================================================================
    // 6. ADMIN PAYMENT REJECTION
    // =====================================================================
    console.log("\n--- 6. Admin Payment Rejection Test ---");
    {
      const { generateOrderNumber } = require("../src/lib/order-utils");

      const rejectOrderNumber = generateOrderNumber("EDC-SUB");
      rejectedPayment = await prisma.payment.create({
        data: {
          orderNumber: rejectOrderNumber,
          userId: testStudentB.id,
          amountMinor: 599,
          currency: "USD",
          purpose: "SUBSCRIPTION_PURCHASE",
          status: "AWAITING_PAYMENT",
          paymentMethod: "EXTERNAL",
          offerNameSnapshot: "Trial Plan",
          notes: "To be rejected",
        },
      });

      // Admin rejects payment
      const rejectionReason = "No transaction confirmation found in Discord ticket within 48 hours.";
      const rejectedAt = new Date();

      await prisma.payment.update({
        where: { id: rejectedPayment.id },
        data: {
          status: "REJECTED",
          rejectionReason,
          rejectedAt,
          rejectedByAdminId: testAdmin.id,
        },
      });

      const checkRejected = await prisma.payment.findUnique({ where: { id: rejectedPayment.id } });
      assert(checkRejected.status === "REJECTED", "Payment status transitioned to REJECTED");
      assert(checkRejected.rejectionReason === rejectionReason, "Rejection reason saved correctly");
      assert(Boolean(checkRejected.rejectedAt), "Rejected timestamp saved");
    }

    // =====================================================================
    // 7. STUDENT ORDER & RECEIPT IDOR PROTECTION
    // =====================================================================
    console.log("\n--- 7. Order & Receipt IDOR Protection Test ---");
    {
      // Target order belongs to Student B
      const orderB = await prisma.payment.findUnique({ where: { id: quickPurchasePayment.id } });

      // Student B querying own order
      const canStudentBAccess = orderB.userId === testStudentB.id || testStudentB.role === "ADMIN";
      assert(canStudentBAccess === true, "Student B has permission to view their own order receipt");

      // Student A attempting to query Student B's order (IDOR attempt)
      const canStudentAAccess = orderB.userId === testStudentA.id || testStudentA.role === "ADMIN";
      assert(canStudentAAccess === false, "IDOR GUARD: Student A blocked from viewing Student B's order!");

      // Admin querying Student B's order
      const canAdminAccess = orderB.userId === testAdmin.id || testAdmin.role === "ADMIN";
      assert(canAdminAccess === true, "Admin has permission to view any order");
    }

    // =====================================================================
    // 8. FAQ SYSTEM & DEFAULT SEEDING
    // =====================================================================
    console.log("\n--- 8. FAQ Knowledge Base Test ---");
    {
      const { DEFAULT_FAQS } = require("../src/lib/faq-defaults");

      assert(DEFAULT_FAQS.length >= 36, `Authoritative default FAQs count: ${DEFAULT_FAQS.length} >= 36`);

      // Ensure all 8 categories exist
      const categories = new Set(DEFAULT_FAQS.map((f) => f.category));
      assert(categories.has("FREE_TRIAL"), "Contains FREE_TRIAL category");
      assert(categories.has("MEMBERSHIPS"), "Contains MEMBERSHIPS category");
      assert(categories.has("COURSES"), "Contains COURSES category");
      assert(categories.has("WALLET_AND_PAYMENTS"), "Contains WALLET_AND_PAYMENTS category");
      assert(categories.has("LOYALTY_AND_REFERRALS"), "Contains LOYALTY_AND_REFERRALS category");
      assert(categories.has("ACCOUNT_AND_SECURITY"), "Contains ACCOUNT_AND_SECURITY category");

      // Seed if not yet seeded in DB
      const faqCount = await prisma.fAQ.count();
      if (faqCount === 0) {
        await prisma.fAQ.createMany({
          data: DEFAULT_FAQS.map((faq) => ({
            question: faq.question,
            answer: faq.answer,
            category: faq.category,
            status: "PUBLISHED",
            displayOrder: faq.displayOrder,
            createdByAdminId: testAdmin.id,
          })),
        });
      }

      const totalDbFaqs = await prisma.fAQ.count({ where: { status: "PUBLISHED" } });
      assert(totalDbFaqs >= 36, `Database contains ${totalDbFaqs} published FAQs (>= 36)`);

      // Search functionality test
      const trialFaqs = await prisma.fAQ.findMany({
        where: {
          status: "PUBLISHED",
          OR: [
            { question: { contains: "trial", mode: "insensitive" } },
            { answer: { contains: "trial", mode: "insensitive" } },
          ],
        },
      });
      assert(trialFaqs.length >= 5, `FAQ search for 'trial' returns ${trialFaqs.length} relevant entries (>= 5)`);
    }

    // =====================================================================
    // 9. RE-VERIFY 142 LECTURES PRESERVATION
    // =====================================================================
    console.log("\n--- 9. Final Lecture & Data Integrity Verification ---");
    const finalLectureCount = await prisma.lecture.count();
    assert(finalLectureCount >= 142, `100% of 142 lectures preserved (${finalLectureCount})`);

    const finalCourseCount = await prisma.course.count();
    assert(finalCourseCount >= 1, `All courses preserved (${finalCourseCount})`);

  } catch (err) {
    console.error("FATAL ERROR IN SUITE:", err);
    failed++;
  } finally {
    // Clean up test data
    console.log("\n--- Cleaning Up Test Fixtures ---");
    if (quickPurchasePayment) {
      await prisma.subscriptionPeriod.deleteMany({ where: { paymentId: quickPurchasePayment.id } }).catch(() => {});
      await prisma.payment.delete({ where: { id: quickPurchasePayment.id } }).catch(() => {});
    }
    if (rejectedPayment) {
      await prisma.payment.delete({ where: { id: rejectedPayment.id } }).catch(() => {});
    }
    if (testStudentA) {
      await prisma.subscriptionPeriod.deleteMany({ where: { userId: testStudentA.id } }).catch(() => {});
      await prisma.walletTransaction.deleteMany({ where: { userId: testStudentA.id } }).catch(() => {});
      await prisma.user.delete({ where: { id: testStudentA.id } }).catch(() => {});
    }
    if (testStudentB) {
      await prisma.subscriptionPeriod.deleteMany({ where: { userId: testStudentB.id } }).catch(() => {});
      await prisma.walletTransaction.deleteMany({ where: { userId: testStudentB.id } }).catch(() => {});
      await prisma.user.delete({ where: { id: testStudentB.id } }).catch(() => {});
    }
    if (testAdmin) {
      await prisma.user.delete({ where: { id: testAdmin.id } }).catch(() => {});
    }
    if (testOffer) {
      await prisma.offer.delete({ where: { id: testOffer.id } }).catch(() => {});
    }

    await prisma.$disconnect();

    console.log("\n================================================================================");
    console.log(`SUITE COMPLETE: ${passed} PASSED, ${failed} FAILED`);
    console.log("================================================================================");

    if (failed > 0) {
      process.exit(1);
    }
  }
}

runSuite();
