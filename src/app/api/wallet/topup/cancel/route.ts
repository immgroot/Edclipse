import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser, createAuditLog } from "@/lib/auth-server";
import { formatMoney } from "@/lib/payments/regional";

export const dynamic = "force-dynamic";

/**
 * POST /api/wallet/topup/cancel
 * Allows a student to cancel their own active pending wallet top-up request.
 */
export async function POST(req: Request) {
  const { user, error } = await requireActiveUser();
  if (error || !user) {
    const status = error === "ACCOUNT_PENDING" ? 403 : 401;
    return NextResponse.json({ error: error || "Unauthorized access." }, { status });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const { orderId } = body;

    const whereClause: any = {
      userId: user.id,
      purpose: "WALLET_TOP_UP",
      status: { in: ["AWAITING_PAYMENT", "SUBMITTED", "UNDER_REVIEW"] },
    };

    if (orderId && typeof orderId === "string") {
      whereClause.OR = [
        { id: orderId },
        { orderNumber: orderId },
      ];
    }

    let pendingPayment = await prisma.payment.findFirst({
      where: whereClause,
      orderBy: { createdAt: "desc" },
    });

    // Also look for a matching Payments 5.0 Order
    const orderWhere: any = {
      userId: user.id,
      purpose: "WALLET_TOP_UP",
      status: "PENDING",
    };
    if (orderId && typeof orderId === "string") {
      orderWhere.OR = [
        { id: orderId },
        { orderNumber: orderId },
      ];
    }
    const pendingOrder = await prisma.order.findFirst({
      where: orderWhere,
      orderBy: { createdAt: "desc" },
    });

    if (!pendingPayment && !pendingOrder) {
      return NextResponse.json(
        { error: "No active pending wallet top-up request found to cancel." },
        { status: 404 }
      );
    }

    if (pendingOrder) {
      await prisma.order.update({
        where: { id: pendingOrder.id },
        data: {
          status: "CANCELLED",
        },
      });
      await prisma.paymentAttempt.updateMany({
        where: {
          orderId: pendingOrder.id,
          status: { in: ["INITIATED", "PENDING", "AWAITING_PAYMENT", "UNDER_REVIEW"] },
        },
        data: {
          status: "FAILED",
        },
      });
    }

    let updated = pendingPayment;
    if (pendingPayment) {
      updated = await prisma.payment.update({
        where: { id: pendingPayment.id },
        data: {
          status: "CANCELED",
          canceledAt: new Date(),
          canceledBy: user.email || user.id,
          cancellationSource: "USER",
          cancellationReason: "Canceled by student",
          notes: "Cancelled by student",
        },
      });
    }

    const orderNumberDisplay = pendingPayment?.orderNumber || pendingOrder?.orderNumber || pendingPayment?.id || pendingOrder?.id || "N/A";
    const amountMinor = pendingPayment?.amountMinor || pendingOrder?.amountMinor || 0;
    const currency = pendingPayment?.currency || pendingOrder?.currency || "USD";

    // Create persistent student notification
    try {
      const formattedAmount = formatMoney({
        amountMinor,
        currency,
        showFree: false,
      });
      await prisma.notification.create({
        data: {
          userId: user.id,
          title: "Wallet Top-Up Cancelled",
          message: `Your wallet top-up request (${orderNumberDisplay}) of ${formattedAmount} was cancelled.`,
          type: "PAYMENT",
          link: "/wallet",
        },
      });
    } catch (notifErr) {
      console.error("Failed to create cancellation notification:", notifErr);
    }

    await createAuditLog({
      action: "WALLET_TOPUP_CANCELLED",
      userId: user.id,
      metadata: JSON.stringify({
        paymentId: pendingPayment?.id || null,
        orderId: pendingOrder?.id || null,
        orderNumber: orderNumberDisplay,
        amountMinor,
      }),
    });

    return NextResponse.json({
      success: true,
      message: `Top-up request ${orderNumberDisplay} has been cancelled.`,
      payment: updated || null,
      order: pendingOrder || null,
    });
  } catch (err) {
    console.error("Wallet top-up cancellation error:", err);
    return NextResponse.json(
      { error: "Failed to cancel top-up request." },
      { status: 500 }
    );
  }
}
