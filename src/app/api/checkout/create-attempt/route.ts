import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser } from "@/lib/auth-server";
import { createPaymentAttempt } from "@/lib/payments/order-service-5-0";
import { fulfillConfirmedPayment } from "@/lib/payments/fulfillment-service-5-0";
import { manualBankTransferAdapter } from "@/lib/payments/adapters/manual-bank";
import { safepayAdapter } from "@/lib/payments/adapters/safepay";
import { nowpaymentsAdapter } from "@/lib/payments/adapters/nowpayments";
import { telegramStarsAdapter } from "@/lib/payments/adapters/telegram-stars";
import { debitUserWallet, getUserWalletBalance } from "@/lib/wallet";
import { PaymentMethod } from "@/lib/payments/types-5-0";
import { sanitizePayloadToString } from "@/lib/payments/sanitizer";
import {
  classifyBankAccountSubMethod,
  evaluatePaymentMethodsCatalog,
  isValidBankTransferSubMethod,
  PaymentMethodKey,
} from "@/lib/payments/availability";
import { formatMicrosToRateNumber, formatMoney } from "@/lib/payments/regional";

export const dynamic = "force-dynamic";

function mapAvailabilityStatusToErrorCode(status: string, readinessCode?: string): string {
  if (status === "COMING_SOON") return "METHOD_COMING_SOON";
  if (status === "UNDER_MAINTENANCE") return "METHOD_UNDER_MAINTENANCE";
  if (status === "HIDDEN") return "METHOD_HIDDEN";
  if (readinessCode === "CURRENCY_MISMATCH") return "CURRENCY_MISMATCH";
  if (readinessCode === "WALLET_CURRENCY_MISMATCH") return "WALLET_CURRENCY_MISMATCH";
  if (
    readinessCode &&
    (readinessCode.startsWith("FX_") || readinessCode === "CROSS_CURRENCY_UNSUPPORTED_BASE")
  ) {
    return readinessCode;
  }
  return "METHOD_UNAVAILABLE";
}

/**
 * POST /api/checkout/create-attempt
 *
 * Initiates a PaymentAttempt on an existing pending Order for the student's chosen payment method:
 * - "WALLET": Instant internal atomic wallet debit + fulfillment
 * - "BANK_TRANSFER": Generates official bank instructions for the selected (or default)
 *   eligible bank account matching the order's checkout/settlement currency,
 *   snapshots the bank account + FX quote immutably, and transitions attempt to AWAITING_PAYMENT
 * - "CARD": Creates a Safepay checkout session and returns redirectUrl
 * - "CRYPTO": Creates a NOWPayments invoice and returns redirectUrl
 * - "TELEGRAM_STARS": Disabled by default unless Telegram Bot / Mini App is configured
 */
export async function POST(req: Request) {
  try {
    const { user, error } = await requireActiveUser();
    if (error || !user) {
      const status = error === "ACCOUNT_PENDING" ? 403 : 401;
      return NextResponse.json({ error: error || "Unauthorized" }, { status });
    }

    const body = await req.json().catch(() => ({}));
    const { orderId, method, bankAccountId, subMethod } = body as {
      orderId?: string;
      method?: PaymentMethod;
      bankAccountId?: string;
      subMethod?: PaymentMethodKey;
      refreshQuote?: boolean;
    };
    const refreshQuote = body?.refreshQuote === true;

    if (!orderId || !method) {
      return NextResponse.json(
        { error: "Both orderId and payment method are required.", code: "MISSING_PARAMETERS" },
        { status: 400 }
      );
    }

    const validMethods = ["WALLET", "BANK_TRANSFER", "CARD", "CRYPTO", "TELEGRAM_STARS"];
    if (!validMethods.includes(method)) {
      return NextResponse.json(
        { error: `Invalid payment method "${String(method)}".`, code: "INVALID_PAYMENT_METHOD" },
        { status: 400 }
      );
    }

    // 1. Fetch Order (with product regional prices) and verify ownership
    const order = await prisma.order.findFirst({
      where: {
        OR: [{ id: orderId }, { orderNumber: orderId }],
      },
      include: {
        course: {
          select: { priceMinor: true, pricePKRMinor: true, priceINRMinor: true },
        },
        tier: {
          select: { priceMinor: true, pricePKRMinor: true, priceINRMinor: true },
        },
        paymentAttempts: {
          orderBy: { attemptNumber: "desc" },
        },
      },
    });

    if (!order) {
      return NextResponse.json(
        { error: "Order not found.", code: "ORDER_NOT_FOUND" },
        { status: 404 }
      );
    }

    // Strict IDOR protection
    if (order.userId !== user.id) {
      return NextResponse.json(
        { error: "You do not have permission to access this order.", code: "UNAUTHORIZED_ORDER_ACCESS" },
        { status: 403 }
      );
    }

    if (order.status === "FULFILLED" || order.status === "PAID") {
      return NextResponse.json(
        { error: "This order has already been paid and fulfilled.", code: "ALREADY_FULFILLED" },
        { status: 400 }
      );
    }

    if (["CANCELLED", "EXPIRED", "REFUNDED"].includes(order.status)) {
      return NextResponse.json(
        { error: `Cannot initiate payment for an order in ${order.status} status.`, code: "ORDER_NOT_PAYABLE" },
        { status: 400 }
      );
    }

    if (order.expiresAt && new Date() > order.expiresAt) {
      await prisma.order.update({
        where: { id: order.id },
        data: { status: "EXPIRED" },
      });
      return NextResponse.json(
        { error: "This order has expired. Please start a new checkout.", code: "ORDER_EXPIRED" },
        { status: 400 }
      );
    }

    const manualPricePKRMinor =
      order.course?.pricePKRMinor ?? order.tier?.pricePKRMinor ?? null;
    const manualPriceINRMinor =
      order.course?.priceINRMinor ?? order.tier?.priceINRMinor ?? null;
    const activeSettlementCurrency = (
      order.settlementCurrency || order.currency
    ).toUpperCase();

    const isManualRegionalOrder =
      (String(order.fxRateSource || "").startsWith("MANUAL_") ||
        String(order.fxRateSource || "").endsWith("_OVERRIDE")) &&
      Boolean(order.course?.priceMinor || order.tier?.priceMinor);
    const evalBaseCurrency = isManualRegionalOrder ? "USD" : order.currency;
    const evalBaseAmountMinor = isManualRegionalOrder
      ? order.course?.priceMinor ?? order.tier?.priceMinor ?? order.amountMinor
      : order.amountMinor;

    const walletInfo = await getUserWalletBalance(user.id);
    const userWalletCurrency = (walletInfo.currency || "USD").toUpperCase();

    // Evaluate Payment 5.3.1 method availability catalog for this order's settlement currency
    const catalogEval = await evaluatePaymentMethodsCatalog({
      purpose: order.purpose as any,
      baseCurrency: evalBaseCurrency,
      selectedCurrency: activeSettlementCurrency,
      userWalletCurrency,
      baseAmountMinor: evalBaseAmountMinor,
      manualPricePKRMinor,
      manualPriceINRMinor,
      productId: order.courseId || order.tierId || order.offerId || null,
    });

    // Strict validation of subMethod if supplied on any request
    if (subMethod !== undefined && subMethod !== null && String(subMethod) !== "") {
      if (typeof subMethod !== "string") {
        return NextResponse.json(
          { error: "Invalid payment subMethod identifier.", code: "INVALID_SUB_METHOD" },
          { status: 400 }
        );
      }
      const catalogEntry = catalogEval.catalog.find((m) => m.key === subMethod);
      if (!catalogEntry) {
        return NextResponse.json(
          { error: `Unknown payment subMethod "${subMethod}".`, code: "INVALID_SUB_METHOD" },
          { status: 400 }
        );
      }
      if (catalogEntry.method !== method) {
        return NextResponse.json(
          {
            error: `Payment subMethod "${subMethod}" belongs to "${catalogEntry.method}" and cannot be used with "${method}".`,
            code: "SUB_METHOD_MISMATCH",
          },
          { status: 400 }
        );
      }
    }

    // ========================================================================
    // PATH A: INTERNAL WALLET PAYMENT ("WALLET")
    // ========================================================================
    if (method === "WALLET") {
      if (order.purpose === "WALLET_TOP_UP") {
        return NextResponse.json(
          { error: "Cannot pay for a wallet top-up using wallet balance.", code: "INVALID_METHOD_FOR_PURPOSE" },
          { status: 400 }
        );
      }

      const walletCatalogEntry =
        catalogEval.catalog.find((m) => m.method === "WALLET" && m.currency === order.currency.toUpperCase()) ||
        catalogEval.catalog.find((m) => m.key === `WALLET_${order.currency.toUpperCase()}`) ||
        catalogEval.catalog.find((m) => m.method === "WALLET");

      if (walletCatalogEntry && (!walletCatalogEntry.available || walletCatalogEntry.effectiveStatus !== "AVAILABLE")) {
        return NextResponse.json(
          {
            error: walletCatalogEntry.publicMessage || "Edclipse Wallet is currently unavailable.",
            code: mapAvailabilityStatusToErrorCode(
              walletCatalogEntry.effectiveStatus,
              walletCatalogEntry.readinessCode
            ),
            availabilityStatus: walletCatalogEntry.effectiveStatus,
          },
          { status: 400 }
        );
      }

      if (order.currency.toUpperCase() !== userWalletCurrency) {
        return NextResponse.json(
          {
            error: `Cannot pay for a ${order.currency} order using ${userWalletCurrency} wallet balance.`,
            code: "WALLET_CURRENCY_MISMATCH",
          },
          { status: 400 }
        );
      }
      if (walletInfo.walletBalanceMinor < order.amountMinor) {
        return NextResponse.json(
          {
            error: "Insufficient wallet balance to complete this purchase.",
            code: "INSUFFICIENT_WALLET_BALANCE",
            walletBalanceMinor: walletInfo.walletBalanceMinor,
            requiredMinor: order.amountMinor,
          },
          { status: 400 }
        );
      }

      const fulfillment = await prisma.$transaction(async (tx) => {
        // 1. Deterministic lock ordering: pessimistic row-level lock on User first
        const lockedUser = await tx.$queryRaw<Array<{ id: string; walletBalanceMinor: number }>>`
          SELECT id, "walletBalanceMinor" FROM "User" WHERE id = ${user.id} FOR UPDATE
        `;
        if (!lockedUser || lockedUser.length === 0) {
          throw new Error("USER_NOT_FOUND: User no longer exists.");
        }
        if (lockedUser[0].walletBalanceMinor < order.amountMinor) {
          throw new Error("INSUFFICIENT_WALLET_BALANCE: Insufficient funds in wallet.");
        }

        // 2. Pessimistic row-level lock on Order (lock failures throw, never swallowed)
        await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${order.id} FOR UPDATE`;

        const freshOrder = await tx.order.findUnique({ where: { id: order.id } });
        if (!freshOrder) {
          throw new Error("ORDER_NOT_FOUND: Order no longer exists.");
        }
        if (freshOrder.status === "FULFILLED" || freshOrder.status === "PAID") {
          return {
            alreadyFulfilled: true,
            attempt: order.paymentAttempts[0] || null,
            result: {
              success: true,
              alreadyFulfilled: true,
              orderId: freshOrder.id,
              orderNumber: freshOrder.orderNumber,
              orderStatus: freshOrder.status,
            },
          };
        }

        const attempt = await createPaymentAttempt(
          {
            orderId: order.id,
            method: "WALLET",
            subMethod: walletCatalogEntry?.subMethod || `WALLET_${order.currency.toUpperCase()}`,
            provider: "EDCLIPSE_WALLET",
            amountMinor: order.amountMinor,
            currency: order.currency,
            settlementAmountMinor: order.amountMinor,
            settlementCurrency: order.currency,
            providerPaymentId: `WAL-${order.orderNumber}-${Date.now()}`,
          },
          tx
        );

        await debitUserWallet({
          userId: user.id,
          amountMinor: order.amountMinor,
          currency: order.currency,
          type: order.purpose === "COURSE_PURCHASE" ? "COURSE_PURCHASE" : "SUBSCRIPTION_PURCHASE",
          source: "STUDENT_CHECKOUT",
          referenceId: order.id,
          description: `Wallet payment for ${order.productTitleSnapshot || order.purpose} (${order.orderNumber})`,
          tx,
        });

        const result = await fulfillConfirmedPayment(
          {
            orderId: order.id,
            paymentAttemptId: attempt.id,
            paidAmountMinor: order.amountMinor,
            paidCurrency: order.currency,
            confirmedBy: "INTERNAL_WALLET",
            confirmedByActorId: user.id,
          },
          tx
        );

        if (!result.success) {
          throw new Error(result.error || "Failed to fulfill wallet order.");
        }

        return { alreadyFulfilled: false, attempt, result };
      });

      if ((fulfillment.result as any)?.subscriptionPeriodId) {
        const { syncUserMembership } = await import("@/lib/subscription-resolver");
        await syncUserMembership(user.id).catch(() => {});
      }

      return NextResponse.json({
        success: true,
        status: "FULFILLED",
        orderStatus: "FULFILLED",
        attemptId: fulfillment.attempt?.id,
        fulfillment: fulfillment.result,
      });
    }

    // ========================================================================
    // PATH B: MANUAL BANK TRANSFER ("BANK_TRANSFER")
    // ========================================================================
    if (method === "BANK_TRANSFER") {
      // 1. Protect any attempt already UNDER_REVIEW (receipt uploaded for staff verification)
      const underReviewAttempt = order.paymentAttempts.find(
        (a) => a.method === "BANK_TRANSFER" && a.status === "UNDER_REVIEW"
      );

      if (underReviewAttempt) {
        const isModifyingUnderReview =
          refreshQuote ||
          Boolean(subMethod && underReviewAttempt.subMethod && subMethod !== underReviewAttempt.subMethod) ||
          Boolean(
            bankAccountId &&
              underReviewAttempt.bankAccountId &&
              bankAccountId !== underReviewAttempt.bankAccountId
          );

        if (isModifyingUnderReview) {
          return NextResponse.json(
            {
              error:
                "A payment receipt is already under staff review for this order. Its locked settlement quote and bank snapshot cannot be replaced while under review.",
              code: "ATTEMPT_UNDER_REVIEW",
            },
            { status: 409 }
          );
        }

        let snapshottedInstructions: any = null;
        if (underReviewAttempt.bankAccountSnapshot) {
          try {
            snapshottedInstructions = JSON.parse(underReviewAttempt.bankAccountSnapshot);
          } catch {}
        }

        return NextResponse.json({
          success: true,
          status: underReviewAttempt.status,
          attempt: {
            id: underReviewAttempt.id,
            attemptNumber: underReviewAttempt.attemptNumber,
            status: underReviewAttempt.status,
            subMethod: underReviewAttempt.subMethod,
            bankAccountId: underReviewAttempt.bankAccountId,
            amountMinor: underReviewAttempt.amountMinor,
            currency: underReviewAttempt.currency,
            settlementAmountMinor: underReviewAttempt.settlementAmountMinor,
            settlementCurrency: underReviewAttempt.settlementCurrency,
            receiptUrl: underReviewAttempt.receiptUrl,
            instructions: snapshottedInstructions,
          },
        });
      }

      // 2. Enforce global bank-transfer master kill switch
      if (!catalogEval.bankConfig.bankTransferEnabled) {
        return NextResponse.json(
          {
            error: "Manual Bank Transfer is currently disabled. Please select another payment method.",
            code: "BANK_TRANSFER_DISABLED",
          },
          { status: 400 }
        );
      }

      // 3. Strictly validate subMethod & bankAccountId
      let resolvedBankAccountId = bankAccountId || null;

      if (subMethod && !isValidBankTransferSubMethod(subMethod)) {
        return NextResponse.json(
          {
            error: `Invalid bank transfer subMethod "${String(subMethod)}".`,
            code: "INVALID_SUB_METHOD",
          },
          { status: 400 }
        );
      }

      if (bankAccountId && bankAccountId !== "legacy-default") {
        const rawBankAcc = await prisma.bankAccount.findUnique({
          where: { id: bankAccountId },
        });
        if (
          !rawBankAcc ||
          !rawBankAcc.isEnabled ||
          rawBankAcc.isArchived ||
          !rawBankAcc.currencyVerified
        ) {
          return NextResponse.json(
            {
              error:
                "Selected bank account is disabled, archived, currency-unverified, or does not exist.",
              code: "INVALID_BANK_ACCOUNT_SELECTION",
            },
            { status: 400 }
          );
        }

        const accSubMethod = classifyBankAccountSubMethod(rawBankAcc);
        if (subMethod && accSubMethod !== subMethod) {
          return NextResponse.json(
            {
              error: `Selected bank account belongs to "${accSubMethod}", which does not match requested subMethod "${subMethod}".`,
              code: "SUB_METHOD_ACCOUNT_MISMATCH",
            },
            { status: 400 }
          );
        }

        const accSubEntry = catalogEval.catalog.find((m) => m.key === accSubMethod);
        if (accSubEntry && (!accSubEntry.available || accSubEntry.effectiveStatus !== "AVAILABLE")) {
          return NextResponse.json(
            {
              error:
                accSubEntry.publicMessage ||
                accSubEntry.readinessReason ||
                `${accSubEntry.label} is not currently available.`,
              code: mapAvailabilityStatusToErrorCode(
                accSubEntry.effectiveStatus,
                accSubEntry.readinessCode
              ),
              availabilityStatus: accSubEntry.effectiveStatus,
            },
            { status: 400 }
          );
        }
      }

      if (subMethod) {
        const subMethodEntry = catalogEval.catalog.find((m) => m.key === subMethod);
        if (!subMethodEntry || !subMethodEntry.available || subMethodEntry.effectiveStatus !== "AVAILABLE") {
          return NextResponse.json(
            {
              error:
                subMethodEntry?.publicMessage ||
                subMethodEntry?.readinessReason ||
                `${subMethodEntry?.label || subMethod} is not currently available.`,
              code: subMethodEntry
                ? mapAvailabilityStatusToErrorCode(
                    subMethodEntry.effectiveStatus,
                    subMethodEntry.readinessCode
                  )
                : "INVALID_SUB_METHOD",
              availabilityStatus: subMethodEntry?.effectiveStatus || "CURRENTLY_UNAVAILABLE",
            },
            { status: 400 }
          );
        }
      }

      if (subMethod && !resolvedBankAccountId) {
        const matchingAcc =
          catalogEval.settlementBankAccounts.find((b) => b.subMethod === subMethod && b.isDefault) ||
          catalogEval.settlementBankAccounts.find((b) => b.subMethod === subMethod);
        if (matchingAcc) {
          resolvedBankAccountId = matchingAcc.id;
        }
      }

      // 4. Inspect existing pending/awaiting or expired attempts on this order
      //    Never silently overwrite a pending attempt's locked payable amount or silently replace an expired quote.
      const activeBankAttempt = order.paymentAttempts.find(
        (a) =>
          a.method === "BANK_TRANSFER" &&
          ["PENDING", "AWAITING_PAYMENT"].includes(a.status)
      );
      const latestBankAttempt = order.paymentAttempts.find(
        (a) => a.method === "BANK_TRANSFER"
      );

      if (activeBankAttempt) {
        const isSameTarget =
          (!resolvedBankAccountId ||
            resolvedBankAccountId === "legacy-default" ||
            activeBankAttempt.bankAccountId === resolvedBankAccountId) &&
          (!subMethod || !activeBankAttempt.subMethod || activeBankAttempt.subMethod === subMethod);

        const isCrossCurrencyAttempt =
          Boolean(activeBankAttempt.settlementCurrency) &&
          activeBankAttempt.settlementCurrency!.toUpperCase() !== order.currency.toUpperCase();
        const isQuoteExpired =
          Boolean(activeBankAttempt.quoteExpiresAt) &&
          new Date() > new Date(activeBankAttempt.quoteExpiresAt!);

        if (isSameTarget && !refreshQuote) {
          if (isCrossCurrencyAttempt && isQuoteExpired) {
            // Transition expired attempt to EXPIRED while preserving its historical snapshot & amounts untouched
            await prisma.paymentAttempt.update({
              where: { id: activeBankAttempt.id },
              data: {
                status: "EXPIRED",
                failureCode: "FX_QUOTE_EXPIRED",
                failureReason:
                  "Cross-currency settlement quote expired before payment proof was uploaded.",
              },
            });

            return NextResponse.json(
              {
                error:
                  "The currency conversion quote for your pending payment attempt has expired. Please confirm a quote refresh (refreshQuote: true) to generate a new payment attempt at the current exchange rate.",
                code: "FX_QUOTE_EXPIRED",
                requiresRequote: true,
                expiredAttempt: {
                  id: activeBankAttempt.id,
                  attemptNumber: activeBankAttempt.attemptNumber,
                  settlementAmountMinor: activeBankAttempt.settlementAmountMinor,
                  settlementCurrency: activeBankAttempt.settlementCurrency,
                  quoteExpiresAt: activeBankAttempt.quoteExpiresAt,
                },
              },
              { status: 409 }
            );
          }

          // Quote is still valid: return the existing attempt's locked payable amount & immutable snapshot
          let snapshottedInstructions: any = null;
          if (activeBankAttempt.bankAccountSnapshot) {
            try {
              snapshottedInstructions = JSON.parse(activeBankAttempt.bankAccountSnapshot);
            } catch {}
          }

          const lockedBaseMinor = activeBankAttempt.baseAmountMinor ?? order.amountMinor;
          const lockedBaseCurr = activeBankAttempt.baseCurrency ?? order.currency;
          const lockedSettleMinor =
            activeBankAttempt.settlementAmountMinor ?? order.amountMinor;
          const lockedSettleCurr =
            activeBankAttempt.settlementCurrency ?? order.currency;
          const lockedRateMicros = activeBankAttempt.fxRateMicros ?? 1_000_000;
          const lockedRate = formatMicrosToRateNumber(lockedRateMicros) ?? 1;

          const lockedQuote = {
            isCrossCurrency: lockedBaseCurr.toUpperCase() !== lockedSettleCurr.toUpperCase(),
            baseAmountMinor: lockedBaseMinor,
            baseCurrency: lockedBaseCurr,
            formattedBaseAmount: formatMoney({
              amountMinor: lockedBaseMinor,
              currency: lockedBaseCurr,
            }),
            baseFormatted: formatMoney({
              amountMinor: lockedBaseMinor,
              currency: lockedBaseCurr,
            }),
            settlementAmountMinor: lockedSettleMinor,
            settlementCurrency: lockedSettleCurr,
            formattedSettlementAmount: formatMoney({
              amountMinor: lockedSettleMinor,
              currency: lockedSettleCurr,
            }),
            settlementFormatted: formatMoney({
              amountMinor: lockedSettleMinor,
              currency: lockedSettleCurr,
            }),
            fxRate: lockedRate,
            fxRateMicros: lockedRateMicros,
            fxRateSource: activeBankAttempt.fxRateSource || "LOCKED_ATTEMPT_SNAPSHOT",
            fxRoundingMode: (activeBankAttempt.fxRoundingMode as any) || "WHOLE_MAJOR",
            quoteExpiresAt: activeBankAttempt.quoteExpiresAt
              ? new Date(activeBankAttempt.quoteExpiresAt).toISOString()
              : new Date(Date.now() + 60 * 60 * 1000).toISOString(),
          };

          return NextResponse.json({
            success: true,
            status: activeBankAttempt.status,
            attempt: {
              id: activeBankAttempt.id,
              attemptNumber: activeBankAttempt.attemptNumber,
              status: activeBankAttempt.status,
              subMethod: activeBankAttempt.subMethod,
              bankAccountId: activeBankAttempt.bankAccountId,
              amountMinor: activeBankAttempt.amountMinor,
              currency: activeBankAttempt.currency,
              settlementAmountMinor: lockedSettleMinor,
              settlementCurrency: lockedSettleCurr,
              settlementQuote: lockedQuote,
              receiptUrl: activeBankAttempt.receiptUrl,
              instructions: snapshottedInstructions,
            },
          });
        }
      } else if (
        latestBankAttempt &&
        latestBankAttempt.status === "EXPIRED" &&
        !refreshQuote
      ) {
        const isSameExpiredTarget =
          (!resolvedBankAccountId ||
            resolvedBankAccountId === "legacy-default" ||
            latestBankAttempt.bankAccountId === resolvedBankAccountId) &&
          (!subMethod || !latestBankAttempt.subMethod || latestBankAttempt.subMethod === subMethod);

        if (isSameExpiredTarget) {
          return NextResponse.json(
            {
              error:
                "The currency conversion quote for your previous payment attempt has expired. Please confirm a quote refresh (refreshQuote: true) to generate a new payment attempt at the current exchange rate.",
              code: "FX_QUOTE_EXPIRED",
              requiresRequote: true,
              expiredAttempt: {
                id: latestBankAttempt.id,
                attemptNumber: latestBankAttempt.attemptNumber,
                settlementAmountMinor: latestBankAttempt.settlementAmountMinor,
                settlementCurrency: latestBankAttempt.settlementCurrency,
                quoteExpiresAt: latestBankAttempt.quoteExpiresAt,
              },
            },
            { status: 409 }
          );
        }
      }

      const nextAttemptNumber = (order.paymentAttempts[0]?.attemptNumber || 0) + 1;

      const adapterResult = await manualBankTransferAdapter.createPayment({
        orderId: order.id,
        orderNumber: order.orderNumber,
        attemptId: `att_${order.id}_${nextAttemptNumber}`,
        attemptNumber: nextAttemptNumber,
        userId: user.id,
        customerEmail: user.email,
        customerName: user.name,
        amountMinor: order.amountMinor,
        currency: order.currency,
        purpose: order.purpose as any,
        description: order.productTitleSnapshot || order.orderNumber,
        method: "BANK_TRANSFER",
        subMethod: subMethod || undefined,
        provider: "MANUAL_BANK_TRANSFER",
        bankAccountId: resolvedBankAccountId,
        metadata: {
          manualPricePKRMinor,
          manualPriceINRMinor,
          selectedCurrency: activeSettlementCurrency,
          subMethod: subMethod || null,
          bankAccountId: resolvedBankAccountId,
        },
      });

      if (!adapterResult.success) {
        return NextResponse.json(
          { error: adapterResult.error, code: adapterResult.code },
          { status: 400 }
        );
      }

      // 5. Retire any previous PENDING / AWAITING_PAYMENT attempts without mutating their historical snapshots
      const openAttempts = order.paymentAttempts.filter(
        (a) =>
          a.method === "BANK_TRANSFER" &&
          ["PENDING", "AWAITING_PAYMENT"].includes(a.status)
      );
      for (const prev of openAttempts) {
        const wasExpired =
          Boolean(prev.quoteExpiresAt) && new Date() > new Date(prev.quoteExpiresAt!);
        await prisma.paymentAttempt.update({
          where: { id: prev.id },
          data: {
            status: wasExpired ? "EXPIRED" : "CANCELLED",
            failureCode: wasExpired
              ? "FX_QUOTE_EXPIRED"
              : refreshQuote
              ? "QUOTE_REFRESHED"
              : "SUPERSEDED_BY_NEW_ATTEMPT",
            failureReason: wasExpired
              ? "Cross-currency settlement quote expired and was superseded by a new attempt."
              : refreshQuote
              ? "Superseded by explicit FX quote refresh."
              : "Superseded by new bank transfer attempt selection.",
          },
        });
      }

      const snapshotJson = adapterResult.bankAccountSnapshot
        ? sanitizePayloadToString(adapterResult.bankAccountSnapshot)
        : null;

      const settlementQuote = adapterResult.settlementQuote || null;
      const settlementAmountMinor = settlementQuote
        ? settlementQuote.settlementAmountMinor
        : order.amountMinor;
      const settlementCurrency = settlementQuote
        ? settlementQuote.settlementCurrency
        : order.currency;
      const fxRateMicros = settlementQuote ? settlementQuote.fxRateMicros : null;
      const fxRateSource = settlementQuote ? settlementQuote.fxRateSource : null;
      const fxRoundingMode = settlementQuote ? settlementQuote.fxRoundingMode : null;
      const quoteExpiresAt = settlementQuote ? new Date(settlementQuote.quoteExpiresAt) : null;
      const resolvedSubMethod = adapterResult.subMethod || subMethod || null;

      let attempt = await createPaymentAttempt({
        orderId: order.id,
        method: "BANK_TRANSFER",
        subMethod: resolvedSubMethod,
        provider: "MANUAL_BANK_TRANSFER",
        amountMinor: order.amountMinor,
        currency: order.currency,
        settlementAmountMinor,
        settlementCurrency,
        fxRateMicros,
        fxRateSource,
        fxRoundingMode,
        quoteExpiresAt,
        providerPaymentId: `${order.orderNumber}-BT-${nextAttemptNumber}`,
        bankAccountId: adapterResult.bankAccountId || null,
        bankAccountSnapshot: snapshotJson,
        providerMetadata: {
          bankName: adapterResult.instructions?.bankName,
          nickname: adapterResult.instructions?.nickname,
          bankAccountId: adapterResult.bankAccountId || null,
          subMethod: resolvedSubMethod,
          baseAmountMinor: order.amountMinor,
          baseCurrency: order.currency,
          settlementAmountMinor,
          settlementCurrency,
          fxRate: settlementQuote?.fxRate || null,
          fxRateMicros,
          fxRateSource,
          fxRoundingMode,
          quoteExpiresAt: settlementQuote?.quoteExpiresAt || null,
          currency: order.currency,
          paymentReference: order.orderNumber,
        },
      });

      attempt = await prisma.paymentAttempt.update({
        where: { id: attempt!.id },
        data: { status: "AWAITING_PAYMENT" },
      });

      // Snapshot latest active settlement quote details onto the Order without mutating order.amountMinor or order.currency
      await prisma.order.update({
        where: { id: order.id },
        data: {
          settlementAmountMinor,
          settlementCurrency,
          fxRateMicros,
          fxRateSource,
          fxRoundingMode,
          quoteExpiresAt,
        },
      });

      return NextResponse.json({
        success: true,
        status: attempt.status,
        attempt: {
          id: attempt.id,
          attemptNumber: attempt.attemptNumber,
          status: attempt.status,
          subMethod: attempt.subMethod,
          bankAccountId: attempt.bankAccountId,
          amountMinor: attempt.amountMinor,
          currency: attempt.currency,
          settlementAmountMinor: attempt.settlementAmountMinor,
          settlementCurrency: attempt.settlementCurrency,
          settlementQuote,
          quoteExpiresAt: attempt.quoteExpiresAt || settlementQuote?.quoteExpiresAt || null,
          receiptUrl: attempt.receiptUrl,
          instructions: adapterResult.instructions,
        },
      });
    }

    // ========================================================================
    // PATH C: SAFEPAY CARD CHECKOUT ("CARD")
    // ========================================================================
    if (method === "CARD") {
      const cardEntry = catalogEval.catalog.find((m) => m.key === "CARD_SAFEPAY");
      if (cardEntry && cardEntry.effectiveStatus !== "AVAILABLE") {
        return NextResponse.json(
          {
            error: cardEntry.publicMessage || "Card payments are currently unavailable.",
            code: mapAvailabilityStatusToErrorCode(
              cardEntry.effectiveStatus,
              cardEntry.readinessCode
            ),
            availabilityStatus: cardEntry.effectiveStatus,
          },
          { status: 400 }
        );
      }

      const nextAttemptNumber = (order.paymentAttempts[0]?.attemptNumber || 0) + 1;
      const origin = new URL(req.url).origin;
      const returnUrl = `${origin}/account?order=${encodeURIComponent(order.orderNumber)}&status=return`;
      const cancelUrl = `${origin}/account?order=${encodeURIComponent(order.orderNumber)}&status=cancelled`;

      const adapterResult = await safepayAdapter.createPayment({
        orderId: order.id,
        orderNumber: order.orderNumber,
        attemptId: `att_${order.id}_${nextAttemptNumber}`,
        attemptNumber: nextAttemptNumber,
        userId: user.id,
        customerEmail: user.email,
        customerName: user.name,
        amountMinor: order.amountMinor,
        currency: order.currency,
        purpose: order.purpose as any,
        description: order.productTitleSnapshot || order.orderNumber,
        method: "CARD",
        provider: "SAFEPAY",
        returnUrl,
        cancelUrl,
      });

      if (!adapterResult.success) {
        return NextResponse.json(
          { error: adapterResult.error, code: adapterResult.code },
          { status: 400 }
        );
      }

      const attempt = await createPaymentAttempt({
        orderId: order.id,
        method: "CARD",
        subMethod: "CARD_SAFEPAY",
        provider: "SAFEPAY",
        amountMinor: order.amountMinor,
        currency: order.currency,
        settlementAmountMinor: order.amountMinor,
        settlementCurrency: order.currency,
        providerPaymentId: adapterResult.providerPaymentId,
        quoteExpiresInMinutes: 30,
        providerMetadata: {
          redirectUrl: adapterResult.redirectUrl,
          environment: adapterResult.instructions?.environment,
          orderReference: order.orderNumber,
        },
      });

      const updatedAttempt = await prisma.paymentAttempt.update({
        where: { id: attempt.id },
        data: { status: "AWAITING_PAYMENT" },
      });

      return NextResponse.json({
        success: true,
        status: updatedAttempt.status,
        redirectUrl: adapterResult.redirectUrl,
        attempt: {
          id: updatedAttempt.id,
          attemptNumber: updatedAttempt.attemptNumber,
          status: updatedAttempt.status,
          providerPaymentId: updatedAttempt.providerPaymentId,
          redirectUrl: adapterResult.redirectUrl,
        },
      });
    }

    // ========================================================================
    // PATH D: NOWPAYMENTS CRYPTO CHECKOUT ("CRYPTO")
    // ========================================================================
    if (method === "CRYPTO") {
      const cryptoEntry = catalogEval.catalog.find((m) => m.key === "CRYPTO_NOWPAYMENTS");
      if (cryptoEntry && cryptoEntry.effectiveStatus !== "AVAILABLE") {
        return NextResponse.json(
          {
            error: cryptoEntry.publicMessage || "Cryptocurrency payments are currently unavailable.",
            code: mapAvailabilityStatusToErrorCode(
              cryptoEntry.effectiveStatus,
              cryptoEntry.readinessCode
            ),
            availabilityStatus: cryptoEntry.effectiveStatus,
          },
          { status: 400 }
        );
      }

      const nextAttemptNumber = (order.paymentAttempts[0]?.attemptNumber || 0) + 1;
      const origin = new URL(req.url).origin;
      const returnUrl = `${origin}/account?order=${encodeURIComponent(order.orderNumber)}&status=crypto_return`;
      const cancelUrl = `${origin}/account?order=${encodeURIComponent(order.orderNumber)}&status=crypto_cancelled`;

      const adapterResult = await nowpaymentsAdapter.createPayment({
        orderId: order.id,
        orderNumber: order.orderNumber,
        attemptId: `att_${order.id}_${nextAttemptNumber}`,
        attemptNumber: nextAttemptNumber,
        userId: user.id,
        customerEmail: user.email,
        customerName: user.name,
        amountMinor: order.amountMinor,
        currency: order.currency,
        purpose: order.purpose as any,
        description: order.productTitleSnapshot || order.orderNumber,
        method: "CRYPTO",
        provider: "NOWPAYMENTS",
        returnUrl,
        cancelUrl,
      });

      if (!adapterResult.success) {
        return NextResponse.json(
          { error: adapterResult.error, code: adapterResult.code },
          { status: 400 }
        );
      }

      const attempt = await createPaymentAttempt({
        orderId: order.id,
        method: "CRYPTO",
        subMethod: "CRYPTO_NOWPAYMENTS",
        provider: "NOWPAYMENTS",
        amountMinor: order.amountMinor,
        currency: order.currency,
        settlementAmountMinor: order.amountMinor,
        settlementCurrency: order.currency,
        providerPaymentId: adapterResult.providerPaymentId,
        quoteExpiresInMinutes: 20,
        providerMetadata: {
          redirectUrl: adapterResult.redirectUrl,
          environment: adapterResult.instructions?.environment,
          orderReference: order.orderNumber,
        },
      });

      const updatedAttempt = await prisma.paymentAttempt.update({
        where: { id: attempt.id },
        data: { status: "AWAITING_PAYMENT" },
      });

      return NextResponse.json({
        success: true,
        status: updatedAttempt.status,
        redirectUrl: adapterResult.redirectUrl,
        attempt: {
          id: updatedAttempt.id,
          attemptNumber: updatedAttempt.attemptNumber,
          status: updatedAttempt.status,
          providerPaymentId: updatedAttempt.providerPaymentId,
          redirectUrl: adapterResult.redirectUrl,
        },
      });
    }

    // ========================================================================
    // PATH E: TELEGRAM STARS ("TELEGRAM_STARS" — OFF BY DEFAULT)
    // ========================================================================
    if (method === "TELEGRAM_STARS") {
      const tgEntry = catalogEval.catalog.find((m) => m.key === "TELEGRAM_STARS_XTR");
      if (tgEntry && tgEntry.effectiveStatus !== "AVAILABLE") {
        return NextResponse.json(
          {
            error: tgEntry.publicMessage || "Telegram Stars payments are coming soon.",
            code: mapAvailabilityStatusToErrorCode(
              tgEntry.effectiveStatus,
              tgEntry.readinessCode
            ),
            availabilityStatus: tgEntry.effectiveStatus,
          },
          { status: 400 }
        );
      }

      const nextAttemptNumber = (order.paymentAttempts[0]?.attemptNumber || 0) + 1;
      const adapterResult = await telegramStarsAdapter.createPayment({
        orderId: order.id,
        orderNumber: order.orderNumber,
        attemptId: `att_${order.id}_${nextAttemptNumber}`,
        attemptNumber: nextAttemptNumber,
        userId: user.id,
        customerEmail: user.email,
        customerName: user.name,
        amountMinor: order.amountMinor,
        currency: order.currency,
        purpose: order.purpose as any,
        description: order.productTitleSnapshot || order.orderNumber,
        method: "TELEGRAM_STARS",
        provider: "TELEGRAM",
      });

      if (!adapterResult.success) {
        return NextResponse.json(
          { error: adapterResult.error, code: adapterResult.code },
          { status: 400 }
        );
      }

      const attempt = await createPaymentAttempt({
        orderId: order.id,
        method: "TELEGRAM_STARS",
        subMethod: "TELEGRAM_STARS_XTR",
        provider: "TELEGRAM",
        amountMinor: order.amountMinor,
        currency: order.currency,
        settlementAmountMinor: adapterResult.instructions?.starsAmount || order.amountMinor,
        settlementCurrency: "XTR",
        providerPaymentId: adapterResult.providerPaymentId,
        quoteExpiresInMinutes: 15,
        providerMetadata: adapterResult.instructions,
      });

      const updatedAttempt = await prisma.paymentAttempt.update({
        where: { id: attempt.id },
        data: { status: "AWAITING_PAYMENT" },
      });

      return NextResponse.json({
        success: true,
        status: updatedAttempt.status,
        attempt: {
          id: updatedAttempt.id,
          attemptNumber: updatedAttempt.attemptNumber,
          status: updatedAttempt.status,
          providerPaymentId: updatedAttempt.providerPaymentId,
          instructions: adapterResult.instructions,
        },
      });
    }

    return NextResponse.json(
      { error: `Payment method "${method}" is not supported.`, code: "METHOD_NOT_AVAILABLE" },
      { status: 400 }
    );
  } catch (err: any) {
    console.error("[Checkout] Create attempt error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to initiate payment attempt.", code: "SERVER_ERROR" },
      { status: 500 }
    );
  }
}
