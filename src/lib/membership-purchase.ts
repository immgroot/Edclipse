import { prisma } from "@/lib/db";
import { generateOrderNumber } from "@/lib/order-utils";
import { resolveItemPriceForRegion, formatMoney } from "@/lib/payments/regional";
import { resolvePurchaseAllowance } from "@/lib/membership-allowances";
import { assertManualRenewalAuthorization } from "@/lib/membership-renewal";
import { getOrCreateActiveWalletEra } from "@/lib/wallet";
import { qualifyReferralForSubscriptionPurchase } from "@/lib/referral-service";

export interface PurchaseOfferResult {
  success: boolean;
  code?: string;
  error?: string;
  receiptNumber?: string;
  paymentId?: string;
  subscriptionPeriodId?: string;
  requiredMinor?: number;
  currentBalanceMinor?: number;
  subscription?: {
    offerName: string;
    durationDays: number;
    totalAllowance: number;
    expiresAt: Date;
    priceMinor: number;
  };
}

export interface PurchaseConfirmationOptions {
  expectedPriceMinor?: number;
  expectedDurationDays?: number;
  expectedAllowance?: number;
  isInteractiveUserAction?: boolean;
}

/**
 * Server-authoritative purchase validation and atomic execution for
 * subscribing to an Offer using stored Edclipse Wallet balance.
 */
export async function purchaseOfferWithWallet(
  userId: string,
  offerId: string,
  options?: PurchaseConfirmationOptions
): Promise<PurchaseOfferResult> {
  const now = new Date();

  // DEC-026: Enforce manual-only renewal policy (strictly blocks automated recurring charges)
  const manualAuth = assertManualRenewalAuthorization({
    isInteractiveUserAction: options?.isInteractiveUserAction !== false,
    paymentMethod: "WALLET",
  });
  if (!manualAuth.allowed) {
    return {
      success: false,
      code: "AUTO_RENEW_PROHIBITED",
      error: manualAuth.error,
    };
  }

  // 1. Validate User
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      status: true,
      walletBalanceMinor: true,
      pricingRegion: true,
      walletCurrency: true,
    },
  });

  if (!user || user.status !== "ACTIVE") {
    return {
      success: false,
      code: "ACCOUNT_INACTIVE",
      error: "User account is not active.",
    };
  }

  // 2. Validate Offer (Authoritative from DB)
  const offer = await prisma.offer.findUnique({
    where: { id: offerId },
  });

  if (!offer || offer.status !== "ACTIVE") {
    return {
      success: false,
      code: "OFFER_NOT_FOUND",
      error: "Offer is not available or has expired.",
    };
  }

  // Date windows
  if (offer.startDate && now < offer.startDate) {
    return {
      success: false,
      code: "OFFER_NOT_STARTED",
      error: "This offer promotion has not started yet.",
    };
  }
  if (offer.endDate && now > offer.endDate) {
    return {
      success: false,
      code: "OFFER_EXPIRED",
      error: "This offer promotion has concluded.",
    };
  }

  // 3. Strict Anti-Stacking Rule: Exactly ONE Active Subscription
  const activeSub = await prisma.subscriptionPeriod.findFirst({
    where: {
      userId: user.id,
      status: "ACTIVE",
      expiresAt: { gt: now },
    },
  });

  if (activeSub) {
    return {
      success: false,
      code: "ACTIVE_SUBSCRIPTION_EXISTS",
      error: "An active membership subscription already exists. Early renewal or stacking is not permitted.",
    };
  }

  // 4. Eligibility: FIRST_SUBSCRIPTION_ONLY & RETURNING_SUBSCRIBERS
  const priorSubscriptionsCount = await prisma.subscriptionPeriod.count({
    where: { userId: user.id },
  });

  if (offer.eligibility === "FIRST_SUBSCRIPTION_ONLY" && priorSubscriptionsCount > 0) {
    return {
      success: false,
      code: "INELIGIBLE_FOR_OFFER",
      error: "The Welcome Offer is only available for your first subscription period.",
    };
  }

  if (offer.eligibility === "RETURNING_SUBSCRIBERS" && priorSubscriptionsCount === 0) {
    return {
      success: false,
      code: "INELIGIBLE_FOR_OFFER",
      error: "This offer is reserved for returning subscribers.",
    };
  }

  // 5. Per-User Limit
  const userRedemptions = await prisma.subscriptionPeriod.count({
    where: { userId: user.id, offerId: offer.id },
  });

  if (userRedemptions >= offer.perUserLimit) {
    return {
      success: false,
      code: "USER_LIMIT_REACHED",
      error: "You have reached the maximum allowed activations for this offer.",
    };
  }

  // 6. Max Redemptions
  if (offer.maxRedemptions && offer.redemptionCount >= offer.maxRedemptions) {
    return {
      success: false,
      code: "OFFER_SOLD_OUT",
      error: "This promotion has reached its maximum global redemption limit.",
    };
  }

  // 7. Authoritative Wallet Balance Check (ZERO SIDE EFFECTS IF INSUFFICIENT)
  const requiredMinor = offer.priceMinor;
  if (requiredMinor > 0 && user.walletBalanceMinor < requiredMinor) {
    const needed = formatMoney({
      amountMinor: requiredMinor - user.walletBalanceMinor,
      currency: offer.currency || user.walletCurrency || (user.pricingRegion === "PK" ? "PKR" : user.pricingRegion === "IN" ? "INR" : "USD"),
      showFree: false,
    });
    return {
      success: false,
      code: "INSUFFICIENT_FUNDS",
      error: `Insufficient wallet balance. You need an additional ${needed} to subscribe.`,
      requiredMinor,
      currentBalanceMinor: user.walletBalanceMinor,
    };
  }

  // 8. Calculations
  const durationDays = offer.durationDays || 45;
  const expiresAt = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000);
  const totalAllowance = offer.baseAllowance + offer.bonusAllowance;
  const receiptNumber = generateOrderNumber("EDC-PAY");

  // Stale Quote Protection
  if (typeof options?.expectedPriceMinor === "number" && options.expectedPriceMinor !== requiredMinor) {
    return {
      success: false,
      code: "STALE_QUOTE",
      error: "Offer price has changed since review. Please review the updated price before confirming.",
      requiredMinor,
      currentBalanceMinor: user.walletBalanceMinor,
    };
  }

  if (typeof options?.expectedDurationDays === "number" && options.expectedDurationDays !== durationDays) {
    return {
      success: false,
      code: "STALE_QUOTE",
      error: "Offer duration terms have changed since review. Please review before confirming.",
      requiredMinor,
      currentBalanceMinor: user.walletBalanceMinor,
    };
  }

  if (typeof options?.expectedAllowance === "number" && options.expectedAllowance !== totalAllowance) {
    return {
      success: false,
      code: "STALE_QUOTE",
      error: "Offer course allowance terms have changed since review. Please review before confirming.",
      requiredMinor,
      currentBalanceMinor: user.walletBalanceMinor,
    };
  }

  // 9. Atomic Transaction
  return await prisma.$transaction(
    async (tx) => {
      // Explicit pessimistic row-level lock on User to prevent concurrent double-subscription
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;

      // Strict Anti-Stacking Rule: Re-verify active subscription under lock
      const lockedActiveSub = await tx.subscriptionPeriod.findFirst({
        where: {
          userId: user.id,
          status: "ACTIVE",
          expiresAt: { gt: now },
        },
      });

      if (lockedActiveSub) {
        throw new Error("ACTIVE_SUBSCRIPTION_EXISTS");
      }

      // Re-verify Per-User Limit under lock
      if (offer.perUserLimit) {
        const lockedUserRedemptions = await tx.subscriptionPeriod.count({
          where: { userId: user.id, offerId: offer.id },
        });
        if (lockedUserRedemptions >= offer.perUserLimit) {
          throw new Error("USER_LIMIT_REACHED");
        }
      }

      // Re-verify Max Global Redemptions under lock
      if (offer.maxRedemptions) {
        const lockedOffer = await tx.offer.findUnique({
          where: { id: offer.id },
          select: { redemptionCount: true, maxRedemptions: true },
        });
        if (lockedOffer && lockedOffer.maxRedemptions && lockedOffer.redemptionCount >= lockedOffer.maxRedemptions) {
          throw new Error("OFFER_SOLD_OUT");
        }
      }

      // Re-verify wallet with non-negative check
      if (requiredMinor > 0) {
        const refreshedUser = await tx.user.findUnique({
          where: { id: user.id },
          select: { walletBalanceMinor: true },
        });

        if (!refreshedUser || refreshedUser.walletBalanceMinor < requiredMinor) {
          throw new Error("INSUFFICIENT_FUNDS_RACE");
        }
      }

      // Create Verified Payment Record
      const payment = await tx.payment.create({
        data: {
          userId: user.id,
          orderNumber: receiptNumber,
          amountMinor: requiredMinor,
          currency: offer.currency || "USD",
          purpose: "SUBSCRIPTION_PURCHASE",
          status: "PAID",
          paymentMethod: "WALLET",
          offerId: offer.id,
          offerNameSnapshot: offer.name,
          regularPriceSnapshot: offer.priceMinor,
          purchasePriceSnapshot: offer.priceMinor,
          durationDaysSnapshot: durationDays,
          allowanceSnapshot: totalAllowance,
          loyaltyBonusSnapshot: offer.bonusLoyaltyPoints,
          notes: `Wallet membership purchase: ${offer.name} (${receiptNumber})`,
          verifiedAt: now,
        },
      });

      // Record Wallet Transaction if funds spent
      if (requiredMinor > 0) {
        const activeEra = await getOrCreateActiveWalletEra(user.id, tx);
        await tx.walletTransaction.create({
          data: {
            userId: user.id,
            amountMinor: -requiredMinor,
            currency: offer.currency || "USD",
            type: "SUBSCRIPTION_PURCHASE",
            status: "COMPLETED",
            source: "STUDENT_CHECKOUT",
            referenceId: receiptNumber,
            paymentId: payment.id,
            description: `Purchased membership: ${offer.name} (${receiptNumber})`,
            walletEraId: activeEra?.id || null,
          },
        });

        // Enforce atomic conditional decrement to guarantee balance cannot go below zero
        const updateCount = await tx.$executeRaw`
          UPDATE "User"
          SET "walletBalanceMinor" = "walletBalanceMinor" - ${requiredMinor}
          WHERE id = ${user.id} AND "walletBalanceMinor" >= ${requiredMinor}
        `;
        if (updateCount === 0) {
          throw new Error("INSUFFICIENT_FUNDS_RACE: Concurrency conflict during membership wallet debit.");
        }
      }

      // Create Subscription Period with benefit snapshots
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
          notes: `Activated via wallet purchase (${formatMoney({ amountMinor: requiredMinor, currency: offer.currency || user.walletCurrency || "USD" })}) • ${receiptNumber}`,
        },
      });

      // Update User Membership, Allowance, and Loyalty Points in single atomic step
      const userUpdateData: any = {
        membershipType: "NORMAL",
        membershipStartedAt: now,
        membershipExpiresAt: expiresAt,
        freeCourseAllowance: totalAllowance,
      };

      if (offer.bonusLoyaltyPoints > 0) {
        userUpdateData.loyaltyPoints = { increment: offer.bonusLoyaltyPoints };
      }

      await tx.user.update({
        where: { id: user.id },
        data: userUpdateData,
      });

      // Award loyalty transaction if applicable
      if (offer.bonusLoyaltyPoints > 0) {
        await tx.loyaltyTransaction.create({
          data: {
            userId: user.id,
            pointsDelta: offer.bonusLoyaltyPoints,
            type: "PROMOTION_BONUS",
            source: "SUBSCRIPTION_PURCHASE",
            reference: receiptNumber,
            description: `Promotion bonus for subscribing to ${offer.name}`,
          },
        });
      }

      // Increment Offer Redemptions
      await tx.offer.update({
        where: { id: offer.id },
        data: { redemptionCount: { increment: 1 } },
      });

      // Create Notification
      await tx.notification.create({
        data: {
          userId: user.id,
          title: "Membership Activated",
          message: `Your ${offer.name} is now active! Duration: ${durationDays} days with ${totalAllowance} course selections. Receipt: ${receiptNumber}`,
          type: "PAYMENT",
          link: "/account",
        },
      });

      // Referral Qualification Check (Rule: SUBSCRIPTION_PURCHASE)
      await qualifyReferralForSubscriptionPurchase(tx, {
        referredUserId: user.id,
        paymentId: payment.id,
        subscriptionPeriodId: subscriptionPeriod.id,
      });

      // Create Audit Log
      await tx.auditLog.create({
        data: {
          action: "SUBSCRIPTION_PURCHASED_WALLET",
          userId: user.id,
          metadata: JSON.stringify({
            offerId: offer.id,
            offerName: offer.name,
            receiptNumber,
            amountMinor: requiredMinor,
            durationDays,
            allowance: totalAllowance,
          }),
        },
      });

      return {
        success: true,
        receiptNumber,
        paymentId: payment.id,
        subscriptionPeriodId: subscriptionPeriod.id,
        subscription: {
          offerName: offer.name,
          durationDays,
          totalAllowance,
          expiresAt,
          priceMinor: requiredMinor,
        },
      };
    },
    {
      timeout: 25000,
      maxWait: 15000,
    }
  ).catch((err) => {
    if (err.message === "ACTIVE_SUBSCRIPTION_EXISTS") {
      return {
        success: false,
        code: "ACTIVE_SUBSCRIPTION_EXISTS",
        error: "An active membership subscription already exists. Early renewal or stacking is not permitted.",
      };
    }
    if (err.message === "USER_LIMIT_REACHED") {
      return {
        success: false,
        code: "USER_LIMIT_REACHED",
        error: "You have reached the maximum allowed activations for this offer.",
      };
    }
    if (err.message === "OFFER_SOLD_OUT") {
      return {
        success: false,
        code: "OFFER_SOLD_OUT",
        error: "This promotion has reached its maximum global redemption limit.",
      };
    }
    if (err.message === "INSUFFICIENT_FUNDS_RACE") {
      return {
        success: false,
        code: "INSUFFICIENT_FUNDS",
        error: "Insufficient wallet balance during concurrent purchase.",
      };
    }
    console.error("Wallet purchase transaction failed:", err);
    return {
      success: false,
      code: "TRANSACTION_FAILED",
      error: "Purchase failed due to a database error. No funds were debited.",
    };
  });
}

export interface PurchaseTierResult {
  success: boolean;
  code?: string;
  error?: string;
  receiptNumber?: string;
  paymentId?: string;
  subscriptionPeriodId?: string;
  requiredMinor?: number;
  currentBalanceMinor?: number;
  subscription?: {
    tierName: string;
    durationDays: number;
    courseAllowance: number;
    isUnlimited: boolean;
    expiresAt: Date;
    priceMinor: number;
  };
}

/**
 * Server-authoritative purchase and atomic execution for
 * subscribing to a MembershipTier using stored Edclipse Wallet balance.
 */
export async function purchaseTierWithWallet(
  userId: string,
  tierId: string,
  options?: PurchaseConfirmationOptions
): Promise<PurchaseTierResult> {
  const now = new Date();

  // DEC-026: Enforce manual-only renewal policy (strictly blocks automated recurring charges)
  const manualAuth = assertManualRenewalAuthorization({
    isInteractiveUserAction: options?.isInteractiveUserAction !== false,
    paymentMethod: "WALLET",
  });
  if (!manualAuth.allowed) {
    return {
      success: false,
      code: "AUTO_RENEW_PROHIBITED",
      error: manualAuth.error,
    };
  }

  // 1. Validate User
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      status: true,
      walletBalanceMinor: true,
      pricingRegion: true,
    },
  });

  if (!user || user.status !== "ACTIVE") {
    return {
      success: false,
      code: "ACCOUNT_INACTIVE",
      error: "User account is not active.",
    };
  }

  // 2. Validate Tier (Authoritative from DB)
  const tier = await prisma.membershipTier.findUnique({
    where: { id: tierId },
  });

  if (!tier || !tier.isActive) {
    return {
      success: false,
      code: "TIER_NOT_FOUND",
      error: "Membership plan is not available or inactive.",
    };
  }

  // 3. Strict Anti-Stacking & Early Renewal Policy (DEC-026 & 04_MEMBERSHIP_AND_DURATIONS.md)
  const activeSub = await prisma.subscriptionPeriod.findFirst({
    where: {
      userId: user.id,
      status: "ACTIVE",
      expiresAt: { gt: now },
    },
    orderBy: { expiresAt: "desc" },
  });

  // If active subscription exists for a DIFFERENT tier, plan switches occur after expiration
  if (activeSub && activeSub.tierId !== tier.id) {
    return {
      success: false,
      code: "ACTIVE_SUBSCRIPTION_EXISTS",
      error: "An active membership subscription already exists for a different tier. Plan switches occur upon expiration.",
    };
  }

  // 4. Server-Authoritative Price Resolution & Wallet Balance Check
  const priceRes = resolveItemPriceForRegion({
    pricingRegion: user.pricingRegion || "GLOBAL",
    basePriceMinor: tier.priceMinor,
    baseCurrency: tier.currency || "USD",
    pricePKRMinor: tier.pricePKRMinor,
    priceINRMinor: tier.priceINRMinor,
  });

  const requiredMinor = priceRes.effectivePriceMinor;
  if (requiredMinor > 0 && user.walletBalanceMinor < requiredMinor) {
    const needed = formatMoney({
      amountMinor: requiredMinor - user.walletBalanceMinor,
      currency: priceRes.effectiveCurrency,
      showFree: false,
    });
    return {
      success: false,
      code: "INSUFFICIENT_FUNDS",
      error: `Insufficient wallet balance. You need an additional ${needed} to subscribe.`,
      requiredMinor,
      currentBalanceMinor: user.walletBalanceMinor,
    };
  }

  const durationDays = tier.durationDays || 30;
  // Canonical Early Renewal Policy: if active, extends from currentExpiry; if expired, extends from now
  const startAnchor = activeSub ? activeSub.expiresAt : now;
  const expiresAt = new Date(startAnchor.getTime() + durationDays * 24 * 60 * 60 * 1000);

  // DEC-030: Resolve initial vs renewal course allowance to prevent repeated initial bonuses
  const priorTierSubscriptionsCount = await prisma.subscriptionPeriod.count({
    where: {
      userId: user.id,
      tierId: tier.id,
    },
  });
  const isRenewal = Boolean(activeSub) || priorTierSubscriptionsCount > 0;
  const { allowance: totalAllowance } = resolvePurchaseAllowance(tier, isRenewal);
  const receiptNumber = generateOrderNumber("EDC-MEM");

  // Stale Quote Protection
  if (typeof options?.expectedPriceMinor === "number" && options.expectedPriceMinor !== requiredMinor) {
    return {
      success: false,
      code: "STALE_QUOTE",
      error: "Membership pricing has changed since review. Please review the updated price before confirming.",
      requiredMinor,
      currentBalanceMinor: user.walletBalanceMinor,
    };
  }

  if (typeof options?.expectedDurationDays === "number" && options.expectedDurationDays !== durationDays) {
    return {
      success: false,
      code: "STALE_QUOTE",
      error: "Membership duration terms have changed since review. Please review the updated terms before confirming.",
      requiredMinor,
      currentBalanceMinor: user.walletBalanceMinor,
    };
  }

  if (typeof options?.expectedAllowance === "number" && options.expectedAllowance !== totalAllowance) {
    return {
      success: false,
      code: "STALE_QUOTE",
      error: "Membership course allowance terms have changed since review. Please review the updated terms before confirming.",
      requiredMinor,
      currentBalanceMinor: user.walletBalanceMinor,
    };
  }

  return await prisma.$transaction(
    async (tx) => {
      // Explicit pessimistic row-level lock on User to prevent concurrent double-subscription
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;

      // Strict Anti-Stacking & Early Renewal Policy: Re-verify active subscription under lock
      const lockedActiveSub = await tx.subscriptionPeriod.findFirst({
        where: {
          userId: user.id,
          status: "ACTIVE",
          expiresAt: { gt: now },
        },
        orderBy: { expiresAt: "desc" },
      });

      if (lockedActiveSub && lockedActiveSub.tierId !== tier.id) {
        throw new Error("ACTIVE_SUBSCRIPTION_EXISTS");
      }

      const lockedStartAnchor = lockedActiveSub ? lockedActiveSub.expiresAt : now;
      const lockedExpiresAt = new Date(lockedStartAnchor.getTime() + durationDays * 24 * 60 * 60 * 1000);

      // Re-verify wallet balance in transaction
      if (requiredMinor > 0) {
        const refreshedUser = await tx.user.findUnique({
          where: { id: user.id },
          select: { walletBalanceMinor: true },
        });

        if (!refreshedUser || refreshedUser.walletBalanceMinor < requiredMinor) {
          throw new Error("INSUFFICIENT_FUNDS_RACE");
        }
      }

      // Create Payment Record
      const payment = await tx.payment.create({
        data: {
          userId: user.id,
          orderNumber: receiptNumber,
          amountMinor: requiredMinor,
          currency: priceRes.effectiveCurrency,
          pricingRegion: priceRes.region,
          regionalRuleSnapshot: priceRes.ruleApplied,
          purpose: "SUBSCRIPTION_PURCHASE",
          status: "PAID",
          paymentMethod: "WALLET",
          tierId: tier.id,
          offerNameSnapshot: tier.name,
          regularPriceSnapshot: tier.priceMinor,
          purchasePriceSnapshot: requiredMinor,
          durationDaysSnapshot: durationDays,
          allowanceSnapshot: totalAllowance,
          loyaltyBonusSnapshot: 0,
          notes: `Wallet tier purchase: ${tier.name} (${receiptNumber}) [${priceRes.formattedPrice}]`,
          verifiedAt: now,
        },
      });

      // Record Wallet Transaction (debit)
      if (requiredMinor > 0) {
        await tx.walletTransaction.create({
          data: {
            userId: user.id,
            amountMinor: -requiredMinor,
            currency: priceRes.effectiveCurrency,
            type: "SUBSCRIPTION_PURCHASE",
            status: "COMPLETED",
            source: "STUDENT_CHECKOUT",
            referenceId: receiptNumber,
            paymentId: payment.id,
            description: `Purchased membership: ${tier.name} (${receiptNumber})`,
          },
        });
      }

      // Create Subscription Period with benefit snapshots (startedAt = lockedStartAnchor, expiresAt = lockedExpiresAt)
      const subscriptionPeriod = await tx.subscriptionPeriod.create({
        data: {
          userId: user.id,
          tierId: tier.id,
          paymentId: payment.id,
          status: "ACTIVE",
          startedAt: lockedStartAnchor,
          expiresAt: lockedExpiresAt,
          tierNameSnapshot: tier.name,
          offerNameSnapshot: tier.name,
          durationDaysSnapshot: durationDays,
          baseAllowanceSnapshot: tier.courseAllowance,
          bonusAllowanceSnapshot: 0,
          totalAllowanceSnapshot: totalAllowance,
          priceSnapshot: requiredMinor,
          currencySnapshot: priceRes.effectiveCurrency,
          source: "PURCHASE",
          notes: `Activated tier via wallet (${priceRes.formattedPrice}) • ${receiptNumber}`,
        },
      });

      // Update User table
      // Strict Anti-Stacking & Early Renewal Invariant (DEC-007, DEC-026, DEC-030):
      // During an EARLY renewal (where lockedActiveSub exists and lockedActiveSub.expiresAt > now),
      // the user is currently inside an active period (P1). Their current active allowance and startedAt
      // must remain untouched. The future period's allowance will activate at the renewal boundary (startedAt).
      // If there is NO active subscription, initialize membershipStartedAt and grant tier allowance immediately.
      const userUpdateData: any = {
        membershipType: tier.isUnlimited ? "UNLIMITED" : "NORMAL",
        membershipExpiresAt: lockedExpiresAt,
        isUnlimitedFreeCourses: tier.isUnlimited,
      };

      if (!lockedActiveSub) {
        userUpdateData.membershipStartedAt = now;
        userUpdateData.freeCourseAllowance = tier.isUnlimited ? 999 : totalAllowance;
      } else if (tier.isUnlimited) {
        userUpdateData.freeCourseAllowance = 999;
      }

      if (requiredMinor > 0) {
        userUpdateData.walletBalanceMinor = { decrement: requiredMinor };
      }

      await tx.user.update({
        where: { id: user.id },
        data: userUpdateData,
      });

      // Referral Qualification Check (Rule: SUBSCRIPTION_PURCHASE)
      await qualifyReferralForSubscriptionPurchase(tx, {
        referredUserId: user.id,
        paymentId: payment.id,
        subscriptionPeriodId: subscriptionPeriod.id,
      });

      // Audit Log
      await tx.auditLog.create({
        data: {
          action: "MEMBERSHIP_TIER_PURCHASED_WALLET",
          userId: user.id,
          metadata: JSON.stringify({
            tierId: tier.id,
            tierName: tier.name,
            receiptNumber,
            amountMinor: requiredMinor,
            durationDays,
            courseAllowance: tier.courseAllowance,
            isUnlimited: tier.isUnlimited,
          }),
        },
      });

      return {
        success: true,
        receiptNumber,
        paymentId: payment.id,
        subscriptionPeriodId: subscriptionPeriod.id,
        subscription: {
          tierName: tier.name,
          durationDays,
          courseAllowance: tier.courseAllowance,
          isUnlimited: tier.isUnlimited,
          expiresAt,
          priceMinor: requiredMinor,
        },
      };
    },
    { timeout: 25000, maxWait: 15000 }
  ).catch((err) => {
    if (err.message === "ACTIVE_SUBSCRIPTION_EXISTS") {
      return {
        success: false,
        code: "ACTIVE_SUBSCRIPTION_EXISTS",
        error: "An active membership subscription already exists for a different tier. Plan switches occur upon expiration.",
      };
    }
    if (err.message === "INSUFFICIENT_FUNDS_RACE") {
      return {
        success: false,
        code: "INSUFFICIENT_FUNDS",
        error: "Insufficient wallet balance during concurrent purchase.",
      };
    }
    console.error("Wallet tier purchase failed:", err);
    return {
      success: false,
      code: "TRANSACTION_FAILED",
      error: "Purchase failed due to a database error. No funds were debited.",
    };
  });
}
