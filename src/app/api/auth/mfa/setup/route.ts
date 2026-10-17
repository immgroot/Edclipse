import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuthenticatedUser } from "@/lib/auth-server";
import { generateMfaSecret, getMfaOtpAuthUrl, generateMfaQrCode } from "@/lib/mfa";
import { encryptMfaSecret, decryptMfaSecret } from "@/lib/mfa-crypto";
import { verifyMfaSetupToken } from "@/lib/tokens";

export const dynamic = "force-dynamic";

async function resolveCallerUserId(req: Request): Promise<string | null> {
  const authHeader = req.headers.get("authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    const setup = await verifyMfaSetupToken(token);
    if (setup) return setup.userId;
  }

  const { user, error } = await requireAuthenticatedUser();
  if (!error && user) return user.id;

  return null;
}

/**
 * GET /api/auth/mfa/setup
 * Returns MFA enrollment status, a pending encrypted secret, and scannable QR code.
 */
export async function GET(req: Request) {
  const targetUserId = await resolveCallerUserId(req);
  if (!targetUserId) {
    return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
  }

  const user = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: {
      id: true,
      email: true,
      mfaTotpEnabled: true,
      mfaEnabled: true,
      mfaPendingSecretEncrypted: true,
      mfaPendingSecret: true,
    },
  });

  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  // Resolve or generate pending secret
  let plainSecret: string | null = null;
  if (user.mfaPendingSecretEncrypted) {
    try {
      plainSecret = decryptMfaSecret(user.mfaPendingSecretEncrypted);
    } catch {
      plainSecret = null;
    }
  } else if (user.mfaPendingSecret) {
    plainSecret = user.mfaPendingSecret;
  }

  if (!plainSecret) {
    plainSecret = generateMfaSecret();
    const encryptedSecret = encryptMfaSecret(plainSecret);
    await prisma.user.update({
      where: { id: user.id },
      data: {
        mfaPendingSecretEncrypted: encryptedSecret,
        mfaPendingSecret: plainSecret,
      },
    });
  }

  const otpAuthUrl = getMfaOtpAuthUrl({
    secret: plainSecret,
    accountName: user.email || "student@edclipse.internal",
    issuer: "Edclipse",
  });

  const qr = generateMfaQrCode(otpAuthUrl);

  return NextResponse.json({
    mfaEnabled: Boolean(user.mfaTotpEnabled || user.mfaEnabled),
    secret: plainSecret,
    otpAuthUrl,
    qrSvg: qr.svg,
    qrDataUrl: qr.dataUrl,
  });
}

/**
 * POST /api/auth/mfa/setup
 * Regenerates a fresh pending MFA secret and QR code.
 */
export async function POST(req: Request) {
  const targetUserId = await resolveCallerUserId(req);
  if (!targetUserId) {
    return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
  }

  const user = await prisma.user.findUnique({
    where: { id: targetUserId },
  });

  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  // If replacing an already-configured authenticator app, require step-up MFA verification
  if (user.mfaTotpEnabled) {
    const { user: sessionUser } = await requireAuthenticatedUser();
    const body = await req.json().catch(() => ({}));
    const { verifyStepUpMfa } = await import("@/lib/mfa-policy");
    const stepUp = await verifyStepUpMfa(user, sessionUser || {}, body?.mfaCode);
    if (!stepUp.allowed) {
      return NextResponse.json(
        { error: stepUp.error, code: stepUp.code || "STEP_UP_MFA_REQUIRED" },
        { status: 403 }
      );
    }
  }

  const newPlainSecret = generateMfaSecret();
  const encryptedSecret = encryptMfaSecret(newPlainSecret);

  await prisma.user.update({
    where: { id: user.id },
    data: {
      mfaPendingSecretEncrypted: encryptedSecret,
      mfaPendingSecret: newPlainSecret,
    },
  });

  const otpAuthUrl = getMfaOtpAuthUrl({
    secret: newPlainSecret,
    accountName: user.email || "student@edclipse.internal",
    issuer: "Edclipse",
  });

  const qr = generateMfaQrCode(otpAuthUrl);

  return NextResponse.json({
    success: true,
    secret: newPlainSecret,
    otpAuthUrl,
    qrSvg: qr.svg,
    qrDataUrl: qr.dataUrl,
  });
}
