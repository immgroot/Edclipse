import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuthenticatedUser } from "@/lib/auth-server";
import { generateMfaSecret, getMfaOtpAuthUrl, generateMfaQrCode } from "@/lib/mfa";

export const dynamic = "force-dynamic";

/**
 * GET /api/auth/mfa/setup
 * Returns MFA enrollment status, a pending secret, and scannable QR code if not already enabled.
 */
export async function GET(req: Request) {
  const { user: sessionUser, error } = await requireAuthenticatedUser();
  if (error || !sessionUser) {
    return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
  }

  const user = await prisma.user.findUnique({
    where: { id: sessionUser.id },
    select: {
      id: true,
      email: true,
      mfaEnabled: true,
      mfaSecret: true,
      mfaPendingSecret: true,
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

  // Reuse pending secret if existing or generate a new cryptographically random secret
  let secret = user.mfaPendingSecret;
  if (!secret) {
    secret = generateMfaSecret();
    await prisma.user.update({
      where: { id: user.id },
      data: { mfaPendingSecret: secret },
    });
  }

  const otpAuthUrl = getMfaOtpAuthUrl({
    secret,
    accountName: user.email || "student@edclipse.internal",
    issuer: "Edclipse",
  });

  const qr = generateMfaQrCode(otpAuthUrl);

  return NextResponse.json({
    mfaEnabled: false,
    secret,
    otpAuthUrl,
    qrSvg: qr.svg,
    qrDataUrl: qr.dataUrl,
  });
}

/**
 * POST /api/auth/mfa/setup
 * Action: 'reset' - regenerates a new pending MFA secret and QR code.
 */
export async function POST(req: Request) {
  const { user: sessionUser, error } = await requireAuthenticatedUser();
  if (error || !sessionUser) {
    return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
  }

  const user = await prisma.user.findUnique({
    where: { id: sessionUser.id },
  });

  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const newSecret = generateMfaSecret();
  await prisma.user.update({
    where: { id: user.id },
    data: { mfaPendingSecret: newSecret },
  });

  const otpAuthUrl = getMfaOtpAuthUrl({
    secret: newSecret,
    accountName: user.email || "student@edclipse.internal",
    issuer: "Edclipse",
  });

  const qr = generateMfaQrCode(otpAuthUrl);

  return NextResponse.json({
    success: true,
    secret: newSecret,
    otpAuthUrl,
    qrSvg: qr.svg,
    qrDataUrl: qr.dataUrl,
  });
}
