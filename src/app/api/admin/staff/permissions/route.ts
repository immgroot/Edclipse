import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  requireSuperAdmin,
  getEffectivePermissions,
  inspectPermission,
  simulateRoleChange,
  assertCanManageStaff,
} from "@/lib/permissions/service";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import {
  PERMISSION_REGISTRY,
  PERMISSION_CATEGORIES,
  OWNER_ONLY_PERMISSIONS,
  DISABLED_INVARIANT_PERMISSIONS,
  DEFAULT_ROLE_PERMISSIONS,
  DEFAULT_ROLE_PERMISSIONS_3_0,
  STAFF_ROLES_3_0,
  BRANCH_CEILINGS,
} from "@/lib/permissions/registry";
import {
  CAPABILITY_REGISTRY_4_0,
  BRANCH_CEILINGS_4_0,
  PERMANENT_INVARIANTS,
} from "@/lib/permissions/capability-registry-4-0";
import { loadUserContext40 } from "@/lib/permissions/service-4-0";
import { evaluateAllEffectiveCapabilities40 } from "@/lib/permissions/effective-4-0";
import { isSuperAdmin } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const auth = await requireStaffCapability40("staff.designer.view");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { searchParams } = new URL(req.url);
    if (searchParams.get("tree") === "true") {
      const treeAuth = await requireStaffCapability40("staff.designer.tree.browse");
      if (!treeAuth.authorized) {
        return NextResponse.json({ error: treeAuth.error }, { status: treeAuth.status });
      }
    }
    const targetUserId = searchParams.get("userId");

    // Fetch branches and roles from database
    const [branches, roles, dbRolePermissions] = await Promise.all([
      prisma.staffBranch.findMany({
        orderBy: { code: "asc" },
      }),
      prisma.staffRole.findMany({
        orderBy: [{ branchId: "asc" }, { hierarchyLevel: "asc" }],
      }),
      prisma.rolePermission.findMany(),
    ]);

    // Build role defaults map for all available roles
    const rolePermissionsMap: Record<string, Record<string, boolean>> = {};
    for (const r of roles) {
      rolePermissionsMap[r.code] = {};
      const defaults = DEFAULT_ROLE_PERMISSIONS[r.code] || [];
      for (const p of PERMISSION_REGISTRY) {
        rolePermissionsMap[r.code][p.id] = defaults.includes(p.id);
      }
    }

    // Apply DB customizations
    for (const rp of dbRolePermissions) {
      if (rolePermissionsMap[rp.role]) {
        rolePermissionsMap[rp.role][rp.permission] = rp.enabled;
      }
    }

    let userOverrides: Array<{ permissionKey: string; effect: string; reason?: string | null }> = [];
    let userEffectivePermissions: string[] = [];
    let userDetailsBreakdown: Record<string, any> = {};
    let targetUserInfo = null;

    if (targetUserId) {
      const targetUser = await prisma.user.findUnique({
        where: { id: targetUserId },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          staffStatus: true,
          staffBranch: { select: { id: true, code: true, name: true, ceilingJson: true } },
          staffRole: { select: { id: true, code: true, name: true, hierarchyLevel: true } },
        },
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

        const eff = await getEffectivePermissions(targetUserId, { includeDetails: true });
        userEffectivePermissions = Object.keys(eff.permissions).filter((k) => eff.permissions[k]);
        userDetailsBreakdown = eff.details || {};
      }
    }

    return NextResponse.json({
      success: true,
      categories: PERMISSION_CATEGORIES,
      allPermissions: PERMISSION_REGISTRY.map((p) => ({
        key: p.id,
        label: p.label,
        description: p.description,
        category: p.category,
        riskLevel: p.riskLevel,
        isOwnerOnly: p.isOwnerOnly,
        dependencies: p.dependencies || [],
      })),
      ownerOnlyPermissions: OWNER_ONLY_PERMISSIONS,
      branchCeilings: BRANCH_CEILINGS,
      branches: branches.map((b) => ({
        id: b.id,
        code: b.code,
        name: b.name,
        description: b.description,
        ceiling: b.ceilingJson ? JSON.parse(b.ceilingJson) : BRANCH_CEILINGS[b.code] || [],
      })),
      roles: roles.map((r) => ({
        id: r.id,
        code: r.code,
        name: r.name,
        branchId: r.branchId,
        hierarchyLevel: r.hierarchyLevel,
        isSystem: r.isSystemRole,
      })),
      roleDefaults: rolePermissionsMap,
      targetUser: targetUserInfo,
      userOverrides,
      userEffectivePermissions,
      userDetailsBreakdown,
    });
  } catch (err: any) {
    console.error("[Get Permissions Error]:", err);
    return NextResponse.json({ error: "Failed to load permissions configuration" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const { type, role, userId, permissionKey, enabled, effect, reason, updatedDefaults } = body;

    // A. Permission Inspection Endpoint
    if (type === "BROWSE_CAPABILITY_TREE") {
      const auth = await requireStaffCapability40("staff.designer.tree.browse");
      if (!auth.authorized) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
      }
      return NextResponse.json({ success: true });
    }

    if (type === "INSPECT_PERMISSION") {
      const auth = await requireStaffCapability40("staff.designer.trace_access");
      if (!auth.authorized) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
      }

      if (!userId || !permissionKey) {
        return NextResponse.json({ error: "userId and permissionKey are required" }, { status: 400 });
      }

      const detail = await inspectPermission(userId, permissionKey);
      return NextResponse.json({ success: true, detail });
    }

    // B. Role Change Simulator Endpoint
    if (type === "SIMULATE_ROLE_CHANGE") {
      const auth = await requireStaffCapability40("staff.designer.preview_simulate");
      if (!auth.authorized) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
      }

      if (!role) {
        return NextResponse.json({ error: "role is required" }, { status: 400 });
      }

      const explicitBranch = body.branchCode || body.previewBranch || null;
      try {
        const simulation = await simulateRoleChange(role, {
          previewBranch: explicitBranch,
          updatedDefaults: updatedDefaults || {},
        });
        return NextResponse.json({ success: true, simulation });
      } catch (err: any) {
        if (err.message?.includes("PREVIEW_BRANCH_REQUIRED")) {
          return NextResponse.json({ error: err.message }, { status: 400 });
        }
        throw err;
      }
    }

    // C. Reset All Individual Overrides
    if (type === "RESET_ALL_OVERRIDES") {
      const auth = await requireStaffCapability40("staff.designer.overrides.clear");
      if (!auth.authorized) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
      }

      if (!userId) {
        return NextResponse.json({ error: "User ID is required" }, { status: 400 });
      }

      const manageCheck = await assertCanManageStaff(auth.user.id, userId);
      if (!manageCheck.authorized) {
        return NextResponse.json({ error: manageCheck.error || "Cannot modify target staff member." }, { status: 403 });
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

      const eff = await getEffectivePermissions(userId, { includeDetails: true });
      const updatedEffective = Object.keys(eff.permissions).filter((k) => eff.permissions[k]);

      return NextResponse.json({
        success: true,
        message: "All individual permission overrides have been reset to role defaults.",
        effectivePermissions: updatedEffective,
        details: eff.details,
      });
    }

    // C2. Batch Individual Overrides Update (Staff & Permissions 3.4 Console Access Designer)
    if (type === "BATCH_USER_OVERRIDES") {
      const auth = await requireStaffCapability40("staff.designer.overrides.edit");
      if (!auth.authorized) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
      }

      if (!userId || !Array.isArray(body.overrides)) {
        return NextResponse.json({ error: "userId and overrides array are required." }, { status: 400 });
      }

      if (body.overrides.length === 0) {
        return NextResponse.json({ error: "Overrides array cannot be empty." }, { status: 400 });
      }

      if (body.overrides.length > 100) {
        return NextResponse.json({ error: "Batch overrides size exceeds maximum limit of 100." }, { status: 400 });
      }

      const manageCheck = await assertCanManageStaff(auth.user.id, userId);
      if (!manageCheck.authorized) {
        return NextResponse.json({ error: manageCheck.error || "Cannot modify target staff member." }, { status: 403 });
      }

      const targetUser = await prisma.user.findUnique({
        where: { id: userId },
        include: { staffBranch: true, staffRole: true },
      });

      if (!targetUser) {
        return NextResponse.json({ error: "Target staff user not found." }, { status: 404 });
      }

      if (
        targetUser.role === "SUPER_ADMIN" ||
        targetUser.role === "FOUNDER" ||
        targetUser.staffRole?.code === "FOUNDER" ||
        targetUser.superAdminClaimedAt !== null
      ) {
        return NextResponse.json(
          { error: "Platform Founder/Owner already possesses complete protected authority and cannot have individual overrides." },
          { status: 403 }
        );
      }

      const validKeys = new Set([
        ...CAPABILITY_REGISTRY_4_0.map((c) => c.id),
        ...PERMISSION_REGISTRY.map((p) => p.id),
      ]);
      const disabledInvariants = new Set([
        ...Array.from(PERMANENT_INVARIANTS),
        ...(DISABLED_INVARIANT_PERMISSIONS as readonly string[]),
      ]);
      const ownerOnly = new Set(OWNER_ONLY_PERMISSIONS);

      // Deduplicate overrides, keeping the last instruction per permissionKey
      const deduplicatedMap = new Map<string, { permissionKey: string; effect: "ALLOW" | "DENY" | "DEFAULT"; reason?: string }>();
      for (const item of body.overrides) {
        const permKey = typeof item?.permissionKey === "string" ? item.permissionKey : typeof item?.permission === "string" ? item.permission : "";
        if (!permKey) {
          return NextResponse.json({ error: "Each override item must specify a valid permissionKey string." }, { status: 400 });
        }
        if (item.effect !== "ALLOW" && item.effect !== "DENY" && item.effect !== "DEFAULT") {
          return NextResponse.json(
            { error: `Invalid effect '${item.effect}' for '${permKey}'. Must be ALLOW, DENY, or DEFAULT.` },
            { status: 400 }
          );
        }
        if (!validKeys.has(permKey)) {
          return NextResponse.json({ error: `Unknown permission: '${permKey}'.` }, { status: 400 });
        }
        if (ownerOnly.has(permKey) || disabledInvariants.has(permKey)) {
          return NextResponse.json(
            { error: `Protected Founder-only or invariant capability '${permKey}' cannot be granted or overridden.` },
            { status: 403 }
          );
        }
        deduplicatedMap.set(permKey, {
          permissionKey: permKey,
          effect: item.effect,
          reason: item.reason,
        });
      }

      const overridesList = Array.from(deduplicatedMap.values());

      // Actor privilege escalation check: Actor cannot grant permissions they do not possess unless Founder
      const actorIsOwner = isSuperAdmin(auth.user.role);
      if (!actorIsOwner) {
        const [actorEff, actorCtx] = await Promise.all([
          getEffectivePermissions(auth.user.id),
          loadUserContext40(auth.user.id),
        ]);
        const actorEff40 = actorCtx ? evaluateAllEffectiveCapabilities40(actorCtx) : null;

        for (const item of overridesList) {
          const has40 = Boolean(actorEff40?.capabilities[item.permissionKey]);
          const has34 = Boolean(actorEff.permissions[item.permissionKey]);
          if (item.effect === "ALLOW" && !has40 && !has34) {
            return NextResponse.json(
              { error: `Privilege escalation prevented: You cannot grant permission '${item.permissionKey}' because you do not hold it yourself.` },
              { status: 403 }
            );
          }
        }
      }

      // Branch ceiling check on target user for ALLOW
      let branchCode = targetUser.staffBranch?.code;
      if (!branchCode) {
        const r = targetUser.staffRole?.code || targetUser.role;
        if (r.startsWith("PLATFORM")) branchCode = "PLATFORM";
        else if (r.startsWith("BILLING") || r === "PAYMENTS_SPECIALIST") branchCode = "BILLING";
        else if (r.startsWith("SUPPORT") || r === "SENIOR_SUPPORT_AGENT") branchCode = "SUPPORT";
        else branchCode = "PLATFORM";
      }

      let targetCeiling: Set<string>;
      if (targetUser.staffBranch?.ceilingJson) {
        try {
          const parsed = JSON.parse(targetUser.staffBranch.ceilingJson);
          targetCeiling = new Set(Array.isArray(parsed) ? parsed : BRANCH_CEILINGS_4_0[branchCode] || BRANCH_CEILINGS[branchCode] || []);
        } catch {
          targetCeiling = new Set(BRANCH_CEILINGS_4_0[branchCode] || BRANCH_CEILINGS[branchCode] || []);
        }
      } else {
        targetCeiling = new Set(BRANCH_CEILINGS_4_0[branchCode] || BRANCH_CEILINGS[branchCode] || []);
      }

      for (const item of overridesList) {
        if (item.effect === "ALLOW" && !targetCeiling.has(item.permissionKey)) {
          return NextResponse.json(
            { error: `Permission '${item.permissionKey}' exceeds target user's branch ceiling (${targetUser.staffBranch?.name || branchCode}).` },
            { status: 403 }
          );
        }
      }

      await prisma.$transaction(async (tx) => {
        for (const item of overridesList) {
          if (item.effect === "DEFAULT") {
            await tx.staffPermissionOverride.deleteMany({
              where: {
                userId,
                permission: item.permissionKey,
              },
            });
          } else if (item.effect === "ALLOW" || item.effect === "DENY") {
            await tx.staffPermissionOverride.upsert({
              where: {
                userId_permission: {
                  userId,
                  permission: item.permissionKey,
                },
              },
              update: {
                effect: item.effect,
                reason: typeof item.reason === "string" ? item.reason.trim() : undefined,
              },
              create: {
                userId,
                permission: item.permissionKey,
                effect: item.effect,
                reason: typeof item.reason === "string" ? item.reason.trim() : null,
                createdByAdminId: auth.user.id,
              },
            });
          }
        }

        await tx.auditLog.create({
          data: {
            action: "STAFF_OVERRIDES_BATCH_UPDATED",
            userId: auth.user.id,
            metadata: JSON.stringify({
              targetUserId: userId,
              targetEmail: targetUser.email,
              overridesCount: overridesList.length,
              modifiedKeys: overridesList.map((o) => `${o.permissionKey}:${o.effect}`),
            }),
          },
        });
      });

      const eff = await getEffectivePermissions(userId, { includeDetails: true });
      const updatedEffective = Object.keys(eff.permissions).filter((k) => eff.permissions[k]);

      return NextResponse.json({
        success: true,
        message: `Successfully applied ${overridesList.length} permission override(s).`,
        effectivePermissions: updatedEffective,
        details: eff.details,
      });
    }

    // Reject tampering with OWNER_ONLY permissions
    if (permissionKey && OWNER_ONLY_PERMISSIONS.includes(permissionKey)) {
      return NextResponse.json(
        { error: "Owner-only permissions cannot be modified, granted, or delegated." },
        { status: 403 }
      );
    }

    // D. Update Role Default
    if (type === "ROLE_DEFAULT") {
      const auth = await requireStaffCapability40("staff.roles.ceilings.edit");
      if (!auth.authorized) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
      }

      if (!role || !permissionKey) {
        return NextResponse.json({ error: "Role and permissionKey are required" }, { status: 400 });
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

    // E. Update Individual Staff Override
    if (type === "USER_OVERRIDE") {
      const requiredCap = effect === "DEFAULT" ? "staff.designer.overrides.clear" : "staff.designer.overrides.edit";
      const auth = await requireStaffCapability40(requiredCap);
      if (!auth.authorized) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
      }

      if (!userId || !permissionKey) {
        return NextResponse.json({ error: "User ID and permissionKey are required for user override" }, { status: 400 });
      }

      const manageCheck = await assertCanManageStaff(auth.user.id, userId);
      if (!manageCheck.authorized) {
        return NextResponse.json({ error: manageCheck.error || "Cannot modify target staff member." }, { status: 403 });
      }

      const targetUser = await prisma.user.findUnique({
        where: { id: userId },
        include: { staffBranch: true, staffRole: true },
      });

      if (!targetUser) {
        return NextResponse.json({ error: "Target staff user not found" }, { status: 404 });
      }

      if (targetUser.role === "SUPER_ADMIN" || targetUser.role === "ADMIN" || targetUser.staffRole?.code === "FOUNDER") {
        return NextResponse.json(
          { error: "Platform Founder/Owner already possesses complete protected authority and cannot have individual overrides." },
          { status: 400 }
        );
      }

      if (OWNER_ONLY_PERMISSIONS.includes(permissionKey)) {
        return NextResponse.json(
          { error: "Protected Founder-only permissions cannot be granted to staff members." },
          { status: 403 }
        );
      }

      // STRICT CEILING CHECK FOR ALLOW OVERRIDES:
      // For canonical 3.0 roles, all 66 non-owner permissions are eligible.
      // For legacy non-canonical roles, enforce legacy branch ceiling as defense-in-depth.
      if (effect === "ALLOW") {
        const isCanonical = targetUser.staffRole?.code && (STAFF_ROLES_3_0 as readonly string[]).includes(targetUser.staffRole.code);

        if (!isCanonical) {
          let branchCode = targetUser.staffBranch?.code;
          if (!branchCode) {
            const r = targetUser.staffRole?.code || targetUser.role;
            if (r.startsWith("PLATFORM")) branchCode = "PLATFORM";
            else if (r.startsWith("BILLING") || r === "PAYMENTS_SPECIALIST") branchCode = "BILLING";
            else if (r.startsWith("SUPPORT") || r === "SENIOR_SUPPORT_AGENT") branchCode = "SUPPORT";
            else branchCode = "PLATFORM";
          }

          let ceilingAllowed = false;
          if (targetUser.staffBranch?.ceilingJson) {
            try {
              const parsed = JSON.parse(targetUser.staffBranch.ceilingJson);
              if (Array.isArray(parsed)) {
                ceilingAllowed = parsed.includes(permissionKey);
              }
            } catch {
              ceilingAllowed = (BRANCH_CEILINGS[branchCode] || []).includes(permissionKey);
            }
          } else {
            ceilingAllowed = (BRANCH_CEILINGS[branchCode] || []).includes(permissionKey);
          }

          if (!ceilingAllowed) {
            return NextResponse.json(
              {
                error: `Permission "${permissionKey}" cannot be granted because it exceeds the ${branchCode} branch ceiling.`,
              },
              { status: 400 }
            );
          }
        }
      }

      if (effect === "DEFAULT") {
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

      const eff = await getEffectivePermissions(userId, { includeDetails: true });
      const updatedEffective = Object.keys(eff.permissions).filter((k) => eff.permissions[k]);

      return NextResponse.json({
        success: true,
        message: `Staff override updated.`,
        effectivePermissions: updatedEffective,
        details: eff.details,
      });
    }

    return NextResponse.json({ error: "Invalid update type specified" }, { status: 400 });
  } catch (err: any) {
    console.error("[Update Permissions Error]:", err);
    return NextResponse.json({ error: "Failed to update permissions" }, { status: 500 });
  }
}
