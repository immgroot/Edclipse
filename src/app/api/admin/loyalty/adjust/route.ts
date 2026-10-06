import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createAuditLog } from "@/lib/auth-server";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const auth = await requireStaffCapability40("users.detail.loyalty.adjust_points");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json();
    const { userId, pointsDelta, reason } = body;

    if (!userId || typeof pointsDelta !== "number") {
      return NextResponse.json(
        { error: "userId and pointsDelta (number) are required." },
        { status: 400 }
      );
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!targetUser) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }

    const currentPoints = targetUser.loyaltyPoints || 0;
    const newPoints = Math.max(0, currentPoints + pointsDelta);
    const actualDelta = newPoints - currentPoints;

    await prisma.user.update({
      where: { id: targetUser.id },
      data: { loyaltyPoints: newPoints },
    });

    await prisma.loyaltyTransaction.create({
      data: {
        userId: targetUser.id,
        pointsDelta: actualDelta,
        type: "ADMIN_ADJUSTMENT",
        source: "ADMIN_PANEL",
        adminActorId: auth.user.id,
        description: reason?.trim() || `Manual adjustment by ${auth.user.name || "Administrator"}`,
      },
    });

    await createAuditLog({
      action: "ADMIN_ADJUST_LOYALTY_POINTS",
      userId: targetUser.id,
      adminId: auth.user.id,
      metadata: {
        pointsDelta: actualDelta,
        previousPoints: currentPoints,
        newPoints,
        reason,
      },
    });

    return NextResponse.json({
      success: true,
      newPointsBalance: newPoints,
      message: `Adjusted points by ${actualDelta >= 0 ? `+${actualDelta}` : actualDelta}. New balance: ${newPoints} points.`,
    });
  } catch (err) {
    console.error("Admin loyalty adjust error:", err);
    return NextResponse.json({ error: "Failed to adjust points." }, { status: 500 });
  }
}
