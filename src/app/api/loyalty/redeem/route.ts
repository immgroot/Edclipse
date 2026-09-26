import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser, createAuditLog } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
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

    const freshUser = await prisma.user.findUnique({
      where: { id: user.id },
      include: {
        subscriptionPeriods: {
          where: { status: "ACTIVE" },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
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
    const newPoints = freshUser.loyaltyPoints - reward.costPoints;

    // 1. Deduct points & record loyalty transaction
    await prisma.user.update({
      where: { id: freshUser.id },
      data: { loyaltyPoints: newPoints },
    });

    await prisma.loyaltyTransaction.create({
      data: {
        userId: freshUser.id,
        pointsDelta: -reward.costPoints,
        type: "REWARD_REDEMPTION",
        source: "REWARD_CATALOG",
        reference: reward.id,
        description: `Redeemed reward: ${reward.name}`,
      },
    });

    // 2. Apply Reward Benefit
    const activeSub = freshUser.subscriptionPeriods[0];
    const isSubActive = activeSub && new Date(activeSub.expiresAt) > now;

    if (reward.rewardType === "FREE_SUBSCRIPTION") {
      const durationDays = reward.value || 45;

      if (isSubActive) {
        // Extend existing subscription
        const baseTime = new Date(activeSub.expiresAt).getTime();
        const newExpiry = new Date(baseTime + durationDays * 24 * 60 * 60 * 1000);

        await prisma.subscriptionPeriod.update({
          where: { id: activeSub.id },
          data: { expiresAt: newExpiry },
        });

        await prisma.user.update({
          where: { id: freshUser.id },
          data: { membershipExpiresAt: newExpiry },
        });
      } else {
        // Create new active subscription period
        const expiresAt = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000);
        const allowance = 3;

        await prisma.subscriptionPeriod.create({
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

        await prisma.user.update({
          where: { id: freshUser.id },
          data: {
            membershipType: "NORMAL",
            membershipStartedAt: now,
            membershipExpiresAt: expiresAt,
            freeCourseAllowance: allowance,
          },
        });
      }
    } else if (reward.rewardType === "BONUS_COURSE_ALLOWANCE") {
      const bonusCourses = reward.value || 1;

      await prisma.user.update({
        where: { id: freshUser.id },
        data: {
          freeCourseAllowance: { increment: bonusCourses },
        },
      });

      if (isSubActive) {
        await prisma.subscriptionPeriod.update({
          where: { id: activeSub.id },
          data: {
            bonusAllowanceSnapshot: { increment: bonusCourses },
            totalAllowanceSnapshot: { increment: bonusCourses },
          },
        });
      }
    }

    await createAuditLog({
      action: "REWARD_REDEEMED",
      userId: freshUser.id,
      metadata: {
        rewardId: reward.id,
        rewardName: reward.name,
        rewardType: reward.rewardType,
        costPoints: reward.costPoints,
        newPointsBalance: newPoints,
      },
    });

    return NextResponse.json({
      success: true,
      message: `Successfully redeemed ${reward.name}!`,
      newPointsBalance: newPoints,
    });
  } catch (err) {
    console.error("Redeem reward error:", err);
    return NextResponse.json({ error: "Failed to redeem reward." }, { status: 500 });
  }
}
