import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await getSession();
    let hasPriorSubscriptions = false;
    let hasActiveSubscription = false;

    if (session?.userId) {
      const [subsCount, activeSub] = await Promise.all([
        prisma.subscriptionPeriod.count({
          where: { userId: session.userId },
        }),
        prisma.subscriptionPeriod.findFirst({
          where: {
            userId: session.userId,
            status: "ACTIVE",
            expiresAt: { gt: new Date() },
          },
        }),
      ]);

      hasPriorSubscriptions = subsCount > 0;
      hasActiveSubscription = Boolean(activeSub);
    }

    const eligibleList = hasPriorSubscriptions
      ? ["RETURNING_SUBSCRIBERS", "EVERYONE"]
      : ["FIRST_SUBSCRIPTION_ONLY", "EVERYONE"];

    const now = new Date();
    const offers = await prisma.offer.findMany({
      where: {
        status: "ACTIVE",
        eligibility: { in: eligibleList },
        OR: [
          { startDate: null },
          { startDate: { lte: now } },
        ],
        AND: [
          {
            OR: [
              { endDate: null },
              { endDate: { gte: now } },
            ],
          },
        ],
      },
      orderBy: { priceMinor: "asc" },
    });

    return NextResponse.json({
      offers,
      hasActiveSubscription,
      hasPriorSubscriptions,
    });
  } catch (err) {
    console.error("Fetch available offers error:", err);
    return NextResponse.json({ error: "Failed to load offers." }, { status: 500 });
  }
}
