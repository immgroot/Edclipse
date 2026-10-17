import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuthenticatedUser, setSessionCookie } from "@/lib/auth";
import { verifyTotpWithReplayCheck } from "@/lib/mfa";
import { decryptMfaSecret, encryptMfaSecret } from "@/lib/mfa-crypto";
import { generateRecoveryCodes } from "@/lib/mfa-recovery";
import { RATE_LIMIT_CONFIGS, rateLimit } from "@/lib/rate-limit";
import { verifyMfaSetupToken } from "@/lib/tokens";
import { isPlatformStaffRole } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/mfa/enable
 * Validates a 6-digit TOTP code and activates Authenticator 2FA.
 * Supports both standard authenticated sessions and setup tokens (for post-deadline staff enrollment).
 * Automatically generates 10 64-bit recovery codes on first activation.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const { code, setupToken } = body;

    let targetUserId: string | null = null;
    let isSetupTokenFlow = false;

    // 1. Resolve caller: check setupToken first, then fallback to session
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

    // Rate limit: max 5 verification attempts per minute
    const rl = await rateLimit(`mfa-enable:${targetUserId}`, RATE_LIMIT_CONFIGS.mfa);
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

    // Resolve pending secret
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
      return NextResponse.json(
        { error: "No pending authenticator setup found. Please generate a new QR code." },
        { status: 400 }
      );
    }

    // Verify TOTP token with replay check
    const cleanCode = code.trim();
    const replayCheck = verifyTotpWithReplayCheck(
      plainSecret,
      cleanCode,
      user.totpLastUsedCounter
    );

    if (!replayCheck.valid) {
      if (replayCheck.error === "REPLAYED_COUNTER") {
        return NextResponse.json(
          { error: "This authenticator code has already been used. Please wait for the next 30-second code." },
          { status: 400 }
        );
      }
      return NextResponse.json(
        { error: "Invalid verification code. Please check your authenticator app and try again." },
        { status: 400 }
      );
    }

    // Ensure secret is stored envelope-encrypted
    const encryptedSecret = encryptMfaSecret(plainSecret);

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

    const updateData: any = {
      mfaEnabled: true,
      mfaTotpEnabled: true,
      mfaSecretEncrypted: encryptedSecret,
      mfaSecret: plainSecret, // backward compatibility
      mfaPendingSecretEncrypted: null,
      mfaPendingSecret: null,
      totpLastUsedCounter: replayCheck.counter,
      mfaPreferredMethod: user.mfaPreferredMethod || "TOTP",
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
        reason: "User enabled TOTP authenticator two-factor authentication",
        performedByAdminId: user.id,
      },
    });

    // If this was completed from a setupToken (mandatory staff lockout), grant full session now!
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
      message: "Two-factor authentication successfully enabled.",
      recoveryCodes: generatedRecoveryCodes,
      sessionGranted,
      redirectTo: isPlatformStaffRole(user.role) ? "/admin" : "/",
    });
  } catch (err: any) {
    console.error("MFA enable error:", err);
    return NextResponse.json(
      { error: "Failed to enable two-factor authentication." },
      { status: 500 }
    );
  }
}
