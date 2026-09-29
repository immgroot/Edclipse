import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAdmin, createAuditLog } from "@/lib/auth-server";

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
      adminId: admin.id,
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
