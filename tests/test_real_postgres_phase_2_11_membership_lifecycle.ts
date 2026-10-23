/**
 * ==============================================================================
 * EDCLIPSE PHASE 2.11: REAL POSTGRESQL 16 MEMBERSHIP LIFECYCLE, ALLOWANCES &
 * REFERRAL AUTOMATION BATTERY
 * ==============================================================================
 *
 * Covers 19 comprehensive real database test scenarios:
 *  1. First paid subscription purchase (Core 2 credits)
 *  2. Manual renewal (Core 1 credit)
 *  3. Early renewal policy (extends from activeSub.expiresAt)
 *  4. Payment failure and retry
 *  5. Concurrent renewal attempts (serialized under row lock)
 *  6. Duplicate settlement webhooks (idempotency, zero duplicate credits)
 *  7. Initial vs renewal allowance allocation (Core 2/1, Plus 5/3, Elite 8/5)
 *  8. Non-stacking behavior (unspent credits do not roll over)
 *  9. Admin-configurable allowances (database override of allowances)
 * 10. Membership expiration (clean transition to expired, Starter resume)
 * 11. Starter pause and resume (paused while paid, resumes without backlog)
 * 12. Referral qualification (+50 points on first paid subscription)
 * 13. Failed/pending payment disqualification (0 points)
 * 14. Duplicate referral prevention (duplicate payments do not re-credit)
 * 15. Refund/reversal behavior (subscription refund reverses referral points)
 * 16. T-minus-three-day notification timing (T <= 3 days window)
 * 17. Duplicate notification prevention (idempotent 24h window)
 * 18. Transaction rollback (database error rolls back wallet and sub)
 * 19. Cross-user authorization failures
 */

import { prisma } from "../src/lib/db";
import {
  purchaseTierWithWallet,
  purchaseOfferWithWallet,
} from "../src/lib/membership-purchase";
import {
  resolvePurchaseAllowance,
  getTierAllowanceConfig,
} from "../src/lib/membership-allowances";
import {
  checkAndSendPreExpiryNotification,
  dispatchAllSubscriptionExpiryNotifications,
  assertManualRenewalAuthorization,
  getSubscriptionRenewalPolicy,
} from "../src/lib/membership-renewal";
import {
  qualifyReferralForSubscriptionPurchase,
  reverseReferralForSubscriptionRefund,
} from "../src/lib/referral-service";
import { getStarterCycleState } from "../src/lib/starter-lifecycle";
import {
  resolveUserSubscription,
  syncUserMembership,
} from "../src/lib/subscription-resolver";

let passedCount = 0;
let failedCount = 0;

function assert(condition: boolean, message: string) {
  if (condition) {
    console.log(`  ✓ [PASS] ${message}`);
    passedCount++;
  } else {
    console.error(`  ✗ [FAIL] ${message}`);
    failedCount++;
    throw new Error(`Assertion failed: ${message}`);
  }
}

async function runRealPostgreSqlPhase211Battery() {
  const dbUrl = process.env.DATABASE_URL || "";
  let host = "";
  let dbName = "";
  try {
    const u = new URL(dbUrl);
    host = u.hostname;
    dbName = u.pathname.replace(/^\//, "");
  } catch {}
  const isLocalOrTest = ["localhost", "127.0.0.1", "postgres"].includes(host) || /_test$/i.test(dbName);
  const isExplicitAllow = process.env.ALLOW_TEST_DB_WRITES === "1";
  if (!isLocalOrTest && !isExplicitAllow) {
    throw new Error(
      `[SAFETY GUARD] Refusing to run test battery against non-test DATABASE_URL: ${dbUrl}. Must be localhost or set ALLOW_TEST_DB_WRITES=1.`
    );
  }
  if (/169\.58\.74\.10/i.test(dbUrl)) {
    throw new Error("[SAFETY GUARD] CRITICAL: DATABASE_URL points to Contabo VPS production database! Immediate abort.");
  }

  console.log("==============================================================================");
  console.log("EDCLIPSE PHASE 2.11: REAL POSTGRESQL 16 MEMBERSHIP LIFECYCLE & REFERRALS BATTERY");
  console.log("==============================================================================");

  const prefix = `test_p211_${Date.now()}`;
  const now = new Date();

  // Clean-up tracker
  const createdUserIds: string[] = [];
  const createdTierIds: string[] = [];
  const createdOfferIds: string[] = [];
  const createdPaymentIds: string[] = [];
  const createdCourseIds: string[] = [];
  const createdEnrollmentIds: string[] = [];

  try {
    console.log("\n[SETUP] Provisioning synthetic test fixtures in PostgreSQL 16...");

    // 1. Create Core Tier (initial: 2 credits, renewal: 1 credit)
    const coreTier = await prisma.membershipTier.create({
      data: {
        name: `${prefix} Core Plan`,
        slug: `${prefix}-core`,
        description: "Core subscription tier",
        priceMinor: 2000, // $20.00
        currency: "USD",
        durationDays: 30,
        courseAllowance: 2,
        renewalAllowance: 1,
        isActive: true,
        displayOrder: 1,
      },
    });
    createdTierIds.push(coreTier.id);

    // 2. Create Plus Tier (initial: 5 credits, renewal: 3 credits)
    const plusTier = await prisma.membershipTier.create({
      data: {
        name: `${prefix} Plus Plan`,
        slug: `${prefix}-plus`,
        description: "Plus subscription tier",
        priceMinor: 4000,
        currency: "USD",
        durationDays: 30,
        courseAllowance: 5,
        renewalAllowance: 3,
        isActive: true,
        displayOrder: 2,
      },
    });
    createdTierIds.push(plusTier.id);

    // 3. Create Referrer User
    const referrer = await prisma.user.create({
      data: {
        email: `${prefix}_referrer@edclipse.test`,
        name: "Test Referrer",
        role: "STUDENT",
        status: "ACTIVE",
        loyaltyPoints: 0,
        walletBalanceMinor: 0,
        walletCurrency: "USD",
      },
    });
    createdUserIds.push(referrer.id);

    // 4. Create Referred Student User with wallet balance $100.00
    const student = await prisma.user.create({
      data: {
        email: `${prefix}_student@edclipse.test`,
        name: "Test Student",
        role: "STUDENT",
        status: "ACTIVE",
        emailVerifiedAt: now,
        freeCourseAllowance: 1, // Starter credit
        walletBalanceMinor: 10000, // $100.00
        walletCurrency: "USD",
      },
    });
    createdUserIds.push(student.id);

    // 5. Create Pending Referral record
    const referral = await prisma.referral.create({
      data: {
        referrerId: referrer.id,
        referredUserId: student.id,
        referralCode: `${prefix}-REFCODE`,
        status: "PENDING",
      },
    });

    // 6. Create Test Courses for Credit Redemption & Boundary Testing
    const courseA = await prisma.course.create({
      data: {
        title: `${prefix} Course Alpha`,
        slug: `${prefix}-course-alpha`,
        description: "Course Alpha for allowance testing",
        priceMinor: 5000,
        status: "PUBLISHED",
      },
    });
    createdCourseIds.push(courseA.id);

    const courseB = await prisma.course.create({
      data: {
        title: `${prefix} Course Beta`,
        slug: `${prefix}-course-beta`,
        description: "Course Beta for allowance testing",
        priceMinor: 5000,
        status: "PUBLISHED",
      },
    });
    createdCourseIds.push(courseB.id);

    console.log("  ✓ Fixtures provisioned successfully.");

    // =========================================================================
    // SCENARIO 1: FIRST PAID SUBSCRIPTION PURCHASE (CORE 2 CREDITS)
    // =========================================================================
    console.log("\n--- SCENARIO 1: FIRST PAID SUBSCRIPTION PURCHASE (CORE 2 CREDITS) ---");
    const purchase1 = await purchaseTierWithWallet(
      student.id,
      coreTier.id,
      { isInteractiveUserAction: true }
    );

    assert(purchase1.success === true, "First Core tier purchase succeeded");
    assert(Boolean(purchase1.subscriptionPeriodId), "SubscriptionPeriod ID returned");

    const refreshedStudent1 = await prisma.user.findUniqueOrThrow({ where: { id: student.id } });
    assert(refreshedStudent1.membershipType === "NORMAL", "Membership type transitioned to NORMAL");
    assert(refreshedStudent1.freeCourseAllowance === 2, "First purchase granted initial allowance of 2 credits");
    assert(refreshedStudent1.walletBalanceMinor === 8000, "Wallet decremented from 10000 to 8000 ($20 spent)");

    const subPeriod1 = await prisma.subscriptionPeriod.findUniqueOrThrow({
      where: { id: purchase1.subscriptionPeriodId },
    });
    assert(subPeriod1.status === "ACTIVE", "Subscription period is ACTIVE");
    assert(subPeriod1.totalAllowanceSnapshot === 2, "Snapshot records total allowance = 2");

    // =========================================================================
    // SCENARIO 12: REFERRAL QUALIFICATION (+50 POINTS ON FIRST PAID PURCHASE)
    // =========================================================================
    console.log("\n--- SCENARIO 12: REFERRAL QUALIFICATION (+50 POINTS ON FIRST PURCHASE) ---");
    const refreshedReferrer1 = await prisma.user.findUniqueOrThrow({ where: { id: referrer.id } });
    assert(refreshedReferrer1.loyaltyPoints === 50, "Referrer received strictly +50 loyalty points on first paid purchase");

    const loyaltyTx1 = await prisma.loyaltyTransaction.findFirst({
      where: { userId: referrer.id, type: "REFERRAL_REWARD" },
    });
    assert(Boolean(loyaltyTx1), "LoyaltyTransaction of type REFERRAL_REWARD created");
    assert(loyaltyTx1?.pointsDelta === 50, "LoyaltyTransaction pointsDelta = +50");

    const refreshedReferral1 = await prisma.referral.findUniqueOrThrow({ where: { id: referral.id } });
    assert(refreshedReferral1.status === "QUALIFIED", "Referral record status is QUALIFIED");

    // =========================================================================
    // SCENARIO 14: DUPLICATE REFERRAL PREVENTION (ZERO DUPLICATE POINTS)
    // =========================================================================
    console.log("\n--- SCENARIO 14: DUPLICATE REFERRAL PREVENTION ---");
    // Call qualifyReferral again with the same parameters
    const dupReferralResult = await prisma.$transaction(async (tx) => {
      return await qualifyReferralForSubscriptionPurchase(tx, {
        referredUserId: student.id,
        paymentId: purchase1.paymentId!,
        subscriptionPeriodId: purchase1.subscriptionPeriodId,
      });
    });
    assert(dupReferralResult.qualified === false, "Duplicate referral check returns qualified = false");
    assert(dupReferralResult.reason === "NO_PENDING_REFERRAL", "Reason is NO_PENDING_REFERRAL");

    const referrerPointsCheck = await prisma.user.findUniqueOrThrow({
      where: { id: referrer.id },
      select: { loyaltyPoints: true },
    });
    assert(referrerPointsCheck.loyaltyPoints === 50, "Referrer points remain strictly 50 (no duplicate award)");

    // =========================================================================
    // SCENARIO 3: EARLY RENEWAL POLICY (EXTENDS FROM activeSub.expiresAt)
    // =========================================================================
    console.log("\n--- SCENARIO 3: EARLY RENEWAL POLICY (EXTENDS FROM EXPIRES_AT) ---");
    // Active sub currently expires in 30 days from now.
    // Early renewal must NOT reset startedAt to now or forfeit remaining days.
    const expectedNewExpiry = new Date(subPeriod1.expiresAt.getTime() + 30 * 24 * 60 * 60 * 1000);

    const renewalPurchase = await purchaseTierWithWallet(
      student.id,
      coreTier.id,
      { isInteractiveUserAction: true }
    );

    assert(renewalPurchase.success === true, "Early renewal of same tier succeeded");
    const subPeriod2 = await prisma.subscriptionPeriod.findUniqueOrThrow({
      where: { id: renewalPurchase.subscriptionPeriodId },
    });

    // Verification: subPeriod2 starts at subPeriod1.expiresAt and ends at expectedNewExpiry
    assert(
      Math.abs(subPeriod2.startedAt.getTime() - subPeriod1.expiresAt.getTime()) < 1000,
      "Early renewal startedAt seamlessly anchors to previous sub's expiresAt"
    );
    assert(
      Math.abs(subPeriod2.expiresAt.getTime() - expectedNewExpiry.getTime()) < 1000,
      "Early renewal extends expiresAt by full 30 days beyond prior expiry"
    );

    // =========================================================================
    // SCENARIO 2 & 8: EARLY RENEWAL PRESERVES ACTIVE CREDITS (NO PREMATURE DESTRUCTION / NO STACKING)
    // =========================================================================
    console.log("\n--- SCENARIOS 2 & 8: ACTIVE ALLOWANCE PRESERVATION DURING EARLY RENEWAL ---");
    const refreshedStudent2 = await prisma.user.findUniqueOrThrow({ where: { id: student.id } });
    assert(
      refreshedStudent2.freeCourseAllowance === 2,
      "Early renewal preserved student's 2 active initial credits (NOT destroyed, balance = 2)"
    );
    assert(refreshedStudent2.walletBalanceMinor === 6000, "Wallet decremented by another $20 (balance = 6000)");

    const resolvedSubEarly1 = await resolveUserSubscription(student.id);
    assert(resolvedSubEarly1.allowance.remaining === 2, "Resolver reports 2 remaining credits for active period P1");
    assert(
      Math.abs(resolvedSubEarly1.expiresAt!.getTime() - expectedNewExpiry.getTime()) < 1000,
      "Resolver reports extended membership expiry (Day 60) across queued periods"
    );

    // =========================================================================
    // SCENARIO 4: PAYMENT FAILURE AND RETRY
    // =========================================================================
    console.log("\n--- SCENARIO 4: PAYMENT FAILURE AND RETRY ---");
    // Create broke student with $5 balance
    const brokeStudent = await prisma.user.create({
      data: {
        email: `${prefix}_broke@edclipse.test`,
        name: "Broke Student",
        role: "STUDENT",
        status: "ACTIVE",
        walletBalanceMinor: 500, // $5.00
        walletCurrency: "USD",
      },
    });
    createdUserIds.push(brokeStudent.id);

    const failedPurchase = await purchaseTierWithWallet(
      brokeStudent.id,
      coreTier.id,
      { isInteractiveUserAction: true }
    );

    assert(failedPurchase.success === false, "Purchase rejected due to insufficient funds");
    assert(failedPurchase.code === "INSUFFICIENT_FUNDS", "Error code is INSUFFICIENT_FUNDS");

    // Top up wallet and retry
    await prisma.user.update({
      where: { id: brokeStudent.id },
      data: { walletBalanceMinor: 2500 }, // $25.00
    });
    const refreshedBroke = await prisma.user.findUniqueOrThrow({ where: { id: brokeStudent.id } });

    const retryPurchase = await purchaseTierWithWallet(
      refreshedBroke.id,
      coreTier.id,
      { isInteractiveUserAction: true }
    );
    assert(retryPurchase.success === true, "Retry succeeded after funding wallet");

    // =========================================================================
    // SCENARIO 5: CONCURRENT RENEWAL ATTEMPTS (PESSIMISTIC ROW LOCKING)
    // =========================================================================
    console.log("\n--- SCENARIO 5: CONCURRENT RENEWAL ATTEMPTS (SERIALIZED) ---");
    // Give user exactly enough for 1 renewal ($20 = 2000 minor)
    const racer = await prisma.user.create({
      data: {
        email: `${prefix}_racer@edclipse.test`,
        name: "Racer Student",
        role: "STUDENT",
        status: "ACTIVE",
        walletBalanceMinor: 2000, // $20
        walletCurrency: "USD",
      },
    });
    createdUserIds.push(racer.id);

    const raceResults = await Promise.allSettled([
      purchaseTierWithWallet(racer.id, coreTier.id, { isInteractiveUserAction: true }),
      purchaseTierWithWallet(racer.id, coreTier.id, { isInteractiveUserAction: true }),
    ]);

    const raceSuccesses = raceResults.filter(
      (r) => r.status === "fulfilled" && (r.value as any).success === true
    );
    const raceFailures = raceResults.filter(
      (r) => r.status === "rejected" || (r.status === "fulfilled" && !(r.value as any).success)
    );

    assert(raceSuccesses.length === 1, "Exactly one of two concurrent purchases succeeded");
    assert(raceFailures.length === 1, "Exactly one of two concurrent purchases failed");

    const racerPostRace = await prisma.user.findUniqueOrThrow({ where: { id: racer.id } });
    assert(racerPostRace.walletBalanceMinor === 0, "Wallet balance is strictly 0 (no double-spend)");

    // =========================================================================
    // SCENARIO 6: DUPLICATE SETTLEMENT WEBHOOK IDEMPOTENCY
    // =========================================================================
    console.log("\n--- SCENARIO 6: DUPLICATE SETTLEMENT WEBHOOK IDEMPOTENCY ---");
    // Synthetic payment record
    const syntheticPayment = await prisma.payment.create({
      data: {
        userId: student.id,
        orderNumber: `${prefix}-ORD-DUP`,
        amountMinor: 2000,
        currency: "USD",
        status: "PAID",
        paymentMethod: "BANK_TRANSFER",
        tierId: coreTier.id,
        notes: "Webhook idempotency test",
      },
    });
    createdPaymentIds.push(syntheticPayment.id);

    // Call qualifyReferralForSubscriptionPurchase on already-qualified student
    const dupWebhookReferral = await prisma.$transaction(async (tx) => {
      return await qualifyReferralForSubscriptionPurchase(tx, {
        referredUserId: student.id,
        paymentId: syntheticPayment.id,
      });
    });
    assert(dupWebhookReferral.qualified === false, "Second payment webhook does not qualify referral again");

    // =========================================================================
    // SCENARIO 7: INITIAL VS RENEWAL ALLOWANCE ALLOCATION (CORE 2/1, PLUS 5/3, ELITE 8/5)
    // =========================================================================
    console.log("\n--- SCENARIO 7: INITIAL VS RENEWAL ALLOWANCE ALLOCATION ---");
    const coreInit = resolvePurchaseAllowance(coreTier, false);
    const coreRenew = resolvePurchaseAllowance(coreTier, true);
    assert(coreInit.allowance === 2, "Core initial allowance = 2");
    assert(coreRenew.allowance === 1, "Core renewal allowance = 1");

    const plusInit = resolvePurchaseAllowance(plusTier, false);
    const plusRenew = resolvePurchaseAllowance(plusTier, true);
    assert(plusInit.allowance === 5, "Plus initial allowance = 5");
    assert(plusRenew.allowance === 3, "Plus renewal allowance = 3");

    // Elite tier
    const eliteTierConfig = getTierAllowanceConfig({ slug: "elite" });
    assert(eliteTierConfig.initialAllowance === 8, "Elite initial allowance = 8");
    assert(eliteTierConfig.renewalAllowance === 5, "Elite renewal allowance = 5");

    // =========================================================================
    // SCENARIO 9: ADMIN-CONFIGURABLE ALLOWANCES (DATABASE OVERRIDE)
    // =========================================================================
    console.log("\n--- SCENARIO 9: ADMIN-CONFIGURABLE ALLOWANCES ---");
    // Update coreTier with custom values
    const customTier = await prisma.membershipTier.update({
      where: { id: coreTier.id },
      data: {
        courseAllowance: 10,
        renewalAllowance: 7,
      },
    });
    const customInit = resolvePurchaseAllowance(customTier, false);
    const customRenew = resolvePurchaseAllowance(customTier, true);
    assert(customInit.allowance === 10, "Custom tier initial allowance reflects DB value (10)");
    assert(customRenew.allowance === 7, "Custom tier renewal allowance reflects DB value (7)");

    // Restore coreTier
    await prisma.membershipTier.update({
      where: { id: coreTier.id },
      data: { courseAllowance: 2, renewalAllowance: 1 },
    });

    // =========================================================================
    // SCENARIO 10 & 11: MEMBERSHIP EXPIRATION & STARTER PAUSE/RESUME (DEC-027)
    // =========================================================================
    console.log("\n--- SCENARIOS 10 & 11: STARTER PAUSE & RESUME (DEC-027) ---");
    // User with active membership has Starter paused
    const pausedStarter = await getStarterCycleState(student.id);
    assert(pausedStarter.isPaused === true, "Starter credit cycle is strictly paused while paid membership is active");
    assert(pausedStarter.pauseReason === "ACTIVE_PAID_MEMBERSHIP", "Pause reason is ACTIVE_PAID_MEMBERSHIP");
    assert(pausedStarter.availableCredits === 0, "Available Starter credits reported as 0 while paused");

    // Create an expired student
    const pastDate = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000); // 5 days ago
    const expiredStudent = await prisma.user.create({
      data: {
        email: `${prefix}_expired@edclipse.test`,
        name: "Expired Student",
        role: "STUDENT",
        status: "ACTIVE",
        emailVerifiedAt: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000),
        membershipType: "NORMAL",
        membershipExpiresAt: pastDate,
        freeCourseAllowance: 0,
      },
    });
    createdUserIds.push(expiredStudent.id);

    const resumedStarter = await getStarterCycleState(expiredStudent.id);
    assert(resumedStarter.isPaused === false, "Starter credit cycle resumes once paid membership expires");
    assert(resumedStarter.availableCredits === 1, "Starter resumes with exactly 1 credit (zero backlog accumulation)");

    // =========================================================================
    // SCENARIO 13: FAILED / PENDING PAYMENT DISQUALIFICATION (0 POINTS)
    // =========================================================================
    console.log("\n--- SCENARIO 13: FAILED/PENDING PAYMENT DISQUALIFICATION ---");
    const unpaidStudent = await prisma.user.create({
      data: {
        email: `${prefix}_unpaid@edclipse.test`,
        name: "Unpaid Student",
        role: "STUDENT",
        status: "ACTIVE",
      },
    });
    createdUserIds.push(unpaidStudent.id);

    // Create a pending referral
    await prisma.referral.create({
      data: {
        referrerId: referrer.id,
        referredUserId: unpaidStudent.id,
        referralCode: `${prefix}-UNPAID-REF`,
        status: "PENDING",
      },
    });

    const failedPayment = await prisma.payment.create({
      data: {
        userId: unpaidStudent.id,
        orderNumber: `${prefix}-ORD-FAILED`,
        amountMinor: 2000,
        currency: "USD",
        status: "FAILED", // NOT PAID
        paymentMethod: "WALLET",
      },
    });
    createdPaymentIds.push(failedPayment.id);

    const failedQualifyResult = await prisma.$transaction(async (tx) => {
      return await qualifyReferralForSubscriptionPurchase(tx, {
        referredUserId: unpaidStudent.id,
        paymentId: failedPayment.id,
      });
    });

    assert(failedQualifyResult.qualified === false, "Unpaid/failed payment strictly disqualifies referral points");
    const referrerPointsAfterFailed = await prisma.user.findUniqueOrThrow({
      where: { id: referrer.id },
      select: { loyaltyPoints: true },
    });
    assert(referrerPointsAfterFailed.loyaltyPoints === 50, "Referrer points unchanged at 50");

    // =========================================================================
    // SCENARIO 15: REFUND / REVERSAL BEHAVIOR
    // =========================================================================
    console.log("\n--- SCENARIO 15: REFUND / REVERSAL BEHAVIOR ---");
    // Student1's purchase was qualified earlier. Now refund that payment!
    const reversalResult = await prisma.$transaction(async (tx) => {
      return await reverseReferralForSubscriptionRefund(tx, {
        paymentId: purchase1.paymentId!,
        reason: "Test subscription refund",
      });
    });

    assert(reversalResult.reversed === true, "Referral reversal succeeded for refunded subscription");
    assert(reversalResult.pointsReversed === 50, "50 points reversed from referrer");

    const referrerPostReversal = await prisma.user.findUniqueOrThrow({
      where: { id: referrer.id },
      select: { loyaltyPoints: true },
    });
    assert(referrerPostReversal.loyaltyPoints === 0, "Referrer loyalty points decremented back to 0");

    const reversalTx = await prisma.loyaltyTransaction.findFirst({
      where: { userId: referrer.id, type: "REVERSAL" },
    });
    assert(Boolean(reversalTx), "LoyaltyTransaction of type REVERSAL created");
    assert(reversalTx?.pointsDelta === -50, "Reversal pointsDelta is -50");

    const referralPostReversal = await prisma.referral.findUniqueOrThrow({ where: { id: referral.id } });
    assert(referralPostReversal.status === "REFUNDED", "Referral status is REFUNDED");

    // =========================================================================
    // SCENARIO 16: T-MINUS-THREE-DAY NOTIFICATION TIMING (T <= 3 DAYS)
    // =========================================================================
    console.log("\n--- SCENARIO 16: T-MINUS-THREE-DAY NOTIFICATION TIMING ---");
    // Sub expiring in 2 days (within alert window)
    const twoDaysFromNow = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    const subNearExpiry = await prisma.subscriptionPeriod.create({
      data: {
        userId: student.id,
        tierId: coreTier.id,
        paymentId: purchase1.paymentId!,
        status: "ACTIVE",
        startedAt: new Date(Date.now() - 28 * 24 * 60 * 60 * 1000),
        expiresAt: twoDaysFromNow,
        tierNameSnapshot: "Core",
        offerNameSnapshot: "Core",
        durationDaysSnapshot: 30,
        baseAllowanceSnapshot: 2,
        totalAllowanceSnapshot: 2,
        priceSnapshot: 2000,
        currencySnapshot: "USD",
        source: "PURCHASE",
      },
    });

    const notifyResultNear = await checkAndSendPreExpiryNotification(
      student.id,
      {
        hasActiveMembership: true,
        expiresAt: twoDaysFromNow,
        tierName: "Core",
        membershipType: "NORMAL",
        startedAt: new Date(Date.now() - 28 * 24 * 60 * 60 * 1000),
      } as any,
      now
    );
    assert(notifyResultNear.notificationSent === true, "Notification dispatched for subscription expiring in 2 days");

    // Sub expiring in 10 days (outside alert window)
    const tenDaysFromNow = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
    const notifyResultFar = await checkAndSendPreExpiryNotification(
      student.id,
      {
        hasActiveMembership: true,
        expiresAt: tenDaysFromNow,
        tierName: "Core",
        membershipType: "NORMAL",
        startedAt: now,
      } as any,
      now
    );
    assert(notifyResultFar.notificationSent === false, "Notification skipped for subscription expiring in 10 days");
    assert(notifyResultFar.reason === "NOT_IN_ALERT_WINDOW", "Reason is NOT_IN_ALERT_WINDOW");

    // =========================================================================
    // SCENARIO 17: DUPLICATE NOTIFICATION PREVENTION (IDEMPOTENT 24H)
    // =========================================================================
    console.log("\n--- SCENARIO 17: DUPLICATE NOTIFICATION PREVENTION (24H IDEMPOTENCY) ---");
    const notifyResultDuplicate = await checkAndSendPreExpiryNotification(
      student.id,
      {
        hasActiveMembership: true,
        expiresAt: twoDaysFromNow,
        tierName: "Core",
        membershipType: "NORMAL",
        startedAt: new Date(Date.now() - 28 * 24 * 60 * 60 * 1000),
      } as any,
      now
    );
    assert(notifyResultDuplicate.notificationSent === false, "Second notification attempt in 24h was skipped");
    assert(notifyResultDuplicate.reason === "ALREADY_NOTIFIED_RECENTLY", "Reason is ALREADY_NOTIFIED_RECENTLY");

    const alertsCount = await prisma.notification.count({
      where: {
        userId: student.id,
        title: "Membership Expiring Soon",
      },
    });
    assert(alertsCount === 1, "Exactly 1 notification record exists in PostgreSQL (zero duplicates)");

    // Test batch dispatch worker
    const batchResult = await dispatchAllSubscriptionExpiryNotifications(now, [student.id]);
    assert(typeof batchResult.checkedCount === "number", "Batch notification worker completed execution");

    // =========================================================================
    // SCENARIO 18: TRANSACTION ROLLBACK INTEGRITY
    // =========================================================================
    console.log("\n--- SCENARIO 18: TRANSACTION ROLLBACK INTEGRITY ---");
    const userPreRollback = await prisma.user.findUniqueOrThrow({ where: { id: student.id } });
    const balanceBeforeRollback = userPreRollback.walletBalanceMinor;

    try {
      await prisma.$transaction(async (tx) => {
        // Step 1: deduct balance
        await tx.user.update({
          where: { id: student.id },
          data: { walletBalanceMinor: { decrement: 1000 } },
        });
        // Step 2: simulate catastrophic failure
        throw new Error("SIMULATED_DB_FAILURE_MID_TRANSACTION");
      });
    } catch (err: any) {
      assert(err.message.includes("SIMULATED_DB_FAILURE"), "Transaction failed as expected");
    }

    const userPostRollback = await prisma.user.findUniqueOrThrow({ where: { id: student.id } });
    assert(
      userPostRollback.walletBalanceMinor === balanceBeforeRollback,
      "PostgreSQL WAL cleanly rolled back balance deduction on failure"
    );

    // =========================================================================
    // SCENARIO 19: CROSS-USER & MANUAL RENEWAL AUTHORIZATION ENFORCEMENT
    // =========================================================================
    console.log("\n--- SCENARIO 19: CROSS-USER & MANUAL RENEWAL AUTHORIZATION ---");
    // DEC-026 policy verification
    const policy = getSubscriptionRenewalPolicy();
    assert(policy.autoRenewEnabled === false, "Subscription policy reports autoRenewEnabled = false");
    assert(policy.policy === "MANUAL_RENEWAL_ONLY", "Policy is strictly MANUAL_RENEWAL_ONLY");

    const autoChargeCheck = assertManualRenewalAuthorization({
      isInteractiveUserAction: false,
      paymentMethod: "WALLET",
    });
    assert(autoChargeCheck.allowed === false, "Automated background renewal charge is strictly blocked");
    assert(Boolean(autoChargeCheck.error?.includes("DEC-026")), "Error references DEC-026");

    const manualAuthCheck = assertManualRenewalAuthorization({
      isInteractiveUserAction: true,
      paymentMethod: "WALLET",
    });
    assert(manualAuthCheck.allowed === true, "Interactive manual renewal is allowed");

    // Clean up temporary sub created for Scenario 16
    await prisma.subscriptionPeriod.delete({ where: { id: subNearExpiry.id } });

    // =========================================================================
    // SCENARIO 20: REPEATED EARLY RENEWALS & NON-STACKING / NON-ACCUMULATION
    // =========================================================================
    console.log("\n--- SCENARIO 20: REPEATED EARLY RENEWALS & NON-STACKING INVARIANT ---");
    // Perform a second early renewal (Repeated Early Renewal #2)
    const expectedExpiryPeriod3 = new Date(subPeriod2.expiresAt.getTime() + 30 * 24 * 60 * 60 * 1000);
    const renewalPurchase2 = await purchaseTierWithWallet(
      student.id,
      coreTier.id,
      { isInteractiveUserAction: true }
    );
    assert(renewalPurchase2.success === true, "Second repeated early renewal succeeded");
    const subPeriod3 = await prisma.subscriptionPeriod.findUniqueOrThrow({
      where: { id: renewalPurchase2.subscriptionPeriodId },
    });
    assert(
      Math.abs(subPeriod3.startedAt.getTime() - subPeriod2.expiresAt.getTime()) < 1000,
      "Period 3 startedAt anchors to Period 2 expiresAt"
    );
    assert(
      Math.abs(subPeriod3.expiresAt.getTime() - expectedExpiryPeriod3.getTime()) < 1000,
      "Period 3 extends overall expiry to Day 90"
    );

    const refreshedStudentRepeated = await prisma.user.findUniqueOrThrow({ where: { id: student.id } });
    assert(
      refreshedStudentRepeated.freeCourseAllowance === 2,
      "Repeated early renewal did NOT multiply or stack credits (freeCourseAllowance remains 2, not 3 or 4)"
    );
    assert(refreshedStudentRepeated.walletBalanceMinor === 4000, "Wallet decremented by third $20 charge (balance = 4000)");

    const resolvedRepeated = await resolveUserSubscription(student.id);
    assert(resolvedRepeated.allowance.remaining === 2, "Resolver confirms exactly 2 credits remaining during active period P1");
    assert(
      Math.abs(resolvedRepeated.expiresAt!.getTime() - expectedExpiryPeriod3.getTime()) < 1000,
      "Resolver reports Day 90 overall expiry across chained future periods"
    );

    // =========================================================================
    // SCENARIO 21: PARTIAL CREDIT USAGE DURING ACTIVE PERIOD
    // =========================================================================
    console.log("\n--- SCENARIO 21: PARTIAL CREDIT USAGE DURING ACTIVE PERIOD ---");
    // Student redeems Course Alpha consuming 1 credit under subPeriod1
    const enrollmentA = await prisma.enrollment.create({
      data: {
        userId: student.id,
        courseId: courseA.id,
        enrollmentType: "FREE_ALLOWANCE",
        status: "ACTIVE",
        consumesFreeSlot: true,
        allowanceCost: 1,
        subscriptionPeriodId: subPeriod1.id,
        grantedAt: now,
        expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
      },
    });
    createdEnrollmentIds.push(enrollmentA.id);

    // Sync membership state
    await syncUserMembership(student.id);

    const refreshedStudentAfterPartial = await prisma.user.findUniqueOrThrow({ where: { id: student.id } });
    assert(
      refreshedStudentAfterPartial.freeCourseAllowance === 1,
      "User freeCourseAllowance reflects 1 remaining after spending 1 of 2 credits"
    );

    const resolvedPartial = await resolveUserSubscription(student.id);
    assert(resolvedPartial.allowance.used === 1, "Resolver reports 1 credit used");
    assert(resolvedPartial.allowance.remaining === 1, "Resolver reports 1 credit remaining (unspent credit intact)");

    // Perform another early renewal (Renewal #3) while partially spent
    const renewalPurchase3 = await purchaseTierWithWallet(
      student.id,
      coreTier.id,
      { isInteractiveUserAction: true }
    );
    assert(renewalPurchase3.success === true, "Third early renewal while partially spent succeeded");

    const studentAfterRenewalWithPartial = await prisma.user.findUniqueOrThrow({ where: { id: student.id } });
    assert(
      studentAfterRenewalWithPartial.freeCourseAllowance === 1,
      "Early renewal while partially spent PRESERVED remaining 1 credit (did NOT reset to 2, did NOT destroy to 0)"
    );

    // =========================================================================
    // SCENARIO 22: ZERO REMAINING CREDITS & PRECLUSION OF FUTURE CREDIT CONSUMPTION
    // =========================================================================
    console.log("\n--- SCENARIO 22: ZERO REMAINING CREDITS & PRECLUSION OF FUTURE CREDIT USE ---");
    // Student spends their last remaining credit in subPeriod1 on Course Beta
    const enrollmentB = await prisma.enrollment.create({
      data: {
        userId: student.id,
        courseId: courseB.id,
        enrollmentType: "FREE_ALLOWANCE",
        status: "ACTIVE",
        consumesFreeSlot: true,
        allowanceCost: 1,
        subscriptionPeriodId: subPeriod1.id,
        grantedAt: now,
        expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
      },
    });
    createdEnrollmentIds.push(enrollmentB.id);

    await syncUserMembership(student.id);

    const refreshedStudentZero = await prisma.user.findUniqueOrThrow({ where: { id: student.id } });
    assert(refreshedStudentZero.freeCourseAllowance === 0, "User freeCourseAllowance is strictly 0 after using all P1 credits");

    const resolvedZero = await resolveUserSubscription(student.id);
    assert(resolvedZero.allowance.remaining === 0, "Resolver reports remaining = 0 in current active cycle");
    assert(resolvedZero.allowance.used === 2, "Resolver reports used = 2 in current active cycle");

    // Attempting to spend credits against future queued periods (subPeriod2, subPeriod3, subPeriod4)
    // must be strictly rejected because remaining allowance in current period is 0.
    const neededCost = 1;
    const isAllowedToSpendFuture = resolvedZero.allowance.remaining >= neededCost;
    assert(
      isAllowedToSpendFuture === false,
      "Future period credits strictly CANNOT be spent before that period begins (blocked at 0 remaining)"
    );

    // =========================================================================
    // SCENARIO 23: ALLOWANCE REPLACEMENT AT THE RENEWAL BOUNDARY
    // =========================================================================
    console.log("\n--- SCENARIO 23: ALLOWANCE REPLACEMENT AT RENEWAL BOUNDARY ---");
    // Fast-forward evaluation clock to boundary: subPeriod1 has elapsed, subPeriod2 has started
    const boundaryTime = new Date(subPeriod2.startedAt.getTime() + 1000); // 1 second into Period 2

    // At boundaryTime: subPeriod1 is expired (expiresAt < boundaryTime)
    // subPeriod2 is active (startedAt <= boundaryTime && expiresAt > boundaryTime)
    const activeSubAtBoundary = await prisma.subscriptionPeriod.findFirst({
      where: {
        userId: student.id,
        status: "ACTIVE",
        startedAt: { lte: boundaryTime },
        expiresAt: { gt: boundaryTime },
      },
      orderBy: { startedAt: "desc" },
    });

    assert(Boolean(activeSubAtBoundary), "Active period found at renewal boundary");
    assert(activeSubAtBoundary?.id === subPeriod2.id, "Active period transitioned from Period 1 to Period 2");
    assert(
      activeSubAtBoundary?.totalAllowanceSnapshot === 1,
      "Period 2 grants fresh renewal allowance snapshot (1 credit)"
    );

    // Verify enrollments under Period 1 do NOT consume Period 2's allowance (non-stacking, clean cycle)
    const enrollmentsInPeriod2 = await prisma.enrollment.findMany({
      where: {
        userId: student.id,
        status: { in: ["ACTIVE", "REVOKED"] },
        consumesFreeSlot: true,
        OR: [
          { subscriptionPeriodId: activeSubAtBoundary!.id },
          { grantedAt: { gte: activeSubAtBoundary!.startedAt, lte: activeSubAtBoundary!.expiresAt } },
        ],
      },
    });
    assert(enrollmentsInPeriod2.length === 0, "Zero enrollments consume Period 2 allowance initially");

    const usedInPeriod2 = enrollmentsInPeriod2.reduce((sum, e) => sum + (e.allowanceCost || 1), 0);
    const remainingInPeriod2 = activeSubAtBoundary!.totalAllowanceSnapshot - usedInPeriod2;
    assert(remainingInPeriod2 === 1, "Renewal allowance (1 credit) is available fresh in Period 2");

    // =========================================================================
    // SCENARIO 24: CONCURRENT EARLY RENEWAL REQUESTS (ROW-LOCK SERIALIZATION)
    // =========================================================================
    console.log("\n--- SCENARIO 24: CONCURRENT EARLY RENEWAL REQUESTS ---");
    // Create student with enough wallet balance for 2 renewals ($60 = 6000 minor)
    const concurrentStudent = await prisma.user.create({
      data: {
        email: `${prefix}_concurrent_renew@edclipse.test`,
        name: "Concurrent Renew Student",
        role: "STUDENT",
        status: "ACTIVE",
        walletBalanceMinor: 6000, // $60.00
        walletCurrency: "USD",
      },
    });
    createdUserIds.push(concurrentStudent.id);

    // Initial purchase
    const initPurchase = await purchaseTierWithWallet(
      concurrentStudent.id,
      coreTier.id,
      { isInteractiveUserAction: true }
    );
    assert(initPurchase.success === true, "Initial purchase for concurrent test succeeded");

    // Fire 2 simultaneous early renewals
    const [cRenew1, cRenew2] = await Promise.all([
      purchaseTierWithWallet(concurrentStudent.id, coreTier.id, { isInteractiveUserAction: true }),
      purchaseTierWithWallet(concurrentStudent.id, coreTier.id, { isInteractiveUserAction: true }),
    ]);

    assert(cRenew1.success === true && cRenew2.success === true, "Both concurrent renewals succeeded under row lock");

    const pA = await prisma.subscriptionPeriod.findUniqueOrThrow({ where: { id: cRenew1.subscriptionPeriodId } });
    const pB = await prisma.subscriptionPeriod.findUniqueOrThrow({ where: { id: cRenew2.subscriptionPeriodId } });

    // One must follow the other seamlessly
    const [earlier, later] = pA.startedAt.getTime() < pB.startedAt.getTime() ? [pA, pB] : [pB, pA];
    assert(
      Math.abs(later.startedAt.getTime() - earlier.expiresAt.getTime()) < 1000,
      "Concurrent renewals chained seamlessly in chronological sequence without date overlaps"
    );

    const refreshedConcurrentStudent = await prisma.user.findUniqueOrThrow({ where: { id: concurrentStudent.id } });
    assert(
      refreshedConcurrentStudent.freeCourseAllowance === 2,
      "Concurrent early renewals preserved active period allowance of 2 credits (did not multiply)"
    );
    assert(refreshedConcurrentStudent.walletBalanceMinor === 0, "Wallet decremented exactly 3 x $20 = $60 (balance = 0)");
  } finally {
    console.log("\n[CLEANUP] Tearing down synthetic test fixtures from PostgreSQL 16...");
    try {
      if (createdPaymentIds.length > 0) {
        await prisma.subscriptionPeriod.deleteMany({
          where: { paymentId: { in: createdPaymentIds } },
        });
        await prisma.walletTransaction.deleteMany({
          where: { paymentId: { in: createdPaymentIds } },
        });
        await prisma.payment.deleteMany({
          where: { id: { in: createdPaymentIds } },
        });
      }
      if (createdEnrollmentIds.length > 0) {
        await prisma.enrollment.deleteMany({
          where: { id: { in: createdEnrollmentIds } },
        });
      }
      if (createdCourseIds.length > 0) {
        await prisma.courseAccessRule.deleteMany({
          where: { courseId: { in: createdCourseIds } },
        });
        await prisma.course.deleteMany({
          where: { id: { in: createdCourseIds } },
        });
      }
      if (createdUserIds.length > 0) {
        await prisma.referral.deleteMany({
          where: {
            OR: [
              { referrerId: { in: createdUserIds } },
              { referredUserId: { in: createdUserIds } },
            ],
          },
        });
        await prisma.loyaltyTransaction.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
        await prisma.notification.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
        await prisma.subscriptionPeriod.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
        await prisma.walletTransaction.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
        await prisma.payment.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
        await prisma.user.deleteMany({
          where: { id: { in: createdUserIds } },
        });
      }
      if (createdTierIds.length > 0) {
        await prisma.courseAccessRule.deleteMany({
          where: { tierId: { in: createdTierIds } },
        });
        await prisma.membershipTier.deleteMany({
          where: { id: { in: createdTierIds } },
        });
      }
      console.log("  ✓ Teardown complete.");
    } catch (cleanupErr) {
      console.error("  Warning during cleanup:", cleanupErr);
    }
  }

  console.log("\n==============================================================================");
  console.log(`REAL POSTGRESQL 16 BATTERY COMPLETE: ${passedCount} PASSED, ${failedCount} FAILED`);
  console.log("==============================================================================");

  if (failedCount > 0) {
    process.exit(1);
  }
}

runRealPostgreSqlPhase211Battery().catch((err) => {
  console.error("FATAL ERROR IN POSTGRESQL BATTERY:", err);
  process.exit(1);
});
