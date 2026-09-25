import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser, checkCourseEntitlement, createAuditLog } from "@/lib/auth-server";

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

    // 2. Check Free Course Eligibility
    const isGloballyFree = course.priceMinor === 0;

    const freeUsed = await prisma.enrollment.count({
      where: {
        userId: user.id,
        consumesFreeSlot: true,
        status: "ACTIVE",
      },
    });

    const hasFreeAllowance =
      user.isUnlimitedFreeCourses || freeUsed < user.freeCourseAllowance;

    if (!isGloballyFree && !hasFreeAllowance) {
      return NextResponse.json(
        {
          error:
            "Free enrollment allowance reached (5 of 5 used). This course requires payment or administrator grant.",
          requiresPayment: true,
          priceMinor: course.priceMinor,
        },
        { status: 403 }
      );
    }

    // 3. Create Enrollment record
    const now = new Date();
    const durationDays = course.accessDurationDays || 90;
    const expiresAt = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000);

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
        enrollmentType: isGloballyFree ? "FREE_COURSE" : "FREE_ALLOWANCE",
        grantedAt: now,
        expiresAt,
        isUnlimited: false,
        status: "ACTIVE",
        consumesFreeSlot: !isGloballyFree, // Consumes free slot only if course is not globally $0
        notes: isGloballyFree
          ? "Free course enrollment"
          : `Free allowance slot used (${freeUsed + 1} of ${user.freeCourseAllowance})`,
      },
      update: {
        enrollmentType: isGloballyFree ? "FREE_COURSE" : "FREE_ALLOWANCE",
        grantedAt: now,
        expiresAt,
        isUnlimited: false,
        status: "ACTIVE",
        consumesFreeSlot: !isGloballyFree,
      },
    });

    await createAuditLog({
      action: "STUDENT_ENROLL_FREE",
      userId: user.id,
      courseId: course.id,
      metadata: {
        courseTitle: course.title,
        consumesFreeSlot: !isGloballyFree,
        freeSlotsUsedNow: isGloballyFree ? freeUsed : freeUsed + 1,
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
