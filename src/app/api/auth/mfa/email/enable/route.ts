import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuthenticatedUser, setSessionCookie } from "@/lib/auth";
import { verifyAndConsumeEmailOtpAtomic } from "@/lib/mfa-email";
import { generateRecoveryCodes } from "@/lib/mfa-recovery";
import { RATE_LIMIT_CONFIGS, rateLimit } from "@/lib/rate-limit";
import { verifyMfaSetupToken } from "@/lib/tokens";
import { isPlatformStaffRole } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/mfa/email/enable
 * Validates a 6-digit Email OTP and activates Email Two-Factor Authentication.
 * Supports both standard authenticated sessions and setup tokens.
 * Automatically generates 10 64-bit recovery codes on first activation.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const { code, setupToken } = body;

    let targetUserId: string | null = null;
    let isSetupTokenFlow = false;

    if (setupToken && typeof setupToken === "string") {
      const verified = await verifyMfaSetupToken(setupToken);
      if (verified) {
        targetUserId = verified.userId;
        isSetupTokenFlow = true;
      }
    }

    if (!targetUserId) {
      const authHeader = req.headers.get("authorization");
      if (authHeader && authHeader.startsWith("Bearer ")) {
        const token = authHeader.slice(7).trim();
        const verified = await verifyMfaSetupToken(token);
        if (verified) {
          targetUserId = verified.userId;
          isSetupTokenFlow = true;
        }
      }
    }

    if (!targetUserId) {
      const { user, error } = await requireAuthenticatedUser();
      if (!error && user) {
        targetUserId = user.id;
      }
    }

    if (!targetUserId) {
      return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
    }

    // Rate limit verification attempts
    const rl = await rateLimit(`mfa-email-enable:${targetUserId}`, RATE_LIMIT_CONFIGS.mfa);
    if (!rl.success) {
      return NextResponse.json(
        { error: "Too many verification attempts. Please wait a minute before trying again." },
        { status: 429 }
      );
    }

    if (!code || typeof code !== "string" || !/^\d{6}$/.test(code.trim())) {
      return NextResponse.json(
        { error: "A valid 6-digit verification code is required." },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: targetUserId },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // Atomic database verification and single-use consumption
    const cleanCode = code.trim();
    const verifyResult = await verifyAndConsumeEmailOtpAtomic(user.id, cleanCode);

    if (!verifyResult.valid) {
      if (verifyResult.error === "CODE_EXPIRED") {
        return NextResponse.json(
          { error: "Verification code has expired. Please request a new code." },
          { status: 400 }
        );
      }
      if (verifyResult.error === "MAX_ATTEMPTS_EXCEEDED") {
        return NextResponse.json(
          { error: "Maximum attempts exceeded for this code. Please request a new verification code." },
          { status: 429 }
        );
      }
      return NextResponse.json(
        { error: "Invalid verification code. Please check your email and try again." },
        { status: 400 }
      );
    }

    // Generate fresh 64-bit recovery codes if user does not have any active recovery codes
    let generatedRecoveryCodes: string[] | null = null;
    let storedHashedCodes: string[] | null = null;

    let hasExistingRecoveryCodes = false;
    if (user.mfaRecoveryCodes) {
      try {
        const parsed = JSON.parse(user.mfaRecoveryCodes);
        if (Array.isArray(parsed) && parsed.length > 0) {
          hasExistingRecoveryCodes = true;
        }
      } catch {
        hasExistingRecoveryCodes = false;
      }
    }

    if (!hasExistingRecoveryCodes) {
      const { plainCodes, hashedCodes } = await generateRecoveryCodes(10);
      generatedRecoveryCodes = plainCodes;
      storedHashedCodes = hashedCodes;
    }

    const hasTotp = Boolean(
      user.mfaTotpEnabled ||
      (user.mfaSecretEncrypted && user.mfaSecretEncrypted.length > 0) ||
      (user.mfaSecret && user.mfaSecret.length > 0)
    );

    const updateData: any = {
      mfaEnabled: true,
      mfaEmailEnabled: true,
      mfaTotpEnabled: hasTotp,
      mfaPreferredMethod: user.mfaPreferredMethod || (hasTotp ? "TOTP" : "EMAIL"),
    };

    if (storedHashedCodes) {
      updateData.mfaRecoveryCodes = JSON.stringify(storedHashedCodes);
      updateData.mfaRecoveryCodesGeneratedAt = new Date();
    }

    const updatedUser = await prisma.user.update({
      where: { id: user.id },
      data: updateData,
    });

    await prisma.accountAction.create({
      data: {
        userId: user.id,
        action: "MFA_ENABLED",
        reason: "User enabled Email OTP two-factor authentication",
        performedByAdminId: user.id,
      },
    });

    // If this was completed from a setupToken, issue full session cookie
    let sessionGranted = false;
    if (isSetupTokenFlow) {
      const { createServerSession } = await import("@/lib/session");
      const serverSession = await createServerSession(user.id, req);
      const isStaff = isPlatformStaffRole(user.role);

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
      sessionGranted = true;
    }

    return NextResponse.json({
      success: true,
      message: "Email two-factor authentication successfully enabled.",
      recoveryCodes: generatedRecoveryCodes,
      sessionGranted,
      redirectTo: isPlatformStaffRole(user.role) ? "/admin" : "/",
    });
  } catch (err: any) {
    console.error("Email MFA enable error:", err);
    return NextResponse.json(
      { error: "Failed to enable email two-factor authentication." },
      { status: 500 }
    );
  }
}
