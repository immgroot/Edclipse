import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuthenticatedUser, verifyPassword } from "@/lib/auth-server";
import { RATE_LIMIT_CONFIGS, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/mfa/disable
 * Disables two-factor authentication on the student's account after confirming their password.
 */
export async function POST(req: Request) {
  const { user: sessionUser, error } = await requireAuthenticatedUser();
  if (error || !sessionUser) {
    return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
  }

  // Rate limit: max 5 attempts per minute
  const rl = await rateLimit(`mfa-disable:${sessionUser.id}`, RATE_LIMIT_CONFIGS.mfa);
  if (!rl.success) {
    return NextResponse.json(
      { error: "Too many attempts. Please wait a minute before trying again." },
      { status: 429 }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const { password } = body;

    if (!password) {
      return NextResponse.json(
        { error: "Current password is required to disable two-factor authentication." },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: sessionUser.id },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    if (user.passwordHash) {
      const isPasswordValid = await verifyPassword(password, user.passwordHash);
      if (!isPasswordValid) {
        return NextResponse.json(
          { error: "Incorrect password." },
          { status: 401 }
        );
      }
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        mfaEnabled: false,
        mfaSecret: null,
        mfaPendingSecret: null,
        mfaType: null,
      },
    });

    // Invalidate all trusted devices for this user
    const { revokeAllTrustedDevices, clearTrustedDeviceCookie } = await import("@/lib/trusted-device");
    await revokeAllTrustedDevices(user.id, "MFA_DISABLED");
    await clearTrustedDeviceCookie();

    await prisma.accountAction.create({
      data: {
        userId: user.id,
        action: "MFA_DISABLED",
        reason: "User disabled TOTP two-factor authentication",
        performedByAdminId: user.id,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Two-factor authentication disabled.",
    });
  } catch (err) {
    console.error("MFA disable error:", err);
    return NextResponse.json({ error: "Failed to disable two-factor authentication." }, { status: 500 });
  }
}
