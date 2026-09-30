import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser, createAuditLog } from "@/lib/auth-server";
import { requireFeature } from "@/lib/features/service";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const gate = await requireFeature("feature.rewards");
  if (!gate.allowed) return gate.response;

  const { user, error } = await requireActiveUser();
  if (error || !user) {
    const status = error === "ACCOUNT_PENDING" ? 403 : 401;
    return NextResponse.json({ error: error || "Unauthorized access." }, { status });
  }

  try {
    const body = await req.json();
    const { rewardId } = body;

    if (!rewardId) {
      return NextResponse.json({ error: "rewardId is required." }, { status: 400 });
    }

    const reward = await prisma.reward.findUnique({
      where: { id: rewardId },
    });

    if (!reward || reward.status !== "ACTIVE") {
      return NextResponse.json({ error: "Reward is not available." }, { status: 404 });
    }

    if (reward.maxRedemptions && reward.redemptionCount >= reward.maxRedemptions) {
      return NextResponse.json(
        { error: "This reward has reached its maximum redemption limit." },
        { status: 400 }
      );
    }

    const freshUser = await prisma.user.findUnique({
      where: { id: user.id },
      select: {
        id: true,
        email: true,
        name: true,
        loyaltyPoints: true,
      },
    });

    if (!freshUser) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }

    if (freshUser.loyaltyPoints < reward.costPoints) {
      return NextResponse.json(
        {
          error: `Insufficient points. You need ${reward.costPoints} points, but have ${freshUser.loyaltyPoints}.`,
        },
        { status: 400 }
      );
    }

    const now = new Date();

    // 1. Anti-Stacking Rule for Subscriptions: Cannot redeem Free Subscription if already holding an active subscription
    if (reward.rewardType === "FREE_SUBSCRIPTION") {
      const activeSub = await prisma.subscriptionPeriod.findFirst({
        where: {
          userId: freshUser.id,
          status: "ACTIVE",
          expiresAt: { gt: now },
        },
      });

      if (activeSub) {
        return NextResponse.json(
          {
            error:
              "You currently have an active subscription. You can redeem this reward once your current subscription expires.",
            code: "ACTIVE_SUBSCRIPTION_EXISTS",
            activeSubscriptionExpiresAt: activeSub.expiresAt,
          },
          { status: 400 }
        );
      }
    }

    const newPointsBalance = freshUser.loyaltyPoints - reward.costPoints;

    // 2. Atomic Transaction Execution
    const result = await prisma.$transaction(async (tx) => {
      // Deduct points from user
      await tx.user.update({
        where: { id: freshUser.id },
        data: { loyaltyPoints: newPointsBalance },
      });

      // Record loyalty ledger transaction
      await tx.loyaltyTransaction.create({
        data: {
          userId: freshUser.id,
          pointsDelta: -reward.costPoints,
          type: "REWARD_REDEMPTION",
          source: "REWARD_CATALOG",
          reference: reward.id,
          description: `Redeemed reward: ${reward.name}`,
        },
      });

      // Increment redemption count
      await tx.reward.update({
        where: { id: reward.id },
        data: { redemptionCount: { increment: 1 } },
      });

      let subscriptionPeriodId: string | null = null;

      // Handle Automatic Free Subscription
      if (reward.rewardType === "FREE_SUBSCRIPTION") {
        const durationDays = reward.durationDays || reward.value || 45;
        const allowance = reward.courseAllowance || 3;
        const expiresAt = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000);

        const newSub = await tx.subscriptionPeriod.create({
          data: {
            userId: freshUser.id,
            status: "ACTIVE",
            startedAt: now,
            expiresAt,
            offerNameSnapshot: reward.name,
            durationDaysSnapshot: durationDays,
            baseAllowanceSnapshot: allowance,
            bonusAllowanceSnapshot: 0,
            totalAllowanceSnapshot: allowance,
            priceSnapshot: 0,
            currencySnapshot: "USD",
            source: "REWARD_REDEMPTION",
            notes: `Redeemed via loyalty points: ${reward.name}`,
          },
        });

        subscriptionPeriodId = newSub.id;

        await tx.user.update({
          where: { id: freshUser.id },
          data: {
            membershipType: "NORMAL",
            membershipStartedAt: now,
            membershipExpiresAt: expiresAt,
            freeCourseAllowance: allowance,
          },
        });
      }

      // Determine fulfillment status
      const isManual = reward.fulfillmentType === "MANUAL" || reward.rewardType === "CUSTOM";
      const redemptionStatus = isManual ? "PENDING_FULFILLMENT" : "FULFILLED";

      // Create authoritative RewardRedemption record
      const redemption = await tx.rewardRedemption.create({
        data: {
          userId: freshUser.id,
          rewardId: reward.id,
          pointsSpent: reward.costPoints,
          rewardNameSnapshot: reward.name,
          rewardTypeSnapshot: reward.rewardType,
          fulfillmentType: reward.fulfillmentType || (isManual ? "MANUAL" : "AUTOMATIC"),
          status: redemptionStatus,
          fulfilledAt: isManual ? null : now,
          subscriptionPeriodId,
        },
      });

      return { redemption, isManual };
    });

    await createAuditLog({
      action: "REWARD_REDEEMED",
      userId: freshUser.id,
      metadata: {
        rewardId: reward.id,
        rewardName: reward.name,
        rewardType: reward.rewardType,
        costPoints: reward.costPoints,
        newPointsBalance,
        redemptionId: result.redemption.id,
        fulfillmentType: result.redemption.fulfillmentType,
        status: result.redemption.status,
      },
    });

    const successMessage = result.isManual
      ? `Successfully redeemed ${reward.name}! Your request has been queued for fulfillment.`
      : `Successfully redeemed ${reward.name}! Your new 45-day subscription is active.`;

    return NextResponse.json({
      success: true,
      message: successMessage,
      newPointsBalance,
      redemption: result.redemption,
    });
  } catch (err) {
    console.error("Redeem reward error:", err);
    return NextResponse.json({ error: "Failed to redeem reward." }, { status: 500 });
  }
}
