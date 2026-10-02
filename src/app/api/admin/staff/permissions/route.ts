import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireSuperAdmin, getEffectivePermissions } from "@/lib/permissions/service";
import {
  ALL_PERMISSIONS,
  PERMISSION_CATEGORIES,
  OWNER_ONLY_PERMISSIONS,
  DEFAULT_ROLE_PERMISSIONS,
} from "@/lib/permissions/registry";
import { PlatformStaffRole } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { searchParams } = new URL(req.url);
    const targetUserId = searchParams.get("userId");

    // Fetch custom role permissions stored in DB
    const dbRolePermissions = await prisma.rolePermission.findMany();

    // Map role defaults by role
    const roles: PlatformStaffRole[] = ["PLATFORM_ADMIN", "BILLING_ADMIN", "SUPPORT_AGENT"];
    const rolePermissionsMap: Record<string, Record<string, boolean>> = {};

    for (const r of roles) {
      rolePermissionsMap[r] = {};
      const defaults = DEFAULT_ROLE_PERMISSIONS[r] || [];
      for (const p of ALL_PERMISSIONS) {
        // Base is in defaults
        rolePermissionsMap[r][p.id] = defaults.includes(p.id);
      }
    }

    // Apply DB customizations
    for (const rp of dbRolePermissions) {
      if (rolePermissionsMap[rp.role]) {
        rolePermissionsMap[rp.role][rp.permission] = rp.enabled;
      }
    }

    let userOverrides: Array<{ permissionKey: string; effect: string }> = [];
    let userEffectivePermissions: string[] = [];
    let targetUserInfo = null;

    if (targetUserId) {
      const targetUser = await prisma.user.findUnique({
        where: { id: targetUserId },
        select: { id: true, name: true, email: true, role: true },
      });

      if (targetUser) {
        targetUserInfo = targetUser;
        const overrides = await prisma.staffPermissionOverride.findMany({
          where: { userId: targetUserId },
        });
        userOverrides = overrides.map((o) => ({
          permissionKey: o.permission,
          effect: o.effect,
          reason: o.reason,
        }));
        const eff = await getEffectivePermissions(targetUserId);
        userEffectivePermissions = Object.keys(eff.permissions).filter((k) => eff.permissions[k]);
      }
    }

    return NextResponse.json({
      success: true,
      categories: PERMISSION_CATEGORIES,
      allPermissions: ALL_PERMISSIONS.map((p) => ({
        key: p.id,
        label: p.label,
        description: p.description,
        category: p.category,
        isOwnerOnly: p.isOwnerOnly,
      })),
      ownerOnlyPermissions: OWNER_ONLY_PERMISSIONS,
      roleDefaults: rolePermissionsMap,
      targetUser: targetUserInfo,
      userOverrides,
      userEffectivePermissions,
    });
  } catch (err: any) {
    console.error("[Get Permissions Error]:", err);
    return NextResponse.json({ error: "Failed to load permissions configuration" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json().catch(() => ({}));
    const { type, role, userId, permissionKey, enabled, effect, reason } = body;

    // 0. Reset All Individual Overrides
    if (type === "RESET_ALL_OVERRIDES") {
      if (!userId) {
        return NextResponse.json({ error: "User ID is required" }, { status: 400 });
      }

      const targetUser = await prisma.user.findUnique({
        where: { id: userId },
      });

      if (!targetUser) {
        return NextResponse.json({ error: "Target staff user not found" }, { status: 404 });
      }

      if (targetUser.role === "SUPER_ADMIN") {
        return NextResponse.json(
          { error: "Super Admin already possesses absolute platform authority and cannot have individual overrides." },
          { status: 400 }
        );
      }

      await prisma.staffPermissionOverride.deleteMany({
        where: { userId },
      });

      await prisma.auditLog.create({
        data: {
          action: "STAFF_OVERRIDES_RESET_ALL",
          userId: auth.user.id,
          metadata: JSON.stringify({
            targetUserId: userId,
            targetEmail: targetUser.email,
          }),
        },
      });

      const eff = await getEffectivePermissions(userId);
      const updatedEffective = Object.keys(eff.permissions).filter((k) => eff.permissions[k]);

      return NextResponse.json({
        success: true,
        message: "All individual permission overrides have been reset to role defaults.",
        effectivePermissions: updatedEffective,
      });
    }

    // Reject tampering with OWNER_ONLY permissions
    if (OWNER_ONLY_PERMISSIONS.includes(permissionKey)) {
      return NextResponse.json(
        { error: "Owner-only permissions cannot be modified, granted, or delegated." },
        { status: 403 }
      );
    }

    // 1. Update Role Default
    if (type === "ROLE_DEFAULT") {
      const validRoles: PlatformStaffRole[] = ["PLATFORM_ADMIN", "BILLING_ADMIN", "SUPPORT_AGENT"];
      if (!validRoles.includes(role)) {
        return NextResponse.json({ error: "Invalid role specified" }, { status: 400 });
      }

      await prisma.rolePermission.upsert({
        where: {
          role_permission: {
            role,
            permission: permissionKey,
          },
        },
        update: {
          enabled: Boolean(enabled),
        },
        create: {
          role,
          permission: permissionKey,
          enabled: Boolean(enabled),
        },
      });

      await prisma.auditLog.create({
        data: {
          action: "ROLE_PERMISSION_UPDATED",
          userId: auth.user.id,
          metadata: JSON.stringify({
            role,
            permissionKey,
            enabled: Boolean(enabled),
          }),
        },
      });

      return NextResponse.json({
        success: true,
        message: `Role default for ${role} updated successfully.`,
      });
    }

    // 2. Update Individual Staff Override
    if (type === "USER_OVERRIDE") {
      if (!userId) {
        return NextResponse.json({ error: "User ID is required for user override" }, { status: 400 });
      }

      const targetUser = await prisma.user.findUnique({
        where: { id: userId },
      });

      if (!targetUser) {
        return NextResponse.json({ error: "Target staff user not found" }, { status: 404 });
      }

      if (targetUser.role === "SUPER_ADMIN") {
        return NextResponse.json(
          { error: "Super Admin already possesses absolute platform authority and cannot have individual overrides." },
          { status: 400 }
        );
      }

      if (effect === "DEFAULT") {
        // Remove the override
        await prisma.staffPermissionOverride.deleteMany({
          where: {
            userId,
            permission: permissionKey,
          },
        });
      } else if (effect === "ALLOW" || effect === "DENY") {
        await prisma.staffPermissionOverride.upsert({
          where: {
            userId_permission: {
              userId,
              permission: permissionKey,
            },
          },
          update: {
            effect,
            reason: typeof reason === "string" ? reason.trim() : undefined,
          },
          create: {
            userId,
            permission: permissionKey,
            effect,
            reason: typeof reason === "string" ? reason.trim() : null,
            createdByAdminId: auth.user.id,
          },
        });
      } else {
        return NextResponse.json(
          { error: "Invalid effect. Must be ALLOW, DENY, or DEFAULT." },
          { status: 400 }
        );
      }

      await prisma.auditLog.create({
        data: {
          action: "STAFF_OVERRIDE_UPDATED",
          userId: auth.user.id,
          metadata: JSON.stringify({
            targetUserId: userId,
            targetEmail: targetUser.email,
            permissionKey,
            effect,
            reason: reason || null,
          }),
        },
      });

      const eff = await getEffectivePermissions(userId);
      const updatedEffective = Object.keys(eff.permissions).filter((k) => eff.permissions[k]);

      return NextResponse.json({
        success: true,
        message: `Staff override updated.`,
        effectivePermissions: updatedEffective,
      });
    }

    return NextResponse.json({ error: "Invalid update type specified" }, { status: 400 });
  } catch (err: any) {
    console.error("[Update Permissions Error]:", err);
    return NextResponse.json({ error: "Failed to update permissions" }, { status: 500 });
  }
}
