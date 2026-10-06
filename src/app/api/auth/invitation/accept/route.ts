import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { findValidInvitation } from "@/lib/permissions/invitations";
import { hashPassword, setSessionCookie } from "@/lib/auth";
import { verifyTotpToken } from "@/lib/mfa";
import { createServerSession } from "@/lib/session";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";
import { isPlatformStaffRole } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rl = await rateLimit(`accept-invite:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rl.success) {
      return NextResponse.json(
        { error: "Too many attempts. Please try again shortly." },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { token, name, password, mfaSecret, totpCode } = body;

    if (!token || !password) {
      return NextResponse.json({ error: "Token and password are required" }, { status: 400 });
    }

    if (password.length < 8) {
      return NextResponse.json({ error: "Password must be at least 8 characters long" }, { status: 400 });
    }

    const invitation = await findValidInvitation(token);
    if (!invitation) {
      return NextResponse.json(
        { error: "This invitation is invalid, expired, or has already been accepted." },
        { status: 404 }
      );
    }

    // Critical Invariant: SUPER_ADMIN cannot be joined through invitation
    if (invitation.role === "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Invalid invitation role. Super Admin cannot be created via invitation." },
        { status: 400 }
      );
    }

    let mfaEnabled = false;
    let verifiedMfaSecret: string | null = null;

    if (mfaSecret && totpCode) {
      const isTotpValid = verifyTotpToken(mfaSecret, String(totpCode).trim());
      if (!isTotpValid) {
        return NextResponse.json(
          { error: "Invalid two-factor authentication code." },
          { status: 400 }
        );
      }
      mfaEnabled = true;
      verifiedMfaSecret = mfaSecret;
    }

    const passwordHash = await hashPassword(password);
    const normalizedEmail = invitation.email.toLowerCase().trim();

    // Resolve Branch & Role records if branchCode is present
    let targetBranchId: string | null = null;
    let targetRoleId: string | null = null;

    let effectiveBranchCode = invitation.branchCode;
    // Deterministic compatibility for pre-4.0 pending invitations with legacy branch codes
    if (effectiveBranchCode === "PLATFORM") effectiveBranchCode = "ACADEMIC_CURRICULUM";
    else if (effectiveBranchCode === "BILLING") effectiveBranchCode = "BILLING_OPERATIONS";
    else if (effectiveBranchCode === "SUPPORT") effectiveBranchCode = "COMMUNITY_SUPPORT";

    if (effectiveBranchCode) {
      const branchRecord = await prisma.staffBranch.findUnique({
        where: { code: effectiveBranchCode },
      });
      if (branchRecord) targetBranchId = branchRecord.id;
    }

    const isStaff = isPlatformStaffRole(invitation.role as any) || invitation.role !== "STUDENT";
    if (isStaff && !targetBranchId) {
      return NextResponse.json({
        error: "Staff invitation requires an explicit valid branch. Cannot accept invitation without an explicit branch security boundary.",
      }, { status: 400 });
    }

    const roleRecord = await prisma.staffRole.findUnique({
      where: { code: invitation.role },
    });
    if (roleRecord) {
      targetRoleId = roleRecord.id;
      // In 4.0, StaffRole.branchId is never used to infer a user's branch security boundary
    }

    const result = await prisma.$transaction(async (tx) => {
      // Re-verify invitation within transaction to prevent race conditions
      const freshInvite = await tx.platformInvitation.findUnique({
        where: { id: invitation.id },
      });

      if (!freshInvite || freshInvite.acceptedAt || freshInvite.status === "ACCEPTED") {
        throw new Error("This invitation has already been accepted.");
      }

      // Check if user already exists
      const existingUser = await tx.user.findUnique({
        where: { email: normalizedEmail },
      });

      let targetUser;

      if (existingUser) {
        targetUser = await tx.user.update({
          where: { id: existingUser.id },
          data: {
            name: name ? String(name).trim() : existingUser.name,
            role: invitation.role,
            status: "ACTIVE",
            staffStatus: "ACTIVE",
            staffBranchId: targetBranchId,
            staffRoleId: targetRoleId,
            passwordHash,
            ...(verifiedMfaSecret ? { mfaSecret: verifiedMfaSecret, mfaEnabled: true } : {}),
            sessionVersion: { increment: 1 },
            lastLoginAt: new Date(),
          },
        });
      } else {
        targetUser = await tx.user.create({
          data: {
            email: normalizedEmail,
            name: name ? String(name).trim() : "Staff Member",
            role: invitation.role,
            status: "ACTIVE",
            staffStatus: "ACTIVE",
            staffBranchId: targetBranchId,
            staffRoleId: targetRoleId,
            passwordHash,
            membershipType: "NORMAL",
            ...(verifiedMfaSecret ? { mfaSecret: verifiedMfaSecret, mfaEnabled: true } : {}),
            lastLoginAt: new Date(),
          },
        });
      }

      // Operational Primary Team Assignment (never grants permissions)
      if (invitation.primaryTeamCode) {
        const team = await tx.staffTeam.findUnique({
          where: { code: invitation.primaryTeamCode },
        });
        if (team) {
          await tx.staffTeamMembership.upsert({
            where: { userId_teamId: { userId: targetUser.id, teamId: team.id } },
            update: { isPrimary: true },
            create: { userId: targetUser.id, teamId: team.id, isPrimary: true },
          });
        }
      }

      // Set default staff availability
      await tx.staffAvailability.upsert({
        where: { userId: targetUser.id },
        update: { status: "AVAILABLE" },
        create: { userId: targetUser.id, status: "AVAILABLE" },
      });

      // Mark invitation accepted
      await tx.platformInvitation.update({
        where: { id: invitation.id },
        data: {
          status: "ACCEPTED",
          acceptedAt: new Date(),
          acceptedByUserId: targetUser.id,
        },
      });

      await tx.auditLog.create({
        data: {
          action: "STAFF_INVITATION_ACCEPTED",
          userId: targetUser.id,
          metadata: `Accepted staff invitation for ${normalizedEmail} as ${invitation.role} (${invitation.branchCode || "Standard Branch"}).`,
        },
      });

      return targetUser;
    });

    // Create session and set cookie
    const serverSession = await createServerSession(result.id, req);
    await setSessionCookie({
      userId: result.id,
      email: result.email,
      role: result.role as any,
      name: result.name || "Staff Member",
      status: result.status as any,
      sessionVersion: result.sessionVersion,
      sessionId: serverSession.sessionId,
      sessionToken: serverSession.sessionToken,
    });

    return NextResponse.json({
      success: true,
      message: "Invitation accepted. Welcome to the Edclipse Platform Staff team.",
      redirectTo: "/admin",
    });
  } catch (err: any) {
    console.error("[Accept Invitation Error]:", err);
    return NextResponse.json({ error: err.message || "Failed to accept invitation" }, { status: 500 });
  }
}
