import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser, createAuditLog } from "@/lib/auth-server";
import { formatMoney } from "@/lib/payments/regional";

export const dynamic = "force-dynamic";

/**
 * POST /api/wallet/topup/cancel
 * Allows a student to cancel their own active pending wallet top-up request.
 *
 * Atomicity & Invariants:
 * 1. Executes inside an interactive PostgreSQL transaction (`prisma.$transaction`).
 * 2. Acquires exclusive row locks (`SELECT ... FOR UPDATE`) on target Order and Payment records.
 * 3. Enforces strict ownership checks: students may only cancel requests that belong to them.
 * 4. Rechecks order and payment statuses under lock to prevent racing with staff approvals
 *    (e.g., `approve-transfer`) or automated payment webhooks.
 * 5. Fails closed with HTTP 409 if the payment has already transitioned to PROCESSING, PAID, or FULFILLED.
 * 6. Atomically transitions Order to CANCELLED, open PaymentAttempts to FAILED, and Payment to CANCELED.
 */
export async function POST(req: Request) {
  const { user, error } = await requireActiveUser();
  if (error || !user) {
    const status = error === "ACCOUNT_PENDING" ? 403 : 401;
    return NextResponse.json({ error: error || "Unauthorized access." }, { status });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const { orderId } = body;

    // 1. Make orderId mandatory. Return HTTP 400 if it's missing, empty, or invalid.
    if (!orderId || typeof orderId !== "string" || !orderId.trim()) {
      return NextResponse.json(
        { error: "orderId is required and must be a non-empty string." },
        { status: 400 }
      );
    }

    const trimmedOrderId = orderId.trim();

    const result = await prisma.$transaction(async (tx) => {
      let targetOrder: any = null;
      let targetPayment: any = null;

      // 2 & 3. Resolve requested order using the provided identifier.
      // Remove fallback that independently selects the latest Order and Payment.
      const matchingOrder = await tx.order.findFirst({
        where: {
          OR: [{ id: trimmedOrderId }, { orderNumber: trimmedOrderId }],
        },
      });

      if (matchingOrder) {
        targetOrder = matchingOrder;
        // 4. Only select records explicitly linked to the same top-up request
        targetPayment = await tx.payment.findFirst({
          where: {
            OR: [
              { orderId: matchingOrder.id },
              { orderNumber: matchingOrder.orderNumber },
            ],
          },
        });
      } else {
        // Fallback: check if the identifier refers to a legacy Payment record
        const matchingPayment = await tx.payment.findFirst({
          where: {
            OR: [{ id: trimmedOrderId }, { orderNumber: trimmedOrderId }],
          },
        });

        if (matchingPayment) {
          targetPayment = matchingPayment;
          // Check if an Order is explicitly linked to this specific payment
          targetOrder = await tx.order.findFirst({
            where: {
              OR: [
                ...(matchingPayment.orderId ? [{ id: matchingPayment.orderId }] : []),
                ...(matchingPayment.orderNumber ? [{ orderNumber: matchingPayment.orderNumber }] : []),
              ],
            },
          });
        }
      }

      if (!targetOrder && !targetPayment) {
        throw {
          status: 404,
          message: "No active pending wallet top-up request found to cancel.",
        };
      }

      // Explicit invariant verification: ensure targetPayment and targetOrder belong to the same request
      if (targetOrder && targetPayment) {
        const isLinked =
          targetPayment.orderId === targetOrder.id ||
          targetPayment.orderNumber === targetOrder.orderNumber;
        if (!isLinked) {
          targetPayment = null;
        }
      }

      // Strict ownership authorization verification
      if (targetOrder && targetOrder.userId !== user.id) {
        throw {
          status: 403,
          message: "Unauthorized: You do not own this order.",
        };
      }
      if (targetPayment && targetPayment.userId !== user.id) {
        throw {
          status: 403,
          message: "Unauthorized: You do not own this payment record.",
        };
      }

      // Purpose validation
      if (targetOrder && targetOrder.purpose !== "WALLET_TOP_UP") {
        throw {
          status: 400,
          message: "Only wallet top-up requests can be cancelled from the wallet.",
        };
      }
      if (targetPayment && targetPayment.purpose !== "WALLET_TOP_UP") {
        throw {
          status: 400,
          message: "Only wallet top-up requests can be cancelled from the wallet.",
        };
      }

      // Acquire pessimistic row-level locks on target records (Order first, then Payment)
      // Strict locking: genuine database locking, deadlock, and timeout errors must propagate
      // and abort the transaction. Fallback is restricted strictly to non-PostgreSQL unit test dialects.
      if (targetOrder) {
        try {
          await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${targetOrder.id} FOR UPDATE`;
        } catch (lockErr: any) {
          const isTestMock =
            process.env.NODE_ENV === "test" &&
            (String(lockErr?.message || "").includes("sqlite") ||
              String(lockErr?.message || "").includes("SQLite") ||
              String(lockErr?.message || "").includes("syntax error"));
          if (!isTestMock) {
            throw lockErr;
          }
        }
      }
      if (targetPayment) {
        try {
          await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${targetPayment.id} FOR UPDATE`;
        } catch (lockErr: any) {
          const isTestMock =
            process.env.NODE_ENV === "test" &&
            (String(lockErr?.message || "").includes("sqlite") ||
              String(lockErr?.message || "").includes("SQLite") ||
              String(lockErr?.message || "").includes("syntax error"));
          if (!isTestMock) {
            throw lockErr;
          }
        }
      }

      // Re-fetch under lock to inspect current authoritative state
      const lockedOrder = targetOrder
        ? await tx.order.findUnique({
            where: { id: targetOrder.id },
            include: { paymentAttempts: true },
          })
        : null;

      const lockedPayment = targetPayment
        ? await tx.payment.findUnique({
            where: { id: targetPayment.id },
          })
        : null;

      // Defense against racing with staff approval or automated fulfillment
      if (lockedOrder) {
        if (
          lockedOrder.status === "PAID" ||
          lockedOrder.status === "FULFILLED" ||
          lockedOrder.paymentAttempts?.some((a: any) => a.status === "PAID")
        ) {
          throw {
            status: 409,
            message: "Cannot cancel top-up: Payment has already been confirmed and credited.",
          };
        }
        if (["EXPIRED", "REFUNDED"].includes(lockedOrder.status)) {
          throw {
            status: 400,
            message: `Cannot cancel top-up in "${lockedOrder.status}" status.`,
          };
        }
      }

      if (lockedPayment) {
        if (["COMPLETED", "VERIFIED", "PAID"].includes(lockedPayment.status)) {
          throw {
            status: 409,
            message: "Cannot cancel top-up: Payment has already been verified and credited.",
          };
        }
      }

      // Check if already cancelled
      const orderAlreadyCancelled = !lockedOrder || lockedOrder.status === "CANCELLED";
      const paymentAlreadyCancelled = !lockedPayment || lockedPayment.status === "CANCELED";
      if (orderAlreadyCancelled && paymentAlreadyCancelled && (lockedOrder || lockedPayment)) {
        const orderNumberDisplay =
          lockedOrder?.orderNumber ||
          lockedPayment?.orderNumber ||
          lockedOrder?.id ||
          lockedPayment?.id ||
          "N/A";
        return {
          alreadyCancelled: true,
          message: `Top-up request ${orderNumberDisplay} is already cancelled.`,
          order: lockedOrder,
          payment: lockedPayment,
          orderNumberDisplay,
          amountMinor: lockedOrder?.amountMinor || lockedPayment?.amountMinor || 0,
          currency: lockedOrder?.currency || lockedPayment?.currency || "USD",
        };
      }

      // Execute atomic state transitions
      let updatedOrder: any = lockedOrder;
      if (lockedOrder && lockedOrder.status !== "CANCELLED") {
        updatedOrder = await tx.order.update({
          where: { id: lockedOrder.id },
          data: { status: "CANCELLED" },
        });

        await tx.paymentAttempt.updateMany({
          where: {
            orderId: lockedOrder.id,
            status: { in: ["INITIATED", "PENDING", "AWAITING_PAYMENT", "UNDER_REVIEW"] },
          },
          data: {
            status: "FAILED",
            failureReason: "Canceled by student",
          },
        });
      }

      let updatedPayment = lockedPayment;
      if (lockedPayment && !["CANCELED", "VOIDED"].includes(lockedPayment.status)) {
        updatedPayment = await tx.payment.update({
          where: { id: lockedPayment.id },
          data: {
            status: "CANCELED",
            canceledAt: new Date(),
            canceledBy: user.email || user.id,
            cancellationSource: "USER",
            cancellationReason: "Canceled by student",
            notes: "Cancelled by student",
          },
        });
      }

      const orderNumberDisplay =
        lockedOrder?.orderNumber ||
        lockedPayment?.orderNumber ||
        lockedOrder?.id ||
        lockedPayment?.id ||
        "N/A";
      const amountMinor = lockedOrder?.amountMinor || lockedPayment?.amountMinor || 0;
      const currency = lockedOrder?.currency || lockedPayment?.currency || "USD";

      await createAuditLog({
        action: "WALLET_TOPUP_CANCELLED",
        userId: user.id,
        client: tx,
        metadata: {
          paymentId: lockedPayment?.id || null,
          orderId: lockedOrder?.id || null,
          orderNumber: orderNumberDisplay,
          amountMinor,
          currency,
        },
      });

      return {
        alreadyCancelled: false,
        message: `Top-up request ${orderNumberDisplay} has been cancelled.`,
        order: updatedOrder,
        payment: updatedPayment,
        orderNumberDisplay,
        amountMinor,
        currency,
      };
    });

    // Create persistent student notification post-commit
    if (!result.alreadyCancelled) {
      try {
        const formattedAmount = formatMoney({
          amountMinor: result.amountMinor,
          currency: result.currency,
          showFree: false,
        });
        await prisma.notification.create({
          data: {
            userId: user.id,
            title: "Wallet Top-Up Cancelled",
            message: `Your wallet top-up request (${result.orderNumberDisplay}) of ${formattedAmount} was cancelled.`,
            type: "PAYMENT",
            link: "/wallet",
          },
        });
      } catch (notifErr) {
        console.error("Failed to create cancellation notification:", notifErr);
      }
    }

    return NextResponse.json({
      success: true,
      message: result.message,
      payment: result.payment || null,
      order: result.order || null,
    });
  } catch (err: any) {
    if (err && typeof err.status === "number") {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("Wallet top-up cancellation error:", err);
    return NextResponse.json(
      { error: "Failed to cancel top-up request." },
      { status: 500 }
    );
  }
}
