import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser, createAuditLog } from "@/lib/auth-server";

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

    const pendingPayment = await prisma.payment.findFirst({
      where: whereClause,
      orderBy: { createdAt: "desc" },
    });

    if (!pendingPayment) {
      return NextResponse.json(
        { error: "No active pending wallet top-up request found to cancel." },
        { status: 404 }
      );
    }

    const updated = await prisma.payment.update({
      where: { id: pendingPayment.id },
      data: {
        status: "CANCELLED",
        notes: `${pendingPayment.notes ? pendingPayment.notes + " | " : ""}Cancelled by student`,
      },
    });

    await createAuditLog({
      action: "WALLET_TOPUP_CANCELLED",
      userId: user.id,
      metadata: JSON.stringify({
        paymentId: pendingPayment.id,
        orderNumber: pendingPayment.orderNumber,
        amountMinor: pendingPayment.amountMinor,
      }),
    });

    return NextResponse.json({
      success: true,
      message: `Top-up request ${pendingPayment.orderNumber || pendingPayment.id} has been cancelled.`,
      payment: updated,
    });
  } catch (err) {
    console.error("Wallet top-up cancellation error:", err);
    return NextResponse.json(
      { error: "Failed to cancel top-up request." },
      { status: 500 }
    );
  }
}
