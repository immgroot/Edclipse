import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser, checkMembershipActive } from "@/lib/auth-server";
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

  const topupWhere: any = {
    userId: user.id,
    purpose: "WALLET_TOP_UP",
  };

  if (activeEra) {
    if (activeEra.eraNumber > 1) {
      topupWhere.walletEraId = activeEra.id;
    } else {
      topupWhere.OR = [{ walletEraId: activeEra.id }, { walletEraId: null, currency: user.walletCurrency }];
    }
  }

  const [balance, transactions, topups, eras, siteSetting] = await Promise.all([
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
  ]);

  const pendingTopup = topups.find((t) =>
    ["AWAITING_PAYMENT", "SUBMITTED", "UNDER_REVIEW"].includes(t.status)
  ) || null;

  const membership = checkMembershipActive(user);

  return NextResponse.json({
    currency: balance.currency,
    walletBalanceMinor: balance.walletBalanceMinor,
    walletBalanceFormatted: balance.walletBalanceFormatted,
    hasActiveMembership: membership.isActive,
    isUnlimited: membership.isUnlimited,
    daysRemaining: membership.daysRemaining,
    currentEra: activeEra || null,
    eras,
    transactions,
    pendingTopup: pendingTopup
      ? {
          ...pendingTopup,
          amountFormatted: formatMoney({ amountMinor: pendingTopup.amountMinor, currency: pendingTopup.currency, showFree: false }),
        }
      : null,
    topupHistory: topups.map((t) => ({
      ...t,
      amountFormatted: formatMoney({ amountMinor: t.amountMinor, currency: t.currency, showFree: false }),
    })),
    discordSupportUrl: siteSetting?.discordSupportUrl || "https://discord.gg/edclipse",
    paymentInstructions: siteSetting?.paymentInstructions || "Complete your external transfer and submit your transaction receipt in an Edclipse Discord payment ticket.",
    paymentTicketInstructions: siteSetting?.paymentTicketInstructions || "Provide your Order ID and attach payment receipt.",
  });
}
