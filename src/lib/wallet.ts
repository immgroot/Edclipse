import { prisma } from "@/lib/db";
import { createAuditLog } from "@/lib/auth-server";

export interface WalletBalanceInfo {
  balanceMinor: number;
  balanceDollars: string;
  currency: string;
  walletBalanceMinor: number;
  walletBalanceFormatted: string;
}

/**
 * Authoritative lookup of a student's available wallet balance in minor units (cents)
 * and formatted dollars.
 */
export async function getUserWalletBalance(userId: string): Promise<WalletBalanceInfo> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { walletBalanceMinor: true },
  });

  const balanceMinor = user?.walletBalanceMinor || 0;
  const balanceDollars = (balanceMinor / 100).toFixed(2);

  return {
    balanceMinor,
    balanceDollars,
    currency: "USD",
    walletBalanceMinor: balanceMinor,
    walletBalanceFormatted: `$${balanceDollars}`,
  };
}

/**
 * Transactionally credits a student's wallet with ledger entry and audit log.
 */
export async function creditUserWallet(params: {
  userId: string;
  amountMinor: number;
  currency?: string;
  type?: string; // "ADMIN_CREDIT", "PAYMENT_CREDIT", "REFUND", "ADJUSTMENT"
  source?: string;
  description: string;
  paymentId?: string | null;
  referenceId?: string | null;
  adminId?: string | null;
  createdByAdminId?: string | null;
  tx?: any;
}) {
  const {
    userId,
    amountMinor,
    currency = "USD",
    type = "PAYMENT_CREDIT",
    source = "MANUAL_PAYMENT",
    description,
    paymentId,
    referenceId,
    adminId,
    createdByAdminId,
    tx,
  } = params;

  if (amountMinor <= 0) {
    throw new Error("Credit amount must be greater than zero.");
  }

  const effectiveAdminId = adminId || createdByAdminId || null;

  const execute = async (client: any) => {
    const transaction = await client.walletTransaction.create({
      data: {
        userId,
        amountMinor: Math.floor(amountMinor),
        currency: currency.toUpperCase(),
        type,
        status: "COMPLETED",
        source,
        description,
        paymentId: paymentId || null,
        referenceId: referenceId || null,
        createdByAdminId: effectiveAdminId,
      },
    });

    const updatedUser = await client.user.update({
      where: { id: userId },
      data: {
        walletBalanceMinor: { increment: Math.floor(amountMinor) },
      },
      select: { walletBalanceMinor: true },
    });

    await createAuditLog({
      action: "WALLET_CREDITED",
      userId,
      adminId: effectiveAdminId,
      metadata: {
        amountMinor: Math.floor(amountMinor),
        type,
        paymentId,
        newBalanceMinor: updatedUser.walletBalanceMinor,
        description,
      },
    });

    return {
      id: transaction.id,
      transaction,
      newBalanceMinor: updatedUser.walletBalanceMinor,
    };
  };

  if (tx) {
    return await execute(tx);
  } else {
    return await prisma.$transaction(execute);
  }
}

/**
 * Transactionally debits a student's wallet with ledger entry, balance protection,
 * and audit log. Enforces NO negative balances.
 */
export async function debitUserWallet(params: {
  userId: string;
  amountMinor: number;
  currency?: string;
  type?: string; // "ADMIN_DEBIT", "COURSE_PURCHASE", "SUBSCRIPTION_PURCHASE", "REVERSAL"
  source?: string;
  description: string;
  paymentId?: string | null;
  referenceId?: string | null;
  adminId?: string | null;
  createdByAdminId?: string | null;
  tx?: any;
}) {
  const {
    userId,
    amountMinor,
    currency = "USD",
    type = "COURSE_PURCHASE",
    source = "STUDENT_CHECKOUT",
    description,
    paymentId,
    referenceId,
    adminId,
    createdByAdminId,
    tx,
  } = params;

  if (amountMinor <= 0) {
    throw new Error("Debit amount must be greater than zero.");
  }

  const effectiveAdminId = adminId || createdByAdminId || null;

  const execute = async (client: any) => {
    const user = await client.user.findUnique({
      where: { id: userId },
      select: { walletBalanceMinor: true },
    });

    if (!user || user.walletBalanceMinor < amountMinor) {
      const current = user?.walletBalanceMinor || 0;
      throw new Error(
        `INSUFFICIENT_WALLET_BALANCE: Available: $${(current / 100).toFixed(
          2
        )}, Required: $${(amountMinor / 100).toFixed(2)}`
      );
    }

    const transaction = await client.walletTransaction.create({
      data: {
        userId,
        amountMinor: -Math.floor(amountMinor),
        currency: currency.toUpperCase(),
        type,
        status: "COMPLETED",
        source,
        description,
        paymentId: paymentId || null,
        referenceId: referenceId || null,
        createdByAdminId: effectiveAdminId,
      },
    });

    const updatedUser = await client.user.update({
      where: { id: userId },
      data: {
        walletBalanceMinor: { decrement: Math.floor(amountMinor) },
      },
      select: { walletBalanceMinor: true },
    });

    await createAuditLog({
      action: "WALLET_DEBITED",
      userId,
      adminId: effectiveAdminId,
      metadata: {
        amountMinor: Math.floor(amountMinor),
        type,
        referenceId,
        paymentId,
        newBalanceMinor: updatedUser.walletBalanceMinor,
        description,
      },
    });

    return {
      id: transaction.id,
      transaction,
      newBalanceMinor: updatedUser.walletBalanceMinor,
    };
  };

  if (tx) {
    return await execute(tx);
  } else {
    return await prisma.$transaction(execute);
  }
}

/**
 * Fetches recent wallet activity ledger for a student or admin review.
 */
export async function getUserWalletTransactions(userId: string, take = 50) {
  return await prisma.walletTransaction.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take,
    include: {
      payment: {
        select: {
          id: true,
          status: true,
          paymentMethod: true,
          externalReference: true,
        },
      },
    },
  });
}
