import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import { createAuditLog } from "@/lib/auth-server";
import { createAuthoritativePaymentProof } from "@/lib/payments/verification-proof";
import { fulfillConfirmedPayment } from "@/lib/payments/fulfillment-service-5-0";

export const dynamic = "force-dynamic";

/**
 * POST /api/admin/payments/orders/[id]/approve-transfer
 *
 * Staff administrative action to approve a verified bank transfer payment.
 * Requires `commerce.payments.verify` capability.
 * Enforces pessimistic database row locking, prevents self-approval, creates
 * server-authoritative cryptographic proof, and executes atomic fulfillment.
 */
export async function POST(
  req: Request,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireStaffCapability40("commerce.payments.verify");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await props.params;
    const body = await req.json().catch(() => ({}));
    const staffNotes = typeof body.notes === "string" ? body.notes.trim() : null;
    const reviewedReceiptKey = typeof body.receiptKey === "string" ? body.receiptKey.trim() : null;

    const fulfillmentOutcome = await prisma.$transaction(async (tx) => {
      // 1. Fetch Order and PaymentAttempt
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

      // 2. Acquire exclusive PostgreSQL row-level lock on the resolved order.id
      try {
        await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${order.id} FOR UPDATE`;
      } catch {
        // Fallback for SQLite/test mock environments
      }

      // 3. Self-approval prevention
      if (order.userId === auth.user.id) {
        throw {
          code: "SELF_APPROVAL_FORBIDDEN",
          message: "Self-approval is forbidden: Staff members cannot approve their own orders.",
        };
      }

      // 4. Exactly-once idempotency check
      if (order.status === "FULFILLED" || order.status === "PAID") {
        return { alreadyFulfilled: true, orderId: order.id, orderNumber: order.orderNumber };
      }

      if (["CANCELLED", "EXPIRED", "REFUNDED"].includes(order.status)) {
        throw {
          code: "INVALID_ORDER_STATUS",
          message: `Cannot approve order in "${order.status}" status.`,
        };
      }

      const attempt = order.paymentAttempts[0];
      if (!attempt) {
        throw {
          code: "ATTEMPT_NOT_FOUND",
          message: "No bank transfer payment attempt exists for this order.",
        };
      }

      // 5. Receipt verification & substitution defense
      if (attempt.status !== "UNDER_REVIEW" || !attempt.receiptKey) {
        throw {
          code: "NO_RECEIPT_SUBMITTED",
          message: "Cannot approve bank transfer: No payment proof receipt has been submitted for this order.",
        };
      }

      if (reviewedReceiptKey && attempt.receiptKey !== reviewedReceiptKey) {
        throw {
          code: "RECEIPT_SUBSTITUTION_DETECTED",
          message: "The receipt currently attached to this order does not match the version reviewed. Re-review the updated receipt before approving.",
        };
      }

      // 4. Generate Server-Authoritative Cryptographic Proof with STAFF_AUTHORIZED_SESSION
      const proof = createAuthoritativePaymentProof({
        provider: "MANUAL_BANK_TRANSFER",
        providerPaymentId: attempt.providerPaymentId || order.orderNumber,
        orderNumber: order.orderNumber,
        amountMinor: order.amountMinor,
        currency: order.currency,
        authoritativeSource: "STAFF_AUTHORIZED_SESSION",
      });

      // 5. Execute Atomic Fulfillment
      const result = await fulfillConfirmedPayment(
        {
          orderId: order.id,
          paymentAttemptId: attempt.id,
          providerPaymentId: attempt.providerPaymentId || order.orderNumber,
          paidAmountMinor: order.amountMinor,
          paidCurrency: order.currency,
          verificationProof: proof,
          confirmedBy: "ADMIN",
          confirmedByActorId: auth.user.id,
          metadata: {
            staffNotes,
            approvedByAdminEmail: auth.user.email,
          },
        },
        tx
      );

      if (!result.success) {
        throw { code: result.code || "FULFILLMENT_FAILED", message: result.error || "Fulfillment failed." };
      }

      // Update PaymentAttempt to PAID
      await tx.paymentAttempt.update({
        where: { id: attempt.id },
        data: {
          status: "PAID",
          paidAmountMinor: order.amountMinor,
          paidCurrency: order.currency,
          paidAt: new Date(),
        },
      });

      // Update Legacy Payment Bridge row if present
      const legacyBridge = await tx.payment.findFirst({
        where: { orderId: order.id },
      });
      if (legacyBridge) {
        await tx.payment.update({
          where: { id: legacyBridge.id },
          data: {
            status: "VERIFIED",
            verifiedAt: new Date(),
            verifiedByAdminId: auth.user.id,
            notes: staffNotes
              ? `${legacyBridge.notes ? legacyBridge.notes + " | " : ""}Approved: ${staffNotes}`
              : legacyBridge.notes,
          },
        });
      }

      // 6. Notify Student
      await tx.notification.create({
        data: {
          userId: order.userId,
          title: "Bank Transfer Approved",
          message: `Your payment for Order ${order.orderNumber} has been verified and approved! Access has been activated.`,
          type: "PAYMENT",
          link: order.courseId ? `/courses` : `/account`,
        },
      });

      // 7. Audit Log
      await createAuditLog({
        action: "BANK_TRANSFER_APPROVED",
        adminId: auth.user.id,
        userId: order.userId,
        courseId: order.courseId || undefined,
        client: tx,
        metadata: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          amountMinor: order.amountMinor,
          currency: order.currency,
          attemptId: attempt.id,
          staffNotes,
        },
      });

      return result;
    });

    return NextResponse.json({
      success: true,
      message: "Bank transfer approved successfully. Access provisioned.",
      result: fulfillmentOutcome,
    });
  } catch (err: any) {
    console.error("[Approve Transfer] Error:", err);
    const status = err.code === "SELF_APPROVAL_FORBIDDEN" ? 403 : 400;
    return NextResponse.json(
      { error: err.message || "Failed to approve bank transfer.", code: err.code || "APPROVAL_FAILED" },
      { status }
    );
  }
}
