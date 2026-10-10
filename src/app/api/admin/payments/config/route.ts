import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import {
  BankTransferConfig,
  getBankTransferConfig,
  updateBankTransferConfig,
  isBankTransferOperational,
} from "@/lib/payments/bank-config";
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
import { createAuditLog } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/payments/config
 *
 * Retrieves current payment rail configuration and gateway status.
 * Requires `commerce.payments.view` capability.
 * Strictly redacts all gateway secret keys, shared secrets, and credentials.
 */
export async function GET() {
  const auth = await requireStaffCapability40("commerce.payments.view");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const [bankConfig, isBankOperational, siteSetting] = await Promise.all([
      getBankTransferConfig(),
      isBankTransferOperational(),
      prisma.siteSetting.findUnique({
        where: { id: "default" },
        select: {
          discordSupportUrl: true,
          discordInviteUrl: true,
          paymentTicketInstructions: true,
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

    return NextResponse.json({
      success: true,
      bankTransfer: {
        ...bankConfig,
        isOperational: isBankOperational,
      },
      automatedRails: {
        WALLET: {
          id: "WALLET",
          name: "Edclipse Wallet",
          enabled: true,
          operational: true,
          description: "Internal ledger balance checkout",
        },
        CARD: {
          id: "CARD",
          name: "Credit / Debit Card (Safepay)",
          enabled: safepayConfig.enabled,
          configured: safepayConfigured,
          operational: safepayOperational,
          environment: safepayConfig.environment,
          description: "Card checkout via Safepay checkout components",
        },
        CRYPTO: {
          id: "CRYPTO",
          name: "Cryptocurrency (NOWPayments)",
          enabled: nowpaymentsConfig.enabled,
          configured: nowpaymentsConfigured,
          operational: nowpaymentsOperational,
          environment: nowpaymentsConfig.environment,
          description: "Crypto checkout via NOWPayments hosted gateway",
        },
      },
      supportFallback: {
        discordSupportUrl: siteSetting?.discordSupportUrl || "https://discord.gg/edclipse",
        discordInviteUrl: siteSetting?.discordInviteUrl || "https://discord.gg/edclipse",
        paymentTicketInstructions: siteSetting?.paymentTicketInstructions || "Provide Order ID and attach payment receipt.",
        paymentInstructions: siteSetting?.paymentInstructions || "Transfer to the official account and upload receipt.",
      },
    });
  } catch (err: any) {
    console.error("[Admin Payments Config] Failed to fetch payment config:", err);
    return NextResponse.json(
      { error: "Failed to retrieve payment configuration." },
      { status: 500 }
    );
  }
}

/**
 * PUT /api/admin/payments/config
 *
 * Updates bank transfer configuration and support instructions.
 * Requires `commerce.payments.edit_details` capability.
 */
export async function PUT(req: Request) {
  const auth = await requireStaffCapability40("commerce.payments.edit_details");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const {
      bankTransferEnabled,
      bankName,
      bankAccountTitle,
      bankAccountNumber,
      bankIban,
      bankSwiftCode,
      bankRaastId,
      paymentInstructions,
      paymentTicketInstructions,
      discordSupportUrl,
    } = body;

    // 1. Update bank transfer configuration: only include fields explicitly provided in body
    const configUpdate: Partial<BankTransferConfig> = {};

    if (bankTransferEnabled !== undefined && typeof bankTransferEnabled === "boolean") {
      configUpdate.bankTransferEnabled = bankTransferEnabled;
    }
    if (bankName !== undefined) {
      configUpdate.bankName = typeof bankName === "string" && bankName.trim() ? bankName.trim() : null;
    }
    if (bankAccountTitle !== undefined) {
      configUpdate.bankAccountTitle = typeof bankAccountTitle === "string" && bankAccountTitle.trim() ? bankAccountTitle.trim() : null;
    }
    if (bankAccountNumber !== undefined) {
      configUpdate.bankAccountNumber = typeof bankAccountNumber === "string" && bankAccountNumber.trim() ? bankAccountNumber.trim() : null;
    }
    if (bankIban !== undefined) {
      configUpdate.bankIban = typeof bankIban === "string" && bankIban.trim() ? bankIban.trim().toUpperCase() : null;
    }
    if (bankSwiftCode !== undefined) {
      configUpdate.bankSwiftCode = typeof bankSwiftCode === "string" && bankSwiftCode.trim() ? bankSwiftCode.trim().toUpperCase() : null;
    }
    if (bankRaastId !== undefined) {
      configUpdate.bankRaastId = typeof bankRaastId === "string" && bankRaastId.trim() ? bankRaastId.trim() : null;
    }
    if (paymentInstructions !== undefined) {
      configUpdate.paymentInstructions = typeof paymentInstructions === "string" && paymentInstructions.trim() ? paymentInstructions.trim() : null;
    }

    if (Object.keys(configUpdate).length > 0) {
      await updateBankTransferConfig(auth.user.id, configUpdate);
    }

    // 2. Update discord & ticket instructions if provided
    if (paymentTicketInstructions !== undefined || discordSupportUrl !== undefined) {
      await prisma.siteSetting.upsert({
        where: { id: "default" },
        create: {
          id: "default",
          paymentTicketInstructions: typeof paymentTicketInstructions === "string" ? paymentTicketInstructions.trim() : null,
          discordSupportUrl: typeof discordSupportUrl === "string" ? discordSupportUrl.trim() : "https://discord.gg/edclipse",
        },
        update: {
          ...(typeof paymentTicketInstructions === "string" && { paymentTicketInstructions: paymentTicketInstructions.trim() }),
          ...(typeof discordSupportUrl === "string" && { discordSupportUrl: discordSupportUrl.trim() }),
        },
      });

      await createAuditLog({
        action: "PAYMENT_SUPPORT_CONFIG_UPDATED",
        adminId: auth.user.id,
        metadata: {
          updatedBy: auth.user.email,
        },
      });
    }

    const updatedBank = await getBankTransferConfig();
    const operational = await isBankTransferOperational();

    return NextResponse.json({
      success: true,
      message: "Payment configuration updated successfully.",
      bankTransfer: {
        ...updatedBank,
        isOperational: operational,
      },
    });
  } catch (err: any) {
    console.error("[Admin Payments Config] Failed to update payment config:", err);
    return NextResponse.json(
      { error: "Failed to update payment configuration." },
      { status: 500 }
    );
  }
}
