import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser } from "@/lib/auth-server";
import { getAppUrl } from "@/lib/app-url";

export const dynamic = "force-dynamic";

export async function GET() {
  const { user, error } = await requireActiveUser();
  if (error || !user) {
    const status = error === "ACCOUNT_PENDING" ? 403 : 401;
    return NextResponse.json({ error: error || "Unauthorized" }, { status });
  }

  try {
    const now = new Date();

    const [freshUser, transactions, referralsSent, rewards, activeSub, loyaltySetting, redemptions] =
      await Promise.all([
        prisma.user.findUnique({
          where: { id: user.id },
          select: {
            id: true,
            name: true,
            email: true,
            loyaltyPoints: true,
            referralCode: true,
            referredByCode: true,
          },
        }),
        prisma.loyaltyTransaction.findMany({
          where: { userId: user.id },
          orderBy: { createdAt: "desc" },
          take: 30,
        }),
        prisma.referral.findMany({
          where: { referrerId: user.id },
          include: {
            referredUser: {
              select: {
                name: true,
                createdAt: true,
              },
            },
          },
          orderBy: { createdAt: "desc" },
        }),
        prisma.reward.findMany({
          where: { status: "ACTIVE" },
          orderBy: [{ displayOrder: "asc" }, { costPoints: "asc" }],
        }),
        prisma.subscriptionPeriod.findFirst({
          where: {
            userId: user.id,
            status: "ACTIVE",
            expiresAt: { gt: now },
          },
          select: {
            id: true,
            expiresAt: true,
            offerNameSnapshot: true,
          },
        }),
        prisma.loyaltySetting.findUnique({
          where: { id: "default" },
        }),
        prisma.rewardRedemption.findMany({
          where: { userId: user.id },
          orderBy: { createdAt: "desc" },
          take: 20,
        }),
      ]);

    if (!freshUser) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const appUrl = getAppUrl();
    const referralLink = freshUser.referralCode
      ? `${appUrl}/register?ref=${encodeURIComponent(freshUser.referralCode)}`
      : null;

    const totalReferrals = referralsSent.length;
    const qualifiedReferrals = referralsSent.filter(
      (r) => r.status === "QUALIFIED" || r.status === "REWARDED"
    ).length;
    const pendingReferrals = referralsSent.filter((r) => r.status === "PENDING").length;

    return NextResponse.json({
      loyaltyPoints: freshUser.loyaltyPoints || 0,
      referralCode: freshUser.referralCode,
      referralLink,
      referredByCode: freshUser.referredByCode,
      hasActiveSubscription: Boolean(activeSub),
      activeSubscriptionExpiresAt: activeSub?.expiresAt || null,
      loyaltySetting: {
        referralProgramEnabled: loyaltySetting ? loyaltySetting.referralProgramEnabled : true,
        pointsPerQualifiedReferral: loyaltySetting ? loyaltySetting.pointsPerQualifiedReferral : 50,
      },
      stats: {
        totalReferrals,
        qualifiedReferrals,
        pendingReferrals,
      },
      referrals: referralsSent.map((r) => ({
        id: r.id,
        referredUserName: r.referredUser?.name || "Student",
        status: r.status,
        createdAt: r.createdAt,
        rewardIssuedAt: r.rewardIssuedAt,
      })),
      transactions,
      rewards,
      redemptions,
    });
  } catch (err) {
    console.error("Fetch loyalty data error:", err);
    return NextResponse.json({ error: "Failed to load loyalty details." }, { status: 500 });
  }
}
