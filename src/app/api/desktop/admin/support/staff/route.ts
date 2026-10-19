import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireDesktopStaff } from "@/lib/desktop-auth";
import { STAFF_ROLE_SET } from "@/lib/types";
import { StaffMemberOptionDTO } from "@edclipse/contracts/support";

export const dynamic = "force-dynamic";

/**
 * GET /api/desktop/admin/support/staff
 * Retrieves active staff members with their current ticket workload for ticket assignment.
 *
 * Security & RBAC:
 * - Requires authenticated desktop staff session (`requireDesktopStaff`).
 * - Validates active device trust and non-suspended account standing.
 * - Requires `support.ticket.assign_agent` or `support.ticket.view` capability (or SuperAdmin).
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireDesktopStaff(req);
    if (!auth.authorized || !auth.user) {
      return NextResponse.json(
        { success: false, error: auth.error || "UNAUTHORIZED", message: "Desktop staff authorization required." },
        { status: auth.status || 401 }
      );
    }

    const isSuper =
      auth.user.role === "SUPER_ADMIN" ||
      auth.user.role === "FOUNDER" ||
      auth.user.superAdminClaimedAt != null;

    const hasPerm = Boolean(
      isSuper ||
      (auth.capabilities && (auth.capabilities["support.ticket.assign_agent"] || auth.capabilities["support.ticket.view"]))
    );

    if (!hasPerm) {
      return NextResponse.json(
        {
          success: false,
          error: "INSUFFICIENT_CAPABILITY",
          requiredCapability: "support.ticket.assign_agent",
          message: "Staff member lacks permission to view staff directory.",
        },
        { status: 403 }
      );
    }

    // Retrieve active staff users
    const staffUsers = await prisma.user.findMany({
      where: {
        role: { in: Array.from(STAFF_ROLE_SET) },
        status: "ACTIVE",
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
      },
      orderBy: [{ name: "asc" }, { email: "asc" }],
    });

    // Compute active ticket counts for each staff member
    const activeCounts = await prisma.supportConversation.groupBy({
      by: ["assignedToStaffId"],
      where: {
        assignedToStaffId: { in: staffUsers.map((u) => u.id) },
        status: { notIn: ["RESOLVED", "CLOSED"] },
      },
      _count: {
        _all: true,
      },
    });

    const countsMap = new Map<string, number>();
    for (const item of activeCounts) {
      if (item.assignedToStaffId) {
        countsMap.set(item.assignedToStaffId, item._count._all);
      }
    }

    const staff: StaffMemberOptionDTO[] = staffUsers.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      activeTicketsCount: countsMap.get(u.id) || 0,
    }));

    return NextResponse.json({
      success: true,
      staff,
    });
  } catch (err: any) {
    console.error("[Desktop Admin Support Staff API Error]:", err);
    return NextResponse.json(
      { success: false, error: "INTERNAL_ERROR", message: "Failed to load staff list." },
      { status: 500 }
    );
  }
}
