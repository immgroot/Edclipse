import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireDesktopStaff } from "@/lib/desktop-auth";
import { formatMoney } from "@/lib/payments/regional";
import {
  WireQueueResponse,
  WireTransferQueueItemDTO,
} from "@edclipse/contracts/payments";
import { sanitizeBankSnapshot, resolveSettlementFinancials } from "@/lib/payments/bank-config";

export const dynamic = "force-dynamic";

/**
 * GET /api/desktop/admin/payments/wire-queue
 *
 * Dedicated verification queue for pending manual wire/bank transfer payments.
 * Returns all payment attempts currently marked as `UNDER_REVIEW` awaiting staff verification,
 * sorted in FIFO order (oldest first).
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
          message: "Staff member lacks permission to view wire transfer review queue.",
        },
        { status: 403 }
      );
    }

    const canViewRawCredentials = Boolean(
      isSuper || (auth.capabilities && auth.capabilities["commerce.payments.edit_details"])
    );

    const queueWhere = {
      provider: "MANUAL_BANK_TRANSFER",
      status: "UNDER_REVIEW",
    } as const;

    const [attempts, totalCount] = await Promise.all([
      prisma.paymentAttempt.findMany({
        where: queueWhere,
        include: {
          order: {
            include: {
              user: {
                select: { id: true, name: true, email: true },
              },
              course: {
                select: { id: true, title: true },
              },
              tier: {
                select: { id: true, name: true },
              },
              offer: {
                select: { id: true, name: true },
              },
            },
          },
        },
        orderBy: { createdAt: "asc" },
        take: 100,
      }),
      prisma.paymentAttempt.count({ where: queueWhere }),
    ]);

    const items: WireTransferQueueItemDTO[] = attempts.map((att) => {
      const sanitizedBankSnapshot = att.bankAccountSnapshot
        ? sanitizeBankSnapshot(att.bankAccountSnapshot, canViewRawCredentials)
        : null;

      const order = att.order;
      const {
        orderCurrency: orderCur,
        expectedSettlementCurrency,
        expectedSettlementAmountMinor,
      } = resolveSettlementFinancials({ order: att.order, attempt: att });

      return {
        orderId: order.id,
        orderNumber: order.orderNumber,
        attemptId: att.id,
        user: {
          id: order.user?.id || "",
          name: order.user?.name || null,
          email: order.user?.email || null,
        },
        productTitle:
          order.productTitleSnapshot ||
          order.course?.title ||
          order.tier?.name ||
          order.offer?.name ||
          order.purpose ||
          "Order",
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
        bankAccountId: att.bankAccountId || null,
        bankAccountSnapshot: sanitizedBankSnapshot,
        settlementReference: att.settlementReference || null,
        receiptKey: att.receiptKey || null,
        receiptUrl: att.receiptUrl || null,
        hasReceipt: Boolean(att.receiptKey),
        status: att.status as any,
        createdAt: att.createdAt.toISOString(),
      };
    });

    const responsePayload: WireQueueResponse = {
      success: true,
      items,
      totalCount,
    };

    return NextResponse.json(responsePayload);
  } catch (err: any) {
    console.error("[Desktop Admin Wire Queue GET] Error:", err);
    return NextResponse.json(
      {
        success: false,
        error: err.message || "Failed to fetch wire transfer queue.",
        code: "SERVER_ERROR",
      },
      { status: 500 }
    );
  }
}
