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
  fetchRatesFromAutoProvider,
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

    const [bankConfig, bankOperational, pricingConfig, availabilityEval, siteSettings, rateHistory] = await Promise.all([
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
      prisma.fxRateHistory.findMany({
        orderBy: { createdAt: "desc" },
        take: 20,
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
      rateHistory,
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

    let targetRatePKR =
      body.fxRatePKR !== undefined
        ? body.fxRatePKR === null || body.fxRatePKR === ""
          ? null
          : Number(body.fxRatePKR)
        : undefined;

    let targetRateINR =
      body.fxRateINR !== undefined
        ? body.fxRateINR === null || body.fxRateINR === ""
          ? null
          : Number(body.fxRateINR)
        : undefined;

    let targetProvider = body.fxProvider;
    if (!targetProvider && (body.fxManualOverridePKR === true || body.fxManualOverrideINR === true)) {
      targetProvider = "MANUAL_OVERRIDE";
    }

    if (body.syncRatesFromProvider === true) {
      const syncRes = await fetchRatesFromAutoProvider(
        body.fxAutoProviderUrl || updatedPricingConfig.fxAutoProviderUrl || undefined
      );
      if (syncRes.success && syncRes.pkrRate && syncRes.inrRate) {
        const isManualOverridePKR =
          body.fxManualOverridePKR !== undefined
            ? Boolean(body.fxManualOverridePKR)
            : Boolean(updatedPricingConfig.fxManualOverridePKR);
        const isManualOverrideINR =
          body.fxManualOverrideINR !== undefined
            ? Boolean(body.fxManualOverrideINR)
            : Boolean(updatedPricingConfig.fxManualOverrideINR);

        if (!isManualOverridePKR) {
          targetRatePKR = syncRes.pkrRate;
        }
        if (!isManualOverrideINR) {
          targetRateINR = syncRes.inrRate;
        }
        targetProvider = syncRes.provider;
      } else {
        return NextResponse.json(
          { error: syncRes.error || "Failed to fetch rates from auto provider." },
          { status: 400 }
        );
      }
    }

    if (
      body.pricingMode !== undefined ||
      targetRatePKR !== undefined ||
      targetRateINR !== undefined ||
      targetProvider !== undefined ||
      body.fxMaxAgeMinutes !== undefined ||
      body.fxRoundingMode !== undefined ||
      body.fxAutoProviderEnabled !== undefined ||
      body.fxAutoProviderUrl !== undefined ||
      body.fxManualOverridePKR !== undefined ||
      body.fxManualOverrideINR !== undefined ||
      body.fxQuoteDurationMinutes !== undefined ||
      body.syncRatesFromProvider === true
    ) {
      updatedPricingConfig = await updateFxPricingConfig({
        pricingMode: body.pricingMode,
        fxRatePKR: targetRatePKR,
        fxRateINR: targetRateINR,
        fxProvider: targetProvider,
        fxMaxAgeMinutes:
          body.fxMaxAgeMinutes !== undefined
            ? Number(body.fxMaxAgeMinutes)
            : undefined,
        fxRoundingMode: body.fxRoundingMode,
        fxAutoProviderEnabled:
          typeof body.fxAutoProviderEnabled === "boolean"
            ? body.fxAutoProviderEnabled
            : undefined,
        fxAutoProviderUrl:
          typeof body.fxAutoProviderUrl === "string"
            ? body.fxAutoProviderUrl
            : undefined,
        fxManualOverridePKR:
          typeof body.fxManualOverridePKR === "boolean"
            ? body.fxManualOverridePKR
            : undefined,
        fxManualOverrideINR:
          typeof body.fxManualOverrideINR === "boolean"
            ? body.fxManualOverrideINR
            : undefined,
        fxQuoteDurationMinutes:
          body.fxQuoteDurationMinutes !== undefined
            ? Number(body.fxQuoteDurationMinutes)
            : undefined,
        adminId: auth.user.id,
        reason: body.reason || (body.syncRatesFromProvider ? "Synced from automated FX rate provider" : "Updated via Admin Settings"),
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
