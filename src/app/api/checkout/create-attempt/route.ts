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
import { PaymentMethod, PaymentProvider } from "@/lib/payments/types-5-0";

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

      // Create Payment Attempt for Wallet
      const attempt = await createPaymentAttempt({
        orderId: order.id,
        method: "WALLET",
        provider: "EDCLIPSE_WALLET",
        amountMinor: order.amountMinor,
        currency: order.currency,
        providerPaymentId: `WLT-${order.orderNumber}`,
      });

      // Atomic Wallet Debit & Order Fulfillment
      const fulfillmentResult = await prisma.$transaction(async (tx) => {
        // Exclusive lock on User row (fallback if unsupported in SQLite)
        try {
          await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
        } catch {}

        // Debit wallet with authoritative ledger record, era binding, and cross-currency checks
        await debitUserWallet({
          userId: user.id,
          amountMinor: order.amountMinor,
          currency: order.currency,
          expectedCurrency: order.currency,
          type: order.purpose,
          source: "STUDENT_CHECKOUT",
          description: `Payment for ${order.productTitleSnapshot || order.orderNumber}`,
          referenceId: order.orderNumber,
          tx,
        });

        // Fulfill order
        const res = await fulfillConfirmedPayment(
          {
            orderId: order.id,
            paymentAttemptId: attempt.id,
            providerPaymentId: `WLT-${order.orderNumber}`,
            paidAmountMinor: order.amountMinor,
            paidCurrency: order.currency,
            confirmedBy: "INTERNAL_WALLET",
            confirmedByActorId: user.id,
          },
          tx
        );

        return res;
      });

      if (!fulfillmentResult.success) {
        return NextResponse.json(
          { error: fulfillmentResult.error || "Wallet purchase failed.", code: fulfillmentResult.code },
          { status: 400 }
        );
      }

      return NextResponse.json({
        success: true,
        fulfilled: true,
        fulfillmentResult,
      });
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
