import crypto from "crypto";
import {
  isNowPaymentsConfigured as isConfigured,
  getNowPaymentsConfig,
} from "./nowpayments-config";
import {
  nowpaymentsAdapter,
  sortObjectRecursively,
} from "./adapters/nowpayments";
import { PaymentIntent, PaymentCreationResult } from "./types";

/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.0B — NOWPAYMENTS LEGACY COMPATIBILITY BRIDGE
 * ============================================================================
 *
 * Maintains backward compatibility with legacy callers while routing all logic
 * through the hardened Payments 5.0B NOWPayments adapter and configuration.
 */

export function isNowPaymentsConfigured(): boolean {
  return isConfigured();
}

/**
 * Creates an invoice in NOWPayments API if credentials are configured.
 * Backward-compatible bridge delegating to NowPaymentsAdapter.
 */
export async function createNowPaymentsInvoice(
  intent: PaymentIntent
): Promise<PaymentCreationResult> {
  const anyIntent = intent as any;
  const result = await nowpaymentsAdapter.createPayment({
    orderId: anyIntent.orderId || intent.orderNumber,
    orderNumber: intent.orderNumber,
    attemptId: anyIntent.attemptId || intent.orderNumber,
    attemptNumber: 1,
    userId: intent.userId || "anonymous",
    customerEmail: anyIntent.customerEmail || "",
    amountMinor: intent.amountMinor,
    currency: intent.currency,
    purpose: (intent.purpose as any) || "WALLET_TOP_UP",
    description: `Edclipse Purchase: ${intent.purpose} (${intent.orderNumber})`,
    method: "CRYPTO",
    provider: "NOWPAYMENTS",
    returnUrl: `${process.env.NEXT_PUBLIC_APP_URL || "https://edclipse.com"}/wallet?payment=success&order=${intent.orderNumber}`,
    cancelUrl: `${process.env.NEXT_PUBLIC_APP_URL || "https://edclipse.com"}/wallet?payment=cancelled`,
  });

  if (!result.success) {
    return {
      success: false,
      status: "FAILED",
      error: result.error || "NOWPayments API request failed.",
      code: result.code || "NOWPAYMENTS_API_ERROR",
    };
  }

  return {
    success: true,
    orderNumber: intent.orderNumber,
    redirectUrl: result.redirectUrl,
    status: "AWAITING_PAYMENT",
  };
}

/**
 * Verifies NOWPayments IPN webhook signature using HMAC-SHA512.
 * Corrected to follow the official NOWPayments specification:
 * Recursively sorts keys alphabetically before stringifying.
 */
export function verifyNowPaymentsIpnSignature(
  rawBody: string,
  signatureHeader?: string | null
): boolean {
  const config = getNowPaymentsConfig();
  if (!config.ipnSecret || !signatureHeader) {
    return false;
  }

  try {
    let payload: any;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      payload = null;
    }

    let isMatch = false;

    // Check canonical sorted keys HMAC
    if (payload && typeof payload === "object") {
      const sortedPayload = sortObjectRecursively(payload);
      const sortedString = JSON.stringify(sortedPayload);
      const hmacSorted = crypto.createHmac("sha512", config.ipnSecret);
      hmacSorted.update(sortedString);
      const expectedSorted = hmacSorted.digest("hex");

      const sigBuf = Buffer.from(signatureHeader, "utf8");
      const expectedSortedBuf = Buffer.from(expectedSorted, "utf8");
      if (sigBuf.length === expectedSortedBuf.length && crypto.timingSafeEqual(sigBuf, expectedSortedBuf)) {
        isMatch = true;
      }
    }

    // Fallback: check raw body HMAC
    if (!isMatch) {
      const hmacRaw = crypto.createHmac("sha512", config.ipnSecret);
      hmacRaw.update(rawBody);
      const expectedRaw = hmacRaw.digest("hex");

      const sigBuf = Buffer.from(signatureHeader, "utf8");
      const expectedRawBuf = Buffer.from(expectedRaw, "utf8");
      if (sigBuf.length === expectedRawBuf.length && crypto.timingSafeEqual(sigBuf, expectedRawBuf)) {
        isMatch = true;
      }
    }

    return isMatch;
  } catch (err) {
    console.error("[NOWPayments Bridge] Signature verification exception:", err);
    return false;
  }
}
