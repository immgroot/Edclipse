import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { assertCanManageStaff } from "@/lib/permissions/service";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import {
  OWNER_ONLY_PERMISSIONS,
  BRANCH_CEILINGS,
  DEFAULT_ROLE_PERMISSIONS,
  DEFAULT_ROLE_PERMISSIONS_3_0,
  STAFF_ROLES_3_0,
} from "@/lib/permissions/registry";
import {
  ROLE_DEFAULT_CAPABILITIES_4_0,
  BRANCH_CEILINGS_4_0,
  PERMANENT_INVARIANTS,
} from "@/lib/permissions/capability-registry-4-0";
import { isSuperAdmin } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/staff/roles
 * Lists all staff roles with branch, parent hierarchy, active member count, and archive status.
 */
export async function GET(req: Request) {
  try {
    const auth = await requireStaffCapability40("staff.roles.view");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { searchParams } = new URL(req.url);
    const branchCode = searchParams.get("branch");
    const includeArchived = searchParams.get("includeArchived") === "true";

    const where: any = {};
    if (!includeArchived) where.isArchived = false;
    if (branchCode && branchCode !== "ALL") where.branch = { code: branchCode };

    const roles = await prisma.staffRole.findMany({
      where,
      include: {
        branch: { select: { id: true, code: true, name: true, ceilingJson: true } },
        parentRole: { select: { id: true, code: true, name: true, hierarchyLevel: true } },
        _count: {
          select: {
            members: { where: { staffStatus: "ACTIVE" } },
          },
        },
      },
      orderBy: [{ hierarchyLevel: "asc" }, { name: "asc" }],
    });

    // Also fetch default permissions for each role
    const rolePermissions = await prisma.rolePermission.findMany();
    const defaultsMap: Record<string, string[]> = {};

    for (const r of roles) {
      const dbPerms = rolePermissions.filter((rp) => rp.role === r.code && rp.enabled).map((rp) => rp.permission);
      if (dbPerms.length > 0) {
        defaultsMap[r.code] = dbPerms;
      } else {
        defaultsMap[r.code] = ROLE_DEFAULT_CAPABILITIES_4_0[r.code] || (DEFAULT_ROLE_PERMISSIONS_3_0 as any)[r.code] || DEFAULT_ROLE_PERMISSIONS[r.code] || [];
      }
    }

    return NextResponse.json({
      success: true,
      roles: roles.map((r) => ({
        id: r.id,
        code: r.code,
        name: r.name,
        description: r.description,
        branchId: r.branchId,
        branchCode: r.branch.code,
        branchName: r.branch.name,
        hierarchyLevel: r.hierarchyLevel,
        parentRoleId: r.parentRoleId,
        parentRoleName: r.parentRole?.name || null,
        isSystemRole: r.isSystemRole,
        isArchived: r.isArchived,
        activeMemberCount: r._count.members,
        defaultPermissions: defaultsMap[r.code] || [],
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      })),
    });
  } catch (err: any) {
    console.error("[Get Roles Error]:", err);
    return NextResponse.json({ error: "Failed to load roles" }, { status: 500 });
  }
}

/**
 * POST /api/admin/staff/roles
 * Creates a new custom role with explicit branch ceiling and security invariants.
 */
export async function POST(req: Request) {
  try {
    const auth = await requireStaffCapability40("staff.roles.ceilings.edit");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json().catch(() => ({}));
    const { name, code, description, branchCode, hierarchyLevel, parentRoleId, defaultPermissions } = body;

    if (!name || !code || !branchCode) {
      return NextResponse.json(
        { error: "name, code, and branchCode are required." },
        { status: 400 }
      );
    }

    const cleanCode = String(code).trim().toUpperCase().replace(/[^A-Z0-9_]/g, "_");
    if (!cleanCode || cleanCode.length < 3) {
      return NextResponse.json({ error: "Role code must be at least 3 uppercase characters." }, { status: 400 });
    }

    // Security Invariant 1: Custom roles CANNOT clone Owner or use SUPER_ADMIN
    if (cleanCode === "SUPER_ADMIN" || cleanCode === "OWNER") {
      return NextResponse.json(
        { error: "Security Violation: Cannot create or clone the Super Admin / Owner role." },
        { status: 403 }
      );
    }

    // Check duplicate code
    const existing = await prisma.staffRole.findUnique({ where: { code: cleanCode } });
    if (existing) {
      return NextResponse.json({ error: `Role with code '${cleanCode}' already exists.` }, { status: 400 });
    }

    const branch = await prisma.staffBranch.findUnique({ where: { code: branchCode } });
    if (!branch) {
      return NextResponse.json({ error: `Invalid branch '${branchCode}'.` }, { status: 400 });
    }

    // Security Invariant 2: Hierarchy level constraint
    // Level must be >= 20 (cannot outrank or match Super Admin which is level 0-10)
    const level = Number(hierarchyLevel) || 50;
    if (level < 20) {
      return NextResponse.json(
        { error: "Custom roles must have a hierarchy level of 20 or higher." },
        { status: 400 }
      );
    }

    // Parse branch ceiling
    let branchCeiling: string[] = [];
    try {
      branchCeiling = JSON.parse(branch.ceilingJson);
    } catch {
      branchCeiling = BRANCH_CEILINGS[branch.code] || [];
    }
    const ceilingSet = new Set(branchCeiling);

    // Filter and validate requested default permissions
    const validDefaults: string[] = [];
    if (Array.isArray(defaultPermissions)) {
      for (const p of defaultPermissions) {
        // Security Invariant 3: Cannot contain Owner-only capabilities
        if (OWNER_ONLY_PERMISSIONS.includes(p)) {
          return NextResponse.json(
            { error: `Security Violation: Permission '${p}' is strictly Owner-only and cannot be assigned to any custom role.` },
            { status: 403 }
          );
        }

        // Security Invariant 4: Cannot exceed branch ceiling
        if (!ceilingSet.has(p)) {
          return NextResponse.json(
            { error: `Security Violation: Permission '${p}' exceeds the ${branch.code} branch ceiling.` },
            { status: 400 }
          );
        }

        validDefaults.push(p);
      }
    }

    // Create role and default permissions transactionally
    const createdRole = await prisma.$transaction(async (tx) => {
      const role = await tx.staffRole.create({
        data: {
          code: cleanCode,
          name: String(name).trim(),
          description: description ? String(description).trim() : null,
          branchId: branch.id,
          hierarchyLevel: level,
          parentRoleId: parentRoleId || null,
          isSystemRole: false,
          isArchived: false,
        },
      });

      if (validDefaults.length > 0) {
        await tx.rolePermission.createMany({
          data: validDefaults.map((perm) => ({
            role: cleanCode,
            permission: perm,
            enabled: true,
          })),
          skipDuplicates: true,
        });
      } else {
        await tx.rolePermission.create({
          data: {
            role: cleanCode,
            permission: "__NONE__",
            enabled: false,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          action: "ROLE_CREATED",
          userId: auth.user.id,
          metadata: JSON.stringify({
            roleCode: cleanCode,
            roleName: name,
            branchCode: branch.code,
            hierarchyLevel: level,
            parentRoleId: parentRoleId || null,
            permissionCount: validDefaults.length,
          }),
        },
      });

      return role;
    });

    return NextResponse.json({
      success: true,
      message: `Custom role '${createdRole.name}' (${cleanCode}) created successfully.`,
      role: createdRole,
    });
  } catch (err: any) {
    console.error("[Create Role Error]:", err);
    return NextResponse.json({ error: "Failed to create custom role" }, { status: 500 });
  }
}

/**
 * PATCH /api/admin/staff/roles
 * Edits, archives, or restores custom roles.
 */
export async function PATCH(req: Request) {
  try {
    const auth = await requireStaffCapability40("staff.roles.ceilings.edit");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json().catch(() => ({}));
    const { action, roleCode, name, description, hierarchyLevel, parentRoleId, defaultPermissions, forceArchive } = body;

    if (!roleCode) {
      return NextResponse.json({ error: "roleCode is required." }, { status: 400 });
    }

    const role = await prisma.staffRole.findUnique({
      where: { code: roleCode },
      include: {
        branch: true,
        members: { where: { staffStatus: "ACTIVE" }, select: { id: true, name: true, email: true } },
      },
    });

    if (!role) {
      return NextResponse.json({ error: "Role not found." }, { status: 404 });
    }

    // Security Invariant 5: System roles and Super Admin / Founder cannot be archived or have structural hierarchy broken
    if (role.code === "SUPER_ADMIN" || role.code === "FOUNDER") {
      return NextResponse.json({ error: "Platform Founder/Owner role is protected and cannot be modified or archived." }, { status: 403 });
    }

    // Action: ARCHIVE
    if (action === "ARCHIVE") {
      if (role.isSystemRole) {
        return NextResponse.json({ error: "Core system roles cannot be archived." }, { status: 403 });
      }

      if (role.members.length > 0 && !forceArchive) {
        return NextResponse.json(
          {
            error: `Cannot archive role '${role.name}' because ${role.members.length} active staff member(s) are currently assigned to it. Reassign them first or confirm forced archive.`,
            affectedStaff: role.members,
            requiresReassignment: true,
          },
          { status: 400 }
        );
      }

      const updated = await prisma.staffRole.update({
        where: { code: roleCode },
        data: { isArchived: true },
      });

      await prisma.auditLog.create({
        data: {
          action: "ROLE_ARCHIVED",
          userId: auth.user.id,
          metadata: JSON.stringify({
            roleCode,
            roleName: role.name,
            affectedStaffCount: role.members.length,
          }),
        },
      });

      return NextResponse.json({
        success: true,
        message: `Role '${role.name}' has been archived. It can no longer be newly assigned.`,
        role: updated,
      });
    }

    // Action: RESTORE
    if (action === "RESTORE") {
      const updated = await prisma.staffRole.update({
        where: { code: roleCode },
        data: { isArchived: false },
      });

      await prisma.auditLog.create({
        data: {
          action: "ROLE_RESTORED",
          userId: auth.user.id,
          metadata: JSON.stringify({
            roleCode,
            roleName: role.name,
          }),
        },
      });

      return NextResponse.json({
        success: true,
        message: `Role '${role.name}' has been restored to active status.`,
        role: updated,
      });
    }

    // Action: UPDATE
    const updateData: any = {};
    if (typeof name === "string" && name.trim()) updateData.name = name.trim();
    if (typeof description === "string") updateData.description = description.trim();
    if (hierarchyLevel !== undefined) {
      const lvl = Number(hierarchyLevel);
      if (lvl >= 20) updateData.hierarchyLevel = lvl;
    }
    if (parentRoleId !== undefined) {
      // Prevent self-parent cycle
      if (parentRoleId === role.id) {
        return NextResponse.json({ error: "Role cannot be its own parent hierarchy." }, { status: 400 });
      }
      updateData.parentRoleId = parentRoleId || null;
    }

    const updated = await prisma.$transaction(async (tx) => {
      const r = await tx.staffRole.update({
        where: { code: roleCode },
        data: updateData,
      });

      // Update default permissions if passed
      if (Array.isArray(defaultPermissions)) {
        const isCanonical = (STAFF_ROLES_3_0 as readonly string[]).includes(role.code) ||
                            Boolean(ROLE_DEFAULT_CAPABILITIES_4_0[role.code]);
        let validPerms: string[] = [];

        if (isCanonical) {
          validPerms = defaultPermissions.filter((p) => !OWNER_ONLY_PERMISSIONS.includes(p) && !PERMANENT_INVARIANTS.has(p));
        } else {
          let branchCeiling: string[] = [];
          try {
            branchCeiling = JSON.parse(role.branch.ceilingJson);
          } catch {
            branchCeiling = BRANCH_CEILINGS_4_0[role.branch.code] || BRANCH_CEILINGS[role.branch.code] || [];
          }
          const ceilingSet = new Set(branchCeiling);
          validPerms = defaultPermissions.filter(
            (p) => !OWNER_ONLY_PERMISSIONS.includes(p) && !PERMANENT_INVARIANTS.has(p) && ceilingSet.has(p)
          );
        }

        await tx.rolePermission.deleteMany({ where: { role: roleCode } });
        if (validPerms.length > 0) {
          await tx.rolePermission.createMany({
            data: validPerms.map((perm) => ({
              role: roleCode,
              permission: perm,
              enabled: true,
            })),
            skipDuplicates: true,
          });
        } else {
          await tx.rolePermission.create({
            data: {
              role: roleCode,
              permission: "__NONE__",
              enabled: false,
            },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          action: "ROLE_UPDATED",
          userId: auth.user.id,
          metadata: JSON.stringify({
            roleCode,
            updates: updateData,
            newPermissionCount: Array.isArray(defaultPermissions) ? defaultPermissions.length : undefined,
          }),
        },
      });

      return r;
    });

    return NextResponse.json({
      success: true,
      message: `Role '${updated.name}' updated successfully.`,
      role: updated,
    });
  } catch (err: any) {
    console.error("[Update Role Error]:", err);
    return NextResponse.json({ error: "Failed to update role" }, { status: 500 });
  }
}
