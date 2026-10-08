import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  createAuditLog,
  getUserCourseEntitlementStatus,
  getUserSubscriptionAndAllowance,
} from "@/lib/auth-server";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import { creditUserWallet } from "@/lib/wallet";
import { formatMoney } from "@/lib/payments/regional";

export async function GET(req: Request) {
  const auth = await requireStaffCapability40("commerce.payments.view");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { searchParams } = new URL(req.url);
  const panel = searchParams.get("panel") || "active"; // "active" | "canceled" | "voided" | "bin"

  if (searchParams.get("format") === "csv") {
    const exportAuth = await requireStaffCapability40("commerce.payments.data.export");
    if (!exportAuth.authorized) {
      return NextResponse.json({ error: exportAuth.error }, { status: exportAuth.status });
    }
  }

  // Counts across all 4 lifecycle panels
  const [activeCount, canceledCount, voidedCount, binCount] = await Promise.all([
    prisma.payment.count({
      where: {
        isBinned: false,
        status: { notIn: ["CANCELED", "VOIDED"] },
      },
    }),
    prisma.payment.count({
      where: {
        isBinned: false,
        status: "CANCELED",
      },
    }),
    prisma.payment.count({
      where: {
        isBinned: false,
        status: "VOIDED",
      },
    }),
    prisma.payment.count({
      where: {
        isBinned: true,
      },
    }),
  ]);

  let whereClause: any = { isBinned: false };
  if (panel === "canceled") {
    whereClause = { isBinned: false, status: "CANCELED" };
  } else if (panel === "voided") {
    whereClause = { isBinned: false, status: "VOIDED" };
  } else if (panel === "bin") {
    whereClause = { isBinned: true };
  } else {
    // "active" panel
    whereClause = {
      isBinned: false,
      status: { notIn: ["CANCELED", "VOIDED"] },
    };
  }

  const payments = await prisma.payment.findMany({
    where: whereClause,
    include: {
      user: {
        select: { id: true, name: true, email: true, walletBalanceMinor: true, walletCurrency: true },
      },
      course: {
        select: { id: true, title: true, slug: true, priceMinor: true },
      },
      walletTransactions: {
        select: { id: true, amountMinor: true, type: true, status: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const formattedPayments = payments.map((p) => ({
    ...p,
    amountFormatted: formatMoney({ amountMinor: p.amountMinor, currency: p.currency, showFree: false }),
  }));

  return NextResponse.json({
    payments: formattedPayments,
    counts: {
      active: activeCount,
      canceled: canceledCount,
      voided: voidedCount,
      bin: binCount,
    },
  });
}

export async function POST(req: Request) {
  const auth = await requireStaffCapability40("commerce.payments.manual_record");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json();
    const {
      userId,
      purpose = "WALLET_CREDIT",
      amountMinor,
      currency = "USD",
      paymentMethod = "MANUAL",
      externalReference,
      notes,
      courseId,
      durationDays = 90,
      offerId,
    } = body;

    if (!userId) {
      return NextResponse.json({ error: "Student (userId) is required." }, { status: 400 });
    }

    if (typeof amountMinor !== "number" || isNaN(amountMinor) || amountMinor < 0) {
      return NextResponse.json(
        { error: "A valid positive amount (in cents/minor units) is required." },
        { status: 400 }
      );
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        freeCourseAllowance: true,
        membershipType: true,
        membershipExpiresAt: true,
      },
    });

    if (!targetUser) {
      return NextResponse.json({ error: "Target student not found." }, { status: 404 });
    }

    const now = new Date();
    const cleanAmount = Math.floor(amountMinor);
    const cleanRef = externalReference ? String(externalReference).trim() : null;
    const cleanNotes = notes ? String(notes).trim() : null;

    // ========================================================
    // PURPOSE 1: WALLET_CREDIT
    // ========================================================
    if (purpose === "WALLET_CREDIT") {
      // 1. Create verified payment record
      const payment = await prisma.payment.create({
        data: {
          userId,
          courseId: null,
          amountMinor: cleanAmount,
          currency: currency.toUpperCase(),
          status: "MANUALLY_VERIFIED",
          purpose: "WALLET_CREDIT",
          paymentMethod,
          externalReference: cleanRef,
          notes: cleanNotes || "Direct wallet credit via verified payment",
          verifiedAt: now,
          verifiedByAdminId: auth.user.id,
        },
      });

      // 2. Credit the student's wallet ledger
      const tx = await creditUserWallet({
        userId,
        amountMinor: cleanAmount,
        currency: currency.toUpperCase(),
        type: "ADMIN_CREDIT",
        source: "PAYMENT",
        paymentId: payment.id,
        referenceId: cleanRef || payment.id,
        description: cleanNotes || `Payment credit ($${(cleanAmount / 100).toFixed(2)}) via ${paymentMethod}`,
        createdByAdminId: auth.user.id,
      });

      await createAuditLog({
        action: "ADMIN_PAYMENT_WALLET_CREDIT",
        userId,
        adminId: auth.user.id,
        metadata: {
          paymentId: payment.id,
          amountMinor: cleanAmount,
          walletTransactionId: tx.id,
        },
      });

      return NextResponse.json({
        success: true,
        purpose: "WALLET_CREDIT",
        payment,
        walletTransaction: tx,
      });
    }

    // ========================================================
    // PURPOSE 2: COURSE_PURCHASE
    // ========================================================
    if (purpose === "COURSE_PURCHASE") {
      if (!courseId) {
        return NextResponse.json(
          { error: "A course must be selected for course purchases." },
          { status: 400 }
        );
      }

      const course = await prisma.course.findUnique({
        where: { id: courseId },
      });

      if (!course) {
        return NextResponse.json({ error: "Selected course not found." }, { status: 404 });
      }

      // Check duplicate entitlement protection
      const entitlement = await getUserCourseEntitlementStatus(userId, courseId);
      if (entitlement.hasActiveAccess) {
        return NextResponse.json(
          {
            error:
              entitlement.message ||
              "This student already has active access to this course.",
            code: "DUPLICATE_ENTITLEMENT_BLOCKED",
            status: entitlement.status,
          },
          { status: 400 }
        );
      }

      // Calculate paid expiration without invented 90-day fallback
      const parsedDays = durationDays !== undefined && durationDays !== null && durationDays !== "" ? Number(durationDays) : null;
      const configuredDays = course.accessDurationDays && course.accessDurationDays > 0 ? course.accessDurationDays : null;
      const effectiveDays = parsedDays !== null ? (parsedDays > 0 ? parsedDays : null) : configuredDays;
      const isLifetime = effectiveDays === null || effectiveDays <= 0;
      const expiresAt = isLifetime ? null : new Date(now.getTime() + effectiveDays! * 24 * 60 * 60 * 1000);

      // Create Payment
      const payment = await prisma.payment.create({
        data: {
          userId,
          courseId,
          amountMinor: cleanAmount,
          currency: currency.toUpperCase(),
          durationDaysSnapshot: effectiveDays,
          status: "MANUALLY_VERIFIED",
          purpose: "COURSE_PURCHASE",
          paymentMethod,
          externalReference: cleanRef,
          notes: cleanNotes || `Paid access verified for ${course.title}`,
          verifiedAt: now,
          verifiedByAdminId: auth.user.id,
        },
      });

      // Upsert PAID enrollment with consumesFreeSlot: false (PERFECT SEPARATION OF CONCEPTS)
      const enrollment = await prisma.enrollment.upsert({
        where: {
          userId_courseId: {
            userId,
            courseId,
          },
        },
        create: {
          userId,
          courseId,
          enrollmentType: "PAID",
          grantedAt: now,
          expiresAt,
          isUnlimited: isLifetime,
          status: "ACTIVE",
          consumesFreeSlot: false, // Never touches free course allowance!
          paymentId: payment.id,
          grantedByAdminId: auth.user.id,
          notes: cleanNotes || `Paid access verified by ${auth.user.name || "Admin"}`,
        },
        update: {
          enrollmentType: "PAID",
          grantedAt: now,
          expiresAt,
          isUnlimited: isLifetime,
          status: "ACTIVE",
          consumesFreeSlot: false, // Preserves previous progress, resets to active paid
          paymentId: payment.id,
          grantedByAdminId: auth.user.id,
          notes: cleanNotes || `Paid access re-verified by ${auth.user.name || "Admin"}`,
        },
      });

      await createAuditLog({
        action: "ADMIN_PAYMENT_COURSE_PURCHASE",
        userId,
        adminId: auth.user.id,
        courseId,
        metadata: {
          paymentId: payment.id,
          amountMinor: cleanAmount,
          enrollmentId: enrollment.id,
          expiresAt,
        },
      });

      return NextResponse.json({
        success: true,
        purpose: "COURSE_PURCHASE",
        payment,
        enrollment,
      });
    }

    // ========================================================
    // PURPOSE 3: SUBSCRIPTION_PURCHASE
    // ========================================================
    if (purpose === "SUBSCRIPTION_PURCHASE") {
      // Check Anti-Stacking Rule: Exactly ONE Active Subscription
      const subData = await getUserSubscriptionAndAllowance(userId);
      if (subData?.activeSubscription) {
        return NextResponse.json(
          {
            error:
              "This student already has an active subscription. Anti-stacking policy applies.",
            code: "ACTIVE_SUBSCRIPTION_EXISTS",
            activeSubscriptionExpiresAt: subData.activeSubscription.expiresAt,
          },
          { status: 400 }
        );
      }

      let subDurationDays = Number(durationDays) || 45;
      let allowanceGranted = targetUser.freeCourseAllowance || 5;
      let offerName = "Admin Manual Membership";

      if (offerId) {
        const offer = await prisma.offer.findUnique({ where: { id: offerId } });
        if (offer) {
          subDurationDays = offer.durationDays || 45;
          allowanceGranted = offer.baseAllowance + offer.bonusAllowance;
          offerName = offer.name;
        }
      }

      const expiresAt = new Date(now.getTime() + subDurationDays * 24 * 60 * 60 * 1000);

      // Create Payment
      const payment = await prisma.payment.create({
        data: {
          userId,
          courseId: null,
          amountMinor: cleanAmount,
          currency: currency.toUpperCase(),
          status: "MANUALLY_VERIFIED",
          purpose: "SUBSCRIPTION_PURCHASE",
          paymentMethod,
          externalReference: cleanRef,
          notes: cleanNotes || `Subscription purchase verified (${offerName})`,
          verifiedAt: now,
          verifiedByAdminId: auth.user.id,
        },
      });

      // Create SubscriptionPeriod snapshot
      const subscriptionPeriod = await prisma.subscriptionPeriod.create({
        data: {
          userId,
          offerId: offerId || null,
          paymentId: payment.id,
          status: "ACTIVE",
          startedAt: now,
          expiresAt,
          offerNameSnapshot: offerName,
          durationDaysSnapshot: subDurationDays,
          baseAllowanceSnapshot: allowanceGranted,
          bonusAllowanceSnapshot: 0,
          totalAllowanceSnapshot: allowanceGranted,
          priceSnapshot: cleanAmount,
          currencySnapshot: currency.toUpperCase(),
          source: "PURCHASE",
          notes: cleanNotes || `Membership verified by ${auth.user.name || "Admin"}`,
        },
      });

      // Update User Membership
      await prisma.user.update({
        where: { id: userId },
        data: {
          membershipType: "NORMAL",
          membershipStartedAt: now,
          membershipExpiresAt: expiresAt,
          freeCourseAllowance: allowanceGranted,
        },
      });

      await createAuditLog({
        action: "ADMIN_PAYMENT_SUBSCRIPTION_PURCHASE",
        userId,
        adminId: auth.user.id,
        metadata: {
          paymentId: payment.id,
          subscriptionPeriodId: subscriptionPeriod.id,
          offerName,
          allowanceGranted,
          expiresAt,
        },
      });

      return NextResponse.json({
        success: true,
        purpose: "SUBSCRIPTION_PURCHASE",
        payment,
        subscriptionPeriod,
      });
    }

    // ========================================================
    // PURPOSE 4: MANUAL (GENERAL LEDGER ENTRY)
    // ========================================================
    const payment = await prisma.payment.create({
      data: {
        userId,
        courseId: courseId || null,
        amountMinor: cleanAmount,
        currency: currency.toUpperCase(),
        status: "MANUALLY_VERIFIED",
        purpose: "MANUAL",
        paymentMethod,
        externalReference: cleanRef,
        notes: cleanNotes || "General manual financial ledger record",
        verifiedAt: now,
        verifiedByAdminId: auth.user.id,
      },
    });

    await createAuditLog({
      action: "ADMIN_PAYMENT_MANUAL_RECORDED",
      userId,
      adminId: auth.user.id,
      courseId: courseId || null,
      metadata: {
        paymentId: payment.id,
        amountMinor: cleanAmount,
        currency,
      },
    });

    return NextResponse.json({
      success: true,
      purpose: "MANUAL",
      payment,
    });
  } catch (err) {
    console.error("Payment record error:", err);
    return NextResponse.json({ error: "Failed to record payment." }, { status: 500 });
  }
}
