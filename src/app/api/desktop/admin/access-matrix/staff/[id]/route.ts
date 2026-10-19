import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireDesktopStaff, listDesktopDevices } from "@/lib/desktop-auth";
import { isTruePlatformOwner } from "@/lib/permissions/service";
import { loadUserContext40 } from "@/lib/permissions/service-4-0";
import {
  evaluateAllEffectiveCapabilities40,
} from "@/lib/permissions/effective-4-0";
import {
  CAPABILITY_REGISTRY_4_0,
} from "@/lib/permissions/capability-registry-4-0";
import {
  DesktopStaffDetailResponse,
  StaffAccessProfileDTO,
  EffectiveCapabilityItemDTO,
  DesktopDeviceItemDTO,
  StaffOverrideDTO,
  StaffTemporaryGrantDTO,
  isStaffBearingAccount,
} from "@edclipse/contracts/rbac";

export const dynamic = "force-dynamic";

/**
 * GET /api/desktop/admin/access-matrix/staff/[id]
 *
 * Detailed Staff Profile & Effective Capability Matrix inspection endpoint.
 * Evaluates the authoritative RBAC 4.0 engine for the target staff member,
 * exposing canonical role defaults, explicit individual overrides, temporary grants,
 * branch ceilings, and registered desktop devices.
 *
 * Security & RBAC:
 * - Requires authenticated desktop staff session (`requireDesktopStaff`).
 * - Validates active device trust and non-suspended account standing.
 * - Requires `staff.roster.view` OR `commerce.matrix.view` capability (or SuperAdmin/Founder).
 * - Field-level privacy redaction: IP addresses masked unless caller has `staff.security.view`.
 * - Tokens and hashes are NEVER returned.
 * - Strictly read-only: mutations are forbidden and rejected.
 */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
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
          auth.capabilities["commerce.matrix.view"]))
    );

    if (!hasViewPerm) {
      return NextResponse.json(
        {
          success: false,
          error: "INSUFFICIENT_CAPABILITY",
          requiredCapability: "staff.roster.view",
          message: "Staff member lacks permission to view staff access profile.",
        },
        { status: 403 }
      );
    }

    const resolvedParams = await context.params;
    const targetUserId = resolvedParams?.id;

    if (!targetUserId || typeof targetUserId !== "string") {
      return NextResponse.json(
        {
          success: false,
          error: "INVALID_PARAMETERS",
          message: "A valid staff user ID is required.",
        },
        { status: 400 }
      );
    }

    const canViewSensitiveSecurity = Boolean(
      isSuper ||
      (auth.capabilities &&
        (auth.capabilities["staff.security.view"] ||
          auth.capabilities["security.audit.data.technical"]))
    );

    const now = new Date();

    // Fetch user details from DB
    const targetUser = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        staffStatus: true,
        staffRoleId: true,
        staffBranchId: true,
        mfaEnabled: true,
        superAdminClaimedAt: true,
        createdAt: true,
        lastLoginAt: true,
        staffBranch: {
          select: { id: true, code: true, name: true },
        },
        staffRole: {
          select: { id: true, code: true, name: true },
        },
        staffOverrides: {
          select: {
            id: true,
            permission: true,
            effect: true,
            reason: true,
            updatedAt: true,
          },
        },
        temporaryPermissions: {
          where: {
            status: "ACTIVE",
            expiresAt: { gt: now },
          },
          select: {
            id: true,
            permission: true,
            reason: true,
            expiresAt: true,
            createdAt: true,
            grantor: {
              select: { name: true, email: true },
            },
          },
        },
      },
    });

    if (!targetUser || !isStaffBearingAccount(targetUser as any)) {
      return NextResponse.json(
        {
          success: false,
          error: "NOT_FOUND",
          message: "Staff member not found.",
        },
        { status: 404 }
      );
    }

    // Load authoritative 4.0 context and evaluate all capabilities with traces
    const userCtx = await loadUserContext40(targetUserId);
    if (!userCtx) {
      return NextResponse.json(
        {
          success: false,
          error: "EVALUATION_ERROR",
          message: "Failed to load authoritative RBAC context for staff member.",
        },
        { status: 500 }
      );
    }

    const evalResult = evaluateAllEffectiveCapabilities40(userCtx, {
      includeExplanations: true,
    });

    const capabilityItems: EffectiveCapabilityItemDTO[] = CAPABILITY_REGISTRY_4_0.map((cap) => {
      const exp = evalResult.explanations?.[cap.id];
      const allowed = exp ? exp.allowed : false;
      const presentation = exp ? exp.presentation : "LOCKED";
      const reason = exp ? exp.reason : "DEFAULT_DENIED";
      const explanation = exp ? exp.explanation : "Denied by default.";
      const roleDefaultAllowed = exp?.adminTrace?.roleDefault === "ALLOW";
      const individualOverride = exp?.adminTrace?.individualOverride || "DEFAULT";
      const temporaryActive = Boolean(exp?.adminTrace?.temporaryActive);
      const isCeilingRestricted = Boolean(exp?.adminTrace?.isCeilingRestricted);

      return {
        id: cap.id,
        name: cap.name,
        description: cap.description,
        section: cap.section,
        page: cap.page,
        type: cap.type,
        sensitivity: cap.sensitivity,
        presentationPolicy: cap.presentationPolicy,
        allowed,
        presentation,
        reason,
        explanation,
        roleDefaultAllowed,
        individualOverride,
        temporaryActive,
        isCeilingRestricted,
        dependencies: cap.dependencies || [],
      };
    });

    // Query registered devices for target user
    const rawDevices = await listDesktopDevices({ userId: targetUserId });

    const devices: DesktopDeviceItemDTO[] = rawDevices.map((d) => ({
      id: d.id,
      userId: d.userId,
      userName: targetUser.name,
      userEmail: targetUser.email,
      userRole: targetUser.role,
      clientDeviceId: d.clientDeviceId,
      deviceLabel: d.deviceLabel || "Windows Workstation",
      osVersion: d.osVersion,
      appVersion: d.appVersion,
      ipAddress: canViewSensitiveSecurity ? d.ipAddress : "[REDACTED]",
      status: d.status,
      lastSeenAt: d.lastSeenAt ? new Date(d.lastSeenAt).toISOString() : null,
      createdAt: d.createdAt ? new Date(d.createdAt).toISOString() : new Date().toISOString(),
      revokedAt: d.revokedAt ? new Date(d.revokedAt).toISOString() : null,
      revokedReason: d.revokedReason || null,
    }));

    const overrides: StaffOverrideDTO[] = (targetUser.staffOverrides || []).map((o) => ({
      id: o.id,
      permission: o.permission,
      effect: o.effect as "ALLOW" | "DENY",
      reason: o.reason,
      createdAt: o.updatedAt ? o.updatedAt.toISOString() : undefined,
    }));

    const temporaryGrants: StaffTemporaryGrantDTO[] = (targetUser.temporaryPermissions || []).map((t) => ({
      id: t.id,
      capabilityId: t.permission,
      reason: t.reason,
      expiresAt: t.expiresAt.toISOString(),
      createdAt: t.createdAt ? t.createdAt.toISOString() : undefined,
      grantor: t.grantor,
    }));

    const allowedCount = capabilityItems.filter((c) => c.allowed).length;
    const lockedCount = capabilityItems.filter((c) => c.presentation === "LOCKED").length;
    const hiddenCount = capabilityItems.filter((c) => c.presentation === "HIDDEN").length;
    const activeDevicesCount = devices.filter((d) => d.status === "ACTIVE").length;

    const profile: StaffAccessProfileDTO = {
      user: {
        id: targetUser.id,
        name: targetUser.name,
        email: targetUser.email,
        role: targetUser.role,
        status: targetUser.status || "ACTIVE",
        staffStatus: targetUser.staffStatus || "ACTIVE",
        staffRole: targetUser.staffRole,
        staffBranch: targetUser.staffBranch,
        isPlatformOwner: isTruePlatformOwner(targetUser),
        mfaEnabled: Boolean(targetUser.mfaEnabled),
        superAdminClaimedAt: targetUser.superAdminClaimedAt
          ? targetUser.superAdminClaimedAt.toISOString()
          : null,
        createdAt: targetUser.createdAt.toISOString(),
        lastLoginAt: targetUser.lastLoginAt ? targetUser.lastLoginAt.toISOString() : null,
      },
      overrides,
      temporaryGrants,
      devices,
      capabilities: evalResult.capabilities,
      capabilityItems,
      summary: {
        totalCapabilities: capabilityItems.length,
        allowedCount,
        lockedCount,
        hiddenCount,
        overridesCount: overrides.length,
        temporaryGrantsCount: temporaryGrants.length,
        devicesCount: devices.length,
        activeDevicesCount,
      },
    };

    const response: DesktopStaffDetailResponse = {
      success: true,
      profile,
    };

    return NextResponse.json(response);
  } catch (err: any) {
    console.error("[Desktop Admin Staff Profile] Error:", err);
    return NextResponse.json(
      {
        success: false,
        error: "INTERNAL_ERROR",
        message: "Failed to retrieve staff access profile.",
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
      message: "Phase 2.6 is strictly read-only. Staff mutations are forbidden.",
    },
    { status: 405 }
  );
}

export async function PATCH() {
  return NextResponse.json(
    {
      success: false,
      error: "METHOD_NOT_ALLOWED",
      message: "Phase 2.6 is strictly read-only. Staff mutations are forbidden.",
    },
    { status: 405 }
  );
}

export async function DELETE() {
  return NextResponse.json(
    {
      success: false,
      error: "METHOD_NOT_ALLOWED",
      message: "Phase 2.6 is strictly read-only. Staff mutations are forbidden.",
    },
    { status: 405 }
  );
}
