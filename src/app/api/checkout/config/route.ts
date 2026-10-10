import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  getBankTransferConfig,
  isBankTransferOperational,
  getEligibleBankAccountsForCurrency,
} from "@/lib/payments/bank-config";
import { getSafepayConfig, isSafepayOperational } from "@/lib/payments/safepay-config";
import { getNowPaymentsConfig, isNowPaymentsOperational } from "@/lib/payments/nowpayments-config";
import { isTelegramStarsOperational } from "@/lib/payments/telegram-stars-config";
import { getFxPricingConfig } from "@/lib/payments/regional";

export const dynamic = "force-dynamic";

/**
 * GET /api/checkout/config
 *
 * Publicly safe checkout configuration endpoint for student UI (CheckoutModal & Wallet Top-Up).
 * Returns operational status for each payment rail, currency-matched eligible bank accounts,
 * pricing mode metadata, and support fallback instructions.
 * Never exposes secret keys, API tokens, or disabled/archived bank details.
 */
export async function GET(): Promise<NextResponse>;
export async function GET(req: Request): Promise<NextResponse>;
export async function GET(req?: Request): Promise<NextResponse> {
  try {
    const urlObj = req?.url ? new URL(req.url) : new URL("http://localhost/api/checkout/config");
    const searchParams = urlObj.searchParams;
    const purpose = searchParams.get("purpose") || "COURSE_PURCHASE";
    const currencyParam = searchParams.get("currency")?.trim().toUpperCase() || undefined;

    const [bankConfig, eligibleBankAccounts, isBankOp, pricingConfig, siteSettings] = await Promise.all([
      getBankTransferConfig(),
      getEligibleBankAccountsForCurrency(currencyParam).catch(() => []),
      isBankTransferOperational(currencyParam),
      getFxPricingConfig(),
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
    const isCardOp = isSafepayOperational();
    const isCryptoOp = isNowPaymentsOperational();
    const isTelegramOp = isTelegramStarsOperational();
    const isWalletAllowed = purpose !== "WALLET_TOP_UP";

    const sanitizedBankAccounts = eligibleBankAccounts.map((acc) => ({
      id: acc.id,
      nickname: acc.nickname,
      bankName: acc.bankName,
      accountTitle: acc.accountTitle,
      accountNumber: acc.accountNumber,
      iban: acc.iban,
      swiftCode: acc.swiftCode,
      raastId: acc.raastId,
      routingNumber: acc.routingNumber,
      localMethod: acc.localMethod,
      currency: acc.currency,
      instructions: acc.instructions,
      isDefault: acc.isDefault,
    }));

    const availableMethods: string[] = [];
    if (isCardOp) availableMethods.push("CARD");
    if (isBankOp) availableMethods.push("BANK_TRANSFER");
    if (isCryptoOp) availableMethods.push("CRYPTO");
    if (isTelegramOp) availableMethods.push("TELEGRAM_STARS");

    const hasOperationalExternal = isCardOp || isBankOp || isCryptoOp || isTelegramOp;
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
          description: "Instant payment using your account wallet balance",
        },
        CARD: {
          id: "CARD",
          name: "Credit / Debit Card",
          provider: "SAFEPAY",
          enabled: safepayConfig.enabled,
          available: isCardOp,
          environment: safepayConfig.environment,
          description: "Visa, Mastercard, PayPak via Safepay",
        },
        BANK_TRANSFER: {
          id: "BANK_TRANSFER",
          name: "Bank Transfer",
          provider: "MANUAL_BANK_TRANSFER",
          enabled: bankConfig.bankTransferEnabled,
          available: isBankOp,
          description: "Direct wire, Raast, UPI, or IBAN transfer with receipt verification",
          bankAccounts: sanitizedBankAccounts,
        },
        CRYPTO: {
          id: "CRYPTO",
          name: "Cryptocurrency",
          provider: "NOWPAYMENTS",
          enabled: nowpaymentsConfig.enabled,
          available: isCryptoOp,
          environment: nowpaymentsConfig.environment,
          description: "BTC, ETH, USDT, SOL via NOWPayments",
        },
        TELEGRAM_STARS: {
          id: "TELEGRAM_STARS",
          name: "Telegram Stars",
          provider: "TELEGRAM",
          enabled: isTelegramOp,
          available: isTelegramOp,
          status: isTelegramOp ? "ACTIVE" : "DEFERRED",
          description: "Telegram Stars (XTR) Mini App / Bot Invoice",
        },
      },
      availableMethods,
      bankAccounts: sanitizedBankAccounts,
      pricingMode: pricingConfig.pricingMode,
      hasExternalAutomatedRails: isCardOp || isCryptoOp,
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
