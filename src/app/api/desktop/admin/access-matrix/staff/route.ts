import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireDesktopStaff, listDesktopDevices } from "@/lib/desktop-auth";
import { isTruePlatformOwner } from "@/lib/permissions/service";
import {
  DesktopStaffDirectoryResponse,
  StaffDirectoryItemDTO,
} from "@edclipse/contracts/rbac";

export const dynamic = "force-dynamic";

/**
 * GET /api/desktop/admin/access-matrix/staff
 *
 * Desktop Administrative Staff Directory endpoint.
 * Provides bounded pagination, search/filtering, account standing, role assignments,
 * overrides count, temporary elevations count, and registered device counts.
 *
 * Security & RBAC:
 * - Requires authenticated desktop staff session (`requireDesktopStaff`).
 * - Validates active device trust and non-suspended account standing.
 * - Requires `staff.roster.view` OR `commerce.matrix.view` capability (or SuperAdmin/Founder).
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
          auth.capabilities["commerce.matrix.view"]))
    );

    if (!hasViewPerm) {
      return NextResponse.json(
        {
          success: false,
          error: "INSUFFICIENT_CAPABILITY",
          requiredCapability: "staff.roster.view",
          message: "Staff member lacks permission to view staff access matrix.",
        },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search")?.toLowerCase().trim() || "";
    const roleFilter = searchParams.get("role") || "ALL";
    const branchFilter = searchParams.get("branch") || "ALL";
    const statusFilter = searchParams.get("status") || "ALL";
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(searchParams.get("pageSize") || "20", 10) || 20));

    // Base query conditions for staff members
    const whereClause: any = {
      OR: [
        { superAdminClaimedAt: { not: null } },
        { staffRoleId: { not: null } },
        { staffBranchId: { not: null } },
        {
          role: {
            in: [
              "FOUNDER",
              "CO_FOUNDER",
              "HEAD_ADMINISTRATOR",
              "ADMINISTRATOR",
              "HEAD_MODERATOR",
              "MODERATOR",
              "SUPPORT",
              "SUPER_ADMIN",
              "ADMIN",
              "PLATFORM_ADMIN",
              "BILLING_ADMIN",
              "SUPPORT_AGENT",
              "PLATFORM_MANAGER",
              "CONTENT_MANAGER",
              "PLATFORM_MODERATOR",
              "BILLING_MANAGER",
              "PAYMENTS_SPECIALIST",
              "BILLING_SUPPORT",
              "SUPPORT_ADMIN",
              "SUPPORT_MANAGER",
              "SENIOR_SUPPORT_AGENT",
            ],
          },
        },
      ],
    };

    if (statusFilter && statusFilter !== "ALL") {
      whereClause.staffStatus = statusFilter;
    }

    if (branchFilter && branchFilter !== "ALL") {
      whereClause.staffBranch = { code: branchFilter };
    }

    const conditions: any[] = [];

    if (roleFilter && roleFilter !== "ALL") {
      conditions.push({
        OR: [{ role: roleFilter }, { staffRole: { code: roleFilter } }],
      });
    }

    if (search) {
      conditions.push({
        OR: [
          { name: { contains: search, mode: "insensitive" } },
          { email: { contains: search, mode: "insensitive" } },
        ],
      });
    }

    if (conditions.length > 0) {
      whereClause.AND = conditions;
    }

    const now = new Date();

    // Fetch total count and paginated items in parallel
    const [totalCount, staffRecords, allBranches, allDevices] = await Promise.all([
      prisma.user.count({ where: whereClause }),
      prisma.user.findMany({
        where: whereClause,
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          status: true,
          staffStatus: true,
          mfaEnabled: true,
          superAdminClaimedAt: true,
          lastLoginAt: true,
          createdAt: true,
          staffBranch: {
            select: { id: true, code: true, name: true },
          },
          staffRole: {
            select: { id: true, code: true, name: true },
          },
          staffOverrides: {
            select: { id: true },
          },
          temporaryPermissions: {
            where: {
              status: "ACTIVE",
              expiresAt: { gt: now },
            },
            select: { id: true },
          },
        },
        orderBy: [{ superAdminClaimedAt: "desc" }, { createdAt: "asc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.staffBranch.findMany({
        select: { code: true, name: true },
        orderBy: { name: "asc" },
      }),
      listDesktopDevices(),
    ]);

    // Build device count index by userId
    const deviceCountsByUserId: Record<string, { total: number; active: number }> = {};
    for (const d of allDevices) {
      if (!deviceCountsByUserId[d.userId]) {
        deviceCountsByUserId[d.userId] = { total: 0, active: 0 };
      }
      deviceCountsByUserId[d.userId].total += 1;
      if (d.status === "ACTIVE") {
        deviceCountsByUserId[d.userId].active += 1;
      }
    }

    const staff: StaffDirectoryItemDTO[] = staffRecords.map((s) => {
      const dev = deviceCountsByUserId[s.id] || { total: 0, active: 0 };
      return {
        id: s.id,
        name: s.name,
        email: s.email,
        role: s.role,
        staffRole: s.staffRole,
        staffBranch: s.staffBranch,
        status: s.status || "ACTIVE",
        staffStatus: s.staffStatus || "ACTIVE",
        isPlatformOwner: isTruePlatformOwner(s),
        mfaEnabled: Boolean(s.mfaEnabled),
        overridesCount: s.staffOverrides ? s.staffOverrides.length : 0,
        activeTemporaryGrantsCount: s.temporaryPermissions ? s.temporaryPermissions.length : 0,
        deviceCount: dev.total,
        activeDeviceCount: dev.active,
        lastLoginAt: s.lastLoginAt ? s.lastLoginAt.toISOString() : null,
        createdAt: s.createdAt.toISOString(),
      };
    });

    const knownRoles = [
      "FOUNDER",
      "CO_FOUNDER",
      "HEAD_ADMINISTRATOR",
      "ADMINISTRATOR",
      "HEAD_MODERATOR",
      "MODERATOR",
      "SUPPORT",
      "SUPER_ADMIN",
      "PLATFORM_ADMIN",
      "BILLING_ADMIN",
      "SUPPORT_AGENT",
    ];

    const response: DesktopStaffDirectoryResponse = {
      success: true,
      staff,
      total: totalCount,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
      branches: allBranches,
      roles: knownRoles,
    };

    return NextResponse.json(response);
  } catch (err: any) {
    console.error("[Desktop Admin Staff Directory] Error:", err);
    return NextResponse.json(
      {
        success: false,
        error: "INTERNAL_ERROR",
        message: "Failed to retrieve staff directory.",
        staff: [],
        total: 0,
        page: 1,
        pageSize: 20,
        totalPages: 1,
        branches: [],
        roles: [],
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
