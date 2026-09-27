import { isPlatformStaffRole } from "@/lib/types";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session || !isPlatformStaffRole(session.role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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
