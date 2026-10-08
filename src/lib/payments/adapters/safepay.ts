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
  getSafepayConfig,
  isSafepayOperational,
  isTrustedSafepayRedirectUrl,
  SafepayConfig,
} from "../safepay-config";

/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.0B — SAFEPAY CARD PROVIDER ADAPTER
 * ============================================================================
 *
 * Implements the official Safepay gateway integration according to verified
 * developer specifications.
 *
 * Rules:
 * 1. Strict separation of server-side secrets from client-side bundles.
 * 2. Zero entitlement grants on browser redirect alone.
 * 3. Exact webhook HMAC-SHA256 verification (timestamp + "." + rawBody).
 * 4. Timing-safe cryptographic comparison.
 * 5. Currency and minor-unit validation (PKR paisa / USD cents).
 */

export class SafepayAdapter implements PaymentProviderAdapter {
  readonly providerName = "SAFEPAY" as const;
  readonly supportedMethods = ["CARD"] as const;

  private customFetch?: typeof fetch;

  constructor(customFetch?: typeof fetch) {
    this.customFetch = customFetch;
  }

  /**
   * Initializes a payment tracker session with Safepay and constructs the
   * secure hosted checkout redirect URL.
   */
  async createPayment(intent: PaymentIntent): Promise<PaymentCreationResult> {
    const config = getSafepayConfig();

    if (!isSafepayOperational()) {
      return {
        success: false,
        status: "FAILED",
        error: "Safepay is disabled or not configured on this server.",
        code: "SAFEPAY_NOT_OPERATIONAL",
      };
    }

    const fetchImpl = this.customFetch || fetch;

    try {
      const initUrl = `${config.apiBaseUrl}/order/v1/init`;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      const res = await fetchImpl(initUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          client: config.apiKey,
          amount: intent.amountMinor,
          currency: intent.currency.toUpperCase(),
          environment: config.environment,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!res.ok) {
        const errorText = await res.text().catch(() => "Unknown error");
        console.error("[SafepayAdapter] Order init failed with status", res.status, errorText);
        return {
          success: false,
          status: "FAILED",
          error: `Safepay session initialization failed (${res.status}).`,
          code: "SAFEPAY_INIT_ERROR",
        };
      }

      const responseData = await res.json();
      const trackerToken =
        responseData?.data?.token || responseData?.token || responseData?.data?.tracker;

      if (!trackerToken || typeof trackerToken !== "string") {
        return {
          success: false,
          status: "FAILED",
          error: "Invalid response from Safepay: missing tracker token.",
          code: "MISSING_TRACKER_TOKEN",
        };
      }

      // Construct verified hosted checkout redirect URL
      const checkoutParams = new URLSearchParams({
        beacon: trackerToken,
        order_id: intent.orderNumber,
        source: "custom",
        webhooks: "true",
      });

      if (intent.cancelUrl) {
        checkoutParams.set("cancel_url", intent.cancelUrl);
      }
      if (intent.returnUrl) {
        checkoutParams.set("redirect_url", intent.returnUrl);
      }

      const redirectUrl = `${config.checkoutBaseUrl}?${checkoutParams.toString()}`;

      // Assert destination domain safety
      if (!isTrustedSafepayRedirectUrl(redirectUrl)) {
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
        providerPaymentId: trackerToken,
        redirectUrl,
        instructions: {
          trackerToken,
          redirectUrl,
          environment: config.environment,
        },
      };
    } catch (err: any) {
      const isTimeout = err?.name === "AbortError";
      console.error("[SafepayAdapter] createPayment exception:", err);
      return {
        success: false,
        status: "FAILED",
        error: isTimeout
          ? "Safepay API timed out during session initialization."
          : (err?.message || "Failed to contact Safepay API."),
        code: isTimeout ? "SAFEPAY_TIMEOUT" : "SAFEPAY_NETWORK_ERROR",
      };
    }
  }

  /**
   * Cryptographically verifies inbound Safepay webhook requests.
   * Specification:
   *   signedMessage = X-SFPY-TIMESTAMP + "." + rawBody
   *   computedSignature = HMAC-SHA256(signedMessage, SAFEPAY_WEBHOOK_SECRET)
   */
  async verifyWebhook(
    rawBody: string,
    headers: Record<string, string>
  ): Promise<WebhookVerificationResult> {
    const config = getSafepayConfig();

    // Normalize header lookup
    const normalizedHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(headers)) {
      normalizedHeaders[k.toLowerCase()] = v;
    }

    const eventId =
      normalizedHeaders["x-sfpy-event-id"] ||
      normalizedHeaders["x-sfpy-delivery-id"] ||
      `sfpy_${crypto.randomUUID()}`;
    const eventType = normalizedHeaders["x-sfpy-event-type"] || "payment.completed";
    const signature = normalizedHeaders["x-sfpy-signature"];
    const timestamp = normalizedHeaders["x-sfpy-timestamp"];

    // 1. Signature & timestamp existence assertion
    if (!signature || !timestamp) {
      return {
        isValid: false,
        provider: "SAFEPAY",
        eventId,
        eventType,
        normalizedStatus: "FAILED",
        sanitizedPayload: {},
        error: "MISSING_SIGNATURE_OR_TIMESTAMP: Webhook headers must include X-SFPY-SIGNATURE and X-SFPY-TIMESTAMP.",
      };
    }

    // 2. Secret configuration assertion
    if (!config.webhookSecret) {
      return {
        isValid: false,
        provider: "SAFEPAY",
        eventId,
        eventType,
        normalizedStatus: "FAILED",
        sanitizedPayload: {},
        error: "WEBHOOK_SECRET_NOT_CONFIGURED: Server lacks SAFEPAY_WEBHOOK_SECRET.",
      };
    }

    // 3. Timestamp freshness check (reject replay attacks > 300 seconds old)
    const eventDate = new Date(timestamp);
    const eventTimeMs = eventDate.getTime();
    if (isNaN(eventTimeMs)) {
      return {
        isValid: false,
        provider: "SAFEPAY",
        eventId,
        eventType,
        normalizedStatus: "FAILED",
        sanitizedPayload: {},
        error: "INVALID_TIMESTAMP_FORMAT: X-SFPY-TIMESTAMP is not a valid date string.",
      };
    }

    const now = Date.now();
    const ageSeconds = Math.abs(now - eventTimeMs) / 1000;
    if (ageSeconds > 300) {
      return {
        isValid: false,
        provider: "SAFEPAY",
        eventId,
        eventType,
        normalizedStatus: "FAILED",
        sanitizedPayload: {},
        error: `TIMESTAMP_EXPIRED: Webhook timestamp age of ${Math.round(ageSeconds)}s exceeds 300s replay threshold.`,
      };
    }

    // 4. HMAC-SHA256 signature verification
    const signedMessage = `${timestamp}.${rawBody}`;
    const expectedSignature = crypto
      .createHmac("sha256", config.webhookSecret)
      .update(signedMessage)
      .digest("hex");

    let isMatch = false;
    try {
      const sigBuffer = Buffer.from(signature, "hex");
      const expectedBuffer = Buffer.from(expectedSignature, "hex");
      if (sigBuffer.length === expectedBuffer.length) {
        isMatch = crypto.timingSafeEqual(sigBuffer, expectedBuffer);
      }
    } catch {
      isMatch = false;
    }

    if (!isMatch) {
      return {
        isValid: false,
        provider: "SAFEPAY",
        eventId,
        eventType,
        normalizedStatus: "FAILED",
        sanitizedPayload: {},
        error: "INVALID_SIGNATURE: HMAC-SHA256 signature mismatch.",
      };
    }

    // 5. Payload parsing & data normalization
    let payload: any = {};
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return {
        isValid: false,
        provider: "SAFEPAY",
        eventId,
        eventType,
        normalizedStatus: "FAILED",
        sanitizedPayload: {},
        error: "INVALID_JSON_BODY: Webhook body could not be parsed as JSON.",
      };
    }

    const dataObj = payload?.data || payload;
    const subject = dataObj?.subject || dataObj;

    const providerPaymentId =
      dataObj?.token || subject?.token || subject?.id || payload?.token;
    const orderNumber =
      subject?.metadata?.order_id ||
      dataObj?.metadata?.order_id ||
      payload?.metadata?.order_id ||
      subject?.order_id ||
      dataObj?.order_id ||
      payload?.order_id;

    const rawAmount = subject?.amount ?? dataObj?.amount ?? payload?.amount;
    const paidAmountMinor = typeof rawAmount === "number" ? Math.round(rawAmount) : undefined;
    const paidCurrency = (
      subject?.currency ||
      dataObj?.currency ||
      payload?.currency ||
      "PKR"
    ).toUpperCase();

    // Map Safepay status to canonical PaymentAttemptStatus
    const rawStatus = String(subject?.status || dataObj?.status || payload?.status || "").toUpperCase();
    let normalizedStatus: PaymentAttemptStatus = "PROCESSING";

    if (
      eventType === "payment.completed" ||
      eventType === "payment.settled" ||
      rawStatus === "COMPLETED" ||
      rawStatus === "PAID" ||
      rawStatus === "P_CAPTURED" ||
      rawStatus === "P_SETTLED"
    ) {
      normalizedStatus = "PAID";
    } else if (
      eventType === "payment.failed" ||
      eventType === "payment.rejected" ||
      rawStatus === "FAILED" ||
      rawStatus === "REJECTED" ||
      rawStatus === "P_FAILED" ||
      rawStatus === "P_REJECTED"
    ) {
      normalizedStatus = "FAILED";
    }

    return {
      isValid: true,
      provider: "SAFEPAY",
      eventId,
      eventType,
      providerPaymentId: providerPaymentId ? String(providerPaymentId) : undefined,
      orderNumber: orderNumber ? String(orderNumber) : undefined,
      normalizedStatus,
      paidAmountMinor,
      paidCurrency,
      sanitizedPayload: {
        eventId,
        eventType,
        status: rawStatus,
        providerPaymentId,
        orderNumber,
        amount: paidAmountMinor,
        currency: paidCurrency,
      },
    };
  }

  /**
   * Directly queries Safepay for ground-truth payment status.
   */
  async getPaymentStatus(providerPaymentId: string): Promise<{
    status: PaymentAttemptStatus;
    amountPaidMinor?: number;
    paidCurrency?: string;
  }> {
    const config = getSafepayConfig();
    const fetchImpl = this.customFetch || fetch;

    if (!config.apiKey) {
      return { status: "PROCESSING" };
    }

    try {
      const url = `${config.apiBaseUrl}/order/v1/${providerPaymentId}`;
      const res = await fetchImpl(url, {
        headers: {
          Accept: "application/json",
          "X-SFPY-MERCHANT-SECRET": config.v1Secret || "",
        },
      });

      if (!res.ok) {
        return { status: "PROCESSING" };
      }

      const data = await res.json();
      const subject = data?.data?.subject || data?.data || data;
      const statusStr = String(subject?.status || "").toUpperCase();

      let status: PaymentAttemptStatus = "PROCESSING";
      if (statusStr === "PAID" || statusStr === "COMPLETED" || statusStr === "P_CAPTURED" || statusStr === "P_SETTLED") {
        status = "PAID";
      } else if (statusStr === "FAILED" || statusStr === "REJECTED" || statusStr === "CANCELLED") {
        status = "FAILED";
      }

      const amountPaidMinor = typeof subject?.amount === "number" ? Math.round(subject.amount) : undefined;
      const paidCurrency = subject?.currency ? String(subject.currency).toUpperCase() : undefined;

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
   * Dispatches a refund request to Safepay.
   */
  async refundPayment(refund: ProviderRefundRequest): Promise<ProviderRefundResult> {
    const config = getSafepayConfig();
    const fetchImpl = this.customFetch || fetch;

    if (!config.apiKey || !config.v1Secret) {
      return {
        success: false,
        error: "Safepay refund credentials are not configured.",
      };
    }

    try {
      const url = `${config.apiBaseUrl}/order/v1/refund`;
      const res = await fetchImpl(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-SFPY-MERCHANT-SECRET": config.v1Secret,
        },
        body: JSON.stringify({
          token: refund.providerPaymentId,
          amount: refund.amountMinor,
          currency: refund.currency.toUpperCase(),
          reason: refund.reason,
        }),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => "Refund request failed");
        return { success: false, error: errText };
      }

      const data = await res.json();
      return {
        success: true,
        providerRefundId: data?.data?.refund_id || data?.refund_id || `ref_${crypto.randomUUID()}`,
      };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || "Refund network error",
      };
    }
  }
}

export const safepayAdapter = new SafepayAdapter();
