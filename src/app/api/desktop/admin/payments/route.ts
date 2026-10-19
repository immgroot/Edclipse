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
import { sanitizeBankSnapshot, resolveSettlementFinancials } from "@/lib/payments/bank-config";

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
          id: true,
          status: true,
          amountMinor: true,
          currency: true,
          settlementAmountMinor: true,
          settlementCurrency: true,
          paymentAttempts: {
            where: { status: { in: ["PAID", "OVERPAID"] } },
            select: {
              settledAmountMinor: true,
              settledCurrency: true,
              paidAmountMinor: true,
              paidCurrency: true,
              settlementAmountMinor: true,
              settlementCurrency: true,
            },
            orderBy: { attemptNumber: "desc" },
            take: 1,
          },
        },
      }),
    ]);

    // Build per-currency totals safely with integer minor units
    // Map key: ISO 4217 Currency Code (e.g. "USD", "PKR", "INR")
    const currencyTotalsMap = new Map<
      string,
      { totalMinor: number; settledMinor: number; count: number }
    >();

    // Initialize all supported platform bank currencies to guarantee consistent display
    for (const cur of SUPPORTED_BANK_CURRENCIES) {
      currencyTotalsMap.set(cur, { totalMinor: 0, settledMinor: 0, count: 0 });
    }

    /**
     * Financial Aggregation Invariants (Payments 5.x):
     * 1. Count actual settled revenue ONLY when authoritative fulfilled state is confirmed.
     * 2. Separate order/pricing commitments from actual settled funds (never mix currencies).
     * 3. Use actual settlement currency for settled totals; never default missing metadata to USD.
     * 4. Handle incomplete historical records explicitly without inventing currency or revenue.
     * 5. Preserve integer-minor arithmetic and precision without floating-point conversion.
     */
    for (const o of fulfilledOrdersForTotals) {
      // 1. Authoritative Fulfillment State Guard
      if (o.status !== "FULFILLED") {
        continue;
      }

      // 2. Pricing / Order Commitment Attribution
      // Validate currency: do NOT default missing/empty currency to "USD"
      const rawOrderCur = typeof o.currency === "string" ? o.currency.trim().toUpperCase() : "";
      if (rawOrderCur && typeof o.amountMinor === "number" && Number.isSafeInteger(o.amountMinor) && o.amountMinor >= 0) {
        const orderBucket = currencyTotalsMap.get(rawOrderCur) || { totalMinor: 0, settledMinor: 0, count: 0 };
        orderBucket.totalMinor += o.amountMinor;
        orderBucket.count += 1;
        currencyTotalsMap.set(rawOrderCur, orderBucket);
      }

      // 3. Authoritative Settled Revenue Attribution
      // Determine confirmed settled currency and minor units using strict provenance
      const latestAttempt = o.paymentAttempts?.[0] || null;
      let settledCur: string | null = null;
      let settledAmount: number | null = null;

      // Priority 1: Verified settled funds from staff verification or gateway settlement
      if (
        typeof latestAttempt?.settledAmountMinor === "number" &&
        Number.isSafeInteger(latestAttempt.settledAmountMinor) &&
        latestAttempt.settledAmountMinor >= 0 &&
        typeof latestAttempt.settledCurrency === "string" &&
        latestAttempt.settledCurrency.trim()
      ) {
        settledCur = latestAttempt.settledCurrency.trim().toUpperCase();
        settledAmount = latestAttempt.settledAmountMinor;
      }
      // Priority 2: Confirmed paid funds from external gateway attempt
      else if (
        typeof latestAttempt?.paidAmountMinor === "number" &&
        Number.isSafeInteger(latestAttempt.paidAmountMinor) &&
        latestAttempt.paidAmountMinor >= 0 &&
        typeof latestAttempt.paidCurrency === "string" &&
        latestAttempt.paidCurrency.trim()
      ) {
        settledCur = latestAttempt.paidCurrency.trim().toUpperCase();
        settledAmount = latestAttempt.paidAmountMinor;
      }
      // Priority 3: Order-level locked settlement quote (when explicitly provided)
      else if (
        typeof o.settlementAmountMinor === "number" &&
        Number.isSafeInteger(o.settlementAmountMinor) &&
        o.settlementAmountMinor >= 0 &&
        typeof o.settlementCurrency === "string" &&
        o.settlementCurrency.trim()
      ) {
        settledCur = o.settlementCurrency.trim().toUpperCase();
        settledAmount = o.settlementAmountMinor;
      }
      // Priority 4: Attempt-level locked settlement quote (when explicitly provided)
      else if (
        typeof latestAttempt?.settlementAmountMinor === "number" &&
        Number.isSafeInteger(latestAttempt.settlementAmountMinor) &&
        latestAttempt.settlementAmountMinor >= 0 &&
        typeof latestAttempt?.settlementCurrency === "string" &&
        latestAttempt.settlementCurrency.trim()
      ) {
        settledCur = latestAttempt.settlementCurrency.trim().toUpperCase();
        settledAmount = latestAttempt.settlementAmountMinor;
      }
      // Priority 5: Base-currency order fulfilled without currency conversion
      else if (
        rawOrderCur &&
        typeof o.amountMinor === "number" &&
        Number.isSafeInteger(o.amountMinor) &&
        o.amountMinor >= 0
      ) {
        // Ensure there is no cross-currency conflict where a settlement currency was declared
        // but its amount is missing. Incomplete cross-currency records must NOT fall back to base amount.
        const orderSettleCur = typeof o.settlementCurrency === "string" ? o.settlementCurrency.trim().toUpperCase() : null;
        const attemptSettleCur = typeof latestAttempt?.settlementCurrency === "string" ? latestAttempt.settlementCurrency.trim().toUpperCase() : null;

        const hasCrossCurrencyConflict =
          (orderSettleCur && orderSettleCur !== rawOrderCur) ||
          (attemptSettleCur && attemptSettleCur !== rawOrderCur);

        if (!hasCrossCurrencyConflict) {
          settledCur = rawOrderCur;
          settledAmount = o.amountMinor;
        }
      }

      // 4. Attribute confirmed settled funds to the exact settlement currency bucket
      if (
        settledCur &&
        typeof settledAmount === "number" &&
        Number.isSafeInteger(settledAmount) &&
        settledAmount >= 0
      ) {
        const settleBucket = currencyTotalsMap.get(settledCur) || { totalMinor: 0, settledMinor: 0, count: 0 };
        settleBucket.settledMinor += settledAmount;
        currencyTotalsMap.set(settledCur, settleBucket);
      }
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

      const {
        orderCurrency: orderCur,
        expectedSettlementCurrency,
        expectedSettlementAmountMinor,
        attemptSettlementCurrency: attemptSettlementCur,
        attemptSettlementAmountMinor,
      } = resolveSettlementFinancials({ order: o, attempt: latestAttempt });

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
            settlementAmountMinor: attemptSettlementAmountMinor,
            settlementCurrency: attemptSettlementCur,
            settlementAmountFormatted: attemptSettlementCur
              ? formatMoney({
                  amountMinor: attemptSettlementAmountMinor,
                  currency: attemptSettlementCur,
                  showFree: false,
                })
              : "—",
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
        amountFormatted: orderCur
          ? formatMoney({
              amountMinor: o.amountMinor,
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
