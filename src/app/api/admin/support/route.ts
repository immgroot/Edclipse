import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffPermission, hasPlatformPermission } from "@/lib/permissions/service";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const auth = await requireStaffPermission("support.view");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status");
    const priority = searchParams.get("priority");
    const assignedTo = searchParams.get("assignedTo");

    const where: any = {};
    if (status && status !== "ALL") where.status = status;
    if (priority && priority !== "ALL") where.priority = priority;
    if (assignedTo === "ME") where.assignedToStaffId = auth.user.id;
    else if (assignedTo === "UNASSIGNED") where.assignedToStaffId = null;
    else if (assignedTo && assignedTo !== "ALL") where.assignedToStaffId = assignedTo;

    const tickets = await prisma.supportConversation.findMany({
      where,
      orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
      include: {
        user: {
          select: { id: true, name: true, email: true },
        },
        assignedStaff: {
          select: { id: true, name: true, email: true, role: true },
        },
        messages: {
          orderBy: { createdAt: "desc" },
          take: 1,
        },
        _count: {
          select: { messages: true },
        },
      },
    });

    const staffMembers = await prisma.user.findMany({
      where: {
        role: { in: ["SUPER_ADMIN", "ADMIN", "PLATFORM_ADMIN", "BILLING_ADMIN", "SUPPORT_AGENT"] },
        status: "ACTIVE",
      },
      select: { id: true, name: true, email: true, role: true },
    });

    return NextResponse.json({
      success: true,
      tickets: tickets.map((t) => ({
        id: t.id,
        subject: t.subject,
        category: t.category,
        status: t.status,
        priority: t.priority,
        updatedAt: t.updatedAt,
        createdAt: t.createdAt,
        user: t.user,
        assignedTo: t.assignedStaff,
        messages: t.messages.map((m) => ({
          id: m.id,
          content: m.body,
          body: m.body,
          senderRole: m.senderType === "STAFF" ? "STAFF" : "STUDENT",
          createdAt: m.createdAt,
        })),
        _count: t._count,
      })),
      staffMembers,
      currentUserId: auth.user.id,
    });
  } catch (err: any) {
    console.error("[Get Admin Support Queue Error]:", err);
    return NextResponse.json({ error: "Failed to load support queue" }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const auth = await requireStaffPermission("support.view");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json().catch(() => ({}));
    const { ticketId, status, priority, assignedToId } = body;

    if (!ticketId) {
      return NextResponse.json({ error: "Ticket ID is required" }, { status: 400 });
    }

    const dataToUpdate: any = {};

    if (status) {
      const canResolve = await hasPlatformPermission(auth.user.id, "support.resolve");
      if (!canResolve) {
        return NextResponse.json(
          { error: "You lack the support.resolve permission to change ticket status." },
          { status: 403 }
        );
      }
      dataToUpdate.status = status;
      if (status === "RESOLVED" || status === "CLOSED") {
        dataToUpdate.resolvedAt = new Date();
        dataToUpdate.resolvedByStaffId = auth.user.id;
      }
    }

    if (priority) {
      dataToUpdate.priority = priority;
    }

    if (assignedToId !== undefined) {
      const canAssign = await hasPlatformPermission(auth.user.id, "support.assign");
      if (!canAssign) {
        return NextResponse.json(
          { error: "You lack the support.assign permission to assign tickets." },
          { status: 403 }
        );
      }
      dataToUpdate.assignedToStaffId = assignedToId === "" ? null : assignedToId;
    }

    dataToUpdate.updatedAt = new Date();

    const updated = await prisma.supportConversation.update({
      where: { id: ticketId },
      data: dataToUpdate,
      include: {
        assignedStaff: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    if (status) {
      const { syncTicketAttachmentsPurgeSchedule } = await import("@/lib/support-attachments");
      await syncTicketAttachmentsPurgeSchedule(ticketId, status, dataToUpdate.resolvedAt);
    }

    return NextResponse.json({
      success: true,
      ticket: {
        ...updated,
        assignedTo: updated.assignedStaff,
      },
    });
  } catch (err: any) {
    console.error("[Update Ticket Error]:", err);
    return NextResponse.json({ error: "Failed to update ticket" }, { status: 500 });
  }
}
