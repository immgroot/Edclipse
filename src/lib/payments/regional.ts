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
  "OPEN_EXCHANGE_RATES",
  "OPEN_ER_API",
  "AUTO_PROVIDER",
  "MANUAL_OVERRIDE",
] as const;

export interface SettlementFxQuote {
  isCrossCurrency: boolean;
  baseAmountMinor: number;
  baseCurrency: string;
  formattedBaseAmount: string;
  baseFormatted: string;
  settlementAmountMinor: number;
  settlementCurrency: "USD" | "PKR" | "INR" | "XTR";
  formattedSettlementAmount: string;
  settlementFormatted: string;
  fxRate: number;
  fxRateMicros: number;
  fxRateSource: string;
  fxRoundingMode: FxRoundingMode;
  quoteExpiresAt: string;
}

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
  fxAutoProviderEnabled?: boolean;
  fxAutoProviderUrl?: string | null;
  fxManualOverridePKR?: boolean;
  fxManualOverrideINR?: boolean;
  fxQuoteDurationMinutes?: number;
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
  fxAutoProviderEnabled: false,
  fxAutoProviderUrl: "https://open.er-api.com/v6/latest/USD",
  fxManualOverridePKR: false,
  fxManualOverrideINR: false,
  fxQuoteDurationMinutes: 60,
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

export async function recordFxRateHistory(params: {
  baseCurrency?: string;
  targetCurrency: "PKR" | "INR";
  rate: number;
  rateMicros: number;
  source: string;
  adminId?: string | null;
  reason?: string | null;
  tx?: any;
}): Promise<void> {
  const client = params.tx || prisma;
  try {
    await client.fxRateHistory.create({
      data: {
        baseCurrency: params.baseCurrency || "USD",
        targetCurrency: params.targetCurrency,
        rate: params.rate,
        rateMicros: params.rateMicros,
        source: params.source,
        adminId: params.adminId || null,
        reason: params.reason || null,
      },
    });
  } catch (err) {
    console.error("[FxRateHistory] Error recording rate history:", err);
  }
}

export async function fetchRatesFromAutoProvider(
  providerUrl = "https://open.er-api.com/v6/latest/USD"
): Promise<{
  success: boolean;
  pkrRate?: number;
  inrRate?: number;
  pkrMicros?: number;
  inrMicros?: number;
  provider: string;
  updatedAt: Date;
  error?: string;
}> {
  try {
    const res = await fetch(providerUrl, {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) {
      return {
        success: false,
        provider: "OPEN_ER_API",
        updatedAt: new Date(),
        error: `Auto provider returned HTTP ${res.status}: ${res.statusText}`,
      };
    }
    const data = await res.json();
    if (!data || data.result !== "success" || !data.rates) {
      return {
        success: false,
        provider: "OPEN_ER_API",
        updatedAt: new Date(),
        error: data?.error_type || "Invalid response format from auto provider",
      };
    }
    const rawPkr = Number(data.rates.PKR);
    const rawInr = Number(data.rates.INR);
    if (!Number.isFinite(rawPkr) || rawPkr <= 0 || !Number.isFinite(rawInr) || rawInr <= 0) {
      return {
        success: false,
        provider: "OPEN_ER_API",
        updatedAt: new Date(),
        error: "Rates for PKR and INR must be positive numbers in provider response",
      };
    }
    const pkrMicrosParsed = parseFxRateToMicros(rawPkr);
    const inrMicrosParsed = parseFxRateToMicros(rawInr);
    if (!pkrMicrosParsed || !inrMicrosParsed) {
      return {
        success: false,
        provider: "OPEN_ER_API",
        updatedAt: new Date(),
        error: "Failed to parse provider rates to fixed-point micros",
      };
    }
    const pkrMicros = Number(pkrMicrosParsed);
    const inrMicros = Number(inrMicrosParsed);
    return {
      success: true,
      pkrRate: formatMicrosToRateNumber(pkrMicros) ?? rawPkr,
      inrRate: formatMicrosToRateNumber(inrMicros) ?? rawInr,
      pkrMicros,
      inrMicros,
      provider: "OPEN_ER_API",
      updatedAt: data.time_last_update_utc ? new Date(data.time_last_update_utc) : new Date(),
    };
  } catch (err: any) {
    return {
      success: false,
      provider: "OPEN_ER_API",
      updatedAt: new Date(),
      error: err?.message || "Failed to fetch from FX rate auto provider",
    };
  }
}

export async function getFxPricingConfig(preloadedSetting?: any): Promise<FxPricingConfig> {
  try {
    const setting =
      preloadedSetting !== undefined
        ? preloadedSetting
        : await prisma.siteSetting.findUnique({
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
      fxAutoProviderEnabled: Boolean(setting.fxAutoProviderEnabled),
      fxAutoProviderUrl:
        setting.fxAutoProviderUrl || "https://open.er-api.com/v6/latest/USD",
      fxManualOverridePKR: Boolean(setting.fxManualOverridePKR),
      fxManualOverrideINR: Boolean(setting.fxManualOverrideINR),
      fxQuoteDurationMinutes:
        typeof setting.fxQuoteDurationMinutes === "number" &&
        setting.fxQuoteDurationMinutes > 0
          ? setting.fxQuoteDurationMinutes
          : 60,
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
    fxAutoProviderEnabled: boolean;
    fxAutoProviderUrl: string | null;
    fxManualOverridePKR: boolean;
    fxManualOverrideINR: boolean;
    fxQuoteDurationMinutes: number;
    adminId: string | null;
    reason: string | null;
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
  let pkrChanged = false;
  if (updates.fxRatePKR !== undefined) {
    const parsed = parseFxRateToMicros(updates.fxRatePKR);
    nextPkrMicros = parsed ? Number(parsed) : null;
    pkrChanged = true;
  }
  const nextRatePKR = formatMicrosToRateNumber(nextPkrMicros);

  let nextInrMicros = existing.fxRateINRMicros ?? null;
  let inrChanged = false;
  if (updates.fxRateINR !== undefined) {
    const parsed = parseFxRateToMicros(updates.fxRateINR);
    nextInrMicros = parsed ? Number(parsed) : null;
    inrChanged = true;
  }
  const nextRateINR = formatMicrosToRateNumber(nextInrMicros);

  const ratesChanged = pkrChanged || inrChanged;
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

  const nextAutoProviderEnabled =
    updates.fxAutoProviderEnabled !== undefined
      ? Boolean(updates.fxAutoProviderEnabled)
      : existing.fxAutoProviderEnabled ?? false;

  const nextAutoProviderUrl =
    updates.fxAutoProviderUrl !== undefined
      ? updates.fxAutoProviderUrl
      : existing.fxAutoProviderUrl ?? "https://open.er-api.com/v6/latest/USD";

  const nextManualOverridePKR =
    updates.fxManualOverridePKR !== undefined
      ? Boolean(updates.fxManualOverridePKR)
      : existing.fxManualOverridePKR ?? false;

  const nextManualOverrideINR =
    updates.fxManualOverrideINR !== undefined
      ? Boolean(updates.fxManualOverrideINR)
      : existing.fxManualOverrideINR ?? false;

  const nextQuoteDuration =
    updates.fxQuoteDurationMinutes !== undefined &&
    Number(updates.fxQuoteDurationMinutes) > 0
      ? Math.round(Number(updates.fxQuoteDurationMinutes))
      : existing.fxQuoteDurationMinutes ?? 60;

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
      fxAutoProviderEnabled: nextAutoProviderEnabled,
      fxAutoProviderUrl: nextAutoProviderUrl,
      fxManualOverridePKR: nextManualOverridePKR,
      fxManualOverrideINR: nextManualOverrideINR,
      fxQuoteDurationMinutes: nextQuoteDuration,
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
      fxAutoProviderEnabled: nextAutoProviderEnabled,
      fxAutoProviderUrl: nextAutoProviderUrl,
      fxManualOverridePKR: nextManualOverridePKR,
      fxManualOverrideINR: nextManualOverrideINR,
      fxQuoteDurationMinutes: nextQuoteDuration,
    },
  });

  // Audit rate changes to FxRateHistory
  if (pkrChanged && nextRatePKR !== null && nextPkrMicros !== null) {
    await recordFxRateHistory({
      baseCurrency: "USD",
      targetCurrency: "PKR",
      rate: nextRatePKR,
      rateMicros: nextPkrMicros,
      source: nextProvider || "ADMIN_CONFIGURED_RATE",
      adminId: updates.adminId || null,
      reason: updates.reason || "Exchange rate updated via admin controls",
    });
  }

  if (inrChanged && nextRateINR !== null && nextInrMicros !== null) {
    await recordFxRateHistory({
      baseCurrency: "USD",
      targetCurrency: "INR",
      rate: nextRateINR,
      rateMicros: nextInrMicros,
      source: nextProvider || "ADMIN_CONFIGURED_RATE",
      adminId: updates.adminId || null,
      reason: updates.reason || "Exchange rate updated via admin controls",
    });
  }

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

  const rawProvenance = fxConfig.fxProvider ? fxConfig.fxProvider.trim().toUpperCase() : "";
  const provenance = rawProvenance || "ADMIN_CONFIGURED_RATE";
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

  // 1. Manual regional price overrides take absolute precedence in catalog displays
  if (region === "PK" && typeof params.pricePKRMinor === "number" && params.pricePKRMinor > 0) {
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

  if (region === "IN" && typeof params.priceINRMinor === "number" && params.priceINRMinor > 0) {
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

  // 2. PK with no manual override: use admin-configured FX rate if available
  if (region === "PK" && basePriceMinor > 0 && baseCurrency === "USD") {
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
    } else {
      const errText =
        check.error || "Neither a manual PKR regional price nor a valid admin-configured PKR FX rate is available.";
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
        pricingMode: mode,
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

  // 3. IN with no manual override:
  // If mode === "AUTO_FX", calculate via INR FX rate
  // If mode === "MANUAL", do NOT invent INR price; fail closed to USD base price
  if (region === "IN" && basePriceMinor > 0 && baseCurrency === "USD") {
    if (mode === "AUTO_FX" || params.strictFx) {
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
          pricingMode: mode,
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
  }

  // 4. Fallback to global USD base price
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
  // In Payments 5.3.2, regional catalog pricing is strictly bound to account pricingRegion.
  // Client selectedCurrency does NOT alter catalog pricing region.
  const authoritativeRegion = normalizePricingRegion(params.pricingRegion);
  return resolveItemPriceForRegion({
    ...params,
    pricingRegion: authoritativeRegion,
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

export interface ComputeCrossCurrencyQuoteParams {
  baseAmountMinor: number;
  baseCurrency: string;
  settlementCurrency: string;
  fxConfig?: Partial<FxPricingConfig> | FxPricingConfig;
  quoteDurationMinutes?: number;
  strictFx?: boolean;
}

export function computeCrossCurrencyQuote(params: ComputeCrossCurrencyQuoteParams): {
  valid: boolean;
  quote: SettlementFxQuote | null;
  code?: string;
  error?: string;
} {
  const baseCurrency = (params.baseCurrency || "USD").trim().toUpperCase();
  const settlementCurrency = (params.settlementCurrency || "USD").trim().toUpperCase();
  const baseAmountMinor = Math.max(0, Math.round(params.baseAmountMinor || 0));
  const rawFxConfig = params.fxConfig || cachedFxPricingConfig;
  const fxConfig: FxPricingConfig = {
    ...cachedFxPricingConfig,
    ...rawFxConfig,
  };
  const quoteDurationMinutes =
    typeof fxConfig.fxQuoteDurationMinutes === "number" && fxConfig.fxQuoteDurationMinutes > 0
      ? fxConfig.fxQuoteDurationMinutes
      : params.quoteDurationMinutes ?? 60;
  const quoteExpiresAt = new Date(Date.now() + quoteDurationMinutes * 60 * 1000).toISOString();
  const roundingMode: FxRoundingMode = fxConfig.fxRoundingMode || "WHOLE_MAJOR";

  // Validate supported currencies
  const supported = ["USD", "PKR", "INR"];
  if (!supported.includes(baseCurrency)) {
    return {
      valid: false,
      quote: null,
      code: "UNSUPPORTED_BASE_CURRENCY",
      error: `Unsupported base currency "${baseCurrency}". Orders must be priced in USD, PKR, or INR.`,
    };
  }
  if (!supported.includes(settlementCurrency)) {
    return {
      valid: false,
      quote: null,
      code: "UNSUPPORTED_SETTLEMENT_CURRENCY",
      error: `Unsupported settlement currency "${settlementCurrency}". Supported settlement currencies are USD, PKR, and INR.`,
    };
  }

  // 1. Same Currency (USD -> USD, PKR -> PKR, INR -> INR)
  if (baseCurrency === settlementCurrency) {
    const formatted = formatMoney({ amountMinor: baseAmountMinor, currency: baseCurrency });
    return {
      valid: true,
      quote: {
        isCrossCurrency: false,
        baseAmountMinor,
        baseCurrency,
        formattedBaseAmount: formatted,
        baseFormatted: formatted,
        settlementAmountMinor: baseAmountMinor,
        settlementCurrency: settlementCurrency as any,
        formattedSettlementAmount: formatted,
        settlementFormatted: formatted,
        fxRate: 1,
        fxRateMicros: 1_000_000,
        fxRateSource: "SAME_CURRENCY",
        fxRoundingMode: "EXACT_MINOR",
        quoteExpiresAt,
      },
    };
  }

  // Zero base amount handling
  if (baseAmountMinor === 0) {
    const baseFmt = formatMoney({ amountMinor: 0, currency: baseCurrency, showFree: true });
    const settleFmt = formatMoney({ amountMinor: 0, currency: settlementCurrency, showFree: true });
    return {
      valid: true,
      quote: {
        isCrossCurrency: true,
        baseAmountMinor: 0,
        baseCurrency,
        formattedBaseAmount: baseFmt,
        baseFormatted: baseFmt,
        settlementAmountMinor: 0,
        settlementCurrency: settlementCurrency as any,
        formattedSettlementAmount: settleFmt,
        settlementFormatted: settleFmt,
        fxRate: 1,
        fxRateMicros: 1_000_000,
        fxRateSource: "FREE_ORDER",
        fxRoundingMode: "EXACT_MINOR",
        quoteExpiresAt,
      },
    };
  }

  // 2. Direct USD -> PKR
  if (baseCurrency === "USD" && settlementCurrency === "PKR") {
    const check = validateFxRateFreshness(fxConfig, "PKR");
    if (!check.valid || !check.rate || !check.rateMicros) {
      return {
        valid: false,
        quote: null,
        code: check.code || "FX_RATE_MISSING",
        error: check.error || "Valid configured USD/PKR exchange rate is required for cross-currency settlement.",
      };
    }
    const rateNumber = check.rate;
    const rateMicros = Number(check.rateMicros);
    const convertedMinor = applyFxRounding(baseAmountMinor, rateNumber, roundingMode, check.rateMicros);
    if (convertedMinor <= 0) {
      return {
        valid: false,
        quote: null,
        code: "FX_CONVERSION_ZERO",
        error: "Converted PKR settlement amount must be positive.",
      };
    }
    const baseFmt = formatMoney({ amountMinor: baseAmountMinor, currency: "USD" });
    const settleFmt = formatMoney({ amountMinor: convertedMinor, currency: "PKR" });
    return {
      valid: true,
      quote: {
        isCrossCurrency: true,
        baseAmountMinor,
        baseCurrency: "USD",
        formattedBaseAmount: baseFmt,
        baseFormatted: baseFmt,
        settlementAmountMinor: convertedMinor,
        settlementCurrency: "PKR",
        formattedSettlementAmount: settleFmt,
        settlementFormatted: settleFmt,
        fxRate: rateNumber,
        fxRateMicros: rateMicros,
        fxRateSource: fxConfig.fxProvider || "ADMIN_CONFIGURED_RATE",
        fxRoundingMode: roundingMode,
        quoteExpiresAt,
      },
    };
  }

  // 3. Direct USD -> INR
  if (baseCurrency === "USD" && settlementCurrency === "INR") {
    const check = validateFxRateFreshness(fxConfig, "INR");
    if (!check.valid || !check.rate || !check.rateMicros) {
      return {
        valid: false,
        quote: null,
        code: check.code || "FX_RATE_MISSING",
        error: check.error || "Valid configured USD/INR exchange rate is required for cross-currency settlement.",
      };
    }
    const rateNumber = check.rate;
    const rateMicros = Number(check.rateMicros);
    const convertedMinor = applyFxRounding(baseAmountMinor, rateNumber, roundingMode, check.rateMicros);
    if (convertedMinor <= 0) {
      return {
        valid: false,
        quote: null,
        code: "FX_CONVERSION_ZERO",
        error: "Converted INR settlement amount must be positive.",
      };
    }
    const baseFmt = formatMoney({ amountMinor: baseAmountMinor, currency: "USD" });
    const settleFmt = formatMoney({ amountMinor: convertedMinor, currency: "INR" });
    return {
      valid: true,
      quote: {
        isCrossCurrency: true,
        baseAmountMinor,
        baseCurrency: "USD",
        formattedBaseAmount: baseFmt,
        baseFormatted: baseFmt,
        settlementAmountMinor: convertedMinor,
        settlementCurrency: "INR",
        formattedSettlementAmount: settleFmt,
        settlementFormatted: settleFmt,
        fxRate: rateNumber,
        fxRateMicros: rateMicros,
        fxRateSource: fxConfig.fxProvider || "ADMIN_CONFIGURED_RATE",
        fxRoundingMode: roundingMode,
        quoteExpiresAt,
      },
    };
  }

  // 4. Inverse PKR -> USD
  if (baseCurrency === "PKR" && settlementCurrency === "USD") {
    const check = validateFxRateFreshness(fxConfig, "PKR");
    if (!check.valid || !check.rate || !check.rateMicros) {
      return {
        valid: false,
        quote: null,
        code: check.code || "FX_RATE_MISSING",
        error: check.error || "Valid configured USD/PKR exchange rate is required for cross-currency settlement.",
      };
    }
    const pkrMicros = BigInt(check.rateMicros);
    const settlementMinor = Number((BigInt(baseAmountMinor) * 1_000_000n + pkrMicros / 2n) / pkrMicros);
    if (settlementMinor <= 0) {
      return {
        valid: false,
        quote: null,
        code: "FX_CONVERSION_ZERO",
        error: "Converted USD settlement amount must be positive.",
      };
    }
    const effectiveRateMicros = Number((1_000_000n * 1_000_000n + pkrMicros / 2n) / pkrMicros);
    const effectiveRate = formatMicrosToRateNumber(effectiveRateMicros) ?? (1 / check.rate);
    const baseFmt = formatMoney({ amountMinor: baseAmountMinor, currency: "PKR" });
    const settleFmt = formatMoney({ amountMinor: settlementMinor, currency: "USD" });
    return {
      valid: true,
      quote: {
        isCrossCurrency: true,
        baseAmountMinor,
        baseCurrency: "PKR",
        formattedBaseAmount: baseFmt,
        baseFormatted: baseFmt,
        settlementAmountMinor: settlementMinor,
        settlementCurrency: "USD",
        formattedSettlementAmount: settleFmt,
        settlementFormatted: settleFmt,
        fxRate: effectiveRate,
        fxRateMicros: effectiveRateMicros,
        fxRateSource: `INVERSE_${fxConfig.fxProvider || "ADMIN_CONFIGURED_RATE"}`,
        fxRoundingMode: "EXACT_MINOR",
        quoteExpiresAt,
      },
    };
  }

  // 5. Inverse INR -> USD
  if (baseCurrency === "INR" && settlementCurrency === "USD") {
    const check = validateFxRateFreshness(fxConfig, "INR");
    if (!check.valid || !check.rate || !check.rateMicros) {
      return {
        valid: false,
        quote: null,
        code: check.code || "FX_RATE_MISSING",
        error: check.error || "Valid configured USD/INR exchange rate is required for cross-currency settlement.",
      };
    }
    const inrMicros = BigInt(check.rateMicros);
    const settlementMinor = Number((BigInt(baseAmountMinor) * 1_000_000n + inrMicros / 2n) / inrMicros);
    if (settlementMinor <= 0) {
      return {
        valid: false,
        quote: null,
        code: "FX_CONVERSION_ZERO",
        error: "Converted USD settlement amount must be positive.",
      };
    }
    const effectiveRateMicros = Number((1_000_000n * 1_000_000n + inrMicros / 2n) / inrMicros);
    const effectiveRate = formatMicrosToRateNumber(effectiveRateMicros) ?? (1 / check.rate);
    const baseFmt = formatMoney({ amountMinor: baseAmountMinor, currency: "INR" });
    const settleFmt = formatMoney({ amountMinor: settlementMinor, currency: "USD" });
    return {
      valid: true,
      quote: {
        isCrossCurrency: true,
        baseAmountMinor,
        baseCurrency: "INR",
        formattedBaseAmount: baseFmt,
        baseFormatted: baseFmt,
        settlementAmountMinor: settlementMinor,
        settlementCurrency: "USD",
        formattedSettlementAmount: settleFmt,
        settlementFormatted: settleFmt,
        fxRate: effectiveRate,
        fxRateMicros: effectiveRateMicros,
        fxRateSource: `INVERSE_${fxConfig.fxProvider || "ADMIN_CONFIGURED_RATE"}`,
        fxRoundingMode: "EXACT_MINOR",
        quoteExpiresAt,
      },
    };
  }

  // 6. Cross PKR -> INR (via USD reference)
  if (baseCurrency === "PKR" && settlementCurrency === "INR") {
    const pkrCheck = validateFxRateFreshness(fxConfig, "PKR");
    if (!pkrCheck.valid || !pkrCheck.rate || !pkrCheck.rateMicros) {
      return {
        valid: false,
        quote: null,
        code: pkrCheck.code || "FX_RATE_MISSING",
        error: pkrCheck.error || "Valid configured USD/PKR exchange rate is required for cross-currency settlement.",
      };
    }
    const inrCheck = validateFxRateFreshness(fxConfig, "INR");
    if (!inrCheck.valid || !inrCheck.rate || !inrCheck.rateMicros) {
      return {
        valid: false,
        quote: null,
        code: inrCheck.code || "FX_RATE_MISSING",
        error: inrCheck.error || "Valid configured USD/INR exchange rate is required for cross-currency settlement.",
      };
    }
    const pkrMicros = BigInt(pkrCheck.rateMicros);
    const inrMicros = BigInt(inrCheck.rateMicros);
    let settlementMinor: number;
    if (roundingMode === "EXACT_MINOR") {
      settlementMinor = Number((BigInt(baseAmountMinor) * inrMicros + pkrMicros / 2n) / pkrMicros);
    } else {
      const majorUnits = (BigInt(baseAmountMinor) * inrMicros + pkrMicros * 50n) / (pkrMicros * 100n);
      settlementMinor = Number(majorUnits * 100n);
    }
    if (settlementMinor <= 0) {
      return {
        valid: false,
        quote: null,
        code: "FX_CONVERSION_ZERO",
        error: "Converted INR settlement amount must be positive.",
      };
    }
    const effectiveRateMicros = Number((inrMicros * 1_000_000n + pkrMicros / 2n) / pkrMicros);
    const effectiveRate = formatMicrosToRateNumber(effectiveRateMicros) ?? (inrCheck.rate / pkrCheck.rate);
    const baseFmt = formatMoney({ amountMinor: baseAmountMinor, currency: "PKR" });
    const settleFmt = formatMoney({ amountMinor: settlementMinor, currency: "INR" });
    return {
      valid: true,
      quote: {
        isCrossCurrency: true,
        baseAmountMinor,
        baseCurrency: "PKR",
        formattedBaseAmount: baseFmt,
        baseFormatted: baseFmt,
        settlementAmountMinor: settlementMinor,
        settlementCurrency: "INR",
        formattedSettlementAmount: settleFmt,
        settlementFormatted: settleFmt,
        fxRate: effectiveRate,
        fxRateMicros: effectiveRateMicros,
        fxRateSource: "CROSS_USD_REFERENCE",
        fxRoundingMode: roundingMode,
        quoteExpiresAt,
      },
    };
  }

  // 7. Cross INR -> PKR (via USD reference)
  if (baseCurrency === "INR" && settlementCurrency === "PKR") {
    const inrCheck = validateFxRateFreshness(fxConfig, "INR");
    if (!inrCheck.valid || !inrCheck.rate || !inrCheck.rateMicros) {
      return {
        valid: false,
        quote: null,
        code: inrCheck.code || "FX_RATE_MISSING",
        error: inrCheck.error || "Valid configured USD/INR exchange rate is required for cross-currency settlement.",
      };
    }
    const pkrCheck = validateFxRateFreshness(fxConfig, "PKR");
    if (!pkrCheck.valid || !pkrCheck.rate || !pkrCheck.rateMicros) {
      return {
        valid: false,
        quote: null,
        code: pkrCheck.code || "FX_RATE_MISSING",
        error: pkrCheck.error || "Valid configured USD/PKR exchange rate is required for cross-currency settlement.",
      };
    }
    const inrMicros = BigInt(inrCheck.rateMicros);
    const pkrMicros = BigInt(pkrCheck.rateMicros);
    let settlementMinor: number;
    if (roundingMode === "EXACT_MINOR") {
      settlementMinor = Number((BigInt(baseAmountMinor) * pkrMicros + inrMicros / 2n) / inrMicros);
    } else {
      const majorUnits = (BigInt(baseAmountMinor) * pkrMicros + inrMicros * 50n) / (inrMicros * 100n);
      settlementMinor = Number(majorUnits * 100n);
    }
    if (settlementMinor <= 0) {
      return {
        valid: false,
        quote: null,
        code: "FX_CONVERSION_ZERO",
        error: "Converted PKR settlement amount must be positive.",
      };
    }
    const effectiveRateMicros = Number((pkrMicros * 1_000_000n + inrMicros / 2n) / inrMicros);
    const effectiveRate = formatMicrosToRateNumber(effectiveRateMicros) ?? (pkrCheck.rate / inrCheck.rate);
    const baseFmt = formatMoney({ amountMinor: baseAmountMinor, currency: "INR" });
    const settleFmt = formatMoney({ amountMinor: settlementMinor, currency: "PKR" });
    return {
      valid: true,
      quote: {
        isCrossCurrency: true,
        baseAmountMinor,
        baseCurrency: "INR",
        formattedBaseAmount: baseFmt,
        baseFormatted: baseFmt,
        settlementAmountMinor: settlementMinor,
        settlementCurrency: "PKR",
        formattedSettlementAmount: settleFmt,
        settlementFormatted: settleFmt,
        fxRate: effectiveRate,
        fxRateMicros: effectiveRateMicros,
        fxRateSource: "CROSS_USD_REFERENCE",
        fxRoundingMode: roundingMode,
        quoteExpiresAt,
      },
    };
  }

  return {
    valid: false,
    quote: null,
    code: "UNSUPPORTED_CURRENCY_PAIR",
    error: `Unsupported currency pair from ${baseCurrency} to ${settlementCurrency}.`,
  };
}

