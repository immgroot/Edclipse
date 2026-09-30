import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser, createAuditLog } from "@/lib/auth-server";
import { generateOrderNumber } from "@/lib/order-utils";
import { requireFeature } from "@/lib/features/service";

export const dynamic = "force-dynamic";

/**
 * POST /api/offers/[id]/quick-purchase
 * Generates an external Payment Request (Order).
 * Strictly snapshots offer benefits and creates an AWAITING_PAYMENT record.
 * IMPORTANT: This does NOT activate membership!
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const gate = await requireFeature("feature.subscriptions");
  if (!gate.allowed) return gate.response;

  const { user, error } = await requireActiveUser();
  if (error || !user) {
    const status = error === "ACCOUNT_PENDING" ? 403 : 401;
    return NextResponse.json({ error: error || "Unauthorized access." }, { status });
  }

  const { id: offerId } = await params;
  const now = new Date();

  try {
    const offer = await prisma.offer.findUnique({
      where: { id: offerId },
    });

    if (!offer || offer.status !== "ACTIVE") {
      return NextResponse.json(
        { error: "Offer is not available or has expired." },
        { status: 404 }
      );
    }

    // Check date windows
    if (offer.startDate && now < offer.startDate) {
      return NextResponse.json(
        { error: "This offer promotion has not started yet." },
        { status: 400 }
      );
    }
    if (offer.endDate && now > offer.endDate) {
      return NextResponse.json(
        { error: "This offer promotion has concluded." },
        { status: 400 }
      );
    }

    // 1. Strict Anti-Stacking Rule: Exactly ONE Active Subscription
    const activeSub = await prisma.subscriptionPeriod.findFirst({
      where: {
        userId: user.id,
        status: "ACTIVE",
        expiresAt: { gt: now },
      },
    });

    if (activeSub) {
      return NextResponse.json(
        {
          error: "An active membership subscription already exists. Early renewal or stacking is not permitted.",
          code: "ACTIVE_SUBSCRIPTION_EXISTS",
          activeSubscriptionExpiresAt: activeSub.expiresAt,
        },
        { status: 400 }
      );
    }

    // 2. Check Eligibility (FIRST_SUBSCRIPTION_ONLY & RETURNING_SUBSCRIBERS)
    const priorSubscriptionsCount = await prisma.subscriptionPeriod.count({
      where: { userId: user.id },
    });

    if (offer.eligibility === "FIRST_SUBSCRIPTION_ONLY" && priorSubscriptionsCount > 0) {
      return NextResponse.json(
        {
          error: "The Welcome Offer is only available for your first subscription period.",
          code: "INELIGIBLE_FOR_OFFER",
        },
        { status: 400 }
      );
    }

    if (offer.eligibility === "RETURNING_SUBSCRIBERS" && priorSubscriptionsCount === 0) {
      return NextResponse.json(
        {
          error: "This offer is reserved for returning subscribers.",
          code: "INELIGIBLE_FOR_OFFER",
        },
        { status: 400 }
      );
    }

    // 3. Per-User Limit
    const userRedemptions = await prisma.subscriptionPeriod.count({
      where: { userId: user.id, offerId: offer.id },
    });

    if (userRedemptions >= offer.perUserLimit) {
      return NextResponse.json(
        { error: "You have reached the maximum allowed activations for this offer." },
        { status: 400 }
      );
    }

    // 4. Max Redemptions
    if (offer.maxRedemptions && offer.redemptionCount >= offer.maxRedemptions) {
      return NextResponse.json(
        { error: "This promotion has reached its maximum global redemption limit." },
        { status: 400 }
      );
    }

    // 5. Invariant Check: Exactly ONE active pending subscription order for this offer
    const existingPendingOrder = await prisma.payment.findFirst({
      where: {
        userId: user.id,
        offerId: offer.id,
        status: { in: ["AWAITING_PAYMENT", "SUBMITTED", "UNDER_REVIEW"] },
      },
      orderBy: { createdAt: "desc" },
    });

    if (existingPendingOrder) {
      const siteSetting = await prisma.siteSetting.findUnique({
        where: { id: "default" },
      });

      return NextResponse.json({
        success: true,
        duplicateBlocked: true,
        message: `You already have an active pending order (${existingPendingOrder.orderNumber}) for this offer.`,
        order: {
          id: existingPendingOrder.id,
          orderNumber: existingPendingOrder.orderNumber,
          offerName: existingPendingOrder.offerNameSnapshot || offer.name,
          amountMinor: existingPendingOrder.amountMinor,
          amountFormatted: `$${(existingPendingOrder.amountMinor / 100).toFixed(2)}`,
          currency: existingPendingOrder.currency || "USD",
          durationDays: existingPendingOrder.durationDaysSnapshot || offer.durationDays,
          courseAllowance: existingPendingOrder.allowanceSnapshot || (offer.baseAllowance + offer.bonusAllowance),
          loyaltyBonus: existingPendingOrder.loyaltyBonusSnapshot || offer.bonusLoyaltyPoints,
          status: existingPendingOrder.status,
          createdAt: existingPendingOrder.createdAt,
        },
        discordSupportUrl: siteSetting?.discordSupportUrl || "https://discord.gg/edclipse",
        paymentInstructions: siteSetting?.paymentInstructions || "Complete your external payment and open an Edclipse Discord payment ticket.",
        paymentTicketInstructions: siteSetting?.paymentTicketInstructions || "Send your Order ID and attach your payment receipt in the Discord ticket.",
      });
    }

    // 6. Generate secure unique human-readable Order ID
    const orderId = generateOrderNumber("EDC-SUB");
    const durationDays = offer.durationDays || 45;
    const totalAllowance = offer.baseAllowance + offer.bonusAllowance;

    // 7. Create Payment Request snapshot (AWAITING_PAYMENT, does NOT activate membership)
    const payment = await prisma.payment.create({
      data: {
        userId: user.id,
        orderNumber: orderId,
        offerId: offer.id,
        offerNameSnapshot: offer.name,
        regularPriceSnapshot: offer.priceMinor,
        purchasePriceSnapshot: offer.priceMinor,
        durationDaysSnapshot: durationDays,
        allowanceSnapshot: totalAllowance,
        loyaltyBonusSnapshot: offer.bonusLoyaltyPoints,
        amountMinor: offer.priceMinor,
        currency: offer.currency || "USD",
        purpose: "SUBSCRIPTION_PURCHASE",
        status: "AWAITING_PAYMENT",
        paymentMethod: "EXTERNAL",
        notes: `External Quick Purchase order request for ${offer.name} (${orderId})`,
      },
    });

    // 7. Create Student Notification
    await prisma.notification.create({
      data: {
        userId: user.id,
        title: "Payment Request Created",
        message: `Order ${orderId} for ${offer.name} ($${(offer.priceMinor / 100).toFixed(2)}) is awaiting external payment verification.`,
        type: "PAYMENT",
        link: "/account",
      },
    });

    // 8. Create Audit Log
    await createAuditLog({
      action: "SUBSCRIPTION_ORDER_CREATED",
      userId: user.id,
      metadata: JSON.stringify({
        orderNumber: orderId,
        paymentId: payment.id,
        offerId: offer.id,
        amountMinor: offer.priceMinor,
      }),
    });

    // 9. Fetch site setting for Discord instructions
    const siteSetting = await prisma.siteSetting.findUnique({
      where: { id: "default" },
    });

    return NextResponse.json({
      success: true,
      order: {
        id: payment.id,
        orderNumber: orderId,
        offerName: offer.name,
        amountMinor: offer.priceMinor,
        amountFormatted: `$${(offer.priceMinor / 100).toFixed(2)}`,
        currency: offer.currency || "USD",
        durationDays,
        courseAllowance: totalAllowance,
        loyaltyBonus: offer.bonusLoyaltyPoints,
        status: "AWAITING_PAYMENT",
        createdAt: payment.createdAt,
      },
      discordSupportUrl: siteSetting?.discordSupportUrl || "https://discord.gg/edclipse",
      paymentInstructions: siteSetting?.paymentInstructions || "Complete your external payment and open an Edclipse Discord payment ticket.",
      paymentTicketInstructions: siteSetting?.paymentTicketInstructions || "Send your Order ID and attach your payment receipt in the Discord ticket.",
    });
  } catch (err) {
    console.error("Quick Purchase order creation error:", err);
    return NextResponse.json(
      { error: "Failed to generate external payment request." },
      { status: 500 }
    );
  }
}
