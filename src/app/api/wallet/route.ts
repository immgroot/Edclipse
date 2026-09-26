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

  return NextResponse.json({
    walletBalanceMinor: balance.walletBalanceMinor,
    walletBalanceFormatted: balance.walletBalanceFormatted,
    transactions,
  });
}
