import crypto from "crypto";
import type { PaymentProviderAdapter } from "./base";
import {
  PaymentIntent,
  PaymentCreationResult,
  WebhookVerificationResult,
  PaymentAttemptStatus,
  ProviderRefundRequest,
  ProviderRefundResult,
} from "../types-5-0";
import {
  getNowPaymentsConfig,
  isNowPaymentsOperational,
  isTrustedNowpaymentsRedirectUrl,
} from "../nowpayments-config";

/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.0B — NOWPAYMENTS CRYPTO PROVIDER ADAPTER
 * ============================================================================
 *
 * Implements the official NOWPayments gateway integration according to verified
 * developer specifications.
 *
 * Rules:
 * 1. Strict separation of server-side secrets from client-side bundles.
 * 2. Zero entitlement grants on browser redirect alone.
 * 3. Exact webhook HMAC-SHA512 verification on recursively sorted JSON keys.
 * 4. Timing-safe cryptographic comparison.
 * 5. Composite event identity ensures status progressions (confirming -> finished)
 *    are not blocked by deduplication.
 * 6. Non-fiat normalization: raw crypto units are never compared directly with fiat minor units.
 * 7. Underpayment policy: partially_paid or actually_paid < pay_amount fails closed.
 */

/**
 * Recursively sorts all keys of an object in alphabetical order.
 * Required by NOWPayments IPN signature specification.
 */
export function sortObjectRecursively(obj: any): any {
  if (obj === null || typeof obj !== "object") {
    return obj;
  }
  if (Array.isArray(obj)) {
    return obj.map(sortObjectRecursively);
  }
  const sortedKeys = Object.keys(obj).sort();
  const result: Record<string, any> = {};
  for (const key of sortedKeys) {
    result[key] = sortObjectRecursively(obj[key]);
  }
  return result;
}

export class NowPaymentsAdapter implements PaymentProviderAdapter {
  readonly providerName = "NOWPAYMENTS" as const;
  readonly supportedMethods = ["CRYPTO"] as const;

  private customFetch?: typeof fetch;

  constructor(customFetch?: typeof fetch) {
    this.customFetch = customFetch;
  }

  /**
   * Initializes a payment invoice session with NOWPayments and constructs the
   * secure hosted checkout redirect URL.
   */
  async createPayment(intent: PaymentIntent): Promise<PaymentCreationResult> {
    const config = getNowPaymentsConfig();

    if (!isNowPaymentsOperational()) {
      return {
        success: false,
        status: "FAILED",
        error: "NOWPayments crypto payments are disabled or not configured on this server.",
        code: "NOWPAYMENTS_NOT_OPERATIONAL",
      };
    }

    const fetchImpl = this.customFetch || fetch;

    try {
      const invoiceUrl = `${config.apiBaseUrl}/invoice`;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      // Decimal price amount in major units (e.g. 1000 cents -> 10.00 USD)
      const priceAmount = Number((intent.amountMinor / 100).toFixed(2));

      const res = await fetchImpl(invoiceUrl, {
        method: "POST",
        headers: {
          "x-api-key": config.apiKey!,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          price_amount: priceAmount,
          price_currency: intent.currency.toLowerCase(),
          order_id: intent.orderNumber,
          order_description: intent.description || `Edclipse Purchase (${intent.orderNumber})`,
          ipn_callback_url: `${process.env.NEXT_PUBLIC_APP_URL || "https://edclipse.com"}/api/webhooks/nowpayments`,
          success_url:
            intent.returnUrl ||
            `${process.env.NEXT_PUBLIC_APP_URL || "https://edclipse.com"}/wallet?payment=success&order=${intent.orderNumber}`,
          cancel_url:
            intent.cancelUrl ||
            `${process.env.NEXT_PUBLIC_APP_URL || "https://edclipse.com"}/wallet?payment=cancelled`,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!res.ok) {
        const errorText = await res.text().catch(() => "Unknown error");
        console.error("[NowPaymentsAdapter] Invoice creation failed with status", res.status, errorText);
        return {
          success: false,
          status: "FAILED",
          error: `NOWPayments invoice creation failed (${res.status}).`,
          code: "NOWPAYMENTS_INIT_ERROR",
        };
      }

      const responseData = await res.json();
      const invoiceId = responseData?.id || responseData?.invoice_id;
      const redirectUrl = responseData?.invoice_url || responseData?.url;

      if (!invoiceId || !redirectUrl || typeof redirectUrl !== "string") {
        return {
          success: false,
          status: "FAILED",
          error: "Invalid response from NOWPayments: missing invoice ID or redirect URL.",
          code: "MISSING_INVOICE_DATA",
        };
      }

      // Assert destination domain safety against phishing / open-redirect
      if (!isTrustedNowpaymentsRedirectUrl(redirectUrl)) {
        return {
          success: false,
          status: "FAILED",
          error: "Constructed redirect URL violates security domain boundaries.",
          code: "UNTRUSTED_REDIRECT_DESTINATION",
        };
      }

      return {
        success: true,
        status: "AWAITING_PAYMENT",
        providerPaymentId: String(invoiceId),
        redirectUrl,
        instructions: {
          invoiceId: String(invoiceId),
          invoiceUrl: redirectUrl,
          environment: config.environment,
        },
      };
    } catch (err: any) {
      const isTimeout = err?.name === "AbortError";
      console.error("[NowPaymentsAdapter] createPayment exception:", err);
      return {
        success: false,
        status: "FAILED",
        error: isTimeout
          ? "NOWPayments API timed out during invoice initialization."
          : (err?.message || "Failed to contact NOWPayments API."),
        code: isTimeout ? "NOWPAYMENTS_TIMEOUT" : "NOWPAYMENTS_NETWORK_ERROR",
      };
    }
  }

  /**
   * Cryptographically verifies inbound NOWPayments IPN webhook requests.
   * Specification:
   *   1. Parse raw JSON body.
   *   2. Recursively sort all object keys alphabetically.
   *   3. Stringify sorted object to JSON.
   *   4. Compute HMAC-SHA512 using NOWPAYMENTS_IPN_SECRET.
   *   5. Timing-safe comparison with x-nowpayments-sig header.
   */
  async verifyWebhook(
    rawBody: string,
    headers: Record<string, string>
  ): Promise<WebhookVerificationResult> {
    const config = getNowPaymentsConfig();

    // Normalize header lookup
    const normalizedHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(headers)) {
      normalizedHeaders[k.toLowerCase()] = v;
    }

    const signature = normalizedHeaders["x-nowpayments-sig"] || normalizedHeaders["x-nowpayments-signature"];

    // 1. Signature existence assertion
    if (!signature) {
      return {
        isValid: false,
        provider: "NOWPAYMENTS",
        eventId: `nowpay_${crypto.randomUUID()}`,
        eventType: "unknown",
        normalizedStatus: "FAILED",
        sanitizedPayload: {},
        error: "MISSING_SIGNATURE: Webhook headers must include x-nowpayments-sig.",
      };
    }

    // 2. Secret configuration assertion
    if (!config.ipnSecret) {
      return {
        isValid: false,
        provider: "NOWPAYMENTS",
        eventId: `nowpay_${crypto.randomUUID()}`,
        eventType: "unknown",
        normalizedStatus: "FAILED",
        sanitizedPayload: {},
        error: "IPN_SECRET_NOT_CONFIGURED: Server lacks NOWPAYMENTS_IPN_SECRET.",
      };
    }

    // 3. Payload parsing
    let payload: any = {};
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return {
        isValid: false,
        provider: "NOWPAYMENTS",
        eventId: `nowpay_${crypto.randomUUID()}`,
        eventType: "unknown",
        normalizedStatus: "FAILED",
        sanitizedPayload: {},
        error: "INVALID_JSON_BODY: Webhook body could not be parsed as JSON.",
      };
    }

    // 4. Recursive alphabetical key sorting & HMAC-SHA512 verification
    const sortedPayload = sortObjectRecursively(payload);
    const sortedString = JSON.stringify(sortedPayload);

    const expectedSortedSig = crypto
      .createHmac("sha512", config.ipnSecret)
      .update(sortedString)
      .digest("hex");

    // Also compute rawBody HMAC for backwards compatibility
    const expectedRawSig = crypto
      .createHmac("sha512", config.ipnSecret)
      .update(rawBody)
      .digest("hex");

    let isMatch = false;
    try {
      const sigBuffer = Buffer.from(signature, "hex");
      const sortedBuffer = Buffer.from(expectedSortedSig, "hex");
      if (sigBuffer.length === sortedBuffer.length && crypto.timingSafeEqual(sigBuffer, sortedBuffer)) {
        isMatch = true;
      } else {
        const rawBuffer = Buffer.from(expectedRawSig, "hex");
        if (sigBuffer.length === rawBuffer.length && crypto.timingSafeEqual(sigBuffer, rawBuffer)) {
          isMatch = true;
        }
      }
    } catch {
      isMatch = false;
    }

    const paymentId = payload?.payment_id !== undefined ? String(payload.payment_id) : (payload?.id ? String(payload.id) : "");
    const rawStatus = String(payload?.payment_status || "").toLowerCase();
    const actuallyPaid = payload?.actually_paid !== undefined ? Number(payload.actually_paid) : 0;
    const payAmount = payload?.pay_amount !== undefined ? Number(payload.pay_amount) : 0;
    const priceAmount = payload?.price_amount !== undefined ? Number(payload.price_amount) : 0;

    // Composite event identity: allows status transitions (confirming -> finished)
    // while preventing duplicate replays of the same state transition.
    const eventId =
      normalizedHeaders["x-nowpayments-event-id"] ||
      (paymentId ? `${paymentId}:${rawStatus}:${actuallyPaid}` : `nowpay_${crypto.randomUUID()}`);
    const eventType = `nowpayments.${rawStatus || "payment"}`;

    if (!isMatch) {
      return {
        isValid: false,
        provider: "NOWPAYMENTS",
        eventId,
        eventType,
        normalizedStatus: "FAILED",
        sanitizedPayload: {},
        error: "INVALID_SIGNATURE: HMAC-SHA512 signature mismatch.",
      };
    }

    // 5. Map NOWPayments status to canonical PaymentAttemptStatus & enforce underpayment policy
    let normalizedStatus: PaymentAttemptStatus = "PROCESSING";

    if (rawStatus === "finished") {
      // Underpayment check: if payAmount is specified and actuallyPaid < payAmount, or if zero was paid
      if (payAmount > 0 && actuallyPaid < payAmount) {
        normalizedStatus = "UNDERPAID";
      } else if (actuallyPaid <= 0 && payAmount > 0) {
        normalizedStatus = "UNDERPAID";
      } else {
        normalizedStatus = "PAID";
      }
    } else if (rawStatus === "partially_paid") {
      normalizedStatus = "UNDERPAID";
    } else if (rawStatus === "waiting") {
      normalizedStatus = "AWAITING_PAYMENT";
    } else if (rawStatus === "confirming" || rawStatus === "confirmed" || rawStatus === "sending") {
      normalizedStatus = "PROCESSING";
    } else if (rawStatus === "expired") {
      normalizedStatus = "EXPIRED";
    } else if (rawStatus === "failed" || rawStatus === "refunded") {
      normalizedStatus = "FAILED";
    }

    // 6. Non-fiat normalization
    // Invariant: raw crypto units (satoshis, wei, coin decimals) must NEVER be compared
    // directly to Order.amountMinor. We provide authoritative fiat normalization.
    const isNormalizedByAdapter = true;
    let normalizedFiatAmountMinor: number | undefined;

    if (priceAmount > 0) {
      if (normalizedStatus === "UNDERPAID" && payAmount > 0) {
        const ratio = actuallyPaid / payAmount;
        normalizedFiatAmountMinor = Math.floor(priceAmount * ratio * 100);
      } else {
        normalizedFiatAmountMinor = Math.round(priceAmount * 100);
      }
    }

    const orderNumber = payload?.order_id ? String(payload.order_id) : undefined;
    const paidAmountMinor = normalizedFiatAmountMinor;
    const paidCurrency = String(payload?.pay_currency || payload?.price_currency || "USD").toUpperCase();

    return {
      isValid: true,
      provider: "NOWPAYMENTS",
      eventId,
      eventType,
      providerPaymentId: paymentId || undefined,
      orderNumber,
      normalizedStatus,
      paidAmountMinor,
      paidCurrency,
      isNormalizedByAdapter,
      normalizedFiatAmountMinor,
      sanitizedPayload: {
        paymentId,
        paymentStatus: rawStatus,
        payAddress: payload?.pay_address,
        priceAmount,
        priceCurrency: payload?.price_currency,
        payAmount,
        actuallyPaid,
        payCurrency: payload?.pay_currency,
        orderId: payload?.order_id,
        outcomeAmount: payload?.outcome_amount,
        outcomeCurrency: payload?.outcome_currency,
      },
    };
  }

  /**
   * Directly queries NOWPayments API for ground-truth payment status.
   */
  async getPaymentStatus(providerPaymentId: string): Promise<{
    status: PaymentAttemptStatus;
    amountPaidMinor?: number;
    paidCurrency?: string;
  }> {
    const config = getNowPaymentsConfig();
    const fetchImpl = this.customFetch || fetch;

    if (!config.apiKey) {
      return { status: "PROCESSING" };
    }

    try {
      const url = `${config.apiBaseUrl}/payment/${providerPaymentId}`;
      const res = await fetchImpl(url, {
        headers: {
          Accept: "application/json",
          "x-api-key": config.apiKey,
        },
      });

      if (!res.ok) {
        return { status: "PROCESSING" };
      }

      const data = await res.json();
      const rawStatus = String(data?.payment_status || "").toLowerCase();
      const actuallyPaid = typeof data?.actually_paid === "number" ? data.actually_paid : 0;
      const payAmount = typeof data?.pay_amount === "number" ? data.pay_amount : 0;
      const priceAmount = typeof data?.price_amount === "number" ? data.price_amount : 0;

      let status: PaymentAttemptStatus = "PROCESSING";
      if (rawStatus === "finished") {
        status = (payAmount > 0 && actuallyPaid < payAmount) || (actuallyPaid <= 0 && payAmount > 0) ? "UNDERPAID" : "PAID";
      } else if (rawStatus === "partially_paid") {
        status = "UNDERPAID";
      } else if (rawStatus === "waiting") {
        status = "AWAITING_PAYMENT";
      } else if (["confirming", "confirmed", "sending"].includes(rawStatus)) {
        status = "PROCESSING";
      } else if (rawStatus === "expired") {
        status = "EXPIRED";
      } else if (["failed", "refunded"].includes(rawStatus)) {
        status = "FAILED";
      }

      const amountPaidMinor = priceAmount > 0 ? Math.round(priceAmount * 100) : undefined;
      const paidCurrency = data?.pay_currency ? String(data.pay_currency).toUpperCase() : undefined;

      return {
        status,
        amountPaidMinor,
        paidCurrency,
      };
    } catch {
      return { status: "PROCESSING" };
    }
  }

  /**
   * Optional refund stub (NOWPayments custody accounts require manual dashboard withdrawal).
   */
  async refundPayment(refund: ProviderRefundRequest): Promise<ProviderRefundResult> {
    return {
      success: false,
      error: "NOWPayments cryptocurrency refunds must be processed through the merchant dashboard or manual ledger reversal.",
    };
  }
}

export const nowpaymentsAdapter = new NowPaymentsAdapter();
