import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser } from "@/lib/auth-server";
import { resolveCourseAccess } from "@/lib/course-access-resolver";
import { requireFeature } from "@/lib/features/service";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const gate = await requireFeature("feature.free_trial");
  if (!gate.allowed) return gate.response;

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

    // Authoritative access & trial eligibility check
    const access = await resolveCourseAccess(user.id, course.id, user.role);

    if (access.hasAccess) {
      return NextResponse.json(
        {
          error: "You already have active access to this course.",
          code: "ALREADY_ENTITLED",
        },
        { status: 400 }
      );
    }

    if (!access.canStartTrial) {
      return NextResponse.json(
        {
          error: access.canEnrollFree
            ? "This course is already free. You can enroll directly without using your free trial."
            : user.trialUsed
            ? "You have already used your lifetime course trial."
            : "Free trial is not available for this course.",
          code: user.trialUsed ? "TRIAL_ALREADY_USED" : "TRIAL_INELIGIBLE",
        },
        { status: 400 }
      );
    }

    const now = new Date();
    const durationValue = access.trialDurationValue ?? access.trialDurationDays ?? 3;
    const durationUnit = access.trialDurationUnit || "DAYS";
    const trialDurationMs =
      access.trialDurationMs ||
      (durationUnit === "HOURS"
        ? durationValue * 60 * 60 * 1000
        : durationValue * 24 * 60 * 60 * 1000);
    const expiresAt = new Date(now.getTime() + trialDurationMs);
    const durationLabel = `${durationValue} ${
      durationUnit === "HOURS"
        ? durationValue === 1 ? "hour" : "hours"
        : durationValue === 1 ? "day" : "days"
    }`;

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
            durationValue,
            durationUnit,
            durationMs: trialDurationMs,
            durationLabel,
            startedAt: now.toISOString(),
            expiresAt: expiresAt.toISOString(),
          }),
        },
      });
    });

    return NextResponse.json({
      success: true,
      message: `Your ${durationLabel} free trial for "${course.title}" is now active!`,
      trialExpiresAt: expiresAt.toISOString(),
      durationValue,
      durationUnit,
      durationDays: Math.ceil(trialDurationMs / (24 * 60 * 60 * 1000)),
      redirectUrl: `/learn/${course.slug}`,
    });
  } catch (err) {
    console.error("Trial activation error:", err);
    return NextResponse.json(
      { error: "Failed to activate trial. Please try again." },
      { status: 500 }
    );
  }
}
