import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createAuditLog } from "@/lib/auth-server";
import { requireStaffAnyCapability40 } from "@/lib/permissions/service-4-0";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffAnyCapability40(["commerce.payments.verify", "commerce.payments.void"]);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;

  try {
    const payment = await prisma.payment.findUnique({
      where: { id },
    });

    if (!payment) {
      return NextResponse.json({ error: "Payment not found" }, { status: 404 });
    }

    if (!payment.isBinned) {
      return NextResponse.json({ error: "This payment is not currently in the Bin." }, { status: 400 });
    }

    const restoredStatus = payment.previousStatus || "SUBMITTED";

    const updated = await prisma.payment.update({
      where: { id },
      data: {
        isBinned: false,
        status: restoredStatus,
        binnedAt: null,
        binnedByAdminId: null,
        binReason: null,
      },
    });

    await createAuditLog({
      action: "ADMIN_PAYMENT_RESTORED",
      userId: payment.userId,
      adminId: auth.user.id,
      metadata: {
        paymentId: payment.id,
        orderNumber: payment.orderNumber,
        restoredStatus,
      },
    });

    return NextResponse.json({
      success: true,
      message: `Payment ${payment.orderNumber || payment.id} restored to ${restoredStatus}.`,
      payment: updated,
    });
  } catch (err: any) {
    console.error("Error restoring payment from bin:", err);
    return NextResponse.json({ error: err.message || "Failed to restore payment." }, { status: 500 });
  }
}
