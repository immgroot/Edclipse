/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.2 — TELEGRAM STARS (XTR) CONFIGURATION & FEASIBILITY
 * ============================================================================
 *
 * Architectural Findings & Safeguards:
 * 1. Telegram Stars (`XTR`) is NOT a standard browser card redirect gateway.
 *    It requires a Telegram Bot / Telegram Mini App context (`WebApp.openInvoice`
 *    or Bot `createInvoiceLink`), a mandatory 10-second `pre_checkout_query`
 *    validation callback, and a `successful_payment` update containing
 *    `telegram_payment_charge_id`.
 * 2. Because Edclipse's primary checkout is a standard web application without an
 *    active Telegram Mini App session, Telegram Stars MUST remain strictly
 *    OFF by default (`enabled: false`, `available: false`) and must NEVER be
 *    falsely displayed as operational on web checkout.
 * 3. When explicitly configured for Telegram Bot / Mini App environments, XTR
 *    amounts (whole integer Stars) are converted via an immutable quote snapshot
 *    and normalized back to authoritative order fiat minor units upon verification.
 */

export interface TelegramStarsQuote {
  fiatAmountMinor: number;
  fiatCurrency: string;
  starsAmount: number;
  currency: "XTR";
  usdPerStarMinor: number;
  quotedAt: string;
}

export function isTelegramStarsOperational(): boolean {
  const flagEnabled =
    (process.env.TELEGRAM_STARS_ENABLED || "").trim().toLowerCase() === "true";
  if (!flagEnabled) {
    return false;
  }

  const botToken = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  const webhookSecret = (process.env.TELEGRAM_WEBHOOK_SECRET || "").trim();

  if (!botToken || !webhookSecret) {
    return false;
  }

  return true;
}

export function getTelegramStarsPublicStatus() {
  const operational = isTelegramStarsOperational();
  return {
    enabled: operational,
    operational,
    currency: "XTR" as const,
    requiresTelegramMiniApp: true,
    architectureNote:
      "Telegram Stars (XTR) requires Telegram Bot / Mini App invoice delivery (createInvoiceLink, pre_checkout_query, and successful_payment with telegram_payment_charge_id). Disabled by default on standard web checkout.",
  };
}

/**
 * Computes a deterministic integer XTR Stars quote from an authoritative fiat order amount.
 * Default conversion rate: 1 Star (XTR) = $0.02 USD (2 USD cents), configurable via TELEGRAM_STARS_CENTS_PER_STAR.
 */
export function computeTelegramStarsQuote(params: {
  amountMinor: number;
  currency: string;
  fxRatePKR?: number | null;
  fxRateINR?: number | null;
}): TelegramStarsQuote {
  const { amountMinor, currency } = params;
  const upperCurrency = (currency || "USD").toUpperCase();
  const centsPerStar = Math.max(
    1,
    Number(process.env.TELEGRAM_STARS_CENTS_PER_STAR || 2)
  );

  let usdCentsEquivalent = amountMinor;
  if (upperCurrency === "PKR") {
    const rate = params.fxRatePKR && params.fxRatePKR > 0 ? params.fxRatePKR : 278.5;
    usdCentsEquivalent = Math.max(1, Math.round(amountMinor / rate));
  } else if (upperCurrency === "INR") {
    const rate = params.fxRateINR && params.fxRateINR > 0 ? params.fxRateINR : 84.0;
    usdCentsEquivalent = Math.max(1, Math.round(amountMinor / rate));
  }

  const starsAmount = Math.max(1, Math.ceil(usdCentsEquivalent / centsPerStar));

  return {
    fiatAmountMinor: amountMinor,
    fiatCurrency: upperCurrency,
    starsAmount,
    currency: "XTR",
    usdPerStarMinor: centsPerStar,
    quotedAt: new Date().toISOString(),
  };
}
