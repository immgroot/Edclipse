import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  requireActiveUser,
  verifyPassword,
  hashPassword,
  setSessionCookie,
} from "@/lib/auth-server";

export async function POST(req: Request) {
  try {
    const { user, error } = await requireActiveUser();
    if (error || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const { currentPassword, newPassword, confirmNewPassword, totpCode } = body;

    if (!newPassword || newPassword.length < 8) {
      return NextResponse.json(
        { error: "New password must be at least 8 characters long." },
        { status: 400 }
      );
    }

    if (newPassword !== confirmNewPassword) {
      return NextResponse.json({ error: "New passwords do not match." }, { status: 400 });
    }

    // If user already has a passwordHash, verify current password
    if (user.passwordHash) {
      if (!currentPassword) {
        return NextResponse.json(
          { error: "Current password is required." },
          { status: 400 }
        );
      }
      const isValid = await verifyPassword(currentPassword, user.passwordHash);
      if (!isValid) {
        return NextResponse.json({ error: "Incorrect current password." }, { status: 400 });
      }
    }

    // If MFA is enabled, verify TOTP
    if (user.mfaEnabled && user.mfaSecret) {
      if (!totpCode) {
        return NextResponse.json(
          { error: "Two-factor authentication code is required.", requiresMfa: true },
          { status: 400 }
        );
      }
      const { verifyTotpToken } = await import("@/lib/mfa");
      const isTotpValid = verifyTotpToken(user.mfaSecret, String(totpCode).trim());
      if (!isTotpValid) {
        return NextResponse.json(
          { error: "Invalid two-factor authentication code." },
          { status: 400 }
        );
      }
    }

    const newHash = await hashPassword(newPassword);

    // Invalidate all trusted devices upon password change for account security
    const { revokeAllTrustedDevices, clearTrustedDeviceCookie } = await import("@/lib/trusted-device");
    await revokeAllTrustedDevices(user.id, "PASSWORD_CHANGED");
    await clearTrustedDeviceCookie();

    // Revoke all active desktop devices and previous browser sessions
    try {
      if ((prisma as any).desktopDevice?.updateMany) {
        await (prisma as any).desktopDevice.updateMany({
          where: { userId: user.id, status: "ACTIVE" },
          data: {
            status: "REVOKED",
            refreshTokenHash: null,
            revokedAt: new Date(),
            revokedReason: "PASSWORD_CHANGED",
          },
        });
      }
      await prisma.userSession.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: {
          revokedAt: new Date(),
          revokeReason: "PASSWORD_CHANGED",
        },
      });
    } catch {}

    // Update password, clear mustChangePassword, and increment sessionVersion
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: newHash,
        mustChangePassword: false,
        sessionVersion: { increment: 1 },
      },
    });

    // Re-issue cookie with updated sessionVersion
    await setSessionCookie({
      userId: updated.id,
      email: updated.email,
      role: updated.role as any,
      name: updated.name,
      status: updated.status as any,
      sessionVersion: updated.sessionVersion,
    });

    return NextResponse.json({ success: true, message: "Password updated successfully." });
  } catch (err) {
    console.error("Change password error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
