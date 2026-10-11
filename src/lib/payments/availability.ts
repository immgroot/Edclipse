import { prisma } from "@/lib/db";
import { createAuditLog } from "@/lib/auth-server";
import {
  BankAccountRecord,
  getBankTransferConfig,
  getEligibleBankAccountsForCurrency,
} from "./bank-config";
import {
  FxPricingConfig,
  FxRoundingMode,
  ALLOWED_FX_PROVENANCE_PROVIDERS,
  applyFxRounding,
  formatMicrosToRateNumber,
  formatMoney,
  getFxPricingConfig,
  validateFxRateFreshness,
} from "./regional";
import {
  getSafepayConfig,
  isSafepayConfigured,
  isSafepayOperational,
} from "./safepay-config";
import {
  getNowPaymentsConfig,
  isNowPaymentsConfigured,
  isNowPaymentsOperational,
} from "./nowpayments-config";
import { isTelegramStarsOperational } from "./telegram-stars-config";

/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.3 — PAYMENT METHOD AVAILABILITY & SETTLEMENT ENGINE
 * ============================================================================
 *
 * Implements:
 * 1. Five admin-controlled presentation statuses per method+currency scope:
 *    AVAILABLE, COMING_SOON, UNDER_MAINTENANCE, CURRENTLY_UNAVAILABLE, HIDDEN.
 * 2. Hard backend readiness checks ("AVAILABLE is a request"):
 *    No method or receiving account can accept orders unless verified operational
 *    configuration exists.
 * 3. Scheduled maintenance windows with timezone metadata and safe handling of
 *    in-flight pending transactions.
 * 4. Multi-currency settlement FX quotes (USD base -> PKR / INR local settlement)
 *    with deterministic BigInt fixed-point arithmetic and quote expiration.
 */

export type PaymentPresentationStatus =
  | "AVAILABLE"
  | "COMING_SOON"
  | "UNDER_MAINTENANCE"
  | "CURRENTLY_UNAVAILABLE"
  | "HIDDEN";

export const VALID_PRESENTATION_STATUSES: readonly PaymentPresentationStatus[] = [
  "AVAILABLE",
  "COMING_SOON",
  "UNDER_MAINTENANCE",
  "CURRENTLY_UNAVAILABLE",
  "HIDDEN",
] as const;

export type PaymentMethodCategory =
  | "WALLET"
  | "ONLINE_GATEWAY"
  | "MANUAL_TRANSFER"
  | "TELEGRAM_STARS"
  | "FALLBACK";

export type CatalogMethodKey =
  | "WALLET_USD"
  | "WALLET_PKR"
  | "WALLET_INR"
  | "CARD_SAFEPAY"
  | "CRYPTO_NOWPAYMENTS"
  | "BANK_TRANSFER_USD"
  | "BANK_TRANSFER_PKR"
  | "JAZZCASH_PKR"
  | "EASYPAISA_PKR"
  | "SADAPAY_PKR"
  | "BANK_TRANSFER_INR"
  | "TELEGRAM_STARS_XTR"
  | "DISCORD_TICKET";

export type PaymentMethodKey = CatalogMethodKey;

export const VALID_BANK_TRANSFER_SUB_METHODS: readonly CatalogMethodKey[] = [
  "BANK_TRANSFER_USD",
  "BANK_TRANSFER_PKR",
  "JAZZCASH_PKR",
  "EASYPAISA_PKR",
  "SADAPAY_PKR",
  "BANK_TRANSFER_INR",
] as const;

export function isValidBankTransferSubMethod(value: unknown): value is CatalogMethodKey {
  return (
    typeof value === "string" &&
    (VALID_BANK_TRANSFER_SUB_METHODS as readonly string[]).includes(value)
  );
}

export interface TelegramStarsPriceConfig {
  pricingConfigured: boolean;
  centsPerStar: number | null;
  productStarsPrices?: Record<string, number>;
}

export interface CatalogMethodDefinition {
  methodKey: CatalogMethodKey;
  method: "WALLET" | "CARD" | "CRYPTO" | "BANK_TRANSFER" | "TELEGRAM_STARS" | "DISCORD_TICKET";
  subMethod: string | null;
  currency: "USD" | "PKR" | "INR" | "XTR" | "MULTI";
  displayName: string;
  shortLabel: string;
  category: PaymentMethodCategory;
  defaultAdminStatus: PaymentPresentationStatus;
  defaultPublicMessage: string;
  description: string;
  displayOrder: number;
}

export const PAYMENT_METHOD_CATALOG: readonly CatalogMethodDefinition[] = [
  {
    methodKey: "WALLET_USD",
    method: "WALLET",
    subMethod: "WALLET_USD",
    currency: "USD",
    displayName: "Edclipse Wallet",
    shortLabel: "Wallet Balance",
    category: "WALLET",
    defaultAdminStatus: "AVAILABLE",
    defaultPublicMessage: "Pay instantly using your pre-funded USD Edclipse Wallet balance.",
    description: "Instant internal USD wallet ledger balance for memberships and courses.",
    displayOrder: 10,
  },
  {
    methodKey: "WALLET_PKR",
    method: "WALLET",
    subMethod: "WALLET_PKR",
    currency: "PKR",
    displayName: "Edclipse Wallet",
    shortLabel: "Wallet Balance",
    category: "WALLET",
    defaultAdminStatus: "AVAILABLE",
    defaultPublicMessage: "Pay instantly using your pre-funded PKR Edclipse Wallet balance.",
    description: "Instant internal PKR wallet ledger balance for memberships and courses.",
    displayOrder: 11,
  },
  {
    methodKey: "WALLET_INR",
    method: "WALLET",
    subMethod: "WALLET_INR",
    currency: "INR",
    displayName: "Edclipse Wallet",
    shortLabel: "Wallet Balance",
    category: "WALLET",
    defaultAdminStatus: "AVAILABLE",
    defaultPublicMessage: "Pay instantly using your pre-funded INR Edclipse Wallet balance.",
    description: "Instant internal INR wallet ledger balance for memberships and courses.",
    displayOrder: 12,
  },
  {
    methodKey: "CARD_SAFEPAY",
    method: "CARD",
    subMethod: "CARD_SAFEPAY",
    currency: "MULTI",
    displayName: "Credit / Debit Card (Safepay)",
    shortLabel: "Card (Visa / Mastercard)",
    category: "ONLINE_GATEWAY",
    defaultAdminStatus: "AVAILABLE",
    defaultPublicMessage: "Card checkout via Safepay is currently unavailable.",
    description: "Automated Visa / Mastercard payment gateway with webhook verification.",
    displayOrder: 20,
  },
  {
    methodKey: "CRYPTO_NOWPAYMENTS",
    method: "CRYPTO",
    subMethod: "CRYPTO_NOWPAYMENTS",
    currency: "USD",
    displayName: "Cryptocurrency (NOWPayments)",
    shortLabel: "Crypto (USDT / BTC / ETH)",
    category: "ONLINE_GATEWAY",
    defaultAdminStatus: "AVAILABLE",
    defaultPublicMessage: "Cryptocurrency checkout via NOWPayments is currently unavailable.",
    description: "Automated crypto invoice gateway with HMAC-SHA512 IPN verification.",
    displayOrder: 30,
  },
  {
    methodKey: "BANK_TRANSFER_PKR",
    method: "BANK_TRANSFER",
    subMethod: "BANK_TRANSFER_PKR",
    currency: "PKR",
    displayName: "PKR Bank Transfer (IBAN / Raast)",
    shortLabel: "PKR Bank / Raast",
    category: "MANUAL_TRANSFER",
    defaultAdminStatus: "AVAILABLE",
    defaultPublicMessage: "PKR Bank Transfer / Raast is currently unavailable.",
    description: "Direct Pakistani bank transfer via IBAN, Account Number, or Raast ID.",
    displayOrder: 40,
  },
  {
    methodKey: "JAZZCASH_PKR",
    method: "BANK_TRANSFER",
    subMethod: "JAZZCASH_PKR",
    currency: "PKR",
    displayName: "JazzCash (PKR)",
    shortLabel: "JazzCash",
    category: "MANUAL_TRANSFER",
    defaultAdminStatus: "AVAILABLE",
    defaultPublicMessage: "JazzCash mobile wallet / Raast transfer is coming soon.",
    description: "Pakistan JazzCash mobile account or Raast transfer in PKR.",
    displayOrder: 50,
  },
  {
    methodKey: "EASYPAISA_PKR",
    method: "BANK_TRANSFER",
    subMethod: "EASYPAISA_PKR",
    currency: "PKR",
    displayName: "Easypaisa (PKR)",
    shortLabel: "Easypaisa",
    category: "MANUAL_TRANSFER",
    defaultAdminStatus: "AVAILABLE",
    defaultPublicMessage: "Easypaisa mobile wallet / Raast transfer is coming soon.",
    description: "Pakistan Easypaisa mobile account or Raast transfer in PKR.",
    displayOrder: 60,
  },
  {
    methodKey: "SADAPAY_PKR",
    method: "BANK_TRANSFER",
    subMethod: "SADAPAY_PKR",
    currency: "PKR",
    displayName: "SadaPay (PKR)",
    shortLabel: "SadaPay",
    category: "MANUAL_TRANSFER",
    defaultAdminStatus: "AVAILABLE",
    defaultPublicMessage: "SadaPay IBAN / Raast transfer is coming soon.",
    description: "Pakistan SadaPay account or Raast transfer in PKR.",
    displayOrder: 70,
  },
  {
    methodKey: "BANK_TRANSFER_USD",
    method: "BANK_TRANSFER",
    subMethod: "BANK_TRANSFER_USD",
    currency: "USD",
    displayName: "USD Bank Transfer (Wire / ACH / SWIFT)",
    shortLabel: "USD Wire / ACH",
    category: "MANUAL_TRANSFER",
    defaultAdminStatus: "AVAILABLE",
    defaultPublicMessage: "USD Wire / ACH bank transfer is currently unavailable.",
    description: "International USD wire or US ACH transfer to a verified USD receiving account.",
    displayOrder: 80,
  },
  {
    methodKey: "BANK_TRANSFER_INR",
    method: "BANK_TRANSFER",
    subMethod: "BANK_TRANSFER_INR",
    currency: "INR",
    displayName: "INR Bank Transfer / UPI",
    shortLabel: "INR Bank / UPI",
    category: "MANUAL_TRANSFER",
    defaultAdminStatus: "COMING_SOON",
    defaultPublicMessage:
      "INR Bank Transfer & UPI support is coming soon. No Indian receiving account is active yet.",
    description: "Indian domestic NEFT / IMPS / UPI transfer (requires verified INR account).",
    displayOrder: 90,
  },
  {
    methodKey: "TELEGRAM_STARS_XTR",
    method: "TELEGRAM_STARS",
    subMethod: "TELEGRAM_STARS_XTR",
    currency: "XTR",
    displayName: "Telegram Stars (XTR)",
    shortLabel: "Telegram Stars",
    category: "TELEGRAM_STARS",
    defaultAdminStatus: "COMING_SOON",
    defaultPublicMessage:
      "Telegram Stars (XTR) checkout is coming soon via our verified Telegram Bot integration.",
    description:
      "Telegram Bot API / Mini App digital goods payment in XTR Stars (requires Bot credentials & explicit XTR pricing).",
    displayOrder: 100,
  },
  {
    methodKey: "DISCORD_TICKET",
    method: "DISCORD_TICKET",
    subMethod: "DISCORD_TICKET",
    currency: "MULTI",
    displayName: "Manual Discord Support Ticket",
    shortLabel: "Discord Ticket",
    category: "FALLBACK",
    defaultAdminStatus: "AVAILABLE",
    defaultPublicMessage: "Manual Discord support ticket verification is temporarily unavailable.",
    description: "Staff-assisted manual payment & top-up verification via official Edclipse Discord.",
    displayOrder: 110,
  },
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

export interface EvaluatedMethodAvailability {
  key: CatalogMethodKey;
  methodKey: CatalogMethodKey;
  method: CatalogMethodDefinition["method"];
  legacyMethod: CatalogMethodDefinition["method"];
  subMethod: string | null;
  currency: CatalogMethodDefinition["currency"];
  currencyScope: CatalogMethodDefinition["currency"];
  label: string;
  displayName: string;
  shortLabel: string;
  description: string;
  category: PaymentMethodCategory;
  displayOrder: number;
  /** Admin-selected presentation status stored in DB */
  adminStatus: PaymentPresentationStatus;
  /** Effective status after maintenance window & hard backend readiness checks */
  effectiveStatus: PaymentPresentationStatus;
  /** Whether the method is actually selectable by a student right now */
  available: boolean;
  isSelectable: boolean;
  /** Whether the method should be rendered in the student checkout UI (false only when HIDDEN) */
  visibleInCheckout: boolean;
  isVisibleToStudent: boolean;
  isHidden: boolean;
  /** Whether hard backend configuration/account readiness is satisfied */
  isBackendReady: boolean;
  isReady: boolean;
  /** Machine-readable readiness code */
  readinessCode: string;
  /** Clear human-readable readiness explanation for Admins */
  readinessReason: string;
  /** Public message shown to students when not available (or description when available) */
  publicMessage: string;
  customMessage: string | null;
  maintenanceStartsAt: string | null;
  maintenanceEndsAt: string | null;
  maintenanceTimezone: string;
  isMaintenanceWindowActive: boolean;
  eligibleAccountsCount: number;
  eligibleBankAccounts: Array<
    BankAccountRecord & {
      subMethod: CatalogMethodKey;
      subMethodKey: CatalogMethodKey;
      settlementQuote?: SettlementFxQuote | null;
    }
  >;
  settlementQuote: SettlementFxQuote | null;
  starsPriceConfig?: TelegramStarsPriceConfig | null;
  starsQuote?: {
    starsAmount: number;
    currency: "XTR";
    centsPerStar: number;
    fiatAmountMinor: number;
    fiatCurrency: string;
  } | null;
}

/**
 * Classifies a BankAccount record into its specific CatalogMethodKey.
 */
export function classifyBankAccountSubMethod(acc: {
  currency: string;
  localMethod?: string | null;
  bankName?: string | null;
  nickname?: string | null;
}): CatalogMethodKey {
  const curr = (acc.currency || "PKR").trim().toUpperCase();
  if (curr === "USD") {
    return "BANK_TRANSFER_USD";
  }
  if (curr === "INR") {
    return "BANK_TRANSFER_INR";
  }

  const combined = `${acc.localMethod || ""} ${acc.bankName || ""} ${acc.nickname || ""}`
    .trim()
    .toUpperCase();

  if (combined.includes("JAZZCASH") || combined.includes("MOBILINK")) {
    return "JAZZCASH_PKR";
  }
  if (combined.includes("EASYPAISA") || combined.includes("TELENOR")) {
    return "EASYPAISA_PKR";
  }
  if (combined.includes("SADAPAY")) {
    return "SADAPAY_PKR";
  }

  return "BANK_TRANSFER_PKR";
}

/**
 * Validates an IANA timezone identifier (e.g. "UTC", "Asia/Karachi", "America/New_York").
 */
export function isValidTimezone(tz?: string | null): boolean {
  if (!tz || typeof tz !== "string" || !tz.trim()) return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz.trim() });
    return true;
  } catch {
    return false;
  }
}

/**
 * Computes a server-validated FX settlement quote when paying an order in `baseCurrency`
 * via a receiving rail denominated in `settlementCurrency`.
 */
export function computeSettlementFxQuote(params: {
  baseAmountMinor: number;
  baseCurrency: string;
  settlementCurrency: "USD" | "PKR" | "INR";
  fxConfig: FxPricingConfig;
  manualRegionalPriceMinor?: number | null;
  quoteDurationMinutes?: number;
}): {
  valid: boolean;
  quote: SettlementFxQuote | null;
  code?: string;
  error?: string;
} {
  const baseCurrency = (params.baseCurrency || "USD").trim().toUpperCase();
  const settlementCurrency = params.settlementCurrency;
  const baseAmountMinor = Math.max(0, Math.round(params.baseAmountMinor || 0));
  const quoteDurationMinutes = params.quoteDurationMinutes ?? 60;
  const quoteExpiresAt = new Date(Date.now() + quoteDurationMinutes * 60 * 1000).toISOString();

  // 1. Same-currency settlement (USD -> USD, PKR -> PKR, INR -> INR)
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
        settlementCurrency,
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

  // 2. Non-USD base order cannot settle into a different currency (e.g. PKR order -> USD bank is forbidden)
  if (baseCurrency !== "USD") {
    return {
      valid: false,
      quote: null,
      code: "CROSS_CURRENCY_UNSUPPORTED_BASE",
      error: `Orders priced in ${baseCurrency} can only be settled via ${baseCurrency} receiving accounts.`,
    };
  }

  if (settlementCurrency !== "PKR" && settlementCurrency !== "INR") {
    return {
      valid: false,
      quote: null,
      code: "UNSUPPORTED_SETTLEMENT_CURRENCY",
      error: `Unsupported settlement currency "${settlementCurrency}".`,
    };
  }

  const fxConfig = params.fxConfig;

  // 3. If MANUAL pricing mode is active and the item has an explicit manual regional price for the settlement currency,
  //    honor that exact manual regional price as the authoritative local settlement amount!
  if (
    fxConfig.pricingMode === "MANUAL" &&
    typeof params.manualRegionalPriceMinor === "number" &&
    Number.isFinite(params.manualRegionalPriceMinor) &&
    params.manualRegionalPriceMinor > 0
  ) {
    const settlementMinor = Math.round(params.manualRegionalPriceMinor);
    const effectiveRateMicros =
      baseAmountMinor > 0
        ? Math.round((settlementMinor * 1_000_000) / baseAmountMinor)
        : 1_000_000;
    const effectiveRate = formatMicrosToRateNumber(effectiveRateMicros) ?? 1;
    const baseFmt = formatMoney({ amountMinor: baseAmountMinor, currency: "USD" });
    const settleFmt = formatMoney({
      amountMinor: settlementMinor,
      currency: settlementCurrency,
    });

    return {
      valid: true,
      quote: {
        isCrossCurrency: true,
        baseAmountMinor,
        baseCurrency: "USD",
        formattedBaseAmount: baseFmt,
        baseFormatted: baseFmt,
        settlementAmountMinor: settlementMinor,
        settlementCurrency,
        formattedSettlementAmount: settleFmt,
        settlementFormatted: settleFmt,
        fxRate: effectiveRate,
        fxRateMicros: effectiveRateMicros,
        fxRateSource:
          settlementCurrency === "PKR"
            ? "MANUAL_REGIONAL_PRICE_PKR"
            : "MANUAL_REGIONAL_PRICE_INR",
        fxRoundingMode: "WHOLE_MAJOR",
        quoteExpiresAt,
      },
    };
  }

  // 4. Otherwise, strictly require a valid, fresh admin-configured FX conversion rate.
  //    Never fall back to hard-coded or illustrative exchange rates in live checkout.
  const fxCheck = validateFxRateFreshness(fxConfig, settlementCurrency);
  if (!fxCheck.valid || !fxCheck.rate || !fxCheck.rateMicros) {
    return {
      valid: false,
      quote: null,
      code: fxCheck.code || "FX_RATE_MISSING",
      error:
        fxCheck.error ||
        `Cross-currency settlement from ${baseCurrency} to ${settlementCurrency} requires an explicit manual regional price or a valid, fresh configured exchange rate.`,
    };
  }

  const activeRateMicros = fxCheck.rateMicros;
  const activeRateSource = fxConfig.fxProvider || "ADMIN_CONFIGURED_RATE";
  const rateNumber = fxCheck.rate;
  const roundingMode: FxRoundingMode = fxConfig.fxRoundingMode || "WHOLE_MAJOR";

  const convertedMinor =
    baseAmountMinor > 0
      ? applyFxRounding(baseAmountMinor, rateNumber, roundingMode, activeRateMicros)
      : 0;

  if (baseAmountMinor > 0 && convertedMinor <= 0) {
    return {
      valid: false,
      quote: null,
      code: "FX_CONVERSION_ZERO",
      error: `Converted ${settlementCurrency} amount must be positive.`,
    };
  }

  const baseFmt = formatMoney({ amountMinor: baseAmountMinor, currency: "USD" });
  const settleFmt = formatMoney({
    amountMinor: convertedMinor,
    currency: settlementCurrency,
  });

  return {
    valid: true,
    quote: {
      isCrossCurrency: true,
      baseAmountMinor,
      baseCurrency: "USD",
      formattedBaseAmount: baseFmt,
      baseFormatted: baseFmt,
      settlementAmountMinor: convertedMinor,
      settlementCurrency,
      formattedSettlementAmount: settleFmt,
      settlementFormatted: settleFmt,
      fxRate: rateNumber,
      fxRateMicros: Number(activeRateMicros),
      fxRateSource: activeRateSource,
      fxRoundingMode: roundingMode,
      quoteExpiresAt,
    },
  };
}

/**
 * Parses stored Telegram Stars pricing configuration JSON safely.
 */
export function parseTelegramStarsPriceConfig(jsonStr?: string | null): TelegramStarsPriceConfig {
  if (!jsonStr) {
    const envCents = Number(process.env.TELEGRAM_STARS_CENTS_PER_STAR || 0);
    return {
      pricingConfigured: envCents > 0,
      centsPerStar: envCents > 0 ? envCents : null,
      productStarsPrices: {},
    };
  }
  try {
    const parsed = JSON.parse(jsonStr);
    const cents = Number(parsed?.centsPerStar || 0);
    const productPrices =
      parsed?.productStarsPrices && typeof parsed.productStarsPrices === "object"
        ? parsed.productStarsPrices
        : {};
    const hasExplicitPrices = Object.keys(productPrices).length > 0;
    return {
      pricingConfigured: Boolean(parsed?.pricingConfigured) && (cents > 0 || hasExplicitPrices),
      centsPerStar: cents > 0 ? Math.floor(cents) : null,
      productStarsPrices: productPrices,
    };
  } catch {
    return {
      pricingConfigured: false,
      centsPerStar: null,
      productStarsPrices: {},
    };
  }
}

/**
 * Evaluates all payment methods in PAYMENT_METHOD_CATALOG for a given checkout context.
 */
export async function evaluatePaymentMethodsCatalog(
  context: {
    purpose?: "COURSE_PURCHASE" | "SUBSCRIPTION_PURCHASE" | "WALLET_TOP_UP";
    baseCurrency?: string;
    selectedCurrency?: string;
    includeAllCurrencies?: boolean;
    baseAmountMinor?: number;
    manualPricePKRMinor?: number | null;
    manualPriceINRMinor?: number | null;
    productId?: string | null;
    userWalletCurrency?: string;
    now?: Date;
  } = {},
  dbClient: any = prisma
): Promise<{
  catalog: EvaluatedMethodAvailability[];
  visibleCatalog: EvaluatedMethodAvailability[];
  availableCatalog: EvaluatedMethodAvailability[];
  directBankAccounts: BankAccountRecord[];
  settlementBankAccounts: Array<
    BankAccountRecord & {
      subMethod: CatalogMethodKey;
      subMethodKey: CatalogMethodKey;
      settlementQuote?: SettlementFxQuote | null;
    }
  >;
  hasAnyOperationalExternalMethod: boolean;
  hasOperationalOnlineGateway: boolean;
  hasOperationalManualTransfer: boolean;
  legacyMethods: {
    WALLET: { available: boolean };
    CARD: { available: boolean };
    BANK_TRANSFER: { available: boolean };
    CRYPTO: { available: boolean };
    TELEGRAM_STARS: { available: boolean };
  };
  fxConfig: FxPricingConfig;
  bankConfig: Awaited<ReturnType<typeof getBankTransferConfig>>;
}> {
  const now = context.now || new Date();
  const purpose = context.purpose || "COURSE_PURCHASE";
  const baseCurrency = (context.baseCurrency || "USD").trim().toUpperCase();
  const activeCheckoutCurrency = (context.selectedCurrency || baseCurrency).trim().toUpperCase();
  const includeAllCurrencies = Boolean(context.includeAllCurrencies);
  const baseAmountMinor = Math.max(0, Math.round(context.baseAmountMinor ?? 1000));

  const [bankConfig, fxConfig, storedRows] = await Promise.all([
    getBankTransferConfig(dbClient),
    getFxPricingConfig(),
    dbClient.paymentMethodAvailability
      ? dbClient.paymentMethodAvailability.findMany().catch(() => [])
      : Promise.resolve([]),
  ]);

  const storedMap = new Map<string, any>();
  for (const r of storedRows || []) {
    storedMap.set(r.methodKey, r);
  }

  // Get all enabled, non-archived, currency-verified bank accounts across all currencies
  const allEligibleBankAccounts = await getEligibleBankAccountsForCurrency(undefined, dbClient).catch(
    () => [] as BankAccountRecord[]
  );
  const directBankAccounts = allEligibleBankAccounts.filter(
    (b) => b.currency.toUpperCase() === activeCheckoutCurrency
  );

  const safepayConfigured = isSafepayConfigured();
  const safepayOperational = isSafepayOperational();
  const nowpaymentsConfigured = isNowPaymentsConfigured();
  const nowpaymentsOperational = isNowPaymentsOperational();
  const tgBotOperational = isTelegramStarsOperational();

  const evaluated: EvaluatedMethodAvailability[] = [];
  const allSettlementAccounts: Array<
    BankAccountRecord & {
      subMethod: CatalogMethodKey;
      subMethodKey: CatalogMethodKey;
      settlementQuote?: SettlementFxQuote | null;
    }
  > = [];

  for (const def of PAYMENT_METHOD_CATALOG) {
    const row = storedMap.get(def.methodKey);
    const adminStatus: PaymentPresentationStatus =
      row?.adminStatus && VALID_PRESENTATION_STATUSES.includes(row.adminStatus)
        ? (row.adminStatus as PaymentPresentationStatus)
        : def.defaultAdminStatus;

    const customMessage: string | null = row?.customMessage?.trim() || null;
    const maintenanceStartsAt: Date | null = row?.maintenanceStartsAt
      ? new Date(row.maintenanceStartsAt)
      : null;
    const maintenanceEndsAt: Date | null = row?.maintenanceEndsAt
      ? new Date(row.maintenanceEndsAt)
      : null;
    const maintenanceTimezone: string = row?.maintenanceTimezone || "UTC";

    const isMaintenanceWindowActive = Boolean(
      maintenanceStartsAt &&
        now >= maintenanceStartsAt &&
        (!maintenanceEndsAt || now < maintenanceEndsAt)
    );

    // Evaluate hard backend readiness for this specific methodKey
    let isBackendReady = false;
    let readinessCode = "READY";
    let readinessReason = "Operational and verified.";
    let isCurrencyMismatchedForCheckout = false;
    let methodAccounts: Array<
      BankAccountRecord & {
        subMethod: CatalogMethodKey;
        subMethodKey: CatalogMethodKey;
        settlementQuote?: SettlementFxQuote | null;
      }
    > = [];
    let settlementQuote: SettlementFxQuote | null = null;
    let starsPriceConfig: TelegramStarsPriceConfig | null = null;
    let starsQuote: EvaluatedMethodAvailability["starsQuote"] = null;

    if (def.method === "WALLET") {
      if (purpose === "WALLET_TOP_UP") {
        isBackendReady = false;
        readinessCode = "NOT_APPLICABLE_FOR_TOPUP";
        readinessReason = "Edclipse Wallet balance cannot be used to fund a wallet top-up.";
      } else if (!includeAllCurrencies && def.currency !== activeCheckoutCurrency) {
        isBackendReady = false;
        isCurrencyMismatchedForCheckout = true;
        readinessCode = "CURRENCY_MISMATCH";
        readinessReason = `${def.displayName} (${def.currency}) is only available when ${def.currency} is the selected checkout currency (active currency: ${activeCheckoutCurrency}).`;
      } else if (
        context.userWalletCurrency &&
        context.userWalletCurrency.toUpperCase() !== def.currency
      ) {
        isBackendReady = false;
        isCurrencyMismatchedForCheckout = true;
        readinessCode = "WALLET_CURRENCY_MISMATCH";
        readinessReason = `Your wallet balance is in ${context.userWalletCurrency.toUpperCase()}, but active checkout is priced in ${activeCheckoutCurrency}.`;
      } else {
        isBackendReady = true;
        readinessCode = "READY";
        readinessReason = `Internal ${def.currency} Edclipse Wallet ledger is operational.`;
      }
    } else if (def.methodKey === "CARD_SAFEPAY") {
      if (safepayOperational) {
        isBackendReady = true;
        readinessCode = "READY";
        readinessReason = `Safepay (${getSafepayConfig().environment}) is configured and enabled.`;
      } else if (!safepayConfigured) {
        isBackendReady = false;
        readinessCode = "GATEWAY_CREDENTIALS_MISSING";
        readinessReason =
          "Safepay API credentials (SAFEPAY_API_KEY, SAFEPAY_V1_SECRET, SAFEPAY_WEBHOOK_SECRET) are not configured.";
      } else {
        isBackendReady = false;
        readinessCode = "GATEWAY_FLAG_DISABLED";
        readinessReason = "SAFEPAY_ENABLED environment flag is false.";
      }
    } else if (def.methodKey === "CRYPTO_NOWPAYMENTS") {
      if (nowpaymentsOperational) {
        isBackendReady = true;
        readinessCode = "READY";
        readinessReason = `NOWPayments (${getNowPaymentsConfig().environment}) is configured and enabled.`;
      } else if (!nowpaymentsConfigured) {
        isBackendReady = false;
        readinessCode = "GATEWAY_CREDENTIALS_MISSING";
        readinessReason =
          "NOWPayments API credentials (NOWPAYMENTS_API_KEY, NOWPAYMENTS_IPN_SECRET) are not configured.";
      } else {
        isBackendReady = false;
        readinessCode = "GATEWAY_FLAG_DISABLED";
        readinessReason = "NOWPAYMENTS_ENABLED environment flag is false.";
      }
    } else if (
      def.methodKey === "BANK_TRANSFER_USD" ||
      def.methodKey === "BANK_TRANSFER_PKR" ||
      def.methodKey === "JAZZCASH_PKR" ||
      def.methodKey === "EASYPAISA_PKR" ||
      def.methodKey === "SADAPAY_PKR" ||
      def.methodKey === "BANK_TRANSFER_INR"
    ) {
      const targetCurr = def.currency as "USD" | "PKR" | "INR";
      const matchingAccounts = allEligibleBankAccounts.filter(
        (acc) => classifyBankAccountSubMethod(acc) === def.methodKey
      );

      if (!includeAllCurrencies && targetCurr !== activeCheckoutCurrency) {
        isBackendReady = false;
        isCurrencyMismatchedForCheckout = true;
        readinessCode = "CURRENCY_MISMATCH";
        readinessReason = `${def.displayName} is only available when ${targetCurr} is the selected checkout currency (active currency: ${activeCheckoutCurrency}).`;
      } else if (!bankConfig.bankTransferEnabled) {
        isBackendReady = false;
        readinessCode = "MASTER_BANK_RAIL_DISABLED";
        readinessReason = "Global Bank Transfer rail kill-switch is currently disabled.";
      } else if (matchingAccounts.length === 0) {
        isBackendReady = false;
        readinessCode =
          targetCurr === "INR" ? "INR_ACCOUNT_NOT_CONFIGURED" : "NO_ELIGIBLE_RECEIVING_ACCOUNT";
        readinessReason =
          targetCurr === "INR"
            ? "No enabled, currency-verified INR receiving bank/UPI account is configured."
            : `No enabled, currency-verified receiving account is configured for ${def.displayName}.`;
      } else {
        // Compute settlement quote for baseCurrency -> targetCurr
        const manualOverride =
          targetCurr === "PKR"
            ? context.manualPricePKRMinor
            : targetCurr === "INR"
            ? context.manualPriceINRMinor
            : null;

        const quoteRes = computeSettlementFxQuote({
          baseAmountMinor,
          baseCurrency,
          settlementCurrency: targetCurr,
          fxConfig,
          manualRegionalPriceMinor: manualOverride,
        });

        if (!quoteRes.valid || !quoteRes.quote) {
          isBackendReady = false;
          readinessCode = quoteRes.code || "FX_QUOTE_UNAVAILABLE";
          readinessReason =
            quoteRes.error ||
            `Cannot convert ${baseCurrency} order into ${targetCurr} settlement currency.`;
        } else {
          isBackendReady = true;
          readinessCode = "READY";
          readinessReason = `${matchingAccounts.length} verified ${targetCurr} account(s) active${
            quoteRes.quote.isCrossCurrency
              ? ` with ${baseCurrency} -> ${targetCurr} settlement quote (rate: ${quoteRes.quote.fxRate})`
              : ""
          }.`;
          settlementQuote = quoteRes.quote;
          methodAccounts = matchingAccounts.map((acc) => ({
            ...acc,
            subMethod: def.methodKey,
            subMethodKey: def.methodKey,
            settlementQuote: quoteRes.quote,
          }));
        }
      }
    } else if (def.methodKey === "TELEGRAM_STARS_XTR") {
      starsPriceConfig = parseTelegramStarsPriceConfig(row?.starsPriceConfigJson);
      const explicitProductStars =
        context.productId && starsPriceConfig.productStarsPrices?.[context.productId]
          ? Number(starsPriceConfig.productStarsPrices[context.productId])
          : null;
      const centsPerStar = starsPriceConfig.centsPerStar;

      if (!tgBotOperational) {
        isBackendReady = false;
        readinessCode = "TELEGRAM_BOT_NOT_CONFIGURED";
        readinessReason =
          "Telegram Bot API credentials (TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET) and TELEGRAM_STARS_ENABLED=true are required.";
      } else if (!starsPriceConfig.pricingConfigured && !explicitProductStars && !centsPerStar) {
        isBackendReady = false;
        readinessCode = "TELEGRAM_STARS_PRICING_MISSING";
        readinessReason =
          "Explicit Telegram Stars (XTR) pricing configuration is required before enabling live Stars payments.";
      } else {
        isBackendReady = true;
        readinessCode = "READY";
        readinessReason = "Telegram Bot API & explicit XTR Stars pricing are configured.";
        const effectiveCentsPerStar = centsPerStar && centsPerStar > 0 ? centsPerStar : 2;
        const starsAmount =
          explicitProductStars && explicitProductStars > 0
            ? Math.ceil(explicitProductStars)
            : Math.max(1, Math.ceil(baseAmountMinor / effectiveCentsPerStar));
        starsQuote = {
          starsAmount,
          currency: "XTR",
          centsPerStar: effectiveCentsPerStar,
          fiatAmountMinor: baseAmountMinor,
          fiatCurrency: baseCurrency,
        };
      }
    } else if (def.methodKey === "DISCORD_TICKET") {
      isBackendReady = true;
      readinessCode = "READY";
      readinessReason = "Manual Discord support ticket verification is operational.";
    }

    // Determine effectiveStatus from adminStatus + maintenance window + isBackendReady
    let effectiveStatus: PaymentPresentationStatus = adminStatus;

    const isFxConfigFailure =
      readinessCode.startsWith("FX_") || readinessCode === "CROSS_CURRENCY_UNSUPPORTED_BASE";

    if (adminStatus === "HIDDEN") {
      effectiveStatus = "HIDDEN";
    } else if (isMaintenanceWindowActive) {
      effectiveStatus = "UNDER_MAINTENANCE";
    } else if (adminStatus !== "AVAILABLE") {
      effectiveStatus = adminStatus;
    } else {
      if (isBackendReady) {
        effectiveStatus = "AVAILABLE";
      } else if (isFxConfigFailure || isCurrencyMismatchedForCheckout) {
        effectiveStatus = "CURRENTLY_UNAVAILABLE";
      } else {
        if (
          def.methodKey === "BANK_TRANSFER_INR" ||
          def.methodKey === "TELEGRAM_STARS_XTR" ||
          def.methodKey === "JAZZCASH_PKR" ||
          def.methodKey === "EASYPAISA_PKR" ||
          def.methodKey === "SADAPAY_PKR"
        ) {
          effectiveStatus = row?.adminStatus === "AVAILABLE" ? "CURRENTLY_UNAVAILABLE" : "COMING_SOON";
        } else {
          effectiveStatus = "CURRENTLY_UNAVAILABLE";
        }
      }
    }

    // Backward-compatible upgrade for BANK_TRANSFER_INR when no explicit admin row was saved
    // and a verified INR account IS enabled (e.g. Payments 5.2 INR test):
    if (
      def.methodKey === "BANK_TRANSFER_INR" &&
      !row &&
      isBackendReady &&
      !isMaintenanceWindowActive
    ) {
      effectiveStatus = "AVAILABLE";
    }

    const available =
      effectiveStatus === "AVAILABLE" && isBackendReady && !isCurrencyMismatchedForCheckout;
    const visibleInCheckout =
      effectiveStatus !== "HIDDEN" &&
      !isCurrencyMismatchedForCheckout &&
      !(def.method === "WALLET" && purpose === "WALLET_TOP_UP");

    if (available && methodAccounts.length > 0) {
      allSettlementAccounts.push(...methodAccounts);
    }

    let publicMessage = customMessage || def.defaultPublicMessage;
    if (effectiveStatus === "AVAILABLE") {
      publicMessage = def.description;
    } else if (effectiveStatus === "UNDER_MAINTENANCE" && !customMessage) {
      publicMessage = `${def.displayName} is temporarily under scheduled maintenance.${
        maintenanceEndsAt ? ` Expected resume: ${maintenanceEndsAt.toISOString()}.` : ""
      }`;
    } else if (effectiveStatus === "COMING_SOON" && !customMessage) {
      publicMessage = def.defaultPublicMessage.includes("coming soon")
        ? def.defaultPublicMessage
        : `${def.displayName} is coming soon.`;
    } else if (effectiveStatus === "CURRENTLY_UNAVAILABLE" && !customMessage) {
      publicMessage =
        isFxConfigFailure || isCurrencyMismatchedForCheckout
          ? readinessReason
          : `${def.displayName} is currently unavailable.`;
    }

    evaluated.push({
      key: def.methodKey,
      methodKey: def.methodKey,
      method: def.method,
      legacyMethod: def.method,
      subMethod: def.subMethod,
      currency: def.currency,
      currencyScope: def.currency,
      label: def.displayName,
      displayName: def.displayName,
      shortLabel: def.shortLabel,
      description: def.description,
      category: def.category,
      displayOrder: row?.displayOrder ?? def.displayOrder,
      adminStatus,
      effectiveStatus,
      available,
      isSelectable: available,
      visibleInCheckout,
      isVisibleToStudent: visibleInCheckout,
      isHidden: effectiveStatus === "HIDDEN",
      isBackendReady,
      isReady: isBackendReady,
      readinessCode,
      readinessReason,
      publicMessage,
      customMessage,
      maintenanceStartsAt: maintenanceStartsAt ? maintenanceStartsAt.toISOString() : null,
      maintenanceEndsAt: maintenanceEndsAt ? maintenanceEndsAt.toISOString() : null,
      maintenanceTimezone,
      isMaintenanceWindowActive,
      eligibleAccountsCount: methodAccounts.length,
      eligibleBankAccounts: methodAccounts,
      settlementQuote,
      starsPriceConfig,
      starsQuote,
    });
  }

  evaluated.sort((a, b) => a.displayOrder - b.displayOrder);

  const activeWalletEntry =
    evaluated.find((m) => m.method === "WALLET" && m.currency === activeCheckoutCurrency) ||
    evaluated.find((m) => m.methodKey === "WALLET_USD");
  const walletAvail = Boolean(activeWalletEntry?.available);
  const cardAvail = Boolean(evaluated.find((m) => m.methodKey === "CARD_SAFEPAY")?.available);
  const cryptoAvail = Boolean(
    evaluated.find((m) => m.methodKey === "CRYPTO_NOWPAYMENTS")?.available
  );
  const tgAvail = Boolean(evaluated.find((m) => m.methodKey === "TELEGRAM_STARS_XTR")?.available);
  const bankAvail = allSettlementAccounts.length > 0;

  return {
    catalog: evaluated,
    visibleCatalog: evaluated.filter((m) => m.visibleInCheckout),
    availableCatalog: evaluated.filter((m) => m.available && m.visibleInCheckout),
    directBankAccounts,
    settlementBankAccounts: allSettlementAccounts,
    hasAnyOperationalExternalMethod: cardAvail || cryptoAvail || bankAvail || tgAvail,
    hasOperationalOnlineGateway: cardAvail || cryptoAvail,
    hasOperationalManualTransfer: bankAvail,
    legacyMethods: {
      WALLET: { available: walletAvail },
      CARD: { available: cardAvail },
      BANK_TRANSFER: { available: bankAvail },
      CRYPTO: { available: cryptoAvail },
      TELEGRAM_STARS: { available: tgAvail },
    },
    fxConfig,
    bankConfig,
  };
}

export interface UpdateMethodAvailabilityInput {
  methodKey: CatalogMethodKey | string;
  adminStatus?: PaymentPresentationStatus;
  status?: PaymentPresentationStatus;
  customMessage?: string | null;
  maintenanceStartsAt?: string | Date | null;
  maintenanceEndsAt?: string | Date | null;
  maintenanceTimezone?: string | null;
  starsPriceConfig?: Partial<TelegramStarsPriceConfig> | null;
  adminId?: string | null;
}

/**
 * Updates the admin availability configuration for a payment method in PostgreSQL.
 * Enforces hard backend readiness checks when an admin requests `adminStatus = "AVAILABLE"`.
 */
export async function updatePaymentMethodAvailability(
  input: UpdateMethodAvailabilityInput,
  dbClient: any = prisma
): Promise<EvaluatedMethodAvailability> {
  const def = PAYMENT_METHOD_CATALOG.find((m) => m.methodKey === input.methodKey);
  if (!def) {
    throw new Error(
      `INVALID_METHOD_KEY: Unknown payment method key "${input.methodKey}".`
    );
  }

  const nativeEvalCurrency =
    def.currency === "USD" || def.currency === "PKR" || def.currency === "INR"
      ? def.currency
      : "USD";
  const currentEval = await evaluatePaymentMethodsCatalog(
    {
      baseCurrency: nativeEvalCurrency,
      selectedCurrency: nativeEvalCurrency,
      includeAllCurrencies: true,
    },
    dbClient
  );
  const currentMethod = currentEval.catalog.find((m) => m.methodKey === def.methodKey)!;

  const requestedStatus = input.adminStatus !== undefined ? input.adminStatus : input.status;
  const nextStatus: PaymentPresentationStatus =
    requestedStatus !== undefined ? requestedStatus : currentMethod.adminStatus;

  if (!VALID_PRESENTATION_STATUSES.includes(nextStatus)) {
    throw new Error(
      `INVALID_PRESENTATION_STATUS: Status "${nextStatus}" must be one of ${VALID_PRESENTATION_STATUSES.join(", ")}.`
    );
  }

  // Validate timezone if provided
  const nextTimezone =
    input.maintenanceTimezone !== undefined
      ? input.maintenanceTimezone?.trim() || "UTC"
      : currentMethod.maintenanceTimezone || "UTC";

  if (!isValidTimezone(nextTimezone)) {
    throw new Error(
      `INVALID_TIMEZONE: "${nextTimezone}" is not a valid IANA timezone identifier.`
    );
  }

  // Parse maintenance window timestamps
  let nextStartsAt: Date | null = currentMethod.maintenanceStartsAt
    ? new Date(currentMethod.maintenanceStartsAt)
    : null;
  if (input.maintenanceStartsAt !== undefined) {
    if (input.maintenanceStartsAt === null || input.maintenanceStartsAt === "") {
      nextStartsAt = null;
    } else {
      const d = new Date(input.maintenanceStartsAt);
      if (isNaN(d.getTime())) {
        throw new Error("INVALID_MAINTENANCE_WINDOW: maintenanceStartsAt is not a valid date.");
      }
      nextStartsAt = d;
    }
  }

  let nextEndsAt: Date | null = currentMethod.maintenanceEndsAt
    ? new Date(currentMethod.maintenanceEndsAt)
    : null;
  if (input.maintenanceEndsAt !== undefined) {
    if (input.maintenanceEndsAt === null || input.maintenanceEndsAt === "") {
      nextEndsAt = null;
    } else {
      const d = new Date(input.maintenanceEndsAt);
      if (isNaN(d.getTime())) {
        throw new Error("INVALID_MAINTENANCE_WINDOW: maintenanceEndsAt is not a valid date.");
      }
      nextEndsAt = d;
    }
  }

  if (nextStartsAt && nextEndsAt && nextEndsAt <= nextStartsAt) {
    throw new Error(
      "INVALID_MAINTENANCE_WINDOW: maintenanceEndsAt must be after maintenanceStartsAt."
    );
  }

  const nextCustomMessage =
    input.customMessage !== undefined
      ? input.customMessage?.trim()
        ? input.customMessage.trim().slice(0, 500)
        : null
      : currentMethod.customMessage;

  let nextStarsPriceConfigJson: string | null | undefined = undefined;
  if (def.methodKey === "TELEGRAM_STARS_XTR" && input.starsPriceConfig !== undefined) {
    if (input.starsPriceConfig === null) {
      nextStarsPriceConfigJson = null;
    } else {
      const cents = Number(input.starsPriceConfig.centsPerStar || 0);
      const productPrices = input.starsPriceConfig.productStarsPrices || {};
      const cfg: TelegramStarsPriceConfig = {
        pricingConfigured:
          Boolean(input.starsPriceConfig.pricingConfigured) &&
          (cents > 0 || Object.keys(productPrices).length > 0),
        centsPerStar: cents > 0 ? Math.floor(cents) : null,
        productStarsPrices: productPrices,
      };
      nextStarsPriceConfigJson = JSON.stringify(cfg);
    }
  }

  // HARD BACKEND READINESS GUARD:
  // "AVAILABLE is a request subject to hard backend readiness checks; no account or gateway
  // may start accepting orders without verified operational configuration."
  if (nextStatus === "AVAILABLE") {
    // Re-check readiness taking into account any updated Telegram Stars pricing
    let readyAfterUpdate = currentMethod.isBackendReady;
    if (def.methodKey === "TELEGRAM_STARS_XTR") {
      const parsedStars =
        nextStarsPriceConfigJson !== undefined
          ? parseTelegramStarsPriceConfig(nextStarsPriceConfigJson)
          : currentMethod.starsPriceConfig;
      readyAfterUpdate =
        isTelegramStarsOperational() && Boolean(parsedStars?.pricingConfigured);
    }

    if (!readyAfterUpdate) {
      throw new Error(
        `METHOD_READINESS_FAILED: Cannot set "${def.displayName}" to AVAILABLE because backend readiness check failed (${currentMethod.readinessCode}: ${currentMethod.readinessReason}).`
      );
    }
  }

  const existingRow = await dbClient.paymentMethodAvailability.findUnique({
    where: { methodKey: def.methodKey },
  });

  await dbClient.paymentMethodAvailability.upsert({
    where: { methodKey: def.methodKey },
    create: {
      methodKey: def.methodKey,
      method: def.method,
      subMethod: def.subMethod,
      currency: def.currency,
      displayName: def.displayName,
      category: def.category,
      adminStatus: nextStatus,
      customMessage: nextCustomMessage,
      maintenanceStartsAt: nextStartsAt,
      maintenanceEndsAt: nextEndsAt,
      maintenanceTimezone: nextTimezone,
      starsPriceConfigJson: nextStarsPriceConfigJson ?? null,
      displayOrder: def.displayOrder,
      updatedByAdminId: input.adminId || null,
    },
    update: {
      adminStatus: nextStatus,
      customMessage: nextCustomMessage,
      maintenanceStartsAt: nextStartsAt,
      maintenanceEndsAt: nextEndsAt,
      maintenanceTimezone: nextTimezone,
      ...(nextStarsPriceConfigJson !== undefined
        ? { starsPriceConfigJson: nextStarsPriceConfigJson }
        : {}),
      updatedByAdminId: input.adminId || null,
    },
  });

  await createAuditLog({
    action: "PAYMENT_METHOD_AVAILABILITY_UPDATED",
    adminId: input.adminId || null,
    client: dbClient,
    metadata: {
      methodKey: def.methodKey,
      displayName: def.displayName,
      previousAdminStatus: existingRow?.adminStatus || def.defaultAdminStatus,
      newAdminStatus: nextStatus,
      customMessage: nextCustomMessage,
      maintenanceStartsAt: nextStartsAt ? nextStartsAt.toISOString() : null,
      maintenanceEndsAt: nextEndsAt ? nextEndsAt.toISOString() : null,
      maintenanceTimezone: nextTimezone,
    },
  });

  const refreshed = await evaluatePaymentMethodsCatalog(
    {
      baseCurrency: nativeEvalCurrency,
      selectedCurrency: nativeEvalCurrency,
      includeAllCurrencies: true,
    },
    dbClient
  );
  return refreshed.catalog.find((m) => m.methodKey === def.methodKey)!;
}

