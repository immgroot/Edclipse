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
 * Enforces:
 * - Pessimistic database row locking (`SELECT ... FOR UPDATE`)
 * - Self-approval prevention
 * - Receipt presence & receipt-substitution defense
 * - Actual settled funds verification (amount, currency, duplicate bank reference defense)
 * - Server-authoritative cryptographic proof & atomic fulfillment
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
    const staffNotes =
      typeof body.notes === "string"
        ? body.notes.trim()
        : typeof body.staffNotes === "string"
        ? body.staffNotes.trim()
        : null;
    const reviewedReceiptKey =
      typeof body.receiptKey === "string" ? body.receiptKey.trim() : null;
    const settlementReference =
      typeof body.settlementReference === "string" && body.settlementReference.trim()
        ? body.settlementReference.trim()
        : null;

    // Explicit funds-received confirmation check
    if (body.fundsReceivedConfirmed === false) {
      return NextResponse.json(
        {
          error:
            "Cannot approve bank transfer without confirming that actual settled funds were received in the destination bank account.",
          code: "FUNDS_NOT_CONFIRMED",
        },
        { status: 400 }
      );
    }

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
      } catch (lockErr: any) {
        if (process.env.NODE_ENV === "production") {
          throw lockErr;
        }
      }

      // Re-read fresh order status under lock
      const lockedOrder = await tx.order.findUnique({
        where: { id: order.id },
      });
      if (!lockedOrder) {
        throw { code: "ORDER_NOT_FOUND", message: "Order not found." };
      }

      // 3. Self-approval prevention
      if (lockedOrder.userId === auth.user.id) {
        throw {
          code: "SELF_APPROVAL_FORBIDDEN",
          message: "Self-approval is forbidden: Staff members cannot approve their own orders.",
        };
      }

      // 4. Exactly-once idempotency check
      if (lockedOrder.status === "FULFILLED" || lockedOrder.status === "PAID") {
        return {
          alreadyFulfilled: true,
          orderId: lockedOrder.id,
          orderNumber: lockedOrder.orderNumber,
        };
      }

      if (["CANCELLED", "EXPIRED", "REFUNDED"].includes(lockedOrder.status)) {
        throw {
          code: "INVALID_ORDER_STATUS",
          message: `Cannot approve order in "${lockedOrder.status}" status.`,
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

      // 6. Settled funds amount, currency, and duplicate reference verification
      const settledCurrency =
        typeof body.settledCurrency === "string" && body.settledCurrency.trim()
          ? body.settledCurrency.trim().toUpperCase()
          : lockedOrder.currency.toUpperCase();

      if (settledCurrency !== lockedOrder.currency.toUpperCase()) {
        throw {
          code: "SETTLEMENT_CURRENCY_MISMATCH",
          message: `Settled currency "${settledCurrency}" does not match order currency "${lockedOrder.currency}".`,
        };
      }

      const settledAmountMinor =
        typeof body.settledAmountMinor === "number" && Number.isFinite(body.settledAmountMinor)
          ? Math.floor(body.settledAmountMinor)
          : lockedOrder.amountMinor;

      if (settledAmountMinor < lockedOrder.amountMinor) {
        throw {
          code: "UNDERPAID_SETTLEMENT_BLOCKED",
          message: `Settled bank amount (${settledAmountMinor}) is less than the required order amount (${lockedOrder.amountMinor} ${lockedOrder.currency}). Partial bank transfers cannot auto-fulfill orders.`,
        };
      }

      if (settlementReference) {
        const duplicateRefAttempt = await tx.paymentAttempt.findFirst({
          where: {
            settlementReference,
            id: { not: attempt.id },
            status: { in: ["PAID", "OVERPAID"] },
          },
        });
        if (duplicateRefAttempt) {
          throw {
            code: "DUPLICATE_SETTLEMENT_REFERENCE",
            message: `Bank transaction reference "${settlementReference}" has already been used to verify another payment attempt.`,
          };
        }
      }

      // Verify receiving bank account currency if specified
      const verifiedBankAccountId =
        typeof body.bankAccountId === "string" && body.bankAccountId.trim()
          ? body.bankAccountId.trim()
          : attempt.bankAccountId || null;

      if (verifiedBankAccountId && verifiedBankAccountId !== "legacy-default") {
        const bankAcc = await tx.bankAccount.findUnique({
          where: { id: verifiedBankAccountId },
        });
        if (bankAcc && bankAcc.currency.toUpperCase() !== lockedOrder.currency.toUpperCase()) {
          throw {
            code: "BANK_ACCOUNT_CURRENCY_MISMATCH",
            message: `Receiving bank account "${bankAcc.bankName}" is denominated in ${bankAcc.currency}, which does not match order currency ${lockedOrder.currency}.`,
          };
        }
      }

      // 7. Generate Server-Authoritative Cryptographic Proof with STAFF_AUTHORIZED_SESSION
      // Note: ForWALLET_TOP_UP or purchases, fulfill the authoritative order amount (never auto-credit overpayment)
      const authoritativeFulfillAmount = lockedOrder.amountMinor;

      const proof = createAuthoritativePaymentProof({
        provider: "MANUAL_BANK_TRANSFER",
        providerPaymentId: attempt.providerPaymentId || lockedOrder.orderNumber,
        orderNumber: lockedOrder.orderNumber,
        amountMinor: authoritativeFulfillAmount,
        currency: lockedOrder.currency,
        authoritativeSource: "STAFF_AUTHORIZED_SESSION",
      });

      // 8. Execute Atomic Fulfillment
      const result = await fulfillConfirmedPayment(
        {
          orderId: lockedOrder.id,
          paymentAttemptId: attempt.id,
          providerPaymentId: attempt.providerPaymentId || lockedOrder.orderNumber,
          paidAmountMinor: authoritativeFulfillAmount,
          paidCurrency: lockedOrder.currency,
          verificationProof: proof,
          confirmedBy: "ADMIN",
          confirmedByActorId: auth.user.id,
          metadata: {
            staffNotes,
            settledAmountMinor,
            settledCurrency,
            settlementReference,
            verifiedBankAccountId,
            approvedByAdminEmail: auth.user.email,
          },
        },
        tx
      );

      if (!result.success) {
        throw { code: result.code || "FULFILLMENT_FAILED", message: result.error || "Fulfillment failed." };
      }

      const now = new Date();

      // Update PaymentAttempt with settlement verification metadata
      await tx.paymentAttempt.update({
        where: { id: attempt.id },
        data: {
          status: settledAmountMinor > lockedOrder.amountMinor ? "OVERPAID" : "PAID",
          paidAmountMinor: settledAmountMinor,
          paidCurrency: settledCurrency,
          settledAmountMinor,
          settledCurrency,
          settlementReference,
          fundsVerifiedByAdminId: auth.user.id,
          fundsVerifiedAt: now,
          paidAt: now,
        },
      });

      // Update Legacy Payment Bridge row if present
      const legacyBridge = await tx.payment.findFirst({
        where: { orderId: lockedOrder.id },
      });
      if (legacyBridge) {
        await tx.payment.update({
          where: { id: legacyBridge.id },
          data: {
            status: "VERIFIED",
            verifiedAt: now,
            verifiedByAdminId: auth.user.id,
            externalReference: settlementReference || legacyBridge.externalReference,
            notes: staffNotes
              ? `${legacyBridge.notes ? legacyBridge.notes + " | " : ""}Approved: ${staffNotes}`
              : legacyBridge.notes,
          },
        });
      }

      // 9. Notify Student
      await tx.notification.create({
        data: {
          userId: lockedOrder.userId,
          title: "Bank Transfer Approved",
          message: `Your payment for Order ${lockedOrder.orderNumber} has been verified and approved! Access has been activated.`,
          type: "PAYMENT",
          link: lockedOrder.courseId ? `/courses` : `/account`,
        },
      });

      // 10. Audit Log
      await createAuditLog({
        action: "BANK_TRANSFER_APPROVED",
        adminId: auth.user.id,
        userId: lockedOrder.userId,
        courseId: lockedOrder.courseId || undefined,
        client: tx,
        metadata: {
          orderId: lockedOrder.id,
          orderNumber: lockedOrder.orderNumber,
          amountMinor: lockedOrder.amountMinor,
          currency: lockedOrder.currency,
          settledAmountMinor,
          settledCurrency,
          settlementReference,
          bankAccountId: verifiedBankAccountId,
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
    const status =
      err.code === "SELF_APPROVAL_FORBIDDEN"
        ? 403
        : err.code === "DUPLICATE_SETTLEMENT_REFERENCE"
        ? 409
        : 400;
    return NextResponse.json(
      { error: err.message || "Failed to approve bank transfer.", code: err.code || "APPROVAL_FAILED" },
      { status }
    );
  }
}
