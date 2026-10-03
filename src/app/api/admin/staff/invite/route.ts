import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffPermission } from "@/lib/permissions/service";
import { generateInvitationToken } from "@/lib/permissions/invitations";
import { getInvitationUrl } from "@/lib/app-url";
import { sendStaffInvitationEmail } from "@/lib/email";
import { isSuperAdmin } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/staff/invite
 * Lists staff invitations separated into:
 * - Pending Invitations: strictly status PENDING, acceptedAt null, expiresAt > now
 * - Invitation History: ACCEPTED, EXPIRED, REVOKED, CANCELLED
 */
export async function GET(req: Request) {
  try {
    const auth = await requireStaffPermission("staff.view");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { searchParams } = new URL(req.url);
    const view = searchParams.get("view") || "ALL"; // "PENDING", "HISTORY", "ALL"
    const statusFilter = searchParams.get("status");
    const branchFilter = searchParams.get("branch");
    const roleFilter = searchParams.get("role");
    const now = new Date();

    // 1. Fetch pending invitations
    const pendingWhere: any = {
      status: "PENDING",
      acceptedAt: null,
      expiresAt: { gt: now },
    };
    if (branchFilter && branchFilter !== "ALL") pendingWhere.branchCode = branchFilter;
    if (roleFilter && roleFilter !== "ALL") pendingWhere.role = roleFilter;

    const pendingInvitations = await prisma.platformInvitation.findMany({
      where: pendingWhere,
      orderBy: { createdAt: "desc" },
      include: {
        inviter: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    // 2. Fetch invitation history
    const historyWhere: any = {
      OR: [
        { acceptedAt: { not: null } },
        { status: { in: ["ACCEPTED", "REVOKED", "CANCELLED"] } },
        { expiresAt: { lte: now } },
      ],
    };

    if (statusFilter && statusFilter !== "ALL") {
      if (statusFilter === "ACCEPTED") {
        historyWhere.OR = [{ status: "ACCEPTED" }, { acceptedAt: { not: null } }];
      } else if (statusFilter === "EXPIRED") {
        historyWhere.OR = [{ status: "EXPIRED" }, { AND: [{ expiresAt: { lte: now } }, { acceptedAt: null }] }];
      } else if (statusFilter === "REVOKED") {
        historyWhere.status = "REVOKED";
        delete historyWhere.OR;
      }
    }

    if (branchFilter && branchFilter !== "ALL") historyWhere.branchCode = branchFilter;
    if (roleFilter && roleFilter !== "ALL") historyWhere.role = roleFilter;

    const historyInvitations = await prisma.platformInvitation.findMany({
      where: historyWhere,
      orderBy: { createdAt: "desc" },
      include: {
        inviter: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    return NextResponse.json({
      success: true,
      pendingCount: pendingInvitations.length,
      pendingInvitations,
      historyInvitations,
      // Backward compatibility for existing callers
      invitations: view === "PENDING" ? pendingInvitations : view === "HISTORY" ? historyInvitations : pendingInvitations,
    });
  } catch (err: any) {
    console.error("[Get Invitations Error]:", err);
    return NextResponse.json({ error: "Failed to list invitations" }, { status: 500 });
  }
}

/**
 * POST /api/admin/staff/invite
 * Dispatches a single-use staff invitation.
 */
export async function POST(req: Request) {
  try {
    const auth = await requireStaffPermission("staff.invite");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json().catch(() => ({}));
    const { email, role, branchCode, primaryTeamCode, note } = body;

    if (!email || typeof email !== "string" || !email.includes("@")) {
      return NextResponse.json({ error: "A valid email address is required" }, { status: 400 });
    }

    const normalizedEmail = email.toLowerCase().trim();

    // Critical Requirement: SUPER_ADMIN cannot be invited
    if (role === "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Cannot invite a Super Admin. Only one Owner exists." },
        { status: 400 }
      );
    }

    // Branch and role validation
    const targetBranch = branchCode || "SUPPORT";
    if (!isSuperAdmin(auth.user.role)) {
      const inviterUser = await prisma.user.findUnique({
        where: { id: auth.user.id },
        include: { staffBranch: true },
      });

      if (inviterUser?.staffBranch && inviterUser.staffBranch.code !== targetBranch) {
        return NextResponse.json({
          error: `You are only authorized to invite staff into your own branch (${inviterUser.staffBranch.name}).`,
        }, { status: 403 });
      }
    }

    // Check if user already exists with an active staff role
    const existingStaff = await prisma.user.findFirst({
      where: {
        email: normalizedEmail,
        staffStatus: "ACTIVE",
        role: { not: "STUDENT" },
      },
    });

    if (existingStaff) {
      return NextResponse.json(
        { error: `An active staff member already exists with email ${normalizedEmail}.` },
        { status: 400 }
      );
    }

    // Expire any previous unaccepted invitations for this email
    await prisma.platformInvitation.updateMany({
      where: {
        email: normalizedEmail,
        status: "PENDING",
        acceptedAt: null,
      },
      data: {
        status: "REVOKED",
        revokedAt: new Date(),
        revokedByAdminId: auth.user.id,
      },
    });

    const { rawToken, tokenHash } = generateInvitationToken();
    const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000); // 48 hours

    const invitation = await prisma.platformInvitation.create({
      data: {
        email: normalizedEmail,
        role: role || "SUPPORT_AGENT",
        branchCode: targetBranch,
        primaryTeamCode: primaryTeamCode || null,
        note: note || null,
        tokenHash,
        expiresAt,
        status: "PENDING",
        invitedByAdminId: auth.user.id,
      },
    });

    const acceptUrl = getInvitationUrl(rawToken);

    await sendStaffInvitationEmail({
      email: normalizedEmail,
      inviterName: auth.user.name || "Edclipse Administrator",
      role: role || "SUPPORT_AGENT",
      acceptUrl,
    });

    await prisma.auditLog.create({
      data: {
        action: "STAFF_INVITED",
        adminId: auth.user.id,
        metadata: JSON.stringify({
          details: `Invited ${normalizedEmail} to ${targetBranch} branch as ${role}. Expires: ${expiresAt.toISOString()}.`,
          email: normalizedEmail,
          branch: targetBranch,
          role,
        }),
      },
    });

    return NextResponse.json({
      success: true,
      message: `Invitation successfully sent to ${normalizedEmail}.`,
      invitationId: invitation.id,
      expiresAt: expiresAt.toISOString(),
      acceptUrl, // For testing & easy preview in local dev
    });
  } catch (err: any) {
    console.error("[Invite Staff Error]:", err);
    return NextResponse.json({ error: "Failed to send staff invitation" }, { status: 500 });
  }
}

/**
 * DELETE /api/admin/staff/invite
 * Revokes a pending invitation without deleting historical record.
 */
export async function DELETE(req: Request) {
  try {
    const auth = await requireStaffPermission("staff.invite");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "Invitation ID is required" }, { status: 400 });
    }

    const invite = await prisma.platformInvitation.findUnique({
      where: { id },
    });

    if (!invite) {
      return NextResponse.json({ error: "Invitation not found" }, { status: 404 });
    }

    if (invite.acceptedAt) {
      return NextResponse.json({ error: "Cannot revoke an invitation that has already been accepted." }, { status: 400 });
    }

    await prisma.platformInvitation.update({
      where: { id },
      data: {
        status: "REVOKED",
        revokedAt: new Date(),
        revokedByAdminId: auth.user.id,
      },
    });

    await prisma.auditLog.create({
      data: {
        action: "STAFF_INVITE_REVOKED",
        adminId: auth.user.id,
        metadata: JSON.stringify({
          details: `Revoked pending staff invitation for ${invite.email} (${invite.role}).`,
          email: invite.email,
          role: invite.role,
        }),
      },
    });

    return NextResponse.json({
      success: true,
      message: "Invitation revoked successfully and archived to Invitation History.",
    });
  } catch (err: any) {
    console.error("[Revoke Invitation Error]:", err);
    return NextResponse.json({ error: "Failed to revoke invitation" }, { status: 500 });
  }
}
