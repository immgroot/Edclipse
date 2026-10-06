import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createAuditLog } from "@/lib/auth-server";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireStaffCapability40("commerce.offers.view");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const offers = await prisma.offer.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        _count: {
          select: { subscriptions: true },
        },
      },
    });

    return NextResponse.json({ offers });
  } catch (err) {
    console.error("Fetch offers error:", err);
    return NextResponse.json({ error: "Failed to fetch offers." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireStaffCapability40("commerce.offers.create");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json();
    const {
      name,
      studentDescription,
      internalDescription,
      badge,
      status = "ACTIVE",
      durationDays = 45,
      baseAllowance = 3,
      bonusAllowance = 0,
      priceMinor = 0,
      currency = "USD",
      bonusLoyaltyPoints = 0,
      eligibility = "EVERYONE",
      startDate,
      endDate,
      maxRedemptions,
      perUserLimit = 1,
    } = body;

    if (!name || typeof name !== "string" || !name.trim()) {
      return NextResponse.json({ error: "Offer name is required." }, { status: 400 });
    }

    const offer = await prisma.offer.create({
      data: {
        name: name.trim(),
        studentDescription: studentDescription?.trim() || null,
        internalDescription: internalDescription?.trim() || null,
        badge: badge?.trim() || null,
        status: ["DRAFT", "ACTIVE", "PAUSED", "ARCHIVED"].includes(status) ? status : "ACTIVE",
        durationDays: Number(durationDays) || 45,
        baseAllowance: Number(baseAllowance) || 3,
        bonusAllowance: Number(bonusAllowance) || 0,
        priceMinor: Number(priceMinor) || 0,
        currency: currency || "USD",
        bonusLoyaltyPoints: Number(bonusLoyaltyPoints) || 0,
        eligibility: ["FIRST_SUBSCRIPTION_ONLY", "RETURNING_SUBSCRIBERS", "EVERYONE"].includes(
          eligibility
        )
          ? eligibility
          : "EVERYONE",
        startDate: startDate ? new Date(startDate) : null,
        endDate: endDate ? new Date(endDate) : null,
        maxRedemptions: maxRedemptions ? Number(maxRedemptions) : null,
        perUserLimit: Number(perUserLimit) || 1,
      },
    });

    await createAuditLog({
      action: "OFFER_CREATED",
      adminId: auth.user.id,
      metadata: {
        offerId: offer.id,
        name: offer.name,
        durationDays: offer.durationDays,
        baseAllowance: offer.baseAllowance,
        bonusAllowance: offer.bonusAllowance,
        priceMinor: offer.priceMinor,
      },
    });

    return NextResponse.json({ success: true, offer }, { status: 201 });
  } catch (err) {
    console.error("Create offer error:", err);
    return NextResponse.json({ error: "Failed to create offer." }, { status: 500 });
  }
}
