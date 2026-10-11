import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import { createAuditLog } from "@/lib/auth-server";
import {
  getBankTransferConfig,
  updateBankTransferConfig,
} from "@/lib/payments/bank-config";
import {
  getFxPricingConfig,
  updateFxPricingConfig,
} from "@/lib/payments/regional";
import {
  getSafepayConfig,
  isSafepayConfigured,
  isSafepayOperational,
} from "@/lib/payments/safepay-config";
import {
  getNowPaymentsConfig,
  isNowPaymentsConfigured,
  isNowPaymentsOperational,
} from "@/lib/payments/nowpayments-config";
import { getTelegramStarsPublicStatus } from "@/lib/payments/telegram-stars-config";
import { isBankTransferOperational } from "@/lib/payments/bank-config";
import { evaluatePaymentMethodsCatalog } from "@/lib/payments/availability";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/payments/config
 *
 * Retrieves the complete payment rail configuration for the Admin Panel:
 * - Bank Transfer settings & multi-currency bank accounts (USD, PKR, INR)
 * - Pricing Mode ("MANUAL" vs "AUTO_FX") & FX conversion rates
 * - Automated gateway operational status (Safepay, NOWPayments, Telegram Stars)
 * - Payment Method Availability & Maintenance catalog (Payments 5.3)
 * - Manual Discord ticket fallback settings
 */
export async function GET() {
  try {
    const auth = await requireStaffCapability40("commerce.payments.view");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const [bankConfig, bankOperational, pricingConfig, availabilityEval, siteSettings] = await Promise.all([
      getBankTransferConfig(),
      isBankTransferOperational(),
      getFxPricingConfig(),
      evaluatePaymentMethodsCatalog({
        purpose: "COURSE_PURCHASE",
        baseCurrency: "USD",
        baseAmountMinor: 2000,
        includeAllCurrencies: true,
      }),
      prisma.siteSetting.findUnique({
        where: { id: "default" },
        select: {
          paymentTicketInstructions: true,
          discordSupportUrl: true,
          discordInviteUrl: true,
          paymentInstructions: true,
        },
      }),
    ]);

    const safepayConfig = getSafepayConfig();
    const safepayConfigured = isSafepayConfigured();
    const safepayOperational = isSafepayOperational();

    const nowpaymentsConfig = getNowPaymentsConfig();
    const nowpaymentsConfigured = isNowPaymentsConfigured();
    const nowpaymentsOperational = isNowPaymentsOperational();

    const telegramStarsStatus = getTelegramStarsPublicStatus();

    return NextResponse.json({
      success: true,
      bankTransfer: {
        ...bankConfig,
        isOperational: bankOperational,
      },
      bankAccounts: bankConfig.bankAccounts || [],
      pricing: pricingConfig,
      methodAvailability: availabilityEval.catalog,
      automatedRails: {
        WALLET: {
          id: "WALLET",
          name: "Edclipse Wallet",
          enabled: true,
          operational: true,
          provider: "EDCLIPSE_WALLET",
        },
        CARD: {
          id: "CARD",
          name: "Credit / Debit Card (Safepay)",
          enabled: safepayConfig.enabled,
          configured: safepayConfigured,
          operational: safepayOperational,
          environment: safepayConfig.environment,
          provider: "SAFEPAY",
        },
        CRYPTO: {
          id: "CRYPTO",
          name: "Cryptocurrency (NOWPayments)",
          enabled: nowpaymentsConfig.enabled,
          configured: nowpaymentsConfigured,
          operational: nowpaymentsOperational,
          environment: nowpaymentsConfig.environment,
          provider: "NOWPAYMENTS",
        },
        TELEGRAM_STARS: {
          id: "TELEGRAM_STARS",
          name: "Telegram Stars (XTR)",
          ...telegramStarsStatus,
          provider: "TELEGRAM",
        },
      },
      supportFallback: {
        paymentTicketInstructions: siteSettings?.paymentTicketInstructions || null,
        paymentInstructions: siteSettings?.paymentInstructions || null,
        discordSupportUrl: siteSettings?.discordSupportUrl || "https://discord.gg/edclipse",
        discordInviteUrl: siteSettings?.discordInviteUrl || "https://discord.gg/edclipse",
      },
    });
  } catch (err: any) {
    console.error("[Admin Payment Config GET] Error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to load payment rail configuration." },
      { status: 500 }
    );
  }
}

/**
 * PUT /api/admin/payments/config
 *
 * Updates the Manual Bank Transfer settings, Pricing Mode / FX configuration,
 * and Support Fallback instructions.
 * Requires `commerce.payments.edit_details` capability.
 */
export async function PUT(req: Request) {
  try {
    const auth = await requireStaffCapability40("commerce.payments.edit_details");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json().catch(() => ({}));

    const updatedBankConfig = await updateBankTransferConfig({
      bankTransferEnabled:
        typeof body.bankTransferEnabled === "boolean"
          ? body.bankTransferEnabled
          : undefined,
      bankName: body.bankName !== undefined ? body.bankName : undefined,
      bankAccountTitle:
        body.bankAccountTitle !== undefined ? body.bankAccountTitle : undefined,
      bankAccountNumber:
        body.bankAccountNumber !== undefined ? body.bankAccountNumber : undefined,
      bankIban: body.bankIban !== undefined ? body.bankIban : undefined,
      bankSwiftCode:
        body.bankSwiftCode !== undefined ? body.bankSwiftCode : undefined,
      bankRaastId: body.bankRaastId !== undefined ? body.bankRaastId : undefined,
      paymentInstructions:
        body.paymentInstructions !== undefined
          ? body.paymentInstructions
          : undefined,
    });

    // Update Pricing Mode & FX config if any pricing fields were provided
    let updatedPricingConfig = await getFxPricingConfig();
    if (
      body.pricingMode !== undefined ||
      body.fxRatePKR !== undefined ||
      body.fxRateINR !== undefined ||
      body.fxProvider !== undefined ||
      body.fxMaxAgeMinutes !== undefined ||
      body.fxRoundingMode !== undefined
    ) {
      updatedPricingConfig = await updateFxPricingConfig({
        pricingMode: body.pricingMode,
        fxRatePKR:
          body.fxRatePKR !== undefined
            ? body.fxRatePKR === null || body.fxRatePKR === ""
              ? null
              : Number(body.fxRatePKR)
            : undefined,
        fxRateINR:
          body.fxRateINR !== undefined
            ? body.fxRateINR === null || body.fxRateINR === ""
              ? null
              : Number(body.fxRateINR)
            : undefined,
        fxProvider: body.fxProvider,
        fxMaxAgeMinutes:
          body.fxMaxAgeMinutes !== undefined
            ? Number(body.fxMaxAgeMinutes)
            : undefined,
        fxRoundingMode: body.fxRoundingMode,
        adminId: auth.user.id,
      });
    }

    // Update optional ticket fallback instructions if provided
    if (
      typeof body.paymentTicketInstructions === "string" ||
      typeof body.discordSupportUrl === "string"
    ) {
      await prisma.siteSetting.upsert({
        where: { id: "default" },
        update: {
          ...(typeof body.paymentTicketInstructions === "string"
            ? {
                paymentTicketInstructions:
                  body.paymentTicketInstructions.trim() || null,
              }
            : {}),
          ...(typeof body.discordSupportUrl === "string"
            ? {
                discordSupportUrl:
                  body.discordSupportUrl.trim() || "https://discord.gg/edclipse",
              }
            : {}),
        },
        create: {
          id: "default",
          paymentTicketInstructions:
            typeof body.paymentTicketInstructions === "string"
              ? body.paymentTicketInstructions.trim() || null
              : null,
          discordSupportUrl:
            typeof body.discordSupportUrl === "string"
              ? body.discordSupportUrl.trim() || "https://discord.gg/edclipse"
              : "https://discord.gg/edclipse",
        },
      });
    }

    await createAuditLog({
      action: "BANK_TRANSFER_CONFIG_UPDATED",
      adminId: auth.user.id,
      metadata: {
        bankTransferEnabled: updatedBankConfig.bankTransferEnabled,
        bankName: updatedBankConfig.bankName,
        isOperational: updatedBankConfig.isOperational,
        pricingMode: updatedPricingConfig.pricingMode,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Payment rail configuration updated successfully.",
      bankTransfer: updatedBankConfig,
      pricing: updatedPricingConfig,
    });
  } catch (err: any) {
    console.error("[Admin Payment Config PUT] Error:", err);
    return NextResponse.json(
      {
        error: err.message || "Failed to update payment configuration.",
        code: "CONFIG_UPDATE_ERROR",
      },
      { status: 400 }
    );
  }
}
