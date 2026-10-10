import { prisma } from "@/lib/db";

export type PricingRegion = "GLOBAL" | "PK" | "IN";
export type SupportedCurrency = "USD" | "PKR" | "INR";
export type PricingMode = "MANUAL" | "AUTO_FX";
export type FxRoundingMode = "WHOLE_MAJOR" | "NEAREST_UNIT" | "EXACT_MINOR" | "PSYCHOLOGICAL_99";

export interface RegionalPricingRule {
  region: PricingRegion;
  countryName: string;
  currency: SupportedCurrency;
  currencySymbol: string;
}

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

export interface FormatMoneyOptions {
  amountMinor?: number | null;
  currency?: string | null;
  showFree?: boolean;
  context?: "detailed" | "compact";
  showCurrencyCode?: boolean;
}

export interface FxPricingConfig {
  pricingMode: PricingMode;
  fxBaseCurrency: "USD";
  fxRatePKR: number | null;
  fxRateINR: number | null;
  fxProvider: string | null;
  fxRatesUpdatedAt: Date | null;
  fxMaxAgeMinutes: number;
  fxRoundingMode: FxRoundingMode;
}

export interface RegionalPriceSnapshot {
  region: PricingRegion;
  pricingRegion: PricingRegion;
  countryCode: string;
  basePriceMinor: number;
  baseCurrency: string;
  effectivePriceMinor: number;
  amountMinor: number;
  effectiveCurrency: SupportedCurrency;
  currency: SupportedCurrency;
  currencySymbol: string;
  isRegionalOverride: boolean;
  ruleApplied: string;
  source: string;
  formattedPrice: string;
  pricingMode: PricingMode;
  fxRateUsed?: number | null;
  fxProvider?: string | null;
  fxRatesUpdatedAt?: string | null;
  fxQuoteSnapshot?: string | null;
  fxError?: string | null;
}

export type RegionalPriceResolution = RegionalPriceSnapshot;

let cachedFxPricingConfig: FxPricingConfig = {
  pricingMode: "MANUAL",
  fxBaseCurrency: "USD",
  fxRatePKR: null,
  fxRateINR: null,
  fxProvider: null,
  fxRatesUpdatedAt: null,
  fxMaxAgeMinutes: 1440,
  fxRoundingMode: "WHOLE_MAJOR",
};

export function setRuntimeFxPricingConfig(config: Partial<FxPricingConfig>): void {
  cachedFxPricingConfig = {
    ...cachedFxPricingConfig,
    ...config,
    pricingMode: config.pricingMode === "AUTO_FX" ? "AUTO_FX" : "MANUAL",
  };
}

export async function getFxPricingConfig(): Promise<FxPricingConfig> {
  try {
    const setting = await prisma.siteSetting.findUnique({
      where: { id: "default" },
    });
    if (!setting) {
      return cachedFxPricingConfig;
    }

    const mode: PricingMode =
      setting.pricingMode === "AUTO_FX" ? "AUTO_FX" : "MANUAL";
    const rounding: FxRoundingMode =
      setting.fxRoundingMode === "EXACT_MINOR"
        ? "EXACT_MINOR"
        : setting.fxRoundingMode === "NEAREST_UNIT"
        ? "NEAREST_UNIT"
        : setting.fxRoundingMode === "PSYCHOLOGICAL_99"
        ? "PSYCHOLOGICAL_99"
        : "WHOLE_MAJOR";

    const config: FxPricingConfig = {
      pricingMode: mode,
      fxBaseCurrency: "USD",
      fxRatePKR:
        typeof setting.fxRatePKR === "number" && setting.fxRatePKR > 0
          ? setting.fxRatePKR
          : null,
      fxRateINR:
        typeof setting.fxRateINR === "number" && setting.fxRateINR > 0
          ? setting.fxRateINR
          : null,
      fxProvider: setting.fxProvider || null,
      fxRatesUpdatedAt: setting.fxRatesUpdatedAt || null,
      fxMaxAgeMinutes:
        typeof setting.fxMaxAgeMinutes === "number" && setting.fxMaxAgeMinutes > 0
          ? setting.fxMaxAgeMinutes
          : 1440,
      fxRoundingMode: rounding,
    };

    cachedFxPricingConfig = config;
    return config;
  } catch {
    return cachedFxPricingConfig;
  }
}

export async function updateFxPricingConfig(
  updates: Partial<{
    pricingMode: PricingMode;
    fxRatePKR: number | null;
    fxRateINR: number | null;
    fxProvider: string | null;
    fxRatesUpdatedAt: Date | null;
    fxMaxAgeMinutes: number;
    fxRoundingMode: FxRoundingMode;
    adminId: string | null;
  }>
): Promise<FxPricingConfig> {
  const existing = await getFxPricingConfig();
  const nextMode: PricingMode =
    updates.pricingMode !== undefined
      ? updates.pricingMode === "AUTO_FX"
        ? "AUTO_FX"
        : "MANUAL"
      : existing.pricingMode;

  const nextRatePKR =
    updates.fxRatePKR !== undefined
      ? updates.fxRatePKR !== null && Number(updates.fxRatePKR) > 0
        ? Number(updates.fxRatePKR)
        : null
      : existing.fxRatePKR;

  const nextRateINR =
    updates.fxRateINR !== undefined
      ? updates.fxRateINR !== null && Number(updates.fxRateINR) > 0
        ? Number(updates.fxRateINR)
        : null
      : existing.fxRateINR;

  const ratesChanged =
    updates.fxRatePKR !== undefined || updates.fxRateINR !== undefined;
  const nextUpdatedAt =
    updates.fxRatesUpdatedAt !== undefined
      ? updates.fxRatesUpdatedAt
      : ratesChanged
      ? new Date()
      : existing.fxRatesUpdatedAt;

  const nextMaxAge =
    updates.fxMaxAgeMinutes !== undefined && Number(updates.fxMaxAgeMinutes) > 0
      ? Math.round(Number(updates.fxMaxAgeMinutes))
      : existing.fxMaxAgeMinutes;

  const nextRounding: FxRoundingMode =
    updates.fxRoundingMode !== undefined
      ? updates.fxRoundingMode === "EXACT_MINOR"
        ? "EXACT_MINOR"
        : "WHOLE_MAJOR"
      : existing.fxRoundingMode;

  const nextProvider =
    updates.fxProvider !== undefined
      ? updates.fxProvider
      : existing.fxProvider || (ratesChanged ? "ADMIN_MANUAL_FX" : null);

  await prisma.siteSetting.upsert({
    where: { id: "default" },
    update: {
      pricingMode: nextMode,
      fxBaseCurrency: "USD",
      fxRatePKR: nextRatePKR,
      fxRateINR: nextRateINR,
      fxProvider: nextProvider,
      fxRatesUpdatedAt: nextUpdatedAt,
      fxMaxAgeMinutes: nextMaxAge,
      fxRoundingMode: nextRounding,
    },
    create: {
      id: "default",
      pricingMode: nextMode,
      fxBaseCurrency: "USD",
      fxRatePKR: nextRatePKR,
      fxRateINR: nextRateINR,
      fxProvider: nextProvider,
      fxRatesUpdatedAt: nextUpdatedAt,
      fxMaxAgeMinutes: nextMaxAge,
      fxRoundingMode: nextRounding,
    },
  });

  return getFxPricingConfig();
}

export function normalizePricingRegion(input?: string | null): PricingRegion {
  if (!input) return "GLOBAL";
  const upper = input.trim().toUpperCase();
  if (upper === "PK" || upper === "PAK" || upper === "PAKISTAN") return "PK";
  if (upper === "IN" || upper === "IND" || upper === "INDIA") return "IN";
  return "GLOBAL";
}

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
    isDetailed =
      paramsOrAmount.context === "detailed" ||
      Boolean(paramsOrAmount.showCurrencyCode);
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
    return `${prefix}$${formatted} USD`;
  }

  if (upper === "PKR") {
    const whole = Math.round(absAmount / 100);
    return `${prefix}Rs ${whole.toLocaleString("en-US")}`;
  }

  if (upper === "INR") {
    const whole = Math.round(absAmount / 100);
    return `${prefix}₹${whole.toLocaleString("en-US")}`;
  }

  const formattedUsd = (absAmount / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${prefix}$${formattedUsd}`;
}

export function formatRegionalMoney(params: FormatMoneyOptions): string {
  return formatMoney(params);
}

export function getCurrencySymbol(currency = "USD"): string {
  const upper = (currency || "USD").toUpperCase();
  if (upper === "PKR") return "Rs";
  if (upper === "INR") return "₹";
  return "$";
}

export function formatRegionalPrice(amountMinor: number, currency = "USD"): string {
  if (amountMinor <= 0) return "Free";
  return formatMoney({ amountMinor, currency, showFree: true });
}

export function applyFxRounding(
  baseUsdMinor: number,
  rate: number,
  roundingMode: FxRoundingMode = "WHOLE_MAJOR"
): number {
  const rawConvertedMinor = baseUsdMinor * rate;
  if (roundingMode === "EXACT_MINOR") {
    return Math.max(0, Math.round(rawConvertedMinor));
  }
  const majorUnits = Math.round(rawConvertedMinor / 100);
  return Math.max(0, majorUnits * 100);
}

export function validateFxRateFreshness(
  fxConfig: FxPricingConfig,
  targetCurrency: "PKR" | "INR"
): { valid: boolean; rate: number | null; error?: string } {
  const rate =
    targetCurrency === "PKR" ? fxConfig.fxRatePKR : fxConfig.fxRateINR;

  if (rate === null || rate === undefined || !Number.isFinite(rate) || rate <= 0) {
    return {
      valid: false,
      rate: null,
      error: `Automatic FX conversion rate for ${targetCurrency} is not configured.`,
    };
  }

  if (!fxConfig.fxRatesUpdatedAt) {
    return {
      valid: false,
      rate: null,
      error: `Automatic FX conversion rate for ${targetCurrency} has no timestamp and cannot be verified as fresh.`,
    };
  }

  const updatedMs = new Date(fxConfig.fxRatesUpdatedAt).getTime();
  const maxAgeMs = (fxConfig.fxMaxAgeMinutes || 1440) * 60 * 1000;
  const ageMs = Date.now() - updatedMs;

  if (ageMs > maxAgeMs) {
    return {
      valid: false,
      rate: null,
      error: `Automatic FX conversion rate for ${targetCurrency} is stale (older than ${fxConfig.fxMaxAgeMinutes} minutes).`,
    };
  }

  return { valid: true, rate };
}

export function resolveItemPriceForRegion(params: {
  pricingRegion?: string | null;
  basePriceMinor: number;
  baseCurrency?: string | null;
  pricePKRMinor?: number | null;
  priceINRMinor?: number | null;
  fxConfig?: FxPricingConfig;
  strictFx?: boolean;
}): RegionalPriceSnapshot {
  const region = normalizePricingRegion(params.pricingRegion);
  const baseCurrency = (params.baseCurrency || "USD").toUpperCase();
  const basePriceMinor = Math.max(0, Math.round(params.basePriceMinor || 0));
  const fxConfig = params.fxConfig || cachedFxPricingConfig;
  const mode: PricingMode =
    fxConfig.pricingMode === "AUTO_FX" ? "AUTO_FX" : "MANUAL";

  if (mode === "AUTO_FX" && basePriceMinor > 0 && baseCurrency === "USD") {
    if (region === "PK") {
      const check = validateFxRateFreshness(fxConfig, "PKR");
      if (check.valid && check.rate) {
        const convertedMinor = applyFxRounding(
          basePriceMinor,
          check.rate,
          fxConfig.fxRoundingMode
        );
        const updatedIso = fxConfig.fxRatesUpdatedAt
          ? new Date(fxConfig.fxRatesUpdatedAt).toISOString()
          : null;
        return {
          region: "PK",
          pricingRegion: "PK",
          countryCode: "PK",
          basePriceMinor,
          baseCurrency,
          effectivePriceMinor: convertedMinor,
          amountMinor: convertedMinor,
          effectiveCurrency: "PKR",
          currency: "PKR",
          currencySymbol: "Rs",
          isRegionalOverride: true,
          ruleApplied: `AUTO_FX_PKR_RATE_${check.rate}`,
          source: "AUTO_FX_PKR",
          formattedPrice: formatMoney({
            amountMinor: convertedMinor,
            currency: "PKR",
            showFree: convertedMinor <= 0,
          }),
          pricingMode: "AUTO_FX",
          fxRateUsed: check.rate,
          fxProvider: fxConfig.fxProvider || "ADMIN_MANUAL_FX",
          fxRatesUpdatedAt: updatedIso,
          fxQuoteSnapshot: JSON.stringify({
            mode: "AUTO_FX",
            baseCurrency: "USD",
            basePriceMinor,
            targetCurrency: "PKR",
            convertedPriceMinor: convertedMinor,
            rate: check.rate,
            provider: fxConfig.fxProvider || "ADMIN_MANUAL_FX",
            updatedAt: updatedIso,
            roundingMode: fxConfig.fxRoundingMode,
          }),
          fxError: null,
        };
      } else {
        const errText = check.error || "FX rate unavailable for PKR";
        if (params.strictFx) {
          const prefix = errText.includes("stale") ? "FX_RATE_STALE" : "FX_RATE_MISSING";
          throw new Error(`${prefix}: ${errText}`);
        }
        return {
          region: "GLOBAL",
          pricingRegion: "PK",
          countryCode: "PK",
          basePriceMinor,
          baseCurrency,
          effectivePriceMinor: basePriceMinor,
          amountMinor: basePriceMinor,
          effectiveCurrency: "USD",
          currency: "USD",
          currencySymbol: "$",
          isRegionalOverride: false,
          ruleApplied: "AUTO_FX_UNAVAILABLE_FAIL_CLOSED",
          source: "AUTO_FX_ERROR",
          formattedPrice: formatMoney({
            amountMinor: basePriceMinor,
            currency: "USD",
            showFree: false,
          }),
          pricingMode: "AUTO_FX",
          fxRateUsed: null,
          fxProvider: fxConfig.fxProvider,
          fxRatesUpdatedAt: fxConfig.fxRatesUpdatedAt
            ? new Date(fxConfig.fxRatesUpdatedAt).toISOString()
            : null,
          fxQuoteSnapshot: null,
          fxError: errText,
        };
      }
    }

    if (region === "IN") {
      const check = validateFxRateFreshness(fxConfig, "INR");
      if (check.valid && check.rate) {
        const convertedMinor = applyFxRounding(
          basePriceMinor,
          check.rate,
          fxConfig.fxRoundingMode
        );
        const updatedIso = fxConfig.fxRatesUpdatedAt
          ? new Date(fxConfig.fxRatesUpdatedAt).toISOString()
          : null;
        return {
          region: "IN",
          pricingRegion: "IN",
          countryCode: "IN",
          basePriceMinor,
          baseCurrency,
          effectivePriceMinor: convertedMinor,
          amountMinor: convertedMinor,
          effectiveCurrency: "INR",
          currency: "INR",
          currencySymbol: "₹",
          isRegionalOverride: true,
          ruleApplied: `AUTO_FX_INR_RATE_${check.rate}`,
          source: "AUTO_FX_INR",
          formattedPrice: formatMoney({
            amountMinor: convertedMinor,
            currency: "INR",
            showFree: convertedMinor <= 0,
          }),
          pricingMode: "AUTO_FX",
          fxRateUsed: check.rate,
          fxProvider: fxConfig.fxProvider || "ADMIN_MANUAL_FX",
          fxRatesUpdatedAt: updatedIso,
          fxQuoteSnapshot: JSON.stringify({
            mode: "AUTO_FX",
            baseCurrency: "USD",
            basePriceMinor,
            targetCurrency: "INR",
            convertedPriceMinor: convertedMinor,
            rate: check.rate,
            provider: fxConfig.fxProvider || "ADMIN_MANUAL_FX",
            updatedAt: updatedIso,
            roundingMode: fxConfig.fxRoundingMode,
          }),
          fxError: null,
        };
      } else {
        const errText = check.error || "FX rate unavailable for INR";
        if (params.strictFx) {
          const prefix = errText.includes("stale") ? "FX_RATE_STALE" : "FX_RATE_MISSING";
          throw new Error(`${prefix}: ${errText}`);
        }
        return {
          region: "GLOBAL",
          pricingRegion: "IN",
          countryCode: "IN",
          basePriceMinor,
          baseCurrency,
          effectivePriceMinor: basePriceMinor,
          amountMinor: basePriceMinor,
          effectiveCurrency: "USD",
          currency: "USD",
          currencySymbol: "$",
          isRegionalOverride: false,
          ruleApplied: "AUTO_FX_UNAVAILABLE_FAIL_CLOSED",
          source: "AUTO_FX_ERROR",
          formattedPrice: formatMoney({
            amountMinor: basePriceMinor,
            currency: "USD",
            showFree: false,
          }),
          pricingMode: "AUTO_FX",
          fxRateUsed: null,
          fxProvider: fxConfig.fxProvider,
          fxRatesUpdatedAt: fxConfig.fxRatesUpdatedAt
            ? new Date(fxConfig.fxRatesUpdatedAt).toISOString()
            : null,
          fxQuoteSnapshot: null,
          fxError: errText,
        };
      }
    }
  }

  // MANUAL PRICING MODE (Strict Default)
  if (
    region === "PK" &&
    typeof params.pricePKRMinor === "number" &&
    params.pricePKRMinor > 0
  ) {
    const pkrMinor = Math.round(params.pricePKRMinor);
    return {
      region: "PK",
      pricingRegion: "PK",
      countryCode: "PK",
      basePriceMinor,
      baseCurrency,
      effectivePriceMinor: pkrMinor,
      amountMinor: pkrMinor,
      effectiveCurrency: "PKR",
      currency: "PKR",
      currencySymbol: "Rs",
      isRegionalOverride: true,
      ruleApplied: "REGIONAL_OVERRIDE_PK",
      source: "PK_OVERRIDE",
      formattedPrice: formatMoney({
        amountMinor: pkrMinor,
        currency: "PKR",
        showFree: pkrMinor <= 0,
      }),
      pricingMode: mode,
      fxRateUsed: null,
      fxProvider: null,
      fxRatesUpdatedAt: null,
      fxQuoteSnapshot: null,
      fxError: null,
    };
  }

  if (
    region === "IN" &&
    typeof params.priceINRMinor === "number" &&
    params.priceINRMinor > 0
  ) {
    const inrMinor = Math.round(params.priceINRMinor);
    return {
      region: "IN",
      pricingRegion: "IN",
      countryCode: "IN",
      basePriceMinor,
      baseCurrency,
      effectivePriceMinor: inrMinor,
      amountMinor: inrMinor,
      effectiveCurrency: "INR",
      currency: "INR",
      currencySymbol: "₹",
      isRegionalOverride: true,
      ruleApplied: "REGIONAL_OVERRIDE_IN",
      source: "IN_OVERRIDE",
      formattedPrice: formatMoney({
        amountMinor: inrMinor,
        currency: "INR",
        showFree: inrMinor <= 0,
      }),
      pricingMode: mode,
      fxRateUsed: null,
      fxProvider: null,
      fxRatesUpdatedAt: null,
      fxQuoteSnapshot: null,
      fxError: null,
    };
  }

  const fallbackCurrency: SupportedCurrency =
    baseCurrency === "PKR" || baseCurrency === "INR" ? baseCurrency : "USD";
  const isFree = basePriceMinor === 0;

  return {
    region: "GLOBAL",
    pricingRegion: region,
    countryCode: "GLOBAL",
    basePriceMinor,
    baseCurrency,
    effectivePriceMinor: basePriceMinor,
    amountMinor: basePriceMinor,
    effectiveCurrency: fallbackCurrency,
    currency: fallbackCurrency,
    currencySymbol: getCurrencySymbol(fallbackCurrency),
    isRegionalOverride: false,
    ruleApplied:
      region === "GLOBAL"
        ? "STANDARD_GLOBAL_USD"
        : `FALLBACK_TO_USD_FROM_${region}`,
    source: isFree ? "FREE" : "BASE_USD",
    formattedPrice: formatMoney({
      amountMinor: basePriceMinor,
      currency: fallbackCurrency,
      showFree: isFree,
    }),
    pricingMode: mode,
    fxRateUsed: null,
    fxProvider: null,
    fxRatesUpdatedAt: null,
    fxQuoteSnapshot: null,
    fxError: null,
  };
}

export async function resolveAuthoritativeItemPrice(params: {
  pricingRegion?: string | null;
  basePriceMinor: number;
  baseCurrency?: string | null;
  pricePKRMinor?: number | null;
  priceINRMinor?: number | null;
  strictFx?: boolean;
}): Promise<RegionalPriceSnapshot> {
  const fxConfig = await getFxPricingConfig();
  return resolveItemPriceForRegion({
    ...params,
    fxConfig,
  });
}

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
