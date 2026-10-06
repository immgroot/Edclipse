import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isTruePlatformOwner } from "@/lib/permissions/service";
import { requireStaffCapability40, requireStaffAnyCapability40 } from "@/lib/permissions/service-4-0";
import { generateInvitationToken } from "@/lib/permissions/invitations";
import { getInvitationUrl } from "@/lib/app-url";
import { sendStaffInvitationEmail } from "@/lib/email";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/staff/invite
 * Lists staff invitations separated into:
 * - Pending Invitations: strictly status PENDING, acceptedAt null, expiresAt > now
 * - Invitation History: ACCEPTED, EXPIRED, REVOKED, CANCELLED
 */
export async function GET(req: Request) {
  try {
    const auth = await requireStaffAnyCapability40(["staff.roster.view", "staff.roster.invite"]);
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
    const showArchived = searchParams.get("showArchived") === "true";
    const historyWhere: any = {
      OR: [
        { acceptedAt: { not: null } },
        { status: { in: ["ACCEPTED", "REVOKED", "CANCELLED", "ARCHIVED"] } },
        { expiresAt: { lte: now } },
      ],
      ...(showArchived ? {} : { status: { not: "ARCHIVED" } }),
    };

    if (statusFilter && statusFilter !== "ALL") {
      if (statusFilter === "ACCEPTED") {
        historyWhere.OR = [{ status: "ACCEPTED" }, { acceptedAt: { not: null } }];
      } else if (statusFilter === "EXPIRED") {
        historyWhere.OR = [{ status: "EXPIRED" }, { AND: [{ expiresAt: { lte: now } }, { acceptedAt: null }] }];
      } else if (statusFilter === "REVOKED") {
        historyWhere.status = "REVOKED";
        delete historyWhere.OR;
      } else if (statusFilter === "ARCHIVED") {
        historyWhere.status = "ARCHIVED";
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

    // Enrich history with former staff detection (Part 13)
    const inviteeEmails = Array.from(new Set(historyInvitations.map((i) => i.email)));
    const existingUsers = await prisma.user.findMany({
      where: { email: { in: inviteeEmails } },
      select: { email: true, staffStatus: true, role: true },
    });
    const userStatusMap = new Map(
      existingUsers
        .filter((u): u is typeof u & { email: string } => Boolean(u.email))
        .map((u) => [u.email.toLowerCase(), u])
    );

    const enrichedHistory = historyInvitations.map((inv) => {
      const u = userStatusMap.get(inv.email.toLowerCase());
      const isFormerStaff = Boolean(
        inv.status === "ACCEPTED" &&
        u &&
        (u.staffStatus === "REMOVED" || u.role === "STUDENT")
      );
      return {
        ...inv,
        isFormerStaff,
      };
    });

    return NextResponse.json({
      success: true,
      pendingCount: pendingInvitations.length,
      pendingInvitations,
      historyInvitations: enrichedHistory,
      // Backward compatibility for existing callers
      invitations: view === "PENDING" ? pendingInvitations : view === "HISTORY" ? enrichedHistory : pendingInvitations,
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
    const auth = await requireStaffCapability40("staff.roster.invite");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json().catch(() => ({}));
    const { email, role, branchCode, primaryTeamCode, note } = body;

    if (!email || typeof email !== "string" || !email.includes("@")) {
      return NextResponse.json({ error: "A valid email address is required" }, { status: 400 });
    }

    const normalizedEmail = email.toLowerCase().trim();

    // Critical Requirement: SUPER_ADMIN, FOUNDER, or ADMIN cannot be invited
    if (role === "SUPER_ADMIN" || role === "FOUNDER" || role === "ADMIN") {
      return NextResponse.json(
        { error: "Cannot invite a Founder / Super Admin. Only one Owner exists." },
        { status: 400 }
      );
    }

    // 4.0 Canonical Branch Validation (Item 12: Never infer branch from role, reject legacy or unknown branches)
    if (!branchCode || typeof branchCode !== "string") {
      return NextResponse.json(
        { error: "Staff invitations require an explicit canonical branch assignment (EXECUTIVE_MANAGEMENT, COMMUNITY_SUPPORT, ACADEMIC_CURRICULUM, BILLING_OPERATIONS)." },
        { status: 400 }
      );
    }

    const legacyBranches = ["PLATFORM", "BILLING", "SUPPORT"];
    if (legacyBranches.includes(branchCode)) {
      return NextResponse.json(
        { error: `Legacy branch '${branchCode}' is deprecated. Staff invitations require an explicit canonical 4.0 branch assignment.` },
        { status: 400 }
      );
    }

    const canonicalBranches = ["EXECUTIVE_MANAGEMENT", "COMMUNITY_SUPPORT", "ACADEMIC_CURRICULUM", "BILLING_OPERATIONS"];
    if (!canonicalBranches.includes(branchCode)) {
      return NextResponse.json(
        { error: `Invalid branch '${branchCode}'. Must be one of: ${canonicalBranches.join(", ")}.` },
        { status: 400 }
      );
    }

    const branchRecord = await prisma.staffBranch.findUnique({
      where: { code: branchCode },
    });
    if (!branchRecord) {
      return NextResponse.json(
        { error: `Branch '${branchCode}' not found in the database.` },
        { status: 400 }
      );
    }

    const targetBranch = branchCode;
    if (!isTruePlatformOwner(auth.user)) {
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
    const auth = await requireStaffCapability40("staff.roster.invite");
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

/**
 * PATCH /api/admin/staff/invite
 * Archives historical invitations to keep the history clean.
 */
export async function PATCH(req: Request) {
  try {
    const auth = await requireStaffCapability40("staff.roster.invite");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json().catch(() => ({}));
    const { invitationId, action } = body;

    if (!invitationId) {
      return NextResponse.json({ error: "invitationId is required" }, { status: 400 });
    }

    if (action === "ARCHIVE") {
      const invite = await prisma.platformInvitation.findUnique({
        where: { id: invitationId },
      });

      if (!invite) {
        return NextResponse.json({ error: "Invitation not found" }, { status: 404 });
      }

      await prisma.platformInvitation.update({
        where: { id: invitationId },
        data: { status: "ARCHIVED" },
      });

      await prisma.auditLog.create({
        data: {
          action: "STAFF_INVITE_ARCHIVED",
          adminId: auth.user.id,
          metadata: JSON.stringify({
            invitationId,
            email: invite.email,
            role: invite.role,
          }),
        },
      });

      return NextResponse.json({
        success: true,
        message: `Invitation for ${invite.email} archived successfully.`,
      });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err: any) {
    console.error("[Archive Invitation Error]:", err);
    return NextResponse.json({ error: "Failed to archive invitation" }, { status: 500 });
  }
}
