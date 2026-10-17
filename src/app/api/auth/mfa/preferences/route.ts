import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuthenticatedUser } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/mfa/preferences
 * Sets the user's preferred primary Two-Factor Authentication challenge method ("TOTP" | "EMAIL").
 */
export async function POST(req: Request) {
  try {
    const { user: sessionUser, error } = await requireAuthenticatedUser();
    if (error || !sessionUser) {
      return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const { preferredMethod } = body;

    const normalized = String(preferredMethod || "").toUpperCase();
    if (normalized !== "TOTP" && normalized !== "EMAIL") {
      return NextResponse.json(
        { error: "Preferred method must be either 'TOTP' or 'EMAIL'." },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: sessionUser.id },
      select: {
        id: true,
        mfaTotpEnabled: true,
        mfaEmailEnabled: true,
        mfaSecretEncrypted: true,
        mfaSecret: true,
        mfaEnabled: true,
      },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const hasTotp = Boolean(
      user.mfaTotpEnabled ||
      (user.mfaSecretEncrypted && user.mfaSecretEncrypted.length > 0) ||
      (user.mfaSecret && user.mfaSecret.length > 0) ||
      user.mfaEnabled
    );
    const hasEmail = Boolean(user.mfaEmailEnabled);

    if (normalized === "TOTP" && !hasTotp) {
      return NextResponse.json(
        { error: "Cannot set TOTP as preferred because Authenticator App 2FA is not enabled on your account." },
        { status: 400 }
      );
    }

    if (normalized === "EMAIL" && !hasEmail) {
      return NextResponse.json(
        { error: "Cannot set Email as preferred because Email 2FA is not enabled on your account." },
        { status: 400 }
      );
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { mfaPreferredMethod: normalized },
    });

    return NextResponse.json({
      success: true,
      preferredMethod: normalized,
      message: `Preferred 2FA method set to ${normalized === "TOTP" ? "Authenticator App" : "Email OTP"}.`,
    });
  } catch (err: any) {
    console.error("MFA preferences error:", err);
    return NextResponse.json(
      { error: "Failed to update MFA preferences." },
      { status: 500 }
    );
  }
}
