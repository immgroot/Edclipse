import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { assertCanManageStaff } from "@/lib/permissions/service";
import { requireStaffCapability40, requireStaffAnyCapability40 } from "@/lib/permissions/service-4-0";
import { OWNER_ONLY_PERMISSIONS, BRANCH_CEILINGS } from "@/lib/permissions/registry";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const auth = await requireStaffAnyCapability40(["staff.designer.view", "staff.requests.view"]);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { searchParams } = new URL(req.url);
    const userId = searchParams.get("userId");
    const status = searchParams.get("status"); // ACTIVE | EXPIRED | REVOKED

    const now = new Date();
    const where: any = {};
    if (userId) where.userId = userId;

    if (status === "ACTIVE") {
      where.status = "ACTIVE";
      where.expiresAt = { gt: now };
    } else if (status === "EXPIRED") {
      where.OR = [
        { status: "EXPIRED" },
        { status: "ACTIVE", expiresAt: { lte: now } },
      ];
    } else if (status === "REVOKED") {
      where.status = "REVOKED";
    }

    const grants = await prisma.temporaryPermissionGrant.findMany({
      where,
      include: {
        user: { select: { id: true, name: true, email: true, role: true } },
        grantor: { select: { id: true, name: true, email: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    return NextResponse.json({
      success: true,
      grants: grants.map((g) => ({
        id: g.id,
        userId: g.userId,
        userName: g.user.name || g.user.email,
        permission: g.permission,
        expiresAt: g.expiresAt,
        isExpired: g.expiresAt <= now,
        status: g.status === "ACTIVE" && g.expiresAt <= now ? "EXPIRED" : g.status,
        reason: g.reason,
        grantedBy: g.grantor.name || g.grantor.email,
        grantedAt: g.createdAt,
        revokedAt: g.revokedAt,
      })),
    });
  } catch (err: any) {
    console.error("[Get Temporary Grants Error]:", err);
    return NextResponse.json({ error: "Failed to load temporary grants" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireStaffCapability40("staff.designer.overrides.edit");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json().catch(() => ({}));
    const { userId, permission, durationHours, reason, ticketRef } = body;

    if (!userId || !permission || !durationHours || !reason) {
      return NextResponse.json(
        { error: "userId, permission, durationHours, and reason are required" },
        { status: 400 }
      );
    }

    if (OWNER_ONLY_PERMISSIONS.includes(permission)) {
      return NextResponse.json(
        { error: "Owner-only capabilities cannot be granted temporarily." },
        { status: 403 }
      );
    }

    const numHours = Number(durationHours);
    if (isNaN(numHours) || numHours <= 0 || numHours > 72) {
      return NextResponse.json(
        { error: "Duration must be between 1 and 72 hours." },
        { status: 400 }
      );
    }

    const manageCheck = await assertCanManageStaff(auth.user.id, userId);
    if (!manageCheck.authorized) {
      return NextResponse.json({ error: manageCheck.error || "Cannot manage target staff member." }, { status: 403 });
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: userId },
      include: { staffBranch: true, staffRole: true },
    });

    if (!targetUser) {
      return NextResponse.json({ error: "Target staff user not found" }, { status: 404 });
    }

    // Branch ceiling validation: Temporary grants CANNOT violate branch ceiling!
    let branchCode = targetUser.staffBranch?.code;
    if (!branchCode) {
      const r = targetUser.staffRole?.code || targetUser.role;
      if (r.startsWith("PLATFORM")) branchCode = "PLATFORM";
      else if (r.startsWith("BILLING") || r === "PAYMENTS_SPECIALIST") branchCode = "BILLING";
      else if (r.startsWith("SUPPORT") || r === "SENIOR_SUPPORT_AGENT") branchCode = "SUPPORT";
      else branchCode = "PLATFORM";
    }

    let ceilingAllowed = false;
    if (targetUser.staffBranch?.ceilingJson) {
      try {
        const parsed = JSON.parse(targetUser.staffBranch.ceilingJson);
        if (Array.isArray(parsed)) ceilingAllowed = parsed.includes(permission);
      } catch {
        ceilingAllowed = (BRANCH_CEILINGS[branchCode] || []).includes(permission);
      }
    } else {
      ceilingAllowed = (BRANCH_CEILINGS[branchCode] || []).includes(permission);
    }

    if (!ceilingAllowed) {
      return NextResponse.json(
        {
          error: `Permission "${permission}" cannot be granted because it exceeds the ${branchCode} branch ceiling.`,
        },
        { status: 400 }
      );
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + numHours * 60 * 60 * 1000);

    const fullReason = ticketRef ? `[${ticketRef}] ${reason.trim()}` : reason.trim();

    const grant = await prisma.temporaryPermissionGrant.create({
      data: {
        userId,
        permission,
        expiresAt,
        status: "ACTIVE",
        reason: fullReason,
        grantorId: auth.user.id,
      },
    });

    await prisma.auditLog.create({
      data: {
        action: "TEMPORARY_PERMISSION_GRANTED",
        userId: auth.user.id,
        metadata: JSON.stringify({
          grantId: grant.id,
          targetUserId: userId,
          targetEmail: targetUser.email,
          permission,
          durationHours: numHours,
          expiresAt: expiresAt.toISOString(),
          reason: fullReason,
        }),
      },
    });

    try {
      await prisma.notification.create({
        data: {
          userId,
          title: "Temporary Permission Granted",
          message: `You were granted temporary capability "${permission}" for ${numHours} hours until ${expiresAt.toLocaleTimeString()}. Reason: ${fullReason.slice(0, 80)}`,
          link: "/admin/platform-team",
          type: "SYSTEM",
        },
      });
    } catch (notifErr) {
      console.error("[Notification Error] Failed to notify target user:", notifErr);
    }

    return NextResponse.json({
      success: true,
      message: `Temporary permission granted for ${numHours} hours.`,
      grant,
    });
  } catch (err: any) {
    console.error("[Create Temporary Grant Error]:", err);
    return NextResponse.json({ error: "Failed to grant temporary permission" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const auth = await requireStaffCapability40("staff.designer.overrides.clear");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { searchParams } = new URL(req.url);
    const grantId = searchParams.get("grantId");
    const reason = searchParams.get("reason") || "Revoked early by administrator.";

    if (!grantId) {
      return NextResponse.json({ error: "grantId is required" }, { status: 400 });
    }

    const grant = await prisma.temporaryPermissionGrant.findUnique({
      where: { id: grantId },
      include: { user: true },
    });

    if (!grant) {
      return NextResponse.json({ error: "Temporary grant not found" }, { status: 404 });
    }

    const manageCheck = await assertCanManageStaff(auth.user.id, grant.userId);
    if (!manageCheck.authorized) {
      return NextResponse.json({ error: manageCheck.error || "Cannot modify this grant." }, { status: 403 });
    }

    const updated = await prisma.temporaryPermissionGrant.update({
      where: { id: grantId },
      data: {
        status: "REVOKED",
        revokedAt: new Date(),
        revokedById: auth.user.id,
      },
    });

    await prisma.auditLog.create({
      data: {
        action: "TEMPORARY_PERMISSION_REVOKED",
        userId: auth.user.id,
        metadata: JSON.stringify({
          grantId,
          targetUserId: grant.userId,
          targetEmail: grant.user.email,
          permission: grant.permission,
          reason,
        }),
      },
    });

    try {
      await prisma.notification.create({
        data: {
          userId: grant.userId,
          title: "Temporary Permission Revoked",
          message: `Your temporary capability "${grant.permission}" has been revoked by an administrator. Reason: ${reason.slice(0, 80)}`,
          link: "/admin/platform-team",
          type: "SYSTEM",
        },
      });
    } catch (notifErr) {
      console.error("[Notification Error] Failed to notify target user of revocation:", notifErr);
    }

    return NextResponse.json({
      success: true,
      message: "Temporary permission revoked successfully.",
      grant: updated,
    });
  } catch (err: any) {
    console.error("[Revoke Temporary Grant Error]:", err);
    return NextResponse.json({ error: "Failed to revoke temporary grant" }, { status: 500 });
  }
}

/**
 * PATCH /api/admin/staff/temporary
 * Extends an active temporary permission grant without creating a duplicate record.
 */
export async function PATCH(req: Request) {
  try {
    const auth = await requireStaffCapability40("staff.designer.overrides.edit");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json().catch(() => ({}));
    const { grantId, additionalHours, reason } = body;

    if (!grantId || !additionalHours) {
      return NextResponse.json(
        { error: "grantId and additionalHours are required" },
        { status: 400 }
      );
    }

    const grant = await prisma.temporaryPermissionGrant.findUnique({
      where: { id: grantId },
      include: { user: true },
    });

    if (!grant) {
      return NextResponse.json({ error: "Temporary grant not found" }, { status: 404 });
    }

    if (grant.status === "REVOKED") {
      return NextResponse.json({ error: "Cannot extend an already revoked grant." }, { status: 400 });
    }

    const manageCheck = await assertCanManageStaff(auth.user.id, grant.userId);
    if (!manageCheck.authorized) {
      return NextResponse.json({ error: manageCheck.error || "Cannot modify this grant." }, { status: 403 });
    }

    const addHours = Number(additionalHours);
    if (isNaN(addHours) || addHours <= 0 || addHours > 72) {
      return NextResponse.json(
        { error: "Extension duration must be between 1 and 72 hours." },
        { status: 400 }
      );
    }

    const now = new Date();
    // Base extension from current expiry or now (whichever is later)
    const baseTime = grant.expiresAt > now ? grant.expiresAt : now;
    const newExpiresAt = new Date(baseTime.getTime() + addHours * 60 * 60 * 1000);

    const oldExpiresAtIso = grant.expiresAt.toISOString();

    const updated = await prisma.temporaryPermissionGrant.update({
      where: { id: grantId },
      data: {
        expiresAt: newExpiresAt,
        status: "ACTIVE",
        reason: reason ? `${grant.reason} [Extended: ${reason.trim()}]` : grant.reason,
      },
    });

    await prisma.auditLog.create({
      data: {
        action: "TEMPORARY_PERMISSION_EXTENDED",
        userId: auth.user.id,
        metadata: JSON.stringify({
          grantId,
          targetUserId: grant.userId,
          targetEmail: grant.user.email,
          permission: grant.permission,
          additionalHours: addHours,
          oldExpiresAt: oldExpiresAtIso,
          newExpiresAt: newExpiresAt.toISOString(),
          reason: reason || "Extension granted by supervisor.",
        }),
      },
    });

    try {
      await prisma.notification.create({
        data: {
          userId: grant.userId,
          title: "Temporary Permission Extended",
          message: `Your temporary capability "${grant.permission}" was extended by ${addHours} hours until ${newExpiresAt.toLocaleTimeString()}.`,
          link: "/admin/platform-team",
          type: "SYSTEM",
        },
      });
    } catch (notifErr) {
      console.error("[Notification Error] Failed to notify target user of extension:", notifErr);
    }

    return NextResponse.json({
      success: true,
      message: `Grant extended by ${addHours} hours. Now expires at ${newExpiresAt.toLocaleTimeString()}.`,
      grant: updated,
    });
  } catch (err: any) {
    console.error("[Extend Temporary Grant Error]:", err);
    return NextResponse.json({ error: "Failed to extend temporary grant" }, { status: 500 });
  }
}

