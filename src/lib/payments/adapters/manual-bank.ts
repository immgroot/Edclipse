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
} from "../bank-config";

/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.0B — MANUAL BANK TRANSFER ADAPTER
 * ============================================================================
 *
 * Implements the standard PaymentProviderAdapter contract for direct manual
 * bank wire, IBAN, and Raast transfers.
 */
export class ManualBankTransferAdapter implements PaymentProviderAdapter {
  readonly providerName = "MANUAL_BANK_TRANSFER" as const;
  readonly supportedMethods = ["BANK_TRANSFER"] as const;

  /**
   * Generates bank transfer payment instructions and binds the authoritative order reference.
   */
  async createPayment(intent: PaymentIntent, dbClient: any = prisma): Promise<PaymentCreationResult> {
    const isOperational = await isBankTransferOperational(dbClient);
    if (!isOperational) {
      return {
        success: false,
        status: "FAILED",
        error: "Manual Bank Transfer is currently unavailable. Please select another payment method.",
        code: "BANK_TRANSFER_DISABLED",
      };
    }

    const instructions = await getStudentBankInstructions(intent.orderNumber, dbClient);
    if (!instructions) {
      return {
        success: false,
        status: "FAILED",
        error: "Failed to resolve banking instructions.",
        code: "BANK_INSTRUCTIONS_ERROR",
      };
    }

    return {
      success: true,
      status: "AWAITING_PAYMENT",
      providerPaymentId: intent.orderNumber,
      instructions: {
        bankName: instructions.bankName,
        accountTitle: instructions.accountTitle,
        accountNumber: instructions.accountNumber,
        iban: instructions.iban,
        swiftCode: instructions.swiftCode,
        raastId: instructions.raastId,
        paymentReference: intent.orderNumber,
        narrativeInstructions: instructions.instructions,
      },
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
