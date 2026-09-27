import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { findValidInvitation } from "@/lib/permissions/invitations";
import { hashPassword, setSessionCookie } from "@/lib/auth";
import { verifyTotpToken } from "@/lib/mfa";
import { createServerSession } from "@/lib/session";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";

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

    // Check if user already exists
    const existingUser = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    let targetUser;

    if (existingUser) {
      targetUser = await prisma.user.update({
        where: { id: existingUser.id },
        data: {
          name: name ? String(name).trim() : existingUser.name,
          role: invitation.role,
          status: "ACTIVE",
          passwordHash,
          ...(verifiedMfaSecret ? { mfaSecret: verifiedMfaSecret, mfaEnabled: true } : {}),
          sessionVersion: { increment: 1 },
          lastLoginAt: new Date(),
        },
      });
    } else {
      targetUser = await prisma.user.create({
        data: {
          email: normalizedEmail,
          name: name ? String(name).trim() : "Staff Member",
          role: invitation.role,
          status: "ACTIVE",
          passwordHash,
          membershipType: "NORMAL",
          ...(verifiedMfaSecret ? { mfaSecret: verifiedMfaSecret, mfaEnabled: true } : {}),
          lastLoginAt: new Date(),
        },
      });
    }

    // Mark invitation accepted
    await prisma.platformInvitation.update({
      where: { id: invitation.id },
      data: { acceptedAt: new Date() },
    });

    await prisma.auditLog.create({
      data: {
        action: "STAFF_INVITATION_ACCEPTED",
        userId: targetUser.id,
        metadata: JSON.stringify({
          role: invitation.role,
          invitationId: invitation.id,
          acceptedAt: new Date().toISOString(),
        }),
      },
    });

    // Create session and set cookie
    const serverSession = await createServerSession(targetUser.id, req);
    await setSessionCookie({
      userId: targetUser.id,
      email: targetUser.email,
      role: targetUser.role as any,
      name: targetUser.name || "Administrator",
      status: targetUser.status as any,
      sessionVersion: targetUser.sessionVersion,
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
    return NextResponse.json({ error: "Failed to accept invitation" }, { status: 500 });
  }
}
