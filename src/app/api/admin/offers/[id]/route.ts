import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createAuditLog } from "@/lib/auth-server";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffCapability40("commerce.offers.view");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;

  try {
    const offer = await prisma.offer.findUnique({
      where: { id },
      include: {
        _count: {
          select: { subscriptions: true },
        },
      },
    });

    if (!offer) {
      return NextResponse.json({ error: "Offer not found." }, { status: 404 });
    }

    return NextResponse.json({ offer });
  } catch (err) {
    console.error("Fetch offer error:", err);
    return NextResponse.json({ error: "Failed to fetch offer." }, { status: 500 });
  }
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffCapability40("commerce.offers.edit");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;

  try {
    const body = await req.json();
    const {
      name,
      studentDescription,
      internalDescription,
      badge,
      status,
      durationDays,
      baseAllowance,
      bonusAllowance,
      priceMinor,
      currency,
      bonusLoyaltyPoints,
      eligibility,
      startDate,
      endDate,
      maxRedemptions,
      perUserLimit,
    } = body;

    const existing = await prisma.offer.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Offer not found." }, { status: 404 });
    }

    const updated = await prisma.offer.update({
      where: { id },
      data: {
        name: name !== undefined ? String(name).trim() : existing.name,
        studentDescription: studentDescription !== undefined ? (studentDescription?.trim() || null) : existing.studentDescription,
        internalDescription: internalDescription !== undefined ? (internalDescription?.trim() || null) : existing.internalDescription,
        badge: badge !== undefined ? (badge?.trim() || null) : existing.badge,
        status: status && ["DRAFT", "ACTIVE", "PAUSED", "ARCHIVED"].includes(status) ? status : existing.status,
        durationDays: durationDays !== undefined ? Number(durationDays) : existing.durationDays,
        baseAllowance: baseAllowance !== undefined ? Number(baseAllowance) : existing.baseAllowance,
        bonusAllowance: bonusAllowance !== undefined ? Number(bonusAllowance) : existing.bonusAllowance,
        priceMinor: priceMinor !== undefined ? Number(priceMinor) : existing.priceMinor,
        currency: currency !== undefined ? currency : existing.currency,
        bonusLoyaltyPoints: bonusLoyaltyPoints !== undefined ? Number(bonusLoyaltyPoints) : existing.bonusLoyaltyPoints,
        eligibility: eligibility && ["FIRST_SUBSCRIPTION_ONLY", "RETURNING_SUBSCRIBERS", "EVERYONE"].includes(eligibility)
          ? eligibility
          : existing.eligibility,
        startDate: startDate !== undefined ? (startDate ? new Date(startDate) : null) : existing.startDate,
        endDate: endDate !== undefined ? (endDate ? new Date(endDate) : null) : existing.endDate,
        maxRedemptions: maxRedemptions !== undefined ? (maxRedemptions ? Number(maxRedemptions) : null) : existing.maxRedemptions,
        perUserLimit: perUserLimit !== undefined ? Number(perUserLimit) : existing.perUserLimit,
      },
    });

    await createAuditLog({
      action: "OFFER_UPDATED",
      adminId: auth.user.id,
      metadata: {
        offerId: id,
        changes: body,
      },
    });

    return NextResponse.json({ success: true, offer: updated });
  } catch (err) {
    console.error("Update offer error:", err);
    return NextResponse.json({ error: "Failed to update offer." }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffCapability40("commerce.offers.delete");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;

  try {
    const existing = await prisma.offer.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Offer not found." }, { status: 404 });
    }

    // Soft archive offer so historical records remain intact
    const archived = await prisma.offer.update({
      where: { id },
      data: { status: "ARCHIVED" },
    });

    await createAuditLog({
      action: "OFFER_ARCHIVED",
      adminId: auth.user.id,
      metadata: { offerId: id, name: existing.name },
    });

    return NextResponse.json({ success: true, offer: archived });
  } catch (err) {
    console.error("Archive offer error:", err);
    return NextResponse.json({ error: "Failed to archive offer." }, { status: 500 });
  }
}
