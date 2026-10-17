import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuthenticatedUser, verifyPassword } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/desktop-devices/revoke-all
 * Remotely revokes all active Desktop Control Center devices for the authenticated staff user.
 * Requires step-up MFA or password confirmation.
 */
export async function POST(req: Request) {
  const { user, session: authSession, error } = await requireAuthenticatedUser();
  if (error || !user) {
    return NextResponse.json({ error: error || "UNAUTHENTICATED" }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const mfaCode = body?.mfaCode;
    const password = body?.password;

    // Enforce Step-Up MFA Verification
    const { verifyStepUpMfa } = await import("@/lib/mfa-policy");
    const stepUp = await verifyStepUpMfa(user, authSession || {}, mfaCode);

    if (!stepUp.allowed) {
      if (password && user.passwordHash) {
        const passOk = await verifyPassword(password, user.passwordHash);
        if (!passOk) {
          return NextResponse.json(
            { error: "Incorrect password. Verification failed.", code: "INCORRECT_CREDENTIALS" },
            { status: 403 }
          );
        }
      } else {
        return NextResponse.json(
          {
            error: stepUp.error || "Recent two-factor verification or password is required for this action.",
            code: stepUp.code || "STEP_UP_MFA_REQUIRED",
          },
          { status: 403 }
        );
      }
    }

    const now = new Date();
    const res = await prisma.desktopDevice.updateMany({
      where: {
        userId: user.id,
        status: "ACTIVE",
      },
      data: {
        status: "REVOKED",
        refreshTokenHash: null,
        revokedAt: now,
        revokedReason: "USER_REVOKED_ALL_DESKTOP_FROM_WEB",
      },
    });

    await prisma.auditLog.create({
      data: {
        action: "ALL_DESKTOP_DEVICES_REVOKED",
        userId: user.id,
        metadata: JSON.stringify({
          revokedCount: res.count,
          revokedAt: now.toISOString(),
          revokedBy: user.email || user.id,
        }),
      },
    });

    return NextResponse.json({
      success: true,
      message: `Successfully revoked access for ${res.count} desktop application(s).`,
      revokedCount: res.count,
    });
  } catch (err: any) {
    console.error("Revoke all desktop devices error:", err);
    return NextResponse.json(
      { error: "Failed to revoke all desktop devices." },
      { status: 500 }
    );
  }
}
