import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAdmin, verifyPassword } from "@/lib/auth-server";
import { generateMfaSecret, getMfaOtpAuthUrl, verifyTotpToken } from "@/lib/mfa";

export const dynamic = "force-dynamic";

export async function GET() {
  const { user: admin, error } = await requireAdmin();
  if (error || !admin) {
    return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
  }

  const user = await prisma.user.findUnique({
    where: { id: admin.id },
    select: {
      id: true,
      email: true,
      mfaEnabled: true,
      mfaType: true,
    },
  });

  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  if (user.mfaEnabled) {
    return NextResponse.json({
      mfaEnabled: true,
      mfaType: user.mfaType || "TOTP",
    });
  }

  // Generate new secret for initial setup
  const secret = generateMfaSecret();
  const otpAuthUrl = getMfaOtpAuthUrl({
    secret,
    accountName: user.email || "admin@edclipse.internal",
    issuer: "Edclipse Admin",
  });

  return NextResponse.json({
    mfaEnabled: false,
    secret,
    otpAuthUrl,
  });
}

export async function POST(req: Request) {
  const { user: admin, error } = await requireAdmin();
  if (error || !admin) {
    return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { action, secret, token, password } = body;

    const user = await prisma.user.findUnique({
      where: { id: admin.id },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    if (action === "enable") {
      if (!secret || !token) {
        return NextResponse.json(
          { error: "Secret and 6-digit verification code are required." },
          { status: 400 }
        );
      }

      const isValid = verifyTotpToken(secret, token);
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
          mfaSecret: secret,
          mfaType: "TOTP",
        },
      });

      await prisma.accountAction.create({
        data: {
          userId: user.id,
          action: "MFA_ENABLED",
          reason: "Administrator enabled TOTP two-factor authentication",
          performedByAdminId: user.id,
        },
      });

      return NextResponse.json({
        success: true,
        message: "Two-factor authentication successfully enabled.",
      });
    }

    if (action === "disable") {
      if (!password) {
        return NextResponse.json(
          { error: "Current administrator password is required to disable 2FA." },
          { status: 400 }
        );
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
          mfaType: null,
        },
      });

      await prisma.accountAction.create({
        data: {
          userId: user.id,
          action: "MFA_DISABLED",
          reason: "Administrator disabled TOTP two-factor authentication",
          performedByAdminId: user.id,
        },
      });

      return NextResponse.json({
        success: true,
        message: "Two-factor authentication disabled.",
      });
    }

    return NextResponse.json({ error: "Invalid action." }, { status: 400 });
  } catch (err) {
    console.error("MFA mutation error:", err);
    return NextResponse.json({ error: "Failed to process MFA request." }, { status: 500 });
  }
}
