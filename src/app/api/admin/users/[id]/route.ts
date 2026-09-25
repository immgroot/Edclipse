import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  requireAdmin,
  createAuditLog,
  hashPassword,
  checkMembershipActive,
  getUserCourseEntitlements,
} from "@/lib/auth-server";
import {
  sendAccountApprovedEmail,
  sendAccountRejectedEmail,
  sendAccountSuspendedEmail,
} from "@/lib/email";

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
      accountActions: {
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

  // Get authoritative computed entitlements with progress
  const entitlements = await getUserCourseEntitlements(targetUser.id, {
    includeAllCoursesForAdmin: true,
  });

  const entitlementMap = new Map<string, (typeof entitlements)[0]>();
  for (const ent of entitlements) {
    entitlementMap.set(ent.courseId, ent);
  }

  // Enrich enrollments with authoritative progress and computed status
  const enrichedEnrollments = targetUser.enrollments.map((enr) => {
    const ent = entitlementMap.get(enr.courseId);
    return {
      ...enr,
      progressPercentage: ent ? ent.progressPercentage : 0,
      completedLectures: ent ? ent.completedLectures : 0,
      totalLectures: ent ? ent.totalLectures : 0,
      authoritativeAccessStatus: ent ? ent.accessStatus : enr.status,
    };
  });

  const freeUsed = enrichedEnrollments.filter(
    (e) => e.consumesFreeSlot && e.status === "ACTIVE"
  ).length;

  const membership = checkMembershipActive(targetUser);

  return NextResponse.json({
    user: {
      ...targetUser,
      enrollments: enrichedEnrollments,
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
    reason,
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

  // 1. Status Update (APPROVE, REJECT, SUSPEND, REACTIVATE)
  if (status && ["PENDING", "ACTIVE", "SUSPENDED", "REJECTED"].includes(status)) {
    updateData.status = status;
    actionsTaken.push(`STATUS_${status}`);

    const now = new Date();

    if (status === "ACTIVE") {
      // Re-approving or newly approving
      if (user.status === "REJECTED" || user.status === "PENDING") {
        const isExpired =
          !user.membershipExpiresAt || new Date(user.membershipExpiresAt) <= now;
        if (isExpired || !user.membershipStartedAt) {
          updateData.membershipStartedAt = now;
          updateData.membershipExpiresAt = new Date(
            now.getTime() + 45 * 24 * 60 * 60 * 1000
          );
        }
        // Clear rejection fields
        updateData.rejectionReason = null;
        updateData.rejectedAt = null;
        updateData.rejectedByAdminId = null;

        await prisma.accountAction.create({
          data: {
            userId: id,
            action: "APPROVED",
            reason: reason || (user.status === "REJECTED" ? "Account re-approved" : "Account approved"),
            performedByAdminId: admin.id,
          },
        });

        // Send approval notification email
        if (user.email) {
          const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
          await sendAccountApprovedEmail({
            email: user.email,
            name: user.name || "Student",
            loginUrl: `${appUrl}/login`,
          });
        }
      } else if (user.status === "SUSPENDED") {
        // Unsuspending
        updateData.suspensionReason = null;
        updateData.suspendedAt = null;
        updateData.suspendedByAdminId = null;

        await prisma.accountAction.create({
          data: {
            userId: id,
            action: "UNSUSPENDED",
            reason: reason || "Account suspension lifted",
            performedByAdminId: admin.id,
          },
        });
      }
    } else if (status === "REJECTED") {
      const rejReason = reason?.trim() || "Application did not meet admission requirements";
      updateData.rejectionReason = rejReason;
      updateData.rejectedAt = now;
      updateData.rejectedByAdminId = admin.id;
      updateData.sessionVersion = { increment: 1 }; // Force logout

      await prisma.accountAction.create({
        data: {
          userId: id,
          action: "REJECTED",
          reason: rejReason,
          performedByAdminId: admin.id,
        },
      });

      if (user.email) {
        await sendAccountRejectedEmail({
          email: user.email,
          name: user.name || "Applicant",
          reason: rejReason,
        });
      }
    } else if (status === "SUSPENDED") {
      const suspReason = reason?.trim() || "Account temporarily suspended by administrator";
      updateData.suspensionReason = suspReason;
      updateData.suspendedAt = now;
      updateData.suspendedByAdminId = admin.id;
      updateData.sessionVersion = { increment: 1 }; // Force logout

      await prisma.accountAction.create({
        data: {
          userId: id,
          action: "SUSPENDED",
          reason: suspReason,
          performedByAdminId: admin.id,
        },
      });

      if (user.email) {
        await sendAccountSuspendedEmail({
          email: user.email,
          name: user.name || "Student",
          reason: suspReason,
        });
      }
    }
  }

  // 2. Force Logout (invalidates active session by incrementing sessionVersion)
  if (forceLogout) {
    updateData.sessionVersion = { increment: 1 };
    actionsTaken.push("FORCE_LOGOUT");

    await prisma.accountAction.create({
      data: {
        userId: id,
        action: "FORCE_LOGOUT",
        reason: reason || "Administrator forced session termination",
        performedByAdminId: admin.id,
      },
    });
  }

  // 3. Free course allowance overrides
  if (typeof freeCourseAllowance === "number") {
    updateData.freeCourseAllowance = Math.max(0, freeCourseAllowance);
    actionsTaken.push(`SET_ALLOWANCE_${freeCourseAllowance}`);

    await prisma.accountAction.create({
      data: {
        userId: id,
        action: "ALLOWANCE_UPDATED",
        reason: `Allowance changed to ${freeCourseAllowance}`,
        performedByAdminId: admin.id,
      },
    });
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

    await prisma.accountAction.create({
      data: {
        userId: id,
        action: "PASSWORD_RESET",
        reason: "Administrator initiated password reset",
        performedByAdminId: admin.id,
      },
    });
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
      metadata: { ...body, reason },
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
