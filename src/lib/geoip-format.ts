import { PricingRegion } from "@/lib/payments/types";

/**
 * Normalizes an arbitrary string into a strict 2-letter uppercase ISO 3166-1 alpha-2 country code.
 */
export function normalizeCountryCode(code?: string | null): string | null {
  if (!code) return null;
  const upper = code.trim().toUpperCase();

  // Reject local development identifiers
  if (upper === "LOCALHOST" || upper === "DEV" || upper === "XX" || upper === "UNKNOWN") {
    return null;
  }

  // Must be strictly 2 letters
  if (/^[A-Z]{2}$/.test(upper)) {
    return upper;
  }

  return null;
}

/**
 * Maps a 2-letter ISO country code to a human-readable country name using Intl.DisplayNames.
 * Client-safe (pure Web / Intl standard, zero Node.js binary dependencies).
 */
export function formatCountryName(countryCode?: string | null): string {
  const normalized = normalizeCountryCode(countryCode);
  if (!normalized) return "Unknown";

  try {
    const displayNames = new Intl.DisplayNames(["en"], { type: "region" });
    const name = displayNames.of(normalized);
    return name ? `${name} (${normalized})` : normalized;
  } catch {
    return normalized;
  }
}

/**
 * Maps a trusted country code to an authoritative commerce PricingRegion.
 * Strictly:
 * - "PK" -> "PK" (Pakistan, PKR, Rs)
 * - "IN" -> "IN" (India, INR, ₹)
 * - All other countries or null/unknown -> "GLOBAL" (USD, $)
 */
export function resolvePricingRegionFromCountry(countryCode?: string | null): PricingRegion {
  const normalized = normalizeCountryCode(countryCode);
  if (normalized === "PK") return "PK";
  if (normalized === "IN") return "IN";
  return "GLOBAL";
}
