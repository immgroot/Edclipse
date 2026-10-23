import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createAuditLog } from "@/lib/auth-server";
import { syncUserMembership } from "@/lib/subscription-resolver";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffCapability40("users.detail.courses.view");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;

  const enrollments = await prisma.enrollment.findMany({
    where: { userId: id },
    include: {
      course: {
        select: {
          id: true,
          title: true,
          slug: true,
          thumbnailUrl: true,
          priceMinor: true,
        },
      },
    },
    orderBy: { grantedAt: "desc" },
  });

  return NextResponse.json({ enrollments });
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffCapability40("users.detail.courses.grant_manual");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id: userId } = await params;
  const body = await req.json();
  const {
    courseId,
    grantType = "ADMIN_COMPLIMENTARY",
    durationDays,
    isUnlimited = false,
    customExpiresAt,
    consumesFreeSlot = false,
    notes,
  } = body;

  if (!courseId) {
    return NextResponse.json({ error: "courseId is required." }, { status: 400 });
  }

  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (!course) {
    return NextResponse.json({ error: "Course not found." }, { status: 404 });
  }

  const now = new Date();
  let expiresAt: Date | null = null;
  let effectiveIsUnlimited = Boolean(isUnlimited);

  if (!effectiveIsUnlimited) {
    if (customExpiresAt) {
      expiresAt = new Date(customExpiresAt);
    } else {
      const parsedDays = Number(durationDays);
      const configuredDays = course.accessDurationDays;
      const days = parsedDays > 0 ? parsedDays : configuredDays && configuredDays > 0 ? configuredDays : null;
      if (days) {
        expiresAt = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
      } else {
        effectiveIsUnlimited = true;
        expiresAt = null;
      }
    }
  }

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
      enrollmentType: grantType,
      grantedAt: now,
      expiresAt,
      isUnlimited: effectiveIsUnlimited,
      status: "ACTIVE",
      consumesFreeSlot: Boolean(consumesFreeSlot),
      grantedByAdminId: auth.user.id,
      notes: notes || `Admin grant by ${auth.user.name || "Administrator"}`,
    },
    update: {
      enrollmentType: grantType,
      grantedAt: now,
      expiresAt,
      isUnlimited: effectiveIsUnlimited,
      status: "ACTIVE",
      consumesFreeSlot: Boolean(consumesFreeSlot),
      grantedByAdminId: auth.user.id,
      notes: notes || `Admin grant updated by ${auth.user.name || "Administrator"}`,
    },
    include: {
      course: true,
    },
  });

  await createAuditLog({
    action: "ADMIN_GRANT_COURSE",
    userId,
    adminId: auth.user.id,
    courseId,
    metadata: {
      grantType,
      isUnlimited,
      expiresAt,
      consumesFreeSlot,
      courseTitle: course.title,
    },
  });

  return NextResponse.json({ success: true, enrollment });
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffCapability40("users.detail.courses.revoke_manual");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id: userId } = await params;
  const { searchParams } = new URL(req.url);

  let courseId = searchParams.get("courseId");
  let enrollmentId = searchParams.get("enrollmentId");
  let reason = searchParams.get("reason") || "";
  let restoreAllowance = searchParams.get("restoreAllowance") === "true";

  // Also check if JSON body was provided
  try {
    const body = await req.json().catch(() => null);
    if (body) {
      if (body.courseId) courseId = body.courseId;
      if (body.enrollmentId) enrollmentId = body.enrollmentId;
      if (body.reason) reason = body.reason;
      if (body.restoreAllowance !== undefined) restoreAllowance = Boolean(body.restoreAllowance);
    }
  } catch {
    // Ignore JSON parse errors
  }

  if (!reason || typeof reason !== "string" || !reason.trim()) {
    return NextResponse.json(
      { error: "A non-empty revocation reason is required for platform auditing." },
      { status: 400 }
    );
  }

  if (!courseId && !enrollmentId) {
    return NextResponse.json(
      { error: "courseId or enrollmentId is required." },
      { status: 400 }
    );
  }

  const where: any = enrollmentId
    ? { id: enrollmentId, userId }
    : { userId_courseId: { userId, courseId: courseId! } };

  const existing = await prisma.enrollment.findUnique({
    where,
    include: { course: true },
  });

  if (!existing) {
    return NextResponse.json({ error: "Enrollment not found." }, { status: 404 });
  }

  const revocationNote = `Revoked by ${auth.user.name || "Administrator"}: ${reason || "Administrative revocation"}${
    restoreAllowance ? " (Allowance credit restored)" : ""
  }`;

  // Transaction-safe revocation and idempotent allowance restoration with row-level locking
  let updatedEnrollment: any = null;
  try {
    updatedEnrollment = await prisma.$transaction(async (tx) => {
      // Explicit pessimistic lock on User to prevent concurrent mutations
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;

      const freshEnrollment = await tx.enrollment.findUnique({
        where,
        include: { course: true },
      });

      if (!freshEnrollment) {
        throw new Error("ENROLLMENT_NOT_FOUND");
      }

      // Determine if this revocation actually changes consumesFreeSlot
      const alreadyRestored = freshEnrollment.status === "REVOKED" && freshEnrollment.consumesFreeSlot === false;
      const shouldRestore = restoreAllowance && !alreadyRestored && freshEnrollment.consumesFreeSlot === true;

      const newConsumesFreeSlot = shouldRestore ? false : freshEnrollment.consumesFreeSlot;

      const updated = await tx.enrollment.update({
        where: { id: freshEnrollment.id },
        data: {
          status: "REVOKED",
          consumesFreeSlot: newConsumesFreeSlot,
          notes: freshEnrollment.notes ? `${freshEnrollment.notes} | ${revocationNote}` : revocationNote,
        },
      });

      return updated;
    });
  } catch (txErr: any) {
    if (txErr.message === "ENROLLMENT_NOT_FOUND") {
      return NextResponse.json({ error: "Enrollment not found." }, { status: 404 });
    }
    throw txErr;
  }

  // Reconcile user membership quota and allowance
  await syncUserMembership(userId);

  await createAuditLog({
    action: "ADMIN_REVOKE_COURSE",
    userId,
    adminId: auth.user.id,
    courseId: existing.courseId,
    metadata: {
      enrollmentId: existing.id,
      courseTitle: existing.course?.title,
      reason: reason || "Administrative revocation",
      restoredAllowance: restoreAllowance,
    },
  });

  return NextResponse.json({
    success: true,
    message: `Course access revoked.${restoreAllowance ? " Allowance credit restored to student." : ""}`,
    enrollment: updatedEnrollment,
  });
}

/**
 * PATCH / PUT handler: Restore revoked enrollment back to ACTIVE
 */
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffCapability40("users.detail.courses.grant_manual");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id: userId } = await params;
  const body = await req.json().catch(() => ({}));
  const { enrollmentId, courseId, action = "RESTORE" } = body;

  if (action && action !== "RESTORE") {
    return NextResponse.json({ error: "Invalid action for restoration" }, { status: 400 });
  }

  if (!enrollmentId && !courseId) {
    return NextResponse.json({ error: "enrollmentId or courseId is required" }, { status: 400 });
  }

  const where: any = enrollmentId
    ? { id: enrollmentId, userId }
    : { userId_courseId: { userId, courseId } };

  try {
    const updated = await prisma.$transaction(async (tx) => {
      // Explicit pessimistic row-level lock on User
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;

      const fresh = await tx.enrollment.findUnique({ where, include: { course: true } });
      if (!fresh) {
        throw new Error("ENROLLMENT_NOT_FOUND");
      }

      // If already ACTIVE, idempotent return
      if (fresh.status === "ACTIVE") {
        return fresh;
      }

      const isAllowanceEnrollment = fresh.enrollmentType === "FREE_ALLOWANCE";
      let willConsumeCredit = fresh.consumesFreeSlot;

      // If it was an allowance enrollment whose credit was previously restored,
      // reinstating it must safely re-claim the allowance slot
      if (isAllowanceEnrollment && fresh.consumesFreeSlot === false) {
        const nowReinstatement = new Date();
        let activeSub = await tx.subscriptionPeriod.findFirst({
          where: {
            userId,
            status: "ACTIVE",
            startedAt: { lte: nowReinstatement },
            expiresAt: { gt: nowReinstatement },
          },
          orderBy: { startedAt: "desc" },
          include: { tier: true },
        });

        if (!activeSub) {
          activeSub = await tx.subscriptionPeriod.findFirst({
            where: {
              userId,
              status: "ACTIVE",
              expiresAt: { gt: nowReinstatement },
            },
            orderBy: { startedAt: "asc" },
            include: { tier: true },
          });
        }

        if (!activeSub) {
          throw new Error("NO_ACTIVE_MEMBERSHIP_FOR_REINSTATEMENT");
        }

        const isUnlimited = Boolean(activeSub.tier?.isUnlimited) || activeSub.totalAllowanceSnapshot >= 999;
        if (!isUnlimited) {
          const usedEnrollments = await tx.enrollment.findMany({
            where: {
              userId,
              status: { in: ["ACTIVE", "REVOKED"] },
              consumesFreeSlot: true,
              OR: [
                { subscriptionPeriodId: activeSub.id },
                { grantedAt: { gte: activeSub.startedAt, lte: activeSub.expiresAt } },
              ],
            },
            select: { allowanceCost: true },
          });

          const usedCount = usedEnrollments.reduce((sum, enr) => sum + (enr.allowanceCost || 1), 0);
          const totalAllowance = activeSub.totalAllowanceSnapshot || activeSub.tier?.courseAllowance || 3;
          const remaining = Math.max(0, totalAllowance - usedCount);
          const costToReclaim = fresh.allowanceCost || 1;

          if (remaining < costToReclaim) {
            throw new Error("INSUFFICIENT_ALLOWANCE_FOR_REINSTATEMENT");
          }
        }

        willConsumeCredit = true;
      }

      const restoredNote = `Restored by ${auth.user.name || "Administrator"} on ${new Date().toISOString()}`;
      return await tx.enrollment.update({
        where: { id: fresh.id },
        data: {
          status: "ACTIVE",
          consumesFreeSlot: willConsumeCredit,
          notes: fresh.notes ? `${fresh.notes} | ${restoredNote}` : restoredNote,
        },
      });
    });

    // Reconcile user membership quota and allowance
    await syncUserMembership(userId);

    await createAuditLog({
      action: "ADMIN_RESTORE_COURSE",
      userId,
      adminId: auth.user.id,
      courseId: updated.courseId,
      metadata: {
        enrollmentId: updated.id,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Course access restored successfully.",
      enrollment: updated,
    });
  } catch (err: any) {
    if (err.message === "ENROLLMENT_NOT_FOUND") {
      return NextResponse.json({ error: "Enrollment not found." }, { status: 404 });
    }
    if (err.message === "NO_ACTIVE_MEMBERSHIP_FOR_REINSTATEMENT") {
      return NextResponse.json(
        { error: "Cannot reinstate allowance course: student has no active membership subscription." },
        { status: 400 }
      );
    }
    if (err.message === "INSUFFICIENT_ALLOWANCE_FOR_REINSTATEMENT") {
      return NextResponse.json(
        { error: "Cannot reinstate allowance course: student has insufficient allowance credits remaining." },
        { status: 400 }
      );
    }
    throw err;
  }
}
