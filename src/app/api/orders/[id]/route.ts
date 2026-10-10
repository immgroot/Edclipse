import { isPlatformStaffRole } from "@/lib/types";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser } from "@/lib/auth-server";
import { hasStaffCapability40 } from "@/lib/permissions/service-4-0";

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
      const orderRecord = await prisma.order.findFirst({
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
          tier: {
            select: {
              id: true,
              name: true,
            },
          },
          paymentAttempts: {
            orderBy: { attemptNumber: "desc" },
          },
        },
      });

      if (!orderRecord) {
        return NextResponse.json({ error: "Order not found" }, { status: 404 });
      }

      // IDOR Protection: Student can only view their own order; Admins can view if they hold capability
      if (orderRecord.userId !== user.id) {
        if (!isPlatformStaffRole(user.role)) {
          return NextResponse.json(
            { error: "Forbidden: You do not have permission to view this order." },
            { status: 403 }
          );
        }
        const hasCap = await hasStaffCapability40(user.id, "commerce.payments.detail.view");
        if (!hasCap) {
          return NextResponse.json(
            { error: "Forbidden: Missing required capability commerce.payments.detail.view" },
            { status: 403 }
          );
        }
      }

      const latestAttempt = orderRecord.paymentAttempts[0];
      const isReceipt = ["PAID", "FULFILLED"].includes(orderRecord.status);
      const siteSetting = await prisma.siteSetting.findUnique({ where: { id: "default" } });

      return NextResponse.json({
        order: {
          id: orderRecord.id,
          orderNumber: orderRecord.orderNumber,
          isVerifiedReceipt: isReceipt,
          documentTitle: isReceipt ? "PAYMENT RECEIPT" : "PAYMENT REQUEST / ORDER CONFIRMATION",
          status: orderRecord.status,
          studentName: orderRecord.user?.name || "Student",
          studentEmail: orderRecord.user?.email || "",
          planName: orderRecord.productTitleSnapshot || orderRecord.course?.title || orderRecord.tier?.name || orderRecord.purpose.replace(/_/g, " "),
          amountMinor: orderRecord.amountMinor,
          amountFormatted: `$${(orderRecord.amountMinor / 100).toFixed(2)}`,
          currency: orderRecord.currency,
          paymentMethod: latestAttempt?.method || "PENDING",
          durationDays: null,
          courseAllowance: null,
          loyaltyBonus: null,
          externalReference: latestAttempt?.providerPaymentId || orderRecord.orderNumber,
          notes: null,
          rejectionReason: null,
          createdAt: orderRecord.createdAt,
          verifiedAt: orderRecord.paidAt,
          rejectedAt: null,
          subscriptionPeriod: null,
        },
        discordSupportUrl: siteSetting?.discordSupportUrl || "https://discord.gg/edclipse",
        paymentInstructions: siteSetting?.paymentInstructions || "Complete your external payment and open an Edclipse Discord payment ticket.",
        paymentTicketInstructions: siteSetting?.paymentTicketInstructions || "Send your Order ID and attach your payment receipt in the Discord ticket.",
      });
    }

    // IDOR Protection: Student can only view their own order; Admins can view if they hold capability
    if (payment.userId !== user.id) {
      if (!isPlatformStaffRole(user.role)) {
        return NextResponse.json(
          { error: "Forbidden: You do not have permission to view this order." },
          { status: 403 }
        );
      }
      const hasCap = await hasStaffCapability40(user.id, "commerce.payments.detail.view");
      if (!hasCap) {
        return NextResponse.json(
          { error: "Forbidden: Missing required capability commerce.payments.detail.view" },
          { status: 403 }
        );
      }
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
