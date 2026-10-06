import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createAuditLog } from "@/lib/auth-server";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffCapability40("commerce.payments.void");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;

  try {
    const body = await req.json().catch(() => ({}));
    const { reason } = body;

    const payment = await prisma.payment.findUnique({
      where: { id },
    });

    if (!payment) {
      return NextResponse.json({ error: "Payment not found" }, { status: 404 });
    }

    if (payment.isBinned) {
      return NextResponse.json({ error: "This payment is already in the Bin." }, { status: 400 });
    }

    const cleanReason = reason && typeof reason === "string" && reason.trim().length > 0
      ? reason.trim()
      : "Moved to Bin by administrator";

    const updated = await prisma.payment.update({
      where: { id },
      data: {
        isBinned: true,
        binnedAt: new Date(),
        binnedByAdminId: auth.user.id,
        binReason: cleanReason,
        previousStatus: payment.status,
      },
    });

    await createAuditLog({
      action: "ADMIN_PAYMENT_BINNED",
      userId: payment.userId,
      adminId: auth.user.id,
      metadata: {
        paymentId: payment.id,
        orderNumber: payment.orderNumber,
        previousStatus: payment.status,
        binReason: cleanReason,
      },
    });

    return NextResponse.json({
      success: true,
      message: `Payment ${payment.orderNumber || payment.id} moved to Bin.`,
      payment: updated,
    });
  } catch (err: any) {
    console.error("Error moving payment to bin:", err);
    return NextResponse.json({ error: err.message || "Failed to move payment to Bin." }, { status: 500 });
  }
}
