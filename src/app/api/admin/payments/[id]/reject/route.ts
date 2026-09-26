import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAdmin, createAuditLog } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

/**
 * POST /api/admin/payments/[id]/reject
 * Admin action to reject an unverified external payment request.
 * Stores structured reason and notifies the student. Does NOT activate membership.
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user: admin, error } = await requireAdmin();
  if (error || !admin) {
    return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
  }

  const { id } = await params;

  try {
    const body = await req.json().catch(() => ({}));
    const { reason } = body;

    if (!reason || typeof reason !== "string" || !reason.trim()) {
      return NextResponse.json(
        { error: "A clear rejection reason is required." },
        { status: 400 }
      );
    }

    const cleanReason = reason.trim();

    const payment = await prisma.payment.findUnique({
      where: { id },
    });

    if (!payment) {
      return NextResponse.json({ error: "Payment order not found" }, { status: 404 });
    }

    if (["VERIFIED", "PAID", "MANUALLY_VERIFIED", "COMPLETED"].includes(payment.status)) {
      return NextResponse.json(
        { error: "Cannot reject a payment that has already been verified." },
        { status: 400 }
      );
    }

    if (payment.status === "REJECTED") {
      return NextResponse.json(
        { error: "This payment order is already rejected." },
        { status: 400 }
      );
    }

    const now = new Date();

    const updated = await prisma.payment.update({
      where: { id },
      data: {
        status: "REJECTED",
        rejectionReason: cleanReason,
        rejectedAt: now,
        rejectedByAdminId: admin.id,
      },
    });

    // Notify student
    if (payment.userId) {
      await prisma.notification.create({
        data: {
          userId: payment.userId,
          title: "Payment Request Rejected",
          message: `Your payment request for order ${payment.orderNumber || payment.id} could not be verified. Note: ${cleanReason}`,
          type: "PAYMENT",
          link: "/account",
        },
      });
    }

    // Audit Log
    await createAuditLog({
      action: "PAYMENT_REJECTED",
      userId: payment.userId || undefined,
      adminId: admin.id,
      metadata: JSON.stringify({
        paymentId: payment.id,
        orderNumber: payment.orderNumber,
        reason: cleanReason,
      }),
    });

    return NextResponse.json({
      success: true,
      message: `Payment order ${payment.orderNumber || payment.id} rejected.`,
      payment: updated,
    });
  } catch (err) {
    console.error("Payment rejection error:", err);
    return NextResponse.json(
      { error: "Failed to reject payment order." },
      { status: 500 }
    );
  }
}
