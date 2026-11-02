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
  maskedAccountNumber?: string | null;
  iban: string | null;
  maskedIban?: string | null;
  swiftCode: string | null;
  raastId?: string | null;
  routingNumber: string | null;
  branchCode: string | null;
  localMethod?: string | null;
  currency: string;
  instructions: string | null;
  currencyVerified?: boolean;
  isEnabled: boolean;
  isDefault?: boolean;
  isDefaultForCurrency?: boolean;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
  referencedAttemptsCount?: number;
  activeAttemptsCount?: number;
  completedAttemptsCount?: number;
  cancelledOrExpiredAttemptsCount?: number;
  deleteRestrictionReason?: string | null;
  canDelete?: boolean;
  isReceivingLivePayments?: boolean;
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

export interface PaymentAttemptDTO {
  id: string;
  orderId?: string;
  attemptNumber: number;
  method: string;
  subMethod: string | null;
  provider: string;
  status: PaymentAttemptStatus;
  bankAccountId: string | null;
  bankAccountSnapshot: BankAccountRecordDTO | null;
  settlementAmountMinor: number;
  settlementCurrency: string;
  settlementAmountFormatted: string;
  fxRateMicros: string | null;
  fxRateSource: string | null;
  fxRoundingMode: string | null;
  quoteExpiresAt: string | null;
  settledAmountMinor: number | null;
  settledCurrency: string | null;
  settlementReference: string | null;
  fundsVerifiedAt: string | null;
  receiptUrl: string | null;
  receiptKey: string | null;
  hasReceipt: boolean;
  failureReason: string | null;
  createdAt: string;
}

export interface PaymentLedgerOrderDTO {
  id: string;
  orderNumber: string;
  purpose: OrderPurpose;
  status: OrderStatus;
  amountMinor: number;
  currency: string;
  amountFormatted: string;
  settlementAmountMinor: number;
  settlementCurrency: string;
  settlementAmountFormatted: string;
  subMethod: string | null;
  productTitle: string;
  pricingRegion: string | null;
  regionalRuleSnapshot: string | null;
  createdAt: string;
  paidAt: string | null;
  fulfilledAt: string | null;
  user: {
    id: string;
    name: string | null;
    email: string | null;
    pricingRegion?: string | null;
  } | null;
  latestAttempt: PaymentAttemptDTO | null;
}

export interface FinancialCurrencyTotalsDTO {
  currency: string;
  totalMinor: number;
  settledMinor: number;
  count: number;
  totalFormatted?: string;
  settledFormatted?: string;
}

export interface PaymentLedgerSummaryDTO {
  totalOrders: number;
  underReviewCount: number;
  fulfilledCount: number;
  pendingCount: number;
  failedCount: number;
  currencyTotals: FinancialCurrencyTotalsDTO[];
}

export interface PaymentLedgerFilterParams {
  status?: string;
  method?: string;
  currency?: string;
  search?: string;
  page?: number;
  limit?: number;
  startDate?: string;
  endDate?: string;
}

export interface DesktopPaymentOrdersResponse {
  success: boolean;
  orders: PaymentLedgerOrderDTO[];
  totalCount: number;
  underReviewCount: number;
  summary?: PaymentLedgerSummaryDTO;
  pagination: {
    page: number;
    limit: number;
    totalPages: number;
  };
  error?: string;
  message?: string;
}

export interface PaymentOrderDetailResponse {
  success: boolean;
  order: (PaymentLedgerOrderDTO & {
    paymentAttempts: PaymentAttemptDTO[];
    course?: { id: string; title: string; slug: string } | null;
    tier?: { id: string; name: string; slug: string } | null;
    offer?: { id: string; name: string } | null;
  }) | null;
  error?: string;
  message?: string;
}

export interface WireTransferQueueItemDTO {
  orderId: string;
  orderNumber: string;
  attemptId: string;
  user: {
    id: string;
    name: string | null;
    email: string | null;
  };
  productTitle: string;
  amountMinor: number;
  currency: string;
  amountFormatted: string;
  settlementAmountMinor: number;
  settlementCurrency: string;
  settlementAmountFormatted: string;
  bankAccountId: string | null;
  bankAccountSnapshot: BankAccountRecordDTO | null;
  settlementReference: string | null;
  receiptKey: string | null;
  receiptUrl: string | null;
  hasReceipt: boolean;
  status: PaymentAttemptStatus;
  createdAt: string;
}

export interface WireQueueResponse {
  success: boolean;
  items: WireTransferQueueItemDTO[];
  totalCount: number;
  error?: string;
  message?: string;
}

export interface DesktopBankAccountsResponse {
  success: boolean;
  bankAccounts: BankAccountRecordDTO[];
  supportedCurrencies: readonly string[];
  error?: string;
  message?: string;
}

export * from "./reconciliation";
export * from "./dlq";
