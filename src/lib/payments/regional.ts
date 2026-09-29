import { PricingRegion, RegionalPricingRule, RegionalPriceSnapshot } from "./types";
import { getTrustedClientIp, resolveGeoLocation, resolvePricingRegionFromCountry } from "@/lib/geoip";

/**
 * Strictly supported pricing regions for Edclipse.
 * 1. PK: Pakistan (PKR, Rs)
 * 2. IN: India (INR, ₹)
 * 3. GLOBAL: Default Global (USD, $)
 *
 * Regional prices are NEVER calculated using live or hardcoded FX rates.
 * Regional prices must be manually set by Administrators per Course and Membership Tier.
 * If a regional price is not set, the platform falls back authoritatively to default USD.
 */
export const SUPPORTED_REGIONS: Record<PricingRegion, RegionalPricingRule> = {
  PK: {
    region: "PK",
    countryName: "Pakistan",
    currency: "PKR",
    currencySymbol: "Rs",
  },
  IN: {
    region: "IN",
    countryName: "India",
    currency: "INR",
    currencySymbol: "₹",
  },
  GLOBAL: {
    region: "GLOBAL",
    countryName: "Global",
    currency: "USD",
    currencySymbol: "$",
  },
};

/**
 * Normalizes an arbitrary region code or country string to a valid PricingRegion.
 */
export function normalizePricingRegion(input?: string | null): PricingRegion {
  if (!input) return "GLOBAL";
  const upper = input.trim().toUpperCase();
  if (upper === "PK" || upper === "PAK" || upper === "PAKISTAN") return "PK";
  if (upper === "IN" || upper === "IND" || upper === "INDIA") return "IN";
  return "GLOBAL";
}

/**
 * Server-Authoritative Registration Region Detector.
 *
 * SECURITY INVARIANT:
 * On Contabo VPS with Caddy, client-provided headers like `cf-ipcountry`,
 * `x-country-code`, `x-real-ip-country`, and `x-vercel-ip-country` are UNTRUSTED
 * and can be arbitrarily crafted by students to spoof regional pricing.
 *
 * Country detection MUST ONLY occur through trusted server-side IP extraction
 * and verified GeoIP resolution.
 * If no trusted GeoIP source is available, it authoritatively returns:
 * - detectedCountry: null
 * - pricingRegion: "GLOBAL"
 */
export function detectPricingRegionFromHeaders(headersOrReq: Request | Headers | Record<string, string | string[] | undefined>): {
  detectedCountry: string | null;
  pricingRegion: PricingRegion;
} {
  const clientIp = getTrustedClientIp(headersOrReq);
  const geo = resolveGeoLocation(clientIp);

  if (geo.isTrusted && geo.countryCode) {
    return {
      detectedCountry: geo.countryCode,
      pricingRegion: resolvePricingRegionFromCountry(geo.countryCode),
    };
  }

  // Safe authoritative default: unverified client cannot claim PK/IN regional discount
  return {
    detectedCountry: null,
    pricingRegion: "GLOBAL",
  };
}

/**
 * Formats a currency amount in minor units (e.g. cents/paise) to a user-friendly string.
 */
export function formatRegionalPrice(amountMinor: number, currency = "USD"): string {
  if (amountMinor <= 0) return "Free";

  const upper = currency.toUpperCase();
  if (upper === "PKR") {
    // Format PKR (e.g. Rs 2,500)
    const whole = Math.round(amountMinor / 100);
    return `Rs ${whole.toLocaleString()}`;
  }

  if (upper === "INR") {
    // Format INR (e.g. ₹999)
    const whole = Math.round(amountMinor / 100);
    return `₹${whole.toLocaleString()}`;
  }

  // Default USD (e.g. $29.00)
  return `$${(amountMinor / 100).toFixed(2)}`;
}

/**
 * Authoritative Server-Side Regional Price Resolver.
 *
 * Resolves the effective price and currency for a course or membership tier
 * based on the user's persisted account pricingRegion.
 *
 * Invariants:
 * 1. Browser NEVER dictates price or currency.
 * 2. If user is in PK and pricePKRMinor is configured (> 0) -> uses PKR.
 * 3. If user is in IN and priceINRMinor is configured (> 0) -> uses INR.
 * 4. In all other cases (or if regional override is null/0/unset), falls back authoritatively
 *    to the default USD price. Zero FX conversions. Never displays "Rs 0".
 */
export function resolveItemPriceForRegion(params: {
  pricingRegion?: string | null;
  basePriceMinor: number;
  baseCurrency?: string;
  pricePKRMinor?: number | null;
  priceINRMinor?: number | null;
}): RegionalPriceSnapshot {
  const region = normalizePricingRegion(params.pricingRegion);
  const baseCurrency = params.baseCurrency || "USD";
  const basePriceMinor = Math.max(0, params.basePriceMinor || 0);

  // 1. Pakistan Override
  if (region === "PK" && params.pricePKRMinor !== null && params.pricePKRMinor !== undefined && params.pricePKRMinor > 0) {
    const effectiveMinor = Math.round(params.pricePKRMinor);
    return {
      region: "PK",
      countryCode: "PK",
      basePriceMinor,
      baseCurrency,
      effectivePriceMinor: effectiveMinor,
      effectiveCurrency: "PKR",
      currencySymbol: "Rs",
      isRegionalOverride: true,
      ruleApplied: "REGIONAL_OVERRIDE_PK",
      formattedPrice: formatRegionalPrice(effectiveMinor, "PKR"),
    };
  }

  // 2. India Override
  if (region === "IN" && params.priceINRMinor !== null && params.priceINRMinor !== undefined && params.priceINRMinor > 0) {
    const effectiveMinor = Math.round(params.priceINRMinor);
    return {
      region: "IN",
      countryCode: "IN",
      basePriceMinor,
      baseCurrency,
      effectivePriceMinor: effectiveMinor,
      effectiveCurrency: "INR",
      currencySymbol: "₹",
      isRegionalOverride: true,
      ruleApplied: "REGIONAL_OVERRIDE_IN",
      formattedPrice: formatRegionalPrice(effectiveMinor, "INR"),
    };
  }

  // 3. Global / Clean Fallback to Default USD
  return {
    region: "GLOBAL",
    countryCode: "GLOBAL",
    basePriceMinor,
    baseCurrency,
    effectivePriceMinor: basePriceMinor,
    effectiveCurrency: baseCurrency,
    currencySymbol: "$",
    isRegionalOverride: false,
    ruleApplied: region === "GLOBAL" ? "STANDARD_GLOBAL_USD" : `FALLBACK_TO_USD_FROM_${region}`,
    formattedPrice: formatRegionalPrice(basePriceMinor, baseCurrency),
  };
}

/**
 * Backward compatibility helper for legacy snapshot calls.
 */
export function calculateRegionalPriceSnapshot(params: {
  basePriceMinor: number;
  baseCurrency?: string;
  countryCode?: string | null;
  itemType?: "COURSE" | "SUBSCRIPTION_MONTHLY" | "SUBSCRIPTION_ANNUAL";
}): RegionalPriceSnapshot {
  return resolveItemPriceForRegion({
    pricingRegion: params.countryCode,
    basePriceMinor: params.basePriceMinor,
    baseCurrency: params.baseCurrency,
  });
}
