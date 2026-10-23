import { Prisma } from "@prisma/client";

/**
 * ============================================================================
 * EDCLIPSE REFERRAL QUALIFICATION & REVERSAL SERVICE
 * ============================================================================
 *
 * Implements the authoritative referral qualification rule:
 *   referralQualificationRule: "SUBSCRIPTION_PURCHASE"
 *
 * Requirements & Invariants:
 * 1. Award +50 loyalty points to the qualifying referrer ONLY after a referred
 *    student's FIRST qualifying verified paid subscription purchase (Core, Plus, Elite, Offer).
 * 2. Free registration alone awards zero points.
 * 3. Email verification alone awards zero points.
 * 4. Individual course purchases award zero referral points.
 * 5. Pending or failed subscription payments award zero points.
 * 6. Self-referrals are strictly disqualified.
 * 7. Duplicate awards across retries, concurrent requests, or webhooks are prevented idempotently.
 * 8. Subsequent regular renewals do NOT award referral points.
 * 9. Reversals/refunds deduct the awarded points via an immutable LoyaltyTransaction.
 */

export interface QualifyReferralParams {
  referredUserId: string;
  paymentId: string;
  subscriptionPeriodId?: string;
}

export interface QualifyReferralResult {
  qualified: boolean;
  reason?: string;
  pointsAwarded?: number;
  referrerId?: string;
  referralId?: string;
}

export interface ReverseReferralParams {
  paymentId: string;
  reason?: string;
  adminUserId?: string;
}

export interface ReverseReferralResult {
  reversed: boolean;
  reason?: string;
  pointsReversed?: number;
  referrerId?: string;
  referralId?: string;
}

/**
 * Authoritative referral qualification executed within an atomic database transaction.
 * Safe for concurrent webhooks and payment confirmations.
 */
export async function qualifyReferralForSubscriptionPurchase(
  tx: Prisma.TransactionClient,
  params: QualifyReferralParams
): Promise<QualifyReferralResult> {
  const { referredUserId, paymentId, subscriptionPeriodId } = params;
  const now = new Date();

  // 1. Look up pending referral for this user
  const referral = await tx.referral.findFirst({
    where: {
      referredUserId,
      status: "PENDING",
    },
    include: {
      referrer: {
        select: { id: true, email: true, status: true, loyaltyPoints: true },
      },
      referredUser: {
        select: { id: true, email: true, status: true },
      },
    },
  });

  if (!referral) {
    return { qualified: false, reason: "NO_PENDING_REFERRAL" };
  }

  // 2. Anti-self-referral check
  if (referral.referrerId === referredUserId) {
    return { qualified: false, reason: "SELF_REFERRAL_DISQUALIFIED" };
  }

  // 3. Referrer must exist and be active
  if (!referral.referrer || referral.referrer.status !== "ACTIVE") {
    return { qualified: false, reason: "REFERRER_INACTIVE" };
  }

  // 3b. Validate Payment Settlement & Subscription Purpose (DEC Rule)
  if (paymentId) {
    const payment = await tx.payment.findUnique({
      where: { id: paymentId },
      select: { id: true, status: true, purpose: true, userId: true, tierId: true, offerId: true },
    });

    if (!payment) {
      return { qualified: false, reason: "PAYMENT_NOT_FOUND" };
    }

    const settledStatuses = ["PAID", "VERIFIED", "MANUALLY_VERIFIED"];
    if (!settledStatuses.includes(payment.status)) {
      return { qualified: false, reason: "PAYMENT_NOT_SETTLED" };
    }

    const isSubscriptionPurpose =
      payment.purpose === "SUBSCRIPTION_PURCHASE" || Boolean(payment.tierId) || Boolean(payment.offerId);
    if (!isSubscriptionPurpose) {
      return { qualified: false, reason: "NON_SUBSCRIPTION_PURCHASE" };
    }

    if (payment.userId && payment.userId !== referredUserId) {
      return { qualified: false, reason: "PAYMENT_USER_MISMATCH" };
    }
  }

  // 4. Verify this is the student's FIRST paid subscription purchase
  // Subscriptions with source: "PURCHASE" that existed before this transaction
  const priorPaidSubscriptionsCount = await tx.subscriptionPeriod.count({
    where: {
      userId: referredUserId,
      source: "PURCHASE",
      ...(subscriptionPeriodId ? { id: { not: subscriptionPeriodId } } : {}),
    },
  });

  if (priorPaidSubscriptionsCount > 0) {
    return {
      qualified: false,
      reason: "NOT_FIRST_PURCHASE: Ordinary subscription renewals do not award referral points",
    };
  }

  // 5. Check platform loyalty settings
  let loyaltySetting = await tx.loyaltySetting.findUnique({
    where: { id: "default" },
  });

  if (!loyaltySetting) {
    loyaltySetting = await tx.loyaltySetting.create({
      data: {
        id: "default",
        referralProgramEnabled: true,
        referralQualificationRule: "SUBSCRIPTION_PURCHASE",
        pointsPerQualifiedReferral: 50,
      },
    });
  }

  if (!loyaltySetting.referralProgramEnabled) {
    return { qualified: false, reason: "REFERRAL_PROGRAM_DISABLED" };
  }

  if (loyaltySetting.referralQualificationRule !== "SUBSCRIPTION_PURCHASE") {
    return {
      qualified: false,
      reason: `RULE_MISMATCH: Current rule is ${loyaltySetting.referralQualificationRule}`,
    };
  }

  const pointsToAward = loyaltySetting.pointsPerQualifiedReferral || 50;

  // 6. Pessimistic row-level lock on Referrer to guarantee point balance atomicity
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${referral.referrerId} FOR UPDATE`;

  // 7. Atomic conditional claim of Referral record (Concurrency-Safe)
  const claim = await tx.referral.updateMany({
    where: { id: referral.id, status: "PENDING" },
    data: {
      status: "QUALIFIED",
      rewardIssuedAt: now,
      paymentId,
    },
  });

  if (claim.count === 0) {
    return { qualified: false, reason: "ALREADY_QUALIFIED_CONCURRENTLY" };
  }

  // 8. Increment referrer's loyalty points
  await tx.user.update({
    where: { id: referral.referrerId },
    data: {
      loyaltyPoints: { increment: pointsToAward },
    },
  });

  // 9. Create immutable LoyaltyTransaction ledger entry
  const studentIdentifier = referral.referredUser?.email || referredUserId;
  await tx.loyaltyTransaction.create({
    data: {
      userId: referral.referrerId,
      pointsDelta: pointsToAward,
      type: "REFERRAL_REWARD",
      source: "REFERRAL_QUALIFIED",
      reference: referral.id,
      description: `Referral reward (+${pointsToAward} pts) for qualified subscription purchase by student ${studentIdentifier}`,
    },
  });

  // 10. Dispatch in-app notification to referrer
  await tx.notification.create({
    data: {
      userId: referral.referrerId,
      title: "Referral Reward Earned",
      message: `You earned +${pointsToAward} loyalty points because your referred learner activated their first paid membership!`,
      type: "ACCOUNT",
      link: "/rewards",
      isPopup: false,
    },
  });

  return {
    qualified: true,
    pointsAwarded: pointsToAward,
    referrerId: referral.referrerId,
    referralId: referral.id,
  };
}

/**
 * Reverses a previously awarded referral reward when a qualifying subscription payment
 * is refunded or voided. Preserves an immutable audit trail.
 */
export async function reverseReferralForSubscriptionRefund(
  tx: Prisma.TransactionClient,
  params: ReverseReferralParams
): Promise<ReverseReferralResult> {
  const { paymentId, reason, adminUserId } = params;

  // 1. Find qualified referral attached to this payment
  const referral = await tx.referral.findFirst({
    where: {
      paymentId,
      status: "QUALIFIED",
    },
    include: {
      referrer: {
        select: { id: true, loyaltyPoints: true },
      },
    },
  });

  if (!referral) {
    return { reversed: false, reason: "NO_QUALIFIED_REFERRAL_FOR_PAYMENT" };
  }

  // 2. Determine points to reverse from original transaction or default to 50
  const originalTx = await tx.loyaltyTransaction.findFirst({
    where: {
      reference: referral.id,
      type: "REFERRAL_REWARD",
    },
    orderBy: { createdAt: "desc" },
  });

  const pointsToReverse = originalTx?.pointsDelta || 50;

  // 3. Pessimistic row-level lock on referrer
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${referral.referrerId} FOR UPDATE`;

  // 4. Update Referral status to REFUNDED
  // Atomic conditional claim: transition from QUALIFIED -> REFUNDED
  const claim = await tx.referral.updateMany({
    where: { id: referral.id, status: "QUALIFIED" },
    data: { status: "REFUNDED" },
  });

  if (claim.count === 0) {
    return {
      reversed: false,
      reason: "ALREADY_REVERSED_CONCURRENTLY",
    };
  }

  // 5. Decrement referrer loyalty points
  await tx.user.update({
    where: { id: referral.referrerId },
    data: {
      loyaltyPoints: { decrement: pointsToReverse },
    },
  });

  // 6. Record immutable reversal in LoyaltyTransaction ledger
  await tx.loyaltyTransaction.create({
    data: {
      userId: referral.referrerId,
      pointsDelta: -pointsToReverse,
      type: "REVERSAL",
      source: "REFERRAL_REFUNDED",
      reference: referral.id,
      description: `Referral point reversal (-${pointsToReverse} pts) due to refunded subscription purchase (${reason || "Refunded"})`,
      adminActorId: adminUserId || null,
    },
  });

  // 7. Dispatch in-app notification to referrer
  await tx.notification.create({
    data: {
      userId: referral.referrerId,
      title: "Referral Reward Reversed",
      message: `A referral reward of ${pointsToReverse} loyalty points was reversed due to a refunded subscription purchase.`,
      type: "ACCOUNT",
      link: "/rewards",
      isPopup: false,
    },
  });

  return {
    reversed: true,
    pointsReversed: pointsToReverse,
    referrerId: referral.referrerId,
    referralId: referral.id,
  };
}
