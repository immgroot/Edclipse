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

export const FX_RATE_MICRO_SCALE = 1_000_000n;
export const ALLOWED_FX_PROVENANCE_PROVIDERS = [
  "ADMIN_CONFIGURED_RATE",
  "ADMIN_MANUAL_FX",
] as const;

export function parseFxRateToMicros(
  rateInput: string | number | bigint | null | undefined
): bigint | null {
  if (rateInput === null || rateInput === undefined) return null;
  if (typeof rateInput === "bigint") {
    return rateInput > 0n ? rateInput : null;
  }
  let str: string;
  if (typeof rateInput === "number") {
    if (!Number.isFinite(rateInput) || rateInput <= 0) return null;
    str = rateInput.toFixed(6);
  } else if (typeof rateInput === "string") {
    str = rateInput.trim();
  } else {
    return null;
  }

  if (!/^\d+(\.\d+)?$/.test(str)) {
    return null;
  }

  const [intPartStr, fracPartStr = ""] = str.split(".");
  const paddedFrac = (fracPartStr + "000000").slice(0, 6);
  const extraDigit = fracPartStr.length > 6 ? Number(fracPartStr[6]) : 0;

  let micros = BigInt(intPartStr) * FX_RATE_MICRO_SCALE + BigInt(paddedFrac);
  if (extraDigit >= 5) {
    micros += 1n;
  }

  return micros > 0n ? micros : null;
}

export function formatMicrosToRateNumber(micros: number | bigint | null | undefined): number | null {
  if (micros === null || micros === undefined) return null;
  const b = BigInt(micros);
  if (b <= 0n) return null;
  const intPart = b / FX_RATE_MICRO_SCALE;
  const fracPart = (b % FX_RATE_MICRO_SCALE).toString().padStart(6, "0");
  return Number(`${intPart.toString()}.${fracPart}`);
}

export interface FxPricingConfig {
  pricingMode: PricingMode;
  fxBaseCurrency: "USD";
  fxRatePKR: number | null;
  fxRateINR: number | null;
  fxRatePKRMicros?: number | null;
  fxRateINRMicros?: number | null;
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
  fxRateMicrosUsed?: number | null;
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
  fxRatePKRMicros: null,
  fxRateINRMicros: null,
  fxProvider: null,
  fxRatesUpdatedAt: null,
  fxMaxAgeMinutes: 1440,
  fxRoundingMode: "WHOLE_MAJOR",
};

export function setRuntimeFxPricingConfig(config: Partial<FxPricingConfig>): void {
  const pkrMicros =
    config.fxRatePKRMicros !== undefined
      ? config.fxRatePKRMicros
      : config.fxRatePKR !== undefined
      ? config.fxRatePKR
        ? Number(parseFxRateToMicros(config.fxRatePKR) || 0n) || null
        : null
      : cachedFxPricingConfig.fxRatePKRMicros;
  const inrMicros =
    config.fxRateINRMicros !== undefined
      ? config.fxRateINRMicros
      : config.fxRateINR !== undefined
      ? config.fxRateINR
        ? Number(parseFxRateToMicros(config.fxRateINR) || 0n) || null
        : null
      : cachedFxPricingConfig.fxRateINRMicros;

  cachedFxPricingConfig = {
    ...cachedFxPricingConfig,
    ...config,
    fxRatePKRMicros: pkrMicros,
    fxRateINRMicros: inrMicros,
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

    const pkrMicros =
      typeof setting.fxRatePKRMicros === "number" && setting.fxRatePKRMicros > 0
        ? setting.fxRatePKRMicros
        : typeof setting.fxRatePKR === "number" && setting.fxRatePKR > 0
        ? Number(parseFxRateToMicros(setting.fxRatePKR) || 0n) || null
        : null;

    const inrMicros =
      typeof setting.fxRateINRMicros === "number" && setting.fxRateINRMicros > 0
        ? setting.fxRateINRMicros
        : typeof setting.fxRateINR === "number" && setting.fxRateINR > 0
        ? Number(parseFxRateToMicros(setting.fxRateINR) || 0n) || null
        : null;

    const config: FxPricingConfig = {
      pricingMode: mode,
      fxBaseCurrency: "USD",
      fxRatePKR:
        pkrMicros !== null
          ? formatMicrosToRateNumber(pkrMicros)
          : typeof setting.fxRatePKR === "number" && setting.fxRatePKR > 0
          ? setting.fxRatePKR
          : null,
      fxRateINR:
        inrMicros !== null
          ? formatMicrosToRateNumber(inrMicros)
          : typeof setting.fxRateINR === "number" && setting.fxRateINR > 0
          ? setting.fxRateINR
          : null,
      fxRatePKRMicros: pkrMicros,
      fxRateINRMicros: inrMicros,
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
    fxRatePKR: number | string | null;
    fxRateINR: number | string | null;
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

  let nextPkrMicros = existing.fxRatePKRMicros ?? null;
  if (updates.fxRatePKR !== undefined) {
    const parsed = parseFxRateToMicros(updates.fxRatePKR);
    nextPkrMicros = parsed ? Number(parsed) : null;
  }
  const nextRatePKR = formatMicrosToRateNumber(nextPkrMicros);

  let nextInrMicros = existing.fxRateINRMicros ?? null;
  if (updates.fxRateINR !== undefined) {
    const parsed = parseFxRateToMicros(updates.fxRateINR);
    nextInrMicros = parsed ? Number(parsed) : null;
  }
  const nextRateINR = formatMicrosToRateNumber(nextInrMicros);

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
      : existing.fxProvider || (ratesChanged ? "ADMIN_CONFIGURED_RATE" : null);

  await prisma.siteSetting.upsert({
    where: { id: "default" },
    update: {
      pricingMode: nextMode,
      fxBaseCurrency: "USD",
      fxRatePKR: nextRatePKR,
      fxRateINR: nextRateINR,
      fxRatePKRMicros: nextPkrMicros,
      fxRateINRMicros: nextInrMicros,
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
      fxRatePKRMicros: nextPkrMicros,
      fxRateINRMicros: nextInrMicros,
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
  rateInput: number | string,
  roundingMode: FxRoundingMode = "WHOLE_MAJOR",
  rateMicrosOverride?: number | bigint | null
): number {
  const safeBaseMinor = BigInt(Math.max(0, Math.round(baseUsdMinor)));
  if (safeBaseMinor === 0n) return 0;

  const rateMicros =
    rateMicrosOverride !== undefined &&
    rateMicrosOverride !== null &&
    BigInt(rateMicrosOverride) > 0n
      ? BigInt(rateMicrosOverride)
      : parseFxRateToMicros(rateInput);

  if (!rateMicros || rateMicros <= 0n) {
    throw new Error("FX_RATE_INVALID: Positive fixed-point exchange rate is required.");
  }

  const scaledMinorProduct = safeBaseMinor * rateMicros; // minor units * 1,000,000

  if (roundingMode === "EXACT_MINOR") {
    const exactMinor = (scaledMinorProduct + 500_000n) / 1_000_000n;
    return Number(exactMinor);
  }

  // WHOLE_MAJOR / NEAREST_UNIT: round to nearest whole currency unit (100 minor units)
  const majorUnits = (scaledMinorProduct + 50_000_000n) / 100_000_000n;
  return Number(majorUnits * 100n);
}

export function validateFxRateFreshness(
  fxConfig: FxPricingConfig,
  targetCurrency: "PKR" | "INR"
): {
  valid: boolean;
  rate: number | null;
  rateMicros: bigint | null;
  code?: string;
  error?: string;
} {
  const rawRate =
    targetCurrency === "PKR" ? fxConfig.fxRatePKR : fxConfig.fxRateINR;
  const storedMicros =
    targetCurrency === "PKR"
      ? fxConfig.fxRatePKRMicros
      : fxConfig.fxRateINRMicros;

  const rateMicros =
    typeof storedMicros === "number" && storedMicros > 0
      ? BigInt(storedMicros)
      : parseFxRateToMicros(rawRate);

  if (
    rawRate === null ||
    rawRate === undefined ||
    !Number.isFinite(rawRate) ||
    rawRate <= 0 ||
    !rateMicros ||
    rateMicros <= 0n
  ) {
    return {
      valid: false,
      rate: null,
      rateMicros: null,
      code: "FX_RATE_MISSING",
      error: `Admin-configured FX conversion rate for ${targetCurrency} is not configured or invalid.`,
    };
  }

  const provenance = fxConfig.fxProvider ? fxConfig.fxProvider.trim().toUpperCase() : "";
  if (
    !provenance ||
    !(ALLOWED_FX_PROVENANCE_PROVIDERS as readonly string[]).includes(provenance)
  ) {
    return {
      valid: false,
      rate: null,
      rateMicros: null,
      code: "FX_PROVENANCE_INVALID",
      error: `FX rate provenance "${fxConfig.fxProvider || "NONE"}" is missing or not a verified admin-configured rate source.`,
    };
  }

  if (!fxConfig.fxRatesUpdatedAt) {
    return {
      valid: false,
      rate: null,
      rateMicros: null,
      code: "FX_RATE_MISSING",
      error: `Admin-configured FX conversion rate for ${targetCurrency} has no timestamp and cannot be verified as fresh.`,
    };
  }

  const updatedMs = new Date(fxConfig.fxRatesUpdatedAt).getTime();
  if (!Number.isFinite(updatedMs)) {
    return {
      valid: false,
      rate: null,
      rateMicros: null,
      code: "FX_RATE_INVALID_TIMESTAMP",
      error: `Admin-configured FX conversion rate for ${targetCurrency} has an invalid timestamp.`,
    };
  }

  if (
    typeof fxConfig.fxMaxAgeMinutes !== "number" ||
    !Number.isFinite(fxConfig.fxMaxAgeMinutes) ||
    fxConfig.fxMaxAgeMinutes <= 0
  ) {
    return {
      valid: false,
      rate: null,
      rateMicros: null,
      code: "FX_INVALID_MAX_AGE",
      error: `FX max age window must be a positive number of minutes.`,
    };
  }

  const nowMs = Date.now();
  const ageMs = nowMs - updatedMs;

  // Reject timestamps in the future
  if (ageMs < 0) {
    return {
      valid: false,
      rate: null,
      rateMicros: null,
      code: "FX_RATE_FUTURE_TIMESTAMP",
      error: `Admin-configured FX conversion rate timestamp for ${targetCurrency} is in the future and cannot be trusted.`,
    };
  }

  const maxAgeMs = fxConfig.fxMaxAgeMinutes * 60 * 1000;
  if (ageMs > maxAgeMs) {
    return {
      valid: false,
      rate: null,
      rateMicros: null,
      code: "FX_RATE_STALE",
      error: `Admin-configured FX conversion rate for ${targetCurrency} is stale (older than ${fxConfig.fxMaxAgeMinutes} minutes).`,
    };
  }

  const normalizedRate = formatMicrosToRateNumber(rateMicros) ?? rawRate;
  return { valid: true, rate: normalizedRate, rateMicros };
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
      if (check.valid && check.rate && check.rateMicros) {
        const convertedMinor = applyFxRounding(
          basePriceMinor,
          check.rate,
          fxConfig.fxRoundingMode,
          check.rateMicros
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
          ruleApplied: `ADMIN_FX_PKR_RATE_${check.rate}`,
          source: "ADMIN_CONFIGURED_FX_PKR",
          formattedPrice: formatMoney({
            amountMinor: convertedMinor,
            currency: "PKR",
            showFree: convertedMinor <= 0,
          }),
          pricingMode: "AUTO_FX",
          fxRateUsed: check.rate,
          fxRateMicrosUsed: Number(check.rateMicros),
          fxProvider: fxConfig.fxProvider || "ADMIN_CONFIGURED_RATE",
          fxRatesUpdatedAt: updatedIso,
          fxQuoteSnapshot: JSON.stringify({
            mode: "AUTO_FX",
            conversionType: "ADMIN_CONFIGURED_FIXED_POINT_RATE",
            baseCurrency: "USD",
            basePriceMinor,
            targetCurrency: "PKR",
            convertedPriceMinor: convertedMinor,
            rate: check.rate,
            rateMicros: Number(check.rateMicros),
            provider: fxConfig.fxProvider || "ADMIN_CONFIGURED_RATE",
            updatedAt: updatedIso,
            roundingMode: fxConfig.fxRoundingMode,
          }),
          fxError: null,
        };
      } else {
        const errText = check.error || "FX rate unavailable for PKR";
        const errCode =
          check.code || (errText.includes("stale") ? "FX_RATE_STALE" : "FX_RATE_MISSING");
        if (params.strictFx) {
          throw new Error(`${errCode}: ${errText}`);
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
          fxRateMicrosUsed: null,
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
      if (check.valid && check.rate && check.rateMicros) {
        const convertedMinor = applyFxRounding(
          basePriceMinor,
          check.rate,
          fxConfig.fxRoundingMode,
          check.rateMicros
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
          ruleApplied: `ADMIN_FX_INR_RATE_${check.rate}`,
          source: "ADMIN_CONFIGURED_FX_INR",
          formattedPrice: formatMoney({
            amountMinor: convertedMinor,
            currency: "INR",
            showFree: convertedMinor <= 0,
          }),
          pricingMode: "AUTO_FX",
          fxRateUsed: check.rate,
          fxRateMicrosUsed: Number(check.rateMicros),
          fxProvider: fxConfig.fxProvider || "ADMIN_CONFIGURED_RATE",
          fxRatesUpdatedAt: updatedIso,
          fxQuoteSnapshot: JSON.stringify({
            mode: "AUTO_FX",
            conversionType: "ADMIN_CONFIGURED_FIXED_POINT_RATE",
            baseCurrency: "USD",
            basePriceMinor,
            targetCurrency: "INR",
            convertedPriceMinor: convertedMinor,
            rate: check.rate,
            rateMicros: Number(check.rateMicros),
            provider: fxConfig.fxProvider || "ADMIN_CONFIGURED_RATE",
            updatedAt: updatedIso,
            roundingMode: fxConfig.fxRoundingMode,
          }),
          fxError: null,
        };
      } else {
        const errText = check.error || "FX rate unavailable for INR";
        const errCode =
          check.code || (errText.includes("stale") ? "FX_RATE_STALE" : "FX_RATE_MISSING");
        if (params.strictFx) {
          throw new Error(`${errCode}: ${errText}`);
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
  if (region === "PK") {
    if (typeof params.pricePKRMinor === "number" && params.pricePKRMinor > 0) {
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

    if (basePriceMinor > 0 && baseCurrency === "USD") {
      const check = validateFxRateFreshness(fxConfig, "PKR");
      if (check.valid && check.rate && check.rateMicros) {
        const convertedMinor = applyFxRounding(
          basePriceMinor,
          check.rate,
          fxConfig.fxRoundingMode,
          check.rateMicros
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
          ruleApplied: `ADMIN_FX_PKR_RATE_${check.rate}`,
          source: "ADMIN_CONFIGURED_FX_PKR",
          formattedPrice: formatMoney({
            amountMinor: convertedMinor,
            currency: "PKR",
            showFree: convertedMinor <= 0,
          }),
          pricingMode: mode,
          fxRateUsed: check.rate,
          fxRateMicrosUsed: Number(check.rateMicros),
          fxProvider: fxConfig.fxProvider || "ADMIN_CONFIGURED_RATE",
          fxRatesUpdatedAt: updatedIso,
          fxQuoteSnapshot: JSON.stringify({
            mode,
            conversionType: "ADMIN_CONFIGURED_FIXED_POINT_RATE",
            baseCurrency: "USD",
            basePriceMinor,
            targetCurrency: "PKR",
            convertedPriceMinor: convertedMinor,
            rate: check.rate,
            rateMicros: Number(check.rateMicros),
            provider: fxConfig.fxProvider || "ADMIN_CONFIGURED_RATE",
            updatedAt: updatedIso,
            roundingMode: fxConfig.fxRoundingMode,
          }),
          fxError: null,
        };
      } else if (params.strictFx) {
        const errText = check.error || "Neither a manual PKR regional price nor a valid admin-configured PKR FX rate is available.";
        const errCode =
          check.code || (errText.includes("stale") ? "FX_RATE_STALE" : "FX_RATE_MISSING");
        throw new Error(`${errCode}: ${errText}`);
      }
    }
  }

  if (region === "IN") {
    if (typeof params.priceINRMinor === "number" && params.priceINRMinor > 0) {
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

    if (basePriceMinor > 0 && baseCurrency === "USD") {
      const check = validateFxRateFreshness(fxConfig, "INR");
      if (check.valid && check.rate && check.rateMicros) {
        const convertedMinor = applyFxRounding(
          basePriceMinor,
          check.rate,
          fxConfig.fxRoundingMode,
          check.rateMicros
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
          ruleApplied: `ADMIN_FX_INR_RATE_${check.rate}`,
          source: "ADMIN_CONFIGURED_FX_INR",
          formattedPrice: formatMoney({
            amountMinor: convertedMinor,
            currency: "INR",
            showFree: convertedMinor <= 0,
          }),
          pricingMode: mode,
          fxRateUsed: check.rate,
          fxRateMicrosUsed: Number(check.rateMicros),
          fxProvider: fxConfig.fxProvider || "ADMIN_CONFIGURED_RATE",
          fxRatesUpdatedAt: updatedIso,
          fxQuoteSnapshot: JSON.stringify({
            mode,
            conversionType: "ADMIN_CONFIGURED_FIXED_POINT_RATE",
            baseCurrency: "USD",
            basePriceMinor,
            targetCurrency: "INR",
            convertedPriceMinor: convertedMinor,
            rate: check.rate,
            rateMicros: Number(check.rateMicros),
            provider: fxConfig.fxProvider || "ADMIN_CONFIGURED_RATE",
            updatedAt: updatedIso,
            roundingMode: fxConfig.fxRoundingMode,
          }),
          fxError: null,
        };
      } else if (params.strictFx) {
        const errText = check.error || "Neither a manual INR regional price nor a valid admin-configured INR FX rate is available.";
        const errCode =
          check.code || (errText.includes("stale") ? "FX_RATE_STALE" : "FX_RATE_MISSING");
        throw new Error(`${errCode}: ${errText}`);
      }
    }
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

export const SUPPORTED_CHECKOUT_CURRENCIES: readonly SupportedCurrency[] = [
  "USD",
  "PKR",
  "INR",
] as const;

export function isValidCheckoutCurrency(input?: string | null): input is SupportedCurrency {
  if (!input || typeof input !== "string") return false;
  const upper = input.trim().toUpperCase();
  return upper === "USD" || upper === "PKR" || upper === "INR";
}

export function normalizeCheckoutCurrency(
  input?: string | null,
  fallback: SupportedCurrency = "USD"
): SupportedCurrency {
  if (isValidCheckoutCurrency(input)) {
    return input.trim().toUpperCase() as SupportedCurrency;
  }
  return fallback;
}

export function regionToDefaultCurrency(region?: string | null): SupportedCurrency {
  const norm = normalizePricingRegion(region);
  if (norm === "PK") return "PKR";
  if (norm === "IN") return "INR";
  return "USD";
}

export function currencyToPricingRegion(currency?: string | null): PricingRegion {
  if (!currency) return "GLOBAL";
  const upper = currency.trim().toUpperCase();
  if (upper === "PKR") return "PK";
  if (upper === "INR") return "IN";
  return "GLOBAL";
}

export interface CurrencyPriceOption {
  currency: SupportedCurrency;
  currencySymbol: string;
  amountMinor: number | null;
  priceMinor: number | null;
  formattedPrice: string | null;
  available: boolean;
  source: string;
  pricingMode: PricingMode;
  isRegionalOverride: boolean;
  fxRateUsed: number | null;
  fxError: string | null;
  errorCode: string | null;
}

export function resolveAllCurrencyPricesForItem(params: {
  basePriceMinor: number;
  baseCurrency?: string | null;
  pricePKRMinor?: number | null;
  priceINRMinor?: number | null;
  fxConfig?: FxPricingConfig;
}): Record<SupportedCurrency, CurrencyPriceOption> {
  const fxConfig = params.fxConfig || cachedFxPricingConfig;
  const baseMinor = Math.max(0, Math.round(params.basePriceMinor || 0));
  const mode: PricingMode = fxConfig.pricingMode === "AUTO_FX" ? "AUTO_FX" : "MANUAL";

  // 1. USD (Base)
  const usdOption: CurrencyPriceOption = {
    currency: "USD",
    currencySymbol: "$",
    amountMinor: baseMinor,
    priceMinor: baseMinor,
    formattedPrice: formatMoney({
      amountMinor: baseMinor,
      currency: "USD",
      showFree: baseMinor === 0,
    }),
    available: true,
    source: baseMinor === 0 ? "FREE" : "BASE_USD",
    pricingMode: mode,
    isRegionalOverride: false,
    fxRateUsed: null,
    fxError: null,
    errorCode: null,
  };

  // Helper to resolve PKR or INR
  const buildRegionalOption = (
    targetCurrency: "PKR" | "INR",
    targetRegion: "PK" | "IN"
  ): CurrencyPriceOption => {
    if (baseMinor === 0) {
      return {
        currency: targetCurrency,
        currencySymbol: getCurrencySymbol(targetCurrency),
        amountMinor: 0,
        priceMinor: 0,
        formattedPrice: "Free",
        available: true,
        source: "FREE",
        pricingMode: mode,
        isRegionalOverride: false,
        fxRateUsed: null,
        fxError: null,
        errorCode: null,
      };
    }

    try {
      const snap = resolveItemPriceForRegion({
        ...params,
        pricingRegion: targetRegion,
        fxConfig,
        strictFx: true,
      });
      if (snap.effectiveCurrency === targetCurrency) {
        return {
          currency: targetCurrency,
          currencySymbol: getCurrencySymbol(targetCurrency),
          amountMinor: snap.effectivePriceMinor,
          priceMinor: snap.effectivePriceMinor,
          formattedPrice: snap.formattedPrice,
          available: true,
          source: snap.source,
          pricingMode: snap.pricingMode,
          isRegionalOverride: snap.isRegionalOverride,
          fxRateUsed: snap.fxRateUsed ?? null,
          fxError: null,
          errorCode: null,
        };
      }
    } catch (err: any) {
      const msg = err?.message || `No valid ${targetCurrency} price or FX rate configured.`;
      const match = msg.match(/^(FX_[A-Z_]+):/);
      const code = match ? match[1] : "FX_RATE_MISSING";
      return {
        currency: targetCurrency,
        currencySymbol: getCurrencySymbol(targetCurrency),
        amountMinor: null,
        priceMinor: null,
        formattedPrice: null,
        available: false,
        source: "UNAVAILABLE",
        pricingMode: mode,
        isRegionalOverride: false,
        fxRateUsed: null,
        fxError: msg,
        errorCode: code,
      };
    }

    return {
      currency: targetCurrency,
      currencySymbol: getCurrencySymbol(targetCurrency),
      amountMinor: null,
      priceMinor: null,
      formattedPrice: null,
      available: false,
      source: "UNAVAILABLE",
      pricingMode: mode,
      isRegionalOverride: false,
      fxRateUsed: null,
      fxError: `No valid ${targetCurrency} price or FX rate configured.`,
      errorCode: "FX_RATE_MISSING",
    };
  };

  return {
    USD: usdOption,
    PKR: buildRegionalOption("PKR", "PK"),
    INR: buildRegionalOption("INR", "IN"),
  };
}

export async function resolveAuthoritativeItemPrice(params: {
  pricingRegion?: string | null;
  selectedCurrency?: string | null;
  basePriceMinor: number;
  baseCurrency?: string | null;
  pricePKRMinor?: number | null;
  priceINRMinor?: number | null;
  strictFx?: boolean;
}): Promise<RegionalPriceSnapshot> {
  const fxConfig = await getFxPricingConfig();
  const effectiveRegion = isValidCheckoutCurrency(params.selectedCurrency)
    ? currencyToPricingRegion(params.selectedCurrency)
    : params.pricingRegion;
  return resolveItemPriceForRegion({
    ...params,
    pricingRegion: effectiveRegion,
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

