import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuthenticatedUser, verifyPassword } from "@/lib/auth-server";
import { isPlatformStaffRole } from "@/lib/types";
import { revokeDesktopDevice } from "@/lib/desktop-auth";

export const dynamic = "force-dynamic";

/**
 * GET /api/auth/desktop-devices
 * Returns the list of authorized and recently revoked Desktop Control Center devices for the authenticated user.
 */
export async function GET() {
  const { user, error } = await requireAuthenticatedUser();
  if (error || !user) {
    return NextResponse.json({ error: error || "UNAUTHENTICATED" }, { status: 401 });
  }

  // Desktop Control Center is strictly for staff-bearing accounts
  if (!isPlatformStaffRole(user.role)) {
    return NextResponse.json({ devices: [], isStaff: false });
  }

  try {
    const devices = await prisma.desktopDevice.findMany({
      where: { userId: user.id },
      orderBy: { lastSeenAt: "desc" },
      select: {
        id: true,
        clientDeviceId: true,
        deviceLabel: true,
        osVersion: true,
        appVersion: true,
        status: true,
        lastSeenAt: true,
        createdAt: true,
        revokedAt: true,
        revokedReason: true,
      },
    });

    const formatted = devices.map((d) => ({
      id: d.id,
      clientDeviceId: d.clientDeviceId ? `${d.clientDeviceId.slice(0, 8)}...${d.clientDeviceId.slice(-4)}` : "Unknown",
      deviceLabel: d.deviceLabel || "Windows Workstation",
      osVersion: d.osVersion || "Windows",
      appVersion: d.appVersion || "1.2.3",
      status: d.status as "ACTIVE" | "REVOKED",
      isActive: d.status === "ACTIVE",
      lastSeenAt: d.lastSeenAt,
      enrolledAt: d.createdAt,
      revokedAt: d.revokedAt,
      revokedReason: d.revokedReason,
    }));

    return NextResponse.json({
      devices: formatted,
      isStaff: true,
      activeCount: formatted.filter((d) => d.isActive).length,
    });
  } catch (err: any) {
    console.error("Fetch desktop devices error:", err);
    return NextResponse.json({ error: "Failed to fetch desktop devices." }, { status: 500 });
  }
}

/**
 * DELETE /api/auth/desktop-devices
 * Remotely revokes an authorized Desktop Control Center installation.
 * Requires device ownership validation and step-up MFA/password verification.
 */
export async function DELETE(req: Request) {
  const { user, session: authSession, error } = await requireAuthenticatedUser();
  if (error || !user) {
    return NextResponse.json({ error: error || "UNAUTHENTICATED" }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const deviceId = body?.deviceId;
    const mfaCode = body?.mfaCode;
    const password = body?.password;

    if (!deviceId || typeof deviceId !== "string") {
      return NextResponse.json({ error: "Device ID is required." }, { status: 400 });
    }

    // Verify ownership
    const targetDevice = await prisma.desktopDevice.findFirst({
      where: {
        id: deviceId,
        userId: user.id,
      },
    });

    if (!targetDevice) {
      return NextResponse.json(
        { error: "Target desktop device not found or not owned by account." },
        { status: 404 }
      );
    }

    // Sensitive security action: enforce step-up MFA verification
    const { verifyStepUpMfa } = await import("@/lib/mfa-policy");
    const stepUp = await verifyStepUpMfa(user, authSession || {}, mfaCode);

    if (!stepUp.allowed) {
      // Allow password fallback if provided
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
            error: stepUp.error || "Recent two-factor verification or password is required to revoke desktop access.",
            code: stepUp.code || "STEP_UP_MFA_REQUIRED",
          },
          { status: 403 }
        );
      }
    }

    // Atomically revoke desktop device
    await revokeDesktopDevice(user.id, targetDevice.id, "USER_REVOKED_REMOTE_FROM_WEB");

    // Record security audit event
    await prisma.auditLog.create({
      data: {
        action: "DESKTOP_DEVICE_REVOKED",
        userId: user.id,
        metadata: JSON.stringify({
          deviceId: targetDevice.id,
          deviceLabel: targetDevice.deviceLabel,
          revokedAt: new Date().toISOString(),
          revokedBy: user.email || user.id,
        }),
      },
    });

    return NextResponse.json({
      success: true,
      message: `Access for ${targetDevice.deviceLabel} has been revoked.`,
      deviceId: targetDevice.id,
    });
  } catch (err: any) {
    console.error("Revoke desktop device error:", err);
    return NextResponse.json(
      { error: "Failed to revoke desktop device." },
      { status: 500 }
    );
  }
}
