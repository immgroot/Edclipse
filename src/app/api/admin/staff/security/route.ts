import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { assertCanManageStaff } from "@/lib/permissions/service";
import { requireStaffCapability40, requireStaffAnyCapability40 } from "@/lib/permissions/service-4-0";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const auth = await requireStaffCapability40("staff.security.view");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { searchParams } = new URL(req.url);
    const userId = searchParams.get("userId");

    const now = new Date();

    // Fetch staff users with security signals (strictly exclude normal students and non-staff accounts)
    const staffMembers = await prisma.user.findMany({
      where: {
        staffStatus: "ACTIVE",
        role: { not: "STUDENT" },
        OR: [
          { staffRoleId: { not: null } },
          { staffBranchId: { not: null } },
          {
            role: {
              in: [
                "SUPER_ADMIN",
                "ADMIN",
                "PLATFORM_ADMIN",
                "BILLING_ADMIN",
                "SUPPORT_AGENT",
                "PLATFORM_MANAGER",
                "CONTENT_MANAGER",
                "PLATFORM_MODERATOR",
                "BILLING_MANAGER",
                "PAYMENTS_SPECIALIST",
                "BILLING_SUPPORT",
                "SUPPORT_ADMIN",
                "SUPPORT_MANAGER",
                "SENIOR_SUPPORT_AGENT",
              ],
            },
          },
        ],
        ...(userId ? { id: userId } : {}),
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        mfaEnabled: true,
        lastLoginAt: true,
        staffBranch: { select: { code: true, name: true } },
        staffRole: { select: { code: true, name: true, hierarchyLevel: true } },
        sessions: {
          where: { expiresAt: { gt: now }, revokedAt: null },
          select: {
            id: true,
            ipAddress: true,
            userAgent: true,
            createdAt: true,
            expiresAt: true,
            lastSeenAt: true,
          },
          orderBy: { createdAt: "desc" },
        },
      },
      orderBy: [{ role: "asc" }, { email: "asc" }],
    });

    const metrics = {
      totalStaff: staffMembers.length,
      twoFactorCompliant: staffMembers.filter((s) => s.mfaEnabled).length,
      activeSessionsTotal: staffMembers.reduce((acc, s) => acc + s.sessions.length, 0),
    };

    return NextResponse.json({
      success: true,
      metrics,
      staff: staffMembers.map((s) => ({
        id: s.id,
        name: s.name,
        email: s.email,
        role: s.role,
        branch: s.staffBranch?.code || "PLATFORM",
        staffRole: s.staffRole?.name || s.role,
        twoFactorEnabled: Boolean(s.mfaEnabled),
        mfaEnabled: Boolean(s.mfaEnabled),
        lastLoginAt: s.lastLoginAt,
        activeSessionsCount: s.sessions.length,
        sessions: s.sessions,
      })),
    });
  } catch (err: any) {
    console.error("[Get Staff Security Error]:", err);
    return NextResponse.json({ error: "Failed to load staff security signals" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireStaffAnyCapability40(["users.detail.security.sessions_revoke", "staff.security.view"]);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json().catch(() => ({}));
    const { action, userId, sessionId } = body; // action: "REVOKE_SESSION" | "REVOKE_ALL_SESSIONS"

    if (!userId || !action) {
      return NextResponse.json({ error: "userId and action are required" }, { status: 400 });
    }

    const manageCheck = await assertCanManageStaff(auth.user.id, userId);
    if (!manageCheck.authorized) {
      return NextResponse.json({ error: manageCheck.error || "Cannot modify sessions for this staff member." }, { status: 403 });
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, name: true },
    });

    if (!targetUser) {
      return NextResponse.json({ error: "Target user not found" }, { status: 404 });
    }

    if (action === "REVOKE_SESSION") {
      if (!sessionId) {
        return NextResponse.json({ error: "sessionId is required" }, { status: 400 });
      }

      const updated = await prisma.userSession.updateMany({
        where: { id: sessionId, userId, revokedAt: null },
        data: {
          revokedAt: new Date(),
          revokeReason: "ADMIN_FORCE_LOGOUT",
        },
      });

      await prisma.auditLog.create({
        data: {
          action: "STAFF_SESSION_REVOKED",
          userId: targetUser.id,
          adminId: auth.user.id,
          metadata: JSON.stringify({
            targetUserId: userId,
            targetEmail: targetUser.email,
            sessionId,
          }),
        },
      });

      return NextResponse.json({
        success: true,
        message: "Active session revoked successfully.",
      });
    }

    if (action === "REVOKE_ALL_SESSIONS") {
      const updated = await prisma.userSession.updateMany({
        where: { userId, revokedAt: null },
        data: {
          revokedAt: new Date(),
          revokeReason: "ADMIN_FORCE_LOGOUT",
        },
      });

      // Revoke all active desktop devices for this user
      try {
        if ((prisma as any).desktopDevice?.updateMany) {
          await (prisma as any).desktopDevice.updateMany({
            where: { userId, status: "ACTIVE" },
            data: {
              status: "REVOKED",
              refreshTokenHash: null,
              revokedAt: new Date(),
              revokedReason: "ADMIN_FORCE_LOGOUT",
            },
          });
        }
      } catch {}

      // Increment user's sessionVersion to invalidate any active JWT cookies
      await prisma.user.update({
        where: { id: userId },
        data: { sessionVersion: { increment: 1 } },
      });

      await prisma.auditLog.create({
        data: {
          action: "STAFF_ALL_SESSIONS_REVOKED",
          userId: targetUser.id,
          adminId: auth.user.id,
          metadata: JSON.stringify({
            targetUserId: userId,
            targetEmail: targetUser.email,
            count: updated.count,
          }),
        },
      });

      return NextResponse.json({
        success: true,
        message: `All active sessions revoked for ${targetUser.email} (${updated.count} sessions).`,
      });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err: any) {
    console.error("[Manage Staff Security Error]:", err);
    return NextResponse.json({ error: "Failed to manage staff sessions" }, { status: 500 });
  }
}
