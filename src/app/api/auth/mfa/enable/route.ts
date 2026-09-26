import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuthenticatedUser } from "@/lib/auth-server";
import { verifyTotpToken } from "@/lib/mfa";
import { RATE_LIMIT_CONFIGS, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/mfa/enable
 * Validates a 6-digit TOTP code and activates two-factor authentication on the student's account.
 */
export async function POST(req: Request) {
  const { user: sessionUser, error } = await requireAuthenticatedUser();
  if (error || !sessionUser) {
    return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
  }

  // Rate limit: max 5 verification attempts per minute
  const rl = await rateLimit(`mfa-enable:${sessionUser.id}`, RATE_LIMIT_CONFIGS.mfa);
  if (!rl.success) {
    return NextResponse.json(
      { error: "Too many verification attempts. Please wait a minute before trying again." },
      { status: 429 }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const { code, secret } = body;

    const user = await prisma.user.findUnique({
      where: { id: sessionUser.id },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const targetSecret = secret || user.mfaPendingSecret;
    if (!targetSecret || !code) {
      return NextResponse.json(
        { error: "Verification code is required." },
        { status: 400 }
      );
    }

    const isValid = verifyTotpToken(targetSecret, String(code));
    if (!isValid) {
      return NextResponse.json(
        { error: "Invalid verification code. Please check your authenticator app and try again." },
        { status: 400 }
      );
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        mfaEnabled: true,
        mfaSecret: targetSecret,
        mfaPendingSecret: null,
        mfaType: "TOTP",
      },
    });

    await prisma.accountAction.create({
      data: {
        userId: user.id,
        action: "MFA_ENABLED",
        reason: "User enabled TOTP two-factor authentication",
        performedByAdminId: user.id,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Two-factor authentication successfully enabled.",
    });
  } catch (err) {
    console.error("MFA enable error:", err);
    return NextResponse.json({ error: "Failed to enable two-factor authentication." }, { status: 500 });
  }
}
