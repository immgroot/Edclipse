import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser, createAuditLog } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireActiveUser();
  if (error || !user) {
    const status = error === "ACCOUNT_PENDING" ? 403 : 401;
    return NextResponse.json({ error: error || "Unauthorized access." }, { status });
  }

  const { id: offerId } = await params;

  try {
    const offer = await prisma.offer.findUnique({
      where: { id: offerId },
    });

    if (!offer || offer.status !== "ACTIVE") {
      return NextResponse.json(
        { error: "Offer is not available or has expired." },
        { status: 404 }
      );
    }

    const now = new Date();

    // 1. Strict Anti-Stacking Rule: Exactly ONE Active Subscription
    const activeSub = await prisma.subscriptionPeriod.findFirst({
      where: {
        userId: user.id,
        status: "ACTIVE",
        expiresAt: { gt: now },
      },
    });

    if (activeSub) {
      return NextResponse.json(
        {
          error: "An active membership subscription already exists. Early renewal or stacking is not permitted.",
          code: "ACTIVE_SUBSCRIPTION_EXISTS",
          activeSubscriptionExpiresAt: activeSub.expiresAt,
        },
        { status: 400 }
      );
    }

    // 2. Check Eligibility
    const priorSubscriptionsCount = await prisma.subscriptionPeriod.count({
      where: { userId: user.id },
    });

    if (offer.eligibility === "FIRST_SUBSCRIPTION_ONLY" && priorSubscriptionsCount > 0) {
      return NextResponse.json(
        {
          error: "The Welcome Offer is only available for your first subscription period.",
          code: "INELIGIBLE_FOR_OFFER",
        },
        { status: 400 }
      );
    }

    if (offer.eligibility === "RETURNING_SUBSCRIBERS" && priorSubscriptionsCount === 0) {
      return NextResponse.json(
        {
          error: "This offer is reserved for returning subscribers.",
          code: "INELIGIBLE_FOR_OFFER",
        },
        { status: 400 }
      );
    }

    // 3. Per-User Limit
    const userRedemptions = await prisma.subscriptionPeriod.count({
      where: { userId: user.id, offerId: offer.id },
    });

    if (userRedemptions >= offer.perUserLimit) {
      return NextResponse.json(
        { error: "You have reached the maximum allowed activations for this offer." },
        { status: 400 }
      );
    }

    // 4. Max Redemptions
    if (offer.maxRedemptions && offer.redemptionCount >= offer.maxRedemptions) {
      return NextResponse.json(
        { error: "This promotion has reached its redemption limit." },
        { status: 400 }
      );
    }

    // 5. Create immutable SubscriptionPeriod benefit snapshot
    const durationDays = offer.durationDays || 45;
    const expiresAt = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000);
    const totalAllowance = offer.baseAllowance + offer.bonusAllowance;

    const subscriptionPeriod = await prisma.subscriptionPeriod.create({
      data: {
        userId: user.id,
        offerId: offer.id,
        status: "ACTIVE",
        startedAt: now,
        expiresAt,
        offerNameSnapshot: offer.name,
        durationDaysSnapshot: durationDays,
        baseAllowanceSnapshot: offer.baseAllowance,
        bonusAllowanceSnapshot: offer.bonusAllowance,
        totalAllowanceSnapshot: totalAllowance,
        priceSnapshot: offer.priceMinor,
        currencySnapshot: offer.currency,
        source: "PURCHASE",
        notes: `Subscription activated under ${offer.name}`,
      },
    });

    // 6. Update User Membership & Free Course Allowance
    await prisma.user.update({
      where: { id: user.id },
      data: {
        membershipType: "NORMAL",
        membershipStartedAt: now,
        membershipExpiresAt: expiresAt,
        freeCourseAllowance: totalAllowance,
      },
    });

    // 7. Increment offer redemption count
    await prisma.offer.update({
      where: { id: offer.id },
      data: { redemptionCount: { increment: 1 } },
    });

    // 8. Award loyalty points to student if offer includes bonus points
    if (offer.bonusLoyaltyPoints > 0) {
      await prisma.user.update({
        where: { id: user.id },
        data: { loyaltyPoints: { increment: offer.bonusLoyaltyPoints } },
      });

      await prisma.loyaltyTransaction.create({
        data: {
          userId: user.id,
          pointsDelta: offer.bonusLoyaltyPoints,
          type: "PROMOTION_BONUS",
          source: "OFFER_BONUS",
          reference: offer.id,
          description: `Loyalty bonus points for subscribing to ${offer.name}`,
        },
      });
    }

    // 9. Referral Qualification: Qualifying subscription activation (once per referred user)
    const loyaltySetting = await prisma.loyaltySetting.findUnique({
      where: { id: "default" },
    });

    const isReferralEnabled = loyaltySetting ? loyaltySetting.referralProgramEnabled : true;
    const pointsToAward = loyaltySetting ? loyaltySetting.pointsPerQualifiedReferral : 50;

    const pendingReferral = await prisma.referral.findFirst({
      where: {
        referredUserId: user.id,
        status: "PENDING",
      },
    });

    if (pendingReferral && isReferralEnabled && pointsToAward > 0) {
      await prisma.referral.update({
        where: { id: pendingReferral.id },
        data: {
          status: "QUALIFIED",
          rewardIssuedAt: now,
        },
      });

      // Award configured loyalty points to referrer
      await prisma.user.update({
        where: { id: pendingReferral.referrerId },
        data: { loyaltyPoints: { increment: pointsToAward } },
      });

      await prisma.loyaltyTransaction.create({
        data: {
          userId: pendingReferral.referrerId,
          pointsDelta: pointsToAward,
          type: "REFERRAL_REWARD",
          source: "REFERRAL",
          reference: subscriptionPeriod.id,
          description: `Referral reward points (${pointsToAward} pts) for qualified subscription by student ${user.name || user.email}`,
        },
      });
    } else if (pendingReferral && !isReferralEnabled) {
      await prisma.referral.update({
        where: { id: pendingReferral.id },
        data: {
          status: "QUALIFIED",
        },
      });
    }

    await createAuditLog({
      action: "STUDENT_SUBSCRIBE_OFFER",
      userId: user.id,
      metadata: {
        offerId: offer.id,
        offerName: offer.name,
        subscriptionPeriodId: subscriptionPeriod.id,
        expiresAt,
        totalAllowance,
      },
    });

    return NextResponse.json(
      {
        success: true,
        message: `Successfully subscribed to ${offer.name}!`,
        subscriptionPeriod,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Subscribe offer error:", err);
    return NextResponse.json({ error: "Failed to process subscription." }, { status: 500 });
  }
}
