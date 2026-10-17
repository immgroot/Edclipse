import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuthenticatedUser } from "@/lib/auth-server";
import { verifyMfaSetupToken } from "@/lib/tokens";
import { getUserMfaPolicy } from "@/lib/mfa-policy";

export const dynamic = "force-dynamic";

/**
 * GET /api/auth/mfa/status
 * Returns comprehensive MFA configuration status, policy state, grace period deadline,
 * and remaining recovery code counts.
 */
export async function GET(req: Request) {
  try {
    let targetUserId: string | null = null;

    // Check optional setupToken in Authorization or query header
    const authHeader = req.headers.get("authorization");
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.slice(7).trim();
      const setup = await verifyMfaSetupToken(token);
      if (setup) {
        targetUserId = setup.userId;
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

    const user = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        mfaEnabled: true,
        mfaTotpEnabled: true,
        mfaEmailEnabled: true,
        mfaSecretEncrypted: true,
        mfaSecret: true,
        mfaPreferredMethod: true,
        mfaEnforcementDeadline: true,
        mfaRecoveryCodes: true,
        createdAt: true,
      },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const policy = getUserMfaPolicy(user);

    let recoveryCodesCount = 0;
    if (user.mfaRecoveryCodes) {
      try {
        const parsed = JSON.parse(user.mfaRecoveryCodes);
        if (Array.isArray(parsed)) {
          recoveryCodesCount = parsed.length;
        }
      } catch {
        recoveryCodesCount = 0;
      }
    }

    const hasTotp = Boolean(
      user.mfaTotpEnabled ||
      (user.mfaSecretEncrypted && user.mfaSecretEncrypted.length > 0) ||
      (user.mfaSecret && user.mfaSecret.length > 0) ||
      (user.mfaEnabled && !user.mfaEmailEnabled)
    );

    return NextResponse.json({
      success: true,
      userId: user.id,
      email: user.email,
      role: user.role,
      mfaEnabled: policy.mfaConfigured,
      mfaTotpEnabled: hasTotp,
      mfaEmailEnabled: Boolean(user.mfaEmailEnabled),
      mfaPreferredMethod: policy.preferredMethod,
      activeMethods: policy.activeMethods,
      policy: {
        status: policy.status,
        isStaff: policy.isStaff,
        isFounderOrAdmin: policy.isFounderOrAdmin,
        mfaRequired: policy.mfaRequired,
        daysRemaining: policy.daysRemaining,
        deadline: policy.deadline?.toISOString() || null,
      },
      recoveryCodesCount,
    });
  } catch (err: any) {
    console.error("mfa status error:", err);
    return NextResponse.json(
      { error: "Failed to resolve MFA status." },
      { status: 500 }
    );
  }
}
