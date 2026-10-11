import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  requireActiveUser,
  createAuditLog,
  getUserCourseEntitlementStatus,
} from "@/lib/auth-server";
import { debitUserWallet, getUserWalletBalance } from "@/lib/wallet";
import { resolveAuthoritativeItemPrice } from "@/lib/payments/regional";
import { requireFeature } from "@/lib/features/service";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const gate = await requireFeature("feature.individual_purchase");
  if (!gate.allowed) return gate.response;

  const { user, error } = await requireActiveUser();
  if (error || !user) {
    const status = error === "ACCOUNT_PENDING" ? 403 : 401;
    return NextResponse.json({ error: error || "Unauthorized" }, { status });
  }

  const { slug } = await params;

  try {
    const course = await prisma.course.findUnique({
      where: { slug },
    });

    if (!course || course.status?.toUpperCase() !== "PUBLISHED") {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }

    if (course.priceMinor <= 0) {
      return NextResponse.json(
        { error: "This course is free. Please enroll using the free enrollment option." },
        { status: 400 }
      );
    }

    // 1. Centralized Entitlement Check: Duplicate Course Protection
    const entitlement = await getUserCourseEntitlementStatus(user.id, course.id);
    if (entitlement.hasActiveAccess) {
      return NextResponse.json(
        {
          error:
            entitlement.message ||
            "You already have active access to this course.",
          status: entitlement.status,
          code: "DUPLICATE_ENTITLEMENT_BLOCKED",
        },
        { status: 400 }
      );
    }

    // 2. Authoritative Server-Side Price Resolution (based on user's persistent pricingRegion)
    const userRecord = await prisma.user.findUnique({
      where: { id: user.id },
      select: { pricingRegion: true },
    });

    let body: any = {};
    try {
      body = await req.json();
    } catch {
      // Body is optional
    }

    const priceRes = await resolveAuthoritativeItemPrice({
      pricingRegion: userRecord?.pricingRegion || "GLOBAL",
      basePriceMinor: course.priceMinor,
      baseCurrency: course.currency || "USD",
      pricePKRMinor: course.pricePKRMinor,
      priceINRMinor: course.priceINRMinor,
    });

    if (priceRes.fxError) {
      return NextResponse.json(
        {
          error: priceRes.fxError,
          code: "FX_RATE_UNAVAILABLE",
        },
        { status: 503 }
      );
    }

    const effectivePrice = priceRes.effectivePriceMinor;

    // Stale Quote Protection: Verify expected quote matches current authoritative price
    if (typeof body.expectedPriceMinor === "number" && body.expectedPriceMinor !== effectivePrice) {
      return NextResponse.json(
        {
          error: "Course price has changed since review. Please review the updated price before confirming.",
          code: "STALE_QUOTE",
          currentPriceMinor: effectivePrice,
          expectedPriceMinor: body.expectedPriceMinor,
          currency: priceRes.effectiveCurrency,
        },
        { status: 409 }
      );
    }

    const wallet = await getUserWalletBalance(user.id);
    const userWalletCurrency = (wallet.currency || "USD").toUpperCase();
    if (userWalletCurrency !== priceRes.effectiveCurrency.toUpperCase()) {
      return NextResponse.json(
        {
          error: `Cannot purchase course priced in ${priceRes.effectiveCurrency} using ${userWalletCurrency} wallet balance.`,
          code: "WALLET_CURRENCY_MISMATCH",
        },
        { status: 400 }
      );
    }
    if (wallet.walletBalanceMinor < effectivePrice) {
      const neededFormatted = `${priceRes.currencySymbol}${((effectivePrice - wallet.walletBalanceMinor) / 100).toFixed(2)}`;
      return NextResponse.json(
        {
          error: `Insufficient wallet balance. You need an additional ${neededFormatted} to purchase this course.`,
          requiredMinor: effectivePrice,
          currentBalanceMinor: wallet.walletBalanceMinor,
          currency: priceRes.effectiveCurrency,
          code: "INSUFFICIENT_FUNDS",
        },
        { status: 400 }
      );
    }

    const now = new Date();
    // Lifetime courses have null or <= 0 accessDurationDays: NEVER invent 90-day fallback
    const isLifetime = !course.accessDurationDays || course.accessDurationDays <= 0;
    const durationDays = isLifetime ? null : course.accessDurationDays;
    const expiresAt = isLifetime ? null : new Date(now.getTime() + durationDays! * 24 * 60 * 60 * 1000);

    // 3. Atomic Purchase: Payment + Wallet Debit + Paid Enrollment with pessimistic row-level locking
    let purchaseResult: any;
    try {
      purchaseResult = await prisma.$transaction(async (tx) => {
        // Explicit pessimistic row-level lock on User to prevent concurrent double-charging
        await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;

        // Re-read user's balance under lock
        const lockedUser = await tx.user.findUnique({
          where: { id: user.id },
          select: { walletBalanceMinor: true },
        });

        if (!lockedUser || (lockedUser.walletBalanceMinor ?? 0) < effectivePrice) {
          throw new Error("INSUFFICIENT_FUNDS");
        }

        // Re-verify existing enrollment under lock
        const existingEnrollment = await tx.enrollment.findUnique({
          where: {
            userId_courseId: {
              userId: user.id,
              courseId: course.id,
            },
          },
        });

        if (existingEnrollment && existingEnrollment.status === "ACTIVE") {
          const isExpired = existingEnrollment.expiresAt && existingEnrollment.expiresAt < now;
          if (!isExpired) {
            throw new Error("DUPLICATE_ENTITLEMENT_BLOCKED");
          }
        }

        // Create Payment record
        const payment = await tx.payment.create({
          data: {
            userId: user.id,
            courseId: course.id,
            amountMinor: effectivePrice,
            purchasePriceSnapshot: effectivePrice,
            durationDaysSnapshot: durationDays,
            currency: priceRes.effectiveCurrency,
            pricingRegion: priceRes.region,
            regionalRuleSnapshot: priceRes.ruleApplied,
            status: "COMPLETED",
            purpose: "COURSE_PURCHASE",
            paymentMethod: "WALLET",
            notes: `Course purchase with wallet balance: ${course.title} (${priceRes.formattedPrice})`,
            verifiedAt: now,
          },
        });

        // Debit user wallet inside transaction
        await tx.user.update({
          where: { id: user.id },
          data: {
            walletBalanceMinor: { decrement: effectivePrice },
          },
        });

        const txRecord = await tx.walletTransaction.create({
          data: {
            userId: user.id,
            amountMinor: -effectivePrice,
            currency: priceRes.effectiveCurrency,
            type: "PURCHASE",
            status: "COMPLETED",
            source: "COURSE_PURCHASE",
            referenceId: course.id,
            paymentId: payment.id,
            description: `Purchased course: ${course.title}`,
          },
        });

        // Upsert PAID enrollment with consumesFreeSlot: false (leaves subscription allowance untouched!)
        const enrollment = await tx.enrollment.upsert({
          where: {
            userId_courseId: {
              userId: user.id,
              courseId: course.id,
            },
          },
          create: {
            userId: user.id,
            courseId: course.id,
            enrollmentType: "PAID",
            grantedAt: now,
            expiresAt,
            isUnlimited: isLifetime,
            status: "ACTIVE",
            consumesFreeSlot: false, // ZERO free slot impact
            paymentId: payment.id,
            notes: `Purchased with wallet balance ($${(course.priceMinor / 100).toFixed(2)})`,
          },
          update: {
            enrollmentType: "PAID",
            grantedAt: now,
            expiresAt,
            isUnlimited: isLifetime,
            status: "ACTIVE",
            consumesFreeSlot: false, // ZERO free slot impact, preserves existing progress
            paymentId: payment.id,
            notes: `Purchased with wallet balance ($${(course.priceMinor / 100).toFixed(2)})`,
          },
        });

        return { payment, enrollment, txRecord };
      });
    } catch (txErr: any) {
      if (txErr.message === "DUPLICATE_ENTITLEMENT_BLOCKED") {
        return NextResponse.json(
          {
            error: "You already have active access to this course.",
            code: "DUPLICATE_ENTITLEMENT_BLOCKED",
          },
          { status: 400 }
        );
      }
      if (txErr.message === "INSUFFICIENT_FUNDS") {
        return NextResponse.json(
          {
            error: "Insufficient wallet balance to purchase this course.",
            code: "INSUFFICIENT_FUNDS",
          },
          { status: 400 }
        );
      }
      throw txErr;
    }

    await createAuditLog({
      action: "STUDENT_COURSE_PURCHASE_WALLET",
      userId: user.id,
      courseId: course.id,
      metadata: {
        paymentId: purchaseResult.payment.id,
        amountMinor: course.priceMinor,
        courseTitle: course.title,
        enrollmentId: purchaseResult.enrollment.id,
      },
    });

    return NextResponse.json({
      success: true,
      message: `Successfully purchased "${course.title}"!`,
      enrollment: purchaseResult.enrollment,
    });
  } catch (err) {
    console.error("Course wallet purchase error:", err);
    return NextResponse.json({ error: "Failed to process course purchase." }, { status: 500 });
  }
}
