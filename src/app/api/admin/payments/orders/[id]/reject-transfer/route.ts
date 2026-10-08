import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import { createAuditLog } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

/**
 * POST /api/admin/payments/orders/[id]/reject-transfer
 *
 * Staff administrative action to reject an invalid, unconfirmed, or fraudulent bank transfer.
 * Requires `commerce.payments.reject` capability and mandatory rejection reason.
 */
export async function POST(
  req: Request,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireStaffCapability40("commerce.payments.reject");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await props.params;
    const body = await req.json().catch(() => ({}));
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";

    if (!reason) {
      return NextResponse.json(
        { error: "A rejection reason must be provided.", code: "REASON_REQUIRED" },
        { status: 400 }
      );
    }

    const outcome = await prisma.$transaction(async (tx) => {
      // 1. Fetch target Order and latest bank transfer attempt
      const order = await tx.order.findFirst({
        where: {
          OR: [{ id }, { orderNumber: id }],
        },
        include: {
          paymentAttempts: {
            where: { provider: "MANUAL_BANK_TRANSFER" },
            orderBy: { attemptNumber: "desc" },
            take: 1,
          },
        },
      });

      if (!order) {
        throw { code: "ORDER_NOT_FOUND", message: "Order not found." };
      }

      // 2. Lock the resolved order row
      try {
        await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${order.id} FOR UPDATE`;
      } catch {
        // Fallback for SQLite/test mock environments
      }

      if (order.status === "FULFILLED" || order.status === "PAID") {
        throw {
          code: "ORDER_ALREADY_FULFILLED",
          message: "Cannot reject an order that has already been fulfilled.",
        };
      }

      const attempt = order.paymentAttempts[0];
      if (!attempt) {
        throw {
          code: "ATTEMPT_NOT_FOUND",
          message: "No bank transfer payment attempt exists for this order.",
        };
      }

      if (attempt.status !== "UNDER_REVIEW" && attempt.status !== "AWAITING_PAYMENT") {
        throw {
          code: "INVALID_ATTEMPT_STATUS",
          message: `Cannot reject attempt in "${attempt.status}" status.`,
        };
      }

      const now = new Date();

      // 2. Update PaymentAttempt to FAILED
      await tx.paymentAttempt.update({
        where: { id: attempt.id },
        data: {
          status: "FAILED",
          failureReason: reason,
          failureCode: "BANK_TRANSFER_REJECTED",
        },
      });

      // 3. Update Order status back to PENDING so student can resubmit or re-attempt
      await tx.order.update({
        where: { id: order.id },
        data: {
          status: "PENDING",
          notes: `Attempt #${attempt.attemptNumber} rejected: ${reason}`,
        },
      });

      // 4. Update Legacy Payment Bridge row if present
      const legacyBridge = await tx.payment.findFirst({
        where: { orderId: order.id },
      });
      if (legacyBridge) {
        await tx.payment.update({
          where: { id: legacyBridge.id },
          data: {
            status: "REJECTED",
            rejectedAt: now,
            rejectionReason: reason,
            notes: `${legacyBridge.notes ? legacyBridge.notes + " | " : ""}Rejected: ${reason}`,
          },
        });
      }

      // 5. Notify Student
      await tx.notification.create({
        data: {
          userId: order.userId,
          title: "Bank Transfer Submission Rejected",
          message: `Your payment submission for Order ${order.orderNumber} was not approved: "${reason}". You may review instructions and resubmit.`,
          type: "PAYMENT",
          link: `/account`,
        },
      });

      // 6. Audit Log
      await createAuditLog({
        action: "BANK_TRANSFER_REJECTED",
        adminId: auth.user.id,
        userId: order.userId,
        courseId: order.courseId || undefined,
        client: tx,
        metadata: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          attemptId: attempt.id,
          reason,
        },
      });

      return { orderId: order.id, orderNumber: order.orderNumber, attemptId: attempt.id };
    });

    return NextResponse.json({
      success: true,
      message: "Bank transfer rejected.",
      result: outcome,
    });
  } catch (err: any) {
    console.error("[Reject Transfer] Error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to reject bank transfer.", code: err.code || "REJECTION_FAILED" },
      { status: 400 }
    );
  }
}
