import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuthenticatedUser, verifyPassword } from "@/lib/auth-server";
import { generateRecoveryCodes } from "@/lib/mfa-recovery";
import { RATE_LIMIT_CONFIGS, rateLimit } from "@/lib/rate-limit";
import { verifyStepUpMfa } from "@/lib/mfa-policy";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/mfa/recovery-codes
 * Generates and returns a fresh batch of ten 64-bit single-use recovery codes
 * after reauthenticating with password. Invalidates all prior recovery codes.
 */
export async function POST(req: Request) {
  const { user: sessionUser, error } = await requireAuthenticatedUser();
  if (error || !sessionUser) {
    return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
  }

  // Rate limit: max 5 requests per 15 minutes
  const rl = await rateLimit(`mfa-recovery-gen:${sessionUser.id}`, {
    windowMs: 15 * 60 * 1000,
    max: 5,
  });
  if (!rl.success) {
    return NextResponse.json(
      { error: "Too many recovery code requests. Please wait a few minutes." },
      { status: 429 }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const { password, mfaCode } = body;

    if (!password) {
      return NextResponse.json(
        { error: "Current password is required to generate new recovery codes." },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: sessionUser.id },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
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

    // Enforce Step-Up MFA Verification: Recent MFA verification (<5m) or fresh mfaCode required
    const stepUp = await verifyStepUpMfa(user, sessionUser, mfaCode);
    if (!stepUp.allowed) {
      return NextResponse.json(
        { error: stepUp.error, code: stepUp.code || "STEP_UP_MFA_REQUIRED" },
        { status: 403 }
      );
    }

    // Generate 10 high-entropy 64-bit recovery codes
    const { plainCodes, hashedCodes } = await generateRecoveryCodes(10);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        mfaRecoveryCodes: JSON.stringify(hashedCodes),
        mfaRecoveryCodesGeneratedAt: new Date(),
      },
    });

    await prisma.accountAction.create({
      data: {
        userId: user.id,
        action: "MFA_RECOVERY_CODES_REGENERATED",
        reason: "User regenerated recovery codes",
        performedByAdminId: user.id,
      },
    });

    return NextResponse.json({
      success: true,
      recoveryCodes: plainCodes,
      message: "Ten fresh single-use recovery codes generated. Please store them securely.",
    });
  } catch (err: any) {
    console.error("recovery codes generation error:", err);
    return NextResponse.json(
      { error: "Failed to generate recovery codes." },
      { status: 500 }
    );
  }
}
