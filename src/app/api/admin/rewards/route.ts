import { isPlatformStaffRole } from "@/lib/types";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { createAuditLog } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session || !isPlatformStaffRole(session.role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const rewards = await prisma.reward.findMany({
      orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
      include: {
        _count: {
          select: { redemptions: true },
        },
      },
    });

    return NextResponse.json({ rewards });
  } catch (err) {
    console.error("Admin rewards fetch error:", err);
    return NextResponse.json({ error: "Failed to fetch rewards" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session || !isPlatformStaffRole(session.role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const {
      name,
      description,
      costPoints,
      rewardType = "CUSTOM",
      fulfillmentType = "MANUAL",
      durationDays = 45,
      courseAllowance = 3,
      instructions,
      displayOrder = 0,
      maxRedemptions,
      icon,
      status = "ACTIVE",
    } = body;

    if (!name || typeof name !== "string" || !name.trim()) {
      return NextResponse.json({ error: "Reward name is required." }, { status: 400 });
    }

    const points = Number(costPoints);
    if (isNaN(points) || points <= 0) {
      return NextResponse.json({ error: "Points cost must be a positive number." }, { status: 400 });
    }

    const reward = await prisma.reward.create({
      data: {
        name: name.trim(),
        description: description ? description.trim() : null,
        costPoints: points,
        rewardType,
        fulfillmentType,
        durationDays: Number(durationDays) || 45,
        courseAllowance: Number(courseAllowance) || 3,
        instructions: instructions ? instructions.trim() : null,
        displayOrder: Number(displayOrder) || 0,
        maxRedemptions: maxRedemptions ? Number(maxRedemptions) : null,
        icon: icon || null,
        status,
      },
    });

    await createAuditLog({
      action: "ADMIN_CREATE_REWARD",
      userId: session.userId,
      metadata: {
        rewardId: reward.id,
        name: reward.name,
        costPoints: reward.costPoints,
        rewardType: reward.rewardType,
        fulfillmentType: reward.fulfillmentType,
      },
    });

    return NextResponse.json({ success: true, reward }, { status: 201 });
  } catch (err) {
    console.error("Admin reward creation error:", err);
    return NextResponse.json({ error: "Failed to create reward" }, { status: 500 });
  }
}
