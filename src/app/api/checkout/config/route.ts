import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isBankTransferOperational, getBankTransferConfig } from "@/lib/payments/bank-config";
import { isSafepayOperational, getSafepayConfig } from "@/lib/payments/safepay-config";
import { isNowPaymentsOperational, getNowPaymentsConfig } from "@/lib/payments/nowpayments-config";

export const dynamic = "force-dynamic";

/**
 * GET /api/checkout/config
 *
 * Public endpoint exposing server-authoritative payment rail availability.
 * Respects feature flags, operational checks, and provider configurations without
 * exposing credentials, secrets, or internal keys.
 */
export async function GET(req?: any) {
  try {
    const searchParams = req?.url ? new URL(req.url).searchParams : new URLSearchParams();
    const purpose = searchParams.get("purpose");

    let bankTransferOperational = false;
    let bankTransferEnabled = false;
    let discordSupportUrl = "https://discord.gg/edclipse";
    try {
      bankTransferOperational = await isBankTransferOperational();
      const bankConfig = await getBankTransferConfig();
      bankTransferEnabled = Boolean(bankConfig.bankTransferEnabled);
      const siteSetting = await prisma.siteSetting.findUnique({
        where: { id: "default" },
        select: { discordSupportUrl: true },
      });
      if (siteSetting?.discordSupportUrl) {
        discordSupportUrl = siteSetting.discordSupportUrl;
      }
    } catch {
      bankTransferOperational = false;
      bankTransferEnabled = false;
    }

    const safepayOperational = isSafepayOperational();
    const safepayConfig = getSafepayConfig();

    const nowpaymentsOperational = isNowPaymentsOperational();
    const nowpaymentsConfig = getNowPaymentsConfig();

    const hasOperationalExternalRails =
      safepayOperational || bankTransferOperational || nowpaymentsOperational;

    // Invariant: circular wallet-to-wallet funding is prohibited
    const isWalletAllowed = purpose !== "WALLET_TOP_UP";
    const hasOperationalPaymentRails = isWalletAllowed || hasOperationalExternalRails;

    return NextResponse.json(
      {
        success: true,
        discordSupportUrl,
        hasOperationalExternalRails,
        hasOperationalPaymentRails,
        methods: {
          WALLET: {
            id: "WALLET",
            name: "Edclipse Wallet",
            provider: "EDCLIPSE_WALLET",
            enabled: isWalletAllowed,
            available: isWalletAllowed,
            description: isWalletAllowed
              ? "Instant checkout from account balance"
              : "Cannot fund wallet using wallet balance",
          },
          CARD: {
            id: "CARD",
            name: "Credit / Debit Card",
            provider: "SAFEPAY",
            enabled: safepayConfig.enabled,
            available: safepayOperational,
            environment: safepayConfig.environment,
            description: "Visa, Mastercard, PayPak via Safepay",
          },
          BANK_TRANSFER: {
            id: "BANK_TRANSFER",
            name: "Direct Bank Transfer",
            provider: "MANUAL_BANK_TRANSFER",
            enabled: bankTransferEnabled,
            available: bankTransferOperational,
            description: "Wire, Raast, IBAN + receipt upload",
          },
          CRYPTO: {
            id: "CRYPTO",
            name: "Cryptocurrency",
            provider: "NOWPAYMENTS",
            enabled: nowpaymentsConfig.enabled,
            available: nowpaymentsOperational,
            environment: nowpaymentsConfig.environment,
            description: "BTC, ETH, USDT, SOL via NOWPayments",
          },
          TELEGRAM_STARS: {
            id: "TELEGRAM_STARS",
            name: "Telegram Stars",
            provider: "TELEGRAM",
            enabled: false,
            available: false,
            status: "DEFERRED",
            description: "Deferred for future Telegram Mini App release",
          },
        },
      },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  } catch (err: any) {
    console.error("[Checkout Config] Failed to resolve payment config:", err);
    return NextResponse.json(
      { error: "Failed to resolve payment configuration.", code: "CONFIG_ERROR" },
      { status: 500 }
    );
  }
}
