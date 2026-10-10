import crypto from "crypto";
import { prisma } from "@/lib/db";
import type { PaymentProviderAdapter } from "./base";
import {
  PaymentIntent,
  PaymentCreationResult,
  WebhookVerificationResult,
  PaymentAttemptStatus,
} from "../types-5-0";
import {
  isTelegramStarsOperational,
  computeTelegramStarsQuote,
} from "../telegram-stars-config";
import { sanitizePayload } from "../sanitizer";

/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.2 — TELEGRAM STARS (XTR) ADAPTER (OFF BY DEFAULT)
 * ============================================================================
 *
 * Implements the Telegram Bot / Mini App Stars (`XTR`) payment lifecycle:
 * 1. Remains strictly disabled (`TELEGRAM_STARS_DISABLED`) unless explicitly
 *    enabled and configured with Bot & Webhook credentials.
 * 2. Generates an immutable XTR Stars quote bound to the Order's fiat amount.
 * 3. Authenticates Telegram webhook updates via `X-Telegram-Bot-Api-Secret-Token`
 *    constant-time comparison.
 * 4. Deduplicates and binds `telegram_payment_charge_id` as `providerPaymentId`.
 */
export class TelegramStarsAdapter implements PaymentProviderAdapter {
  readonly providerName = "TELEGRAM" as const;
  readonly supportedMethods = ["TELEGRAM_STARS"] as const;

  async createPayment(intent: PaymentIntent): Promise<PaymentCreationResult> {
    if (!isTelegramStarsOperational()) {
      return {
        success: false,
        status: "FAILED",
        error:
          "Telegram Stars is not enabled. Telegram Stars requires an active Telegram Bot / Mini App configuration.",
        code: "TELEGRAM_STARS_DISABLED",
      };
    }

    const quote = computeTelegramStarsQuote({
      amountMinor: intent.amountMinor,
      currency: intent.currency,
    });

    const invoiceId = `tg_xtr_${intent.orderNumber}_${intent.attemptNumber}`;

    return {
      success: true,
      status: "AWAITING_PAYMENT",
      providerPaymentId: invoiceId,
      instructions: {
        currency: "XTR",
        starsAmount: quote.starsAmount,
        fiatAmountMinor: quote.fiatAmountMinor,
        fiatCurrency: quote.fiatCurrency,
        invoicePayload: intent.orderNumber,
        quoteSnapshot: quote,
      },
    };
  }

  async verifyWebhook(
    rawBody: string,
    headers: Record<string, string>
  ): Promise<WebhookVerificationResult> {
    if (!isTelegramStarsOperational()) {
      return {
        isValid: false,
        provider: "TELEGRAM",
        eventId: "tg-disabled",
        eventType: "DISABLED",
        normalizedStatus: "FAILED",
        sanitizedPayload: {},
        error: "TELEGRAM_STARS_DISABLED: Telegram Stars webhook rejected because the rail is disabled.",
      };
    }

    const expectedSecret = (process.env.TELEGRAM_WEBHOOK_SECRET || "").trim();
    const headerSecret =
      headers["x-telegram-bot-api-secret-token"] ||
      headers["X-Telegram-Bot-Api-Secret-Token"] ||
      "";

    if (!expectedSecret || !headerSecret) {
      return {
        isValid: false,
        provider: "TELEGRAM",
        eventId: "tg-missing-secret",
        eventType: "AUTH_ERROR",
        normalizedStatus: "FAILED",
        sanitizedPayload: {},
        error: "MISSING_WEBHOOK_SECRET: Missing X-Telegram-Bot-Api-Secret-Token header.",
      };
    }

    const expectedBuf = Buffer.from(expectedSecret, "utf8");
    const actualBuf = Buffer.from(headerSecret, "utf8");
    if (
      expectedBuf.length !== actualBuf.length ||
      !crypto.timingSafeEqual(expectedBuf, actualBuf)
    ) {
      return {
        isValid: false,
        provider: "TELEGRAM",
        eventId: "tg-invalid-secret",
        eventType: "AUTH_ERROR",
        normalizedStatus: "FAILED",
        sanitizedPayload: {},
        error: "INVALID_WEBHOOK_SECRET: Telegram webhook secret token mismatch.",
      };
    }

    let payload: any;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return {
        isValid: false,
        provider: "TELEGRAM",
        eventId: "tg-malformed-json",
        eventType: "PARSE_ERROR",
        normalizedStatus: "FAILED",
        sanitizedPayload: {},
        error: "MALFORMED_JSON: Invalid JSON in Telegram webhook body.",
      };
    }

    const sanitizedPayload = sanitizePayload(payload);

    // Handle successful_payment update
    const successfulPayment = payload?.message?.successful_payment;
    if (successfulPayment) {
      const chargeId = String(successfulPayment.telegram_payment_charge_id || "").trim();
      const orderNumber = String(successfulPayment.invoice_payload || "").trim();
      const paidCurrency = String(successfulPayment.currency || "").toUpperCase();
      const totalStars = Number(successfulPayment.total_amount || 0);

      if (!chargeId || !orderNumber || paidCurrency !== "XTR" || totalStars <= 0) {
        return {
          isValid: false,
          provider: "TELEGRAM",
          eventId: chargeId || `tg-invalid-${Date.now()}`,
          eventType: "successful_payment",
          normalizedStatus: "FAILED",
          sanitizedPayload,
          error: "INVALID_TELEGRAM_PAYMENT_FIELDS: Missing charge ID, order payload, or valid XTR amount.",
        };
      }

      return {
        isValid: true,
        provider: "TELEGRAM",
        eventId: `tg_charge_${chargeId}`,
        eventType: "successful_payment",
        providerPaymentId: chargeId,
        orderNumber,
        normalizedStatus: "PAID",
        paidAmountMinor: totalStars,
        paidCurrency: "XTR",
        sanitizedPayload,
      };
    }

    // Handle pre_checkout_query update
    const preCheckout = payload?.pre_checkout_query;
    if (preCheckout) {
      const queryId = String(preCheckout.id || "").trim();
      const orderNumber = String(preCheckout.invoice_payload || "").trim();
      const currency = String(preCheckout.currency || "").toUpperCase();
      const totalStars = Number(preCheckout.total_amount || 0);

      return {
        isValid: Boolean(queryId && orderNumber && currency === "XTR" && totalStars > 0),
        provider: "TELEGRAM",
        eventId: `tg_precheckout_${queryId}`,
        eventType: "pre_checkout_query",
        orderNumber,
        normalizedStatus: "PROCESSING",
        paidAmountMinor: totalStars,
        paidCurrency: "XTR",
        sanitizedPayload,
      };
    }

    return {
      isValid: false,
      provider: "TELEGRAM",
      eventId: `tg_unhandled_${payload?.update_id || Date.now()}`,
      eventType: "unhandled_update",
      normalizedStatus: "PENDING",
      sanitizedPayload,
      error: "UNSUPPORTED_TELEGRAM_UPDATE: Update does not contain pre_checkout_query or successful_payment.",
    };
  }

  async getPaymentStatus(providerPaymentId: string): Promise<{
    status: PaymentAttemptStatus;
    amountPaidMinor?: number;
    paidCurrency?: string;
  }> {
    const attempt = await prisma.paymentAttempt.findFirst({
      where: {
        provider: "TELEGRAM",
        providerPaymentId,
      },
      select: {
        status: true,
        paidAmountMinor: true,
        paidCurrency: true,
      },
    });

    return {
      status: (attempt?.status as PaymentAttemptStatus) || "PENDING",
      amountPaidMinor: attempt?.paidAmountMinor || undefined,
      paidCurrency: attempt?.paidCurrency || undefined,
    };
  }
}

export const telegramStarsAdapter = new TelegramStarsAdapter();
