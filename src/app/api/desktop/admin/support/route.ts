import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireDesktopStaff } from "@/lib/desktop-auth";
import {
  SupportTicketSummaryDTO,
  SupportQueueCounts,
  SupportTicketListResponse,
  SupportCategory,
  SupportStatus,
  SupportPriority,
  SupportSlaStatus,
  SupportSlaDisplayStatus,
} from "@edclipse/contracts/support";

export const dynamic = "force-dynamic";

/**
 * GET /api/desktop/admin/support
 * Retrieves a filtered, paginated list of support tickets with queue status counts.
 *
 * Security & RBAC:
 * - Requires authenticated desktop staff session (`requireDesktopStaff`).
 * - Validates active device trust and non-suspended account standing.
 * - Requires `support.ticket.view` or `support.desk.queue.view` capability (or SuperAdmin).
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

    const hasViewPerm = Boolean(
      isSuper ||
      (auth.capabilities && (auth.capabilities["support.ticket.view"] || auth.capabilities["support.desk.queue.view"]))
    );

    if (!hasViewPerm) {
      return NextResponse.json(
        {
          success: false,
          error: "INSUFFICIENT_CAPABILITY",
          requiredCapability: "support.ticket.view",
          message: "Staff member lacks permission to view support ticket queue.",
        },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const q = searchParams.get("q")?.trim();
    const status = searchParams.get("status")?.trim();
    const priority = searchParams.get("priority")?.trim();
    const category = searchParams.get("category")?.trim();
    const assignedTo = searchParams.get("assignedTo")?.trim();
    const slaStatus = searchParams.get("slaStatus")?.trim();

    // Bounded pagination
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "25", 10) || 25));
    const skip = (page - 1) * limit;

    const where: any = {};

    // 1. Status Filter
    if (status === "RESOLVED_CLOSED" || status === "RESOLVED") {
      where.status = { in: ["RESOLVED", "CLOSED"] };
    } else if (status === "ACTIVE") {
      where.status = { notIn: ["RESOLVED", "CLOSED"] };
    } else if (status && status !== "ALL") {
      where.status = status;
    }

    // 2. Priority Filter
    if (priority === "URGENT_HIGH") {
      where.priority = { in: ["URGENT", "HIGH"] };
    } else if (priority && priority !== "ALL") {
      where.priority = priority;
    }

    // 3. Category Filter
    if (category && category !== "ALL") {
      where.category = category;
    }

    // 4. SLA Status Filter
    if (slaStatus && slaStatus !== "ALL") {
      where.slaStatus = slaStatus;
    }

    // 5. Assignment Filter
    if (assignedTo === "ME") {
      where.assignedToStaffId = auth.user.id;
    } else if (assignedTo === "UNASSIGNED") {
      where.assignedToStaffId = null;
    } else if (assignedTo && assignedTo !== "ALL") {
      where.assignedToStaffId = assignedTo;
    }

    // 6. Search Query
    if (q) {
      const cleanRef = q.replace(/^#/, "");
      where.OR = [
        { id: { contains: cleanRef, mode: "insensitive" } },
        { id: { contains: q, mode: "insensitive" } },
        { subject: { contains: q, mode: "insensitive" } },
        { user: { name: { contains: q, mode: "insensitive" } } },
        { user: { email: { contains: q, mode: "insensitive" } } },
      ];
    }

    const canViewInternalNotes = Boolean(
      isSuper ||
      (auth.capabilities && auth.capabilities["support.ticket.internal_notes.view"])
    );

    // Execute queries in parallel
    const [total, tickets, activeCount, resolvedCount, assignedToMeCount, urgentHighCount] = await Promise.all([
      prisma.supportConversation.count({ where }),
      prisma.supportConversation.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
        include: {
          user: {
            select: { id: true, name: true, email: true },
          },
          assignedStaff: {
            select: { id: true, name: true, email: true, role: true },
          },
          team: {
            select: { id: true, name: true, code: true },
          },
          messages: {
            where: { isInternalNote: false },
            orderBy: { createdAt: "desc" },
            take: 1,
            select: { createdAt: true, senderType: true },
          },
          _count: {
            select: {
              messages: canViewInternalNotes ? true : { where: { isInternalNote: false } },
              attachments: canViewInternalNotes
                ? true
                : { where: { OR: [{ messageId: null }, { message: { isInternalNote: false } }] } },
            },
          },
        },
      }),
      prisma.supportConversation.count({
        where: { status: { notIn: ["RESOLVED", "CLOSED"] } },
      }),
      prisma.supportConversation.count({
        where: { status: { in: ["RESOLVED", "CLOSED"] } },
      }),
      prisma.supportConversation.count({
        where: {
          assignedToStaffId: auth.user.id,
          status: { notIn: ["RESOLVED", "CLOSED"] },
        },
      }),
      prisma.supportConversation.count({
        where: {
          priority: { in: ["URGENT", "HIGH"] },
          status: { notIn: ["RESOLVED", "CLOSED"] },
        },
      }),
    ]);

    const queueCounts: SupportQueueCounts = {
      ACTIVE: activeCount,
      RESOLVED: resolvedCount,
      ME: assignedToMeCount,
      URGENT_HIGH: urgentHighCount,
    };

    const formattedTickets: SupportTicketSummaryDTO[] = tickets.map((t) => {
      const ref = `#${t.id.slice(-6).toUpperCase()}`;

      // Staff unread if latest user message is newer than lastStaffReadAt
      const latestUserMsg = t.messages[0];
      const isUnreadForStaff = Boolean(
        latestUserMsg &&
        latestUserMsg.senderType === "USER" &&
        (!t.lastStaffReadAt || latestUserMsg.createdAt > t.lastStaffReadAt)
      );

      // SLA Display Status Calculation
      let calculatedSlaStatus: SupportSlaDisplayStatus = "HEALTHY";
      if (t.slaStatus === "BREACHED") {
        calculatedSlaStatus = "BREACHED";
      } else if (t.slaStatus === "APPROACHING_BREACH") {
        calculatedSlaStatus = "WARNING";
      }

      return {
        id: t.id,
        reference: ref,
        subject: t.subject,
        category: t.category as SupportCategory,
        status: t.status as SupportStatus,
        priority: t.priority as SupportPriority,
        slaStatus: t.slaStatus as SupportSlaStatus,
        calculatedSlaStatus,
        userId: t.userId,
        userName: t.user?.name || null,
        userEmail: t.user?.email || null,
        assignedStaffId: t.assignedToStaffId,
        assignedStaffName: t.assignedStaff?.name || t.assignedStaff?.email || null,
        teamId: t.teamId,
        teamName: t.team?.name || null,
        messagesCount: t._count.messages,
        attachmentsCount: t._count.attachments,
        isUnreadForStaff,
        createdAt: t.createdAt.toISOString(),
        updatedAt: t.updatedAt.toISOString(),
      };
    });

    const response: SupportTicketListResponse = {
      success: true,
      queueCounts,
      tickets: formattedTickets,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };

    return NextResponse.json(response);
  } catch (err: any) {
    console.error("[Desktop Admin Support API Error]:", err);
    return NextResponse.json(
      { success: false, error: "INTERNAL_ERROR", message: "Failed to load support ticket queue." },
      { status: 500 }
    );
  }
}
