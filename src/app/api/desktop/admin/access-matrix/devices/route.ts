import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireDesktopStaff, listDesktopDevices } from "@/lib/desktop-auth";
import {
  DesktopDevicesResponse,
  DesktopDeviceItemDTO,
} from "@edclipse/contracts/rbac";

export const dynamic = "force-dynamic";

/**
 * GET /api/desktop/admin/access-matrix/devices
 *
 * Remote Trusted Device Manager inventory endpoint.
 * Provides platform-wide and staff-specific desktop device trust records,
 * registration details, last seen timestamps, and revocation statuses.
 *
 * Security & RBAC:
 * - Requires authenticated desktop staff session (`requireDesktopStaff`).
 * - Validates active device trust and non-suspended account standing.
 * - Requires `staff.roster.view` OR `staff.security.view` OR `commerce.matrix.view` capability (or SuperAdmin/Founder).
 * - Field-level privacy redaction: IP addresses masked unless caller has `staff.security.view`.
 * - Device refresh token hashes, credentials, and secrets are NEVER returned.
 * - Strictly read-only: mutations are forbidden and rejected.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireDesktopStaff(req);
    if (!auth.authorized || !auth.user) {
      return NextResponse.json(
        {
          success: false,
          error: auth.error || "UNAUTHORIZED",
          message: "Desktop staff authorization required.",
        },
        { status: auth.status || 401 }
      );
    }

    const isSuper =
      auth.user.role === "SUPER_ADMIN" ||
      auth.user.role === "FOUNDER" ||
      auth.user.superAdminClaimedAt != null;

    const hasViewPerm = Boolean(
      isSuper ||
      (auth.capabilities &&
        (auth.capabilities["staff.roster.view"] ||
          auth.capabilities["staff.security.view"] ||
          auth.capabilities["commerce.matrix.view"]))
    );

    if (!hasViewPerm) {
      return NextResponse.json(
        {
          success: false,
          error: "INSUFFICIENT_CAPABILITY",
          requiredCapability: "staff.roster.view",
          message: "Staff member lacks permission to view registered desktop devices.",
        },
        { status: 403 }
      );
    }

    const canViewSensitiveSecurity = Boolean(
      isSuper ||
      (auth.capabilities &&
        (auth.capabilities["staff.security.view"] ||
          auth.capabilities["security.audit.data.technical"]))
    );

    const { searchParams } = new URL(req.url);
    const userIdFilter = searchParams.get("userId") || undefined;
    const statusFilter = searchParams.get("status") || "ALL";
    const search = searchParams.get("search")?.toLowerCase().trim() || "";

    // Query devices from persistent store with memory fallback
    const rawDevices = await listDesktopDevices({
      userId: userIdFilter,
      status: statusFilter !== "ALL" ? statusFilter : undefined,
    });

    // Get user details for joined user names & emails
    const uniqueUserIds = Array.from(new Set(rawDevices.map((d) => d.userId)));
    const users = uniqueUserIds.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: uniqueUserIds } },
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          },
        })
      : [];

    const userMap = new Map(users.map((u) => [u.id, u]));

    let devices: DesktopDeviceItemDTO[] = rawDevices.map((d) => {
      const user = userMap.get(d.userId);
      return {
        id: d.id,
        userId: d.userId,
        userName: user?.name || null,
        userEmail: user?.email || null,
        userRole: user?.role || null,
        clientDeviceId: d.clientDeviceId,
        deviceLabel: d.deviceLabel || "Windows Workstation",
        osVersion: d.osVersion,
        appVersion: d.appVersion,
        ipAddress: canViewSensitiveSecurity ? d.ipAddress : "[REDACTED]",
        status: d.status,
        lastSeenAt: d.lastSeenAt ? new Date(d.lastSeenAt).toISOString() : new Date().toISOString(),
        createdAt: d.createdAt ? new Date(d.createdAt).toISOString() : new Date().toISOString(),
        revokedAt: d.revokedAt ? new Date(d.revokedAt).toISOString() : null,
        revokedReason: d.revokedReason || null,
      };
    });

    if (search) {
      devices = devices.filter((d) => {
        const matchesLabel = d.deviceLabel.toLowerCase().includes(search);
        const matchesName = d.userName ? d.userName.toLowerCase().includes(search) : false;
        const matchesEmail = d.userEmail ? d.userEmail.toLowerCase().includes(search) : false;
        const matchesClient = d.clientDeviceId.toLowerCase().includes(search);
        return matchesLabel || matchesName || matchesEmail || matchesClient;
      });
    }

    const activeCount = devices.filter((d) => d.status === "ACTIVE").length;
    const revokedCount = devices.filter((d) => d.status === "REVOKED").length;

    const response: DesktopDevicesResponse = {
      success: true,
      devices,
      total: devices.length,
      activeCount,
      revokedCount,
    };

    return NextResponse.json(response);
  } catch (err: any) {
    console.error("[Desktop Admin Devices] Error:", err);
    return NextResponse.json(
      {
        success: false,
        error: "INTERNAL_ERROR",
        message: "Failed to retrieve desktop device inventory.",
        devices: [],
        total: 0,
        activeCount: 0,
        revokedCount: 0,
      },
      { status: 500 }
    );
  }
}

export async function POST() {
  return NextResponse.json(
    {
      success: false,
      error: "METHOD_NOT_ALLOWED",
      message: "Phase 2.6 is strictly read-only. Device mutations and remote revocations are forbidden.",
    },
    { status: 405 }
  );
}

export async function PATCH() {
  return NextResponse.json(
    {
      success: false,
      error: "METHOD_NOT_ALLOWED",
      message: "Phase 2.6 is strictly read-only. Device mutations and remote revocations are forbidden.",
    },
    { status: 405 }
  );
}

export async function DELETE() {
  return NextResponse.json(
    {
      success: false,
      error: "METHOD_NOT_ALLOWED",
      message: "Phase 2.6 is strictly read-only. Device mutations and remote revocations are forbidden.",
    },
    { status: 405 }
  );
}
