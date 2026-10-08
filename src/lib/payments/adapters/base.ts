import {
  PaymentMethod,
  PaymentProvider,
  PaymentIntent,
  PaymentCreationResult,
  WebhookVerificationResult,
  ProviderRefundRequest,
  ProviderRefundResult,
  PaymentAttemptStatus,
} from "../types-5-0";

/**
 * Standard contract for all third-party and internal payment provider adapters.
 * Every gateway implementation must fulfill this contract and normalize
 * gateway-specific payloads into Edclipse canonical types.
 */
export interface PaymentProviderAdapter {
  readonly providerName: PaymentProvider;
  readonly supportedMethods: readonly PaymentMethod[];

  /**
   * Initializes a payment session, invoice, or instructions with the provider.
   */
  createPayment(intent: PaymentIntent): Promise<PaymentCreationResult>;

  /**
   * Verifies an inbound webhook payload using cryptographic signature checks.
   * NEVER parses rawBody before signature assertion.
   */
  verifyWebhook(
    rawBody: string,
    headers: Record<string, string>
  ): Promise<WebhookVerificationResult>;

  /**
   * Directly queries the provider API for the ground-truth payment status.
   */
  getPaymentStatus(providerPaymentId: string): Promise<{
    status: PaymentAttemptStatus;
    amountPaidMinor?: number;
    paidCurrency?: string;
  }>;

  /**
   * Dispatches a refund request to the provider (if programmatically supported).
   */
  refundPayment?(refund: ProviderRefundRequest): Promise<ProviderRefundResult>;
}

export class AdapterNotFoundError extends Error {
  constructor(provider: string) {
    super(`ADAPTER_NOT_FOUND: No payment provider adapter registered for "${provider}".`);
    this.name = "AdapterNotFoundError";
  }
}

export class UnsupportedMethodError extends Error {
  constructor(provider: string, method: string) {
    super(`UNSUPPORTED_METHOD: Provider "${provider}" does not support payment method "${method}".`);
    this.name = "UnsupportedMethodError";
  }
}

/**
 * Central registry for payment provider adapters
 */
class PaymentAdapterRegistry {
  private adapters = new Map<string, PaymentProviderAdapter>();

  register(adapter: PaymentProviderAdapter): void {
    this.adapters.set(adapter.providerName.toUpperCase(), adapter);
  }

  get(provider: string): PaymentProviderAdapter {
    const adapter = this.adapters.get(provider.toUpperCase());
    if (!adapter) {
      throw new AdapterNotFoundError(provider);
    }
    return adapter;
  }

  has(provider: string): boolean {
    return this.adapters.has(provider.toUpperCase());
  }

  getForMethod(method: PaymentMethod): PaymentProviderAdapter[] {
    return Array.from(this.adapters.values()).filter((adapter) =>
      adapter.supportedMethods.includes(method)
    );
  }

  clear(): void {
    this.adapters.clear();
  }
}

export const paymentAdapterRegistry = new PaymentAdapterRegistry();

// Export and register built-in adapters
import { manualBankTransferAdapter, ManualBankTransferAdapter } from "./manual-bank";
import { safepayAdapter, SafepayAdapter } from "./safepay";
import { nowpaymentsAdapter, NowPaymentsAdapter } from "./nowpayments";

paymentAdapterRegistry.register(manualBankTransferAdapter);
paymentAdapterRegistry.register(safepayAdapter);
paymentAdapterRegistry.register(nowpaymentsAdapter);

export {
  manualBankTransferAdapter,
  ManualBankTransferAdapter,
  safepayAdapter,
  SafepayAdapter,
  nowpaymentsAdapter,
  NowPaymentsAdapter,
};
