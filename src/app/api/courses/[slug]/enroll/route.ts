import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser, createAuditLog } from "@/lib/auth-server";
import { resolveCourseAccess } from "@/lib/course-access-resolver";
import { resolveUserSubscription, syncUserMembership } from "@/lib/subscription-resolver";
import { getStarterCycleState } from "@/lib/starter-lifecycle";

class EnrollmentRuleError extends Error {
  constructor(message: string, public status = 400, public code?: string) {
    super(message);
    this.name = "EnrollmentRuleError";
  }
}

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

    // 3. COURSE CREDIT / MEMBERSHIP ALLOWANCE REDEMPTION (Atomically consumes 1 credit)
    // Supports both Paid membership allowances and Starter Free Tier 30-day rolling credits (DEC-002, DEC-004, DEC-028)
    if (
      access.canUseAllowance &&
      (!body.action || body.action === "redeem_allowance" || body.action === "redeem_starter_credit")
    ) {
      const neededCost = 1; // DEC-002: Fixed 1-Credit Course Redemption Invariant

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

      // Execute within an atomic transaction with row-level pessimistic locking
      const transactionResult = await prisma.$transaction(async (tx) => {
        // Explicit pessimistic row-level lock on User to prevent concurrent double-redemptions
        await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;

        // Check for currently running active paid subscription period (startedAt <= now and expiresAt > now)
        let activeSub = await tx.subscriptionPeriod.findFirst({
          where: {
            userId: user.id,
            status: "ACTIVE",
            startedAt: { lte: now },
            expiresAt: { gt: now },
          },
          orderBy: { startedAt: "desc" },
          include: { tier: true, offer: true },
        });

        if (!activeSub) {
          // Fallback: If no period has startedAt <= now, check if an active period exists
          activeSub = await tx.subscriptionPeriod.findFirst({
            where: {
              userId: user.id,
              status: "ACTIVE",
              expiresAt: { gt: now },
            },
            orderBy: { startedAt: "asc" },
            include: { tier: true, offer: true },
          });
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
            remaining: 0,
            neededCost: 0,
            activeSub: activeSub || null,
            alreadyEnrolled: true,
            isStarter: !activeSub,
          };
        }

        // DEC-028: Each redeemed credit grants strictly 30 full days of course access
        // from the exact timestamp of redemption, independent of underlying membership cycle.
        const CREDIT_COURSE_ACCESS_DAYS = 30;
        const creditExpiresAt = new Date(now.getTime() + CREDIT_COURSE_ACCESS_DAYS * 24 * 60 * 60 * 1000);

        if (activeSub) {
          // --- BRANCH A: PAID MEMBERSHIP ALLOWANCE REDEMPTION ---
          const tierAccessMode = activeSub.tier?.accessMode || "SELECTED_COURSE_RULES";
          const isUnlimited = activeSub.tier?.isUnlimited || false;

          // In Mode 2 (All Courses Included), courses should not consume allowance
          if (tierAccessMode === "ALL_PUBLISHED_COURSES_INCLUDED") {
            throw new EnrollmentRuleError("Your membership includes all courses directly; no allowance needed.", 400, "ALL_ACCESS_INCLUDED");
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
            throw new EnrollmentRuleError(
              `Insufficient membership course credits. You have ${remaining} remaining.`,
              400,
              "INSUFFICIENT_CREDITS"
            );
          }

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
              expiresAt: isUnlimited ? null : creditExpiresAt,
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
              expiresAt: isUnlimited ? null : creditExpiresAt,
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
            },
          });

          return { enrollment, remaining: newRemaining, neededCost, activeSub, isStarter: false, alreadyEnrolled: false };
        } else {
          // --- BRANCH B: STARTER FREE TIER CREDIT REDEMPTION (DEC-004) ---
          // Defense-in-depth: Verify course is allowance-eligible for Starter tier
          const isStarterEligible = course.accessRules.some(
            (r: any) => (r.tierId === null || r.tier?.slug === "starter") && r.isAllowanceEligible === true
          );
          if (!isStarterEligible) {
            throw new EnrollmentRuleError("This course is not eligible for Starter credit redemption.", 403, "STARTER_INELIGIBLE");
          }

          const userRecord = await tx.user.findUnique({
            where: { id: user.id },
            select: { id: true, emailVerifiedAt: true, status: true, createdAt: true, freeCourseAllowance: true },
          });

          if (!userRecord?.emailVerifiedAt) {
            throw new EnrollmentRuleError("Email verification required to redeem Starter course credit.", 403, "EMAIL_VERIFICATION_REQUIRED");
          }

          if (userRecord.status !== "ACTIVE") {
            throw new EnrollmentRuleError("Active account required to redeem Starter course credit.", 403, "ACCOUNT_NOT_ACTIVE");
          }

          const starterState = await getStarterCycleState(user.id, { now, tx });
          if (starterState.availableCredits < 1) {
            throw new EnrollmentRuleError(
              `Insufficient Starter credits. Your next credit will be available on ${starterState.nextCycleDate.toISOString().split("T")[0]}.`,
              403,
              "INSUFFICIENT_STARTER_CREDITS"
            );
          }

          // Upsert enrollment record for Starter Tier (30-day access per DEC-028, preserves existing progress)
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
              isUnlimited: false,
              status: "ACTIVE",
              consumesFreeSlot: true,
              allowanceCost: neededCost,
              subscriptionPeriodId: null, // Starter tier has no subscriptionPeriodId
              notes: "Starter Free Tier 30-day credit redemption (DEC-004, DEC-028)",
            },
            update: {
              enrollmentType: "FREE_ALLOWANCE",
              grantedAt: now,
              expiresAt: creditExpiresAt,
              isUnlimited: false,
              status: "ACTIVE",
              consumesFreeSlot: true,
              allowanceCost: neededCost,
              subscriptionPeriodId: null,
              notes: "Starter Free Tier 30-day credit redemption (re-activated per DEC-004, DEC-028)",
            },
          });

          await tx.user.update({
            where: { id: user.id },
            data: {
              freeCourseAllowance: 0,
            },
          });

          return { enrollment, remaining: 0, neededCost, activeSub: null, isStarter: true, alreadyEnrolled: false };
        }
      });

      if (transactionResult.alreadyEnrolled) {
        return NextResponse.json({
          success: true,
          message: `You already have active access to "${course.title}".`,
          enrollment: transactionResult.enrollment,
          allowanceRemaining: transactionResult.remaining,
        });
      }

      // Synchronize in background if necessary
      await syncUserMembership(user.id);

      await createAuditLog({
        action: transactionResult.isStarter ? "STUDENT_ENROLL_STARTER_CREDIT" : "STUDENT_ENROLL_ALLOWANCE",
        userId: user.id,
        courseId: course.id,
        metadata: {
          courseTitle: course.title,
          consumesFreeSlot: true,
          allowanceCost: transactionResult.neededCost,
          subscriptionPeriodId: transactionResult.activeSub?.id || null,
          freeSlotsRemaining: transactionResult.remaining,
          isStarter: transactionResult.isStarter,
        },
      });

      return NextResponse.json({
        success: true,
        message: transactionResult.isStarter
          ? "Enrolled using Starter course credit (30-day access per DEC-028)!"
          : "Enrolled using membership course allowance (1 credit)!",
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
    if (err instanceof EnrollmentRuleError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { error: "Failed to enroll in course." },
      { status: 500 }
    );
  }
}
