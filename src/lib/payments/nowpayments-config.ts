/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.0B — NOWPAYMENTS CONFIGURATION SERVICE
 * ============================================================================
 *
 * Rules:
 * 1. NOWPayments credentials must only reside server-side in secure environment variables.
 * 2. Feature flag NOWPAYMENTS_ENABLED defaults to false.
 * 3. Base URLs are environment-aware (sandbox vs production).
 * 4. Hosted checkout redirect destinations are strictly validated against trusted domains.
 */

export interface NowPaymentsConfig {
  enabled: boolean;
  environment: "sandbox" | "production";
  apiKey: string | null;
  ipnSecret: string | null;
  apiBaseUrl: string;
  checkoutBaseUrl: string;
}

export const NOWPAYMENTS_SANDBOX_API_URL = "https://api-sandbox.nowpayments.io/v1";
export const NOWPAYMENTS_PRODUCTION_API_URL = "https://api.nowpayments.io/v1";
export const NOWPAYMENTS_SANDBOX_CHECKOUT_URL = "https://sandbox.nowpayments.io/payment";
export const NOWPAYMENTS_PRODUCTION_CHECKOUT_URL = "https://nowpayments.io/payment";

/**
 * Returns the authoritative NOWPayments configuration from environment variables.
 */
export function getNowPaymentsConfig(): NowPaymentsConfig {
  const envType = (process.env.NOWPAYMENTS_ENVIRONMENT || "sandbox").toLowerCase();
  const environment: "sandbox" | "production" = envType === "production" ? "production" : "sandbox";

  const enabled = process.env.NOWPAYMENTS_ENABLED === "true";
  const apiKey = process.env.NOWPAYMENTS_API_KEY?.trim() || null;
  const ipnSecret = process.env.NOWPAYMENTS_IPN_SECRET?.trim() || null;

  const apiBaseUrl = environment === "production" ? NOWPAYMENTS_PRODUCTION_API_URL : NOWPAYMENTS_SANDBOX_API_URL;
  const checkoutBaseUrl = environment === "production" ? NOWPAYMENTS_PRODUCTION_CHECKOUT_URL : NOWPAYMENTS_SANDBOX_CHECKOUT_URL;

  return {
    enabled,
    environment,
    apiKey,
    ipnSecret,
    apiBaseUrl,
    checkoutBaseUrl,
  };
}

/**
 * Checks whether all required NOWPayments API and webhook credentials are present.
 */
export function isNowPaymentsConfigured(): boolean {
  const config = getNowPaymentsConfig();
  return Boolean(config.apiKey && config.ipnSecret);
}

/**
 * Checks whether NOWPayments is both configured and explicitly enabled for live checkout.
 */
export function isNowPaymentsOperational(): boolean {
  const config = getNowPaymentsConfig();
  return config.enabled && isNowPaymentsConfigured();
}

/**
 * Validates that a redirect URL strictly targets an authentic NOWPayments hosted checkout endpoint.
 * Prevents open-redirect and phishing vulnerabilities.
 */
export function isTrustedNowpaymentsRedirectUrl(targetUrl: string): boolean {
  try {
    const parsed = new URL(targetUrl);
    // Must be https
    if (parsed.protocol !== "https:") return false;

    // Allowed hosts
    const allowedHosts = [
      "nowpayments.io",
      "sandbox.nowpayments.io",
      "account.nowpayments.io",
    ];

    if (!allowedHosts.includes(parsed.hostname.toLowerCase())) {
      return false;
    }

    // Must target payment hosted invoice route (/payment or /payment/...)
    return (
      parsed.pathname === "/payment" ||
      parsed.pathname === "/payment/" ||
      parsed.pathname.startsWith("/payment/")
    );
  } catch {
    return false;
  }
}
