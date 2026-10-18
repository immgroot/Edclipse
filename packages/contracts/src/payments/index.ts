/**
 * Edclipse Contracts — Payments, Bank Rails & Financial Ledger
 * Canonical types and DTOs matching Payments 5.0 and Bank Account configurations.
 */

export type PaymentMethod =
  | "WALLET"
  | "CARD"
  | "TELEGRAM_STARS"
  | "CRYPTO"
  | "BANK_TRANSFER";

export const ALL_PAYMENT_METHODS: readonly PaymentMethod[] = [
  "WALLET",
  "CARD",
  "TELEGRAM_STARS",
  "CRYPTO",
  "BANK_TRANSFER",
] as const;

export type PaymentProvider =
  | "EDCLIPSE_WALLET"
  | "SAFEPAY"
  | "NOWPAYMENTS"
  | "TELEGRAM"
  | "MANUAL_BANK_TRANSFER"
  | (string & {});

export type OrderPurpose =
  | "COURSE_PURCHASE"
  | "SUBSCRIPTION_PURCHASE"
  | "WALLET_TOP_UP";

export type OrderStatus =
  | "PENDING"
  | "PROCESSING"
  | "PAID"
  | "FULFILLED"
  | "CANCELLED"
  | "EXPIRED"
  | "FAILED"
  | "REFUNDED";

export type PaymentAttemptStatus =
  | "PENDING"
  | "AWAITING_PAYMENT"
  | "UNDER_REVIEW"
  | "PROCESSING"
  | "PAID"
  | "FAILED"
  | "REFUNDED"
  | "EXPIRED"
  | "REJECTED";

export type SupportedBankCurrency = "PKR" | "USD" | "INR";

export const SUPPORTED_BANK_CURRENCIES: readonly SupportedBankCurrency[] = [
  "PKR",
  "USD",
  "INR",
] as const;

export interface BankAccountRecordDTO {
  id: string;
  nickname: string | null;
  bankName: string;
  accountTitle: string;
  accountNumber: string | null;
  iban: string | null;
  swiftCode: string | null;
  routingNumber: string | null;
  branchCode: string | null;
  currency: string;
  instructions: string | null;
  isEnabled: boolean;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentLedgerRecordDTO {
  id: string;
  userId: string;
  userName?: string | null;
  userEmail?: string | null;
  courseId?: string | null;
  courseTitle?: string | null;
  amountMinor: number;
  currency: string;
  status: string;
  paymentMethod: string;
  externalReference?: string | null;
  notes?: string | null;
  verifiedAt?: string | null;
  createdAt: string;
}

export type PaymentPanelType = "active" | "canceled" | "voided" | "bin";

export interface PaymentPanelCounts {
  active: number;
  canceled: number;
  voided: number;
  bin: number;
}

export interface PaymentLedgerResponse {
  success: boolean;
  counts: PaymentPanelCounts;
  payments: PaymentLedgerRecordDTO[];
  error?: string;
  code?: string;
}
