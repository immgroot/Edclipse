import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createAuditLog } from "@/lib/auth-server";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import { creditUserWallet } from "@/lib/wallet";
import { formatMoney } from "@/lib/payments/regional";

export const dynamic = "force-dynamic";

/**
 * POST /api/admin/payments/[id]/verify
 * Admin action to verify an external payment request.
 * Atomically activates exactly ONE subscription period, updates user membership,
 * and creates student notifications and audit logs. Idempotent against repeat requests.
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffCapability40("commerce.payments.verify");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;

  try {
    const body = await req.json().catch(() => ({}));
    const { externalReference, notes } = body;

    const payment = await prisma.payment.findUnique({
      where: { id },
      include: {
        user: true,
        offer: true,
      },
    });

    if (!payment) {
      return NextResponse.json({ error: "Payment order not found" }, { status: 404 });
    }

    // Idempotency: verify only once
    if (["VERIFIED", "PAID", "MANUALLY_VERIFIED", "COMPLETED"].includes(payment.status)) {
      return NextResponse.json(
        { error: "This payment order has already been verified.", code: "ALREADY_VERIFIED" },
        { status: 400 }
      );
    }

    if (["VOIDED", "REJECTED", "CANCELLED"].includes(payment.status)) {
      return NextResponse.json(
        { error: `Cannot verify an order in ${payment.status} status.`, code: "INVALID_STATUS" },
        { status: 400 }
      );
    }

    if (!payment.userId || !payment.user) {
      return NextResponse.json({ error: "Target student account not found." }, { status: 400 });
    }

    // Self-approval veto: Staff members cannot verify payments for their own account
    if (payment.userId === auth.user.id) {
      return NextResponse.json(
        {
          error: "Self-approval is forbidden: Staff members cannot verify payments for their own account.",
          code: "SELF_APPROVAL_FORBIDDEN",
        },
        { status: 403 }
      );
    }

    const student = payment.user;
    const now = new Date();

    // ----------------------------------------------------
    // PURPOSE: WALLET_TOP_UP
    // ----------------------------------------------------
    if (payment.purpose === "WALLET_TOP_UP") {
      const topUpResult = await prisma.$transaction(async (tx) => {
        // 1. Mark payment verified
        const updatedPayment = await tx.payment.update({
          where: { id },
          data: {
            status: "VERIFIED",
            verifiedAt: now,
            verifiedByAdminId: auth.user.id,
            externalReference: externalReference !== undefined ? String(externalReference).trim() : payment.externalReference,
            notes: notes ? `${payment.notes ? payment.notes + " | " : ""}${String(notes).trim()}` : payment.notes,
          },
        });

        // Sync 5.0 Order and PaymentAttempt if linked
        if (payment.orderId) {
          await tx.order.update({
            where: { id: payment.orderId },
            data: { status: "FULFILLED", paidAt: now, fulfilledAt: now },
          });
          if (payment.paymentAttemptId) {
            await tx.paymentAttempt.update({
              where: { id: payment.paymentAttemptId },
              data: { status: "PAID", paidAt: now, paidAmountMinor: payment.amountMinor, paidCurrency: payment.currency },
            });
          }
        }

        // 2. Transactionally credit user's wallet with ledger entry
        const walletResult = await creditUserWallet({
          userId: student.id,
          amountMinor: payment.amountMinor,
          currency: payment.currency,
          type: "PAYMENT_CREDIT",
          source: "MANUAL_PAYMENT",
          description: `Manual Wallet Top-Up verified (${payment.orderNumber || payment.id})`,
          paymentId: payment.id,
          adminId: auth.user.id,
          tx,
        });

        // 3. Notify student
        const formattedCredit = formatMoney({ amountMinor: payment.amountMinor, currency: payment.currency, showFree: false });
        await tx.notification.create({
          data: {
            userId: student.id,
            title: "Wallet Top-Up Credited",
            message: `Your wallet top-up of ${formattedCredit} (${payment.orderNumber || payment.id}) has been verified and added to your balance.`,
            type: "PAYMENT",
            link: "/wallet",
          },
        });

        // 4. Admin Audit Log
        await tx.auditLog.create({
          data: {
            action: "WALLET_TOPUP_VERIFIED",
            userId: student.id,
            adminId: auth.user.id,
            metadata: JSON.stringify({
              paymentId: payment.id,
              orderNumber: payment.orderNumber,
              amountMinor: payment.amountMinor,
              currency: payment.currency,
              newBalanceMinor: walletResult.newBalanceMinor,
            }),
          },
        });

        return {
          payment: updatedPayment,
          transaction: walletResult.transaction,
          newBalanceMinor: walletResult.newBalanceMinor,
        };
      }, {
        timeout: 25000,
        maxWait: 15000,
      });

      const formattedSuccessCredit = formatMoney({ amountMinor: payment.amountMinor, currency: payment.currency, showFree: false });
      return NextResponse.json({
        success: true,
        message: `Wallet top-up ${payment.orderNumber || payment.id} successfully verified. Credited ${formattedSuccessCredit}.`,
        result: topUpResult,
      });
    }

    // ----------------------------------------------------
    // PURPOSE: COURSE_PURCHASE
    // ----------------------------------------------------
    if (payment.purpose === "COURSE_PURCHASE" || payment.courseId) {
      const course = payment.courseId
        ? await prisma.course.findUnique({ where: { id: payment.courseId } })
        : null;

      const snapshottedDuration = payment.durationDaysSnapshot;
      const configuredDuration = course?.accessDurationDays;
      const effectiveDuration =
        typeof snapshottedDuration === "number"
          ? snapshottedDuration
          : typeof configuredDuration === "number"
          ? configuredDuration
          : null;

      const isLifetime = !effectiveDuration || effectiveDuration <= 0;
      const durationDays = isLifetime ? null : effectiveDuration;
      const expiresAt = isLifetime ? null : new Date(now.getTime() + durationDays! * 24 * 60 * 60 * 1000);

      const courseResult = await prisma.$transaction(async (tx) => {
        // 1. Mark payment verified
        const updatedPayment = await tx.payment.update({
          where: { id },
          data: {
            status: "VERIFIED",
            verifiedAt: now,
            verifiedByAdminId: auth.user.id,
            durationDaysSnapshot: payment.durationDaysSnapshot ?? durationDays,
            externalReference: externalReference !== undefined ? String(externalReference).trim() : payment.externalReference,
            notes: notes ? `${payment.notes ? payment.notes + " | " : ""}${String(notes).trim()}` : payment.notes,
          },
        });

        // Sync 5.0 Order and PaymentAttempt if linked
        if (payment.orderId) {
          await tx.order.update({
            where: { id: payment.orderId },
            data: { status: "FULFILLED", paidAt: now, fulfilledAt: now },
          });
          if (payment.paymentAttemptId) {
            await tx.paymentAttempt.update({
              where: { id: payment.paymentAttemptId },
              data: { status: "PAID", paidAt: now, paidAmountMinor: payment.amountMinor, paidCurrency: payment.currency },
            });
          }
        }

        // 2. Grant or extend course enrollment
        let enrollment = null;
        if (payment.courseId) {
          enrollment = await tx.enrollment.upsert({
            where: {
              userId_courseId: {
                userId: student.id,
                courseId: payment.courseId,
              },
            },
            create: {
              userId: student.id,
              courseId: payment.courseId,
              enrollmentType: "PAID",
              grantedAt: now,
              expiresAt,
              isUnlimited: isLifetime,
              status: "ACTIVE",
              consumesFreeSlot: false,
              paymentId: payment.id,
              notes: `Manual purchase verified: ${payment.orderNumber || payment.id}`,
            },
            update: {
              enrollmentType: "PAID",
              grantedAt: now,
              expiresAt,
              isUnlimited: isLifetime,
              status: "ACTIVE",
              consumesFreeSlot: false,
              paymentId: payment.id,
              notes: `Manual purchase verified: ${payment.orderNumber || payment.id}`,
            },
          });
        }

        // 3. Student Notification
        await tx.notification.create({
          data: {
            userId: student.id,
            title: "Course Access Activated",
            message: `Your payment for ${course?.title || "your course"} (${payment.orderNumber || payment.id}) has been verified! Course access is now active.`,
            type: "PAYMENT",
            link: course ? `/courses/${course.slug}` : "/account",
          },
        });

        // 4. Admin Audit Log
        await tx.auditLog.create({
          data: {
            action: "COURSE_PURCHASE_VERIFIED",
            userId: student.id,
            adminId: auth.user.id,
            metadata: JSON.stringify({
              paymentId: payment.id,
              orderNumber: payment.orderNumber,
              courseId: payment.courseId,
              courseTitle: course?.title,
              amountMinor: payment.amountMinor,
            }),
          },
        });

        return { payment: updatedPayment, enrollment };
      }, {
        timeout: 25000,
        maxWait: 15000,
      });

      return NextResponse.json({
        success: true,
        message: `Course purchase ${payment.orderNumber || payment.id} successfully verified. Access activated.`,
        result: courseResult,
      });
    }

    // Anti-Stacking Rule: Exactly ONE Active Subscription
    const activeSub = await prisma.subscriptionPeriod.findFirst({
      where: {
        userId: student.id,
        status: "ACTIVE",
        expiresAt: { gt: now },
      },
    });

    if (activeSub) {
      return NextResponse.json(
        {
          error: "Student already holds an active membership subscription. Subscriptions cannot be stacked.",
          code: "ACTIVE_SUBSCRIPTION_EXISTS",
        },
        { status: 400 }
      );
    }

    // Resolve snapshots
    const planName = payment.offerNameSnapshot || payment.offer?.name || "Membership Plan";
    const durationDays = payment.durationDaysSnapshot || payment.offer?.durationDays || 45;
    const totalAllowance = payment.allowanceSnapshot ?? ((payment.offer?.baseAllowance || 4) + (payment.offer?.bonusAllowance || 0));
    const loyaltyBonus = payment.loyaltyBonusSnapshot ?? (payment.offer?.bonusLoyaltyPoints || 0);
    const expiresAt = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000);

    const result = await prisma.$transaction(async (tx) => {
      // 1. Mark payment verified
      const updatedPayment = await tx.payment.update({
        where: { id },
        data: {
          status: "VERIFIED",
          verifiedAt: now,
          verifiedByAdminId: auth.user.id,
          externalReference: externalReference !== undefined ? String(externalReference).trim() : payment.externalReference,
          notes: notes ? `${payment.notes ? payment.notes + " | " : ""}${String(notes).trim()}` : payment.notes,
        },
      });

      // Sync 5.0 Order and PaymentAttempt if linked
      if (payment.orderId) {
        await tx.order.update({
          where: { id: payment.orderId },
          data: { status: "FULFILLED", paidAt: now, fulfilledAt: now },
        });
        if (payment.paymentAttemptId) {
          await tx.paymentAttempt.update({
            where: { id: payment.paymentAttemptId },
            data: { status: "PAID", paidAt: now, paidAmountMinor: payment.amountMinor, paidCurrency: payment.currency },
          });
        }
      }

      // 2. Create Subscription Period
      const subscriptionPeriod = await tx.subscriptionPeriod.create({
        data: {
          userId: student.id,
          offerId: payment.offerId,
          paymentId: payment.id,
          status: "ACTIVE",
          startedAt: now,
          expiresAt,
          offerNameSnapshot: planName,
          durationDaysSnapshot: durationDays,
          baseAllowanceSnapshot: payment.offer?.baseAllowance || totalAllowance,
          bonusAllowanceSnapshot: payment.offer?.bonusAllowance || 0,
          totalAllowanceSnapshot: totalAllowance,
          priceSnapshot: payment.amountMinor,
          currencySnapshot: payment.currency,
          source: "PURCHASE",
          notes: `Verified external payment: ${payment.orderNumber || payment.id}`,
        },
      });

      // 3. Update User Membership & Free Course Allowance
      const userUpdate: any = {
        membershipType: "NORMAL",
        membershipStartedAt: now,
        membershipExpiresAt: expiresAt,
        freeCourseAllowance: totalAllowance,
      };

      if (loyaltyBonus > 0) {
        userUpdate.loyaltyPoints = { increment: loyaltyBonus };
      }

      await tx.user.update({
        where: { id: student.id },
        data: userUpdate,
      });

      // 4. Award Loyalty Bonus if applicable
      if (loyaltyBonus > 0) {
        await tx.loyaltyTransaction.create({
          data: {
            userId: student.id,
            pointsDelta: loyaltyBonus,
            type: "PROMOTION_BONUS",
            source: "SUBSCRIPTION_PURCHASE",
            reference: payment.orderNumber || payment.id,
            description: `Promotion bonus for verified purchase of ${planName}`,
          },
        });
      }

      // 5. Update Offer redemptions if linked
      if (payment.offerId) {
        await tx.offer.update({
          where: { id: payment.offerId },
          data: { redemptionCount: { increment: 1 } },
        });
      }

      // 6. Referral Qualification Check: Award +50 points to referrer if this is their first paid sub
      const pendingReferral = await tx.referral.findFirst({
        where: {
          referredUserId: student.id,
          status: "PENDING",
        },
      });

      if (pendingReferral) {
        const loyaltySetting = await tx.loyaltySetting.findUnique({ where: { id: "default" } });
        const rewardPoints = loyaltySetting?.pointsPerQualifiedReferral || 50;

        await tx.referral.update({
          where: { id: pendingReferral.id },
          data: {
            status: "QUALIFIED",
            rewardIssuedAt: now,
            paymentId: payment.id,
          },
        });

        await tx.user.update({
          where: { id: pendingReferral.referrerId },
          data: { loyaltyPoints: { increment: rewardPoints } },
        });

        await tx.loyaltyTransaction.create({
          data: {
            userId: pendingReferral.referrerId,
            pointsDelta: rewardPoints,
            type: "REFERRAL_REWARD",
            source: "REFERRAL_QUALIFIED",
            reference: pendingReferral.id,
            description: `Referral reward for subscription purchase by student ${student.email || student.id}`,
          },
        });

        await tx.notification.create({
          data: {
            userId: pendingReferral.referrerId,
            title: "Referral Reward Earned",
            message: `You earned +${rewardPoints} loyalty points from a qualified referral!`,
            type: "ACCOUNT",
            link: "/account",
          },
        });
      }

      // 7. Student Notification
      await tx.notification.create({
        data: {
          userId: student.id,
          title: "Membership Activated",
          message: `Your ${planName} payment has been verified! ${durationDays} days and ${totalAllowance} course selections unlocked.`,
          type: "PAYMENT",
          link: "/account",
        },
      });

      // 8. Admin Audit Log
      await tx.auditLog.create({
        data: {
          action: "PAYMENT_VERIFIED",
          userId: student.id,
          adminId: auth.user.id,
          metadata: JSON.stringify({
            paymentId: payment.id,
            orderNumber: payment.orderNumber,
            planName,
            durationDays,
            totalAllowance,
            amountMinor: payment.amountMinor,
          }),
        },
      });

      return {
        payment: updatedPayment,
        subscriptionPeriod,
      };
    }, {
      timeout: 25000,
      maxWait: 15000,
    });

    return NextResponse.json({
      success: true,
      message: `Payment order ${payment.orderNumber || payment.id} successfully verified. Membership activated.`,
      result,
    });
  } catch (err) {
    console.error("Payment verification error:", err);
    return NextResponse.json(
      { error: "Failed to verify payment order." },
      { status: 500 }
    );
  }
}
