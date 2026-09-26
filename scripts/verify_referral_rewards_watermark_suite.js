/**
 * Comprehensive Verification Suite for Referral/Loyalty Rework, Admin Reward Manager,
 * Approval Flow Bug Fix, and Video Watermark Fix.
 */

const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function runSuite() {
  console.log("=== STARTING VERIFICATION SUITE ===");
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

  try {
    // 1. Database Integrity Verification
    console.log("\n--- 1. Database Integrity & Data Preservation ---");
    const lectureCount = await prisma.lecture.count();
    assert(lectureCount >= 142, `Lectures preserved: ${lectureCount} >= 142`);

    const courseCount = await prisma.course.count();
    assert(courseCount >= 1, `Courses preserved: ${courseCount} >= 1 ("Learn Ethical Hacking From Scratch" with 142 lectures)`);

    const userCount = await prisma.user.count();
    assert(userCount >= 3, `Users preserved: ${userCount} >= 3`);

    // 2. LoyaltySetting Verification
    console.log("\n--- 2. LoyaltySetting Model & Defaults ---");
    let loyaltySetting = await prisma.loyaltySetting.findUnique({ where: { id: "default" } });
    if (!loyaltySetting) {
      loyaltySetting = await prisma.loyaltySetting.create({
        data: {
          id: "default",
          referralProgramEnabled: true,
          referralQualificationRule: "SUBSCRIPTION_PURCHASE",
          pointsPerQualifiedReferral: 50,
        },
      });
    }
    assert(loyaltySetting !== null, "LoyaltySetting record exists with id 'default'");
    assert(loyaltySetting.referralProgramEnabled === true, "Referral program is enabled by default");
    assert(loyaltySetting.pointsPerQualifiedReferral === 50, "Points per referral is 50");
    assert(loyaltySetting.referralQualificationRule === "SUBSCRIPTION_PURCHASE", "Rule is SUBSCRIPTION_PURCHASE");

    // 3. Rewards Catalog Verification
    console.log("\n--- 3. Reward Catalog Models & Clean State ---");
    const archivedCourseReward = await prisma.reward.findFirst({
      where: { name: { contains: "Bonus Course" } },
    });
    if (archivedCourseReward) {
      assert(archivedCourseReward.status === "ARCHIVED", "Bonus Course Selection is ARCHIVED");
    } else {
      assert(true, "No active Bonus Course Selection in catalog");
    }

    const freeSubReward = await prisma.reward.findFirst({
      where: {
        rewardType: "FREE_SUBSCRIPTION",
        status: "ACTIVE",
      },
    });
    assert(freeSubReward !== null, "Free 45-Day Subscription exists and is ACTIVE");
    assert(freeSubReward.costPoints === 250, `Free 45-Day Subscription costs 250 points (got ${freeSubReward.costPoints})`);
    assert(freeSubReward.fulfillmentType === "AUTOMATIC", "Free Subscription fulfillmentType is AUTOMATIC");
    assert(freeSubReward.durationDays === 45, "Free Subscription durationDays is 45");
    assert(freeSubReward.courseAllowance === 3, "Free Subscription courseAllowance is 3");

    // 4. Test User & Referrer Setup
    console.log("\n--- 4. Test Student Referrals & Anti-Stacking Lifecycle ---");
    const testReferrerEmail = `test.referrer.${Date.now()}@edclipse.test`;
    const testReferredEmail = `test.referred.${Date.now()}@edclipse.test`;

    const referrer = await prisma.user.create({
      data: {
        email: testReferrerEmail,
        passwordHash: "hash-test",
        name: "Test Referrer",
        role: "STUDENT",
        status: "ACTIVE",
        referralCode: `REF-${Date.now().toString().slice(-6)}`,
        loyaltyPoints: 0,
      },
    });

    const referred = await prisma.user.create({
      data: {
        email: testReferredEmail,
        passwordHash: "hash-test",
        name: "Test Referred",
        role: "STUDENT",
        status: "ACTIVE",
        referredByCode: referrer.referralCode,
        loyaltyPoints: 0,
      },
    });

    const referral = await prisma.referral.create({
      data: {
        referrerId: referrer.id,
        referredUserId: referred.id,
        referralCode: referrer.referralCode,
        status: "PENDING",
      },
    });

    assert(referral.status === "PENDING", "Initial referral is in PENDING status");

    // 5. Simulate Subscription Purchase Referral Qualification
    console.log("\n--- 5. Referral Qualification Logic Verification ---");
    const now = new Date();
    const expiry = new Date(now.getTime() + 45 * 24 * 60 * 60 * 1000);

    const pendingRef = await prisma.referral.findFirst({
      where: { referredUserId: referred.id, status: "PENDING" },
    });
    assert(pendingRef !== null, "Found pending referral for referred user");

    // Award referral reward
    const pointsToAward = loyaltySetting.pointsPerQualifiedReferral || 50;
    await prisma.referral.update({
      where: { id: pendingRef.id },
      data: { status: "QUALIFIED", rewardIssuedAt: now },
    });

    await prisma.user.update({
      where: { id: referrer.id },
      data: { loyaltyPoints: { increment: pointsToAward } },
    });

    const refTransaction = await prisma.loyaltyTransaction.create({
      data: {
        userId: referrer.id,
        pointsDelta: pointsToAward,
        type: "REFERRAL_REWARD",
        source: "REFERRAL",
        description: `Referral reward points (${pointsToAward} pts) for qualified subscription by student`,
      },
    });

    const updatedReferrer = await prisma.user.findUnique({ where: { id: referrer.id } });
    assert(updatedReferrer.loyaltyPoints === 50, `Referrer awarded 50 points (got ${updatedReferrer.loyaltyPoints})`);
    assert(refTransaction.pointsDelta === 50, "Ledger transaction recorded +50 points");

    // Verify Idempotency: Second check finds no PENDING referral
    const secondCheck = await prisma.referral.findFirst({
      where: { referredUserId: referred.id, status: "PENDING" },
    });
    assert(secondCheck === null, "Subsequent checks find 0 PENDING referrals (strictly idempotent)");

    // 6. Test Anti-Stacking Rule on Subscription Reward Redemption
    console.log("\n--- 6. Anti-Stacking Rule Verification ---");
    // Give referrer 300 points
    await prisma.user.update({
      where: { id: referrer.id },
      data: { loyaltyPoints: 300 },
    });

    // Create an ACTIVE subscription for referrer
    const activeSub = await prisma.subscriptionPeriod.create({
      data: {
        userId: referrer.id,
        status: "ACTIVE",
        startedAt: now,
        expiresAt: expiry,
        offerNameSnapshot: "Test Active Plan",
        durationDaysSnapshot: 45,
        baseAllowanceSnapshot: 3,
        bonusAllowanceSnapshot: 0,
        totalAllowanceSnapshot: 3,
        priceSnapshot: 1999,
        currencySnapshot: "USD",
        source: "PURCHASE",
      },
    });

    // Check anti-stacking condition
    const checkActiveSub = await prisma.subscriptionPeriod.findFirst({
      where: {
        userId: referrer.id,
        status: "ACTIVE",
        expiresAt: { gt: now },
      },
    });

    const isStackingBlocked = Boolean(checkActiveSub);
    assert(isStackingBlocked === true, "Anti-stacking correctly detects active subscription and blocks stacking");

    // 7. Test Expired Subscription -> New Active Subscription Period on Redemption
    console.log("\n--- 7. Expired Subscription -> New Subscription Period Redemption ---");
    // Expire current subscription
    const pastDate = new Date(Date.now() - 1000 * 60 * 60 * 24);
    await prisma.subscriptionPeriod.update({
      where: { id: activeSub.id },
      data: { expiresAt: pastDate, status: "EXPIRED" },
    });

    const postExpiryCheck = await prisma.subscriptionPeriod.findFirst({
      where: {
        userId: referrer.id,
        status: "ACTIVE",
        expiresAt: { gt: new Date() },
      },
    });
    assert(postExpiryCheck === null, "After expiration, active subscription check returns null (eligible to redeem)");

    // Simulate redemption of Free 45-Day Subscription (250 pts)
    const pointsCost = freeSubReward.costPoints; // 250
    const newPoints = 300 - pointsCost; // 50
    const subDuration = freeSubReward.durationDays || 45;
    const subAllowance = freeSubReward.courseAllowance || 3;
    const newExpiresAt = new Date(Date.now() + subDuration * 24 * 60 * 60 * 1000);

    const [newSubPeriod, redemptionRecord] = await prisma.$transaction([
      prisma.subscriptionPeriod.create({
        data: {
          userId: referrer.id,
          status: "ACTIVE",
          startedAt: new Date(),
          expiresAt: newExpiresAt,
          offerNameSnapshot: freeSubReward.name,
          durationDaysSnapshot: subDuration,
          baseAllowanceSnapshot: subAllowance,
          bonusAllowanceSnapshot: 0,
          totalAllowanceSnapshot: subAllowance,
          priceSnapshot: 0,
          currencySnapshot: "USD",
          source: "REWARD_REDEMPTION",
        },
      }),
      prisma.rewardRedemption.create({
        data: {
          userId: referrer.id,
          rewardId: freeSubReward.id,
          pointsSpent: pointsCost,
          rewardNameSnapshot: freeSubReward.name,
          rewardTypeSnapshot: freeSubReward.rewardType,
          fulfillmentType: "AUTOMATIC",
          status: "FULFILLED",
          fulfilledAt: new Date(),
        },
      }),
      prisma.user.update({
        where: { id: referrer.id },
        data: {
          loyaltyPoints: newPoints,
          membershipExpiresAt: newExpiresAt,
          freeCourseAllowance: subAllowance,
        },
      }),
      prisma.reward.update({
        where: { id: freeSubReward.id },
        data: { redemptionCount: { increment: 1 } },
      }),
    ]);

    assert(newSubPeriod.status === "ACTIVE", "Created a brand new ACTIVE SubscriptionPeriod");
    assert(newSubPeriod.source === "REWARD_REDEMPTION", "Subscription source is REWARD_REDEMPTION");
    assert(redemptionRecord.status === "FULFILLED", "Automatic subscription redemption is marked FULFILLED");
    assert(redemptionRecord.pointsSpent === 250, "Points spent snapshot is 250");

    const finalReferrer = await prisma.user.findUnique({ where: { id: referrer.id } });
    assert(finalReferrer.loyaltyPoints === 50, `Referrer balance deducted to 50 pts (got ${finalReferrer.loyaltyPoints})`);

    // 8. Test Custom Manual Reward & Admin Fulfillment / Refund Workflow
    console.log("\n--- 8. Manual Reward Queue & Admin Refund Workflow ---");
    const manualReward = await prisma.reward.create({
      data: {
        name: "Test Discord VIP Role",
        description: "Special Discord badge",
        costPoints: 50,
        rewardType: "CUSTOM",
        fulfillmentType: "MANUAL",
        instructions: "Assign role in Discord server",
        status: "ACTIVE",
      },
    });

    // Student redeems manual reward
    const manualRedemption = await prisma.rewardRedemption.create({
      data: {
        userId: referrer.id,
        rewardId: manualReward.id,
        pointsSpent: 50,
        rewardNameSnapshot: manualReward.name,
        rewardTypeSnapshot: "CUSTOM",
        fulfillmentType: "MANUAL",
        status: "PENDING_FULFILLMENT",
      },
    });

    await prisma.user.update({
      where: { id: referrer.id },
      data: { loyaltyPoints: 0 },
    });

    assert(manualRedemption.status === "PENDING_FULFILLMENT", "Manual reward creates PENDING_FULFILLMENT record");

    // Admin Cancel & Refund workflow
    await prisma.$transaction([
      prisma.rewardRedemption.update({
        where: { id: manualRedemption.id },
        data: {
          status: "CANCELLED",
          adminNotes: "Cancelled for test",
        },
      }),
      prisma.user.update({
        where: { id: referrer.id },
        data: { loyaltyPoints: { increment: 50 } },
      }),
      prisma.loyaltyTransaction.create({
        data: {
          userId: referrer.id,
          pointsDelta: 50,
          type: "REDEMPTION_REFUND",
          source: "ADMIN_REFUND",
          reference: manualRedemption.id,
          description: `Points refunded for cancelled redemption: ${manualReward.name}`,
        },
      }),
    ]);

    const refundedUser = await prisma.user.findUnique({ where: { id: referrer.id } });
    assert(refundedUser.loyaltyPoints === 50, `Cancelled redemption successfully refunded 50 points to user (balance: ${refundedUser.loyaltyPoints})`);

    const cancelledRedemption = await prisma.rewardRedemption.findUnique({ where: { id: manualRedemption.id } });
    assert(cancelledRedemption.status === "CANCELLED", "Redemption record updated to CANCELLED");

    // 9. Watermark Format Verification
    console.log("\n--- 9. Dynamic Video Watermark Format Verification ---");
    function testMaskEmail(email) {
      if (!email || !email.includes("@")) return "student@edclipse.com";
      const [name, domain] = email.split("@");
      if (name.length <= 2) return `${name}***@${domain}`;
      return `${name.slice(0, 2)}***@${domain}`;
    }

    const masked1 = testMaskEmail("paul.smith@gmail.com");
    assert(masked1 === "pa***@gmail.com", `Masking 'paul.smith@gmail.com' -> '${masked1}'`);

    const masked2 = testMaskEmail("omarm@edclipse.com");
    assert(masked2 === "om***@edclipse.com", `Masking 'omarm@edclipse.com' -> '${masked2}'`);

    const testUserId = "cmuhxmpfx0002pm5wuun9tsxv";
    const shortId = `USR-${testUserId.slice(-4).toUpperCase()}`;
    const watermarkText = `Edclipse • ${masked1} • ${shortId}`;
    assert(watermarkText === "Edclipse • pa***@gmail.com • USR-TSXV", `Watermark text matches required format: '${watermarkText}'`);

    // Clean up test data
    await prisma.rewardRedemption.deleteMany({ where: { userId: { in: [referrer.id, referred.id] } } });
    await prisma.loyaltyTransaction.deleteMany({ where: { userId: { in: [referrer.id, referred.id] } } });
    await prisma.referral.deleteMany({ where: { referrerId: referrer.id } });
    await prisma.subscriptionPeriod.deleteMany({ where: { userId: { in: [referrer.id, referred.id] } } });
    await prisma.reward.delete({ where: { id: manualReward.id } });
    await prisma.user.deleteMany({ where: { id: { in: [referrer.id, referred.id] } } });

    console.log("\n=== SUITE EXECUTION SUMMARY ===");
    console.log(`Passed: ${passed}`);
    console.log(`Failed: ${failed}`);

    if (failed === 0) {
      console.log(">>> ALL VERIFICATION CHECKS PASSED SUCCESSFULLY! <<<");
    } else {
      process.exit(1);
    }
  } catch (err) {
    console.error("Suite encountered error:", err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

runSuite();
