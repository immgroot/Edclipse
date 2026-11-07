import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser, checkMembershipActive, getUserSubscriptionAndAllowance } from "@/lib/auth-server";
import { getUserWalletBalance, getUserWalletTransactions, getOrCreateActiveWalletEra } from "@/lib/wallet";
import { formatMoney } from "@/lib/payments/regional";

import { requireFeature } from "@/lib/features/service";

export const dynamic = "force-dynamic";

export async function GET() {
  const gate = await requireFeature("feature.wallet");
  if (!gate.allowed) return gate.response;

  const { user, error } = await requireActiveUser();
  if (error || !user) {
    const status = error === "ACCOUNT_PENDING" ? 403 : 401;
    return NextResponse.json({ error: error || "Unauthorized" }, { status });
  }

  // Authoritative active era resolution (self-healing)
  const activeEra = await getOrCreateActiveWalletEra(user.id, prisma);

  // Authoritatively fetch all top-up payment requests for the user.
  // Top-up requests represent user payment requests across history and should not be filtered out
  // by era boundaries so that pending and historical requests remain truthfully visible.
  const topupWhere: any = {
    userId: user.id,
    purpose: "WALLET_TOP_UP",
  };

  const [balance, transactions, topups, directOrders, eras, siteSetting, subData] = await Promise.all([
    getUserWalletBalance(user.id),
    getUserWalletTransactions(user.id, 50, activeEra ? { eraId: activeEra.id } : undefined),
    prisma.payment.findMany({
      where: topupWhere,
      orderBy: { createdAt: "desc" },
      take: 20,
      select: {
        id: true,
        orderNumber: true,
        amountMinor: true,
        currency: true,
        status: true,
        notes: true,
        rejectionReason: true,
        createdAt: true,
        verifiedAt: true,
      },
    }),
    prisma.order.findMany({
      where: {
        userId: user.id,
        purpose: "WALLET_TOP_UP",
      },
      include: {
        paymentAttempts: {
          orderBy: { attemptNumber: "desc" },
          take: 1,
        },
      },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    prisma.walletEra.findMany({
      where: { userId: user.id },
      orderBy: { eraNumber: "desc" },
      select: {
        id: true,
        eraNumber: true,
        region: true,
        currency: true,
        openedAt: true,
        closedAt: true,
        closingBalanceMinor: true,
      },
    }),
    prisma.siteSetting.findUnique({
      where: { id: "default" },
    }),
    getUserSubscriptionAndAllowance(user.id, user),
  ]);

  const existingOrderNumbers = new Set(topups.map((t) => t.orderNumber).filter(Boolean));
  const combinedTopups = [...topups];

  for (const d of directOrders) {
    if (!existingOrderNumbers.has(d.orderNumber)) {
      const latestAttempt = d.paymentAttempts[0];
      const status = latestAttempt?.status === "UNDER_REVIEW" ? "UNDER_REVIEW" : d.status;
      combinedTopups.push({
        id: d.id,
        orderNumber: d.orderNumber,
        amountMinor: d.amountMinor,
        currency: d.currency,
        status,
        notes: null,
        rejectionReason: null,
        createdAt: d.createdAt,
        verifiedAt: d.paidAt,
      });
    }
  }

  combinedTopups.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const pendingTopup = combinedTopups.find((t) =>
    ["AWAITING_PAYMENT", "SUBMITTED", "UNDER_REVIEW", "PENDING"].includes(t.status)
  ) || null;

  const membership = subData?.membership || checkMembershipActive(user);
  const planName = subData?.activeSubscription?.tier?.name || (membership.isUnlimited ? "Lifetime Unlimited" : null);

  return NextResponse.json({
    currency: balance.currency,
    walletBalanceMinor: balance.walletBalanceMinor,
    walletBalanceFormatted: balance.walletBalanceFormatted,
    hasActiveMembership: membership.isActive,
    isUnlimited: membership.isUnlimited,
    daysRemaining: membership.daysRemaining,
    planName,
    freeCourseAllowanceRemaining: subData?.allowance?.remaining ?? null,
    freeCourseAllowanceTotal: subData?.allowance?.total ?? null,
    currentEra: activeEra || null,
    eras,
    transactions,
    pendingTopup: pendingTopup
      ? {
          ...pendingTopup,
          amountFormatted: formatMoney({ amountMinor: pendingTopup.amountMinor, currency: pendingTopup.currency, showFree: false }),
        }
      : null,
    topupHistory: combinedTopups.map((t) => ({
      ...t,
      amountFormatted: formatMoney({ amountMinor: t.amountMinor, currency: t.currency, showFree: false }),
    })),
    discordSupportUrl: siteSetting?.discordSupportUrl || "https://discord.gg/edclipse",
    paymentInstructions: siteSetting?.paymentInstructions || "Complete your external transfer and submit your transaction receipt in an Edclipse Discord payment ticket.",
    paymentTicketInstructions: siteSetting?.paymentTicketInstructions || "Provide your Order ID and attach payment receipt.",
  });
}
