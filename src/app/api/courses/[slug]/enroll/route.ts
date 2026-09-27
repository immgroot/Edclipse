import { isPlatformStaffRole } from "@/lib/types";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  requireActiveUser,
  checkCourseEntitlement,
  createAuditLog,
  getUserSubscriptionAndAllowance,
} from "@/lib/auth-server";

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
    });

    if (!course || course.status?.toUpperCase() !== "PUBLISHED") {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }

    // 1. Check if already enrolled
    const entitlement = await checkCourseEntitlement(user.id, course.id, user.role);
    if (entitlement.hasAccess) {
      return NextResponse.json(
        { error: "You are already enrolled in this course.", isEnrolled: true },
        { status: 400 }
      );
    }

    // 2. Fetch authoritative user subscription and allowance
    const subData = await getUserSubscriptionAndAllowance(user.id);
    if (!subData) {
      return NextResponse.json({ error: "User record not found" }, { status: 404 });
    }

    const { activeSubscription, membership, allowance } = subData;
    const now = new Date();

    // Check membership requirement
    if (!membership.isActive && !isPlatformStaffRole(user.role)) {
      return NextResponse.json(
        {
          error: "Your membership has expired. Please renew your membership or purchase this course.",
          requiresMembershipRenewal: true,
          requiresPayment: true,
          priceMinor: course.priceMinor,
        },
        { status: 403 }
      );
    }

    // Check allowance
    const hasRemainingAllowance = allowance.isUnlimited || allowance.remaining > 0;
    if (!hasRemainingAllowance && !isPlatformStaffRole(user.role)) {
      return NextResponse.json(
        {
          error: `Free enrollment allowance reached (${allowance.used} of ${allowance.total} used). This course requires payment or a membership extension.`,
          requiresPayment: true,
          priceMinor: course.priceMinor,
        },
        { status: 403 }
      );
    }

    // 3. Create Subscription Allowance Enrollment
    // Course expires with the student's active subscription period
    const subExpiry = activeSubscription ? activeSubscription.expiresAt : user.membershipExpiresAt;
    const expiresAt = user.membershipType === "UNLIMITED"
      ? null
      : (subExpiry || new Date(now.getTime() + 45 * 24 * 60 * 60 * 1000));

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
        expiresAt,
        isUnlimited: user.membershipType === "UNLIMITED",
        status: "ACTIVE",
        consumesFreeSlot: true,
        subscriptionPeriodId: activeSubscription ? activeSubscription.id : null,
        notes: `Free allowance course (${allowance.used + 1} of ${allowance.total})${
          activeSubscription ? ` under ${activeSubscription.offerNameSnapshot}` : ""
        }`,
      },
      update: {
        enrollmentType: "FREE_ALLOWANCE",
        grantedAt: now,
        expiresAt,
        isUnlimited: user.membershipType === "UNLIMITED",
        status: "ACTIVE",
        consumesFreeSlot: true,
        subscriptionPeriodId: activeSubscription ? activeSubscription.id : null,
        notes: `Free allowance course (${allowance.used + 1} of ${allowance.total})${
          activeSubscription ? ` under ${activeSubscription.offerNameSnapshot}` : ""
        }`,
      },
    });

    await createAuditLog({
      action: "STUDENT_ENROLL_FREE",
      userId: user.id,
      courseId: course.id,
      metadata: {
        courseTitle: course.title,
        consumesFreeSlot: true,
        subscriptionPeriodId: activeSubscription?.id || null,
        freeSlotsUsedNow: allowance.used + 1,
        freeSlotsTotal: allowance.total,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Enrolled in course successfully!",
      enrollment,
    });
  } catch (err) {
    console.error("Enrollment error:", err);
    return NextResponse.json({ error: "Failed to enroll in course." }, { status: 500 });
  }
}
