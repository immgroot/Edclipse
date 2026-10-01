import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getResolvedComparisonMatrix } from "@/lib/membership-comparison";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await getSession();
    let currentTierId: string | null = null;
    let pricingRegion: string = "GLOBAL";

    if (session?.userId) {
      const user = await prisma.user.findUnique({
        where: { id: session.userId },
        select: { pricingRegion: true },
      });
      if (user?.pricingRegion) {
        pricingRegion = user.pricingRegion;
      }

      const activeSub = await prisma.subscriptionPeriod.findFirst({
        where: {
          userId: session.userId,
          status: "ACTIVE",
          expiresAt: { gt: new Date() },
        },
        select: { tierId: true },
      });
      if (activeSub?.tierId) {
        currentTierId = activeSub.tierId;
      }
    }

    const matrix = await getResolvedComparisonMatrix({
      pricingRegion,
      currentTierId,
    });

    return NextResponse.json(
      { success: true, matrix },
      {
        headers: {
          "Cache-Control": "private, no-cache, no-store, max-age=0, must-revalidate",
        },
      }
    );
  } catch (error) {
    console.error("GET /api/membership-comparison error:", error);
    return NextResponse.json(
      { error: "Failed to load membership comparison" },
      { status: 500 }
    );
  }
}
