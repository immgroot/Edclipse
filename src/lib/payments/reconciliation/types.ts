/**
 * Edclipse Payments 5.0 — Bank Reconciliation Types & Runtime Interfaces
 * Strict TypeScript definitions for statement parsers, line fingerprinting,
 * advisory matching, and human-in-the-loop settlement workflows.
 */

import type {
  FingerprintType,
  ReconciliationLineDirection,
  ReconciliationLineStatus,
  StatementFormat,
  BankPresetKey,
  CsvColumnMapping,
  MatchConfidenceBand,
  MatchReasonCode,
} from "@edclipse/contracts";

export const MAX_STATEMENT_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_STATEMENT_ROW_COUNT = 5000;
export const MAX_FIELD_LENGTH = 1000;
export const ALLOWED_STATEMENT_CURRENCIES = ["USD", "PKR", "INR"] as const;
export type AllowedStatementCurrency = (typeof ALLOWED_STATEMENT_CURRENCIES)[number];

export interface ParsedStatementLine {
  lineNumber: number;
  bookingDate: Date;
  valueDate?: Date | null;
  amountMinor: bigint;
  balanceAfterMinor?: bigint | null;
  direction: ReconciliationLineDirection;
  currency: AllowedStatementCurrency;
  rawNarrative: string;
  bankTransactionId?: string | null;
  extractedReference?: string | null;
  counterpartyName?: string | null;
  counterpartyAccount?: string | null;
  fingerprintType: FingerprintType;
  lineFingerprint: string;
}

export interface ParsedStatementResult {
  fileFormat: StatementFormat;
  detectedPreset?: BankPresetKey | string;
  statementReference?: string | null;
  accountNumber?: string | null;
  currency: AllowedStatementCurrency;
  statementStartDate: Date | null;
  statementEndDate: Date | null;
  openingBalanceMinor?: bigint | null;
  closingBalanceMinor?: bigint | null;
  calculatedClosingBalanceMinor?: bigint | null;
  balanceVerified: boolean;
  totalCreditsMinor: bigint;
  totalDebitsMinor: bigint;
  totalLines: number;
  creditLinesCount: number;
  debitLinesCount: number;
  lines: ParsedStatementLine[];
  warnings: string[];
}

export interface CsvParserOptions {
  bankAccountId: string;
  expectedCurrency?: AllowedStatementCurrency;
  preset?: BankPresetKey;
  customMapping?: CsvColumnMapping;
  delimiter?: string;
  skipHeaderRows?: number;
}

export interface Mt940ParserOptions {
  bankAccountId: string;
  expectedCurrency?: AllowedStatementCurrency;
  expectedAccountNumber?: string;
}

export interface MatchCandidatePaymentAttempt {
  id: string;
  attemptNumber: number;
  provider: string;
  status: string;
  bankAccountId?: string | null;
  referenceNumber?: string | null;
  settlementReference?: string | null;
  receiptKey?: string | null;
  metadata?: any;
  createdAt: Date;
}

export interface MatchCandidateOrder {
  id: string;
  orderNumber: string;
  userId: string;
  userDisplayName?: string | null;
  userEmail?: string | null;
  totalAmountMinor: number;
  currency: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  paymentAttempts?: MatchCandidatePaymentAttempt[];
}

export interface AdvisoryMatchResult {
  lineFingerprint: string;
  lineNumber: number;
  suggestedOrderId: string | null;
  suggestedOrderNumber?: string | null;
  suggestedPaymentAttemptId: string | null;
  confidenceScore: number; // 0 to 100
  confidenceBand: MatchConfidenceBand;
  matchReasons: MatchReasonCode[];
  details: {
    orderNumber?: string;
    orderAmountMinor?: number;
    statementAmountMinor: bigint;
    currency: string;
    daysDifference?: number;
    extractedRef?: string | null;
    candidateCount: number;
    collisionWarning?: string;
    warnings: string[];
  };
  requiresManualApproval: true; // Invariant: automated matching never self-settles
}

export interface MatchOptions {
  receivingBankAccountId?: string;
  dateToleranceDays?: number;
}
