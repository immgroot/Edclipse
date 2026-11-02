import { NextResponse } from "next/server";
import { createHash } from "crypto";
import { prisma } from "@/lib/db";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import {
  parseBankStatementCsv,
  parseBankStatementMt940,
  MAX_STATEMENT_FILE_SIZE_BYTES,
  ParsedStatementResult,
  ParsedStatementLine,
  AllowedStatementCurrency,
} from "@/lib/payments/reconciliation";
import { StatementUploadPreviewDTO } from "@edclipse/contracts";

export const dynamic = "force-dynamic";

/**
 * POST /api/admin/payments/reconciliation/preview
 *
 * Non-mutating statement preview endpoint.
 * Parses statement in-memory and returns normalized preview rows without database persistence.
 * Requires `commerce.payments.view` capability.
 */
export async function POST(req: Request) {
  try {
    const auth = await requireStaffCapability40("commerce.payments.view");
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

    if (!fileContent || !fileContent.trim()) {
      return NextResponse.json(
        { error: "Statement content cannot be empty.", code: "EMPTY_STATEMENT_CONTENT" },
        { status: 400 }
      );
    }

    const fileChecksum = createHash("sha256").update(Buffer.from(fileContent, "utf-8")).digest("hex");

    let accountCurrency: AllowedStatementCurrency = "PKR";
    if (bankAccountId) {
      const account = await prisma.bankAccount.findUnique({
        where: { id: bankAccountId },
        select: { id: true, currency: true },
      });
      if (account && ["USD", "PKR", "INR"].includes(account.currency.toUpperCase())) {
        accountCurrency = account.currency.toUpperCase() as AllowedStatementCurrency;
      }
    }

    const isMt940 =
      formatHint === "MT940" ||
      filename.toLowerCase().endsWith(".sta") ||
      filename.toLowerCase().endsWith(".mt940") ||
      (fileContent.includes(":20:") && fileContent.includes(":25:"));

    let parsedBatch: ParsedStatementResult;
    try {
      if (isMt940) {
        parsedBatch = parseBankStatementMt940(fileContent, {
          bankAccountId: bankAccountId || "preview-account",
          expectedCurrency: accountCurrency,
        });
      } else {
        parsedBatch = parseBankStatementCsv(fileContent, {
          bankAccountId: bankAccountId || "preview-account",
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

    const previewDTO: StatementUploadPreviewDTO = {
      filename,
      fileFormat: parsedBatch.fileFormat,
      fileChecksum,
      totalLines: parsedBatch.totalLines,
      totalCreditsMinor: parsedBatch.totalCreditsMinor.toString(),
      totalDebitsMinor: parsedBatch.totalDebitsMinor.toString(),
      currency: parsedBatch.currency,
      statementStartDate: parsedBatch.statementStartDate ? parsedBatch.statementStartDate.toISOString() : null,
      statementEndDate: parsedBatch.statementEndDate ? parsedBatch.statementEndDate.toISOString() : null,
      previewLines: parsedBatch.lines.slice(0, 100).map((l: ParsedStatementLine) => ({
        lineNumber: l.lineNumber,
        bookingDate: l.bookingDate.toISOString().slice(0, 10),
        amountMinor: l.amountMinor.toString(),
        amountFormatted: `${(Number(l.amountMinor) / 100).toFixed(2)} ${l.currency}`,
        direction: l.direction,
        narrative: l.rawNarrative,
        extractedRef: l.extractedReference || null,
        fingerprintType: l.fingerprintType,
      })),
    };

    return NextResponse.json({
      success: true,
      preview: previewDTO,
    });
  } catch (err: any) {
    console.error("[Reconciliation Preview] Error:", err);
    return NextResponse.json(
      { error: err.message || "Internal preview error.", code: "INTERNAL_ERROR" },
      { status: 500 }
    );
  }
}
