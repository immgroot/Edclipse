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
    const [orders, directOrders] = await Promise.all([
      prisma.payment.findMany({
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
      }),
      prisma.order.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        include: {
          course: { select: { title: true, slug: true } },
          tier: { select: { name: true } },
          paymentAttempts: { orderBy: { attemptNumber: "desc" }, take: 1 },
        },
      }),
    ]);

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

    // Merge any unbridged Payments 5.0 orders
    const existingOrderNumbers = new Set(orders.map((p) => p.orderNumber).filter(Boolean));
    for (const d of directOrders) {
      if (!existingOrderNumbers.has(d.orderNumber)) {
        const latestAttempt = d.paymentAttempts[0];
        const isReceipt = ["PAID", "FULFILLED"].includes(d.status);
        const isAwaiting = ["PENDING"].includes(d.status) || ["AWAITING_PAYMENT", "UNDER_REVIEW"].includes(latestAttempt?.status || "");
        const isVoided = ["CANCELLED", "EXPIRED", "REFUNDED"].includes(d.status);

        let displayType = "Order";
        if (isReceipt) displayType = "Verified Receipt";
        else if (isAwaiting) displayType = "Payment Request";
        else if (isVoided) displayType = "Voided / Cancelled";

        let description = d.productTitleSnapshot || d.course?.title || d.tier?.name || d.purpose.replace(/_/g, " ");

        formatted.push({
          id: d.id,
          orderNumber: d.orderNumber,
          displayType,
          isVerifiedReceipt: isReceipt,
          description,
          amountMinor: d.amountMinor,
          amountFormatted: `$${(d.amountMinor / 100).toFixed(2)}`,
          currency: d.currency,
          purpose: d.purpose,
          status: latestAttempt?.status === "UNDER_REVIEW" ? "UNDER_REVIEW" : d.status,
          paymentMethod: latestAttempt?.method || "PENDING",
          durationDays: null,
          allowance: null,
          loyaltyBonus: null,
          rejectionReason: null,
          verifiedAt: d.paidAt,
          rejectedAt: null,
          createdAt: d.createdAt,
        });
      }
    }

    // Sort combined orders by creation time descending
    formatted.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    return NextResponse.json({ orders: formatted });
  } catch (err) {
    console.error("Fetch orders error:", err);
    return NextResponse.json({ error: "Failed to fetch orders" }, { status: 500 });
  }
}
