import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffPermission } from "@/lib/permissions/service";
import { isSuperAdmin, PlatformStaffRole } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const auth = await requireStaffPermission("staff.view");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const staffMembers = await prisma.user.findMany({
      where: {
        role: {
          in: ["SUPER_ADMIN", "ADMIN", "PLATFORM_ADMIN", "BILLING_ADMIN", "SUPPORT_AGENT"],
        },
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        superAdminClaimedAt: true,
        lastLoginAt: true,
        createdAt: true,
        staffOverrides: {
          select: {
            id: true,
            permission: true,
            effect: true,
            reason: true,
          },
        },
        _count: {
          select: {
            assignedSupportTickets: true,
          },
        },
      },
      orderBy: [{ superAdminClaimedAt: "desc" }, { createdAt: "asc" }],
    });

    return NextResponse.json({
      success: true,
      staff: staffMembers,
      currentUserId: auth.user.id,
      isSuperAdmin: isSuperAdmin(auth.user.role),
    });
  } catch (err: any) {
    console.error("[Get Staff Error]:", err);
    return NextResponse.json({ error: "Failed to list staff members" }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const auth = await requireStaffPermission("staff.edit_permissions");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json().catch(() => ({}));
    const { userId, role, status } = body;

    if (!userId) {
      return NextResponse.json({ error: "User ID is required" }, { status: 400 });
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!targetUser) {
      return NextResponse.json({ error: "Staff member not found" }, { status: 404 });
    }

    // Protection 1: Super Admin cannot be altered, suspended, or demoted
    if (targetUser.role === "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "The Super Admin account cannot be modified, suspended, or demoted." },
        { status: 403 }
      );
    }

    // Protection 2: Nobody can be promoted to SUPER_ADMIN
    if (role === "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Cannot assign SUPER_ADMIN role. Exactly one Super Admin exists." },
        { status: 403 }
      );
    }

    const dataToUpdate: any = {};
    if (role) {
      const allowedRoles = ["PLATFORM_ADMIN", "BILLING_ADMIN", "SUPPORT_AGENT"];
      if (!allowedRoles.includes(role)) {
        return NextResponse.json({ error: "Invalid staff role specified" }, { status: 400 });
      }
      dataToUpdate.role = role;
    }

    if (status) {
      const allowedStatuses = ["ACTIVE", "SUSPENDED"];
      if (!allowedStatuses.includes(status)) {
        return NextResponse.json({ error: "Invalid status specified" }, { status: 400 });
      }
      dataToUpdate.status = status;
    }

    // If demoting or changing role/status, invalidate their existing sessions
    dataToUpdate.sessionVersion = { increment: 1 };

    const updated = await prisma.user.update({
      where: { id: userId },
      data: dataToUpdate,
    });

    await prisma.auditLog.create({
      data: {
        action: "STAFF_UPDATED",
        userId: auth.user.id,
        metadata: JSON.stringify({
          targetUserId: userId,
          targetEmail: targetUser.email,
          changes: dataToUpdate,
          updatedBy: auth.user.email,
        }),
      },
    });

    return NextResponse.json({
      success: true,
      message: "Staff member updated successfully",
      staff: {
        id: updated.id,
        role: updated.role,
        status: updated.status,
      },
    });
  } catch (err: any) {
    console.error("[Update Staff Error]:", err);
    return NextResponse.json({ error: "Failed to update staff member" }, { status: 500 });
  }
}
