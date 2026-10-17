import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuthenticatedUser } from "@/lib/auth-server";
import { verifyMfaChallengeToken, verifyMfaSetupToken } from "@/lib/tokens";
import {
  generateEmailOtpCode,
  hashEmailOtp,
  canRequestEmailOtpAcrossChallenges,
  EMAIL_OTP_TTL_MS,
  EMAIL_OTP_MAX_ATTEMPTS,
} from "@/lib/mfa-email";
import { sendMfaEmailOtp } from "@/lib/email";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/mfa/send-email-otp
 * Dispatches a single-use 6-digit Email OTP challenge to the user's verified address.
 *
 * Supported Caller Contexts:
 * 1. Login Stage 2: Provides `mfaToken` from Stage 1 login challenge.
 * 2. Setup Mode: Provides `setupToken` from mandatory staff grace lockout.
 * 3. Settings Configuration: Provides authenticated session cookie.
 */
export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rl = await rateLimit(`mfa-email-send:${ip}`, RATE_LIMIT_CONFIGS.resendVerification);
    if (!rl.success) {
      return NextResponse.json(
        { error: "Too many email requests from this IP. Please wait a few minutes." },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { mfaToken, setupToken } = body;

    let targetUserId: string | null = null;
    let targetEmail: string | null = null;
    let targetName: string | null = null;

    // 1. Resolve caller context
    if (mfaToken && typeof mfaToken === "string") {
      const challenge = await verifyMfaChallengeToken(mfaToken);
      if (!challenge) {
        return NextResponse.json(
          { error: "MFA challenge session has expired. Please sign in again.", code: "MFA_TOKEN_EXPIRED" },
          { status: 401 }
        );
      }
      targetUserId = challenge.userId;
    } else if (setupToken && typeof setupToken === "string") {
      const setup = await verifyMfaSetupToken(setupToken);
      if (!setup) {
        return NextResponse.json(
          { error: "MFA setup session has expired. Please sign in again.", code: "MFA_TOKEN_EXPIRED" },
          { status: 401 }
        );
      }
      targetUserId = setup.userId;
    } else {
      // Try authenticated session cookie
      const { user, error } = await requireAuthenticatedUser();
      if (!error && user) {
        targetUserId = user.id;
      }
    }

    if (!targetUserId) {
      return NextResponse.json(
        { error: "Authentication required to request a verification code." },
        { status: 401 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, email: true, name: true, status: true },
    });

    if (!user || user.status !== "ACTIVE" || !user.email) {
      return NextResponse.json(
        { error: "Account could not be found or does not have a verified email address." },
        { status: 400 }
      );
    }

    targetEmail = user.email;
    targetName = user.name;

    // 2. Retrieve last created OTP code to enforce 60s cooldown
    const lastCode = await prisma.mfaEmailCode.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
    });

    const eligibility = await canRequestEmailOtpAcrossChallenges(
      user.id,
      lastCode ? lastCode.createdAt : null
    );

    if (!eligibility.allowed) {
      if (eligibility.reason === "COOLDOWN") {
        return NextResponse.json(
          {
            error: `Please wait ${eligibility.retryAfterSeconds} seconds before requesting a new code.`,
            retryAfterSeconds: eligibility.retryAfterSeconds,
          },
          { status: 429 }
        );
      } else {
        return NextResponse.json(
          {
            error: `Too many verification requests. Please wait ${Math.ceil((eligibility.retryAfterSeconds || 900) / 60)} minutes.`,
            retryAfterSeconds: eligibility.retryAfterSeconds,
          },
          { status: 429 }
        );
      }
    }

    // 3. Generate 6-digit CSPRNG integer and compute HMAC-SHA256 digest
    const otpCode = generateEmailOtpCode();
    const codeHash = hashEmailOtp(otpCode);
    const expiresAt = new Date(Date.now() + EMAIL_OTP_TTL_MS);

    // 4. Invalidate previous unused codes for this user to keep only one active
    await prisma.mfaEmailCode.updateMany({
      where: {
        userId: user.id,
        usedAt: null,
      },
      data: {
        usedAt: new Date(), // supersede older unused codes
      },
    });

    // 5. Persist new code challenge
    await prisma.mfaEmailCode.create({
      data: {
        userId: user.id,
        codeHash,
        expiresAt,
        maxAttempts: EMAIL_OTP_MAX_ATTEMPTS,
        attemptsCount: 0,
      },
    });

    // 6. Deliver via email
    const emailResult = await sendMfaEmailOtp({
      email: targetEmail,
      name: targetName,
      otpCode,
    });

    if (!emailResult.success) {
      return NextResponse.json(
        { error: "Failed to dispatch email. Please try again shortly." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: `A 6-digit verification code has been dispatched to ${targetEmail.replace(/(.{2})(.*)(@.*)/, "$1***$3")}.`,
      cooldownSeconds: 60,
    });
  } catch (err: any) {
    console.error("send-email-otp error:", err);
    return NextResponse.json(
      { error: "An unexpected error occurred while sending the verification code." },
      { status: 500 }
    );
  }
}
