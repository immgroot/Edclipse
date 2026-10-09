import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser, createAuditLog } from "@/lib/auth-server";
import { getUserWalletBalance, debitUserWallet } from "@/lib/wallet";
import { createPaymentAttempt } from "@/lib/payments/order-service-5-0";
import { fulfillConfirmedPayment } from "@/lib/payments/fulfillment-service-5-0";
import { manualBankTransferAdapter } from "@/lib/payments/adapters/manual-bank";
import { safepayAdapter } from "@/lib/payments/adapters/safepay";
import { nowpaymentsAdapter } from "@/lib/payments/adapters/nowpayments";
import { isBankTransferOperational } from "@/lib/payments/bank-config";
import { isSafepayOperational, getSafepayConfig } from "@/lib/payments/safepay-config";
import { isNowPaymentsOperational } from "@/lib/payments/nowpayments-config";
import { PaymentMethod, PaymentProvider, OrderStatus } from "@/lib/payments/types-5-0";
import { assertOrderTransition } from "@/lib/payments/state-machine-5-0";

export const dynamic = "force-dynamic";

/**
 * POST /api/checkout/create-attempt
 *
 * Allocates a payment attempt for an authoritative Order.
 * Enforces strict order ownership, expiration, and method availability.
 */
export async function POST(req: Request) {
  try {
    const { user, error } = await requireActiveUser();
    if (error || !user) {
      const status = error === "ACCOUNT_PENDING" ? 403 : 401;
      return NextResponse.json({ error: error || "Unauthorized" }, { status });
    }

    const body = await req.json().catch(() => ({}));
    const { orderId, method } = body as { orderId: string; method: PaymentMethod };

    if (!orderId || !method) {
      return NextResponse.json(
        { error: "orderId and method are required.", code: "MISSING_PARAMETERS" },
        { status: 400 }
      );
    }

    // 1. Fetch Order with Ownership Check
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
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

    // IDOR Protection: Student can only initiate attempts for their own orders
    if (order.userId !== user.id) {
      return NextResponse.json(
        { error: "Forbidden: You do not own this order.", code: "ORDER_ACCESS_DENIED" },
        { status: 403 }
      );
    }

    // Terminal State Checks
    if (["PAID", "FULFILLED"].includes(order.status)) {
      if (method === "WALLET") {
        return NextResponse.json({
          success: true,
          fulfilled: true,
          alreadyFulfilled: true,
          orderId: order.id,
          orderNumber: order.orderNumber,
          orderStatus: order.status,
        });
      }
      return NextResponse.json(
        { error: "Order has already been fulfilled.", code: "ORDER_ALREADY_FULFILLED" },
        { status: 400 }
      );
    }

    if (["CANCELLED", "EXPIRED", "REFUNDED"].includes(order.status)) {
      return NextResponse.json(
        { error: `Cannot pay for order in "${order.status}" status.`, code: "ORDER_NOT_PAYABLE" },
        { status: 400 }
      );
    }

    const now = new Date();
    if (order.expiresAt && order.expiresAt < now) {
      await prisma.order.update({
        where: { id: order.id },
        data: { status: "EXPIRED" },
      });
      return NextResponse.json(
        { error: "This checkout order has expired. Please create a new order.", code: "ORDER_EXPIRED" },
        { status: 400 }
      );
    }

    // ------------------------------------------------------------------------
    // METHOD 1: MANUAL BANK TRANSFER
    // ------------------------------------------------------------------------
    if (method === "BANK_TRANSFER") {
      const isOperational = await isBankTransferOperational();
      if (!isOperational) {
        return NextResponse.json(
          { error: "Manual Bank Transfer is currently disabled on this platform.", code: "BANK_TRANSFER_DISABLED" },
          { status: 400 }
        );
      }

      // Check if an active bank transfer attempt already exists
      const existingBankAttempt = order.paymentAttempts.find(
        (a) => a.provider === "MANUAL_BANK_TRANSFER" && ["AWAITING_PAYMENT", "UNDER_REVIEW"].includes(a.status)
      );

      let attempt = existingBankAttempt;

      if (!attempt) {
        attempt = await createPaymentAttempt({
          orderId: order.id,
          method: "BANK_TRANSFER",
          provider: "MANUAL_BANK_TRANSFER",
          amountMinor: order.amountMinor,
          currency: order.currency,
          providerPaymentId: order.orderNumber,
          quoteExpiresInMinutes: 4320, // 72 hours
        });

        if (!attempt) {
          return NextResponse.json(
            { error: "Failed to initialize bank transfer attempt.", code: "ATTEMPT_CREATION_FAILED" },
            { status: 500 }
          );
        }

        // Ensure legacy bridge row exists for backwards compatibility
        const existingBridge = await prisma.payment.findFirst({
          where: { orderId: order.id },
        });

        if (existingBridge) {
          await prisma.payment.update({
            where: { id: existingBridge.id },
            data: {
              paymentAttemptId: attempt.id,
              paymentMethod: "BANK_TRANSFER",
              status: "AWAITING_PAYMENT",
            },
          });
        } else {
          await prisma.payment.create({
            data: {
              userId: user.id,
              courseId: order.courseId,
              tierId: order.tierId,
              offerId: order.offerId,
              orderId: order.id,
              paymentAttemptId: attempt.id,
              orderNumber: order.orderNumber,
              amountMinor: order.amountMinor,
              currency: order.currency,
              pricingRegion: order.pricingRegion,
              regionalRuleSnapshot: order.regionalRuleSnapshot,
              purpose: order.purpose,
              status: "AWAITING_PAYMENT",
              paymentMethod: "BANK_TRANSFER",
              externalReference: order.orderNumber,
              notes: `Manual Bank Transfer initiated (${order.orderNumber})`,
            },
          });
        }
      }

      // Get adapter instructions
      const paymentResult = await manualBankTransferAdapter.createPayment({
        orderId: order.id,
        orderNumber: order.orderNumber,
        attemptId: attempt.id,
        attemptNumber: attempt.attemptNumber,
        userId: user.id,
        customerEmail: user.email,
        amountMinor: order.amountMinor,
        currency: order.currency,
        purpose: order.purpose as any,
        description: order.productTitleSnapshot || `Order ${order.orderNumber}`,
        method: "BANK_TRANSFER",
        provider: "MANUAL_BANK_TRANSFER",
      });

      return NextResponse.json({
        success: true,
        attempt: {
          id: attempt.id,
          attemptNumber: attempt.attemptNumber,
          method: attempt.method,
          provider: attempt.provider,
          status: attempt.status,
          receiptUrl: attempt.receiptUrl,
          instructions: paymentResult.instructions,
        },
      });
    }

    // ------------------------------------------------------------------------
    // METHOD 2: EDCLIPSE WALLET
    // ------------------------------------------------------------------------
    else if (method === "WALLET") {
      // Circular Funding Defense: A student cannot pay for a WALLET_TOP_UP order using their wallet balance
      if (order.purpose === "WALLET_TOP_UP") {
        return NextResponse.json(
          {
            error: "Circular payment forbidden: Cannot fund wallet using wallet balance.",
            code: "CIRCULAR_WALLET_PAYMENT_FORBIDDEN",
          },
          { status: 400 }
        );
      }

      const wallet = await getUserWalletBalance(user.id);
      const userCurrency = (wallet.currency || "USD").toUpperCase();
      const targetCurrency = order.currency.toUpperCase();

      if (wallet.walletBalanceMinor > 0 && userCurrency !== targetCurrency) {
        return NextResponse.json(
          {
            error: `Wallet currency mismatch: wallet balance is in ${userCurrency}, but this purchase is priced in ${targetCurrency}. Incompatible currency cannot be used for checkout.`,
            code: "WALLET_CURRENCY_MISMATCH",
            userCurrency,
            orderCurrency: targetCurrency,
          },
          { status: 400 }
        );
      }

      if (wallet.walletBalanceMinor < order.amountMinor) {
        return NextResponse.json(
          {
            error: "Insufficient wallet balance to complete this purchase.",
            code: "INSUFFICIENT_FUNDS",
            requiredMinor: order.amountMinor,
            currentBalanceMinor: wallet.walletBalanceMinor,
            currency: order.currency,
          },
          { status: 400 }
        );
      }

      try {
        const transactionResult = await prisma.$transaction(async (tx) => {
          // Exclusive row-level locks on Order and User to serialize concurrent checkout requests
          try {
            await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${order.id} FOR UPDATE`;
            await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
          } catch (lockErr: any) {
            const msg = String(lockErr?.message || "");
            const isUnsupportedDialect =
              msg.includes("syntax error") ||
              msg.includes("near \"FOR\": syntax error") ||
              msg.includes("sqlite") ||
              msg.includes("SQLite") ||
              msg.includes("not supported");
            if (!isUnsupportedDialect) {
              throw lockErr;
            }
          }

          // Fresh order state inspection under lock
          const freshOrder = await tx.order.findUnique({
            where: { id: order.id },
            include: {
              paymentAttempts: {
                orderBy: { attemptNumber: "desc" },
              },
            },
          });

          if (!freshOrder) {
            return {
              status: 404,
              body: { error: "Order not found.", code: "ORDER_NOT_FOUND" },
            };
          }

          // Exact-once idempotency: if already paid or fulfilled by concurrent/prior execution
          if (["PAID", "FULFILLED"].includes(freshOrder.status)) {
            return {
              status: 200,
              body: {
                success: true,
                fulfilled: true,
                alreadyFulfilled: true,
                orderId: freshOrder.id,
                orderNumber: freshOrder.orderNumber,
                orderStatus: freshOrder.status,
              },
            };
          }

          if (["CANCELLED", "EXPIRED", "REFUNDED"].includes(freshOrder.status)) {
            return {
              status: 400,
              body: {
                error: `Cannot pay for order in "${freshOrder.status}" status.`,
                code: "ORDER_NOT_PAYABLE",
              },
            };
          }

          const now = new Date();
          if (freshOrder.expiresAt && freshOrder.expiresAt < now) {
            await tx.order.update({
              where: { id: freshOrder.id },
              data: { status: "EXPIRED" },
            });
            return {
              status: 400,
              body: {
                error: "This checkout order has expired. Please create a new order.",
                code: "ORDER_EXPIRED",
              },
            };
          }

          // Fresh wallet balance under lock with strict currency verification
          const freshUser = await tx.user.findUnique({
            where: { id: user.id },
            select: { walletBalanceMinor: true, walletCurrency: true, pricingRegion: true },
          });

          const userCurrency =
            freshUser?.walletCurrency ||
            (freshUser?.pricingRegion === "PK" ? "PKR" : freshUser?.pricingRegion === "IN" ? "INR" : "USD");
          const targetCurrency = freshOrder.currency.toUpperCase();

          if (freshUser && freshUser.walletBalanceMinor > 0 && userCurrency !== targetCurrency) {
            return {
              status: 400,
              body: {
                error: `Wallet currency mismatch: wallet balance is in ${userCurrency}, but order is priced in ${targetCurrency}.`,
                code: "WALLET_CURRENCY_MISMATCH",
              },
            };
          }

          if (!freshUser || freshUser.walletBalanceMinor < freshOrder.amountMinor) {
            return {
              status: 400,
              body: {
                error: "Insufficient wallet balance to complete this purchase.",
                code: "INSUFFICIENT_FUNDS",
                requiredMinor: freshOrder.amountMinor,
                currentBalanceMinor: freshUser?.walletBalanceMinor || 0,
                currency: freshOrder.currency,
              },
            };
          }

          // Payment attempt reuse or allocation under lock
          let attempt = freshOrder.paymentAttempts.find(
            (a) => a.provider === "EDCLIPSE_WALLET" && ["PENDING", "PROCESSING"].includes(a.status)
          );

          if (!attempt) {
            const lastAttempt = freshOrder.paymentAttempts[0];
            const attemptNumber = (lastAttempt?.attemptNumber || 0) + 1;
            const providerPaymentId =
              attemptNumber === 1
                ? `WLT-${freshOrder.orderNumber}`
                : `WLT-${freshOrder.orderNumber}-${attemptNumber}`;

            attempt = await tx.paymentAttempt.create({
              data: {
                orderId: freshOrder.id,
                attemptNumber,
                method: "WALLET",
                provider: "EDCLIPSE_WALLET",
                providerPaymentId,
                status: "PENDING",
                amountMinor: freshOrder.amountMinor,
                currency: freshOrder.currency,
              },
            });
          }

          // Advance Order status to PROCESSING if it was PENDING
          if (freshOrder.status === "PENDING") {
            assertOrderTransition(freshOrder.status as OrderStatus, "PROCESSING");
            await tx.order.update({
              where: { id: freshOrder.id },
              data: { status: "PROCESSING" },
            });
          }

          // Debit wallet with authoritative ledger record, era binding, and cross-currency checks
          await debitUserWallet({
            userId: user.id,
            amountMinor: freshOrder.amountMinor,
            currency: freshOrder.currency,
            expectedCurrency: freshOrder.currency,
            type: freshOrder.purpose,
            source: "STUDENT_CHECKOUT",
            description: `Payment for ${freshOrder.productTitleSnapshot || freshOrder.orderNumber}`,
            referenceId: freshOrder.orderNumber,
            tx,
          });

          // Fulfill order atomically inside this exact transaction
          const fulfillmentResult = await fulfillConfirmedPayment(
            {
              orderId: freshOrder.id,
              paymentAttemptId: attempt.id,
              providerPaymentId: attempt.providerPaymentId || `WLT-${freshOrder.orderNumber}`,
              paidAmountMinor: freshOrder.amountMinor,
              paidCurrency: freshOrder.currency,
              confirmedBy: "INTERNAL_WALLET",
              confirmedByActorId: user.id,
            },
            tx
          );

          if (!fulfillmentResult.success) {
            throw new Error(fulfillmentResult.error || "Wallet purchase fulfillment failed.");
          }

          return {
            status: 200,
            body: {
              success: true,
              fulfilled: true,
              fulfillmentResult,
            },
          };
        });

        return NextResponse.json(transactionResult.body, { status: transactionResult.status });
      } catch (txErr: any) {
        console.error("[Wallet Payment Error]:", txErr);
        const errMsg = txErr?.message || "Wallet payment failed.";
        const isInsufficient = errMsg.includes("INSUFFICIENT");
        const isMismatch = errMsg.includes("CURRENCY_MISMATCH");
        const code = isInsufficient ? "INSUFFICIENT_FUNDS" : isMismatch ? "WALLET_CURRENCY_MISMATCH" : "WALLET_PAYMENT_FAILED";
        return NextResponse.json(
          { error: errMsg, code },
          { status: 400 }
        );
      }
    }

    // ------------------------------------------------------------------------
    // METHOD 3: CREDIT / DEBIT CARD (SAFEPAY)
    // ------------------------------------------------------------------------
    else if (method === "CARD") {
      if (!isSafepayOperational()) {
        return NextResponse.json(
          {
            error: "Card payment via Safepay is currently disabled or unconfigured.",
            code: "CARD_PAYMENT_UNAVAILABLE",
          },
          { status: 400 }
        );
      }

      // Check if an active Card attempt with valid tracker already exists (Idempotency)
      const existingCardAttempt = order.paymentAttempts.find(
        (a) => a.provider === "SAFEPAY" && a.status === "AWAITING_PAYMENT" && a.providerPaymentId
      );

      if (existingCardAttempt && existingCardAttempt.providerPaymentId) {
        const config = getSafepayConfig();
        const checkoutParams = new URLSearchParams({
          beacon: existingCardAttempt.providerPaymentId,
          order_id: order.orderNumber,
          source: "custom",
          webhooks: "true",
        });
        const redirectUrl = `${config.checkoutBaseUrl}?${checkoutParams.toString()}`;

        return NextResponse.json({
          success: true,
          redirectUrl,
          attempt: {
            id: existingCardAttempt.id,
            attemptNumber: existingCardAttempt.attemptNumber,
            method: existingCardAttempt.method,
            provider: existingCardAttempt.provider,
            status: existingCardAttempt.status,
            providerPaymentId: existingCardAttempt.providerPaymentId,
          },
        });
      }

      // Create new Payment Attempt for Safepay Card
      const attempt = await createPaymentAttempt({
        orderId: order.id,
        method: "CARD",
        provider: "SAFEPAY",
        amountMinor: order.amountMinor,
        currency: order.currency,
        quoteExpiresInMinutes: 60,
      });

      if (!attempt) {
        return NextResponse.json(
          { error: "Failed to initialize card payment attempt.", code: "ATTEMPT_CREATION_FAILED" },
          { status: 500 }
        );
      }

      // Initialize session with Safepay
      const initResult = await safepayAdapter.createPayment({
        orderId: order.id,
        orderNumber: order.orderNumber,
        attemptId: attempt.id,
        attemptNumber: attempt.attemptNumber,
        userId: user.id,
        customerEmail: user.email,
        customerName: user.name || undefined,
        amountMinor: order.amountMinor,
        currency: order.currency,
        purpose: order.purpose as any,
        description: order.productTitleSnapshot || `Order ${order.orderNumber}`,
        method: "CARD",
        provider: "SAFEPAY",
      });

      if (!initResult.success || !initResult.providerPaymentId || !initResult.redirectUrl) {
        await prisma.paymentAttempt.update({
          where: { id: attempt.id },
          data: { status: "FAILED" },
        });

        return NextResponse.json(
          {
            error: initResult.error || "Failed to initialize card checkout with Safepay.",
            code: initResult.code || "SAFEPAY_INIT_FAILED",
          },
          { status: 502 }
        );
      }

      // Update attempt with Safepay tracker token
      const updatedAttempt = await prisma.paymentAttempt.update({
        where: { id: attempt.id },
        data: {
          providerPaymentId: initResult.providerPaymentId,
          providerMetadata: initResult.instructions
            ? JSON.stringify(initResult.instructions)
            : null,
        },
      });

      // Maintain legacy bridge payment record
      const existingBridge = await prisma.payment.findFirst({
        where: { orderId: order.id },
      });

      if (existingBridge) {
        await prisma.payment.update({
          where: { id: existingBridge.id },
          data: {
            paymentAttemptId: updatedAttempt.id,
            paymentMethod: "CARD",
            externalReference: initResult.providerPaymentId,
            status: "AWAITING_PAYMENT",
          },
        });
      } else {
        await prisma.payment.create({
          data: {
            userId: user.id,
            courseId: order.courseId,
            tierId: order.tierId,
            offerId: order.offerId,
            orderId: order.id,
            paymentAttemptId: updatedAttempt.id,
            orderNumber: order.orderNumber,
            amountMinor: order.amountMinor,
            currency: order.currency,
            pricingRegion: order.pricingRegion,
            regionalRuleSnapshot: order.regionalRuleSnapshot,
            purpose: order.purpose,
            status: "AWAITING_PAYMENT",
            paymentMethod: "CARD",
            externalReference: initResult.providerPaymentId,
            notes: `Safepay Card payment initiated (${order.orderNumber})`,
          },
        });
      }

      return NextResponse.json({
        success: true,
        redirectUrl: initResult.redirectUrl,
        attempt: {
          id: updatedAttempt.id,
          attemptNumber: updatedAttempt.attemptNumber,
          method: updatedAttempt.method,
          provider: updatedAttempt.provider,
          status: updatedAttempt.status,
          providerPaymentId: updatedAttempt.providerPaymentId,
        },
      });
    }

    // ------------------------------------------------------------------------
    // METHOD 4: CRYPTOCURRENCY (NOWPAYMENTS)
    // ------------------------------------------------------------------------
    else if (method === "CRYPTO") {
      if (!isNowPaymentsOperational()) {
        return NextResponse.json(
          {
            error: "Cryptocurrency payment via NOWPayments is currently disabled or unconfigured.",
            code: "CRYPTO_PAYMENT_UNAVAILABLE",
          },
          { status: 400 }
        );
      }

      // Check if an active Crypto attempt with valid providerPaymentId already exists (Idempotency)
      const existingCryptoAttempt = order.paymentAttempts.find(
        (a) => a.provider === "NOWPAYMENTS" && a.status === "AWAITING_PAYMENT" && a.providerPaymentId
      );

      if (existingCryptoAttempt && existingCryptoAttempt.providerPaymentId) {
        let redirectUrl = "";
        if (existingCryptoAttempt.providerMetadata) {
          try {
            const meta = JSON.parse(existingCryptoAttempt.providerMetadata);
            redirectUrl = meta.invoiceUrl || meta.redirectUrl || "";
          } catch {}
        }

        return NextResponse.json({
          success: true,
          redirectUrl: redirectUrl || undefined,
          attempt: {
            id: existingCryptoAttempt.id,
            attemptNumber: existingCryptoAttempt.attemptNumber,
            method: existingCryptoAttempt.method,
            provider: existingCryptoAttempt.provider,
            status: existingCryptoAttempt.status,
            providerPaymentId: existingCryptoAttempt.providerPaymentId,
          },
        });
      }

      // Create new Payment Attempt for NOWPayments Crypto
      const attempt = await createPaymentAttempt({
        orderId: order.id,
        method: "CRYPTO",
        provider: "NOWPAYMENTS",
        amountMinor: order.amountMinor,
        currency: order.currency,
        quoteExpiresInMinutes: 60,
      });

      if (!attempt) {
        return NextResponse.json(
          { error: "Failed to initialize crypto payment attempt.", code: "ATTEMPT_CREATION_FAILED" },
          { status: 500 }
        );
      }

      // Initialize invoice session with NOWPayments
      const initResult = await nowpaymentsAdapter.createPayment({
        orderId: order.id,
        orderNumber: order.orderNumber,
        attemptId: attempt.id,
        attemptNumber: attempt.attemptNumber,
        userId: user.id,
        customerEmail: user.email,
        customerName: user.name || undefined,
        amountMinor: order.amountMinor,
        currency: order.currency,
        purpose: order.purpose as any,
        description: order.productTitleSnapshot || `Order ${order.orderNumber}`,
        method: "CRYPTO",
        provider: "NOWPAYMENTS",
      });

      if (!initResult.success || !initResult.providerPaymentId || !initResult.redirectUrl) {
        await prisma.paymentAttempt.update({
          where: { id: attempt.id },
          data: { status: "FAILED" },
        });

        return NextResponse.json(
          {
            error: initResult.error || "Failed to initialize crypto checkout with NOWPayments.",
            code: initResult.code || "NOWPAYMENTS_INIT_FAILED",
          },
          { status: 502 }
        );
      }

      // Update attempt with NOWPayments invoice ID & metadata
      const updatedAttempt = await prisma.paymentAttempt.update({
        where: { id: attempt.id },
        data: {
          providerPaymentId: initResult.providerPaymentId,
          providerMetadata: initResult.instructions
            ? JSON.stringify(initResult.instructions)
            : null,
        },
      });

      // Maintain legacy bridge payment record
      const existingBridge = await prisma.payment.findFirst({
        where: { orderId: order.id },
      });

      if (existingBridge) {
        await prisma.payment.update({
          where: { id: existingBridge.id },
          data: {
            paymentAttemptId: updatedAttempt.id,
            paymentMethod: "CRYPTO",
            externalReference: initResult.providerPaymentId,
            status: "AWAITING_PAYMENT",
          },
        });
      } else {
        await prisma.payment.create({
          data: {
            userId: user.id,
            courseId: order.courseId,
            tierId: order.tierId,
            offerId: order.offerId,
            orderId: order.id,
            paymentAttemptId: updatedAttempt.id,
            orderNumber: order.orderNumber,
            amountMinor: order.amountMinor,
            currency: order.currency,
            pricingRegion: order.pricingRegion,
            regionalRuleSnapshot: order.regionalRuleSnapshot,
            purpose: order.purpose,
            status: "AWAITING_PAYMENT",
            paymentMethod: "CRYPTO",
            externalReference: initResult.providerPaymentId,
            notes: `NOWPayments Crypto payment initiated (${order.orderNumber})`,
          },
        });
      }

      return NextResponse.json({
        success: true,
        redirectUrl: initResult.redirectUrl,
        attempt: {
          id: updatedAttempt.id,
          attemptNumber: updatedAttempt.attemptNumber,
          method: updatedAttempt.method,
          provider: updatedAttempt.provider,
          status: updatedAttempt.status,
          providerPaymentId: updatedAttempt.providerPaymentId,
        },
      });
    }

    // ------------------------------------------------------------------------
    // UNRECOGNIZED / UNIMPLEMENTED METHODS
    // ------------------------------------------------------------------------
    return NextResponse.json(
      {
        error: `Payment method "${method}" is not operational in this release. Supported methods: WALLET, BANK_TRANSFER, CARD, CRYPTO.`,
        code: "METHOD_NOT_SUPPORTED",
      },
      { status: 400 }
    );
  } catch (err: any) {
    console.error("[Checkout] Create attempt error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to create payment attempt.", code: "SERVER_ERROR" },
      { status: 500 }
    );
  }
}
