import crypto from "crypto";
import { PaymentIntent, PaymentCreationResult } from "./types";

/**
 * NOWPayments Server-Side Integration & Abstraction
 *
 * Rules:
 * - Server-only execution for secrets.
 * - Live integration remains deferred until actual merchant credentials are provided in env.
 * - Zero fake payment success behavior.
 */

export function isNowPaymentsConfigured(): boolean {
  const apiKey = process.env.NOWPAYMENTS_API_KEY?.trim();
  const ipnSecret = process.env.NOWPAYMENTS_IPN_SECRET?.trim();
  return Boolean(apiKey && ipnSecret);
}

/**
 * Creates an invoice in NOWPayments API if credentials are configured.
 */
export async function createNowPaymentsInvoice(
  intent: PaymentIntent
): Promise<PaymentCreationResult> {
  if (!isNowPaymentsConfigured()) {
    return {
      success: false,
      status: "FAILED",
      error: "NOWPayments crypto payments are not currently configured.",
      code: "NOWPAYMENTS_NOT_CONFIGURED",
    };
  }

  const apiKey = process.env.NOWPAYMENTS_API_KEY!.trim();

  try {
    const res = await fetch("https://api.nowpayments.io/v1/invoice", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        price_amount: intent.amountMinor / 100,
        price_currency: intent.currency.toLowerCase(),
        order_id: intent.orderNumber,
        order_description: `Edclipse Purchase: ${intent.purpose} (${intent.orderNumber})`,
        ipn_callback_url: `${process.env.NEXT_PUBLIC_APP_URL || "https://edclipse.com"}/api/webhooks/nowpayments`,
        success_url: `${process.env.NEXT_PUBLIC_APP_URL || "https://edclipse.com"}/wallet?payment=success&order=${intent.orderNumber}`,
        cancel_url: `${process.env.NEXT_PUBLIC_APP_URL || "https://edclipse.com"}/wallet?payment=cancelled`,
      }),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      return {
        success: false,
        status: "FAILED",
        error: errData.message || "NOWPayments API request failed.",
        code: "NOWPAYMENTS_API_ERROR",
      };
    }

    const data = await res.json();

    return {
      success: true,
      orderNumber: intent.orderNumber,
      redirectUrl: data.invoice_url,
      status: "AWAITING_PAYMENT",
    };
  } catch (err: any) {
    console.error("[NOWPayments] Invoice creation error:", err);
    return {
      success: false,
      status: "FAILED",
      error: err.message || "Failed to reach NOWPayments gateway.",
      code: "NOWPAYMENTS_NETWORK_ERROR",
    };
  }
}

/**
 * Verifies NOWPayments IPN webhook signature using HMAC-SHA512.
 */
export function verifyNowPaymentsIpnSignature(
  rawBody: string,
  signatureHeader?: string | null
): boolean {
  const ipnSecret = process.env.NOWPAYMENTS_IPN_SECRET?.trim();
  if (!ipnSecret || !signatureHeader) {
    return false;
  }

  try {
    const hmac = crypto.createHmac("sha512", ipnSecret);
    hmac.update(rawBody);
    const expectedSignature = hmac.digest("hex");

    return crypto.timingSafeEqual(
      Buffer.from(expectedSignature, "utf8"),
      Buffer.from(signatureHeader, "utf8")
    );
  } catch (err) {
    console.error("[NOWPayments] Signature verification exception:", err);
    return false;
  }
}
