import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffAnyPermission, requireStaffPermission } from "@/lib/permissions/service";
import { createAuditLog } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffAnyPermission(["payments.view", "orders.view", "settings.view"]);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;

  try {
    const reward = await prisma.reward.findUnique({
      where: { id },
      include: {
        _count: {
          select: { redemptions: true },
        },
      },
    });

    if (!reward) {
      return NextResponse.json({ error: "Reward not found" }, { status: 404 });
    }

    return NextResponse.json({ reward });
  } catch (err) {
    console.error("Admin get reward error:", err);
    return NextResponse.json({ error: "Failed to fetch reward" }, { status: 500 });
  }
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffPermission("settings.manage");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;

  try {
    const body = await req.json();
    const {
      name,
      description,
      costPoints,
      rewardType,
      fulfillmentType,
      durationDays,
      courseAllowance,
      instructions,
      displayOrder,
      maxRedemptions,
      icon,
      status,
    } = body;

    const existing = await prisma.reward.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Reward not found" }, { status: 404 });
    }

    const updated = await prisma.reward.update({
      where: { id },
      data: {
        name: typeof name === "string" && name.trim() ? name.trim() : undefined,
        description: description !== undefined ? (description ? description.trim() : null) : undefined,
        costPoints: typeof costPoints === "number" && costPoints > 0 ? costPoints : undefined,
        rewardType: typeof rewardType === "string" ? rewardType : undefined,
        fulfillmentType: typeof fulfillmentType === "string" ? fulfillmentType : undefined,
        durationDays: typeof durationDays === "number" ? durationDays : undefined,
        courseAllowance: typeof courseAllowance === "number" ? courseAllowance : undefined,
        instructions: instructions !== undefined ? (instructions ? instructions.trim() : null) : undefined,
        displayOrder: typeof displayOrder === "number" ? displayOrder : undefined,
        maxRedemptions: maxRedemptions !== undefined ? (maxRedemptions ? Number(maxRedemptions) : null) : undefined,
        icon: icon !== undefined ? icon : undefined,
        status: typeof status === "string" ? status : undefined,
      },
    });

    await createAuditLog({
      action: "ADMIN_UPDATE_REWARD",
      userId: auth.user.id,
      metadata: {
        rewardId: updated.id,
        name: updated.name,
        costPoints: updated.costPoints,
        status: updated.status,
      },
    });

    return NextResponse.json({ success: true, reward: updated });
  } catch (err) {
    console.error("Admin update reward error:", err);
    return NextResponse.json({ error: "Failed to update reward" }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffPermission("settings.manage");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;

  try {
    const existing = await prisma.reward.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Reward not found" }, { status: 404 });
    }

    // Soft archive: Never delete rewards to preserve historical redemptions
    const archived = await prisma.reward.update({
      where: { id },
      data: { status: "ARCHIVED" },
    });

    await createAuditLog({
      action: "ADMIN_ARCHIVE_REWARD",
      userId: auth.user.id,
      metadata: {
        rewardId: archived.id,
        name: archived.name,
      },
    });

    return NextResponse.json({
      success: true,
      message: `Reward "${archived.name}" has been archived.`,
      reward: archived,
    });
  } catch (err) {
    console.error("Admin archive reward error:", err);
    return NextResponse.json({ error: "Failed to archive reward" }, { status: 500 });
  }
}
