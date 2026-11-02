import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import {
  ReconciliationBatchSummaryDTO,
  ReconciliationLineDTO,
  ReconciliationBatchDetailResponseDTO,
} from "@edclipse/contracts";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/payments/reconciliation/batches/[id]
 *
 * Retrieves batch summary details and its paginated normalized transaction lines.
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
    const { searchParams } = new URL(req.url);
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(searchParams.get("limit") || "50", 10) || 50));
    const skip = (page - 1) * limit;

    const lineStatus = searchParams.get("status") || undefined;
    const direction = searchParams.get("direction") || undefined;
    const tier = searchParams.get("tier") || undefined;

    const batch = await prisma.paymentReconciliationBatch.findUnique({
      where: { id },
      include: {
        bankAccount: { select: { bankName: true, nickname: true } },
        uploadedByUser: { select: { name: true, email: true } },
      },
    });

    if (!batch) {
      return NextResponse.json(
        { error: `Reconciliation batch "${id}" was not found.`, code: "BATCH_NOT_FOUND" },
        { status: 404 }
      );
    }

    const lineWhere: any = { batchId: batch.id };
    if (lineStatus && lineStatus !== "ALL") {
      lineWhere.status = lineStatus;
    }
    if (direction && direction !== "ALL") {
      lineWhere.direction = direction;
    }
    if (tier && tier !== "ALL") {
      lineWhere.fingerprintType = tier;
    }

    const [totalLinesCount, rawLines] = await Promise.all([
      prisma.paymentReconciliationLine.count({ where: lineWhere }),
      prisma.paymentReconciliationLine.findMany({
        where: lineWhere,
        orderBy: { lineNumber: "asc" },
        skip,
        take: limit,
        include: {
          suggestedOrder: {
            select: {
              orderNumber: true,
              amountMinor: true,
              user: { select: { name: true, email: true } },
              paymentAttempts: {
                where: { provider: "MANUAL_BANK_TRANSFER" },
                orderBy: { attemptNumber: "desc" },
                take: 1,
                select: { receiptKey: true },
              },
            },
          },
        },
      }),
    ]);

    const batchSummary: ReconciliationBatchSummaryDTO = {
      id: batch.id,
      bankAccountId: batch.bankAccountId,
      bankAccountNickname: batch.bankAccount?.nickname || null,
      bankName: batch.bankAccount?.bankName || "Unknown Bank",
      uploadedByUserId: batch.uploadedByUserId,
      uploadedByUserName: batch.uploadedByUser?.name || null,
      filename: batch.filename,
      fileFormat: batch.fileFormat as any,
      fileChecksum: batch.fileChecksum,
      status: batch.status as any,
      statementStartDate: batch.statementStartDate ? batch.statementStartDate.toISOString() : null,
      statementEndDate: batch.statementEndDate ? batch.statementEndDate.toISOString() : null,
      totalLines: batch.totalLines,
      totalCreditsMinor: batch.totalCreditsMinor.toString(),
      totalDebitsMinor: batch.totalDebitsMinor.toString(),
      matchedCount: batch.matchedCount,
      settledCount: batch.settledCount,
      unmatchedCount: batch.unmatchedCount,
      duplicateLinesCount: batch.duplicateLinesCount,
      currency: batch.currency,
      createdAt: batch.createdAt.toISOString(),
      updatedAt: batch.updatedAt.toISOString(),
    };

    const lines: ReconciliationLineDTO[] = rawLines.map((l) => {
      let matchReasons: string[] = [];
      if (l.matchReasonsJson) {
        try {
          matchReasons = JSON.parse(l.matchReasonsJson);
        } catch {
          matchReasons = [];
        }
      }

      return {
        id: l.id,
        batchId: l.batchId,
        lineNumber: l.lineNumber,
        lineFingerprint: l.lineFingerprint,
        fingerprintType: l.fingerprintType as any,
        bankTransactionId: l.bankTransactionId,
        bookingDate: l.bookingDate.toISOString().slice(0, 10),
        valueDate: l.valueDate ? l.valueDate.toISOString().slice(0, 10) : null,
        amountMinor: l.amountMinor.toString(),
        amountFormatted: `${(Number(l.amountMinor) / 100).toFixed(2)} ${l.currency}`,
        balanceAfterMinor: l.balanceAfterMinor ? l.balanceAfterMinor.toString() : null,
        direction: l.direction as any,
        currency: l.currency,
        rawNarrative: l.rawNarrative,
        extractedReference: l.extractedReference,
        counterpartyName: l.counterpartyName,
        counterpartyAccount: l.counterpartyAccount,
        suggestedOrderId: l.suggestedOrderId,
        suggestedOrderNumber: l.suggestedOrder?.orderNumber || null,
        suggestedOrderAmountMinor: l.suggestedOrder?.amountMinor || null,
        suggestedOrderCustomerName: l.suggestedOrder?.user?.name || null,
        suggestedPaymentAttemptId: l.suggestedPaymentAttemptId,
        suggestedReceiptKey: l.suggestedOrder?.paymentAttempts?.[0]?.receiptKey || null,
        matchConfidence: l.matchConfidence,
        matchReasons,
        status: l.status as any,
        settledByUserId: l.settledByUserId,
        settledAt: l.settledAt ? l.settledAt.toISOString() : null,
        rejectionReason: l.rejectionReason,
        createdAt: l.createdAt.toISOString(),
      };
    });

    const totalPages = Math.ceil(totalLinesCount / limit) || 1;
    const response: ReconciliationBatchDetailResponseDTO = {
      success: true,
      batch: batchSummary,
      lines,
      totalLinesCount,
      page,
      limit,
      totalPages,
      pagination: {
        page,
        limit,
        total: totalLinesCount,
        totalPages,
      },
    };

    return NextResponse.json(response);
  } catch (err: any) {
    console.error("[Reconciliation Batch Detail] Error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to retrieve batch detail.", code: "INTERNAL_ERROR" },
      { status: 500 }
    );
  }
}
