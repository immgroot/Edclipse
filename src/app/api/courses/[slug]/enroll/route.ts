import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser, createAuditLog } from "@/lib/auth-server";
import { resolveCourseAccess } from "@/lib/course-access-resolver";
import { resolveUserSubscription, syncUserMembership } from "@/lib/subscription-resolver";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { user, error } = await requireActiveUser();
  if (error || !user) {
    const status = error === "ACCOUNT_PENDING" ? 403 : 401;
    return NextResponse.json({ error: error || "Unauthorized" }, { status });
  }

  const { slug } = await params;
  let body: { action?: string } = {};
  try {
    body = await req.json().catch(() => ({}));
  } catch {
    body = {};
  }

  try {
    const course = await prisma.course.findUnique({
      where: { slug },
      include: {
        accessRules: { include: { tier: true } },
      },
    });

    if (!course || course.status?.toUpperCase() !== "PUBLISHED") {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }

    // Server-authoritative access check
    const access = await resolveCourseAccess(user.id, course.id, user.role);

    // If already has access from an active entitlement, reject redundant enrollment
    if (access.hasAccess) {
      return NextResponse.json(
        {
          error: "You already have active access to this course.",
          isEnrolled: true,
          accessSource: access.accessSource,
          expiresAt: access.accessExpiresAt,
        },
        { status: 400 }
      );
    }

    const now = new Date();

    // 1. FREE COURSE ENROLLMENT (Permanent, 1-click free enrollment)
    // Works for any user regardless of subscription state. Free courses remain truly free.
    if (access.canEnrollFree && (!body.action || body.action === "enroll_free")) {
      const enrollment = await prisma.enrollment.upsert({
        where: {
          userId_courseId: {
            userId: user.id,
            courseId: course.id,
          },
        },
        create: {
          userId: user.id,
          courseId: course.id,
          enrollmentType: "FREE_COURSE",
          grantedAt: now,
          expiresAt: null, // Free courses are permanently accessible
          isUnlimited: true,
          status: "ACTIVE",
          consumesFreeSlot: false,
          allowanceCost: 0,
          notes: "Public free course enrollment",
        },
        update: {
          enrollmentType: "FREE_COURSE",
          grantedAt: now,
          expiresAt: null,
          isUnlimited: true,
          status: "ACTIVE",
          consumesFreeSlot: false,
          allowanceCost: 0,
          notes: "Public free course enrollment (re-activated)",
        },
      });

      await createAuditLog({
        action: "STUDENT_ENROLL_FREE_COURSE",
        userId: user.id,
        courseId: course.id,
        metadata: {
          courseTitle: course.title,
          enrollmentType: "FREE_COURSE",
        },
      });

      return NextResponse.json({
        success: true,
        message: "Enrolled in free course successfully!",
        enrollment,
      });
    }

    // 2. DIRECT MEMBERSHIP INCLUSION ENROLLMENT
    // (Mode 2 All-Access or Mode 1 direct inclusion rule — does NOT consume allowance)
    if (access.isIncludedInMembership && (!body.action || body.action === "enroll_membership")) {
      const subState = await resolveUserSubscription(user.id);
      if (!subState.hasActiveMembership || !subState.expiresAt) {
        return NextResponse.json(
          { error: "Active membership required for tier-included access." },
          { status: 400 }
        );
      }

      const enrollment = await prisma.enrollment.upsert({
        where: {
          userId_courseId: {
            userId: user.id,
            courseId: course.id,
          },
        },
        create: {
          userId: user.id,
          courseId: course.id,
          enrollmentType: "MEMBERSHIP_INCLUDED",
          grantedAt: now,
          expiresAt: subState.expiresAt,
          isUnlimited: subState.membershipType === "UNLIMITED",
          status: "ACTIVE",
          consumesFreeSlot: false,
          allowanceCost: 0,
          subscriptionPeriodId: subState.subscriptionId,
          notes: `Included with ${subState.tierName || "Membership"} plan`,
        },
        update: {
          enrollmentType: "MEMBERSHIP_INCLUDED",
          grantedAt: now,
          expiresAt: subState.expiresAt,
          isUnlimited: subState.membershipType === "UNLIMITED",
          status: "ACTIVE",
          consumesFreeSlot: false,
          allowanceCost: 0,
          subscriptionPeriodId: subState.subscriptionId,
          notes: `Included with ${subState.tierName || "Membership"} plan (renewed)`,
        },
      });

      return NextResponse.json({
        success: true,
        message: "Enrolled via membership benefit successfully!",
        enrollment,
      });
    }

    // 3. MEMBERSHIP ALLOWANCE REDEMPTION (Atomically consumes allowance credits)
    if (access.canUseAllowance && (!body.action || body.action === "redeem_allowance")) {
      const neededCost = access.allowanceCost > 0 ? access.allowanceCost : 1;

      // Stale Quote Protection: Verify expected allowance cost matches current cost
      if (
        typeof (body as any).expectedAllowanceCost === "number" &&
        (body as any).expectedAllowanceCost !== neededCost
      ) {
        return NextResponse.json(
          {
            error: "Course allowance credit requirement has changed since review. Please review the updated cost before confirming.",
            code: "STALE_QUOTE",
            currentAllowanceCost: neededCost,
            expectedAllowanceCost: (body as any).expectedAllowanceCost,
          },
          { status: 409 }
        );
      }

      // Execute within an atomic transaction to eliminate race conditions and double-spending
      const transactionResult = await prisma.$transaction(async (tx) => {
        // Explicit pessimistic row-level lock on User to prevent concurrent double-redemptions
        await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;

        // Fetch the user's authoritative active subscription period
        const activeSub = await tx.subscriptionPeriod.findFirst({
          where: {
            userId: user.id,
            status: "ACTIVE",
            expiresAt: { gt: now },
          },
          orderBy: { expiresAt: "desc" },
          include: { tier: true, offer: true },
        });

        if (!activeSub) {
          throw new Error("No active membership found to redeem allowance.");
        }

        const tierAccessMode = activeSub.tier?.accessMode || "SELECTED_COURSE_RULES";
        const isUnlimited = activeSub.tier?.isUnlimited || false;

        // In Mode 2 (All Courses Included), courses should not consume allowance
        if (tierAccessMode === "ALL_PUBLISHED_COURSES_INCLUDED") {
          throw new Error("Your membership includes all courses directly; no allowance needed.");
        }

        // Calculate used allowance within the transaction
        const activeEnrollments = await tx.enrollment.findMany({
          where: {
            userId: user.id,
            consumesFreeSlot: true,
            status: { in: ["ACTIVE", "REVOKED"] },
            OR: [
              { subscriptionPeriodId: activeSub.id },
              { grantedAt: { gte: activeSub.startedAt, lte: activeSub.expiresAt } },
            ],
          },
          select: { allowanceCost: true },
        });

        const usedCount = activeEnrollments.reduce((sum, enr) => sum + (enr.allowanceCost || 1), 0);
        const totalAllowance = isUnlimited
          ? 999
          : activeSub.totalAllowanceSnapshot || activeSub.tier?.courseAllowance || 3;
        const remaining = isUnlimited ? 999 : Math.max(0, totalAllowance - usedCount);

        if (!isUnlimited && remaining < neededCost) {
          throw new Error(
            `Insufficient membership course credits. This course costs ${neededCost} credit${
              neededCost > 1 ? "s" : ""
            }, but you only have ${remaining} remaining.`
          );
        }

        // Re-verify if already actively enrolled under lock to prevent double redemption on concurrent requests
        const existing = await tx.enrollment.findUnique({
          where: {
            userId_courseId: {
              userId: user.id,
              courseId: course.id,
            },
          },
        });

        if (existing && existing.status === "ACTIVE" && (!existing.expiresAt || existing.expiresAt > now)) {
          return {
            enrollment: existing,
            remaining,
            neededCost: 0,
            activeSub,
            alreadyEnrolled: true,
          };
        }

        // DEC-028: Each redeemed credit grants strictly 30 full days of course access
        // from the exact timestamp of redemption, independent of underlying membership cycle.
        const CREDIT_COURSE_ACCESS_DAYS = 30;
        const creditExpiresAt = isUnlimited
          ? null
          : new Date(now.getTime() + CREDIT_COURSE_ACCESS_DAYS * 24 * 60 * 60 * 1000);

        // Upsert enrollment record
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
            enrollmentType: "FREE_ALLOWANCE",
            grantedAt: now,
            expiresAt: creditExpiresAt,
            isUnlimited: isUnlimited,
            status: "ACTIVE",
            consumesFreeSlot: true,
            allowanceCost: neededCost,
            subscriptionPeriodId: activeSub.id,
            notes: `Allowance course (cost: ${neededCost}) under ${
              activeSub.tierNameSnapshot || activeSub.tier?.name || "Membership"
            } (30-day credit access per DEC-028)`,
          },
          update: {
            enrollmentType: "FREE_ALLOWANCE",
            grantedAt: now,
            expiresAt: creditExpiresAt,
            isUnlimited: isUnlimited,
            status: "ACTIVE",
            consumesFreeSlot: true,
            allowanceCost: neededCost,
            subscriptionPeriodId: activeSub.id,
            notes: `Allowance course (cost: ${neededCost}) under ${
              activeSub.tierNameSnapshot || activeSub.tier?.name || "Membership"
            } (30-day credit access renewed per DEC-028)`,
          },
        });

        // Atomically sync User table allowance count
        const newRemaining = isUnlimited ? 999 : Math.max(0, remaining - neededCost);
        await tx.user.update({
          where: { id: user.id },
          data: {
            freeCourseAllowance: newRemaining,
            membershipExpiresAt: activeSub.expiresAt,
          },
        });

        return { enrollment, remaining: newRemaining, neededCost, activeSub };
      });

      // Synchronize in background if necessary
      await syncUserMembership(user.id);

      await createAuditLog({
        action: "STUDENT_ENROLL_ALLOWANCE",
        userId: user.id,
        courseId: course.id,
        metadata: {
          courseTitle: course.title,
          consumesFreeSlot: true,
          allowanceCost: transactionResult.neededCost,
          subscriptionPeriodId: transactionResult.activeSub.id,
          freeSlotsRemaining: transactionResult.remaining,
        },
      });

      return NextResponse.json({
        success: true,
        message: (transactionResult as any).alreadyEnrolled
          ? `You are already enrolled in "${course.title}".`
          : `Enrolled using membership course allowance (${transactionResult.neededCost} credit${
              transactionResult.neededCost > 1 ? "s" : ""
            })!`,
        enrollment: transactionResult.enrollment,
        allowanceRemaining: transactionResult.remaining,
      });
    }

    // 4. Ineligible for allowance enrollment
    return NextResponse.json(
      {
        error: access.reason || "This course requires purchase or an active membership plan.",
        canPurchase: access.canPurchase,
        canStartTrial: access.canStartTrial,
        priceMinor: access.effectivePriceMinor,
        currency: access.currency,
      },
      { status: 403 }
    );
  } catch (err: any) {
    console.error("Enrollment error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to enroll in course." },
      { status: 500 }
    );
  }
}
