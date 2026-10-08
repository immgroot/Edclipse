/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.0B — SAFEPAY CONFIGURATION SERVICE
 * ============================================================================
 *
 * Rules:
 * 1. Safepay credentials must only reside server-side in secure environment variables.
 * 2. Feature flag SAFEPAY_ENABLED defaults to false.
 * 3. Base URLs are environment-aware (sandbox vs production).
 * 4. Hosted checkout redirect destinations are strictly validated against trusted domains.
 */

export interface SafepayConfig {
  enabled: boolean;
  environment: "sandbox" | "production";
  apiKey: string | null;
  v1Secret: string | null;
  webhookSecret: string | null;
  apiBaseUrl: string;
  checkoutBaseUrl: string;
}

export const SAFEPAY_SANDBOX_API_URL = "https://sandbox.api.getsafepay.com";
export const SAFEPAY_PRODUCTION_API_URL = "https://api.getsafepay.com";
export const SAFEPAY_SANDBOX_CHECKOUT_URL = "https://sandbox.api.getsafepay.com/components";
export const SAFEPAY_PRODUCTION_CHECKOUT_URL = "https://www.getsafepay.com/components";

/**
 * Returns the authoritative Safepay configuration from environment variables.
 */
export function getSafepayConfig(): SafepayConfig {
  const envType = (process.env.SAFEPAY_ENVIRONMENT || "sandbox").toLowerCase();
  const environment: "sandbox" | "production" = envType === "production" ? "production" : "sandbox";

  const enabled = process.env.SAFEPAY_ENABLED === "true";
  const apiKey = process.env.SAFEPAY_API_KEY || null;
  const v1Secret = process.env.SAFEPAY_SHARED_SECRET || process.env.SAFEPAY_V1_SECRET || null;
  const webhookSecret = process.env.SAFEPAY_WEBHOOK_SECRET || null;

  const apiBaseUrl = environment === "production" ? SAFEPAY_PRODUCTION_API_URL : SAFEPAY_SANDBOX_API_URL;
  const checkoutBaseUrl = environment === "production" ? SAFEPAY_PRODUCTION_CHECKOUT_URL : SAFEPAY_SANDBOX_CHECKOUT_URL;

  return {
    enabled,
    environment,
    apiKey,
    v1Secret,
    webhookSecret,
    apiBaseUrl,
    checkoutBaseUrl,
  };
}

/**
 * Checks whether all required Safepay API and webhook credentials are present.
 */
export function isSafepayConfigured(): boolean {
  const config = getSafepayConfig();
  return Boolean(config.apiKey && config.webhookSecret);
}

/**
 * Checks whether Safepay is both configured and explicitly enabled for live checkout.
 */
export function isSafepayOperational(): boolean {
  const config = getSafepayConfig();
  return config.enabled && isSafepayConfigured();
}

/**
 * Validates that a redirect URL strictly targets an authentic Safepay hosted checkout endpoint.
 * Prevents open-redirect vulnerabilities.
 */
export function isTrustedSafepayRedirectUrl(targetUrl: string): boolean {
  try {
    const parsed = new URL(targetUrl);
    // Must be https
    if (parsed.protocol !== "https:") return false;

    // Allowed hosts
    const allowedHosts = [
      "sandbox.api.getsafepay.com",
      "api.getsafepay.com",
      "www.getsafepay.com",
      "getsafepay.com",
    ];

    if (!allowedHosts.includes(parsed.hostname.toLowerCase())) {
      return false;
    }

    // Must target the components path
    return parsed.pathname === "/components" || parsed.pathname.startsWith("/components");
  } catch {
    return false;
  }
}
