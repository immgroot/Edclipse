import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser, verifyPassword, setSessionCookie } from "@/lib/auth-server";
import { verifyTotpToken } from "@/lib/mfa";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rl = await rateLimit(`change-email:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rl.success) {
      return NextResponse.json(
        { error: "Too many attempts. Please try again shortly." },
        { status: 429 }
      );
    }

    const { user, error } = await requireActiveUser();
    if (error || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const { newEmail, password, totpCode } = body;

    if (!newEmail || typeof newEmail !== "string" || !newEmail.includes("@")) {
      return NextResponse.json(
        { error: "A valid new email address is required." },
        { status: 400 }
      );
    }

    const normalizedNewEmail = newEmail.toLowerCase().trim();

    if (normalizedNewEmail === user.email?.toLowerCase()) {
      return NextResponse.json(
        { error: "New email must be different from current email." },
        { status: 400 }
      );
    }

    // 1. Password confirmation
    if (!password) {
      return NextResponse.json(
        { error: "Current password is required to change email." },
        { status: 400 }
      );
    }

    if (user.passwordHash) {
      const isPasswordValid = await verifyPassword(password, user.passwordHash);
      if (!isPasswordValid) {
        return NextResponse.json(
          { error: "Incorrect current password." },
          { status: 400 }
        );
      }
    }

    // 2. TOTP MFA check if enabled
    if (user.mfaEnabled && user.mfaSecret) {
      if (!totpCode) {
        return NextResponse.json(
          { error: "Two-factor authentication code is required to change email.", requiresMfa: true },
          { status: 400 }
        );
      }
      const isTotpValid = verifyTotpToken(user.mfaSecret, String(totpCode).trim());
      if (!isTotpValid) {
        return NextResponse.json(
          { error: "Invalid two-factor authentication code." },
          { status: 400 }
        );
      }
    }

    // 3. Ensure email is not already taken
    const existing = await prisma.user.findUnique({
      where: { email: normalizedNewEmail },
    });
    if (existing && existing.id !== user.id) {
      return NextResponse.json(
        { error: "An account with this email address already exists." },
        { status: 409 }
      );
    }

    // 4. Update email
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        email: normalizedNewEmail,
        sessionVersion: { increment: 1 },
      },
    });

    // Invalidate trusted devices upon email change
    const { revokeAllTrustedDevices, clearTrustedDeviceCookie } = await import("@/lib/trusted-device");
    await revokeAllTrustedDevices(user.id, "EMAIL_CHANGED");
    await clearTrustedDeviceCookie();

    // 5. Log audit trail
    await prisma.auditLog.create({
      data: {
        action: "EMAIL_CHANGED",
        userId: user.id,
        metadata: JSON.stringify({
          oldEmail: user.email,
          newEmail: normalizedNewEmail,
          timestamp: new Date().toISOString(),
        }),
      },
    });

    // 6. Update session cookie
    await setSessionCookie({
      userId: updated.id,
      email: updated.email,
      role: updated.role as any,
      name: updated.name,
      status: updated.status as any,
      sessionVersion: updated.sessionVersion,
    });

    return NextResponse.json({
      success: true,
      message: "Email address successfully updated.",
      email: updated.email,
    });
  } catch (err: any) {
    console.error("[Change Email Error]:", err);
    return NextResponse.json(
      { error: "Failed to update email address." },
      { status: 500 }
    );
  }
}
