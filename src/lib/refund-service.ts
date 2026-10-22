import { prisma } from "@/lib/db";
import { syncUserMembership } from "@/lib/subscription-resolver";
import { formatMoney } from "@/lib/payments/regional";
import { getOrCreateActiveWalletEra } from "@/lib/wallet";
import { reverseReferralForSubscriptionRefund } from "@/lib/referral-service";

export interface RefundOptions {
  paymentId: string;
  reason: string;
  adminUserId: string;
  restoreWalletBalance?: boolean; // Defaults to true if payment was made via WALLET
}

export interface RefundResult {
  success: boolean;
  code?: string;
  error?: string;
  alreadyRefunded?: boolean;
  paymentId?: string;
  orderNumber?: string;
  amountMinor?: number;
  refundedAt?: Date;
  walletBalanceRestored?: boolean;
  accessRevoked?: boolean;
  loyaltyReversedPoints?: number;
}

/**
 * Server-authoritative, idempotent, and transactional refund executor.
 * Restores wallet balance via ledger, revokes subscriptions/enrollments,
 * and reverses any loyalty points granted.
 */
export async function executeRefund(options: RefundOptions): Promise<RefundResult> {
  const { paymentId, reason, adminUserId } = options;
  const now = new Date();

  // 1. Fetch Payment with related entitlements
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          walletBalanceMinor: true,
          loyaltyPoints: true,
        },
      },
      subscriptionPeriods: true,
      enrollments: true,
    },
  });

  if (!payment) {
    return {
      success: false,
      code: "PAYMENT_NOT_FOUND",
      error: "Payment record not found.",
    };
  }

  // 2. Idempotency Check
  if (payment.status === "REFUNDED") {
    return {
      success: true,
      alreadyRefunded: true,
      paymentId: payment.id,
      orderNumber: payment.orderNumber || undefined,
      amountMinor: payment.amountMinor,
      refundedAt: payment.refundedAt || payment.updatedAt,
      error: "This transaction has already been refunded.",
    };
  }

  // Check refundable states
  const refundableStatuses = ["PAID", "VERIFIED", "MANUALLY_VERIFIED"];
  if (!refundableStatuses.includes(payment.status)) {
    return {
      success: false,
      code: "PAYMENT_NOT_REFUNDABLE",
      error: `Payment with status "${payment.status}" cannot be refunded.`,
    };
  }

  const userId = payment.userId;
  const isWalletPaidPurchase = payment.paymentMethod === "WALLET";
  const isTopUp = payment.purpose === "WALLET_TOPUP";

  // Prevent top-up refund if user has already spent funds
  if (isTopUp && userId) {
    const currentBalance = payment.user?.walletBalanceMinor || 0;
    if (currentBalance < payment.amountMinor) {
      return {
        success: false,
        code: "INSUFFICIENT_WALLET_BALANCE_TO_REVERSE",
        error: `Cannot refund top-up of ${formatMoney(payment.amountMinor, payment.currency)}: user has already spent these wallet funds (current balance: ${formatMoney(currentBalance, payment.currency)}).`,
      };
    }
  }

  // Determine wallet movement:
  // - Top-up refund: DECREMENTS (reverses) wallet balance
  // - Wallet-paid purchase refund: INCREMENTS (restores) wallet balance
  // - External payment (MANUAL/STRIPE): Only credits wallet if explicitly requested as store credit
  const shouldCreditWallet = !isTopUp && (isWalletPaidPurchase || options.restoreWalletBalance === true);
  const shouldDebitWalletForTopUp = isTopUp;

  return await prisma.$transaction(async (tx) => {
    // 0. Pessimistic row-level lock on User to prevent concurrent double-spending during refund
    if (userId) {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
    }

    // 1. Update Payment status to REFUNDED
    const updatedPayment = await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: "REFUNDED",
        refundedAt: now,
        refundReason: reason.trim(),
        refundedByAdminId: adminUserId,
        refundAmountMinor: payment.amountMinor,
      },
    });

    let walletRestored = false;
    // 2. Handle Wallet Adjustments
    if (userId && shouldCreditWallet && payment.amountMinor > 0) {
      const activeEra = await getOrCreateActiveWalletEra(userId, tx);

      await tx.user.update({
        where: { id: userId },
        data: {
          walletBalanceMinor: { increment: payment.amountMinor },
        },
      });

      await tx.walletTransaction.create({
        data: {
          userId,
          amountMinor: payment.amountMinor,
          currency: payment.currency || "USD",
          type: "REFUND",
          status: "COMPLETED",
          source: "ADMIN_REFUND",
          referenceId: payment.orderNumber || payment.id,
          paymentId: payment.id,
          description: `Refund for purchase ${payment.orderNumber || payment.id}: ${reason.trim()}`,
          walletEraId: activeEra?.id || null,
        },
      });
      walletRestored = true;
    } else if (userId && shouldDebitWalletForTopUp && payment.amountMinor > 0) {
      // Top-up reversal: verify balance under lock
      const lockedUser = await tx.user.findUnique({
        where: { id: userId },
        select: { walletBalanceMinor: true },
      });
      const curBal = lockedUser?.walletBalanceMinor || 0;
      if (curBal < payment.amountMinor) {
        throw new Error(
          `INSUFFICIENT_WALLET_BALANCE_TO_REVERSE: Cannot refund top-up; user has already spent these wallet funds (current balance: ${formatMoney(curBal, payment.currency || "USD")}).`
        );
      }

      const activeEra = await getOrCreateActiveWalletEra(userId, tx);

      await tx.walletTransaction.create({
        data: {
          userId,
          amountMinor: -payment.amountMinor,
          currency: payment.currency || "USD",
          type: "REVERSAL",
          status: "COMPLETED",
          source: "ADMIN_REFUND",
          referenceId: payment.orderNumber || payment.id,
          paymentId: payment.id,
          description: `Reversal of top-up ${payment.orderNumber || payment.id}: ${reason.trim()}`,
          walletEraId: activeEra?.id || null,
        },
      });

      // Enforce atomic conditional decrement to guarantee balance cannot go below zero
      const updateCount = await tx.$executeRaw`
        UPDATE "User"
        SET "walletBalanceMinor" = "walletBalanceMinor" - ${payment.amountMinor}
        WHERE id = ${userId} AND "walletBalanceMinor" >= ${payment.amountMinor}
      `;

      if (updateCount === 0) {
        throw new Error("INSUFFICIENT_WALLET_BALANCE_TO_REVERSE: Concurrency conflict detected during top-up reversal.");
      }
    }

    // 3. Revoke Subscription Periods if applicable
    if (payment.subscriptionPeriods.length > 0) {
      await tx.subscriptionPeriod.updateMany({
        where: { paymentId: payment.id },
        data: {
          status: "REFUNDED",
          refundedAt: now,
          refundReason: reason.trim(),
          refundedByAdminId: adminUserId,
        },
      });
    }

    // 4. Revoke Enrollments if applicable
    if (payment.enrollments.length > 0) {
      await tx.enrollment.updateMany({
        where: { paymentId: payment.id },
        data: {
          status: "REVOKED",
          notes: `Access revoked due to payment refund (${reason.trim()})`,
        },
      });
    }

    // 5. Loyalty Points Reversal
    let reversedPoints = 0;
    if (userId && payment.loyaltyBonusSnapshot && payment.loyaltyBonusSnapshot > 0) {
      reversedPoints = payment.loyaltyBonusSnapshot;
      const currentLoyalty = payment.user?.loyaltyPoints || 0;
      const newLoyalty = Math.max(0, currentLoyalty - reversedPoints);

      await tx.user.update({
        where: { id: userId },
        data: { loyaltyPoints: newLoyalty },
      });

      await tx.loyaltyTransaction.create({
        data: {
          userId,
          pointsDelta: -reversedPoints,
          type: "REVERSAL",
          source: "ADMIN_REFUND",
          reference: payment.orderNumber || payment.id,
          description: `Point reversal for refunded order ${payment.orderNumber || payment.id}`,
          adminActorId: adminUserId,
        },
      });
    }

    // 5b. Referral Reward Reversal (if a referrer was awarded points for this subscription purchase)
    await reverseReferralForSubscriptionRefund(tx, {
      paymentId: payment.id,
      reason: reason.trim(),
      adminUserId,
    });

    // 6. Audit Log
    await tx.auditLog.create({
      data: {
        action: "PAYMENT_REFUNDED",
        userId: userId || null,
        adminId: adminUserId,
        metadata: JSON.stringify({
          paymentId: payment.id,
          orderNumber: payment.orderNumber,
          amountMinor: payment.amountMinor,
          currency: payment.currency,
          reason,
          walletRestored,
          reversedPoints,
        }),
      },
    });

    return {
      success: true,
      paymentId: payment.id,
      orderNumber: payment.orderNumber || undefined,
      amountMinor: payment.amountMinor,
      refundedAt: now,
      walletBalanceRestored: walletRestored,
      accessRevoked: payment.subscriptionPeriods.length > 0 || payment.enrollments.length > 0,
      loyaltyReversedPoints: reversedPoints,
    };
  }).then(async (res) => {
    // Post-transaction: sync user subscription state to ensure DB coherence
    if (userId) {
      await syncUserMembership(userId);
    }
    return res;
  });
}
