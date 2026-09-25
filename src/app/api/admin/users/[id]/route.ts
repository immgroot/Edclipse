import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAdmin, createAuditLog, hashPassword, checkMembershipActive } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user: admin, error } = await requireAdmin();
  if (error || !admin) {
    return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
  }

  const { id } = await params;

  const targetUser = await prisma.user.findUnique({
    where: { id },
    include: {
      enrollments: {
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
      },
      payments: {
        orderBy: { createdAt: "desc" },
      },
      _count: {
        select: {
          progress: true,
          notes: true,
          bookmarks: true,
        },
      },
    },
  });

  if (!targetUser) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const freeUsed = targetUser.enrollments.filter(
    (e) => e.consumesFreeSlot && e.status === "ACTIVE"
  ).length;

  const membership = checkMembershipActive(targetUser);

  return NextResponse.json({
    user: {
      ...targetUser,
      freeCoursesUsed: freeUsed,
      freeCoursesRemaining: targetUser.isUnlimitedFreeCourses
        ? Infinity
        : Math.max(0, targetUser.freeCourseAllowance - freeUsed),
      membership,
      membershipDetails: membership,
    },
  });
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user: admin, error } = await requireAdmin();
  if (error || !admin) {
    return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
  }

  const { id } = await params;
  const body = await req.json();
  const {
    status,
    forceLogout,
    freeCourseAllowance,
    isUnlimitedFreeCourses,
    mustChangePassword,
    resetPassword,
  } = body;

  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const updateData: any = {};
  const actionsTaken: string[] = [];

  // 1. Status Update (e.g. APPROVE, REJECT, SUSPEND, REACTIVATE)
  if (status && ["PENDING", "ACTIVE", "SUSPENDED", "REJECTED"].includes(status)) {
    updateData.status = status;
    actionsTaken.push(`STATUS_${status}`);

    // If approving a PENDING user for the first time, initialize membership if not set
    if (status === "ACTIVE" && user.status === "PENDING" && !user.membershipStartedAt) {
      const now = new Date();
      updateData.membershipStartedAt = now;
      updateData.membershipExpiresAt = new Date(now.getTime() + 45 * 24 * 60 * 60 * 1000);
    }
  }

  // 2. Force Logout (invalidates active session by incrementing sessionVersion)
  if (forceLogout) {
    updateData.sessionVersion = { increment: 1 };
    actionsTaken.push("FORCE_LOGOUT");
  }

  // 3. Free course allowance overrides
  if (typeof freeCourseAllowance === "number") {
    updateData.freeCourseAllowance = Math.max(0, freeCourseAllowance);
    actionsTaken.push(`SET_ALLOWANCE_${freeCourseAllowance}`);
  }

  if (typeof isUnlimitedFreeCourses === "boolean") {
    updateData.isUnlimitedFreeCourses = isUnlimitedFreeCourses;
    actionsTaken.push(`UNLIMITED_FREE_COURSES_${isUnlimitedFreeCourses}`);
  }

  if (typeof mustChangePassword === "boolean") {
    updateData.mustChangePassword = mustChangePassword;
  }

  // 4. Admin Reset Password
  if (resetPassword && typeof resetPassword === "string" && resetPassword.length >= 6) {
    updateData.passwordHash = await hashPassword(resetPassword);
    updateData.sessionVersion = { increment: 1 }; // Log them out of old sessions
    actionsTaken.push("RESET_PASSWORD");
  }

  const updatedUser = await prisma.user.update({
    where: { id },
    data: updateData,
  });

  // Record audit trail
  for (const action of actionsTaken) {
    await createAuditLog({
      action,
      userId: id,
      adminId: admin.id,
      metadata: body,
    });
  }

  const membership = checkMembershipActive(updatedUser);

  return NextResponse.json({
    success: true,
    user: {
      ...updatedUser,
      membership,
      membershipDetails: membership,
    },
  });
}
