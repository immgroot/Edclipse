import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import { formatMoney } from "@/lib/payments/regional";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/payments/orders
 *
 * Administrative query endpoint for Payments 5.0/5.2 Orders and PaymentAttempts.
 * Supports filtering by status (ALL, UNDER_REVIEW, PENDING, FULFILLED, FAILED),
 * payment method, and search query.
 * Includes bankAccountSnapshot and settlement verification metadata.
 */
export async function GET(req: Request) {
  try {
    const auth = await requireStaffCapability40("commerce.payments.view");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { searchParams } = new URL(req.url);
    const statusFilter = searchParams.get("status") || "ALL";
    const methodFilter = searchParams.get("method") || "ALL";
    const search = searchParams.get("search")?.trim() || "";

    const where: any = {};

    if (statusFilter === "UNDER_REVIEW") {
      where.paymentAttempts = {
        some: { status: "UNDER_REVIEW" },
      };
    } else if (statusFilter === "PENDING") {
      where.status = { in: ["PENDING", "PROCESSING"] };
    } else if (statusFilter === "FULFILLED") {
      where.status = "FULFILLED";
    } else if (statusFilter === "FAILED") {
      where.status = { in: ["FAILED", "CANCELLED", "EXPIRED"] };
    }

    if (methodFilter !== "ALL") {
      where.paymentAttempts = {
        ...(where.paymentAttempts || {}),
        some: {
          ...(where.paymentAttempts?.some || {}),
          method: methodFilter,
        },
      };
    }

    if (search) {
      where.OR = [
        { orderNumber: { contains: search, mode: "insensitive" } },
        { user: { email: { contains: search, mode: "insensitive" } } },
        { user: { name: { contains: search, mode: "insensitive" } } },
        { productTitleSnapshot: { contains: search, mode: "insensitive" } },
      ];
    }

    const [orders, totalCount, underReviewCount] = await Promise.all([
      prisma.order.findMany({
        where,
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
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.order.count({ where }),
      prisma.paymentAttempt.count({
        where: {
          provider: "MANUAL_BANK_TRANSFER",
          status: "UNDER_REVIEW",
        },
      }),
    ]);

    const formattedOrders = orders.map((o) => {
      const latestAttempt = o.paymentAttempts[0] || null;
      let parsedMetadata: any = null;
      let parsedBankSnapshot: any = null;
      try {
        if (latestAttempt?.providerMetadata) {
          parsedMetadata = JSON.parse(latestAttempt.providerMetadata);
        }
      } catch {}
      try {
        if (latestAttempt?.bankAccountSnapshot) {
          parsedBankSnapshot = JSON.parse(latestAttempt.bankAccountSnapshot);
        }
      } catch {}

      const expectedSettlementCurrency = (
        latestAttempt?.settlementCurrency ||
        o.settlementCurrency ||
        o.currency
      ).toUpperCase();
      const expectedSettlementAmountMinor =
        latestAttempt?.settlementAmountMinor ?? o.settlementAmountMinor ?? o.amountMinor;

      return {
        id: o.id,
        orderNumber: o.orderNumber,
        purpose: o.purpose,
        status: o.status,
        amountMinor: o.amountMinor,
        currency: o.currency,
        amountFormatted: formatMoney({ amountMinor: o.amountMinor, currency: o.currency, showFree: false }),
        settlementAmountMinor: expectedSettlementAmountMinor,
        settlementCurrency: expectedSettlementCurrency,
        settlementAmountFormatted: formatMoney({
          amountMinor: expectedSettlementAmountMinor,
          currency: expectedSettlementCurrency,
          showFree: false,
        }),
        subMethod: latestAttempt?.subMethod || null,
        productTitle: o.productTitleSnapshot || o.course?.title || o.tier?.name || o.offer?.name || o.purpose,
        pricingRegion: o.pricingRegion,
        regionalRuleSnapshot: o.regionalRuleSnapshot,
        createdAt: o.createdAt,
        paidAt: o.paidAt,
        fulfilledAt: o.fulfilledAt,
        user: o.user,
        latestAttempt: latestAttempt
          ? {
              id: latestAttempt.id,
              attemptNumber: latestAttempt.attemptNumber,
              method: latestAttempt.method,
              subMethod: latestAttempt.subMethod,
              provider: latestAttempt.provider,
              status: latestAttempt.status,
              bankAccountId: latestAttempt.bankAccountId,
              bankAccountSnapshot: parsedBankSnapshot,
              settlementAmountMinor: latestAttempt.settlementAmountMinor ?? o.amountMinor,
              settlementCurrency: latestAttempt.settlementCurrency || o.currency,
              settlementAmountFormatted: formatMoney({
                amountMinor: latestAttempt.settlementAmountMinor ?? o.amountMinor,
                currency: latestAttempt.settlementCurrency || o.currency,
                showFree: false,
              }),
              fxRateMicros: latestAttempt.fxRateMicros,
              fxRateSource: latestAttempt.fxRateSource,
              fxRoundingMode: latestAttempt.fxRoundingMode,
              quoteExpiresAt: latestAttempt.quoteExpiresAt,
              settledAmountMinor: latestAttempt.settledAmountMinor,
              settledCurrency: latestAttempt.settledCurrency,
              settlementReference: latestAttempt.settlementReference,
              fundsVerifiedAt: latestAttempt.fundsVerifiedAt,
              receiptUrl: latestAttempt.receiptUrl,
              receiptKey: latestAttempt.receiptKey,
              hasReceipt: Boolean(latestAttempt.receiptKey),
              metadata: parsedMetadata,
              failureReason: latestAttempt.failureReason,
              createdAt: latestAttempt.createdAt,
            }
          : null,
      };
    });

    return NextResponse.json({
      orders: formattedOrders,
      totalCount,
      underReviewCount,
    });
  } catch (err: any) {
    console.error("[Admin Payments Orders] Error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to fetch orders.", code: "SERVER_ERROR" },
      { status: 500 }
    );
  }
}
