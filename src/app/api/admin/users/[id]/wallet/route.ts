import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createAuditLog } from "@/lib/auth-server";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import {
  getUserWalletBalance,
  getUserWalletTransactions,
  creditUserWallet,
  debitUserWallet,
} from "@/lib/wallet";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffCapability40("users.detail.wallet.view");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id: userId } = await params;

  const targetUser = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true, walletCurrency: true, pricingRegion: true },
  });

  if (!targetUser) {
    return NextResponse.json({ error: "Student not found" }, { status: 404 });
  }

  const [balance, transactions] = await Promise.all([
    getUserWalletBalance(userId),
    getUserWalletTransactions(userId, 50),
  ]);

  return NextResponse.json({
    user: targetUser,
    currency: balance.currency,
    walletBalanceMinor: balance.walletBalanceMinor,
    walletBalanceFormatted: balance.walletBalanceFormatted,
    transactions,
  });
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffCapability40("users.detail.wallet.adjust_balance");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id: userId } = await params;

  try {
    const targetUser = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true, walletCurrency: true, pricingRegion: true },
    });

    if (!targetUser) {
      return NextResponse.json({ error: "Student not found" }, { status: 404 });
    }

    const userCurrency =
      targetUser.walletCurrency ||
      (targetUser.pricingRegion === "PK" ? "PKR" : targetUser.pricingRegion === "IN" ? "INR" : "USD");

    const body = await req.json();
    const { action, amountMinor, reason, referenceId } = body;

    if (!action || !["CREDIT", "DEBIT"].includes(action)) {
      return NextResponse.json(
        { error: "Invalid action. Must be 'CREDIT' or 'DEBIT'." },
        { status: 400 }
      );
    }

    if (typeof amountMinor !== "number" || isNaN(amountMinor) || amountMinor <= 0) {
      return NextResponse.json(
        { error: "A positive amount (in cents/minor units) is required." },
        { status: 400 }
      );
    }

    if (!reason || typeof reason !== "string" || reason.trim().length === 0) {
      return NextResponse.json(
        { error: "A description/reason for the wallet adjustment is required." },
        { status: 400 }
      );
    }

    const cleanAmount = Math.floor(amountMinor);
    const cleanReason = reason.trim();
    const cleanRef = referenceId ? String(referenceId).trim() : undefined;

    let transaction;
    if (action === "CREDIT") {
      transaction = await creditUserWallet({
        userId,
        amountMinor: cleanAmount,
        currency: userCurrency,
        type: "ADMIN_CREDIT",
        source: "ADMIN_ADJUSTMENT",
        description: cleanReason,
        referenceId: cleanRef,
        createdByAdminId: auth.user.id,
      });
    } else {
      // DEBIT
      try {
        transaction = await debitUserWallet({
          userId,
          amountMinor: cleanAmount,
          currency: userCurrency,
          expectedCurrency: userCurrency,
          type: "ADMIN_DEBIT",
          source: "ADMIN_ADJUSTMENT",
          description: cleanReason,
          referenceId: cleanRef,
          createdByAdminId: auth.user.id,
        });
      } catch (debitErr: any) {
        return NextResponse.json(
          { error: debitErr.message || "Failed to debit wallet. Check balance." },
          { status: 400 }
        );
      }
    }

    const newBalance = await getUserWalletBalance(userId);

    await createAuditLog({
      action: "ADMIN_WALLET_ADJUSTMENT",
      userId,
      adminId: auth.user.id,
      metadata: {
        action,
        amountMinor: cleanAmount,
        currency: newBalance.currency,
        reason: cleanReason,
        referenceId: cleanRef,
        newBalanceMinor: newBalance.walletBalanceMinor,
      },
    });

    return NextResponse.json({
      success: true,
      transaction,
      currency: newBalance.currency,
      walletBalanceMinor: newBalance.walletBalanceMinor,
      walletBalanceFormatted: newBalance.walletBalanceFormatted,
    });
  } catch (err) {
    console.error("Admin wallet adjustment error:", err);
    return NextResponse.json({ error: "Failed to adjust student wallet." }, { status: 500 });
  }
}
