import { PricingRegion, RegionalPricingRule, RegionalPriceSnapshot } from "./types";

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


export interface FormatMoneyOptions {
  amountMinor: number;
  currency?: string;
  showFree?: boolean;
  context?: "detailed" | "compact";
  showCurrencyCode?: boolean;
}

/**
 * Centralized platform money formatter.
 * Formats minor units (cents/paise) into authoritative regional strings.
 *
 * Detailed representation (context: "detailed" or showCurrencyCode: true):
 * - PKR 100000 -> "Rs 1,000.00 PKR"
 * - INR 100000 -> "₹1,000.00 INR"
 * - USD 100000 -> "$1,000.00 USD"
 * - Zero PKR   -> "Rs 0.00 PKR"
 * - Zero INR   -> "₹0.00 INR"
 * - Zero USD   -> "$0.00 USD"
 *
 * Compact representation (default):
 * - PKR 100000 -> "Rs 1,000"
 * - INR 149900 -> "₹1,499"
 * - USD 899    -> "$8.99"
 * - 0 with showFree: true -> "Free"
 * - 0 without showFree -> "Rs 0", "₹0", or "$0.00"
 */
export function formatMoney(
  paramsOrAmount: FormatMoneyOptions | number,
  maybeCurrency = "USD"
): string {
  let amountMinor: number;
  let currency: string;
  let showFree = false;
  let isDetailed = false;

  if (typeof paramsOrAmount === "object" && paramsOrAmount !== null) {
    amountMinor = paramsOrAmount.amountMinor ?? 0;
    currency = paramsOrAmount.currency || "USD";
    showFree = Boolean(paramsOrAmount.showFree);
    isDetailed = paramsOrAmount.context === "detailed" || Boolean(paramsOrAmount.showCurrencyCode);
  } else {
    amountMinor = Number(paramsOrAmount) || 0;
    currency = maybeCurrency || "USD";
  }

  if (amountMinor === 0 && showFree) {
    return "Free";
  }

  const upper = currency.toUpperCase();
  const isNegative = amountMinor < 0;
  const absAmount = Math.abs(amountMinor);
  const prefix = isNegative ? "-" : "";

  if (isDetailed) {
    const formatted = (absAmount / 100).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    if (upper === "PKR") {
      return `${prefix}Rs ${formatted} PKR`;
    }
    if (upper === "INR") {
      return `${prefix}₹${formatted} INR`;
    }
    // Default USD
    return `${prefix}$${formatted} USD`;
  }

  // Compact context (default)
  if (upper === "PKR") {
    const whole = Math.round(absAmount / 100);
    return `${prefix}Rs ${whole.toLocaleString("en-US")}`;
  }

  if (upper === "INR") {
    const whole = Math.round(absAmount / 100);
    return `${prefix}₹${whole.toLocaleString("en-US")}`;
  }

  // Default USD
  const formattedUsd = (absAmount / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${prefix}$${formattedUsd}`;
}

/**
 * Explicit helper for regional money formatting.
 */
export function formatRegionalMoney(params: FormatMoneyOptions): string {
  return formatMoney(params);
}

/**
 * Returns the currency symbol for a given currency code.
 */
export function getCurrencySymbol(currency = "USD"): string {
  const upper = (currency || "USD").toUpperCase();
  if (upper === "PKR") return "Rs";
  if (upper === "INR") return "₹";
  return "$";
}

/**
 * Formats a currency amount in minor units (e.g. cents/paise) to a user-friendly string.
 * Retained for backwards compatibility with existing UI badge calls.
 */
export function formatRegionalPrice(amountMinor: number, currency = "USD"): string {
  if (amountMinor <= 0) return "Free";
  return formatMoney({ amountMinor, currency, showFree: true });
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
 *    to the default USD price. Zero FX conversions. Never displays "Rs 0" for USD products.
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
      pricingRegion: "PK",
      countryCode: "PK",
      basePriceMinor,
      baseCurrency,
      effectivePriceMinor: effectiveMinor,
      amountMinor: effectiveMinor,
      effectiveCurrency: "PKR",
      currency: "PKR",
      currencySymbol: "Rs",
      isRegionalOverride: true,
      ruleApplied: "REGIONAL_OVERRIDE_PK",
      source: "PK_OVERRIDE",
      formattedPrice: formatMoney({ amountMinor: effectiveMinor, currency: "PKR", showFree: effectiveMinor <= 0 }),
    };
  }

  // 2. India Override
  if (region === "IN" && params.priceINRMinor !== null && params.priceINRMinor !== undefined && params.priceINRMinor > 0) {
    const effectiveMinor = Math.round(params.priceINRMinor);
    return {
      region: "IN",
      pricingRegion: "IN",
      countryCode: "IN",
      basePriceMinor,
      baseCurrency,
      effectivePriceMinor: effectiveMinor,
      amountMinor: effectiveMinor,
      effectiveCurrency: "INR",
      currency: "INR",
      currencySymbol: "₹",
      isRegionalOverride: true,
      ruleApplied: "REGIONAL_OVERRIDE_IN",
      source: "IN_OVERRIDE",
      formattedPrice: formatMoney({ amountMinor: effectiveMinor, currency: "INR", showFree: effectiveMinor <= 0 }),
    };
  }

  // 3. Global / Clean Fallback to Default USD
  const isFree = basePriceMinor === 0;
  return {
    region: "GLOBAL",
    pricingRegion: region,
    countryCode: "GLOBAL",
    basePriceMinor,
    baseCurrency,
    effectivePriceMinor: basePriceMinor,
    amountMinor: basePriceMinor,
    effectiveCurrency: baseCurrency,
    currency: baseCurrency,
    currencySymbol: "$",
    isRegionalOverride: false,
    ruleApplied: region === "GLOBAL" ? "STANDARD_GLOBAL_USD" : `FALLBACK_TO_USD_FROM_${region}`,
    source: isFree ? "FREE" : "BASE_USD",
    formattedPrice: formatMoney({ amountMinor: basePriceMinor, currency: baseCurrency, showFree: isFree }),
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
