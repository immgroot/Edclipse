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
 * Authoritative self-healing resolver for active wallet era.
 * Guarantees every student has a valid Era 1 matching their authentic registration
 * region, currency, and date even before manual backfill is run.
 */
export async function getOrCreateActiveWalletEra(userId: string, client: any = prisma) {
  let activeEra = await client.walletEra.findFirst({
    where: { userId, closedAt: null },
    orderBy: { eraNumber: "desc" },
  });

  if (!activeEra) {
    const user = await client.user.findUnique({
      where: { id: userId },
      select: { pricingRegion: true, walletCurrency: true, createdAt: true },
    });
    if (user) {
      const region = user.pricingRegion || "GLOBAL";
      const currency =
        user.walletCurrency || (region === "PK" ? "PKR" : region === "IN" ? "INR" : "USD");

      try {
        activeEra = await client.walletEra.create({
          data: {
            userId,
            eraNumber: 1,
            region,
            currency,
            openedAt: user.createdAt,
            closedAt: null,
            closingBalanceMinor: 0,
            reason: "Initial active regional wallet era",
          },
        });

        // Link any prior transactions and payments
        await client.walletTransaction.updateMany({
          where: { userId, walletEraId: null },
          data: { walletEraId: activeEra.id },
        });
        await client.payment.updateMany({
          where: { userId, walletEraId: null },
          data: { walletEraId: activeEra.id },
        });
      } catch (err: any) {
        // Deterministic race resolution: If another concurrent request just created Era 1, fetch it gracefully
        if (
          err?.code === "P2002" ||
          err?.message?.includes("Unique constraint") ||
          err?.message?.includes("unique")
        ) {
          activeEra = await client.walletEra.findFirst({
            where: { userId, closedAt: null },
            orderBy: { eraNumber: "desc" },
          });
        } else {
          throw err;
        }
      }
    }
  }

  return activeEra;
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
    // 1. Pessimistic row-level lock on User record
    const userRows = await client.$queryRaw<Array<{
      id: string;
      walletBalanceMinor: number;
      walletCurrency: string | null;
      pricingRegion: string | null;
    }>>`
      SELECT id, "walletBalanceMinor", "walletCurrency", "pricingRegion"
      FROM "User"
      WHERE id = ${userId}
      FOR UPDATE
    `;
    const u = userRows && userRows.length > 0 ? userRows[0] : null;

    let effectiveCurrency = params.currency;
    if (!effectiveCurrency) {
      effectiveCurrency =
        u?.walletCurrency ||
        (u?.pricingRegion === "PK" ? "PKR" : u?.pricingRegion === "IN" ? "INR" : "USD");
    }

    const activeEra = await getOrCreateActiveWalletEra(userId, client);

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
        walletEraId: activeEra?.id || null,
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
      client,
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
    // 1. Pessimistic row-level lock on User record to guarantee serializability and prevent race conditions
    const userRows = await client.$queryRaw<Array<{
      id: string;
      walletBalanceMinor: number;
      walletCurrency: string | null;
      pricingRegion: string | null;
    }>>`
      SELECT id, "walletBalanceMinor", "walletCurrency", "pricingRegion"
      FROM "User"
      WHERE id = ${userId}
      FOR UPDATE
    `;

    const user = userRows && userRows.length > 0 ? userRows[0] : null;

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

    const debitAmount = Math.floor(amountMinor);

    if (!user || user.walletBalanceMinor < debitAmount) {
      const current = user?.walletBalanceMinor || 0;
      const currentFmt = formatMoney({ amountMinor: current, currency: targetCurrency, showFree: false });
      const neededFmt = formatMoney({ amountMinor: debitAmount, currency: targetCurrency, showFree: false });
      throw new Error(
        `INSUFFICIENT_WALLET_BALANCE: Available: ${currentFmt}, Required: ${neededFmt}`
      );
    }

    const activeEra = await getOrCreateActiveWalletEra(userId, client);

    const transaction = await client.walletTransaction.create({
      data: {
        userId,
        amountMinor: -debitAmount,
        currency: targetCurrency,
        type,
        status: "COMPLETED",
        source,
        description,
        paymentId: paymentId || null,
        referenceId: referenceId || null,
        createdByAdminId: effectiveAdminId,
        walletEraId: activeEra?.id || null,
      },
    });

    // 2. Enforce atomic conditional decrement to guarantee balance cannot go below zero
    const updateCount = await client.$executeRaw`
      UPDATE "User"
      SET "walletBalanceMinor" = "walletBalanceMinor" - ${debitAmount}
      WHERE id = ${userId} AND "walletBalanceMinor" >= ${debitAmount}
    `;

    if (updateCount === 0) {
      throw new Error(
        `INSUFFICIENT_WALLET_BALANCE: Concurrency conflict or insufficient balance during wallet debit.`
      );
    }

    const newBalanceMinor = user.walletBalanceMinor - debitAmount;

    await createAuditLog({
      action: "WALLET_DEBITED",
      userId,
      adminId: effectiveAdminId,
      metadata: {
        amountMinor: debitAmount,
        type,
        referenceId,
        paymentId,
        newBalanceMinor,
        description,
      },
      client,
    });

    return {
      id: transaction.id,
      transaction,
      newBalanceMinor,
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
 * Supports filtering by current era or specific era ID.
 */
export async function getUserWalletTransactions(
  userId: string,
  take = 50,
  options?: { eraId?: string | null; currentEraOnly?: boolean }
) {
  const where: any = { userId };
  if (options?.eraId) {
    const era = await prisma.walletEra.findUnique({
      where: { id: options.eraId },
      select: { eraNumber: true, currency: true },
    });
    if (era && era.eraNumber === 1) {
      where.OR = [
        { walletEraId: options.eraId },
        { walletEraId: null, currency: era.currency },
      ];
    } else {
      where.walletEraId = options.eraId;
    }
  } else if (options?.currentEraOnly) {
    const activeEra = await getOrCreateActiveWalletEra(userId, prisma);
    if (activeEra) {
      if (activeEra.eraNumber === 1) {
        where.OR = [
          { walletEraId: activeEra.id },
          { walletEraId: null, currency: activeEra.currency },
        ];
      } else {
        where.walletEraId = activeEra.id;
      }
    }
  }

  return await prisma.walletTransaction.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take,
    include: {
      walletEra: true,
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
