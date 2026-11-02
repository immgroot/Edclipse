import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import { ReconciliationBatchSummaryDTO } from "@edclipse/contracts";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/payments/reconciliation/batches
 *
 * Retrieves paginated list of bank statement reconciliation batches.
 * Requires `commerce.payments.view` capability.
 */
export async function GET(req: Request) {
  try {
    const auth = await requireStaffCapability40("commerce.payments.view");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { searchParams } = new URL(req.url);
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "20", 10) || 20));
    const skip = (page - 1) * limit;

    const status = searchParams.get("status") || undefined;
    const bankAccountId = searchParams.get("bankAccountId") || undefined;

    const where: any = {};
    if (status && status !== "ALL") {
      where.status = status;
    }
    if (bankAccountId) {
      where.bankAccountId = bankAccountId;
    }

    const [totalCount, batches] = await Promise.all([
      prisma.paymentReconciliationBatch.count({ where }),
      prisma.paymentReconciliationBatch.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
        include: {
          bankAccount: { select: { bankName: true, nickname: true } },
          uploadedByUser: { select: { name: true, email: true } },
        },
      }),
    ]);

    const batchDTOs: ReconciliationBatchSummaryDTO[] = batches.map((b) => ({
      id: b.id,
      bankAccountId: b.bankAccountId,
      bankAccountNickname: b.bankAccount?.nickname || null,
      bankName: b.bankAccount?.bankName || "Unknown Bank",
      uploadedByUserId: b.uploadedByUserId,
      uploadedByUserName: b.uploadedByUser?.name || null,
      filename: b.filename,
      fileFormat: b.fileFormat as any,
      fileChecksum: b.fileChecksum,
      status: b.status as any,
      statementStartDate: b.statementStartDate ? b.statementStartDate.toISOString() : null,
      statementEndDate: b.statementEndDate ? b.statementEndDate.toISOString() : null,
      totalLines: b.totalLines,
      totalCreditsMinor: b.totalCreditsMinor.toString(),
      totalDebitsMinor: b.totalDebitsMinor.toString(),
      matchedCount: b.matchedCount,
      settledCount: b.settledCount,
      unmatchedCount: b.unmatchedCount,
      duplicateLinesCount: b.duplicateLinesCount,
      currency: b.currency,
      createdAt: b.createdAt.toISOString(),
      updatedAt: b.updatedAt.toISOString(),
    }));

    return NextResponse.json({
      success: true,
      batches: batchDTOs,
      totalCount,
      page,
      limit,
      totalPages: Math.ceil(totalCount / limit) || 1,
      pagination: {
        page,
        limit,
        total: totalCount,
        totalPages: Math.ceil(totalCount / limit) || 1,
      },
    });
  } catch (err: any) {
    console.error("[Reconciliation Batches List] Error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to retrieve batches.", code: "INTERNAL_ERROR" },
      { status: 500 }
    );
  }
}
