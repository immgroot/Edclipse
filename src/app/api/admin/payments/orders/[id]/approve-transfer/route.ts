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

    // 1. Strict boolean funds-received confirmation check (reject undefined, null, false, non-booleans)
    if (body.fundsReceivedConfirmed !== true) {
      return NextResponse.json(
        {
          error:
            "Cannot approve bank transfer without explicit boolean confirmation (fundsReceivedConfirmed: true) that actual settled funds were received in the destination bank account.",
          code: "FUNDS_NOT_CONFIRMED",
        },
        { status: 400 }
      );
    }

    // 2. Explicit positive integer settledAmountMinor required (never fabricate from order)
    if (
      typeof body.settledAmountMinor !== "number" ||
      !Number.isSafeInteger(body.settledAmountMinor) ||
      body.settledAmountMinor <= 0
    ) {
      return NextResponse.json(
        {
          error:
            "An explicit positive integer settledAmountMinor is required to verify bank transfer settlement.",
          code: "INVALID_SETTLED_AMOUNT",
        },
        { status: 400 }
      );
    }
    const settledAmountMinor = body.settledAmountMinor;

    // 3. Explicit valid settledCurrency required (never fabricate from order)
    const rawSettledCurrency =
      typeof body.settledCurrency === "string" ? body.settledCurrency.trim().toUpperCase() : "";
    if (!["USD", "PKR", "INR"].includes(rawSettledCurrency)) {
      return NextResponse.json(
        {
          error:
            "An explicit valid settledCurrency (USD, PKR, or INR) is required to verify bank transfer settlement.",
          code: "INVALID_SETTLED_CURRENCY",
        },
        { status: 400 }
      );
    }
    const settledCurrency = rawSettledCurrency;

    // 4. Explicit non-empty bank-issued settlementReference required
    const settlementReference =
      typeof body.settlementReference === "string" && body.settlementReference.trim()
        ? body.settlementReference.trim()
        : null;
    if (!settlementReference) {
      return NextResponse.json(
        {
          error:
            "A non-empty bank-issued settlementReference (UTR, Raast ID, wire reference, or statement ID) is required to approve a bank transfer.",
          code: "MISSING_SETTLEMENT_REFERENCE",
        },
        { status: 400 }
      );
    }



    // 5. Explicit reviewed receipt identifier required
    const reconciliationLineId =
      typeof body.reconciliationLineId === "string" && body.reconciliationLineId.trim()
        ? body.reconciliationLineId.trim()
        : typeof body.lineId === "string" && body.lineId.trim()
        ? body.lineId.trim()
        : null;

    const reviewedReceiptKey =
      typeof body.receiptKey === "string" && body.receiptKey.trim()
        ? body.receiptKey.trim()
        : typeof body.reviewedReceiptKey === "string" && body.reviewedReceiptKey.trim()
        ? body.reviewedReceiptKey.trim()
        : null;
    if (!reviewedReceiptKey && !reconciliationLineId) {
      return NextResponse.json(
        {
          error:
            "An explicit reviewed receipt identifier (receiptKey) is required to confirm which uploaded receipt was inspected.",
          code: "MISSING_REVIEWED_RECEIPT_KEY",
        },
        { status: 400 }
      );
    }

    const suppliedBankAccountId =
      typeof body.bankAccountId === "string" && body.bankAccountId.trim()
        ? body.bankAccountId.trim()
        : typeof body.receivingBankAccountId === "string" && body.receivingBankAccountId.trim()
        ? body.receivingBankAccountId.trim()
        : null;

    const canonicalRefLockKey = settlementReference.toUpperCase();

    const isNonPostgresTestMockError = (lockErr: any) =>
      process.env.NODE_ENV === "test" &&
      (String(lockErr?.message || "").includes("sqlite") ||
        String(lockErr?.message || "").includes("SQLite") ||
        String(lockErr?.message || "").includes("syntax error"));

    const fulfillmentOutcome = await prisma.$transaction(async (tx) => {
      // Acquire transaction-scoped PostgreSQL advisory lock on canonical settlementReference
      // to serialize concurrent approvals of distinct orders attempting to use the same bank reference
      try {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${canonicalRefLockKey}))::text as locked`;
      } catch (lockErr: any) {
        if (!isNonPostgresTestMockError(lockErr)) {
          throw lockErr;
        }
      }

      // 0. Reconciliation Line Verification & Row Lock (if line provided)
      let reconciliationLine: any = null;
      if (reconciliationLineId) {
        try {
          await tx.$queryRaw`SELECT id FROM "PaymentReconciliationLine" WHERE id = ${reconciliationLineId} FOR UPDATE`;
        } catch (lockErr: any) {
          if (!isNonPostgresTestMockError(lockErr)) {
            throw lockErr;
          }
        }

        reconciliationLine = await tx.paymentReconciliationLine.findUnique({
          where: { id: reconciliationLineId },
          include: { batch: { select: { bankAccountId: true } } },
        });

        if (!reconciliationLine) {
          throw {
            code: "RECONCILIATION_LINE_NOT_FOUND",
            message: `Reconciliation line "${reconciliationLineId}" was not found.`,
          };
        }

        if (reconciliationLine.status === "SETTLED" || reconciliationLine.settledAt !== null) {
          throw {
            code: "RECONCILIATION_LINE_ALREADY_SETTLED",
            message: `Reconciliation line "${reconciliationLineId}" has already been used to settle a payment and cannot be reused.`,
          };
        }

        if (!["UNMATCHED", "SUGGESTED", "MANUALLY_MATCHED"].includes(reconciliationLine.status)) {
          throw {
            code: "RECONCILIATION_LINE_NOT_SETTLEABLE",
            message: `Reconciliation line status "${reconciliationLine.status}" is not eligible for settlement.`,
          };
        }

        if (reconciliationLine.direction !== "CREDIT") {
          throw {
            code: "INVALID_RECONCILIATION_LINE_DIRECTION",
            message: `Cannot settle an order against a ${reconciliationLine.direction} statement line. Only CREDIT lines are eligible for settlement.`,
          };
        }

        if (reconciliationLine.currency.toUpperCase() !== settledCurrency) {
          throw {
            code: "RECONCILIATION_CURRENCY_MISMATCH",
            message: `Reconciliation line currency "${reconciliationLine.currency}" does not match settled currency "${settledCurrency}".`,
          };
        }

        if (reconciliationLine.amountMinor !== BigInt(settledAmountMinor)) {
          throw {
            code: "RECONCILIATION_AMOUNT_MISMATCH",
            message: `Reconciliation line amount (${reconciliationLine.amountMinor.toString()} minor units) does not match settled amount (${settledAmountMinor} minor units).`,
          };
        }
      }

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
        if (!isNonPostgresTestMockError(lockErr)) {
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

      const initialAttempt = order.paymentAttempts[0];
      if (!initialAttempt) {
        throw {
          code: "ATTEMPT_NOT_FOUND",
          message: "No bank transfer payment attempt exists for this order.",
        };
      }

      // Lock PaymentAttempt row exclusively
      try {
        await tx.$queryRaw`SELECT id FROM "PaymentAttempt" WHERE id = ${initialAttempt.id} FOR UPDATE`;
      } catch (lockErr: any) {
        if (!isNonPostgresTestMockError(lockErr)) {
          throw lockErr;
        }
      }

      const attempt = await tx.paymentAttempt.findUnique({
        where: { id: initialAttempt.id },
      });
      if (!attempt) {
        throw {
          code: "ATTEMPT_NOT_FOUND",
          message: "No bank transfer payment attempt exists for this order.",
        };
      }

      // 5. Receipt verification & substitution defense
      if (reconciliationLine) {
        if (attempt.receiptKey && reviewedReceiptKey && attempt.receiptKey !== reviewedReceiptKey) {
          throw {
            code: "RECEIPT_SUBSTITUTION_DETECTED",
            message:
              "The receipt currently attached to this order does not match the version reviewed. Re-review the updated receipt before approving.",
          };
        }
      } else {
        if (attempt.status !== "UNDER_REVIEW" || !attempt.receiptKey) {
          throw {
            code: "NO_RECEIPT_SUBMITTED",
            message: "Cannot approve bank transfer: No payment proof receipt has been submitted for this order.",
          };
        }

        if (attempt.receiptKey !== reviewedReceiptKey) {
          throw {
            code: "RECEIPT_SUBSTITUTION_DETECTED",
            message:
              "The receipt currently attached to this order does not match the version reviewed. Re-review the updated receipt before approving.",
          };
        }
      }

      // 6. Settled funds amount, currency, and receiving bank account verification
      const expectedSettlementCurrency = (
        attempt.settlementCurrency || lockedOrder.currency
      ).toUpperCase();
      const expectedSettlementAmountMinor =
        typeof attempt.settlementAmountMinor === "number" && attempt.settlementAmountMinor > 0
          ? attempt.settlementAmountMinor
          : lockedOrder.amountMinor;

      if (settledCurrency !== expectedSettlementCurrency) {
        throw {
          code: "SETTLEMENT_CURRENCY_MISMATCH",
          message: `Settled currency "${settledCurrency}" does not match expected settlement currency "${expectedSettlementCurrency}".`,
        };
      }

      if (settledAmountMinor < expectedSettlementAmountMinor) {
        throw {
          code: "UNDERPAID_SETTLEMENT_BLOCKED",
          message: `Settled bank amount (${settledAmountMinor} ${settledCurrency}) is less than the required settlement amount (${expectedSettlementAmountMinor} ${expectedSettlementCurrency}). Partial bank transfers cannot auto-fulfill orders.`,
        };
      }

      // Match receiving account strictly to the immutable snapshotted attempt account; never trust a client substitute ID
      let snapshotData: any = null;
      if (attempt.bankAccountSnapshot) {
        try {
          snapshotData = JSON.parse(attempt.bankAccountSnapshot);
        } catch {
          snapshotData = null;
        }
      }

      const snapshottedBankAccountId: string | null =
        snapshotData?.bankAccountId || attempt.bankAccountId || null;
      const snapshottedBankCurrency: string | null = snapshotData?.currency
        ? String(snapshotData.currency).trim().toUpperCase()
        : null;

      if (
        suppliedBankAccountId &&
        (!snapshottedBankAccountId || suppliedBankAccountId !== snapshottedBankAccountId)
      ) {
        throw {
          code: "RECEIVING_BANK_ACCOUNT_MISMATCH",
          message: `Client-supplied bankAccountId "${suppliedBankAccountId}" does not match the immutable snapshotted receiving account "${snapshottedBankAccountId || "none"}" on this payment attempt.`,
        };
      }

      const verifiedBankAccountId = snapshottedBankAccountId;

      if (
        reconciliationLine &&
        reconciliationLine.batch?.bankAccountId &&
        reconciliationLine.batch.bankAccountId !== verifiedBankAccountId
      ) {
        throw {
          code: "RECONCILIATION_BANK_ACCOUNT_MISMATCH",
          message: `Reconciliation line belongs to bank account "${reconciliationLine.batch.bankAccountId}" which does not match order destination bank account "${verifiedBankAccountId}".`,
        };
      }

      if (
        snapshottedBankCurrency &&
        snapshottedBankCurrency !== expectedSettlementCurrency
      ) {
        throw {
          code: "BANK_ACCOUNT_CURRENCY_MISMATCH",
          message: `Snapshotted receiving bank account is denominated in ${snapshottedBankCurrency}, which does not match expected settlement currency ${expectedSettlementCurrency}.`,
        };
      }

      if (verifiedBankAccountId && verifiedBankAccountId !== "legacy-default") {
        const bankAcc = await tx.bankAccount.findUnique({
          where: { id: verifiedBankAccountId },
        });
        if (
          bankAcc &&
          !snapshottedBankCurrency &&
          bankAcc.currency.toUpperCase() !== expectedSettlementCurrency
        ) {
          throw {
            code: "BANK_ACCOUNT_CURRENCY_MISMATCH",
            message: `Receiving bank account "${bankAcc.bankName}" is denominated in ${bankAcc.currency}, which does not match expected settlement currency ${expectedSettlementCurrency}.`,
          };
        }
      }

      // 7. Atomic duplicate settlementReference check + DB unique constraint claim
      const duplicateRefAttempt = await tx.paymentAttempt.findFirst({
        where: {
          settlementReference: {
            equals: settlementReference,
            mode: "insensitive",
          },
          id: { not: attempt.id },
        },
      });
      if (duplicateRefAttempt) {
        throw {
          code: "DUPLICATE_SETTLEMENT_REFERENCE",
          message: `Bank transaction reference "${settlementReference}" has already been used to verify another payment attempt.`,
        };
      }

      // Claim settlementReference on PaymentAttempt BEFORE fulfillment so the DB UNIQUE constraint
      // ("PaymentAttempt_settlementReference_key") guarantees uniqueness before any entitlement is granted
      await tx.paymentAttempt.update({
        where: { id: attempt.id },
        data: {
          settlementReference,
        },
      });

      // 8. Generate Server-Authoritative Cryptographic Proof with STAFF_AUTHORIZED_SESSION
      const authoritativeFulfillAmount = lockedOrder.amountMinor;

      const proof = createAuthoritativePaymentProof({
        provider: "MANUAL_BANK_TRANSFER",
        providerPaymentId: attempt.providerPaymentId || lockedOrder.orderNumber,
        orderNumber: lockedOrder.orderNumber,
        amountMinor: authoritativeFulfillAmount,
        currency: lockedOrder.currency,
        authoritativeSource: "STAFF_AUTHORIZED_SESSION",
      });

      // 9. Execute Atomic Fulfillment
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
            expectedSettlementAmountMinor,
            expectedSettlementCurrency,
            settlementReference,
            verifiedBankAccountId,
            reviewedReceiptKey,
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
          status: settledAmountMinor > expectedSettlementAmountMinor ? "OVERPAID" : "PAID",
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

      // 9b. Update PaymentReconciliationLine if line was supplied
      if (reconciliationLine) {
        await tx.paymentReconciliationLine.update({
          where: { id: reconciliationLine.id },
          data: {
            status: "SETTLED",
            suggestedOrderId: lockedOrder.id,
            suggestedPaymentAttemptId: attempt.id,
            settledByUserId: auth.user.id,
            settledAt: now,
          },
        });

        await tx.paymentReconciliationBatch.update({
          where: { id: reconciliationLine.batchId },
          data: {
            settledCount: { increment: 1 },
          },
        });
      }

      // 10. Notify Student
      await tx.notification.create({
        data: {
          userId: lockedOrder.userId,
          title: "Bank Transfer Approved",
          message: `Your payment for Order ${lockedOrder.orderNumber} has been verified and approved! Access has been activated.`,
          type: "PAYMENT",
          link: lockedOrder.courseId ? `/courses` : `/account`,
        },
      });

      // 11. Audit Log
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
          reviewedReceiptKey,
          bankAccountId: verifiedBankAccountId,
          attemptId: attempt.id,
          staffNotes,
          reconciliationLineId: reconciliationLine ? reconciliationLine.id : null,
          reconciliationBatchId: reconciliationLine ? reconciliationLine.batchId : null,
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
    if (err?.code === "P2002") {
      return NextResponse.json(
        {
          error: "Bank transaction reference has already been used to verify another payment attempt.",
          code: "DUPLICATE_SETTLEMENT_REFERENCE",
        },
        { status: 409 }
      );
    }
    const status =
      err.code === "SELF_APPROVAL_FORBIDDEN"
        ? 403
        : err.code === "DUPLICATE_SETTLEMENT_REFERENCE" ||
          err.code === "RECONCILIATION_LINE_ALREADY_SETTLED"
        ? 409
        : err.code === "ORDER_NOT_FOUND" ||
          err.code === "RECONCILIATION_LINE_NOT_FOUND"
        ? 404
        : 400;
    return NextResponse.json(
      { error: err.message || "Failed to approve bank transfer.", code: err.code || "APPROVAL_FAILED" },
      { status }
    );
  }
}
