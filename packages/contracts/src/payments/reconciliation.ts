/**
 * Edclipse Contracts — Commercial Bank Statement Reconciliation
 * Single source of truth for statement batch ingestion, normalized line items,
 * and advisory transaction matching DTOs shared between web and desktop.
 */

// Universal pure-JS SHA-256 for browser/desktop bundles with Node.js fast-path
function sha256Hex(str: string): string {
  try {
    if (typeof process !== "undefined" && process?.versions?.node && typeof require === "function") {
      const nodeCrypto = require("crypto");
      if (nodeCrypto && typeof nodeCrypto.createHash === "function") {
        return nodeCrypto.createHash("sha256").update(str, "utf8").digest("hex");
      }
    }
  } catch {
    // Browser / Vite fallback
  }

  function rightRotate(value: number, amount: number) {
    return (value >>> amount) | (value << (32 - amount));
  }
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  const K: number[] = [];
  const H: number[] = [];
  let isPrime: boolean;
  let candidate = 2;
  let primeCounter = 0;
  while (primeCounter < 64) {
    isPrime = true;
    for (let factor = 2; factor * factor <= candidate; factor++) {
      if (candidate % factor === 0) { isPrime = false; break; }
    }
    if (isPrime) {
      if (primeCounter < 8) H[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      K[primeCounter] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
      primeCounter++;
    }
    candidate++;
  }

  const utf8: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let charcode = str.charCodeAt(i);
    if (charcode < 0x80) utf8.push(charcode);
    else if (charcode < 0x800) utf8.push(0xc0 | (charcode >> 6), 0x80 | (charcode & 0x3f));
    else if (charcode < 0xd800 || charcode >= 0xe000) {
      utf8.push(0xe0 | (charcode >> 12), 0x80 | ((charcode >> 6) & 0x3f), 0x80 | (charcode & 0x3f));
    } else {
      i++;
      charcode = 0x10000 + (((charcode & 0x3ff) << 10) | (str.charCodeAt(i) & 0x3ff));
      utf8.push(0xf0 | (charcode >> 18), 0x80 | ((charcode >> 12) & 0x3f), 0x80 | ((charcode >> 6) & 0x3f), 0x80 | (charcode & 0x3f));
    }
  }

  const length = utf8.length;
  utf8.push(0x80);
  while ((utf8.length % 64) !== 56) utf8.push(0);

  const bitLength = length * 8;
  utf8.push(0, 0, 0, 0, (bitLength >>> 24) & 0xff, (bitLength >>> 16) & 0xff, (bitLength >>> 8) & 0xff, bitLength & 0xff);

  const W = new Int32Array(64);
  for (let i = 0; i < utf8.length; i += 64) {
    for (let t = 0; t < 16; t++) {
      W[t] = (utf8[i + t * 4] << 24) | (utf8[i + t * 4 + 1] << 16) | (utf8[i + t * 4 + 2] << 8) | utf8[i + t * 4 + 3];
    }
    for (let t = 16; t < 64; t++) {
      const s0 = rightRotate(W[t - 15], 7) ^ rightRotate(W[t - 15], 18) ^ (W[t - 15] >>> 3);
      const s1 = rightRotate(W[t - 2], 17) ^ rightRotate(W[t - 2], 19) ^ (W[t - 2] >>> 10);
      W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
    }
    let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (let t = 0; t < 64; t++) {
      const S1 = rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[t] + W[t]) | 0;
      const S0 = rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) | 0;
      h = g; g = f; f = e; e = (d + temp1) | 0; d = c; c = b; b = a; a = (temp1 + temp2) | 0;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
  }

  let result = "";
  for (let i = 0; i < 8; i++) {
    result += (H[i] >>> 0).toString(16).padStart(8, "0");
  }
  return result;
}

export type StatementFormat = "CSV" | "MT940";

export const ALL_STATEMENT_FORMATS: readonly StatementFormat[] = [
  "CSV",
  "MT940",
] as const;

export type ReconciliationBatchStatus =
  | "UPLOADED"
  | "PARSED"
  | "PROCESSING"
  | "COMPLETED"
  | "FAILED";

export const ALL_RECONCILIATION_BATCH_STATUSES: readonly ReconciliationBatchStatus[] = [
  "UPLOADED",
  "PARSED",
  "PROCESSING",
  "COMPLETED",
  "FAILED",
] as const;

export type ReconciliationLineDirection = "CREDIT" | "DEBIT";

export const ALL_RECONCILIATION_LINE_DIRECTIONS: readonly ReconciliationLineDirection[] = [
  "CREDIT",
  "DEBIT",
] as const;

export type FingerprintType =
  | "AUTHORITATIVE_TXID"
  | "BALANCE_CONTINUITY"
  | "AMBIGUOUS";

export const ALL_FINGERPRINT_TYPES: readonly FingerprintType[] = [
  "AUTHORITATIVE_TXID",
  "BALANCE_CONTINUITY",
  "AMBIGUOUS",
] as const;

export type ReconciliationLineStatus =
  | "UNMATCHED"
  | "SUGGESTED"
  | "MANUALLY_MATCHED"
  | "SETTLED"
  | "IGNORED"
  | "DUPLICATE"
  | "AMBIGUOUS_DUPLICATE";

export const ALL_RECONCILIATION_LINE_STATUSES: readonly ReconciliationLineStatus[] = [
  "UNMATCHED",
  "SUGGESTED",
  "MANUALLY_MATCHED",
  "SETTLED",
  "IGNORED",
  "DUPLICATE",
  "AMBIGUOUS_DUPLICATE",
] as const;

export interface ReconciliationBatchSummaryDTO {
  id: string;
  bankAccountId: string;
  bankAccountNickname?: string | null;
  bankName: string;
  uploadedByUserId: string;
  uploadedByUserName?: string | null;
  filename: string;
  fileFormat: StatementFormat;
  fileChecksum: string;
  status: ReconciliationBatchStatus;
  statementStartDate: string | null;
  statementEndDate: string | null;
  totalLines: number;
  totalCreditsMinor: string; // BigInt represented as decimal string for JSON serialization
  totalDebitsMinor: string; // BigInt represented as decimal string for JSON serialization
  matchedCount: number;
  settledCount: number;
  unmatchedCount: number;
  duplicateLinesCount: number;
  currency: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReconciliationLineDTO {
  id: string;
  batchId: string;
  lineNumber: number;
  lineFingerprint: string;
  fingerprintType: FingerprintType;
  bankTransactionId: string | null;
  bookingDate: string; // ISO Date YYYY-MM-DD
  valueDate: string | null;
  amountMinor: string; // BigInt represented as decimal string for JSON serialization
  amountFormatted: string;
  balanceAfterMinor: string | null; // BigInt represented as decimal string
  direction: ReconciliationLineDirection;
  currency: string;
  rawNarrative: string;
  extractedReference: string | null;
  counterpartyName: string | null;
  counterpartyAccount: string | null;
  suggestedOrderId: string | null;
  suggestedOrderNumber?: string | null;
  suggestedOrderAmountMinor?: number | null;
  suggestedOrderCustomerName?: string | null;
  suggestedPaymentAttemptId: string | null;
  suggestedReceiptKey?: string | null;
  suggestedOrderCurrency?: string | null;
  matchConfidence: number | null; // 0 to 100 percentage score
  matchReasons: string[];
  status: ReconciliationLineStatus;
  settledByUserId: string | null;
  settledAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
}

export interface StatementUploadPreviewDTO {
  filename: string;
  fileFormat: StatementFormat;
  fileChecksum: string;
  totalLines: number;
  totalCreditsMinor: string;
  totalDebitsMinor: string;
  currency: string;
  statementStartDate: string | null;
  statementEndDate: string | null;
  previewLines: Array<{
    lineNumber: number;
    bookingDate: string;
    amountMinor: string;
    amountFormatted: string;
    direction: ReconciliationLineDirection;
    narrative: string;
    extractedRef: string | null;
    fingerprintType: FingerprintType;
  }>;
}

export interface ReconciliationApprovalRequestDTO {
  lineId: string;
  orderId: string;
  fundsReceivedConfirmed: boolean; // Must be strictly true
  settledAmountMinor: number;
  settledCurrency: string;
  settlementReference: string;
  reviewedReceiptKey: string;
  staffNotes?: string | null;
}

export interface ReconciliationBatchDetailResponseDTO {
  success: boolean;
  batch: ReconciliationBatchSummaryDTO;
  lines: ReconciliationLineDTO[];
  totalLinesCount: number;
  page: number;
  limit: number;
  totalPages: number;
  pagination?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  error?: string;
  code?: string;
}

// ==============================================================================
// STAGE 2 PARSER & ADVISORY MATCHER TYPES
// ==============================================================================

export type BankPresetKey =
  | "MEEZAN_BANK_PKR"
  | "HBL_PKR"
  | "BANK_ALFALAH_PKR"
  | "STANDARD_CHARTERED_PKR"
  | "WISE_MULTI_CURRENCY"
  | "STANDARD_CHARTERED_GLOBAL_USD"
  | "GENERIC_CSV";

export const ALL_BANK_PRESET_KEYS: readonly BankPresetKey[] = [
  "MEEZAN_BANK_PKR",
  "HBL_PKR",
  "BANK_ALFALAH_PKR",
  "STANDARD_CHARTERED_PKR",
  "WISE_MULTI_CURRENCY",
  "STANDARD_CHARTERED_GLOBAL_USD",
  "GENERIC_CSV",
] as const;

export interface CsvColumnMapping {
  dateColumn: string;
  narrativeColumn: string;
  referenceColumn?: string;
  creditColumn?: string;
  debitColumn?: string;
  amountColumn?: string;
  directionColumn?: string;
  balanceColumn?: string;
  valueDateColumn?: string;
  counterpartyNameColumn?: string;
  counterpartyAccountColumn?: string;
  dateFormat?: string; // e.g. "YYYY-MM-DD", "DD/MM/YYYY", "DD-MM-YYYY", "DD-MMM-YYYY"
}

export interface ParsedStatementLineDTO {
  lineNumber: number;
  bookingDate: string; // ISO date YYYY-MM-DD
  valueDate?: string | null;
  amountMinor: string; // BigInt decimal string
  balanceAfterMinor?: string | null;
  direction: ReconciliationLineDirection;
  currency: string;
  rawNarrative: string;
  bankTransactionId?: string | null;
  extractedReference?: string | null;
  counterpartyName?: string | null;
  counterpartyAccount?: string | null;
  fingerprintType: FingerprintType;
  lineFingerprint: string;
}

export interface ParsedStatementResultDTO {
  fileFormat: StatementFormat;
  detectedPreset?: BankPresetKey | string;
  statementReference?: string | null;
  accountNumber?: string | null;
  currency: string;
  statementStartDate: string | null;
  statementEndDate: string | null;
  openingBalanceMinor?: string | null;
  closingBalanceMinor?: string | null;
  calculatedClosingBalanceMinor?: string | null;
  balanceVerified: boolean;
  totalCreditsMinor: string;
  totalDebitsMinor: string;
  totalLines: number;
  creditLinesCount: number;
  debitLinesCount: number;
  lines: ParsedStatementLineDTO[];
  warnings: string[];
}

export type MatchConfidenceBand =
  | "HIGH"
  | "MEDIUM"
  | "LOW"
  | "COLLISION"
  | "NONE";

export type MatchReasonCode =
  | "EXACT_ORDER_NUMBER"
  | "MATCHED_TRANSFER_REFERENCE"
  | "AUTHORITATIVE_TXID_MATCH"
  | "EXACT_AMOUNT_MATCH"
  | "AMOUNT_MISMATCH"
  | "CURRENCY_MISMATCH"
  | "RECEIVING_BANK_ACCOUNT_MATCH"
  | "RECEIVING_BANK_ACCOUNT_MISMATCH"
  | "DATE_WITHIN_48H"
  | "DATE_WITHIN_5D"
  | "DATE_OUTSIDE_WINDOW"
  | "NAME_SIMILARITY_HINT"
  | "MULTIPLE_ORDER_COLLISION"
  | "ORDER_ALREADY_SETTLED"
  | "AMBIGUOUS_STATEMENT_LINE"
  | "RECEIPT_REFERENCE_MATCH"
  | "DEBIT_TRANSACTION_IGNORED";

export interface AdvisoryMatchResultDTO {
  lineFingerprint: string;
  lineNumber: number;
  suggestedOrderId: string | null;
  suggestedOrderNumber?: string | null;
  suggestedPaymentAttemptId: string | null;
  suggestedReceiptKey?: string | null;
  suggestedOrderCurrency?: string | null;
  confidenceScore: number; // 0 to 100
  confidenceBand: MatchConfidenceBand;
  matchReasons: MatchReasonCode[];
  details: {
    orderNumber?: string;
    orderAmountMinor?: number;
    statementAmountMinor: string;
    currency: string;
    daysDifference?: number;
    extractedRef?: string | null;
    candidateCount: number;
    collisionWarning?: string;
    warnings: string[];
  };
  requiresManualApproval: true; // Invariant: automated matching never self-settles
}

// ==============================================================================
// CANONICAL FINGERPRINTING & SANITIZATION HELPERS
// ==============================================================================

/**
 * Tier 1: Authoritative Bank Transaction ID Fingerprint.
 * Globally stable across overlapping files, reordered lines, and date splits.
 * Strict precondition: bankTransactionId must be unique per transaction in statement.
 */
export function computeAuthoritativeTxidFingerprint(params: {
  bankAccountId: string;
  currency: string;
  bankTransactionId: string;
}): string {
  const normalizedTxid = params.bankTransactionId.trim().toUpperCase();
  const raw = [
    "TXID",
    params.bankAccountId.trim(),
    params.currency.trim().toUpperCase(),
    normalizedTxid,
  ].join("|");
  return sha256Hex(raw);
}

/**
 * Tier 2: Running Balance Continuity Fingerprint.
 * Stable across overlapping files when bank provides monotonic running balance.
 * Disambiguates multiple legitimate identical deposits on the same day.
 * Strict precondition: balanceAfterMinor must represent a fine-grained state transition.
 */
export function computeBalanceContinuityFingerprint(params: {
  bankAccountId: string;
  bookingDate: string; // YYYY-MM-DD
  currency: string;
  direction: ReconciliationLineDirection;
  amountMinor: string | bigint | number;
  balanceAfterMinor: string | bigint | number;
}): string {
  const raw = [
    "BAL",
    params.bankAccountId.trim(),
    params.bookingDate.trim(),
    params.currency.trim().toUpperCase(),
    params.direction.trim().toUpperCase(),
    params.amountMinor.toString(),
    params.balanceAfterMinor.toString(),
  ].join("|");
  return sha256Hex(raw);
}

/**
 * Tier 3: Ambiguous Transaction Content Signature.
 * For statements lacking both bank tx ID and running balance, or where bank IDs/balances conflict.
 * Captures content for clustering/grouping.
 * Invariant: Sequence numbers are STRICTLY NOT used as globally stable identities.
 * Invariant: Ambiguous transactions NEVER automatically approve, reject, or settle payments.
 */
export function computeAmbiguousContentSignature(params: {
  bankAccountId: string;
  bookingDate: string; // YYYY-MM-DD
  currency: string;
  direction: ReconciliationLineDirection;
  amountMinor: string | bigint | number;
  rawNarrative: string;
}): string {
  const normalizedNarrative = params.rawNarrative
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

  const raw = [
    "AMBIGUOUS_CONTENT",
    params.bankAccountId.trim(),
    params.bookingDate.trim(),
    params.currency.trim().toUpperCase(),
    params.direction.trim().toUpperCase(),
    params.amountMinor.toString(),
    normalizedNarrative,
  ].join("|");
  return sha256Hex(raw);
}

/**
 * Classifies candidate bank line into appropriate fingerprint tier.
 * Implements strict adversarial checks:
 * 1. If bankTransactionId is present but detected as non-unique across conflicting lines -> downgrades to AMBIGUOUS.
 * 2. If balanceAfterMinor is present but repeated across consecutive lines without ledger change -> downgrades to AMBIGUOUS.
 * 3. Missing identifiers or timestamps -> safely classifies as AMBIGUOUS.
 */
export function classifyFingerprintTier(params: {
  bankTransactionId?: string | null;
  balanceAfterMinor?: string | bigint | number | null;
  hasConflictingTxidInStatement?: boolean;
  hasRepeatedBalanceOnSameDate?: boolean;
}): FingerprintType {
  // Check Tier 1
  if (
    params.bankTransactionId &&
    params.bankTransactionId.trim().length > 0 &&
    !params.hasConflictingTxidInStatement
  ) {
    return "AUTHORITATIVE_TXID";
  }

  // Check Tier 2
  if (
    params.balanceAfterMinor !== undefined &&
    params.balanceAfterMinor !== null &&
    !params.hasRepeatedBalanceOnSameDate
  ) {
    return "BALANCE_CONTINUITY";
  }

  // Fallback to Tier 3
  return "AMBIGUOUS";
}

/**
 * Sanitizes input text against CSV/Excel Formula Injection (DDE attacks).
 * Prepend a single quote (') to cells starting with '=', '+', '-', '@', tab, or carriage return.
 */
export function sanitizeFormulaInjection(value: string): string {
  if (!value) return "";
  const trimmed = value.trim();
  const dangerousPrefixes = ["=", "+", "-", "@", "\t", "\r"];
  if (dangerousPrefixes.some((prefix) => trimmed.startsWith(prefix))) {
    return `'${trimmed}`;
  }
  return trimmed;
}
