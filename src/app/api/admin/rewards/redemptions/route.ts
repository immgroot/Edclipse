import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffAnyPermission } from "@/lib/permissions/service";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await requireStaffAnyPermission(["payments.view", "orders.view", "subscriptions.view"]);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status");

    const where: any = {};
    if (status && status !== "ALL") {
      where.status = status;
    }

    const redemptions = await prisma.rewardRedemption.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            loyaltyPoints: true,
          },
        },
        reward: {
          select: {
            id: true,
            name: true,
            costPoints: true,
            rewardType: true,
            fulfillmentType: true,
            instructions: true,
          },
        },
      },
    });

    return NextResponse.json({ redemptions });
  } catch (err) {
    console.error("Admin redemptions fetch error:", err);
    return NextResponse.json({ error: "Failed to fetch redemptions" }, { status: 500 });
  }
}
