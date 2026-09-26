import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export async function GET() {
  const { user, error } = await requireActiveUser();
  if (error || !user) {
    return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
  }

  try {
    const orders = await prisma.payment.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        orderNumber: true,
        amountMinor: true,
        currency: true,
        purpose: true,
        status: true,
        paymentMethod: true,
        offerNameSnapshot: true,
        durationDaysSnapshot: true,
        allowanceSnapshot: true,
        loyaltyBonusSnapshot: true,
        externalReference: true,
        notes: true,
        rejectionReason: true,
        verifiedAt: true,
        rejectedAt: true,
        createdAt: true,
        course: {
          select: {
            title: true,
            slug: true,
          },
        },
      },
    });

    const formatted = orders.map((o) => {
      const isReceipt = ["PAID", "VERIFIED", "MANUALLY_VERIFIED", "COMPLETED"].includes(o.status);
      const isAwaiting = ["AWAITING_PAYMENT", "UNDER_REVIEW", "PENDING"].includes(o.status);
      const isRejected = o.status === "REJECTED";
      const isVoided = ["VOIDED", "CANCELLED"].includes(o.status);

      let displayType = "Order";
      if (isReceipt) displayType = "Verified Receipt";
      else if (isAwaiting) displayType = "Payment Request";
      else if (isRejected) displayType = "Rejected Order";
      else if (isVoided) displayType = "Voided / Cancelled";

      let description = o.offerNameSnapshot;
      if (!description && o.course) description = o.course.title;
      if (!description) description = o.purpose.replace(/_/g, " ");

      return {
        id: o.id,
        orderNumber: o.orderNumber || `EDC-${o.id.slice(-6).toUpperCase()}`,
        displayType,
        isVerifiedReceipt: isReceipt,
        description,
        amountMinor: o.amountMinor,
        amountFormatted: `$${(o.amountMinor / 100).toFixed(2)}`,
        currency: o.currency,
        purpose: o.purpose,
        status: o.status,
        paymentMethod: o.paymentMethod,
        durationDays: o.durationDaysSnapshot,
        allowance: o.allowanceSnapshot,
        loyaltyBonus: o.loyaltyBonusSnapshot,
        rejectionReason: o.rejectionReason,
        verifiedAt: o.verifiedAt,
        rejectedAt: o.rejectedAt,
        createdAt: o.createdAt,
      };
    });

    return NextResponse.json({ orders: formatted });
  } catch (err) {
    console.error("Fetch orders error:", err);
    return NextResponse.json({ error: "Failed to fetch orders" }, { status: 500 });
  }
}
