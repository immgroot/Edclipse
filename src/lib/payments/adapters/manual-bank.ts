import { prisma } from "@/lib/db";
import type { PaymentProviderAdapter } from "./base";
import {
  PaymentIntent,
  PaymentCreationResult,
  WebhookVerificationResult,
  PaymentAttemptStatus,
} from "../types-5-0";
import {
  getStudentBankInstructions,
  isBankTransferOperational,
  getEligibleBankAccountsForCurrency,
} from "../bank-config";

/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.2 — MANUAL BANK TRANSFER ADAPTER (MULTI-ACCOUNT)
 * ============================================================================
 *
 * Implements the standard PaymentProviderAdapter contract for direct manual
 * bank wire, IBAN, UPI, ACH, and Raast transfers across USD, PKR, and INR.
 * Enforces currency-matching bank account selection and creates an immutable
 * bank account snapshot on every payment attempt.
 */
export class ManualBankTransferAdapter implements PaymentProviderAdapter {
  readonly providerName = "MANUAL_BANK_TRANSFER" as const;
  readonly supportedMethods = ["BANK_TRANSFER"] as const;

  /**
   * Generates bank transfer payment instructions, validates selected bank account
   * eligibility for the order currency, and returns an immutable snapshot.
   */
  async createPayment(intent: PaymentIntent, dbClient: any = prisma): Promise<PaymentCreationResult> {
    const orderCurrency = (intent.currency || "USD").toUpperCase();
    const isOperational = await isBankTransferOperational(orderCurrency, dbClient);
    if (!isOperational) {
      return {
        success: false,
        status: "FAILED",
        error: `Manual Bank Transfer is currently unavailable for ${orderCurrency}. Please select another payment method.`,
        code: "BANK_TRANSFER_DISABLED",
      };
    }

    const requestedBankAccountId =
      intent.bankAccountId || (intent.metadata?.bankAccountId as string | undefined);

    if (requestedBankAccountId && requestedBankAccountId !== "legacy-default") {
      const eligibleForCurrency = await getEligibleBankAccountsForCurrency(orderCurrency, dbClient);
      const matched = eligibleForCurrency.find((a) => a.id === requestedBankAccountId);
      if (!matched) {
        return {
          success: false,
          status: "FAILED",
          error: `Selected bank account is not available, disabled, archived, or does not support ${orderCurrency} settlements.`,
          code: "INVALID_BANK_ACCOUNT_SELECTION",
        };
      }
    }

    const instructions = await getStudentBankInstructions(
      intent.orderNumber,
      {
        currency: orderCurrency,
        bankAccountId: requestedBankAccountId || undefined,
      },
      dbClient
    );

    if (!instructions) {
      return {
        success: false,
        status: "FAILED",
        error: "Failed to resolve eligible banking instructions for this currency.",
        code: "BANK_INSTRUCTIONS_ERROR",
      };
    }

    const instructionSnapshot = {
      bankAccountId: instructions.bankAccountId || null,
      nickname: instructions.nickname || null,
      bankName: instructions.bankName,
      accountTitle: instructions.accountTitle,
      accountNumber: instructions.accountNumber,
      iban: instructions.iban,
      swiftCode: instructions.swiftCode,
      raastId: instructions.raastId,
      routingNumber: instructions.routingNumber || null,
      localMethod: instructions.localMethod || null,
      currency: instructions.currency,
      amountMinor: intent.amountMinor,
      paymentReference: intent.orderNumber,
      narrativeInstructions: instructions.instructions,
      snapshottedAt: new Date().toISOString(),
    };

    return {
      success: true,
      status: "AWAITING_PAYMENT",
      providerPaymentId: intent.orderNumber,
      bankAccountId:
        instructions.bankAccountId && instructions.bankAccountId !== "legacy-default"
          ? instructions.bankAccountId
          : null,
      bankAccountSnapshot: instructionSnapshot,
      instructions: instructionSnapshot,
    };
  }

  /**
   * Manual bank transfers do NOT possess automated inbound webhooks.
   * Any webhook assertion to this adapter fails closed.
   */
  async verifyWebhook(
    rawBody: string,
    headers: Record<string, string>
  ): Promise<WebhookVerificationResult> {
    return {
      isValid: false,
      provider: "MANUAL_BANK_TRANSFER",
      eventId: "manual-no-webhook",
      eventType: "NONE",
      normalizedStatus: "PENDING",
      sanitizedPayload: {},
      error: "MANUAL_BANK_TRANSFER_HAS_NO_WEBHOOK: Bank transfers are verified by authenticated staff review.",
    };
  }

  /**
   * Retrieves payment status from the database.
   */
  async getPaymentStatus(providerPaymentId: string): Promise<{
    status: PaymentAttemptStatus;
    amountPaidMinor?: number;
    paidCurrency?: string;
  }> {
    const attempt = await prisma.paymentAttempt.findFirst({
      where: {
        provider: "MANUAL_BANK_TRANSFER",
        providerPaymentId,
      },
      select: {
        status: true,
        paidAmountMinor: true,
        paidCurrency: true,
      },
    });

    return {
      status: (attempt?.status as PaymentAttemptStatus) || "PENDING",
      amountPaidMinor: attempt?.paidAmountMinor || undefined,
      paidCurrency: attempt?.paidCurrency || undefined,
    };
  }
}

export const manualBankTransferAdapter = new ManualBankTransferAdapter();
