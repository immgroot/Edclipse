import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireDesktopStaff } from "@/lib/desktop-auth";
import { formatMoney } from "@/lib/payments/regional";
import {
  DesktopPaymentOrdersResponse,
  PaymentLedgerOrderDTO,
  PaymentAttemptDTO,
  FinancialCurrencyTotalsDTO,
  SUPPORTED_BANK_CURRENCIES,
} from "@edclipse/contracts/payments";
import { sanitizeBankSnapshot } from "@/lib/payments/bank-config";

export const dynamic = "force-dynamic";

/**
 * GET /api/desktop/admin/payments
 *
 * Desktop Administrative query endpoint for Payments 5.0/5.2 Orders and Ledger.
 * Provides bounded pagination, rich multi-currency totals, and search/filter controls.
 *
 * Security & RBAC:
 * - Requires authenticated desktop staff session (`requireDesktopStaff`).
 * - Validates active device trust and non-suspended account standing.
 * - Requires `commerce.payments.view` capability (or SuperAdmin/Founder).
 */
export async function GET(req: NextRequest) {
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
          message: "Staff member lacks permission to view payments ledger.",
        },
        { status: 403 }
      );
    }

    const canViewRawCredentials = Boolean(
      isSuper || (auth.capabilities && auth.capabilities["commerce.payments.edit_details"])
    );

    const { searchParams } = new URL(req.url);
    const statusFilter = searchParams.get("status")?.trim() || "ALL";
    const methodFilter = searchParams.get("method")?.trim() || "ALL";
    const currencyFilter = searchParams.get("currency")?.trim()?.toUpperCase() || "ALL";
    const search = searchParams.get("search")?.trim() || "";
    const startDate = searchParams.get("startDate")?.trim();
    const endDate = searchParams.get("endDate")?.trim();

    // Bounded pagination
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "25", 10) || 25));
    const skip = (page - 1) * limit;

    const where: any = {};

    // 1. Status Filter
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
    } else if (statusFilter === "REFUNDED") {
      where.status = "REFUNDED";
    }

    // 2. Payment Method Filter
    if (methodFilter !== "ALL") {
      where.paymentAttempts = {
        ...(where.paymentAttempts || {}),
        some: {
          ...(where.paymentAttempts?.some || {}),
          method: methodFilter,
        },
      };
    }

    // 3. Currency Filter
    if (currencyFilter !== "ALL") {
      where.currency = currencyFilter;
    }

    // 4. Search Filter
    if (search) {
      where.OR = [
        { orderNumber: { contains: search, mode: "insensitive" } },
        { user: { email: { contains: search, mode: "insensitive" } } },
        { user: { name: { contains: search, mode: "insensitive" } } },
        { productTitleSnapshot: { contains: search, mode: "insensitive" } },
      ];
    }

    // 5. Date Range Filter
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) {
        const start = new Date(startDate);
        if (!isNaN(start.getTime())) {
          where.createdAt.gte = start;
        }
      }
      if (endDate) {
        const end = new Date(endDate);
        if (!isNaN(end.getTime())) {
          where.createdAt.lte = end;
        }
      }
    }

    // Execute queries in parallel
    const [
      orders,
      totalCount,
      underReviewCount,
      fulfilledCount,
      pendingCount,
      failedCount,
      fulfilledOrdersForTotals,
    ] = await Promise.all([
      prisma.order.findMany({
        where,
        skip,
        take: limit,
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
      }),
      prisma.order.count({ where }),
      prisma.paymentAttempt.count({
        where: {
          provider: "MANUAL_BANK_TRANSFER",
          status: "UNDER_REVIEW",
        },
      }),
      prisma.order.count({
        where: { status: "FULFILLED" },
      }),
      prisma.order.count({
        where: { status: { in: ["PENDING", "PROCESSING"] } },
      }),
      prisma.order.count({
        where: { status: { in: ["FAILED", "CANCELLED", "EXPIRED"] } },
      }),
      // Aggregation for multi-currency integer minor units (never mix currencies!)
      prisma.order.findMany({
        where: { status: "FULFILLED" },
        select: {
          amountMinor: true,
          currency: true,
          settlementAmountMinor: true,
          settlementCurrency: true,
        },
      }),
    ]);

    // Build per-currency totals safely with integer minor units
    const currencyTotalsMap = new Map<
      string,
      { totalMinor: number; settledMinor: number; count: number }
    >();

    // Initialize all supported currencies to guarantee consistent display
    for (const cur of SUPPORTED_BANK_CURRENCIES) {
      currencyTotalsMap.set(cur, { totalMinor: 0, settledMinor: 0, count: 0 });
    }

    for (const o of fulfilledOrdersForTotals) {
      const orderCur = (o.currency || "USD").toUpperCase();
      const settleCur = (o.settlementCurrency || o.currency || "USD").toUpperCase();

      // Bucket gross order amount by order currency
      const orderBucket = currencyTotalsMap.get(orderCur) || { totalMinor: 0, settledMinor: 0, count: 0 };
      orderBucket.totalMinor += o.amountMinor || 0;
      orderBucket.count += 1;
      currencyTotalsMap.set(orderCur, orderBucket);

      // Bucket settled amount by authoritative settlement currency (never mix currencies!)
      const settleBucket = currencyTotalsMap.get(settleCur) || { totalMinor: 0, settledMinor: 0, count: 0 };
      settleBucket.settledMinor += o.settlementAmountMinor ?? o.amountMinor ?? 0;
      currencyTotalsMap.set(settleCur, settleBucket);
    }

    const currencyTotals: FinancialCurrencyTotalsDTO[] = Array.from(
      currencyTotalsMap.entries()
    ).map(([currency, data]) => ({
      currency,
      totalMinor: data.totalMinor,
      settledMinor: data.settledMinor,
      count: data.count,
      totalFormatted: formatMoney({
        amountMinor: data.totalMinor,
        currency,
        showFree: false,
      }),
      settledFormatted: formatMoney({
        amountMinor: data.settledMinor,
        currency,
        showFree: false,
      }),
    }));

    const formattedOrders: PaymentLedgerOrderDTO[] = orders.map((o) => {
      const latestAttempt = o.paymentAttempts[0] || null;
      let parsedMetadata: any = null;

      try {
        if (latestAttempt?.providerMetadata) {
          parsedMetadata = JSON.parse(latestAttempt.providerMetadata);
        }
      } catch {}

      const sanitizedBankSnapshot = latestAttempt?.bankAccountSnapshot
        ? sanitizeBankSnapshot(latestAttempt.bankAccountSnapshot, canViewRawCredentials)
        : null;

      const expectedSettlementCurrency = (
        latestAttempt?.settlementCurrency ||
        o.settlementCurrency ||
        o.currency ||
        "USD"
      ).toUpperCase();

      const expectedSettlementAmountMinor =
        latestAttempt?.settlementAmountMinor ?? o.settlementAmountMinor ?? o.amountMinor ?? 0;

      const latestAttemptDTO: PaymentAttemptDTO | null = latestAttempt
        ? {
            id: latestAttempt.id,
            orderId: latestAttempt.orderId,
            attemptNumber: latestAttempt.attemptNumber,
            method: latestAttempt.method,
            subMethod: latestAttempt.subMethod || null,
            provider: latestAttempt.provider,
            status: latestAttempt.status as any,
            bankAccountId: latestAttempt.bankAccountId || null,
            bankAccountSnapshot: sanitizedBankSnapshot,
            settlementAmountMinor: latestAttempt.settlementAmountMinor ?? o.amountMinor ?? 0,
            settlementCurrency: latestAttempt.settlementCurrency || o.currency || "USD",
            settlementAmountFormatted: formatMoney({
              amountMinor: latestAttempt.settlementAmountMinor ?? o.amountMinor ?? 0,
              currency: latestAttempt.settlementCurrency || o.currency || "USD",
              showFree: false,
            }),
            fxRateMicros: latestAttempt.fxRateMicros ? String(latestAttempt.fxRateMicros) : null,
            fxRateSource: latestAttempt.fxRateSource || null,
            fxRoundingMode: latestAttempt.fxRoundingMode || null,
            quoteExpiresAt: latestAttempt.quoteExpiresAt
              ? latestAttempt.quoteExpiresAt.toISOString()
              : null,
            settledAmountMinor: latestAttempt.settledAmountMinor ?? null,
            settledCurrency: latestAttempt.settledCurrency || null,
            settlementReference: latestAttempt.settlementReference || null,
            fundsVerifiedAt: latestAttempt.fundsVerifiedAt
              ? latestAttempt.fundsVerifiedAt.toISOString()
              : null,
            receiptUrl: latestAttempt.receiptUrl || null,
            receiptKey: latestAttempt.receiptKey || null,
            hasReceipt: Boolean(latestAttempt.receiptKey),
            failureReason: latestAttempt.failureReason || null,
            createdAt: latestAttempt.createdAt.toISOString(),
          }
        : null;

      return {
        id: o.id,
        orderNumber: o.orderNumber,
        purpose: o.purpose as any,
        status: o.status as any,
        amountMinor: o.amountMinor,
        currency: o.currency,
        amountFormatted: formatMoney({
          amountMinor: o.amountMinor,
          currency: o.currency,
          showFree: false,
        }),
        settlementAmountMinor: expectedSettlementAmountMinor,
        settlementCurrency: expectedSettlementCurrency,
        settlementAmountFormatted: formatMoney({
          amountMinor: expectedSettlementAmountMinor,
          currency: expectedSettlementCurrency,
          showFree: false,
        }),
        subMethod: latestAttempt?.subMethod || null,
        productTitle:
          o.productTitleSnapshot ||
          o.course?.title ||
          o.tier?.name ||
          o.offer?.name ||
          o.purpose ||
          "Order",
        pricingRegion: o.pricingRegion || null,
        regionalRuleSnapshot: o.regionalRuleSnapshot || null,
        createdAt: o.createdAt.toISOString(),
        paidAt: o.paidAt ? o.paidAt.toISOString() : null,
        fulfilledAt: o.fulfilledAt ? o.fulfilledAt.toISOString() : null,
        user: o.user
          ? {
              id: o.user.id,
              name: o.user.name || null,
              email: o.user.email || null,
              pricingRegion: o.user.pricingRegion || null,
            }
          : null,
        latestAttempt: latestAttemptDTO,
      };
    });

    const totalPages = Math.ceil(totalCount / limit) || 1;

    const responsePayload: DesktopPaymentOrdersResponse = {
      success: true,
      orders: formattedOrders,
      totalCount,
      underReviewCount,
      summary: {
        totalOrders: totalCount,
        underReviewCount,
        fulfilledCount,
        pendingCount,
        failedCount,
        currencyTotals,
      },
      pagination: {
        page,
        limit,
        totalPages,
      },
    };

    return NextResponse.json(responsePayload);
  } catch (err: any) {
    console.error("[Desktop Admin Payments GET] Error:", err);
    return NextResponse.json(
      {
        success: false,
        error: err.message || "Failed to fetch orders ledger.",
        code: "SERVER_ERROR",
      },
      { status: 500 }
    );
  }
}
