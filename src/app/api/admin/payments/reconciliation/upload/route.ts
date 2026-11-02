import { NextResponse } from "next/server";
import { createHash } from "crypto";
import { prisma } from "@/lib/db";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import { createAuditLog } from "@/lib/auth-server";
import {
  parseBankStatementCsv,
  parseBankStatementMt940,
  matchStatementLineToCandidates,
  MAX_STATEMENT_FILE_SIZE_BYTES,
  ParsedStatementResult,
  MatchCandidateOrder,
  AllowedStatementCurrency,
} from "@/lib/payments/reconciliation";
import { ReconciliationBatchSummaryDTO } from "@edclipse/contracts";

export const dynamic = "force-dynamic";

/**
 * POST /api/admin/payments/reconciliation/upload
 *
 * Ingests, normalizes, deduplicates, and persists a bank statement batch.
 * Runs initial advisory matching against pending manual transfer orders.
 * Requires `commerce.payments.verify` capability.
 */
export async function POST(req: Request) {
  try {
    const auth = await requireStaffCapability40("commerce.payments.verify");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    let fileContent = "";
    let filename = "statement.csv";
    let bankAccountId = "";
    let formatHint: "CSV" | "MT940" | undefined = undefined;
    let presetHint: string | undefined = undefined;

    const contentType = req.headers.get("content-type") || "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file");
      if (!file || typeof file === "string") {
        return NextResponse.json(
          { error: "A statement file must be provided.", code: "MISSING_STATEMENT_FILE" },
          { status: 400 }
        );
      }

      const fileObj = file as File;
      filename = fileObj.name || "statement.csv";
      if (fileObj.size > MAX_STATEMENT_FILE_SIZE_BYTES) {
        return NextResponse.json(
          {
            error: `File size exceeds 5 MB limit (received ${fileObj.size} bytes).`,
            code: "FILE_EXCEEDS_MAX_SIZE",
          },
          { status: 400 }
        );
      }

      fileContent = await fileObj.text();
      bankAccountId = (formData.get("bankAccountId") as string) || "";
      formatHint = (formData.get("format") as "CSV" | "MT940") || undefined;
      presetHint = (formData.get("preset") as string) || undefined;
    } else {
      const body = await req.json().catch(() => ({}));
      fileContent = typeof body.fileContent === "string" ? body.fileContent : "";
      filename = typeof body.filename === "string" ? body.filename : "statement.csv";
      bankAccountId = typeof body.bankAccountId === "string" ? body.bankAccountId : "";
      formatHint = body.format;
      presetHint = body.preset;
    }

    if (!bankAccountId || !bankAccountId.trim()) {
      return NextResponse.json(
        { error: "Destination bankAccountId is required.", code: "MISSING_BANK_ACCOUNT_ID" },
        { status: 400 }
      );
    }

    const bankAccount = await prisma.bankAccount.findUnique({
      where: { id: bankAccountId.trim() },
    });
    if (!bankAccount) {
      return NextResponse.json(
        { error: `Bank account "${bankAccountId}" was not found.`, code: "BANK_ACCOUNT_NOT_FOUND" },
        { status: 404 }
      );
    }

    if (!fileContent || !fileContent.trim()) {
      return NextResponse.json(
        { error: "Statement content cannot be empty.", code: "EMPTY_STATEMENT_CONTENT" },
        { status: 400 }
      );
    }

    // SHA-256 file checksum over original file bytes
    const fileChecksum = createHash("sha256").update(Buffer.from(fileContent, "utf-8")).digest("hex");

    // Duplicate statement upload defense
    const existingBatch = await prisma.paymentReconciliationBatch.findFirst({
      where: { fileChecksum },
    });
    if (existingBatch) {
      return NextResponse.json(
        {
          error: "This statement file has already been uploaded.",
          code: "DUPLICATE_STATEMENT_UPLOAD",
          existingBatchId: existingBatch.id,
          uploadedAt: existingBatch.createdAt.toISOString(),
        },
        { status: 409 }
      );
    }

    const isMt940 =
      formatHint === "MT940" ||
      filename.toLowerCase().endsWith(".sta") ||
      filename.toLowerCase().endsWith(".mt940") ||
      (fileContent.includes(":20:") && fileContent.includes(":25:"));

    const upperCurrency = bankAccount.currency.toUpperCase();
    if (!["USD", "PKR", "INR"].includes(upperCurrency)) {
      return NextResponse.json(
        {
          error: `Bank account currency "${bankAccount.currency}" is not supported for automated statement reconciliation. Supported currencies: USD, PKR, INR.`,
          code: "UNSUPPORTED_BANK_ACCOUNT_CURRENCY",
        },
        { status: 400 }
      );
    }
    const accountCurrency = upperCurrency as AllowedStatementCurrency;

    let parsedBatch: ParsedStatementResult;
    try {
      if (isMt940) {
        parsedBatch = parseBankStatementMt940(fileContent, {
          bankAccountId: bankAccount.id,
          expectedCurrency: accountCurrency,
        });
      } else {
        parsedBatch = parseBankStatementCsv(fileContent, {
          bankAccountId: bankAccount.id,
          expectedCurrency: accountCurrency,
          preset: presetHint as any,
        });
      }
    } catch (parseErr: any) {
      return NextResponse.json(
        {
          error: parseErr.message || "Failed to parse statement.",
          code: parseErr.code || "PARSE_ERROR",
          details: parseErr.details,
        },
        { status: 400 }
      );
    }

    // Fetch candidate pending orders for advisory matching
    const candidateOrdersRaw = await prisma.order.findMany({
      where: {
        currency: parsedBatch.currency.toUpperCase(),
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

    // Ingest batch and normalized lines in a database transaction
    const savedBatch = await prisma.$transaction(async (tx) => {
      const batchRecord = await tx.paymentReconciliationBatch.create({
        data: {
          bankAccountId: bankAccount.id,
          uploadedByUserId: auth.user.id,
          filename,
          fileFormat: parsedBatch.fileFormat,
          fileChecksum,
          status: "PROCESSING",
          statementStartDate: parsedBatch.statementStartDate,
          statementEndDate: parsedBatch.statementEndDate,
          totalLines: parsedBatch.totalLines,
          totalCreditsMinor: parsedBatch.totalCreditsMinor,
          totalDebitsMinor: parsedBatch.totalDebitsMinor,
          currency: parsedBatch.currency,
          metadataJson: parsedBatch.detectedPreset
            ? JSON.stringify({ detectedPreset: parsedBatch.detectedPreset, warnings: parsedBatch.warnings })
            : null,
        },
      });

      let matchedCount = 0;
      let unmatchedCount = 0;
      let duplicateLinesCount = 0;

      for (const line of parsedBatch.lines) {
        // Deduplication check for authoritative and balance continuity tiers
        if (line.fingerprintType !== "AMBIGUOUS") {
          const existingLine = await tx.paymentReconciliationLine.findFirst({
            where: {
              lineFingerprint: line.lineFingerprint,
              fingerprintType: line.fingerprintType,
            },
          });

          if (existingLine) {
            duplicateLinesCount++;
            continue; // Skip duplicate to uphold partial unique constraint
          }
        }

        let lineStatus: any = "UNMATCHED";
        let suggestedOrderId: string | null = null;
        let suggestedPaymentAttemptId: string | null = null;
        let matchConfidence: number | null = null;
        let matchReasonsJson: string | null = null;

        if (line.fingerprintType === "AMBIGUOUS") {
          const ambiguousDuplicate = await tx.paymentReconciliationLine.findFirst({
            where: { lineFingerprint: line.lineFingerprint },
          });
          if (ambiguousDuplicate) {
            lineStatus = "AMBIGUOUS_DUPLICATE";
            duplicateLinesCount++;
          }
        }

        if (lineStatus !== "AMBIGUOUS_DUPLICATE" && line.direction === "CREDIT") {
          const match = matchStatementLineToCandidates(line, candidateOrders);
          if (match.confidenceScore >= 70 && match.suggestedOrderId) {
            lineStatus = "SUGGESTED";
            suggestedOrderId = match.suggestedOrderId;
            suggestedPaymentAttemptId = match.suggestedPaymentAttemptId;
            matchConfidence = match.confidenceScore;
            matchReasonsJson = JSON.stringify(match.matchReasons);
            matchedCount++;
          } else {
            unmatchedCount++;
          }
        } else if (lineStatus !== "AMBIGUOUS_DUPLICATE") {
          unmatchedCount++;
        }

        await tx.paymentReconciliationLine.create({
          data: {
            batchId: batchRecord.id,
            lineNumber: line.lineNumber,
            lineFingerprint: line.lineFingerprint,
            fingerprintType: line.fingerprintType,
            bankTransactionId: line.bankTransactionId,
            bookingDate: line.bookingDate,
            valueDate: line.valueDate,
            amountMinor: line.amountMinor,
            balanceAfterMinor: line.balanceAfterMinor,
            direction: line.direction,
            currency: line.currency,
            rawNarrative: line.rawNarrative,
            extractedReference: line.extractedReference,
            counterpartyName: line.counterpartyName,
            counterpartyAccount: line.counterpartyAccount,
            suggestedOrderId,
            suggestedPaymentAttemptId,
            matchConfidence,
            matchReasonsJson,
            status: lineStatus,
          },
        });
      }

      const finalBatch = await tx.paymentReconciliationBatch.update({
        where: { id: batchRecord.id },
        data: {
          status: "COMPLETED",
          matchedCount,
          unmatchedCount,
          duplicateLinesCount,
        },
        include: {
          bankAccount: { select: { bankName: true, nickname: true } },
          uploadedByUser: { select: { name: true, email: true } },
        },
      });

      await createAuditLog({
        action: "RECONCILIATION_STATEMENT_UPLOADED",
        adminId: auth.user.id,
        client: tx,
        metadata: {
          batchId: finalBatch.id,
          filename: finalBatch.filename,
          fileFormat: finalBatch.fileFormat,
          fileChecksum: finalBatch.fileChecksum,
          totalLines: finalBatch.totalLines,
          totalCreditsMinor: finalBatch.totalCreditsMinor.toString(),
          totalDebitsMinor: finalBatch.totalDebitsMinor.toString(),
          matchedCount: finalBatch.matchedCount,
          duplicateLinesCount: finalBatch.duplicateLinesCount,
          bankAccountId: finalBatch.bankAccountId,
        },
      });

      return finalBatch;
    }, { maxWait: 10000, timeout: 30000 });

    const summaryDTO: ReconciliationBatchSummaryDTO = {
      id: savedBatch.id,
      bankAccountId: savedBatch.bankAccountId,
      bankAccountNickname: savedBatch.bankAccount?.nickname || null,
      bankName: savedBatch.bankAccount?.bankName || "Unknown Bank",
      uploadedByUserId: savedBatch.uploadedByUserId,
      uploadedByUserName: savedBatch.uploadedByUser?.name || null,
      filename: savedBatch.filename,
      fileFormat: savedBatch.fileFormat as any,
      fileChecksum: savedBatch.fileChecksum,
      status: savedBatch.status as any,
      statementStartDate: savedBatch.statementStartDate ? savedBatch.statementStartDate.toISOString() : null,
      statementEndDate: savedBatch.statementEndDate ? savedBatch.statementEndDate.toISOString() : null,
      totalLines: savedBatch.totalLines,
      totalCreditsMinor: savedBatch.totalCreditsMinor.toString(),
      totalDebitsMinor: savedBatch.totalDebitsMinor.toString(),
      matchedCount: savedBatch.matchedCount,
      settledCount: savedBatch.settledCount,
      unmatchedCount: savedBatch.unmatchedCount,
      duplicateLinesCount: savedBatch.duplicateLinesCount,
      currency: savedBatch.currency,
      createdAt: savedBatch.createdAt.toISOString(),
      updatedAt: savedBatch.updatedAt.toISOString(),
    };

    return NextResponse.json(
      {
        success: true,
        batch: summaryDTO,
      },
      { status: 201 }
    );
  } catch (err: any) {
    console.error("[Reconciliation Upload] Error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to process bank statement upload.", code: "UPLOAD_FAILED" },
      { status: 500 }
    );
  }
}
