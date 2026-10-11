import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth-server";
import { detectPricingRegionFromHeaders } from "@/lib/geoip";
import { getSafepayConfig } from "@/lib/payments/safepay-config";
import { getNowPaymentsConfig } from "@/lib/payments/nowpayments-config";
import {
  classifyBankAccountSubMethod,
  evaluatePaymentMethodsCatalog,
} from "@/lib/payments/availability";
import {
  formatMoney,
  getFxPricingConfig,
  isValidCheckoutCurrency,
  normalizeCheckoutCurrency,
  normalizePricingRegion,
  regionToDefaultCurrency,
  resolveAllCurrencyPricesForItem,
  SupportedCurrency,
} from "@/lib/payments/regional";

export const dynamic = "force-dynamic";

function extractCookieValue(cookieHeader: string | null | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) {
      return decodeURIComponent(v.join("=").trim());
    }
  }
  return null;
}

/**
 * GET /api/checkout/config
 *
 * Publicly safe checkout configuration endpoint for student UI (CheckoutModal & Wallet Top-Up).
 * Uses the unified Payments 5.3.1 Region-Aware Payment Method Availability & Multi-Currency Engine:
 * - Resolves authoritative default currency from server-trusted region (PK -> PKR, IN -> INR, US/GLOBAL -> USD).
 * - Supports explicit user currency selection (`?currency=USD|PKR|INR`) while enforcing strict
 *   currency-matched bank transfer accounts (never offering PKR bank transfer on a USD checkout).
 * - Returns multi-currency price options (`currencyOptions.USD`, `currencyOptions.PKR`, `currencyOptions.INR`)
 *   and read-only in-flight `existingOrder` state without creating any orders or attempts.
 */
export async function GET(): Promise<NextResponse>;
export async function GET(req: Request): Promise<NextResponse>;
export async function GET(req?: Request): Promise<NextResponse> {
  try {
    const urlObj = req?.url ? new URL(req.url) : new URL("http://localhost/api/checkout/config");
    const searchParams = urlObj.searchParams;
    const purpose = (searchParams.get("purpose") || "COURSE_PURCHASE") as
      | "COURSE_PURCHASE"
      | "SUBSCRIPTION_PURCHASE"
      | "WALLET_TOP_UP";
    const currencyParam = searchParams.get("currency")?.trim().toUpperCase() || undefined;
    const amountMinorParam = Number(searchParams.get("amountMinor") || 0);
    const courseId = searchParams.get("courseId") || undefined;
    const tierId = searchParams.get("tierId") || undefined;
    const offerId = searchParams.get("offerId") || undefined;
    const orderId = searchParams.get("orderId") || undefined;

    const session = await getSession().catch(() => null);
    const headerGeo = detectPricingRegionFromHeaders(req || new Headers());

    let userProfile: {
      pricingRegion: string | null;
      walletCurrency: string | null;
      walletBalanceMinor: number;
      detectedRegistrationCountry: string | null;
    } | null = null;

    if (session?.userId) {
      userProfile = await prisma.user
        .findUnique({
          where: { id: session.userId },
          select: {
            pricingRegion: true,
            walletCurrency: true,
            walletBalanceMinor: true,
            detectedRegistrationCountry: true,
          },
        })
        .catch(() => null);
    }

    const detectedRegion =
      userProfile?.pricingRegion && userProfile.pricingRegion !== "GLOBAL"
        ? normalizePricingRegion(userProfile.pricingRegion)
        : userProfile?.detectedRegistrationCountry === "PK"
        ? "PK"
        : userProfile?.detectedRegistrationCountry === "IN"
        ? "IN"
        : headerGeo.pricingRegion;

    const detectedCountry =
      headerGeo.detectedCountry ||
      userProfile?.detectedRegistrationCountry ||
      (detectedRegion === "PK" ? "PK" : detectedRegion === "IN" ? "IN" : "US");

    const defaultCurrency: SupportedCurrency = regionToDefaultCurrency(detectedRegion);

    let manualPricePKRMinor: number | null = null;
    let manualPriceINRMinor: number | null = null;
    let resolvedAmountMinor = amountMinorParam > 0 ? Math.round(amountMinorParam) : 1000;
    let itemBaseCurrency = "USD";
    let resolvedCourseId: string | null = null;
    let resolvedTierId: string | null = null;
    let resolvedOfferId: string | null = null;

    // Resolve product details if courseId, tierId, or offerId was passed
    if (courseId) {
      const course = await prisma.course
        .findFirst({
          where: { OR: [{ id: courseId }, { slug: courseId }] },
          select: { id: true, priceMinor: true, currency: true, pricePKRMinor: true, priceINRMinor: true },
        })
        .catch(() => null);
      if (course) {
        resolvedCourseId = course.id;
        if (course.priceMinor > 0) resolvedAmountMinor = course.priceMinor;
        itemBaseCurrency = (course.currency || "USD").toUpperCase();
        manualPricePKRMinor = course.pricePKRMinor ?? null;
        manualPriceINRMinor = course.priceINRMinor ?? null;
      }
    } else if (tierId) {
      const tier = await prisma.membershipTier
        .findFirst({
          where: { OR: [{ id: tierId }, { slug: tierId }] },
          select: { id: true, priceMinor: true, currency: true, pricePKRMinor: true, priceINRMinor: true },
        })
        .catch(() => null);
      if (tier) {
        resolvedTierId = tier.id;
        if (tier.priceMinor > 0) resolvedAmountMinor = tier.priceMinor;
        itemBaseCurrency = (tier.currency || "USD").toUpperCase();
        manualPricePKRMinor = tier.pricePKRMinor ?? null;
        manualPriceINRMinor = tier.priceINRMinor ?? null;
      }
    } else if (offerId) {
      const offer = await prisma.offer
        .findUnique({
          where: { id: offerId },
          select: { id: true, priceMinor: true, currency: true },
        })
        .catch(() => null);
      if (offer) {
        resolvedOfferId = offer.id;
        if (offer.priceMinor > 0) resolvedAmountMinor = offer.priceMinor;
        itemBaseCurrency = (offer.currency || "USD").toUpperCase();
      }
    } else if (purpose === "WALLET_TOP_UP") {
      const walletCurrParam = searchParams.get("walletCurrency")?.trim().toUpperCase();
      if (walletCurrParam && isValidCheckoutCurrency(walletCurrParam)) {
        itemBaseCurrency = walletCurrParam;
      } else if (userProfile?.walletCurrency) {
        itemBaseCurrency = userProfile.walletCurrency.toUpperCase();
      } else if (currencyParam && isValidCheckoutCurrency(currencyParam)) {
        itemBaseCurrency = currencyParam;
      } else {
        itemBaseCurrency = defaultCurrency;
      }
    }

    // Read-only lookup for any existing active order (NEVER creates an order on GET!)
    let existingOrderRow: any = null;
    const now = new Date();
    if (orderId) {
      existingOrderRow = await prisma.order
        .findFirst({
          where: {
            OR: [{ id: orderId }, { orderNumber: orderId }],
            ...(session?.userId ? { userId: session.userId } : {}),
          },
          include: {
            course: { select: { id: true, priceMinor: true, pricePKRMinor: true, priceINRMinor: true } },
            tier: { select: { id: true, priceMinor: true, pricePKRMinor: true, priceINRMinor: true } },
            paymentAttempts: {
              orderBy: { attemptNumber: "desc" },
              take: 1,
            },
          },
        })
        .catch(() => null);
    } else if (
      session?.userId &&
      (resolvedCourseId || resolvedTierId || resolvedOfferId || purpose === "WALLET_TOP_UP")
    ) {
      existingOrderRow = await prisma.order
        .findFirst({
          where: {
            userId: session.userId,
            purpose,
            ...(purpose !== "WALLET_TOP_UP"
              ? {
                  courseId: resolvedCourseId,
                  tierId: resolvedTierId,
                  offerId: resolvedOfferId,
                }
              : {}),
            status: { in: ["PENDING", "PROCESSING"] },
            expiresAt: { gt: now },
          },
          include: {
            course: { select: { id: true, priceMinor: true, pricePKRMinor: true, priceINRMinor: true } },
            tier: { select: { id: true, priceMinor: true, pricePKRMinor: true, priceINRMinor: true } },
            paymentAttempts: {
              orderBy: { attemptNumber: "desc" },
              take: 1,
            },
          },
          orderBy: { createdAt: "desc" },
        })
        .catch(() => null);
    }

    if (existingOrderRow && orderId) {
      if (!amountMinorParam && existingOrderRow.amountMinor > 0) {
        resolvedAmountMinor =
          existingOrderRow.course?.priceMinor ??
          existingOrderRow.tier?.priceMinor ??
          existingOrderRow.amountMinor;
      }
      if (manualPricePKRMinor === null) {
        manualPricePKRMinor =
          existingOrderRow.course?.pricePKRMinor ?? existingOrderRow.tier?.pricePKRMinor ?? null;
      }
      if (manualPriceINRMinor === null) {
        manualPriceINRMinor =
          existingOrderRow.course?.priceINRMinor ?? existingOrderRow.tier?.priceINRMinor ?? null;
      }
    }

    const cookieCurrency = extractCookieValue(req?.headers?.get("cookie"), "edclipse_currency");
    const activeAttempt = existingOrderRow?.paymentAttempts?.[0] || null;
    const isOrderUnderReview = activeAttempt?.status === "UNDER_REVIEW";

    // Resolve active checkout currency:
    // 1. If existing order is UNDER_REVIEW and no explicit currency query override was requested, lock to order's currency
    // 2. Else if ?currency=USD|PKR|INR query param was passed, use that
    // 3. Else if orderId was explicitly passed, use existingOrder's settlementCurrency / currency
    // 4. Else if edclipse_currency cookie is valid, use that
    // 5. Else default to region-aware defaultCurrency (PK -> PKR, IN -> INR, US/GLOBAL -> USD)
    let selectedCurrency: SupportedCurrency = defaultCurrency;
    if (currencyParam && isValidCheckoutCurrency(currencyParam)) {
      selectedCurrency = normalizeCheckoutCurrency(currencyParam, defaultCurrency);
    } else if (isOrderUnderReview && existingOrderRow) {
      selectedCurrency = normalizeCheckoutCurrency(
        existingOrderRow.settlementCurrency || existingOrderRow.currency,
        defaultCurrency
      );
    } else if (orderId && existingOrderRow) {
      selectedCurrency = normalizeCheckoutCurrency(
        existingOrderRow.settlementCurrency || existingOrderRow.currency,
        defaultCurrency
      );
    } else if (cookieCurrency && isValidCheckoutCurrency(cookieCurrency)) {
      selectedCurrency = normalizeCheckoutCurrency(cookieCurrency, defaultCurrency);
    }

    const fxConfig = await getFxPricingConfig();
    const currencyOptions = resolveAllCurrencyPricesForItem({
      basePriceMinor: resolvedAmountMinor,
      baseCurrency: itemBaseCurrency,
      pricePKRMinor: manualPricePKRMinor,
      priceINRMinor: manualPriceINRMinor,
      fxConfig,
    });

    const isManualRegionalOrder =
      existingOrderRow &&
      (String(existingOrderRow.fxRateSource || "").startsWith("MANUAL_") ||
        String(existingOrderRow.fxRateSource || "").endsWith("_OVERRIDE")) &&
      (manualPricePKRMinor !== null || manualPriceINRMinor !== null);

    const hasTargetProductOrWalletCurrency = Boolean(
      amountMinorParam > 0 ||
        resolvedCourseId ||
        resolvedTierId ||
        resolvedOfferId ||
        existingOrderRow ||
        (purpose === "WALLET_TOP_UP" && (searchParams.get("walletCurrency") || userProfile?.walletCurrency))
    );

    const evalBaseCurrency = !hasTargetProductOrWalletCurrency
      ? selectedCurrency
      : orderId &&
        existingOrderRow &&
        existingOrderRow.currency?.toUpperCase() === selectedCurrency &&
        !isManualRegionalOrder
      ? selectedCurrency
      : itemBaseCurrency;
    const evalBaseAmountMinor =
      orderId &&
      existingOrderRow &&
      existingOrderRow.currency?.toUpperCase() === selectedCurrency &&
      !isManualRegionalOrder
        ? existingOrderRow.amountMinor
        : resolvedAmountMinor;

    const effectiveUserWalletCurrency =
      userProfile?.walletCurrency ||
      (detectedRegion === "PK" ? "PKR" : detectedRegion === "IN" ? "INR" : "USD");

    const [evalRes, siteSettings] = await Promise.all([
      evaluatePaymentMethodsCatalog({
        purpose,
        baseCurrency: evalBaseCurrency,
        selectedCurrency,
        userWalletCurrency: session?.userId ? effectiveUserWalletCurrency : undefined,
        baseAmountMinor: evalBaseAmountMinor,
        manualPricePKRMinor,
        manualPriceINRMinor,
        productId: resolvedCourseId || resolvedTierId || resolvedOfferId || courseId || tierId || offerId || null,
      }),
      prisma.siteSetting.findUnique({
        where: { id: "default" },
        select: {
          discordSupportUrl: true,
          paymentTicketInstructions: true,
        },
      }),
    ]);

    const safepayConfig = getSafepayConfig();
    const nowpaymentsConfig = getNowPaymentsConfig();

    const walletEntry =
      evalRes.catalog.find((m) => m.method === "WALLET" && m.currency === selectedCurrency) ||
      evalRes.catalog.find((m) => m.methodKey === "WALLET_USD") ||
      evalRes.catalog.find((m) => m.method === "WALLET")!;
    const cardEntry = evalRes.catalog.find((m) => m.methodKey === "CARD_SAFEPAY")!;
    const cryptoEntry = evalRes.catalog.find((m) => m.methodKey === "CRYPTO_NOWPAYMENTS")!;
    const tgEntry = evalRes.catalog.find((m) => m.methodKey === "TELEGRAM_STARS_XTR")!;
    const discordEntry = evalRes.catalog.find((m) => m.methodKey === "DISCORD_TICKET")!;

    const isWalletAllowed = purpose !== "WALLET_TOP_UP" && walletEntry.available;
    const isCardOp = cardEntry.available;
    const isCryptoOp = cryptoEntry.available;
    const isTelegramOp = tgEntry.available;

    const sanitizeBankOption = (acc: any) => ({
      id: acc.id,
      nickname: acc.nickname,
      bankName: acc.bankName,
      accountTitle: acc.accountTitle,
      accountNumber: acc.accountNumber,
      maskedAccountNumber: acc.maskedAccountNumber,
      iban: acc.iban,
      maskedIban: acc.maskedIban,
      swiftCode: acc.swiftCode,
      raastId: acc.raastId,
      routingNumber: acc.routingNumber,
      localMethod: acc.localMethod,
      currency: acc.currency,
      instructions: acc.instructions,
      isDefault: acc.isDefault,
      subMethodKey: acc.subMethodKey || classifyBankAccountSubMethod(acc),
      settlementQuote: acc.settlementQuote || null,
    });

    const sanitizedSettlementBankAccounts = evalRes.settlementBankAccounts.map(sanitizeBankOption);
    // Strict currency match: primaryBankAccounts only contains bank accounts matching selectedCurrency
    const primaryBankAccounts = sanitizedSettlementBankAccounts;

    const isBankOp = sanitizedSettlementBankAccounts.length > 0;

    const availableMethods: string[] = [];
    if (isCardOp) availableMethods.push("CARD");
    if (isBankOp) availableMethods.push("BANK_TRANSFER");
    if (isCryptoOp) availableMethods.push("CRYPTO");
    if (isTelegramOp) availableMethods.push("TELEGRAM_STARS");

    const hasOperationalOnlineGateway = isCardOp || isCryptoOp;
    const hasOperationalManualTransfer = isBankOp;
    const hasOperationalExternal =
      hasOperationalOnlineGateway || hasOperationalManualTransfer || isTelegramOp;

    const discordSupportUrl = siteSettings?.discordSupportUrl || "https://discord.gg/edclipse";
    const paymentTicketInstructions =
      siteSettings?.paymentTicketInstructions ||
      "Open a payment support ticket on our official Discord server to complete your top-up or purchase manually with staff assistance.";

    let existingOrderPayload: any = null;
    if (existingOrderRow) {
      let parsedInstructions: any = null;
      if (activeAttempt?.bankAccountSnapshot) {
        try {
          parsedInstructions = JSON.parse(activeAttempt.bankAccountSnapshot);
        } catch {}
      }
      const orderSettleCurr = (
        existingOrderRow.settlementCurrency ||
        existingOrderRow.currency ||
        "USD"
      ).toUpperCase();
      const orderSettleMinor =
        existingOrderRow.settlementAmountMinor ?? existingOrderRow.amountMinor;

      existingOrderPayload = {
        id: existingOrderRow.id,
        orderNumber: existingOrderRow.orderNumber,
        purpose: existingOrderRow.purpose,
        status: existingOrderRow.status,
        amountMinor: existingOrderRow.amountMinor,
        currency: existingOrderRow.currency,
        settlementAmountMinor: orderSettleMinor,
        settlementCurrency: orderSettleCurr,
        formattedPrice: formatMoney({
          amountMinor: orderSettleMinor,
          currency: orderSettleCurr,
        }),
        productTitle: existingOrderRow.productTitleSnapshot,
        expiresAt: existingOrderRow.expiresAt,
        isUnderReview: isOrderUnderReview,
        activeAttempt: activeAttempt
          ? {
              id: activeAttempt.id,
              attemptNumber: activeAttempt.attemptNumber,
              method: activeAttempt.method,
              subMethod: activeAttempt.subMethod,
              status: activeAttempt.status,
              bankAccountId: activeAttempt.bankAccountId,
              settlementAmountMinor:
                activeAttempt.settlementAmountMinor ?? existingOrderRow.amountMinor,
              settlementCurrency:
                activeAttempt.settlementCurrency ?? existingOrderRow.currency,
              receiptUrl: activeAttempt.receiptUrl,
              instructions: parsedInstructions,
            }
          : null,
      };
    }

    return NextResponse.json({
      success: true,
      detectedCountry,
      detectedRegion,
      defaultCurrency,
      selectedCurrency,
      currencyOptions,
      activePriceOption: currencyOptions[selectedCurrency],
      existingOrder: existingOrderPayload,
      methods: {
        WALLET: {
          id: "WALLET",
          name: "Edclipse Wallet",
          provider: "EDCLIPSE_WALLET",
          enabled: isWalletAllowed,
          available: isWalletAllowed,
          status: walletEntry.effectiveStatus,
          publicMessage: walletEntry.publicMessage,
          description: "Instant payment using your account wallet balance",
        },
        CARD: {
          id: "CARD",
          name: "Credit / Debit Card",
          provider: "SAFEPAY",
          enabled: safepayConfig.enabled,
          available: isCardOp,
          status: cardEntry.effectiveStatus,
          publicMessage: cardEntry.publicMessage,
          environment: safepayConfig.environment,
          description: "Visa, Mastercard, PayPak via Safepay",
        },
        BANK_TRANSFER: {
          id: "BANK_TRANSFER",
          name: "Bank & Local Transfer",
          provider: "MANUAL_BANK_TRANSFER",
          enabled: evalRes.bankConfig.bankTransferEnabled,
          available: isBankOp,
          status: isBankOp ? "AVAILABLE" : "CURRENTLY_UNAVAILABLE",
          description: "Direct wire, Raast, JazzCash, Easypaisa, SadaPay, UPI, or IBAN transfer",
          bankAccounts: primaryBankAccounts,
          settlementBankAccounts: sanitizedSettlementBankAccounts,
        },
        CRYPTO: {
          id: "CRYPTO",
          name: "Cryptocurrency",
          provider: "NOWPAYMENTS",
          enabled: nowpaymentsConfig.enabled,
          available: isCryptoOp,
          status: cryptoEntry.effectiveStatus,
          publicMessage: cryptoEntry.publicMessage,
          environment: nowpaymentsConfig.environment,
          description: "BTC, ETH, USDT, SOL via NOWPayments",
        },
        TELEGRAM_STARS: {
          id: "TELEGRAM_STARS",
          name: "Telegram Stars (XTR)",
          provider: "TELEGRAM",
          enabled: isTelegramOp,
          available: isTelegramOp,
          status: tgEntry.effectiveStatus,
          publicMessage: tgEntry.publicMessage,
          starsQuote: tgEntry.starsQuote || null,
          description: "Telegram Stars (XTR) Mini App / Bot Invoice",
        },
        DISCORD_TICKET: {
          id: "DISCORD_TICKET",
          name: "Manual Discord Support Ticket",
          provider: "DISCORD",
          enabled: discordEntry.available,
          available: discordEntry.available,
          status: discordEntry.effectiveStatus,
          publicMessage: discordEntry.publicMessage,
          description: paymentTicketInstructions,
        },
      },
      methodCatalog: evalRes.visibleCatalog,
      fullMethodCatalog: evalRes.catalog,
      availableMethods,
      bankAccounts: primaryBankAccounts,
      primaryBankAccounts,
      settlementBankAccounts: sanitizedSettlementBankAccounts,
      pricingMode: evalRes.fxConfig.pricingMode,
      fxConfig: {
        pricingMode: evalRes.fxConfig.pricingMode,
        fxRatePKR: evalRes.fxConfig.fxRatePKR,
        fxRateINR: evalRes.fxConfig.fxRateINR,
        fxRoundingMode: evalRes.fxConfig.fxRoundingMode,
      },
      hasOperationalOnlineGateway,
      hasOperationalManualTransfer,
      hasExternalAutomatedRails: hasOperationalOnlineGateway,
      hasAnyExternalRails: hasOperationalExternal,
      hasOperationalExternalRails: hasOperationalExternal,
      hasOperationalExternalMethod: hasOperationalExternal,
      hasOperationalPaymentRails: isWalletAllowed || hasOperationalExternal,
      discordSupportUrl,
      paymentTicketInstructions,
      supportFallback: {
        discordSupportUrl,
        paymentTicketInstructions,
      },
    });
  } catch (err: any) {
    console.error("[Checkout Config GET] Error:", err);
    return NextResponse.json(
      { error: "Failed to load checkout configuration." },
      { status: 500 }
    );
  }
}

