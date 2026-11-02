import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import {
  matchStatementLineToCandidates,
  MatchCandidateOrder,
  ParsedStatementLine,
  AllowedStatementCurrency,
} from "@/lib/payments/reconciliation";
import { ReconciliationLineDTO } from "@edclipse/contracts";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/payments/reconciliation/lines/[id]
 *
 * Retrieves detailed metadata for a single statement line, along with top candidate orders
 * and advisory match justification breakdown for administrative inspection.
 * Requires `commerce.payments.view` capability.
 */
export async function GET(
  req: Request,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireStaffCapability40("commerce.payments.view");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await props.params;

    const line = await prisma.paymentReconciliationLine.findUnique({
      where: { id },
      include: {
        batch: {
          select: {
            id: true,
            filename: true,
            bankAccountId: true,
            currency: true,
            bankAccount: { select: { bankName: true, nickname: true } },
          },
        },
        suggestedOrder: {
          select: {
            id: true,
            orderNumber: true,
            amountMinor: true,
            currency: true,
            status: true,
            user: { select: { id: true, name: true, email: true } },
            paymentAttempts: {
              where: { provider: "MANUAL_BANK_TRANSFER" },
              orderBy: { attemptNumber: "desc" },
              take: 1,
            },
          },
        },
      },
    });

    if (!line) {
      return NextResponse.json(
        { error: `Reconciliation line "${id}" was not found.`, code: "LINE_NOT_FOUND" },
        { status: 404 }
      );
    }

    let matchReasons: string[] = [];
    if (line.matchReasonsJson) {
      try {
        matchReasons = JSON.parse(line.matchReasonsJson);
      } catch {
        matchReasons = [];
      }
    }

    const lineDTO: ReconciliationLineDTO = {
      id: line.id,
      batchId: line.batchId,
      lineNumber: line.lineNumber,
      lineFingerprint: line.lineFingerprint,
      fingerprintType: line.fingerprintType as any,
      bankTransactionId: line.bankTransactionId,
      bookingDate: line.bookingDate.toISOString().slice(0, 10),
      valueDate: line.valueDate ? line.valueDate.toISOString().slice(0, 10) : null,
      amountMinor: line.amountMinor.toString(),
      amountFormatted: `${(Number(line.amountMinor) / 100).toFixed(2)} ${line.currency}`,
      balanceAfterMinor: line.balanceAfterMinor ? line.balanceAfterMinor.toString() : null,
      direction: line.direction as any,
      currency: line.currency,
      rawNarrative: line.rawNarrative,
      extractedReference: line.extractedReference,
      counterpartyName: line.counterpartyName,
      counterpartyAccount: line.counterpartyAccount,
      suggestedOrderId: line.suggestedOrderId,
      suggestedOrderNumber: line.suggestedOrder?.orderNumber || null,
      suggestedOrderAmountMinor: line.suggestedOrder?.amountMinor || null,
      suggestedOrderCustomerName: line.suggestedOrder?.user?.name || null,
      suggestedPaymentAttemptId: line.suggestedPaymentAttemptId,
      suggestedReceiptKey: line.suggestedOrder?.paymentAttempts?.[0]?.receiptKey || null,
      suggestedOrderCurrency: line.suggestedOrder?.currency || null,
      matchConfidence: line.matchConfidence,
      matchReasons,
      status: line.status as any,
      settledByUserId: line.settledByUserId,
      settledAt: line.settledAt ? line.settledAt.toISOString() : null,
      rejectionReason: line.rejectionReason,
      createdAt: line.createdAt.toISOString(),
    };

    // If line is not settled, evaluate top candidates for administrative suggestions
    let candidatesEvaluation: any[] = [];
    const validCurrency = (["USD", "PKR", "INR"].includes(line.currency.toUpperCase())
      ? line.currency.toUpperCase()
      : "PKR") as AllowedStatementCurrency;

    if (line.status !== "SETTLED" && line.direction === "CREDIT") {
      const candidateOrdersRaw = await prisma.order.findMany({
        where: {
          currency: validCurrency,
          status: { in: ["PENDING", "SUBMITTED", "PENDING_VERIFICATION", "UNDER_REVIEW"] },
        },
        include: {
          user: { select: { id: true, name: true, email: true } },
          paymentAttempts: {
            where: { provider: "MANUAL_BANK_TRANSFER" },
            orderBy: { attemptNumber: "desc" },
            take: 1,
          },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 50,
      });

      const candidateOrders: MatchCandidateOrder[] = candidateOrdersRaw.map((o) => {
        const attempt = o.paymentAttempts[0];
        return {
          id: o.id,
          orderNumber: o.orderNumber,
          userId: o.userId,
          userDisplayName: o.user?.name || null,
          userEmail: o.user?.email || null,
          totalAmountMinor: o.amountMinor,
          currency: o.currency,
          status: o.status,
          createdAt: o.createdAt,
          updatedAt: o.updatedAt,
          paymentAttempts: attempt
            ? [
                {
                  id: attempt.id,
                  attemptNumber: attempt.attemptNumber,
                  provider: attempt.provider,
                  status: attempt.status,
                  bankAccountId: attempt.bankAccountId,
                  settlementReference: attempt.settlementReference,
                  receiptKey: attempt.receiptKey,
                  createdAt: attempt.createdAt,
                },
              ]
            : [],
        };
      });

      const lineForMatcher: ParsedStatementLine = {
        lineNumber: line.lineNumber,
        bookingDate: line.bookingDate,
        valueDate: line.valueDate,
        amountMinor: line.amountMinor,
        balanceAfterMinor: line.balanceAfterMinor,
        direction: line.direction as any,
        currency: validCurrency,
        rawNarrative: line.rawNarrative,
        extractedReference: line.extractedReference,
        counterpartyName: line.counterpartyName,
        counterpartyAccount: line.counterpartyAccount,
        lineFingerprint: line.lineFingerprint,
        fingerprintType: line.fingerprintType as any,
        bankTransactionId: line.bankTransactionId,
      };

      const match = matchStatementLineToCandidates(lineForMatcher, candidateOrders);
      if (match.suggestedOrderId) {
        candidatesEvaluation.push(match);
      }
    }

    return NextResponse.json({
      success: true,
      line: lineDTO,
      batch: {
        id: line.batch.id,
        filename: line.batch.filename,
        bankAccountId: line.batch.bankAccountId,
        bankName: line.batch.bankAccount.bankName,
      },
      topCandidateMatches: candidatesEvaluation,
    });
  } catch (err: any) {
    console.error("[Reconciliation Line Detail] Error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to retrieve line detail.", code: "INTERNAL_ERROR" },
      { status: 500 }
    );
  }
}
