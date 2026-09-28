import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth-server";
import { isPlatformStaffRole } from "@/lib/types";
import { executeRefund } from "@/lib/refund-service";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const session = await getSession();
    if (!session || !isPlatformStaffRole(session.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const refundedPayments = await prisma.payment.findMany({
      where: { status: "REFUNDED" },
      orderBy: { refundedAt: "desc" },
      include: {
        user: {
          select: { id: true, email: true, name: true },
        },
      },
      take: 50,
    });

    return NextResponse.json({
      success: true,
      refunds: refundedPayments,
    });
  } catch (err) {
    console.error("Fetch refunds error:", err);
    return NextResponse.json({ error: "Failed to load refund records" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getSession();
    if (!session || !isPlatformStaffRole(session.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const { paymentId, reason, restoreWalletBalance } = body;

    if (!paymentId || !reason || !reason.trim()) {
      return NextResponse.json(
        { error: "Payment ID and a clear refund reason are required." },
        { status: 400 }
      );
    }

    const result = await executeRefund({
      paymentId,
      reason: reason.trim(),
      adminUserId: session.userId,
      restoreWalletBalance,
    });

    if (!result.success) {
      return NextResponse.json(
        { error: result.error || "Failed to process refund." },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: result.alreadyRefunded
        ? "Payment was already refunded previously."
        : `Successfully refunded order ${result.orderNumber || result.paymentId}.`,
      refund: result,
    });
  } catch (err) {
    console.error("Admin refund error:", err);
    return NextResponse.json(
      { error: "Failed to process refund due to an unexpected error." },
      { status: 500 }
    );
  }
}
