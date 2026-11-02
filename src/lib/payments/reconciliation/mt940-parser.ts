/**
 * Edclipse Payments 5.0 — SWIFT MT940 Bank Statement Parser
 *
 * Implements strict, balance-verifying SWIFT MT940 statement parsing:
 * - Parses SWIFT tags: :20: (Ref), :25: (Account), :28C: (Seq), :60F: (Opening Balance),
 *   :61: (Statement Lines), :86: (Multi-line Narrative), :62F: (Closing Balance).
 * - Full statement-level balance reconciliation (Opening + Credits - Debits == Closing) in BigInt minor units.
 * - Anti-formula-injection (DDE) sanitization on all narrative and reference text.
 * - 3-tier cryptographic fingerprinting (TXID, Balance Continuity, Ambiguous Content).
 * - Strict structural validation and rejection of malformed or currency-mismatched files.
 */

import {
  computeAuthoritativeTxidFingerprint,
  computeBalanceContinuityFingerprint,
  computeAmbiguousContentSignature,
  classifyFingerprintTier,
  sanitizeFormulaInjection,
} from "@edclipse/contracts";
import {
  MAX_STATEMENT_FILE_SIZE_BYTES,
  MAX_STATEMENT_ROW_COUNT,
  ALLOWED_STATEMENT_CURRENCIES,
  type AllowedStatementCurrency,
  type ParsedStatementLine,
  type ParsedStatementResult,
  type Mt940ParserOptions,
} from "./types";
import { parseDecimalSafeAmountMinor, extractReferenceMetadata } from "./csv-parser";

// ==============================================================================
// SWIFT MT940 DATE & BALANCE HELPERS
// ==============================================================================

/**
 * Parses SWIFT YYMMDD date string into UTC calendar midnight Date.
 */
export function parseSwiftDate(yymmdd: string): Date {
  if (!yymmdd || yymmdd.length !== 6 || !/^\d{6}$/.test(yymmdd)) {
    throw new Error(`INVALID_SWIFT_DATE: Date "${yymmdd}" must be exactly 6 digits (YYMMDD).`);
  }
  const yy = parseInt(yymmdd.slice(0, 2), 10);
  const mm = parseInt(yymmdd.slice(2, 4), 10) - 1;
  const dd = parseInt(yymmdd.slice(4, 6), 10);
  const fullYear = yy >= 70 ? 1900 + yy : 2000 + yy;

  if (fullYear < 2000 || fullYear > 2099) {
    throw new Error(`SWIFT date year out of bounds: ${fullYear}`);
  }
  if (mm < 0 || mm > 11) {
    throw new Error(`SWIFT date month out of bounds: ${mm + 1}`);
  }
  if (dd < 1 || dd > 31) {
    throw new Error(`SWIFT date day out of bounds: ${dd}`);
  }

  const d = new Date(Date.UTC(fullYear, mm, dd, 0, 0, 0, 0));
  if (d.getUTCFullYear() !== fullYear || d.getUTCMonth() !== mm || d.getUTCDate() !== dd) {
    throw new Error(`SWIFT calendar date overflow: "${yymmdd}"`);
  }
  return d;
}

export interface SwiftBalance {
  indicator: "C" | "D";
  date: Date;
  currency: AllowedStatementCurrency;
  amountMinor: bigint; // Signed minor units (+ for C, - for D)
}

/**
 * Parses :60F: or :62F: balance tag.
 * Format: (C|D)YYMMDDCURRENCYAMOUNT
 * E.g., "C261101PKR150000,00"
 */
export function parseSwiftBalance(content: string): SwiftBalance {
  const match = content.trim().match(/^([CD])(\d{6})([A-Z]{3})([0-9,.]+)/);
  if (!match) {
    throw new Error(`MALFORMED_SWIFT_BALANCE: Cannot parse balance tag content "${content}".`);
  }

  const indicator = match[1] as "C" | "D";
  const date = parseSwiftDate(match[2]);
  const currencyStr = match[3].toUpperCase();

  if (!ALLOWED_STATEMENT_CURRENCIES.includes(currencyStr as AllowedStatementCurrency)) {
    throw new Error(
      `UNSUPPORTED_SWIFT_CURRENCY: Balance currency "${currencyStr}" is not in approved list (${ALLOWED_STATEMENT_CURRENCIES.join(
        ", "
      )}).`
    );
  }
  const currency = currencyStr as AllowedStatementCurrency;

  const rawAmount = match[4].replace(/,/g, ".");
  const unsignedMinor = parseDecimalSafeAmountMinor(rawAmount);

  return {
    indicator,
    date,
    currency,
    amountMinor: indicator === "C" ? unsignedMinor : -unsignedMinor,
  };
}

// ==============================================================================
// SWIFT STATEMENT LINE (:61:) PARSER
// ==============================================================================

export interface SwiftRawTransactionLine {
  lineNumber: number;
  valueDate: Date;
  entryDate?: Date | null;
  indicator: "C" | "D";
  amountMinor: bigint;
  transactionCode: string;
  customerReference: string;
  bankReference?: string | null;
  supplementaryDetails?: string | null;
  narrativeLines: string[];
}

export function parseSwift61Line(rawLine: string, lineNumber: number): Omit<SwiftRawTransactionLine, "narrativeLines"> {
  // Regex for SWIFT :61:
  // YYMMDD [MMDD] (C|D|RC|RD) [FundsCode] Amount (N|F)[A-Z0-9]{3} Reference [//BankRef]
  const pattern = /^(\d{6})(\d{4})?(C|D|RC|RD)([A-Z])?([0-9,.]+)([A-Z0-9]{4})([^/\r\n]+)?(?:\/\/([^\r\n]+))?/;
  const match = rawLine.trim().match(pattern);

  if (!match) {
    throw new Error(`MALFORMED_SWIFT_61_LINE: Unable to parse :61: line at line ${lineNumber}: "${rawLine}"`);
  }

  const valueDate = parseSwiftDate(match[1]);
  let entryDate: Date | null = null;
  if (match[2]) {
    const entryMm = parseInt(match[2].slice(0, 2), 10) - 1;
    const entryDd = parseInt(match[2].slice(2, 4), 10);
    let entryYear = valueDate.getUTCFullYear();
    // Handle year rollover between value date and entry date
    if (valueDate.getUTCMonth() === 0 && entryMm === 11) {
      entryYear -= 1;
    } else if (valueDate.getUTCMonth() === 11 && entryMm === 0) {
      entryYear += 1;
    }
    entryDate = new Date(Date.UTC(entryYear, entryMm, entryDd, 0, 0, 0, 0));
  }

  const mark = match[3].toUpperCase();
  // C = Credit, D = Debit, RC = Reversal Credit (Debit), RD = Reversal Debit (Credit)
  let indicator: "C" | "D" = "C";
  if (mark === "C" || mark === "RD") {
    indicator = "C";
  } else if (mark === "D" || mark === "RC") {
    indicator = "D";
  }

  const rawAmount = match[5].replace(/,/g, ".");
  const amountMinor = parseDecimalSafeAmountMinor(rawAmount);

  if (amountMinor <= 0n) {
    throw new Error(`NON_POSITIVE_SWIFT_AMOUNT: Transaction amount at line ${lineNumber} must be > 0.`);
  }

  const transactionCode = match[6];
  const customerReference = (match[7] || "").trim();
  const bankReference = match[8] ? match[8].trim() : null;

  return {
    lineNumber,
    valueDate,
    entryDate,
    indicator,
    amountMinor,
    transactionCode,
    customerReference,
    bankReference,
    supplementaryDetails: null,
  };
}

// ==============================================================================
// MAIN MT940 PARSER FUNCTION
// ==============================================================================

export function parseBankStatementMt940(
  mt940Content: string,
  options: Mt940ParserOptions
): ParsedStatementResult {
  if (!options || !options.bankAccountId) {
    throw new Error("bankAccountId is required to parse and fingerprint MT940 statement lines.");
  }

  // Strip BOM and limit check
  let content = mt940Content;
  if (content.charCodeAt(0) === 0xfeff) {
    content = content.slice(1);
  }

  if (Buffer.byteLength(content, "utf8") > MAX_STATEMENT_FILE_SIZE_BYTES) {
    throw new Error(
      `FILE_EXCEEDS_MAX_SIZE: MT940 file exceeds maximum allowed size of ${
        MAX_STATEMENT_FILE_SIZE_BYTES / (1024 * 1024)
      } MB.`
    );
  }

  // Strip SWIFT envelope blocks {1:...}{2:...}{4:\n ... \n-}
  const block4Start = content.indexOf("{4:");
  if (block4Start !== -1) {
    const afterBlock4 = content.slice(block4Start + 3);
    const block4End = afterBlock4.indexOf("-}");
    if (block4End !== -1) {
      content = afterBlock4.slice(0, block4End);
    } else {
      content = afterBlock4;
    }
  }

  const rawLines = content.split(/\r?\n/);
  if (rawLines.length > MAX_STATEMENT_ROW_COUNT) {
    throw new Error(`STATEMENT_EXCEEDS_ROW_LIMIT: MT940 statement exceeds limit of ${MAX_STATEMENT_ROW_COUNT} lines.`);
  }

  // Extract SWIFT Tags
  let statementReference: string | null = null; // :20:
  let accountNumber: string | null = null; // :25:
  let statementSequence: string | null = null; // :28C:
  let openingBalance: SwiftBalance | null = null; // :60F: or :60M:
  let closingBalance: SwiftBalance | null = null; // :62F: or :62M:

  const rawTxBlocks: SwiftRawTransactionLine[] = [];
  let currentTx: SwiftRawTransactionLine | null = null;
  const warnings: string[] = [];

  let i = 0;
  while (i < rawLines.length) {
    const line = rawLines[i];
    const physicalLineNumber = i + 1;

    // Check for SWIFT Tag pattern: :TAG:
    const tagMatch = line.match(/^:([0-9]{2}[A-Z]?):(.*)$/);

    if (tagMatch) {
      const tag = tagMatch[1];
      let tagContent = tagMatch[2];

      if (tag === "20") {
        statementReference = tagContent.trim();
      } else if (tag === "25") {
        accountNumber = tagContent.trim();
      } else if (tag === "28C" || tag === "28") {
        statementSequence = tagContent.trim();
      } else if (tag === "60F" || tag === "60M") {
        openingBalance = parseSwiftBalance(tagContent);
      } else if (tag === "61") {
        // Finalize previous tx if any
        if (currentTx) {
          rawTxBlocks.push(currentTx);
        }
        const parsed61 = parseSwift61Line(tagContent, physicalLineNumber);
        currentTx = {
          ...parsed61,
          narrativeLines: [],
        };
      } else if (tag === "86") {
        if (currentTx) {
          currentTx.narrativeLines.push(tagContent.trim());
        }
      } else if (tag === "62F" || tag === "62M") {
        if (currentTx) {
          rawTxBlocks.push(currentTx);
          currentTx = null;
        }
        closingBalance = parseSwiftBalance(tagContent);
      }
    } else {
      // Continuation line (e.g. multi-line narrative for :86:)
      if (currentTx && line.trim().length > 0 && !line.startsWith("-")) {
        currentTx.narrativeLines.push(line.trim());
      }
    }
    i++;
  }

  // Finalize last transaction if dangling
  if (currentTx) {
    rawTxBlocks.push(currentTx);
  }

  // Structural Validations
  if (!statementReference) {
    throw new Error("MALFORMED_MT940: Mandatory statement reference tag :20: was not found.");
  }
  if (!openingBalance) {
    throw new Error("MALFORMED_MT940: Mandatory opening balance tag :60F: was not found.");
  }
  if (!closingBalance) {
    throw new Error("MALFORMED_MT940: Mandatory closing balance tag :62F: was not found.");
  }

  // Currency consistency
  if (openingBalance.currency !== closingBalance.currency) {
    throw new Error(
      `CURRENCY_MISMATCH_MT940: Opening currency "${openingBalance.currency}" differs from closing currency "${closingBalance.currency}".`
    );
  }

  const statementCurrency = openingBalance.currency;
  if (options.expectedCurrency && options.expectedCurrency !== statementCurrency) {
    throw new Error(
      `CURRENCY_MISMATCH_EXPECTED: Statement currency "${statementCurrency}" does not match expected "${options.expectedCurrency}".`
    );
  }

  if (options.expectedAccountNumber && accountNumber) {
    const cleanExpected = options.expectedAccountNumber.replace(/[\s-]/g, "").toUpperCase();
    const cleanActual = accountNumber.replace(/[\s-]/g, "").toUpperCase();
    if (!cleanActual.includes(cleanExpected) && !cleanExpected.includes(cleanActual)) {
      warnings.push(`ACCOUNT_MISMATCH: Statement account "${accountNumber}" differs from expected "${options.expectedAccountNumber}".`);
    }
  }

  // Balance Verification (Opening + Credits - Debits == Closing)
  let totalCreditsMinor = 0n;
  let totalDebitsMinor = 0n;
  let creditLinesCount = 0;
  let debitLinesCount = 0;

  // Running balance calculation
  let runningBalanceMinor = openingBalance.amountMinor;

  interface PreComputedLine {
    lineNumber: number;
    bookingDate: Date;
    valueDate?: Date | null;
    amountMinor: bigint;
    balanceAfterMinor: bigint;
    direction: "CREDIT" | "DEBIT";
    currency: AllowedStatementCurrency;
    rawNarrative: string;
    bankTransactionId?: string | null;
    extractedReference?: string | null;
    counterpartyAccount?: string | null;
  }

  const preComputedLines: PreComputedLine[] = [];

  for (const tx of rawTxBlocks) {
    const rawNarrativeText = tx.narrativeLines.join(" ");
    const sanitizedNarrative = sanitizeFormulaInjection(rawNarrativeText);

    if (tx.indicator === "C") {
      totalCreditsMinor += tx.amountMinor;
      creditLinesCount++;
      runningBalanceMinor += tx.amountMinor;
    } else {
      totalDebitsMinor += tx.amountMinor;
      debitLinesCount++;
      runningBalanceMinor -= tx.amountMinor;
    }

    // Extract reference details
    const meta = extractReferenceMetadata(rawNarrativeText, tx.bankReference || tx.customerReference);
    const bankTxId = tx.bankReference || meta.bankTransactionId || (tx.customerReference !== "NONREF" ? tx.customerReference : null);

    const bookingDate = tx.entryDate || tx.valueDate;
    const valDate = tx.entryDate ? tx.valueDate : null;

    preComputedLines.push({
      lineNumber: tx.lineNumber,
      bookingDate,
      valueDate: valDate,
      amountMinor: tx.amountMinor,
      balanceAfterMinor: runningBalanceMinor,
      direction: tx.indicator === "C" ? "CREDIT" : "DEBIT",
      currency: statementCurrency,
      rawNarrative: sanitizedNarrative,
      bankTransactionId: bankTxId,
      extractedReference: meta.extractedReference,
      counterpartyAccount: meta.counterpartyAccount,
    });
  }

  const calculatedClosingBalanceMinor = runningBalanceMinor;
  const balanceVerified = calculatedClosingBalanceMinor === closingBalance.amountMinor;

  if (!balanceVerified) {
    warnings.push(
      `STATEMENT_BALANCE_MISMATCH: Calculated closing balance (${calculatedClosingBalanceMinor.toString()}) does not match reported closing balance (${closingBalance.amountMinor.toString()}). Difference: ${(
        calculatedClosingBalanceMinor - closingBalance.amountMinor
      ).toString()} minor units.`
    );
  }

  // Detect conflicting TXIDs and repeated balances
  const txidOccurrences: Record<string, number> = {};
  preComputedLines.forEach((l) => {
    if (l.bankTransactionId) {
      const norm = l.bankTransactionId.trim().toUpperCase();
      txidOccurrences[norm] = (txidOccurrences[norm] || 0) + 1;
    }
  });

  const balanceDateKeys: Record<string, number> = {};
  preComputedLines.forEach((l) => {
    const dateKey = `${l.bookingDate.toISOString().slice(0, 10)}|${l.balanceAfterMinor.toString()}`;
    balanceDateKeys[dateKey] = (balanceDateKeys[dateKey] || 0) + 1;
  });

  // Generate Final Parsed Lines with Fingerprints
  const finalLines: ParsedStatementLine[] = [];
  let statementStartDate: Date | null = openingBalance.date;
  let statementEndDate: Date | null = closingBalance.date;

  for (const line of preComputedLines) {
    if (!statementStartDate || line.bookingDate < statementStartDate) {
      statementStartDate = line.bookingDate;
    }
    if (!statementEndDate || line.bookingDate > statementEndDate) {
      statementEndDate = line.bookingDate;
    }

    const normTxid = line.bankTransactionId ? line.bankTransactionId.trim().toUpperCase() : null;
    const hasConflictingTxid = normTxid ? (txidOccurrences[normTxid] || 0) > 1 : false;

    const dateKey = `${line.bookingDate.toISOString().slice(0, 10)}|${line.balanceAfterMinor.toString()}`;
    const hasRepeatedBalance = (balanceDateKeys[dateKey] || 0) > 1;

    const fingerprintType = classifyFingerprintTier({
      bankTransactionId: line.bankTransactionId,
      balanceAfterMinor: line.balanceAfterMinor,
      hasConflictingTxidInStatement: hasConflictingTxid,
      hasRepeatedBalanceOnSameDate: hasRepeatedBalance,
    });

    const bookingDateStr = line.bookingDate.toISOString().slice(0, 10);
    let lineFingerprint = "";

    if (fingerprintType === "AUTHORITATIVE_TXID" && line.bankTransactionId) {
      lineFingerprint = computeAuthoritativeTxidFingerprint({
        bankAccountId: options.bankAccountId,
        currency: line.currency,
        bankTransactionId: line.bankTransactionId,
      });
    } else if (fingerprintType === "BALANCE_CONTINUITY") {
      lineFingerprint = computeBalanceContinuityFingerprint({
        bankAccountId: options.bankAccountId,
        bookingDate: bookingDateStr,
        currency: line.currency,
        direction: line.direction,
        amountMinor: line.amountMinor,
        balanceAfterMinor: line.balanceAfterMinor,
      });
    } else {
      lineFingerprint = computeAmbiguousContentSignature({
        bankAccountId: options.bankAccountId,
        bookingDate: bookingDateStr,
        currency: line.currency,
        direction: line.direction,
        amountMinor: line.amountMinor,
        rawNarrative: line.rawNarrative,
      });
    }

    finalLines.push({
      lineNumber: line.lineNumber,
      bookingDate: line.bookingDate,
      valueDate: line.valueDate,
      amountMinor: line.amountMinor,
      balanceAfterMinor: line.balanceAfterMinor,
      direction: line.direction,
      currency: line.currency,
      rawNarrative: line.rawNarrative,
      bankTransactionId: line.bankTransactionId,
      extractedReference: line.extractedReference,
      counterpartyName: null,
      counterpartyAccount: line.counterpartyAccount,
      fingerprintType,
      lineFingerprint,
    });
  }

  return {
    fileFormat: "MT940",
    detectedPreset: "SWIFT_MT940",
    statementReference,
    accountNumber,
    currency: statementCurrency,
    statementStartDate,
    statementEndDate,
    openingBalanceMinor: openingBalance.amountMinor,
    closingBalanceMinor: closingBalance.amountMinor,
    calculatedClosingBalanceMinor,
    balanceVerified,
    totalCreditsMinor,
    totalDebitsMinor,
    totalLines: finalLines.length,
    creditLinesCount,
    debitLinesCount,
    lines: finalLines,
    warnings,
  };
}
