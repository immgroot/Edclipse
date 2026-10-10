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
import {
  CatalogMethodKey,
  classifyBankAccountSubMethod,
  evaluatePaymentMethodsCatalog,
} from "../availability";
import { formatMoney } from "../regional";

/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.3 — MANUAL BANK & LOCAL TRANSFER ADAPTER
 * ============================================================================
 *
 * Implements the standard PaymentProviderAdapter contract for direct manual
 * bank wire, IBAN, UPI, ACH, Raast, JazzCash, Easypaisa, and SadaPay transfers
 * across USD, PKR, and INR:
 * - Enforces granular method+currency availability controls (AVAILABLE,
 *   COMING_SOON, UNDER_MAINTENANCE, CURRENTLY_UNAVAILABLE, HIDDEN).
 * - Supports same-currency settlement (PKR->PKR, USD->USD, INR->INR) AND
 *   server-validated cross-currency settlement for USD-priced orders into
 *   verified PKR/INR local receiving accounts.
 * - Creates an immutable bank account & FX quote snapshot on every attempt.
 */
export class ManualBankTransferAdapter implements PaymentProviderAdapter {
  readonly providerName = "MANUAL_BANK_TRANSFER" as const;
  readonly supportedMethods = ["BANK_TRANSFER"] as const;

  async createPayment(intent: PaymentIntent, dbClient: any = prisma): Promise<PaymentCreationResult> {
    const orderCurrency = (intent.currency || "USD").toUpperCase();
    const requestedBankAccountId =
      intent.bankAccountId || (intent.metadata?.bankAccountId as string | undefined);
    const requestedSubMethod =
      (intent.subMethod || (intent.metadata?.subMethod as string | undefined)) as
        | CatalogMethodKey
        | undefined;

    const evalRes = await evaluatePaymentMethodsCatalog(
      {
        purpose: intent.purpose,
        baseCurrency: orderCurrency,
        baseAmountMinor: intent.amountMinor,
        manualPricePKRMinor:
          typeof intent.metadata?.manualPricePKRMinor === "number"
            ? intent.metadata.manualPricePKRMinor
            : null,
        manualPriceINRMinor:
          typeof intent.metadata?.manualPriceINRMinor === "number"
            ? intent.metadata.manualPriceINRMinor
            : null,
      },
      dbClient
    );

    if (!evalRes.bankConfig.bankTransferEnabled) {
      return {
        success: false,
        status: "FAILED",
        error: `Manual Bank Transfer is currently disabled. Please select another payment method.`,
        code: "BANK_TRANSFER_DISABLED",
      };
    }

    // If a specific subMethod was requested, verify its availability status first
    if (requestedSubMethod) {
      const subMethodEntry = evalRes.catalog.find((m) => m.methodKey === requestedSubMethod);
      if (subMethodEntry && !subMethodEntry.available) {
        const statusCode =
          subMethodEntry.effectiveStatus === "UNDER_MAINTENANCE"
            ? "METHOD_UNDER_MAINTENANCE"
            : subMethodEntry.effectiveStatus === "COMING_SOON"
            ? "METHOD_COMING_SOON"
            : "METHOD_NOT_AVAILABLE";
        return {
          success: false,
          status: "FAILED",
          error: subMethodEntry.publicMessage || `${subMethodEntry.displayName} is not available.`,
          code: statusCode,
        };
      }
    }

    // Resolve the target bank account from settlementBankAccounts (which includes both
    // direct currency-matched accounts and valid cross-currency settlement accounts for USD orders)
    const eligibleSettlementAccounts = evalRes.settlementBankAccounts;

    let chosenAccount = eligibleSettlementAccounts[0];

    if (requestedBankAccountId && requestedBankAccountId !== "legacy-default") {
      // Check if the account exists in DB to provide an accurate error if its subMethod is disabled or currency mismatches
      const allAccounts = await getEligibleBankAccountsForCurrency(undefined, dbClient);
      const rawAcc = allAccounts.find((a) => a.id === requestedBankAccountId);
      if (rawAcc) {
        const accSubMethod = classifyBankAccountSubMethod(rawAcc);
        const subMethodEntry = evalRes.catalog.find((m) => m.methodKey === accSubMethod);
        if (subMethodEntry && !subMethodEntry.available) {
          // If it's unavailable because of a non-USD base order trying to use a different currency account
          if (orderCurrency !== "USD" && rawAcc.currency.toUpperCase() !== orderCurrency) {
            return {
              success: false,
              status: "FAILED",
              error: `Selected bank account is denominated in ${rawAcc.currency}, which does not match order currency ${orderCurrency}.`,
              code: "INVALID_BANK_ACCOUNT_SELECTION",
            };
          }
          const statusCode =
            subMethodEntry.effectiveStatus === "UNDER_MAINTENANCE"
              ? "METHOD_UNDER_MAINTENANCE"
              : subMethodEntry.effectiveStatus === "COMING_SOON"
              ? "METHOD_COMING_SOON"
              : "METHOD_NOT_AVAILABLE";
          return {
            success: false,
            status: "FAILED",
            error: subMethodEntry.publicMessage || `${subMethodEntry.displayName} is not available.`,
            code: statusCode,
          };
        }
      }

      const matched = eligibleSettlementAccounts.find((a) => a.id === requestedBankAccountId);
      if (!matched) {
        return {
          success: false,
          status: "FAILED",
          error: `Selected bank account is not available, disabled, archived, or does not support ${orderCurrency} settlements.`,
          code: "INVALID_BANK_ACCOUNT_SELECTION",
        };
      }
      chosenAccount = matched;
    } else if (requestedSubMethod) {
      const subMatched = eligibleSettlementAccounts.filter(
        (a) => a.subMethodKey === requestedSubMethod
      );
      if (subMatched.length === 0) {
        return {
          success: false,
          status: "FAILED",
          error: `No eligible receiving account is currently active for ${requestedSubMethod}.`,
          code: "METHOD_NOT_AVAILABLE",
        };
      }
      chosenAccount = subMatched.find((a) => a.isDefault) || subMatched[0];
    } else {
      // Prefer direct same-currency account if available; otherwise use default settlement account (e.g. PKR for USD order)
      const sameCurrAccounts = eligibleSettlementAccounts.filter(
        (a) => a.currency.toUpperCase() === orderCurrency
      );
      if (sameCurrAccounts.length > 0) {
        chosenAccount = sameCurrAccounts.find((a) => a.isDefault) || sameCurrAccounts[0];
      } else if (eligibleSettlementAccounts.length > 0) {
        chosenAccount =
          eligibleSettlementAccounts.find((a) => a.isDefault) || eligibleSettlementAccounts[0];
      }
    }

    if (!chosenAccount) {
      // Legacy fallback check when zero BankAccount rows exist and legacy SiteSetting is configured
      const isLegacyOp = await isBankTransferOperational(orderCurrency, dbClient);
      if (!isLegacyOp) {
        return {
          success: false,
          status: "FAILED",
          error: `Manual Bank Transfer is currently unavailable for ${orderCurrency}. Please select another payment method.`,
          code: "BANK_TRANSFER_DISABLED",
        };
      }
    }

    const targetAccountCurrency = chosenAccount ? chosenAccount.currency : orderCurrency;
    const instructions = await getStudentBankInstructions(
      intent.orderNumber,
      {
        currency: targetAccountCurrency,
        bankAccountId: chosenAccount?.id || requestedBankAccountId || undefined,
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

    const quote = chosenAccount?.settlementQuote || {
      isCrossCurrency: false,
      baseAmountMinor: intent.amountMinor,
      baseCurrency: orderCurrency,
      formattedBaseAmount: formatMoney({ amountMinor: intent.amountMinor, currency: orderCurrency }),
      settlementAmountMinor: intent.amountMinor,
      settlementCurrency: instructions.currency,
      formattedSettlementAmount: formatMoney({
        amountMinor: intent.amountMinor,
        currency: instructions.currency,
      }),
      fxRate: 1,
      fxRateMicros: 1_000_000,
      fxRateSource: "SAME_CURRENCY",
      fxRoundingMode: "EXACT_MINOR" as const,
      quoteExpiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    };

    const resolvedSubMethod: CatalogMethodKey =
      chosenAccount?.subMethodKey ||
      classifyBankAccountSubMethod({
        currency: instructions.currency,
        localMethod: instructions.localMethod,
        bankName: instructions.bankName,
        nickname: instructions.nickname,
      });

    const instructionSnapshot = {
      bankAccountId: instructions.bankAccountId || null,
      subMethod: resolvedSubMethod,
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
      amountMinor: quote.settlementAmountMinor,
      baseAmountMinor: quote.baseAmountMinor,
      baseCurrency: quote.baseCurrency,
       formattedBaseAmount: quote.formattedBaseAmount,
      settlementAmountMinor: quote.settlementAmountMinor,
      settlementCurrency: quote.settlementCurrency,
      formattedSettlementAmount: quote.formattedSettlementAmount,
      isCrossCurrency: quote.isCrossCurrency,
      fxRate: quote.fxRate,
      fxRateMicros: quote.fxRateMicros,
      fxRateSource: quote.fxRateSource,
      fxRoundingMode: quote.fxRoundingMode,
      quoteExpiresAt: quote.quoteExpiresAt,
      paymentReference: intent.orderNumber,
      narrativeInstructions: instructions.instructions,
      snapshottedAt: new Date().toISOString(),
    };

    return {
      success: true,
      status: "AWAITING_PAYMENT",
      providerPaymentId: intent.orderNumber,
      subMethod: resolvedSubMethod,
      bankAccountId:
        instructions.bankAccountId && instructions.bankAccountId !== "legacy-default"
          ? instructions.bankAccountId
          : null,
      bankAccountSnapshot: instructionSnapshot,
      instructions: instructionSnapshot,
      settlementQuote: quote,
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
