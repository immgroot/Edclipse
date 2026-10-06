import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireSuperAdmin } from "@/lib/permissions/service";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import { BRANCH_CEILINGS, OWNER_ONLY_PERMISSIONS } from "@/lib/permissions/registry";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const auth = await requireStaffCapability40("staff.roles.ceilings.view");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const branches = await prisma.staffBranch.findMany({
      include: {
        roles: {
          orderBy: { hierarchyLevel: "asc" },
          select: { id: true, code: true, name: true, hierarchyLevel: true, isSystemRole: true },
        },
        teams: {
          select: { id: true, code: true, name: true },
        },
        _count: {
          select: { members: { where: { staffStatus: "ACTIVE" } } },
        },
      },
      orderBy: { code: "asc" },
    });

    return NextResponse.json({
      success: true,
      branches: branches.map((b) => ({
        id: b.id,
        code: b.code,
        name: b.name,
        description: b.description,
        adminUserId: b.adminUserId,
        activeStaffCount: b._count.members,
        roles: b.roles.map((r) => ({
          id: r.id,
          code: r.code,
          name: r.name,
          hierarchyLevel: r.hierarchyLevel,
          isSystem: r.isSystemRole,
        })),
        teams: b.teams,
        ceiling: b.ceilingJson ? JSON.parse(b.ceilingJson) : BRANCH_CEILINGS[b.code] || [],
      })),
    });
  } catch (err: any) {
    console.error("[Get Branches Error]:", err);
    return NextResponse.json({ error: "Failed to load branches" }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    // Branch ceilings are STRICTLY an Owner-Only capability (isOwnerOnly: true)
    const auth = await requireSuperAdmin();
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json().catch(() => ({}));
    const { branchCode, ceiling, leadUserId, description } = body;

    if (!branchCode) {
      return NextResponse.json({ error: "branchCode is required" }, { status: 400 });
    }

    const branch = await prisma.staffBranch.findUnique({
      where: { code: branchCode.toUpperCase() },
    });

    if (!branch) {
      return NextResponse.json({ error: `Branch ${branchCode} not found` }, { status: 404 });
    }

    const updateData: any = {};

    if (description !== undefined) {
      updateData.description = typeof description === "string" ? description.trim() : null;
    }

    if (leadUserId !== undefined) {
      updateData.adminUserId = leadUserId || null;
    }

    if (Array.isArray(ceiling)) {
      // Validate that no owner-only permissions are slipped into branch ceilings
      const sanitizedCeiling = ceiling.filter((p: string) => !OWNER_ONLY_PERMISSIONS.includes(p));
      updateData.ceilingJson = JSON.stringify(sanitizedCeiling);
    }

    const updated = await prisma.staffBranch.update({
      where: { code: branchCode.toUpperCase() },
      data: updateData,
    });

    await prisma.auditLog.create({
      data: {
        action: "BRANCH_CEILING_UPDATED",
        adminId: auth.user.id,
        metadata: JSON.stringify({
          branchCode: updated.code,
          ceilingCount: Array.isArray(ceiling) ? ceiling.length : undefined,
          adminUserId: updated.adminUserId,
        }),
      },
    });

    return NextResponse.json({
      success: true,
      message: `Branch ceiling for ${updated.name} updated.`,
      branch: {
        id: updated.id,
        code: updated.code,
        name: updated.name,
        ceiling: updated.ceilingJson ? JSON.parse(updated.ceilingJson) : [],
      },
    });
  } catch (err: any) {
    console.error("[Update Branch Error]:", err);
    return NextResponse.json({ error: "Failed to update branch" }, { status: 500 });
  }
}
