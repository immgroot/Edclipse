import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { setSessionCookie } from "@/lib/auth";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";
import { verifyTotpWithReplayCheck } from "@/lib/mfa";
import { decryptMfaSecret } from "@/lib/mfa-crypto";
import { verifyAndConsumeEmailOtpAtomic } from "@/lib/mfa-email";
import { verifyAndConsumeRecoveryCode } from "@/lib/mfa-recovery";
import { isPlatformStaffRole } from "@/lib/types";
import { verifyMfaChallengeToken } from "@/lib/tokens";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/login/mfa
 * Stage 2 of Two-Stage MFA Login.
 * Verifies a short-lived purpose-bound mfaToken against TOTP, Email OTP, or Recovery Code.
 * Issues full authenticated session cookie upon successful verification.
 */
export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rl = await rateLimit(`mfa-verify:${ip}`, RATE_LIMIT_CONFIGS.mfa);
    if (!rl.success) {
      return NextResponse.json(
        { error: "Too many verification attempts. Please wait a minute before trying again." },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { mfaToken, method, code, trustDevice } = body;

    if (!mfaToken || typeof mfaToken !== "string") {
      return NextResponse.json(
        { error: "MFA challenge token is missing. Please sign in again.", code: "MFA_TOKEN_REQUIRED" },
        { status: 400 }
      );
    }

    const verifiedPayload = await verifyMfaChallengeToken(mfaToken);
    if (!verifiedPayload) {
      return NextResponse.json(
        {
          error: "Your two-factor verification session has expired. Please sign in again.",
          code: "MFA_TOKEN_EXPIRED",
        },
        { status: 401 }
      );
    }

    if (!code || typeof code !== "string" || !code.trim()) {
      return NextResponse.json(
        { error: "Verification code is required." },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: verifiedPayload.userId },
    });

    if (!user || user.status !== "ACTIVE") {
      return NextResponse.json(
        { error: "Account is not active or could not be found." },
        { status: 403 }
      );
    }

    // Rate limit per user: max 5 attempts per minute
    const userRl = await rateLimit(`mfa-login:${user.id}`, RATE_LIMIT_CONFIGS.mfa);
    if (!userRl.success) {
      return NextResponse.json(
        { error: "Too many two-factor authentication attempts. Please wait a minute." },
        { status: 429 }
      );
    }

    const cleanCode = code.trim();
    let mfaPassed = false;
    let verifiedMethod = method?.toUpperCase() || "TOTP";

    // 1. Attempt TOTP verification if method is TOTP or code is 6 digits
    if (verifiedMethod === "TOTP" || /^\d{6}$/.test(cleanCode)) {
      let secretToTest: string | null = null;
      if (user.mfaSecretEncrypted) {
        try {
          secretToTest = decryptMfaSecret(user.mfaSecretEncrypted);
        } catch {
          secretToTest = user.mfaSecret;
        }
      } else if (user.mfaSecret) {
        secretToTest = user.mfaSecret;
      }

      if (secretToTest && /^\d{6}$/.test(cleanCode)) {
        const replayCheck = verifyTotpWithReplayCheck(
          secretToTest,
          cleanCode,
          user.totpLastUsedCounter
        );
        if (replayCheck.valid && replayCheck.counter) {
          mfaPassed = true;
          verifiedMethod = "TOTP";
          await prisma.user.update({
            where: { id: user.id },
            data: { totpLastUsedCounter: replayCheck.counter },
          });
        } else if (!replayCheck.valid && replayCheck.error === "REPLAYED_COUNTER") {
          return NextResponse.json(
            { error: "This authenticator code has already been used. Please wait for the next 30-second code." },
            { status: 400 }
          );
        }
      }
    }

    // 2. Attempt Email OTP verification
    if (!mfaPassed && (verifiedMethod === "EMAIL" || /^\d{6}$/.test(cleanCode))) {
      const emailResult = await verifyAndConsumeEmailOtpAtomic(user.id, cleanCode);
      if (emailResult.valid) {
        mfaPassed = true;
        verifiedMethod = "EMAIL";
      }
    }

    // 3. Attempt Recovery Code verification
    if (!mfaPassed) {
      const recoveryConsumed = await verifyAndConsumeRecoveryCode(user.id, cleanCode);
      if (recoveryConsumed) {
        mfaPassed = true;
        verifiedMethod = "RECOVERY_CODE";
      }
    }

    if (!mfaPassed) {
      return NextResponse.json(
        { error: "Invalid verification code. Please check your authenticator app, email, or recovery list." },
        { status: 401 }
      );
    }

    // 4. Handle 30-day trusted device if requested (strictly non-staff students)
    let registeredTrustedDevice = false;
    if (Boolean(trustDevice) && !isPlatformStaffRole(user.role)) {
      try {
        const { createTrustedDevice, setTrustedDeviceCookie } = await import("@/lib/trusted-device");
        const td = await createTrustedDevice(user.id, req);
        await setTrustedDeviceCookie(td.rawToken);
        registeredTrustedDevice = true;
      } catch (tdErr) {
        console.error("[Trusted Device Creation Error]:", tdErr);
      }
    }

    // 5. Create server session
    const { createServerSession } = await import("@/lib/session");
    const serverSession = await createServerSession(user.id, req);

    const isStaff = isPlatformStaffRole(user.role);
    const userUpdateData: any = {
      lastLoginAt: new Date(),
    };
    if (!isStaff && user.devicePolicy !== "TWO_DEVICES") {
      userUpdateData.sessionVersion = { increment: 1 };
    }

    const updatedUser = await prisma.user.update({
      where: { id: user.id },
      data: userUpdateData,
    });

    // 6. Record login audit event
    await prisma.accountAction.create({
      data: {
        userId: updatedUser.id,
        action: "LOGIN_MFA_VERIFIED",
        reason: `User authenticated via ${verifiedMethod}${registeredTrustedDevice ? " (trusted device registered)" : ""}`,
      },
    });

    // 7. Issue authoritative session cookie with mfaVerified: true
    await setSessionCookie({
      userId: updatedUser.id,
      email: updatedUser.email,
      role: updatedUser.role as any,
      name: updatedUser.name || (isStaff ? "Administrator" : "Student"),
      status: updatedUser.status as any,
      sessionVersion: updatedUser.sessionVersion,
      sessionId: serverSession.sessionId,
      sessionToken: serverSession.sessionToken,
      mfaVerified: true,
      authTime: Math.floor(Date.now() / 1000),
    });

    const redirectTo = isStaff ? "/admin" : "/";

    return NextResponse.json({
      success: true,
      role: updatedUser.role,
      redirectTo,
      userName: updatedUser.name,
      mfaVerified: true,
      method: verifiedMethod,
    });
  } catch (error) {
    console.error("MFA verification error:", error);
    return NextResponse.json(
      { error: "An unexpected error occurred during two-factor verification. Please try again." },
      { status: 500 }
    );
  }
}
