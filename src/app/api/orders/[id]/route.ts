import { isPlatformStaffRole } from "@/lib/types";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireActiveUser();
  if (error || !user) {
    return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
  }

  const { id } = await params;

  try {
    const payment = await prisma.payment.findFirst({
      where: {
        OR: [
          { id },
          { orderNumber: id },
        ],
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        course: {
          select: {
            id: true,
            title: true,
            slug: true,
          },
        },
        subscriptionPeriods: {
          select: {
            id: true,
            startedAt: true,
            expiresAt: true,
            status: true,
          },
        },
      },
    });

    if (!payment) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    // IDOR Protection: Student can only view their own order; Admins can view any order
    if (payment.userId !== user.id && !isPlatformStaffRole(user.role)) {
      return NextResponse.json(
        { error: "Forbidden: You do not have permission to view this order." },
        { status: 403 }
      );
    }

    const isReceipt = ["PAID", "VERIFIED", "MANUALLY_VERIFIED", "COMPLETED"].includes(payment.status);
    const siteSetting = await prisma.siteSetting.findUnique({ where: { id: "default" } });

    return NextResponse.json({
      order: {
        id: payment.id,
        orderNumber: payment.orderNumber || `EDC-${payment.id.slice(-6).toUpperCase()}`,
        isVerifiedReceipt: isReceipt,
        documentTitle: isReceipt ? "PAYMENT RECEIPT" : "PAYMENT REQUEST / ORDER CONFIRMATION",
        status: payment.status,
        studentName: payment.user?.name || "Student",
        studentEmail: payment.user?.email || "",
        planName: payment.offerNameSnapshot || payment.course?.title || payment.purpose.replace(/_/g, " "),
        amountMinor: payment.amountMinor,
        amountFormatted: `$${(payment.amountMinor / 100).toFixed(2)}`,
        currency: payment.currency,
        paymentMethod: payment.paymentMethod,
        durationDays: payment.durationDaysSnapshot,
        courseAllowance: payment.allowanceSnapshot,
        loyaltyBonus: payment.loyaltyBonusSnapshot,
        externalReference: payment.externalReference,
        notes: payment.notes,
        rejectionReason: payment.rejectionReason,
        createdAt: payment.createdAt,
        verifiedAt: payment.verifiedAt,
        rejectedAt: payment.rejectedAt,
        subscriptionPeriod: payment.subscriptionPeriods[0] || null,
      },
      discordSupportUrl: siteSetting?.discordSupportUrl || "https://discord.gg/edclipse",
      paymentInstructions: siteSetting?.paymentInstructions || "Complete your external payment and open an Edclipse Discord payment ticket.",
      paymentTicketInstructions: siteSetting?.paymentTicketInstructions || "Send your Order ID and attach your payment receipt in the Discord ticket.",
    });
  } catch (err) {
    console.error("Order detail GET error:", err);
    return NextResponse.json({ error: "Failed to fetch order details" }, { status: 500 });
  }
}
