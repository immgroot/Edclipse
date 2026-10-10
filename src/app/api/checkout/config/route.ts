import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isBankTransferOperational } from "@/lib/payments/bank-config";
import { getSafepayConfig } from "@/lib/payments/safepay-config";
import { getNowPaymentsConfig } from "@/lib/payments/nowpayments-config";
import {
  classifyBankAccountSubMethod,
  evaluatePaymentMethodsCatalog,
} from "@/lib/payments/availability";

export const dynamic = "force-dynamic";

/**
 * GET /api/checkout/config
 *
 * Publicly safe checkout configuration endpoint for student UI (CheckoutModal & Wallet Top-Up).
 * Uses the unified Payments 5.3 Payment Method Availability & Multi-Currency Settlement Engine:
 * - Evaluates all catalog methods (Wallet, Card, Crypto, PKR Bank, JazzCash, Easypaisa, SadaPay,
 *   USD Bank, INR Bank/UPI, Telegram Stars XTR, Discord Ticket).
 * - Filters out HIDDEN methods while returning COMING_SOON, UNDER_MAINTENANCE, and
 *   CURRENTLY_UNAVAILABLE methods with their public explanations and maintenance windows.
 * - Provides server-validated FX settlement quotes when a USD-priced order is paid via
 *   configured PKR/INR local transfer methods.
 * - Never exposes secret keys, API tokens, or disabled/archived bank details.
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
    let baseCurrency = currencyParam || "USD";
    const amountMinorParam = Number(searchParams.get("amountMinor") || 0);
    const courseId = searchParams.get("courseId") || undefined;
    const tierId = searchParams.get("tierId") || undefined;
    const offerId = searchParams.get("offerId") || undefined;
    const orderId = searchParams.get("orderId") || undefined;

    let manualPricePKRMinor: number | null = null;
    let manualPriceINRMinor: number | null = null;
    let resolvedAmountMinor = amountMinorParam > 0 ? Math.round(amountMinorParam) : 1000;

    if (orderId) {
      const existingOrder = await prisma.order
        .findFirst({
          where: { OR: [{ id: orderId }, { orderNumber: orderId }] },
          select: {
            amountMinor: true,
            currency: true,
            course: { select: { priceMinor: true, pricePKRMinor: true, priceINRMinor: true } },
            tier: { select: { priceMinor: true, pricePKRMinor: true, priceINRMinor: true } },
          },
        })
        .catch(() => null);
      if (existingOrder) {
        if (!amountMinorParam && existingOrder.amountMinor > 0) {
          resolvedAmountMinor = existingOrder.amountMinor;
        }
        if (!currencyParam && existingOrder.currency) {
          baseCurrency = existingOrder.currency.toUpperCase();
        }
        manualPricePKRMinor =
          existingOrder.course?.pricePKRMinor ?? existingOrder.tier?.pricePKRMinor ?? null;
        manualPriceINRMinor =
          existingOrder.course?.priceINRMinor ?? existingOrder.tier?.priceINRMinor ?? null;
      }
    } else if (courseId) {
      const course = await prisma.course
        .findFirst({
          where: { OR: [{ id: courseId }, { slug: courseId }] },
          select: { priceMinor: true, pricePKRMinor: true, priceINRMinor: true },
        })
        .catch(() => null);
      if (course) {
        if (!amountMinorParam && course.priceMinor > 0) resolvedAmountMinor = course.priceMinor;
        manualPricePKRMinor = course.pricePKRMinor ?? null;
        manualPriceINRMinor = course.priceINRMinor ?? null;
      }
    } else if (tierId) {
      const tier = await prisma.membershipTier
        .findFirst({
          where: { OR: [{ id: tierId }, { slug: tierId }] },
          select: { priceMinor: true, pricePKRMinor: true, priceINRMinor: true },
        })
        .catch(() => null);
      if (tier) {
        if (!amountMinorParam && tier.priceMinor > 0) resolvedAmountMinor = tier.priceMinor;
        manualPricePKRMinor = tier.pricePKRMinor ?? null;
        manualPriceINRMinor = tier.priceINRMinor ?? null;
      }
    }

    const [evalRes, siteSettings] = await Promise.all([
      evaluatePaymentMethodsCatalog({
        purpose,
        baseCurrency,
        baseAmountMinor: resolvedAmountMinor,
        manualPricePKRMinor,
        manualPriceINRMinor,
        productId: courseId || tierId || offerId || null,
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

    const walletEntry = evalRes.catalog.find((m) => m.methodKey === "WALLET_USD")!;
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

    const sanitizedDirectBankAccounts = evalRes.directBankAccounts
      .filter((acc) => {
        const subKey = classifyBankAccountSubMethod(acc);
        const subEntry = evalRes.catalog.find((m) => m.methodKey === subKey);
        return subEntry ? subEntry.available : true;
      })
      .map(sanitizeBankOption);

    const sanitizedSettlementBankAccounts = evalRes.settlementBankAccounts.map(sanitizeBankOption);

    // Primary bankAccounts list: prefer direct currency-matched accounts if present;
    // otherwise for USD orders, expose eligible cross-currency settlement accounts (e.g. PKR)
    const primaryBankAccounts =
      sanitizedDirectBankAccounts.length > 0
        ? sanitizedDirectBankAccounts
        : baseCurrency === "USD"
        ? sanitizedSettlementBankAccounts
        : [];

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

    return NextResponse.json({
      success: true,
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
