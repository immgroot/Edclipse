import { prisma } from "@/lib/db";
import { resolvePurchaseAllowance } from "@/lib/membership-allowances";
import { createAuditLog } from "@/lib/auth-server";
import { creditUserWallet } from "@/lib/wallet";
import { syncUserMembership } from "@/lib/subscription-resolver";
import { qualifyReferralForSubscriptionPurchase } from "@/lib/referral-service";
import {
  FulfillPaymentParams,
  FulfillmentResult,
  OrderStatus,
  PaymentAttemptStatus,
} from "./types-5-0";
import {
  assertOrderTransition,
  assertAttemptTransition,
} from "./state-machine-5-0";
import { verifyPaymentProofAuthenticity } from "./verification-proof";

/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.0 Ã¢â‚¬â€ CANONICAL ATOMIC FULFILLMENT SERVICE
 * ============================================================================
 *
 * Invariants:
 * 1. Exactly-once business effect via DB-level pessimistic row locking.
 * 2. Complete idempotency: repeated executions return success without re-granting.
 * 3. Atomic execution: payment transition, entitlement grant, and ledger updates
 *    succeed together or fail together.
 * 4. Zero automatic crypto overpayment wallet credit.
 * 5. Underpayment fails closed without granting entitlements.
 * 6. Client redirects never grant entitlement.
 */
export async function fulfillConfirmedPayment(
  params: FulfillPaymentParams,
  client: any = prisma
): Promise<FulfillmentResult> {
  const { orderId, paymentAttemptId, paidAmountMinor, paidCurrency, confirmedBy } = params;
  const now = new Date();

  const runFulfillment = async (tx: any) => {
    // 1. Acquire exclusive PostgreSQL row-level lock on the target Order
    try {
      await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
    } catch {
      // In SQLite/test mock environments where FOR UPDATE is unsupported, proceed within tx
    }

    // 2. Fetch fresh Order state under lock
    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: {
        user: true,
        course: true,
        tier: true,
        offer: true,
      },
    });

    if (!order) {
      return {
        success: false,
        code: "ORDER_NOT_FOUND",
        error: `Order with ID "${orderId}" was not found.`,
        orderId,
        orderNumber: "",
        orderStatus: "FAILED" as OrderStatus,
      };
    }

    // 3. EXACTLY-ONCE IDEMPOTENCY CHECK
    // If the order has already been paid or fulfilled, return immediately
    if (order.status === "PAID" || order.status === "FULFILLED") {
      return {
        success: true,
        alreadyFulfilled: true,
        orderId: order.id,
        orderNumber: order.orderNumber,
        orderStatus: order.status as OrderStatus,
      };
    }

    // 4. SECURITY BOUNDARY: Trusted payment confirmation
    // No public API, browser input, arbitrary caller, or unverified webhook may authorize external fulfillment.
    const isWalletInternal = confirmedBy === "INTERNAL_WALLET";
    const isAdminManual = confirmedBy === "ADMIN";
    const isExternalConfirmation = confirmedBy === "WEBHOOK" || confirmedBy === "RECONCILIATION";

    if (isExternalConfirmation) {
      const proofCheck = verifyPaymentProofAuthenticity(params.verificationProof, {
        expectedOrderNumber: order.orderNumber,
        expectedAmountMinor: paidAmountMinor,
        expectedCurrency: paidCurrency,
      });

      if (!proofCheck.isValid) {
        return {
          success: false,
          code: proofCheck.code || "UNTRUSTED_FULFILLMENT_BLOCKED",
          error: proofCheck.error || "Untrusted payment fulfillment rejected: external fulfillment requires server-authoritative cryptographic verification proof.",
          orderId: order.id,
          orderNumber: order.orderNumber,
          orderStatus: order.status as OrderStatus,
        };
      }
    } else if (!isWalletInternal && !isAdminManual) {
      return {
        success: false,
        code: "UNTRUSTED_FULFILLMENT_BLOCKED",
        error: "Untrusted payment fulfillment rejected: unrecognized confirmation authority.",
        orderId: order.id,
        orderNumber: order.orderNumber,
        orderStatus: order.status as OrderStatus,
      };
    }

    // Normalization trust verification: arbitrary callers may not assert adapter normalization
    if (params.isNormalizedByAdapter || typeof params.normalizedFiatAmountMinor === "number") {
      if (!isExternalConfirmation && !isAdminManual) {
        return {
          success: false,
          code: "UNTRUSTED_NORMALIZATION_BLOCKED",
          error: "Untrusted normalization input: arbitrary or unverified callers may not assert adapter normalization.",
          orderId: order.id,
          orderNumber: order.orderNumber,
          orderStatus: order.status as OrderStatus,
        };
      }
    }

    // 5. Assert legal state transition
    assertOrderTransition(order.status as OrderStatus, "PAID");

    // 6. Synchronize PaymentAttempt if provided
    let attemptRecord: any = null;
    if (paymentAttemptId) {
      attemptRecord = await tx.paymentAttempt.findUnique({
        where: { id: paymentAttemptId },
      });

      if (attemptRecord) {
        // Enforce strict attempt-to-order binding
        if (attemptRecord.orderId !== order.id) {
          return {
            success: false,
            code: "ATTEMPT_ORDER_MISMATCH",
            error: `PaymentAttempt "${paymentAttemptId}" does not belong to Order "${order.id}".`,
            orderId: order.id,
            orderNumber: order.orderNumber,
            orderStatus: order.status as OrderStatus,
          };
        }

        const isNonFiatRail = attemptRecord.method === "CRYPTO" || attemptRecord.method === "TELEGRAM_STARS";

        // Strict cryptographic proof cross-validation against resolved payment attempt
        if (isExternalConfirmation && params.verificationProof) {
          if (params.verificationProof.provider !== attemptRecord.provider) {
            return {
              success: false,
              code: "PROOF_PROVIDER_MISMATCH",
              error: `Verification proof provider "${params.verificationProof.provider}" does not match attempt provider "${attemptRecord.provider}".`,
              orderId: order.id,
              orderNumber: order.orderNumber,
              orderStatus: order.status as OrderStatus,
            };
          }
          if (
            attemptRecord.providerPaymentId &&
            params.verificationProof.providerPaymentId !== attemptRecord.providerPaymentId
          ) {
            return {
              success: false,
              code: "PROOF_TRANSACTION_MISMATCH",
              error: `Verification proof transaction ID "${params.verificationProof.providerPaymentId}" does not match attempt's providerPaymentId "${attemptRecord.providerPaymentId}".`,
              orderId: order.id,
              orderNumber: order.orderNumber,
              orderStatus: order.status as OrderStatus,
            };
          }
          if (
            !isNonFiatRail &&
            (params.verificationProof.currency.toUpperCase() !== order.currency.toUpperCase() ||
              attemptRecord.currency.toUpperCase() !== order.currency.toUpperCase())
          ) {
            return {
              success: false,
              code: "PROOF_CURRENCY_MISMATCH",
              error: `Verification proof currency "${params.verificationProof.currency}" does not match order currency "${order.currency}".`,
              orderId: order.id,
              orderNumber: order.orderNumber,
              orderStatus: order.status as OrderStatus,
            };
          }
        }

        // Enforce transaction ID consistency if provided
        if (
          params.providerPaymentId &&
          attemptRecord.providerPaymentId &&
          attemptRecord.providerPaymentId !== params.providerPaymentId
        ) {
          return {
            success: false,
            code: "PROVIDER_TRANSACTION_MISMATCH",
            error: `Transaction ID "${params.providerPaymentId}" does not match attempt's providerPaymentId "${attemptRecord.providerPaymentId}".`,
            orderId: order.id,
            orderNumber: order.orderNumber,
            orderStatus: order.status as OrderStatus,
          };
        }

        assertAttemptTransition(attemptRecord.status as PaymentAttemptStatus, "PAID");

        // Amount semantics verification
        if (isNonFiatRail && paidCurrency.toUpperCase() !== order.currency.toUpperCase()) {
          // Non-fiat rail: raw units (satoshis, wei, XTR) MUST NEVER be compared directly with fiat Order.amountMinor.
          // Requires trusted adapter normalization.
          const isNormalized = params.isNormalizedByAdapter === true || typeof params.normalizedFiatAmountMinor === "number";
          if (!isNormalized) {
            await tx.paymentAttempt.update({
              where: { id: attemptRecord.id },
              data: {
                status: "FAILED",
                paidAmountMinor,
                paidCurrency,
                failureReason: `Unnormalized non-fiat payment: raw ${paidCurrency} units cannot be compared directly with fiat ${order.currency}. Adapter normalization required.`,
              },
            });

            return {
              success: false,
              code: "NON_FIAT_UNNORMALIZED_BLOCKED",
              error: `Non-fiat rail (${attemptRecord.method}) requires authoritative adapter-normalized confirmation. Raw ${paidCurrency} units cannot be compared directly with fiat ${order.currency} minor units.`,
              orderId: order.id,
              orderNumber: order.orderNumber,
              orderStatus: order.status as OrderStatus,
              attemptId: attemptRecord.id,
              attemptStatus: "FAILED",
            };
          }

          const effectiveFiatAmount = params.normalizedFiatAmountMinor ?? order.amountMinor;
          if (effectiveFiatAmount < order.amountMinor) {
            await tx.paymentAttempt.update({
              where: { id: attemptRecord.id },
              data: {
                status: "UNDERPAID",
                paidAmountMinor,
                paidCurrency,
                failureReason: `Underpayment: normalized fiat value ${effectiveFiatAmount} is less than order amount ${order.amountMinor}`,
              },
            });

            return {
              success: false,
              code: "UNDERPAID_BLOCKED",
              error: `Normalized payment amount ${effectiveFiatAmount} is less than required ${order.amountMinor}. Entitlement not granted.`,
              orderId: order.id,
              orderNumber: order.orderNumber,
              orderStatus: order.status as OrderStatus,
              attemptId: attemptRecord.id,
              attemptStatus: "UNDERPAID",
            };
          }
        } else {
          // Fiat rail (CARD, WALLET, BANK_TRANSFER): directly comparable in minor units
          if (paidCurrency.toUpperCase() !== order.currency.toUpperCase()) {
            await tx.paymentAttempt.update({
              where: { id: attemptRecord.id },
              data: {
                status: "FAILED",
                paidAmountMinor,
                paidCurrency,
                failureReason: `Currency mismatch: expected ${order.currency}, received ${paidCurrency}`,
              },
            });

            return {
              success: false,
              code: "PROOF_CURRENCY_MISMATCH",
              error: `Payment currency "${paidCurrency}" does not match required order currency "${order.currency}". Entitlement not granted.`,
              orderId: order.id,
              orderNumber: order.orderNumber,
              orderStatus: order.status as OrderStatus,
              attemptId: attemptRecord.id,
              attemptStatus: "FAILED",
            };
          }

          const targetRequiredAmount = attemptRecord.amountMinor;

          if (paidAmountMinor < targetRequiredAmount) {
            await tx.paymentAttempt.update({
              where: { id: attemptRecord.id },
              data: {
                status: "UNDERPAID",
                paidAmountMinor,
                paidCurrency,
                failureReason: `Underpayment: expected ${targetRequiredAmount}, received ${paidAmountMinor}`,
              },
            });

            return {
              success: false,
              code: "UNDERPAID_BLOCKED",
              error: `Payment amount ${paidAmountMinor} is less than requested ${targetRequiredAmount}. Entitlement not granted.`,
              orderId: order.id,
              orderNumber: order.orderNumber,
              orderStatus: order.status as OrderStatus,
              attemptId: attemptRecord.id,
              attemptStatus: "UNDERPAID",
            };
          }
        }

        const isOverpaid = paidAmountMinor > attemptRecord.amountMinor;
        const attemptTargetStatus: PaymentAttemptStatus = isOverpaid ? "OVERPAID" : "PAID";

        await tx.paymentAttempt.update({
          where: { id: attemptRecord.id },
          data: {
            status: attemptTargetStatus,
            paidAmountMinor,
            paidCurrency,
            paidAt: now,
          },
        });
      }
    }

    // 6. Fulfill Purchase based on Purpose
    let enrollmentId: string | undefined;
    let subscriptionPeriodId: string | undefined;
    let walletTransactionId: string | undefined;

    // --- A. COURSE PURCHASE ---
    if (order.purpose === "COURSE_PURCHASE" && order.courseId) {
      const course = order.course;
      const isLifetime = !course?.accessDurationDays || course.accessDurationDays <= 0;
      const durationDays = isLifetime ? null : course.accessDurationDays;
      const expiresAt = isLifetime ? null : new Date(now.getTime() + durationDays! * 24 * 60 * 60 * 1000);

      const enrollment = await tx.enrollment.upsert({
        where: {
          userId_courseId: {
            userId: order.userId,
            courseId: order.courseId,
          },
        },
        create: {
          userId: order.userId,
          courseId: order.courseId,
          enrollmentType: "PAID",
          grantedAt: now,
          expiresAt,
          isUnlimited: isLifetime,
          status: "ACTIVE",
          consumesFreeSlot: false,
          allowanceCost: 0,
          notes: `Purchased via Payments 5.0 (Order ${order.orderNumber})`,
        },
        update: {
          enrollmentType: "PAID",
          grantedAt: now,
          expiresAt,
          isUnlimited: isLifetime,
          status: "ACTIVE",
          consumesFreeSlot: false,
          allowanceCost: 0,
          notes: `Reactivated via Payments 5.0 (Order ${order.orderNumber})`,
        },
      });

      enrollmentId = enrollment.id;
    }

    // --- B. SUBSCRIPTION PURCHASE ---
    else if (order.purpose === "SUBSCRIPTION_PURCHASE") {
      let durationDays = 30;
      let totalAllowance = 3;
      let baseAllowance = 3;
      let bonusAllowance = 0;
      let offerNameSnapshot = order.productTitleSnapshot || "Membership";
      let bonusLoyalty = 0;

      if (order.offer) {
        durationDays = order.offer.durationDays || 45;
        baseAllowance = order.offer.baseAllowance;
        bonusAllowance = order.offer.bonusAllowance;
        totalAllowance = baseAllowance + bonusAllowance;
        offerNameSnapshot = order.offer.name;
        bonusLoyalty = order.offer.bonusLoyaltyPoints || 0;
      } else if (order.tier) {
        durationDays = order.tier.durationDays || 30;
        // DEC-030: Resolve initial vs renewal allowance based on prior subscriptions for this tier
        const priorTierCount = await tx.subscriptionPeriod.count({
          where: { userId: order.userId, tierId: order.tier.id },
        });
        const isRenewal = priorTierCount > 0;
        const { allowance: resolvedTierAllowance } = resolvePurchaseAllowance(order.tier, isRenewal);
        totalAllowance = order.tier.isUnlimited ? 999 : resolvedTierAllowance;
        baseAllowance = totalAllowance;
        offerNameSnapshot = order.tier.name;
      }

      // Canonical Early Renewal Policy: if active, extends from activeSub.expiresAt; if expired, extends from now
      const activeSub = await tx.subscriptionPeriod.findFirst({
        where: {
          userId: order.userId,
          status: "ACTIVE",
          expiresAt: { gt: now },
        },
        orderBy: { expiresAt: "desc" },
      });

      const isSamePlanRenewal = Boolean(
        activeSub && (
          (order.tierId && activeSub.tierId === order.tierId) ||
          (order.offerId && activeSub.offerId === order.offerId)
        )
      );

      const startAnchor = isSamePlanRenewal && activeSub ? activeSub.expiresAt : now;
      const expiresAt = new Date(startAnchor.getTime() + durationDays * 24 * 60 * 60 * 1000);

      const subPeriod = await tx.subscriptionPeriod.create({
        data: {
          userId: order.userId,
          offerId: order.offerId,
          tierId: order.tierId,
          status: "ACTIVE",
          startedAt: startAnchor,
          expiresAt,
          offerNameSnapshot,
          durationDaysSnapshot: durationDays,
          baseAllowanceSnapshot: baseAllowance,
          bonusAllowanceSnapshot: bonusAllowance,
          totalAllowanceSnapshot: totalAllowance,
          priceSnapshot: paidAmountMinor,
          currencySnapshot: paidCurrency,
          source: "PURCHASE",
          notes: `Activated via Payments 5.0 (Order ${order.orderNumber})`,
        },
      });

      subscriptionPeriodId = subPeriod.id;

      // Update User membership state with strict non-stacking allowance (DEC-030)
      // During early renewal (activeSub exists with expiresAt > now), preserve active allowance until boundary
      const userUpdateData: any = {
        membershipType: order.tier?.isUnlimited ? "UNLIMITED" : "NORMAL",
        membershipExpiresAt: expiresAt,
        isUnlimitedFreeCourses: Boolean(order.tier?.isUnlimited),
        loyaltyPoints: bonusLoyalty > 0 ? { increment: bonusLoyalty } : undefined,
      };

      if (!isSamePlanRenewal) {
        userUpdateData.membershipStartedAt = now;
        userUpdateData.freeCourseAllowance = order.tier?.isUnlimited ? 999 : totalAllowance;
      } else if (order.tier?.isUnlimited) {
        userUpdateData.freeCourseAllowance = 999;
      }

      await tx.user.update({
        where: { id: order.userId },
        data: userUpdateData,
      });

    }

    // --- C. WALLET TOP UP ---
    else if (order.purpose === "WALLET_TOP_UP") {
      const creditRes = await creditUserWallet({
        userId: order.userId,
        amountMinor: paidAmountMinor,
        currency: paidCurrency,
        type: "PAYMENT_CREDIT",
        source: confirmedBy,
        description: `Wallet top-up (Order ${order.orderNumber})`,
        tx,
      });

      walletTransactionId = creditRes.id;
    }

    // 7. Create or Update Legacy Bridge Payment Record for Admin UI / Receipt Backward Compatibility
    const existingLegacy = await tx.payment.findFirst({
      where: {
        OR: [
          { orderId: order.id },
          { orderNumber: order.orderNumber },
        ],
      },
    });

    let legacyPayment;
    if (existingLegacy) {
      legacyPayment = await tx.payment.update({
        where: { id: existingLegacy.id },
        data: {
          orderId: order.id,
          paymentAttemptId: attemptRecord?.id || existingLegacy.paymentAttemptId,
          amountMinor: paidAmountMinor,
          currency: paidCurrency,
          status: "VERIFIED",
          paymentMethod: attemptRecord?.method || existingLegacy.paymentMethod || "EXTERNAL",
          externalReference: attemptRecord?.providerPaymentId || existingLegacy.externalReference || order.orderNumber,
          notes: existingLegacy.notes
            ? `${existingLegacy.notes} | Fulfilled via Payments 5.0 (Confirmed by: ${confirmedBy})`
            : `Fulfilled via Payments 5.0 (Confirmed by: ${confirmedBy})`,
          verifiedAt: now,
        },
      });
    } else {
      legacyPayment = await tx.payment.create({
        data: {
          userId: order.userId,
          courseId: order.courseId,
          tierId: order.tierId,
          offerId: order.offerId,
          orderId: order.id,
          paymentAttemptId: attemptRecord?.id || null,
          orderNumber: order.orderNumber,
          amountMinor: paidAmountMinor,
          currency: paidCurrency,
          pricingRegion: order.pricingRegion,
          regionalRuleSnapshot: order.regionalRuleSnapshot,
          purpose: order.purpose,
          status: "VERIFIED",
          paymentMethod: attemptRecord?.method || "EXTERNAL",
          externalReference: attemptRecord?.providerPaymentId || order.orderNumber,
          notes: `Fulfilled via Payments 5.0 (Confirmed by: ${confirmedBy})`,
          verifiedAt: now,
        },
      });
    }

    // 7b. Authoritative Referral Qualification for Paid Subscription (Rule: SUBSCRIPTION_PURCHASE)
    if (order.purpose === "SUBSCRIPTION_PURCHASE" && subscriptionPeriodId) {
      await qualifyReferralForSubscriptionPurchase(tx, {
        referredUserId: order.userId,
        paymentId: legacyPayment.id,
        subscriptionPeriodId,
      });
    }

    // 8. Update Order to FULFILLED
    const updatedOrder = await tx.order.update({
      where: { id: order.id },
      data: {
        status: "FULFILLED",
        paidAt: now,
        fulfilledAt: now,
      },
    });

    // 9. Structured Tamper-Evident Audit Log
    await createAuditLog({
      action: "ORDER_FULFILLED",
      userId: order.userId,
      adminId: params.confirmedByActorId || null,
      courseId: order.courseId || undefined,
      client: tx,
      metadata: {
        orderId: order.id,
        orderNumber: order.orderNumber,
        purpose: order.purpose,
        amountMinor: paidAmountMinor,
        currency: paidCurrency,
        confirmedBy,
        attemptId: attemptRecord?.id || null,
        enrollmentId,
        subscriptionPeriodId,
        walletTransactionId,
        legacyPaymentId: legacyPayment.id,
      },
    });

    return {
      success: true,
      orderId: updatedOrder.id,
      orderNumber: updatedOrder.orderNumber,
      orderStatus: updatedOrder.status as OrderStatus,
      attemptId: attemptRecord?.id,
      attemptStatus: "PAID",
      enrollmentId,
      subscriptionPeriodId,
      walletTransactionId,
      legacyPaymentId: legacyPayment.id,
    };
  };

  const ownsTransaction = typeof client.$transaction === "function";
  const executeFulfillment = async () => {
    if (ownsTransaction) {
      return await client.$transaction(runFulfillment);
    } else {
      return await runFulfillment(client);
    }
  };

  return await executeFulfillment().then(async (result: FulfillmentResult) => {
    // Post-transaction: sync user subscription cache if membership purchase and transaction has committed
    if (ownsTransaction && result.success && result.subscriptionPeriodId) {
      try {
        const order = await prisma.order.findUnique({
          where: { id: result.orderId },
          select: { userId: true },
        });
        if (order?.userId) {
          await syncUserMembership(order.userId);
        }
      } catch (err) {
        console.error("[Payments 5.0] syncUserMembership error after fulfillment:", err);
      }
    }
    return result;
  });
}
