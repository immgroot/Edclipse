import { prisma } from "@/lib/db";
import { createAuditLog } from "@/lib/auth-server";
import { formatMoney } from "@/lib/payments/regional";

export interface WalletBalanceInfo {
  balanceMinor: number;
  balanceDollars: string;
  currency: string;
  walletBalanceMinor: number;
  walletBalanceFormatted: string;
}

/**
 * Authoritative lookup of a student's available wallet balance in minor units (cents/paise)
 * and formatted localized currency string without hardcoded dollars.
 */
export async function getUserWalletBalance(userId: string): Promise<WalletBalanceInfo> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { walletBalanceMinor: true, walletCurrency: true, pricingRegion: true },
  });

  const balanceMinor = user?.walletBalanceMinor || 0;
  const currency =
    user?.walletCurrency ||
    (user?.pricingRegion === "PK" ? "PKR" : user?.pricingRegion === "IN" ? "INR" : "USD");
  const balanceDollars = (balanceMinor / 100).toFixed(2);
  const walletBalanceFormatted = formatMoney({ amountMinor: balanceMinor, currency, showFree: false });

  return {
    balanceMinor,
    balanceDollars,
    currency,
    walletBalanceMinor: balanceMinor,
    walletBalanceFormatted,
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
    let effectiveCurrency = params.currency;
    if (!effectiveCurrency) {
      const u = await client.user.findUnique({
        where: { id: userId },
        select: { walletCurrency: true, pricingRegion: true },
      });
      effectiveCurrency =
        u?.walletCurrency ||
        (u?.pricingRegion === "PK" ? "PKR" : u?.pricingRegion === "IN" ? "INR" : "USD");
    }

    const transaction = await client.walletTransaction.create({
      data: {
        userId,
        amountMinor: Math.floor(amountMinor),
        currency: (effectiveCurrency || "USD").toUpperCase(),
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
  expectedCurrency?: string;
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
    expectedCurrency,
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
      select: { walletBalanceMinor: true, walletCurrency: true, pricingRegion: true },
    });

    const userCurrency =
      user?.walletCurrency ||
      (user?.pricingRegion === "PK" ? "PKR" : user?.pricingRegion === "IN" ? "INR" : "USD");
    const targetCurrency = (expectedCurrency || params.currency || userCurrency || "USD").toUpperCase();

    // Invariant: Reject incompatible wallet currency rather than silently converting
    if (user && user.walletBalanceMinor > 0 && userCurrency !== targetCurrency) {
      throw new Error(
        `WALLET_CURRENCY_MISMATCH: Your wallet balance is in ${userCurrency}, but this purchase is priced in ${targetCurrency}. Incompatible currency cannot be used for checkout.`
      );
    }

    if (!user || user.walletBalanceMinor < amountMinor) {
      const current = user?.walletBalanceMinor || 0;
      const currentFmt = formatMoney({ amountMinor: current, currency: targetCurrency, showFree: false });
      const neededFmt = formatMoney({ amountMinor, currency: targetCurrency, showFree: false });
      throw new Error(
        `INSUFFICIENT_WALLET_BALANCE: Available: ${currentFmt}, Required: ${neededFmt}`
      );
    }

    const transaction = await client.walletTransaction.create({
      data: {
        userId,
        amountMinor: -Math.floor(amountMinor),
        currency: targetCurrency,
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
