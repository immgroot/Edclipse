import { NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth-server";
import { getUserWalletBalance, getUserWalletTransactions } from "@/lib/wallet";

export const dynamic = "force-dynamic";

export async function GET() {
  const { user, error } = await requireActiveUser();
  if (error || !user) {
    const status = error === "ACCOUNT_PENDING" ? 403 : 401;
    return NextResponse.json({ error: error || "Unauthorized" }, { status });
  }

  const [balance, transactions] = await Promise.all([
    getUserWalletBalance(user.id),
    getUserWalletTransactions(user.id, 50),
  ]);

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
  });
}
