import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffCapability40, hasStaffCapability40 } from "@/lib/permissions/service-4-0";
import { requireAuthenticatedUser } from "@/lib/auth-server";
import { OWNER_ONLY_PERMISSIONS, BRANCH_CEILINGS } from "@/lib/permissions/registry";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { user, error } = await requireAuthenticatedUser();
    if (!user || error) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status"); // PENDING | APPROVED | DENIED
    const mineOnly = searchParams.get("mine") === "true";

    const canViewAll = await hasStaffCapability40(user.id, "staff.requests.view");
    const where: any = {};
    if (status) where.status = status;
    if (mineOnly || !canViewAll) {
      where.userId = user.id;
    }

    const requests = await prisma.permissionRequest.findMany({
      where,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            staffBranch: { select: { code: true, name: true } },
            staffRole: { select: { code: true, name: true } },
          },
        },
        reviewedBy: { select: { id: true, name: true, email: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    const now = new Date();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;

    return NextResponse.json({
      success: true,
      requests: requests.map((r) => {
        const isLogicallyExpired = r.status === "PENDING" && (now.getTime() - r.createdAt.getTime() > sevenDaysMs);
        return {
          id: r.id,
          userId: r.userId,
          userName: r.user.name || r.user.email,
          branch: r.user.staffBranch?.code || "PLATFORM",
          role: r.user.staffRole?.name || r.user.role,
          requestedPermission: r.permission,
          durationMinutes: r.durationMinutes,
          durationHours: Math.round(r.durationMinutes / 60),
          justification: r.reason,
          ticketRef: r.contextRef,
          status: isLogicallyExpired ? "EXPIRED" : r.status,
          reviewedBy: r.reviewedBy ? r.reviewedBy.name || r.reviewedBy.email : null,
          reviewedAt: r.reviewedAt,
          reviewNote: r.decisionReason,
          createdAt: r.createdAt,
        };
      }),
    });
  } catch (err: any) {
    console.error("[Get Requests Error]:", err);
    return NextResponse.json({ error: "Failed to load permission requests" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireStaffCapability40("staff.requests.submit");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const user = auth.user;

    const body = await req.json().catch(() => ({}));
    const { requestedPermission, durationHours, justification, ticketRef } = body;

    if (!requestedPermission || !justification) {
      return NextResponse.json(
        { error: "requestedPermission and justification are required" },
        { status: 400 }
      );
    }

    if (OWNER_ONLY_PERMISSIONS.includes(requestedPermission)) {
      return NextResponse.json(
        { error: "Owner-only permissions cannot be requested." },
        { status: 403 }
      );
    }

    const hours = Number(durationHours) || 8;
    if (hours < 1 || hours > 72) {
      return NextResponse.json(
        { error: "Requested duration must be between 1 and 72 hours." },
        { status: 400 }
      );
    }

    const fullUser = await prisma.user.findUnique({
      where: { id: user.id },
      include: { staffBranch: true },
    });

    if (!fullUser || fullUser.staffStatus !== "ACTIVE") {
      return NextResponse.json(
        { error: "Only active staff members can submit access requests." },
        { status: 403 }
      );
    }

    // Branch ceiling validation: cannot request what the branch ceiling forbids
    const branchCode = fullUser.staffBranch?.code || "PLATFORM";
    let ceilingAllowed = false;
    if (fullUser.staffBranch?.ceilingJson) {
      try {
        const parsed = JSON.parse(fullUser.staffBranch.ceilingJson);
        if (Array.isArray(parsed)) ceilingAllowed = parsed.includes(requestedPermission);
      } catch {
        ceilingAllowed = (BRANCH_CEILINGS[branchCode] || []).includes(requestedPermission);
      }
    } else {
      ceilingAllowed = (BRANCH_CEILINGS[branchCode] || []).includes(requestedPermission);
    }

    if (!ceilingAllowed) {
      return NextResponse.json(
        {
          error: `Permission "${requestedPermission}" exceeds your branch ceiling (${branchCode}) and cannot be granted.`,
        },
        { status: 400 }
      );
    }

    const newRequest = await prisma.permissionRequest.create({
      data: {
        userId: user.id,
        permission: requestedPermission,
        durationMinutes: hours * 60,
        reason: justification.trim(),
        contextRef: ticketRef ? ticketRef.trim() : null,
        status: "PENDING",
      },
    });

    await prisma.auditLog.create({
      data: {
        action: "PERMISSION_REQUEST_SUBMITTED",
        userId: user.id,
        metadata: JSON.stringify({
          requestId: newRequest.id,
          requestedPermission,
          durationHours: hours,
          justification: justification.trim(),
          ticketRef: ticketRef || null,
        }),
      },
    });

    // Notify staff with approvals.decide or Super Admin
    try {
      const deciders = await prisma.user.findMany({
        where: {
          staffStatus: "ACTIVE",
          OR: [
            { role: "SUPER_ADMIN" },
            { role: "PLATFORM_ADMIN" },
            { staffOverrides: { some: { permission: "approvals.decide", effect: "ALLOW" } } },
          ],
        },
        select: { id: true },
      });
      for (const d of deciders) {
        if (d.id !== user.id) {
          await prisma.notification.create({
            data: {
              userId: d.id,
              title: "New Permission Request",
              message: `${user.name || user.email} requested permission: "${requestedPermission}" (${hours}h)`,
              link: "/admin/platform-team?tab=requests",
              type: "SYSTEM",
            },
          });
        }
      }
    } catch (notifErr) {
      console.error("[Notification Error] Failed to notify deciders:", notifErr);
    }

    return NextResponse.json({
      success: true,
      message: "Permission request submitted for supervisor approval.",
      request: newRequest,
    });
  } catch (err: any) {
    console.error("[Submit Request Error]:", err);
    return NextResponse.json({ error: "Failed to submit request" }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const { requestId, action, reviewNote } = body; // action: "APPROVE" | "REJECT"

    if (!requestId || !action || !["APPROVE", "REJECT"].includes(action)) {
      return NextResponse.json({ error: "requestId and valid action (APPROVE/REJECT) are required" }, { status: 400 });
    }

    const requiredCap = action === "APPROVE" ? "staff.requests.approve" : "staff.requests.reject";
    const auth = await requireStaffCapability40(requiredCap);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const request = await prisma.permissionRequest.findUnique({
      where: { id: requestId },
      include: {
        user: {
          include: { staffBranch: true, staffRole: true },
        },
      },
    });

    if (!request) {
      return NextResponse.json({ error: "Request not found" }, { status: 404 });
    }

    if (request.status !== "PENDING") {
      return NextResponse.json({ error: `Request has already been ${request.status.toLowerCase()}` }, { status: 400 });
    }

    // 4-EYES PRINCIPLE: Requester cannot approve their own request!
    if (request.userId === auth.user.id) {
      return NextResponse.json(
        { error: "Security Violation: You cannot approve your own permission request (Four-Eyes Principle)." },
        { status: 403 }
      );
    }

    const now = new Date();

    if (action === "REJECT") {
      const updated = await prisma.permissionRequest.update({
        where: { id: requestId },
        data: {
          status: "DENIED",
          reviewedById: auth.user.id,
          reviewedAt: now,
          decisionReason: reviewNote ? reviewNote.trim() : "Rejected by administrator.",
        },
      });

      await prisma.auditLog.create({
        data: {
          action: "PERMISSION_REQUEST_REJECTED",
          userId: auth.user.id,
          metadata: JSON.stringify({
            requestId,
            targetUserId: request.userId,
            requestedPermission: request.permission,
            note: reviewNote || null,
          }),
        },
      });

      try {
        await prisma.notification.create({
          data: {
            userId: request.userId,
            title: "Permission Request Denied",
            message: `Your request for ${request.permission} was denied: "${reviewNote || 'Denied by administrator.'}"`,
            link: "/admin/platform-team?tab=requests",
            type: "SYSTEM",
          },
        });
      } catch (notifErr) {
        console.error("[Notification Error] Failed to notify requester:", notifErr);
      }

      return NextResponse.json({
        success: true,
        message: "Permission request rejected.",
        request: updated,
      });
    }

    // Action: APPROVE
    // 1. Create TemporaryPermissionGrant
    const durationMinutes = request.durationMinutes || 120;
    const expiresAt = new Date(now.getTime() + durationMinutes * 60 * 1000);
    const grant = await prisma.temporaryPermissionGrant.create({
      data: {
        userId: request.userId,
        permission: request.permission,
        expiresAt,
        status: "ACTIVE",
        reason: `Approved request ${requestId}: ${request.reason}`,
        grantorId: auth.user.id,
      },
    });

    // 2. Mark request as APPROVED
    const updated = await prisma.permissionRequest.update({
      where: { id: requestId },
      data: {
        status: "APPROVED",
        reviewedById: auth.user.id,
        reviewedAt: now,
        decisionReason: reviewNote ? reviewNote.trim() : "Approved by supervisor.",
      },
    });

    await prisma.auditLog.create({
      data: {
        action: "PERMISSION_REQUEST_APPROVED",
        userId: auth.user.id,
        metadata: JSON.stringify({
          requestId,
          grantId: grant.id,
          targetUserId: request.userId,
          requestedPermission: request.permission,
          expiresAt: expiresAt.toISOString(),
          note: reviewNote || null,
        }),
      },
    });

    try {
      await prisma.notification.create({
        data: {
          userId: request.userId,
          title: "Permission Request Approved",
          message: `Your request for ${request.permission} was approved until ${expiresAt.toLocaleTimeString()}.`,
          link: "/admin/platform-team?tab=requests",
          type: "SYSTEM",
        },
      });
    } catch (notifErr) {
      console.error("[Notification Error] Failed to notify requester:", notifErr);
    }

    return NextResponse.json({
      success: true,
      message: `Permission request approved. Grant active until ${expiresAt.toLocaleTimeString()}.`,
      request: updated,
      grant,
    });
  } catch (err: any) {
    console.error("[Decide Request Error]:", err);
    return NextResponse.json({ error: "Failed to process permission request" }, { status: 500 });
  }
}

/**
 * DELETE /api/admin/staff/requests
 * Allows the requester to cancel their own PENDING request.
 */
export async function DELETE(req: Request) {
  try {
    const { user, error } = await requireAuthenticatedUser();
    if (!user || error) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const requestId = searchParams.get("requestId");

    if (!requestId) {
      return NextResponse.json({ error: "requestId is required" }, { status: 400 });
    }

    const request = await prisma.permissionRequest.findUnique({
      where: { id: requestId },
    });

    if (!request) {
      return NextResponse.json({ error: "Request not found" }, { status: 404 });
    }

    const canRejectOthers = await hasStaffCapability40(user.id, "staff.requests.reject");
    if (request.userId !== user.id && user.role !== "SUPER_ADMIN" && !canRejectOthers) {
      return NextResponse.json({ error: "You can only cancel your own pending requests." }, { status: 403 });
    }

    if (request.status !== "PENDING") {
      return NextResponse.json({ error: `Cannot cancel a request that is already ${request.status.toLowerCase()}.` }, { status: 400 });
    }

    const updated = await prisma.permissionRequest.update({
      where: { id: requestId },
      data: { status: "CANCELLED" },
    });

    await prisma.auditLog.create({
      data: {
        action: "PERMISSION_REQUEST_CANCELLED",
        userId: user.id,
        metadata: JSON.stringify({
          requestId,
          requestedPermission: request.permission,
        }),
      },
    });

    return NextResponse.json({
      success: true,
      message: "Permission request cancelled.",
      request: updated,
    });
  } catch (err: any) {
    console.error("[Cancel Request Error]:", err);
    return NextResponse.json({ error: "Failed to cancel permission request" }, { status: 500 });
  }
}

