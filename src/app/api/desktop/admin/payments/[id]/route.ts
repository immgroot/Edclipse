import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireDesktopStaff } from "@/lib/desktop-auth";
import { formatMoney } from "@/lib/payments/regional";
import {
  PaymentOrderDetailResponse,
  PaymentLedgerOrderDTO,
  PaymentAttemptDTO,
} from "@edclipse/contracts/payments";
import { sanitizeBankSnapshot, resolveSettlementFinancials } from "@/lib/payments/bank-config";

export const dynamic = "force-dynamic";

/**
 * GET /api/desktop/admin/payments/[id]
 *
 * Detailed order and attempt inspector for Edclipse Desktop Control Center.
 * Returns the complete order breakdown, course/tier info, customer metadata,
 * and chronological payment attempts with settlement audit details.
 *
 * Security & RBAC:
 * - Requires authenticated desktop staff session (`requireDesktopStaff`).
 * - Validates active device trust and non-suspended account standing.
 * - Requires `commerce.payments.view` capability (or SuperAdmin/Founder).
 */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireDesktopStaff(req);
    if (!auth.authorized || !auth.user) {
      return NextResponse.json(
        {
          success: false,
          error: auth.error || "UNAUTHORIZED",
          message: "Desktop staff authorization required.",
        },
        { status: auth.status || 401 }
      );
    }

    const isSuper =
      auth.user.role === "SUPER_ADMIN" ||
      auth.user.role === "FOUNDER" ||
      auth.user.superAdminClaimedAt != null;

    const hasViewPerm = Boolean(
      isSuper || (auth.capabilities && auth.capabilities["commerce.payments.view"])
    );

    if (!hasViewPerm) {
      return NextResponse.json(
        {
          success: false,
          error: "INSUFFICIENT_CAPABILITY",
          requiredCapability: "commerce.payments.view",
          message: "Staff member lacks permission to view payment order details.",
        },
        { status: 403 }
      );
    }

    const canViewRawCredentials = Boolean(
      isSuper || (auth.capabilities && auth.capabilities["commerce.payments.edit_details"])
    );

    const { id } = await context.params;
    if (!id || typeof id !== "string") {
      return NextResponse.json(
        { success: false, error: "INVALID_ORDER_ID", message: "Order ID is required." },
        { status: 400 }
      );
    }

    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        user: {
          select: { id: true, name: true, email: true, pricingRegion: true },
        },
        course: {
          select: { id: true, title: true, slug: true },
        },
        tier: {
          select: { id: true, name: true, slug: true },
        },
        offer: {
          select: { id: true, name: true },
        },
        paymentAttempts: {
          orderBy: { attemptNumber: "desc" },
        },
      },
    });

    if (!order) {
      return NextResponse.json(
        { success: false, error: "ORDER_NOT_FOUND", message: `Order ${id} was not found.` },
        { status: 404 }
      );
    }

    const formattedAttempts: PaymentAttemptDTO[] = order.paymentAttempts.map((att) => {
      let parsedMetadata: any = null;

      try {
        if (att.providerMetadata) {
          parsedMetadata = JSON.parse(att.providerMetadata);
        }
      } catch {}

      const sanitizedBankSnapshot = att.bankAccountSnapshot
        ? sanitizeBankSnapshot(att.bankAccountSnapshot, canViewRawCredentials)
        : null;

      const {
        attemptSettlementCurrency: attSettlementCur,
        attemptSettlementAmountMinor: attSettlementAmountMinor,
      } = resolveSettlementFinancials({ order, attempt: att });

      return {
        id: att.id,
        orderId: att.orderId,
        attemptNumber: att.attemptNumber,
        method: att.method,
        subMethod: att.subMethod || null,
        provider: att.provider,
        status: att.status as any,
        bankAccountId: att.bankAccountId || null,
        bankAccountSnapshot: sanitizedBankSnapshot,
        settlementAmountMinor: attSettlementAmountMinor,
        settlementCurrency: attSettlementCur,
        settlementAmountFormatted: attSettlementCur
          ? formatMoney({
              amountMinor: attSettlementAmountMinor,
              currency: attSettlementCur,
              showFree: false,
            })
          : "—",
        fxRateMicros: att.fxRateMicros ? String(att.fxRateMicros) : null,
        fxRateSource: att.fxRateSource || null,
        fxRoundingMode: att.fxRoundingMode || null,
        quoteExpiresAt: att.quoteExpiresAt ? att.quoteExpiresAt.toISOString() : null,
        settledAmountMinor: att.settledAmountMinor ?? null,
        settledCurrency: att.settledCurrency || null,
        settlementReference: att.settlementReference || null,
        fundsVerifiedAt: att.fundsVerifiedAt ? att.fundsVerifiedAt.toISOString() : null,
        receiptUrl: att.receiptUrl || null,
        receiptKey: att.receiptKey || null,
        hasReceipt: Boolean(att.receiptKey),
        failureReason: att.failureReason || null,
        createdAt: att.createdAt.toISOString(),
      };
    });

    const latestAttemptDTO = formattedAttempts[0] || null;

    const {
      orderCurrency: orderCur,
      expectedSettlementCurrency,
      expectedSettlementAmountMinor,
    } = resolveSettlementFinancials({
      order,
      attempt: order.paymentAttempts[0] || null,
    });

    const formattedOrder = {
      id: order.id,
      orderNumber: order.orderNumber,
      purpose: order.purpose as any,
      status: order.status as any,
      amountMinor: order.amountMinor,
      currency: order.currency,
      amountFormatted: orderCur
        ? formatMoney({
            amountMinor: order.amountMinor,
            currency: orderCur,
            showFree: false,
          })
        : "—",
      settlementAmountMinor: expectedSettlementAmountMinor,
      settlementCurrency: expectedSettlementCurrency,
      settlementAmountFormatted: expectedSettlementCurrency
        ? formatMoney({
            amountMinor: expectedSettlementAmountMinor,
            currency: expectedSettlementCurrency,
            showFree: false,
          })
        : "—",
      subMethod: latestAttemptDTO?.subMethod || null,
      productTitle:
        order.productTitleSnapshot ||
        order.course?.title ||
        order.tier?.name ||
        order.offer?.name ||
        order.purpose ||
        "Order",
      pricingRegion: order.pricingRegion || null,
      regionalRuleSnapshot: order.regionalRuleSnapshot || null,
      createdAt: order.createdAt.toISOString(),
      paidAt: order.paidAt ? order.paidAt.toISOString() : null,
      fulfilledAt: order.fulfilledAt ? order.fulfilledAt.toISOString() : null,
      user: order.user
        ? {
            id: order.user.id,
            name: order.user.name || null,
            email: order.user.email || null,
            pricingRegion: order.user.pricingRegion || null,
          }
        : null,
      latestAttempt: latestAttemptDTO,
      paymentAttempts: formattedAttempts,
      course: order.course,
      tier: order.tier,
      offer: order.offer,
    };

    const responsePayload: PaymentOrderDetailResponse = {
      success: true,
      order: formattedOrder,
    };

    return NextResponse.json(responsePayload);
  } catch (err: any) {
    console.error("[Desktop Admin Payment Detail GET] Error:", err);
    return NextResponse.json(
      {
        success: false,
        error: err.message || "Failed to fetch order detail.",
        code: "SERVER_ERROR",
      },
      { status: 500 }
    );
  }
}
