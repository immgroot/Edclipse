import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser, getUserCourseEntitlementStatus } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { user, error } = await requireActiveUser();
    if (error || !user) {
      return NextResponse.json(
        { error: "Please log in to activate your free trial." },
        { status: 401 }
      );
    }

    const { slug } = await params;
    if (!slug) {
      return NextResponse.json({ error: "Course slug is required." }, { status: 400 });
    }

    const course = await prisma.course.findUnique({
      where: { slug },
      select: {
        id: true,
        title: true,
        slug: true,
        status: true,
      },
    });

    if (!course || course.status === "ARCHIVED") {
      return NextResponse.json({ error: "Course not found." }, { status: 404 });
    }

    // Check if user has already used their one-time lifetime 24-hour trial
    if (user.trialUsed) {
      return NextResponse.json(
        {
          error: "You have already used your lifetime 24-hour course trial.",
          code: "TRIAL_ALREADY_USED",
        },
        { status: 400 }
      );
    }

    // Check if user already has active access to this course
    const entitlement = await getUserCourseEntitlementStatus(user.id, course.id);
    if (entitlement.hasActiveAccess) {
      return NextResponse.json(
        {
          error: "You already have active access to this course.",
          code: "ALREADY_ENTITLED",
        },
        { status: 400 }
      );
    }

    const now = new Date();
    const trialDurationMs = 24 * 60 * 60 * 1000; // 24 hours
    const expiresAt = new Date(now.getTime() + trialDurationMs);

    // Atomically activate trial
    await prisma.$transaction(async (tx) => {
      // 1. Mark user as trial used with start/expiry timestamps
      await tx.user.update({
        where: { id: user.id },
        data: {
          trialUsed: true,
          trialCourseId: course.id,
          trialStartedAt: now,
          trialExpiresAt: expiresAt,
        },
      });

      // 2. Upsert course enrollment with type TRIAL
      await tx.enrollment.upsert({
        where: {
          userId_courseId: {
            userId: user.id,
            courseId: course.id,
          },
        },
        update: {
          enrollmentType: "TRIAL",
          status: "ACTIVE",
          grantedAt: now,
          expiresAt,
          isUnlimited: false,
          consumesFreeSlot: false,
        },
        create: {
          userId: user.id,
          courseId: course.id,
          enrollmentType: "TRIAL",
          status: "ACTIVE",
          grantedAt: now,
          expiresAt,
          isUnlimited: false,
          consumesFreeSlot: false,
        },
      });

      // 3. Create AuditLog
      await tx.auditLog.create({
        data: {
          action: "TRIAL_ACTIVATED",
          userId: user.id,
          courseId: course.id,
          metadata: JSON.stringify({
            courseTitle: course.title,
            courseSlug: course.slug,
            startedAt: now.toISOString(),
            expiresAt: expiresAt.toISOString(),
          }),
        },
      });

      // 4. Create Notification
      await tx.notification.create({
        data: {
          userId: user.id,
          title: "24-Hour Free Trial Activated",
          message: `Your 24-hour free trial for "${course.title}" is now active! Enjoy uninterrupted access for the next 24 hours.`,
          type: "INFO",
          link: `/courses/${course.slug}`,
        },
      });
    });

    return NextResponse.json({
      success: true,
      message: `24-hour free trial activated for ${course.title}. Access valid for 24 hours.`,
      expiresAt: expiresAt.toISOString(),
    });
  } catch (err) {
    console.error("Activate trial error:", err);
    return NextResponse.json(
      { error: "Failed to activate 24-hour trial. Please try again." },
      { status: 500 }
    );
  }
}
