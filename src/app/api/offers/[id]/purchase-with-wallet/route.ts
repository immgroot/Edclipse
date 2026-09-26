import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser, createAuditLog } from "@/lib/auth-server";
import { getUserWalletBalance } from "@/lib/wallet";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireActiveUser();
  if (error || !user) {
    const status = error === "ACCOUNT_PENDING" ? 403 : 401;
    return NextResponse.json({ error: error || "Unauthorized access." }, { status });
  }

  const { id: offerId } = await params;

  try {
    const offer = await prisma.offer.findUnique({
      where: { id: offerId },
    });

    if (!offer || offer.status !== "ACTIVE") {
      return NextResponse.json(
        { error: "Offer is not available or has expired." },
        { status: 404 }
      );
    }

    const now = new Date();

    // 1. Strict Anti-Stacking Rule: Exactly ONE Active Subscription
    const activeSub = await prisma.subscriptionPeriod.findFirst({
      where: {
        userId: user.id,
        status: "ACTIVE",
        expiresAt: { gt: now },
      },
    });

    if (activeSub) {
      return NextResponse.json(
        {
          error:
            "An active membership subscription already exists. Early renewal or stacking is not permitted.",
          code: "ACTIVE_SUBSCRIPTION_EXISTS",
          activeSubscriptionExpiresAt: activeSub.expiresAt,
        },
        { status: 400 }
      );
    }

    // 2. Check Wallet Balance against Authoritative Offer Price
    const wallet = await getUserWalletBalance(user.id);
    if (wallet.walletBalanceMinor < offer.priceMinor) {
      const neededFormatted = `$${((offer.priceMinor - wallet.walletBalanceMinor) / 100).toFixed(2)}`;
      return NextResponse.json(
        {
          error: `Insufficient wallet balance. You need an additional ${neededFormatted} to activate this membership.`,
          requiredMinor: offer.priceMinor,
          currentBalanceMinor: wallet.walletBalanceMinor,
          code: "INSUFFICIENT_FUNDS",
        },
        { status: 400 }
      );
    }

    // 3. Per-User Limit
    const userRedemptions = await prisma.subscriptionPeriod.count({
      where: { userId: user.id, offerId: offer.id },
    });

    if (userRedemptions >= offer.perUserLimit) {
      return NextResponse.json(
        { error: "You have reached the maximum allowed activations for this offer." },
        { status: 400 }
      );
    }

    // 4. Max Redemptions
    if (offer.maxRedemptions && offer.redemptionCount >= offer.maxRedemptions) {
      return NextResponse.json(
        { error: "This promotion has reached its redemption limit." },
        { status: 400 }
      );
    }

    // 5. Calculations
    const durationDays = offer.durationDays || 45;
    const expiresAt = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000);
    const totalAllowance = offer.baseAllowance + offer.bonusAllowance;

    // 6. Atomic Transaction: Payment + Wallet Debit + Subscription Period + User Update
    const purchaseResult = await prisma.$transaction(async (tx) => {
      // Create Payment record
      const payment = await tx.payment.create({
        data: {
          userId: user.id,
          amountMinor: offer.priceMinor,
          currency: offer.currency || "USD",
          status: "COMPLETED",
          purpose: "SUBSCRIPTION_PURCHASE",
          paymentMethod: "WALLET",
          notes: `Membership purchase with wallet: ${offer.name}`,
          verifiedAt: now,
        },
      });

      // Debit User Wallet
      await tx.user.update({
        where: { id: user.id },
        data: {
          walletBalanceMinor: { decrement: offer.priceMinor },
        },
      });

      // Record Wallet Transaction
      const walletTx = await tx.walletTransaction.create({
        data: {
          userId: user.id,
          amountMinor: -offer.priceMinor,
          currency: offer.currency || "USD",
          type: "PURCHASE",
          status: "COMPLETED",
          source: "SUBSCRIPTION_PURCHASE",
          referenceId: offer.id,
          paymentId: payment.id,
          description: `Purchased membership: ${offer.name}`,
        },
      });

      // Create Subscription Period Snapshot
      const subscriptionPeriod = await tx.subscriptionPeriod.create({
        data: {
          userId: user.id,
          offerId: offer.id,
          paymentId: payment.id,
          status: "ACTIVE",
          startedAt: now,
          expiresAt,
          offerNameSnapshot: offer.name,
          durationDaysSnapshot: durationDays,
          baseAllowanceSnapshot: offer.baseAllowance,
          bonusAllowanceSnapshot: offer.bonusAllowance,
          totalAllowanceSnapshot: totalAllowance,
          priceSnapshot: offer.priceMinor,
          currencySnapshot: offer.currency,
          source: "PURCHASE",
          notes: `Activated via wallet purchase ($${(offer.priceMinor / 100).toFixed(2)})`,
        },
      });

      // Update User Membership
      await tx.user.update({
        where: { id: user.id },
        data: {
          membershipType: "NORMAL",
          membershipStartedAt: now,
          membershipExpiresAt: expiresAt,
          freeCourseAllowance: totalAllowance,
        },
      });

      // Increment redemption count
      await tx.offer.update({
        where: { id: offer.id },
        data: { redemptionCount: { increment: 1 } },
      });

      // Loyalty bonus points if applicable
      if (offer.bonusLoyaltyPoints > 0) {
        await tx.user.update({
          where: { id: user.id },
          data: { loyaltyPoints: { increment: offer.bonusLoyaltyPoints } },
        });

        await tx.loyaltyTransaction.create({
          data: {
            userId: user.id,
            pointsDelta: offer.bonusLoyaltyPoints,
            type: "PROMOTION_BONUS",
            source: "OFFER_BONUS",
            reference: offer.id,
            description: `Loyalty bonus points for subscribing to ${offer.name}`,
          },
        });
      }

      // Referral qualification
      const loyaltySetting = await tx.loyaltySetting.findUnique({
        where: { id: "default" },
      });
      const isReferralEnabled = loyaltySetting ? loyaltySetting.referralProgramEnabled : true;
      const pointsToAward = loyaltySetting ? loyaltySetting.pointsPerQualifiedReferral : 50;

      const pendingReferral = await tx.referral.findFirst({
        where: {
          referredUserId: user.id,
          status: "PENDING",
        },
      });

      if (pendingReferral && isReferralEnabled && pointsToAward > 0) {
        await tx.referral.update({
          where: { id: pendingReferral.id },
          data: {
            status: "QUALIFIED",
            rewardIssuedAt: now,
          },
        });

        await tx.user.update({
          where: { id: pendingReferral.referrerId },
          data: { loyaltyPoints: { increment: pointsToAward } },
        });

        await tx.loyaltyTransaction.create({
          data: {
            userId: pendingReferral.referrerId,
            pointsDelta: pointsToAward,
            type: "REFERRAL_REWARD",
            source: "REFERRAL",
            reference: subscriptionPeriod.id,
            description: `Referral reward points (${pointsToAward} pts) for subscription by ${user.name || user.email}`,
          },
        });
      }

      return { payment, walletTx, subscriptionPeriod };
    });

    await createAuditLog({
      action: "STUDENT_SUBSCRIPTION_PURCHASE_WALLET",
      userId: user.id,
      metadata: {
        paymentId: purchaseResult.payment.id,
        amountMinor: offer.priceMinor,
        offerName: offer.name,
        subscriptionPeriodId: purchaseResult.subscriptionPeriod.id,
      },
    });

    return NextResponse.json({
      success: true,
      message: `Successfully purchased ${offer.name}!`,
      subscriptionPeriod: purchaseResult.subscriptionPeriod,
    });
  } catch (err) {
    console.error("Subscription wallet purchase error:", err);
    return NextResponse.json({ error: "Failed to process subscription purchase." }, { status: 500 });
  }
}
