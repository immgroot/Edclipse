import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser } from "@/lib/auth-server";
import { getUserWalletBalance, getUserWalletTransactions } from "@/lib/wallet";

export const dynamic = "force-dynamic";

export async function GET() {
  const { user, error } = await requireActiveUser();
  if (error || !user) {
    const status = error === "ACCOUNT_PENDING" ? 403 : 401;
    return NextResponse.json({ error: error || "Unauthorized" }, { status });
  }

  const [balance, transactions, topups, siteSetting] = await Promise.all([
    getUserWalletBalance(user.id),
    getUserWalletTransactions(user.id, 50),
    prisma.payment.findMany({
      where: {
        userId: user.id,
        purpose: "WALLET_TOP_UP",
      },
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
    prisma.siteSetting.findUnique({
      where: { id: "default" },
    }),
  ]);

  const pendingTopup = topups.find((t) =>
    ["AWAITING_PAYMENT", "SUBMITTED", "UNDER_REVIEW"].includes(t.status)
  ) || null;

  const now = new Date();
  const hasActiveMembership =
    user.membershipType === "UNLIMITED" ||
    Boolean(user.membershipExpiresAt && user.membershipExpiresAt > now);

  let daysRemaining = 0;
  if (user.membershipExpiresAt && user.membershipExpiresAt > now) {
    daysRemaining = Math.ceil(
      (user.membershipExpiresAt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
    );
  }

  return NextResponse.json({
    walletBalanceMinor: balance.walletBalanceMinor,
    walletBalanceFormatted: balance.walletBalanceFormatted,
    hasActiveMembership,
    isUnlimited: user.membershipType === "UNLIMITED",
    daysRemaining,
    transactions,
    pendingTopup: pendingTopup
      ? {
          ...pendingTopup,
          amountFormatted: `$${(pendingTopup.amountMinor / 100).toFixed(2)}`,
        }
      : null,
    topupHistory: topups.map((t) => ({
      ...t,
      amountFormatted: `$${(t.amountMinor / 100).toFixed(2)}`,
    })),
    discordSupportUrl: siteSetting?.discordSupportUrl || "https://discord.gg/edclipse",
    paymentInstructions: siteSetting?.paymentInstructions || "Complete your external transfer and submit your transaction receipt in an Edclipse Discord payment ticket.",
    paymentTicketInstructions: siteSetting?.paymentTicketInstructions || "Provide your Order ID and attach payment receipt.",
  });
}
