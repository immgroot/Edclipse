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
  isValidBankTransferSubMethod,
} from "../availability";
import { formatMoney } from "../regional";

function resolveUnavailableMethodErrorCode(entry: {
  effectiveStatus: string;
  readinessCode: string;
}): string {
  if (entry.effectiveStatus === "HIDDEN") return "METHOD_HIDDEN";
  if (entry.effectiveStatus === "UNDER_MAINTENANCE") return "METHOD_UNDER_MAINTENANCE";
  if (entry.effectiveStatus === "COMING_SOON") return "METHOD_COMING_SOON";
  if (
    entry.readinessCode.startsWith("FX_") ||
    entry.readinessCode === "CROSS_CURRENCY_UNSUPPORTED_BASE"
  ) {
    return entry.readinessCode;
  }
  return "METHOD_UNAVAILABLE";
}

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
    const rawSubMethod =
      intent.subMethod !== undefined ? intent.subMethod : intent.metadata?.subMethod;

    // 1. Strictly validate subMethod identifier if provided
    let requestedSubMethod: CatalogMethodKey | undefined = undefined;
    if (rawSubMethod !== undefined && rawSubMethod !== null && rawSubMethod !== "") {
      if (!isValidBankTransferSubMethod(rawSubMethod)) {
        return {
          success: false,
          status: "FAILED",
          error: `Invalid or unsupported bank transfer subMethod "${String(rawSubMethod)}".`,
          code: "INVALID_SUB_METHOD",
        };
      }
      requestedSubMethod = rawSubMethod;
    }

    // 2. Resolve manual regional prices from intent.metadata or Order's product so displayed
    //    checkout quotes and created attempts always use the exact same validated amount.
    let manualPricePKRMinor: number | null =
      typeof intent.metadata?.manualPricePKRMinor === "number"
        ? intent.metadata.manualPricePKRMinor
        : null;
    let manualPriceINRMinor: number | null =
      typeof intent.metadata?.manualPriceINRMinor === "number"
        ? intent.metadata.manualPriceINRMinor
        : null;

    if (manualPricePKRMinor === null && manualPriceINRMinor === null && intent.orderId && dbClient.order) {
      const orderWithProduct = await dbClient.order
        .findUnique({
          where: { id: intent.orderId },
          select: {
            course: { select: { pricePKRMinor: true, priceINRMinor: true } },
            tier: { select: { pricePKRMinor: true, priceINRMinor: true } },
          },
        })
        .catch(() => null);
      if (orderWithProduct) {
        manualPricePKRMinor =
          orderWithProduct.course?.pricePKRMinor ?? orderWithProduct.tier?.pricePKRMinor ?? null;
        manualPriceINRMinor =
          orderWithProduct.course?.priceINRMinor ?? orderWithProduct.tier?.priceINRMinor ?? null;
      }
    }

    const evalRes = await evaluatePaymentMethodsCatalog(
      {
        purpose: intent.purpose,
        baseCurrency: orderCurrency,
        baseAmountMinor: intent.amountMinor,
        manualPricePKRMinor,
        manualPriceINRMinor,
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

    // 3. If a specific subMethod was requested, verify its availability status first
    if (requestedSubMethod) {
      const subMethodEntry = evalRes.catalog.find((m) => m.methodKey === requestedSubMethod);
      if (!subMethodEntry) {
        return {
          success: false,
          status: "FAILED",
          error: `Unknown bank transfer subMethod "${requestedSubMethod}".`,
          code: "INVALID_SUB_METHOD",
        };
      }
      if (!subMethodEntry.available || subMethodEntry.effectiveStatus !== "AVAILABLE") {
        return {
          success: false,
          status: "FAILED",
          error: subMethodEntry.publicMessage || `${subMethodEntry.displayName} is not available.`,
          code: resolveUnavailableMethodErrorCode(subMethodEntry),
        };
      }
    }

    // 4. Resolve the target bank account from settlementBankAccounts
    const eligibleSettlementAccounts = evalRes.settlementBankAccounts;
    const allEnabledVerifiedAccounts = await getEligibleBankAccountsForCurrency(
      undefined,
      dbClient
    ).catch(() => []);

    let chosenAccount = eligibleSettlementAccounts[0];

    if (requestedBankAccountId && requestedBankAccountId !== "legacy-default") {
      const rawAcc = allEnabledVerifiedAccounts.find((a) => a.id === requestedBankAccountId);
      if (!rawAcc) {
        return {
          success: false,
          status: "FAILED",
          error: `Selected bank account is not available, disabled, archived, or currency-unverified.`,
          code: "INVALID_BANK_ACCOUNT_SELECTION",
        };
      }

      const accSubMethod = classifyBankAccountSubMethod(rawAcc);
      if (requestedSubMethod && accSubMethod !== requestedSubMethod) {
        return {
          success: false,
          status: "FAILED",
          error: `Selected bank account belongs to "${accSubMethod}", which does not match requested payment method "${requestedSubMethod}".`,
          code: "SUB_METHOD_ACCOUNT_MISMATCH",
        };
      }

      const subMethodEntry = evalRes.catalog.find((m) => m.methodKey === accSubMethod);
      if (subMethodEntry && (!subMethodEntry.available || subMethodEntry.effectiveStatus !== "AVAILABLE")) {
        if (orderCurrency !== "USD" && rawAcc.currency.toUpperCase() !== orderCurrency) {
          return {
            success: false,
            status: "FAILED",
            error: `Selected bank account is denominated in ${rawAcc.currency}, which does not match order currency ${orderCurrency}.`,
            code: "INVALID_BANK_ACCOUNT_SELECTION",
          };
        }
        return {
          success: false,
          status: "FAILED",
          error: subMethodEntry.publicMessage || `${subMethodEntry.displayName} is not available.`,
          code: resolveUnavailableMethodErrorCode(subMethodEntry),
        };
      }

      const matched = eligibleSettlementAccounts.find((a) => a.id === requestedBankAccountId);
      if (!matched) {
        return {
          success: false,
          status: "FAILED",
          error: `Selected bank account is not available for ${orderCurrency} settlements.`,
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
          code: "METHOD_UNAVAILABLE",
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
      // If an enabled bank account exists in another currency for a USD order, surface the exact FX / availability reason
      if (orderCurrency === "USD" && allEnabledVerifiedAccounts.length > 0) {
        const candidateSubKey = classifyBankAccountSubMethod(allEnabledVerifiedAccounts[0]);
        const candidateEntry = evalRes.catalog.find((m) => m.methodKey === candidateSubKey);
        if (candidateEntry) {
          return {
            success: false,
            status: "FAILED",
            error:
              candidateEntry.publicMessage ||
              candidateEntry.readinessReason ||
              `Bank transfer settlement is currently unavailable for ${orderCurrency}.`,
            code: resolveUnavailableMethodErrorCode(candidateEntry),
          };
        }
      }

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

    if (
      instructions.currency.toUpperCase() !== orderCurrency &&
      !chosenAccount?.settlementQuote
    ) {
      return {
        success: false,
        status: "FAILED",
        error: `Cross-currency settlement from ${orderCurrency} to ${instructions.currency} requires a valid configured FX quote.`,
        code: "FX_RATE_MISSING",
      };
    }

    const quote = chosenAccount?.settlementQuote || {
      isCrossCurrency: false,
      baseAmountMinor: intent.amountMinor,
      baseCurrency: orderCurrency,
      formattedBaseAmount: formatMoney({ amountMinor: intent.amountMinor, currency: orderCurrency }),
      baseFormatted: formatMoney({ amountMinor: intent.amountMinor, currency: orderCurrency }),
      settlementAmountMinor: intent.amountMinor,
      settlementCurrency: instructions.currency,
      formattedSettlementAmount: formatMoney({
        amountMinor: intent.amountMinor,
        currency: instructions.currency,
      }),
      settlementFormatted: formatMoney({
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
