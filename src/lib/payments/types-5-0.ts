/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.0 Ã¢â‚¬â€ CANONICAL CORE TYPES & CONTRACTS
 * ============================================================================
 *
 * Invariants:
 * 1. PAYMENT METHOD != PAYMENT PROVIDER
 *    - Method represents the user-facing rail (CARD, CRYPTO, etc.)
 *    - Provider represents the third-party gateway (SAFEPAY, NOWPAYMENTS, etc.)
 * 2. Order represents immutable commercial intent.
 * 3. PaymentAttempt represents an individual transaction attempt with a provider.
 * 4. Order.amountMinor represents authoritative FIAT order amount in integer minor units (USD cents, PKR paisa, INR paise). NEVER crypto/satoshis.
 * 5. Crypto payment amounts belong strictly to payment quote/attempt/provider-specific normalized structures, NOT Order.amountMinor.
 * 6. Non-fiat rails (CRYPTO, TELEGRAM_STARS) require adapter-normalized verification rather than raw unit comparison against Order.amountMinor.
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
  | "EXPIRED"
  | "CANCELLED"
  | "UNDERPAID"
  | "OVERPAID";

export type WebhookEventStatus =
  | "RECEIVED"
  | "PROCESSED"
  | "IGNORED"
  | "FAILED";

/**
 * Commercial purchase creation input
 */
export interface CreateOrderInput {
  userId: string;
  purpose: OrderPurpose;
  courseId?: string;
  tierId?: string;
  offerId?: string;
  productTitleSnapshot?: string;
  amountMinor: number;
  currency?: string;
  pricingRegion?: string;
  regionalRuleSnapshot?: string;
  settlementAmountMinor?: number | null;
  settlementCurrency?: string | null;
  fxRateMicros?: number | null;
  fxRateSource?: string | null;
  fxRoundingMode?: string | null;
  quoteExpiresAt?: Date | string | null;
  notes?: string;
  expiresInMinutes?: number;
}

/**
 * Payment attempt creation input
 */
export interface CreatePaymentAttemptInput {
  orderId: string;
  method: PaymentMethod;
  subMethod?: string | null;
  provider: PaymentProvider;
  amountMinor: number;
  currency: string;
  baseAmountMinor?: number | null;
  baseCurrency?: string | null;
  settlementAmountMinor?: number | null;
  settlementCurrency?: string | null;
  fxRateMicros?: number | null;
  fxRateSource?: string | null;
  fxRoundingMode?: string | null;
  providerPaymentId?: string;
  quoteExpiresInMinutes?: number;
  quoteExpiresAt?: Date | string | null;
  providerMetadata?: Record<string, any>;
  bankAccountId?: string | null;
  bankAccountSnapshot?: string | Record<string, any> | null;
}

/**
 * Parameters passed to provider adapter to initiate checkout/payment
 */
export interface PaymentIntent {
  orderId: string;
  orderNumber: string;
  attemptId: string;
  attemptNumber: number;
  userId: string;
  customerEmail: string;
  customerName?: string;
  amountMinor: number;
  currency: string;
  purpose: OrderPurpose;
  description: string;
  method: PaymentMethod;
  subMethod?: string | null;
  provider: PaymentProvider;
  bankAccountId?: string | null;
  returnUrl?: string;
  cancelUrl?: string;
  metadata?: Record<string, any>;
}

/**
 * Standardized result returned by a provider adapter upon payment creation
 */
export interface PaymentCreationResult {
  success: boolean;
  status: PaymentAttemptStatus;
  providerPaymentId?: string;
  redirectUrl?: string;
  instructions?: Record<string, any>; // e.g., bank transfer details, crypto addresses
  bankAccountId?: string | null;
  bankAccountSnapshot?: Record<string, any> | null;
  subMethod?: string | null;
  settlementQuote?: {
    isCrossCurrency: boolean;
    baseAmountMinor: number;
    baseCurrency: string;
    settlementAmountMinor: number;
    settlementCurrency: string;
    fxRate: number;
    fxRateMicros: number;
    fxRateSource: string;
    fxRoundingMode: string;
    quoteExpiresAt: string;
  } | null;
  error?: string;
  code?: string;
}

/**
 * Standardized result returned by provider webhook verification
 */
export interface WebhookVerificationResult {
  isValid: boolean;
  provider: PaymentProvider;
  eventId: string;
  eventType: string;
  providerPaymentId?: string;
  orderNumber?: string;
  normalizedStatus: PaymentAttemptStatus;
  paidAmountMinor?: number;
  paidCurrency?: string;
  isNormalizedByAdapter?: boolean;
  normalizedFiatAmountMinor?: number;
  sanitizedPayload: Record<string, any>;
  error?: string;
}

/**
 * Cryptographic verification proof or server-authoritative context required for fulfillment
 */
export interface PaymentVerificationProof {
  signatureVerified: boolean;
  provider: string;
  providerPaymentId: string;
  orderNumber: string;
  amountMinor: number;
  currency: string;
  verifiedAt: Date;
  authoritativeSource: "INTERNAL_CORE_HMAC" | "STAFF_AUTHORIZED_SESSION" | "PROVIDER_WEBHOOK_SIGNATURE";
  proofSignature: string;
}

/**
 * Canonical parameters for executing atomic fulfillment
 */
export interface FulfillPaymentParams {
  orderId: string;
  paymentAttemptId?: string;
  providerPaymentId?: string;
  paidAmountMinor: number;
  paidCurrency: string;
  /**
   * Cryptographic verification proof or server-authoritative context.
   * Required for all non-wallet, external fulfillments.
   */
  verificationProof?: PaymentVerificationProof;
  /**
   * For non-fiat rails (CRYPTO, TELEGRAM_STARS), indicates whether the provider
   * adapter has verified that the order's required fiat value has been satisfied.
   * Can ONLY be trusted when verificationProof is verified.
   */
  isNormalizedByAdapter?: boolean;
  normalizedFiatAmountMinor?: number;
  confirmedBy: "WEBHOOK" | "ADMIN" | "INTERNAL_WALLET" | "RECONCILIATION";
  confirmedByActorId?: string;
  metadata?: Record<string, any>;
}

/**
 * Canonical outcome returned by the fulfillment service
 */
export interface FulfillmentResult {
  success: boolean;
  alreadyFulfilled?: boolean;
  orderId: string;
  orderNumber: string;
  orderStatus: OrderStatus;
  attemptId?: string;
  attemptStatus?: PaymentAttemptStatus;
  enrollmentId?: string;
  subscriptionPeriodId?: string;
  walletTransactionId?: string;
  legacyPaymentId?: string;
  error?: string;
  code?: string;
}

/**
 * Standard refund request structure
 */
export interface ProviderRefundRequest {
  providerPaymentId: string;
  amountMinor: number;
  currency: string;
  reason: string;
}

/**
 * Standard refund response structure
 */
export interface ProviderRefundResult {
  success: boolean;
  providerRefundId?: string;
  error?: string;
}
