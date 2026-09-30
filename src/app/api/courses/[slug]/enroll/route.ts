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

    // Authoritative access check
    const access = await resolveCourseAccess(user.id, course.id, user.role);

    if (access.hasAccess) {
      return NextResponse.json(
        { error: "You already have active access to this course.", isEnrolled: true },
        { status: 400 }
      );
    }

    const now = new Date();

    // 1. FREE COURSE ENROLLMENT (Direct 1-click free enrollment)
    // Works for any active user, even if their subscription expired!
    if (access.canEnrollFree) {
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
          notes: "Public free course enrollment",
        },
        update: {
          enrollmentType: "FREE_COURSE",
          grantedAt: now,
          expiresAt: null,
          isUnlimited: true,
          status: "ACTIVE",
          consumesFreeSlot: false,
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

    // 2. TIER INCLUDED ENROLLMENT (e.g. Unlimited pass or tier-specific inclusion rule)
    if (access.isIncludedInMembership) {
      const subState = await resolveUserSubscription(user.id);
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

    // 3. MEMBERSHIP ALLOWANCE ENROLLMENT
    if (access.canUseAllowance) {
      const subState = await resolveUserSubscription(user.id);
      const neededCost = access.allowanceCost > 0 ? access.allowanceCost : 1;
      if (!subState.allowance.isUnlimited && subState.allowance.remaining < neededCost) {
        return NextResponse.json(
          {
            error: `Insufficient membership course credits. This course costs ${neededCost} credit${neededCost > 1 ? "s" : ""}, but you only have ${subState.allowance.remaining} remaining.`,
          },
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
          enrollmentType: "FREE_ALLOWANCE",
          grantedAt: now,
          expiresAt: subState.expiresAt,
          isUnlimited: subState.membershipType === "UNLIMITED",
          status: "ACTIVE",
          consumesFreeSlot: true,
          allowanceCost: neededCost,
          subscriptionPeriodId: subState.subscriptionId,
          notes: `Allowance course (cost: ${neededCost}) under ${
            subState.tierName || subState.offerName || "Membership"
          }`,
        },
        update: {
          enrollmentType: "FREE_ALLOWANCE",
          grantedAt: now,
          expiresAt: subState.expiresAt,
          isUnlimited: subState.membershipType === "UNLIMITED",
          status: "ACTIVE",
          consumesFreeSlot: true,
          allowanceCost: neededCost,
          subscriptionPeriodId: subState.subscriptionId,
          notes: `Allowance course (cost: ${neededCost}) under ${
            subState.tierName || subState.offerName || "Membership"
          }`,
        },
      });

      // Synchronize User table allowance column
      await syncUserMembership(user.id);

      await createAuditLog({
        action: "STUDENT_ENROLL_ALLOWANCE",
        userId: user.id,
        courseId: course.id,
        metadata: {
          courseTitle: course.title,
          consumesFreeSlot: true,
          allowanceCost: neededCost,
          subscriptionPeriodId: subState.subscriptionId,
          freeSlotsUsedNow: subState.allowance.used + neededCost,
          freeSlotsTotal: subState.allowance.total,
        },
      });

      return NextResponse.json({
        success: true,
        message: `Enrolled using membership course allowance (${neededCost} credit${neededCost > 1 ? "s" : ""})!`,
        enrollment,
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
  } catch (err) {
    console.error("Enrollment error:", err);
    return NextResponse.json({ error: "Failed to enroll in course." }, { status: 500 });
  }
}
