import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffPermission } from "@/lib/permissions/service";
import { generateInvitationToken } from "@/lib/permissions/invitations";
import { getInvitationUrl } from "@/lib/app-url";
import { sendStaffInvitationEmail } from "@/lib/email";
import { PlatformStaffRole } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const auth = await requireStaffPermission("staff.view");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const invitations = await prisma.platformInvitation.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        inviter: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    return NextResponse.json({
      success: true,
      invitations,
    });
  } catch (err: any) {
    console.error("[Get Invitations Error]:", err);
    return NextResponse.json({ error: "Failed to list invitations" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireStaffPermission("staff.invite");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json().catch(() => ({}));
    const { email, role } = body;

    if (!email || typeof email !== "string" || !email.includes("@")) {
      return NextResponse.json({ error: "A valid email address is required" }, { status: 400 });
    }

    const normalizedEmail = email.toLowerCase().trim();

    // Critical Requirement: SUPER_ADMIN cannot be invited
    if (role === "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Cannot invite a Super Admin. Only one Super Admin exists." },
        { status: 400 }
      );
    }

    const validRoles: PlatformStaffRole[] = ["PLATFORM_ADMIN", "BILLING_ADMIN", "SUPPORT_AGENT"];
    if (!role || !validRoles.includes(role)) {
      return NextResponse.json(
        { error: "Valid staff role is required (PLATFORM_ADMIN, BILLING_ADMIN, or SUPPORT_AGENT)." },
        { status: 400 }
      );
    }

    // Check if user already exists with an active staff role
    const existingStaff = await prisma.user.findFirst({
      where: {
        email: normalizedEmail,
        role: { in: ["SUPER_ADMIN", "ADMIN", "PLATFORM_ADMIN", "BILLING_ADMIN", "SUPPORT_AGENT"] },
      },
    });

    if (existingStaff) {
      return NextResponse.json(
        { error: `An active staff member already exists with email ${normalizedEmail}.` },
        { status: 400 }
      );
    }

    // Invalidate any previous unaccepted invitations for this email
    await prisma.platformInvitation.deleteMany({
      where: {
        email: normalizedEmail,
        acceptedAt: null,
      },
    });

    const { rawToken, tokenHash } = generateInvitationToken();
    const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000); // 48 hours

    const invitation = await prisma.platformInvitation.create({
      data: {
        email: normalizedEmail,
        role,
        tokenHash,
        expiresAt,
        invitedByAdminId: auth.user.id,
      },
    });

    const acceptUrl = getInvitationUrl(rawToken);

    await sendStaffInvitationEmail({
      email: normalizedEmail,
      inviterName: auth.user.name || "Edclipse Administrator",
      role,
      acceptUrl,
    });

    await prisma.auditLog.create({
      data: {
        action: "STAFF_INVITATION_SENT",
        userId: auth.user.id,
        metadata: JSON.stringify({
          recipientEmail: normalizedEmail,
          role,
          invitationId: invitation.id,
          expiresAt: expiresAt.toISOString(),
        }),
      },
    });

    return NextResponse.json({
      success: true,
      message: `Invitation successfully sent to ${normalizedEmail}.`,
      invitationId: invitation.id,
      expiresAt: expiresAt.toISOString(),
    });
  } catch (err: any) {
    console.error("[Invite Staff Error]:", err);
    return NextResponse.json({ error: "Failed to send staff invitation" }, { status: 500 });
  }
}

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

    await prisma.platformInvitation.delete({
      where: { id },
    });

    return NextResponse.json({
      success: true,
      message: "Invitation revoked successfully.",
    });
  } catch (err: any) {
    console.error("[Revoke Invitation Error]:", err);
    return NextResponse.json({ error: "Failed to revoke invitation" }, { status: 500 });
  }
}
