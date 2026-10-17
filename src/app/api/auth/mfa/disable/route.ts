import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuthenticatedUser, verifyPassword } from "@/lib/auth-server";
import { RATE_LIMIT_CONFIGS, rateLimit } from "@/lib/rate-limit";
import { canDisableMfaMethod, verifyStepUpMfa } from "@/lib/mfa-policy";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/mfa/disable
 * Disables a specified Two-Factor Authentication method after confirming the user's password.
 * Strictly prevents staff accounts subject to mandatory MFA from disabling their final active method.
 */
export async function POST(req: Request) {
  const { user: sessionUser, error } = await requireAuthenticatedUser();
  if (error || !sessionUser) {
    return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
  }

  // Rate limit: max 5 attempts per minute
  const rl = await rateLimit(`mfa-disable:${sessionUser.id}`, RATE_LIMIT_CONFIGS.mfa);
  if (!rl.success) {
    return NextResponse.json(
      { error: "Too many attempts. Please wait a minute before trying again." },
      { status: 429 }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const { password, method, mfaCode } = body;

    if (!password) {
      return NextResponse.json(
        { error: "Current password is required to modify two-factor authentication." },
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

    const targetMethod = (method ? String(method).toUpperCase() : "ALL") as "TOTP" | "EMAIL" | "ALL";

    // 1. Enforce Role-Based Mandatory MFA Security Rule
    if (targetMethod === "TOTP") {
      const check = canDisableMfaMethod(user, "TOTP");
      if (!check.allowed) {
        return NextResponse.json(
          { error: check.reason, code: "CANNOT_DISABLE_FINAL_MFA" },
          { status: 403 }
        );
      }
    } else if (targetMethod === "EMAIL") {
      const check = canDisableMfaMethod(user, "EMAIL");
      if (!check.allowed) {
        return NextResponse.json(
          { error: check.reason, code: "CANNOT_DISABLE_FINAL_MFA" },
          { status: 403 }
        );
      }
    } else {
      // Disabling ALL methods
      const checkTotp = canDisableMfaMethod(user, "TOTP");
      const checkEmail = canDisableMfaMethod(user, "EMAIL");
      if (!checkTotp.allowed || !checkEmail.allowed) {
        return NextResponse.json(
          {
            error:
              "Staff security policy requires mandatory Two-Factor Authentication. You cannot disable all MFA methods on a staff account.",
            code: "CANNOT_DISABLE_FINAL_MFA",
          },
          { status: 403 }
        );
      }
    }

    // 2. Perform safe method deactivation
    const updateData: any = {};

    if (targetMethod === "TOTP") {
      updateData.mfaTotpEnabled = false;
      updateData.mfaSecret = null;
      updateData.mfaSecretEncrypted = null;
      updateData.mfaPendingSecret = null;
      updateData.mfaPendingSecretEncrypted = null;
      updateData.totpLastUsedCounter = null;
      // If Email is still enabled, set preferred to EMAIL
      if (user.mfaEmailEnabled) {
        updateData.mfaPreferredMethod = "EMAIL";
        updateData.mfaEnabled = true;
      } else {
        updateData.mfaEnabled = false;
        updateData.mfaPreferredMethod = null;
      }
    } else if (targetMethod === "EMAIL") {
      updateData.mfaEmailEnabled = false;
      // If TOTP is still enabled, set preferred to TOTP
      if (user.mfaTotpEnabled || user.mfaSecretEncrypted || user.mfaSecret) {
        updateData.mfaPreferredMethod = "TOTP";
        updateData.mfaEnabled = true;
      } else {
        updateData.mfaEnabled = false;
        updateData.mfaPreferredMethod = null;
      }
    } else {
      // Disable ALL
      updateData.mfaEnabled = false;
      updateData.mfaTotpEnabled = false;
      updateData.mfaEmailEnabled = false;
      updateData.mfaSecret = null;
      updateData.mfaSecretEncrypted = null;
      updateData.mfaPendingSecret = null;
      updateData.mfaPendingSecretEncrypted = null;
      updateData.mfaPreferredMethod = null;
      updateData.totpLastUsedCounter = null;
    }

    await prisma.user.update({
      where: { id: user.id },
      data: updateData,
    });

    // If completely disabling all MFA, revoke trusted devices
    if (!updateData.mfaEnabled) {
      const { revokeAllTrustedDevices, clearTrustedDeviceCookie } = await import("@/lib/trusted-device");
      await revokeAllTrustedDevices(user.id, "MFA_DISABLED");
      await clearTrustedDeviceCookie();
    }

    await prisma.accountAction.create({
      data: {
        userId: user.id,
        action: "MFA_DISABLED",
        reason: `User disabled ${targetMethod} two-factor authentication`,
        performedByAdminId: user.id,
      },
    });

    return NextResponse.json({
      success: true,
      message: `Two-factor authentication method ${targetMethod} has been disabled.`,
      mfaEnabled: updateData.mfaEnabled,
    });
  } catch (err: any) {
    console.error("MFA disable error:", err);
    return NextResponse.json({ error: "Failed to disable two-factor authentication." }, { status: 500 });
  }
}
