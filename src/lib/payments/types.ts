/**
 * Payment Provider and Regional Pricing Types
 */

export type PaymentRail = "AUTOMATED" | "MANUAL" | "INTERNAL";

export type PaymentMethodType =
  | "MANUAL"
  | "NOWPAYMENTS"
  | "WALLET"
  | "STRIPE"
  | "EXTERNAL";

export type PricingRegion = "PK" | "IN" | "GLOBAL";

export interface RegionalPricingRule {
  region: PricingRegion;
  countryName: string;
  currency: string;
  currencySymbol: string;
}

export type PriceSource =
  | "BASE_USD"
  | "PK_OVERRIDE"
  | "IN_OVERRIDE"
  | "FREE"
  | "INCLUDED"
  | "OWNED";

export interface RegionalPriceSnapshot {
  region: PricingRegion;
  pricingRegion?: PricingRegion;
  countryCode?: string;
  basePriceMinor: number;
  baseCurrency: string;
  effectivePriceMinor: number;
  amountMinor?: number; // Alias for effectivePriceMinor
  effectiveCurrency: string;
  currency?: string; // Alias for effectiveCurrency
  currencySymbol: string;
  isRegionalOverride: boolean;
  ruleApplied: string;
  source?: PriceSource;
  formattedPrice?: string;
}

export interface PaymentIntent {
  userId: string;
  orderNumber: string;
  purpose: "COURSE_PURCHASE" | "SUBSCRIPTION_PURCHASE" | "WALLET_TOP_UP";
  amountMinor: number;
  currency: string;
  courseId?: string;
  tierId?: string;
  regionalSnapshot?: RegionalPriceSnapshot;
  notes?: string;
  metadata?: Record<string, any>;
}

export interface PaymentCreationResult {
  success: boolean;
  paymentId?: string;
  orderNumber?: string;
  redirectUrl?: string;
  status: "PENDING" | "AWAITING_PAYMENT" | "PAID" | "VERIFIED" | "FAILED";
  error?: string;
  code?: string;
}

export interface PaymentProvider {
  id: PaymentMethodType;
  name: string;
  rail: PaymentRail;
  isConfigured: () => boolean;
  createPayment: (intent: PaymentIntent) => Promise<PaymentCreationResult>;
  verifyWebhook?: (rawBody: string, signature: string) => Promise<{
    valid: boolean;
    orderNumber?: string;
    paymentId?: string;
    status?: string;
    error?: string;
  }>;
}
