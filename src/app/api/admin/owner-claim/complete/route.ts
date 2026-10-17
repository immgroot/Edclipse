import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";
import { verifyTotpToken, verifyTotpWithReplayCheck } from "@/lib/mfa";
import { encryptMfaSecret } from "@/lib/mfa-crypto";
import { generateRecoveryCodes } from "@/lib/mfa-recovery";
import { hashPassword, setSessionCookie } from "@/lib/auth";
import { assertNoSuperAdminConflict } from "@/lib/permissions/service";
import { createServerSession } from "@/lib/session";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rl = await rateLimit(`owner-claim-complete:${ip}`, RATE_LIMIT_CONFIGS.mfa);
    if (!rl.success) {
      return NextResponse.json(
        { error: "Too many attempts. Please wait a minute before retrying." },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { email, verificationCode, newPassword, mfaSecret, totpCode } = body;

    if (!email || !verificationCode || !newPassword || !mfaSecret || !totpCode) {
      return NextResponse.json(
        { error: "All fields are required to complete owner claim." },
        { status: 400 }
      );
    }

    const normalizedEmail = String(email).toLowerCase().trim();

    // 1. Password strength validation
    if (typeof newPassword !== "string" || newPassword.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters long." },
        { status: 400 }
      );
    }

    // 2. Locate admin user with pending claim
    const adminUser = await prisma.user.findFirst({
      where: {
        ownerClaimPendingEmail: normalizedEmail,
      },
    });

    if (!adminUser) {
      return NextResponse.json(
        { error: "No pending claim found for this email address. Please start claim again." },
        { status: 404 }
      );
    }

    if (adminUser.superAdminClaimedAt || adminUser.role === "SUPER_ADMIN" || adminUser.role === "FOUNDER") {
      const auth = await requireStaffCapability40("security.founder.transfer.complete");
      if (!auth.authorized) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
      }
      return NextResponse.json(
        { error: "Platform owner has already been claimed." },
        { status: 400 }
      );
    }

    if (!adminUser.ownerClaimTokenHash || !adminUser.ownerClaimExpiresAt) {
      return NextResponse.json(
        { error: "No active verification code found. Please request a new code." },
        { status: 400 }
      );
    }

    if (new Date() > adminUser.ownerClaimExpiresAt) {
      return NextResponse.json(
        { error: "Verification code has expired. Please request a new code." },
        { status: 400 }
      );
    }

    // 3. Verify 6-digit email verification code
    const isCodeValid = await bcrypt.compare(
      String(verificationCode).trim(),
      adminUser.ownerClaimTokenHash
    );

    if (!isCodeValid) {
      return NextResponse.json(
        { error: "Invalid email verification code. Please check your inbox." },
        { status: 400 }
      );
    }

    // 4. Verify TOTP code against the provided secret with replay defense
    const replayCheck = verifyTotpWithReplayCheck(mfaSecret, String(totpCode).trim(), null);
    if (!replayCheck.valid) {
      return NextResponse.json(
        { error: "Invalid two-factor authentication code. Please ensure your device clock is synchronized." },
        { status: 400 }
      );
    }

    // 5. Check if another SUPER_ADMIN exists
    await assertNoSuperAdminConflict(prisma, adminUser.id);

    // 6. Generate 10 single-use recovery codes
    const { plainCodes, hashedCodes } = await generateRecoveryCodes(10);
    const passwordHash = await hashPassword(newPassword);

    // 7. Atomic database update
    const updatedUser = await prisma.$transaction(async (tx) => {
      // Re-check single super admin invariant inside transaction
      await assertNoSuperAdminConflict(tx as any, adminUser.id);

      const updated = await tx.user.update({
        where: { id: adminUser.id },
        data: {
          role: "SUPER_ADMIN",
          email: normalizedEmail,
          passwordHash,
          mfaSecret,
          mfaSecretEncrypted: encryptMfaSecret(mfaSecret),
          mfaEnabled: true,
          mfaTotpEnabled: true,
          mfaPreferredMethod: "TOTP",
          totpLastUsedCounter: replayCheck.counter,
          mfaRecoveryCodes: JSON.stringify(hashedCodes),
          mfaRecoveryCodesGeneratedAt: new Date(),
          superAdminClaimedAt: new Date(),
          ownerClaimPendingEmail: null,
          ownerClaimTokenHash: null,
          ownerClaimExpiresAt: null,
          mustChangePassword: false,
          sessionVersion: { increment: 1 },
          lastLoginAt: new Date(),
        },
      });

      await tx.auditLog.create({
        data: {
          action: "SUPER_ADMIN_CLAIM_COMPLETED",
          userId: adminUser.id,
          metadata: JSON.stringify({
            email: normalizedEmail,
            claimedAt: new Date().toISOString(),
          }),
        },
      });

      return updated;
    });

    // 8. Invalidate previous sessions and establish fresh Super Admin session with MFA assurance
    const serverSession = await createServerSession(updatedUser.id, req);
    await setSessionCookie({
      userId: updatedUser.id,
      email: updatedUser.email,
      role: "SUPER_ADMIN",
      name: updatedUser.name || "Super Admin",
      status: updatedUser.status as any,
      sessionVersion: updatedUser.sessionVersion,
      sessionId: serverSession.sessionId,
      sessionToken: serverSession.sessionToken,
      mfaVerified: true,
      authTime: Math.floor(Date.now() / 1000),
    });

    return NextResponse.json({
      success: true,
      message: "Platform owner identity claimed successfully.",
      plainRecoveryCodes: plainCodes,
      redirectTo: "/admin",
    });
  } catch (error: any) {
    console.error("[Owner Claim Complete Error]:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to complete owner claim." },
      { status: 500 }
    );
  }
}
