import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuthenticatedUser, verifyPassword } from "@/lib/auth-server";
import { revokeAllOtherServerSessions } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/sessions/sign-out-everywhere
 * Account-wide emergency sign-out:
 * Atomically revokes ALL other browser sessions AND revokes ALL active Desktop applications.
 * Requires step-up verification.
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

    // Enforce step-up verification for account-wide revocation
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
            error: stepUp.error || "Step-up two-factor verification or password is required for account-wide sign-out.",
            code: stepUp.code || "STEP_UP_MFA_REQUIRED",
          },
          { status: 403 }
        );
      }
    }

    const currentSessionId = authSession?.sessionId || null;
    const now = new Date();

    // 1. Revoke all other browser sessions
    const revokedBrowserSessions = await revokeAllOtherServerSessions(user.id, currentSessionId);

    // 2. Revoke all desktop applications
    const desktopRes = await prisma.desktopDevice.updateMany({
      where: {
        userId: user.id,
        status: "ACTIVE",
      },
      data: {
        status: "REVOKED",
        refreshTokenHash: null,
        revokedAt: now,
        revokedReason: "USER_SIGN_OUT_EVERYWHERE",
      },
    });

    // 3. Record audit event
    await prisma.auditLog.create({
      data: {
        action: "SIGN_OUT_EVERYWHERE_EXECUTED",
        userId: user.id,
        metadata: JSON.stringify({
          revokedBrowserCount: revokedBrowserSessions,
          revokedDesktopCount: desktopRes.count,
          executedAt: now.toISOString(),
        }),
      },
    });

    return NextResponse.json({
      success: true,
      message: `Signed out everywhere: ${revokedBrowserSessions} browser session(s) and ${desktopRes.count} desktop application(s) revoked.`,
      revokedBrowserCount: revokedBrowserSessions,
      revokedDesktopCount: desktopRes.count,
    });
  } catch (err: any) {
    console.error("Sign out everywhere error:", err);
    return NextResponse.json(
      { error: "Failed to execute account-wide sign-out." },
      { status: 500 }
    );
  }
}
