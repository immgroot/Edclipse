import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireDesktopStaff, parseJsonBody } from "@/lib/desktop-auth";
import { isPlatformStaffRole } from "@/lib/types";
import { createAuditLog } from "@/lib/auth-server";
import {
  SupportTicketDetailDTO,
  SupportTicketDetailResponse,
  SupportActionResponse,
  SupportCategory,
  SupportStatus,
  SupportPriority,
  SupportSlaStatus,
  SupportSlaDisplayStatus,
  SupportMessageDTO,
  SupportAttachmentDTO,
  SupportStatusUpdateRequest,
} from "@edclipse/contracts/support";

export const dynamic = "force-dynamic";

/**
 * GET /api/desktop/admin/support/[id]
 * Retrieves full support ticket details, message thread, and attachments.
 *
 * Security & RBAC:
 * - Requires authenticated desktop staff session (`requireDesktopStaff`).
 * - Validates active device trust and non-suspended account standing.
 * - Requires `support.ticket.view` or `support.desk.queue.view` capability (or SuperAdmin).
 * - Enforces Confidentiality Invariant: Internal notes and attachments are STRICTLY filtered out
 *   unless staff holds `support.ticket.internal_notes.view` capability (or SuperAdmin).
 * - Authoritative Read Tracking: updates `lastStaffReadAt`.
 */
export async function GET(
  req: NextRequest,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await props.params;
    if (!id) {
      return NextResponse.json(
        { success: false, error: "INVALID_REQUEST", message: "Ticket ID is required." },
        { status: 400 }
      );
    }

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
          message: "Staff member lacks permission to view ticket details.",
        },
        { status: 403 }
      );
    }

    const canViewInternalNotes = Boolean(
      isSuper || (auth.capabilities && auth.capabilities["support.ticket.internal_notes.view"])
    );

    const ticket = await prisma.supportConversation.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            status: true,
            membershipType: true,
            createdAt: true,
          },
        },
        assignedStaff: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          },
        },
        team: {
          select: {
            id: true,
            name: true,
            code: true,
          },
        },
        messages: {
          orderBy: { createdAt: "asc" },
          include: {
            sender: {
              select: { id: true, name: true, email: true, role: true },
            },
            attachments: {
              select: {
                id: true,
                filename: true,
                originalName: true,
                mimeType: true,
                fileSizeBytes: true,
                createdAt: true,
              },
            },
          },
        },
        attachments: {
          select: {
            id: true,
            messageId: true,
            filename: true,
            originalName: true,
            mimeType: true,
            fileSizeBytes: true,
            createdAt: true,
          },
        },
      },
    });

    if (!ticket) {
      return NextResponse.json(
        { success: false, error: "NOT_FOUND", message: "Support ticket not found." },
        { status: 404 }
      );
    }

    // Filter messages according to capability
    const visibleMessages = canViewInternalNotes
      ? ticket.messages
      : ticket.messages.filter((m) => !m.isInternalNote);

    // Filter conversation attachments according to capability
    const internalNoteMessageIds = new Set(
      ticket.messages.filter((m) => m.isInternalNote).map((m) => m.id)
    );
    const visibleAttachments = canViewInternalNotes
      ? ticket.attachments
      : ticket.attachments.filter((a) => !a.messageId || !internalNoteMessageIds.has(a.messageId));

    // Update lastStaffReadAt timestamp
    try {
      await prisma.supportConversation.update({
        where: { id },
        data: { lastStaffReadAt: new Date() },
      });
    } catch (readErr) {
      console.warn("[Support Read Timestamp Update Warning]:", readErr);
    }

    // SLA display calculation
    let calculatedSlaStatus: SupportSlaDisplayStatus = "HEALTHY";
    if (ticket.slaStatus === "BREACHED") {
      calculatedSlaStatus = "BREACHED";
    } else if (ticket.slaStatus === "APPROACHING_BREACH") {
      calculatedSlaStatus = "WARNING";
    }

    const latestUserMsg = ticket.messages
      .slice()
      .reverse()
      .find((m) => m.senderType === "USER");
    const isUnreadForStaff = Boolean(
      latestUserMsg &&
      (!ticket.lastStaffReadAt || latestUserMsg.createdAt > ticket.lastStaffReadAt)
    );

    const formattedMessages: SupportMessageDTO[] = visibleMessages.map((m) => ({
      id: m.id,
      body: m.body,
      senderType: m.senderType as "USER" | "STAFF",
      isInternalNote: m.isInternalNote,
      senderId: m.senderId,
      senderName: m.sender?.name || m.sender?.email || "Support Staff",
      createdAt: m.createdAt.toISOString(),
      attachments: (m.attachments || []).map((a) => ({
        id: a.id,
        filename: a.filename,
        originalName: a.originalName,
        mimeType: a.mimeType,
        fileSizeBytes: a.fileSizeBytes,
        createdAt: a.createdAt.toISOString(),
      })),
    }));

    const formattedAttachments: SupportAttachmentDTO[] = visibleAttachments.map((a) => ({
      id: a.id,
      filename: a.filename,
      originalName: a.originalName,
      mimeType: a.mimeType,
      fileSizeBytes: a.fileSizeBytes,
      createdAt: a.createdAt.toISOString(),
    }));

    const ticketDetail: SupportTicketDetailDTO = {
      id: ticket.id,
      reference: `#${ticket.id.slice(-6).toUpperCase()}`,
      subject: ticket.subject,
      category: ticket.category as SupportCategory,
      status: ticket.status as SupportStatus,
      priority: ticket.priority as SupportPriority,
      slaStatus: ticket.slaStatus as SupportSlaStatus,
      calculatedSlaStatus,
      user: {
        id: ticket.user.id,
        name: ticket.user.name,
        email: ticket.user.email,
        status: ticket.user.status,
        membershipType: ticket.user.membershipType,
        createdAt: ticket.user.createdAt.toISOString(),
      },
      assignedStaff: ticket.assignedStaff
        ? {
            id: ticket.assignedStaff.id,
            name: ticket.assignedStaff.name,
            email: ticket.assignedStaff.email,
            role: ticket.assignedStaff.role,
          }
        : null,
      team: ticket.team
        ? {
            id: ticket.team.id,
            name: ticket.team.name,
            code: ticket.team.code,
          }
        : null,
      messages: formattedMessages,
      attachments: formattedAttachments,
      createdAt: ticket.createdAt.toISOString(),
      updatedAt: ticket.updatedAt.toISOString(),
      resolvedAt: ticket.resolvedAt?.toISOString() || null,
      resolvedByStaffId: ticket.resolvedByStaffId,
      firstResponseTarget: ticket.firstResponseTarget?.toISOString() || null,
      resolutionTarget: ticket.resolutionTarget?.toISOString() || null,
      firstResponseAt: ticket.firstResponseAt?.toISOString() || null,
      isUnreadForStaff,
    };

    const response: SupportTicketDetailResponse = {
      success: true,
      ticket: ticketDetail,
    };

    return NextResponse.json(response);
  } catch (err: any) {
    console.error("[Desktop Admin Support Ticket Detail API Error]:", err);
    return NextResponse.json(
      { success: false, error: "INTERNAL_ERROR", message: "Failed to load ticket details." },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/desktop/admin/support/[id]
 * Updates ticket status, priority, or staff assignment.
 *
 * Security & RBAC:
 * - Requires authenticated desktop staff session (`requireDesktopStaff`).
 * - Validates active device trust and non-suspended account standing.
 * - Enforces granular RBAC 4.0 capabilities:
 *   - Status change: `support.ticket.status.change` (or `support.ticket.reopen` if reopening).
 *   - Priority change: `support.ticket.priority.change`.
 *   - Assignment: `support.ticket.assign_agent`.
 * - Optimistic Concurrency: Rejects reassignment if `expectedPreviousAssigneeId` does not match (409 Conflict).
 * - Full audit trail recorded.
 */
export async function PATCH(
  req: NextRequest,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await props.params;
    if (!id) {
      return NextResponse.json(
        { success: false, error: "INVALID_REQUEST", message: "Ticket ID is required." },
        { status: 400 }
      );
    }

    const auth = await requireDesktopStaff(req);
    if (!auth.authorized || !auth.user) {
      return NextResponse.json(
        { success: false, error: auth.error || "UNAUTHORIZED", message: "Desktop staff authorization required." },
        { status: auth.status || 401 }
      );
    }

    const parsed = await parseJsonBody<SupportStatusUpdateRequest>(req);
    if (!parsed.ok) {
      return parsed.response;
    }
    const body = parsed.data || {};

    const currentTicket = await prisma.supportConversation.findUnique({
      where: { id },
      include: {
        assignedStaff: { select: { id: true, name: true, email: true } },
      },
    });

    if (!currentTicket) {
      return NextResponse.json(
        { success: false, error: "NOT_FOUND", message: "Support ticket not found." },
        { status: 404 }
      );
    }

    const isSuper =
      auth.user.role === "SUPER_ADMIN" ||
      auth.user.role === "FOUNDER" ||
      auth.user.superAdminClaimedAt != null;

    const updateData: any = {
      updatedAt: new Date(),
    };
    const auditChanges: Record<string, any> = {};

    // 1. Assignment Mutation
    if (body.assignedToStaffId !== undefined) {
      const canAssign = isSuper || Boolean(auth.capabilities?.["support.ticket.assign_agent"]);
      if (!canAssign) {
        return NextResponse.json(
          {
            success: false,
            error: "INSUFFICIENT_CAPABILITY",
            requiredCapability: "support.ticket.assign_agent",
            message: "Staff member lacks permission to assign tickets.",
          },
          { status: 403 }
        );
      }

      // Fast optimistic concurrency pre-check
      if (
        body.expectedPreviousAssigneeId !== undefined &&
        currentTicket.assignedToStaffId !== (body.expectedPreviousAssigneeId ?? null)
      ) {
        return NextResponse.json(
          {
            success: false,
            error: "CONCURRENCY_CONFLICT",
            message: "Ticket assignment has changed concurrently. Please refresh the ticket.",
            currentAssignee: currentTicket.assignedStaff,
            currentAssigneeId: currentTicket.assignedToStaffId,
          },
          { status: 409 }
        );
      }

      // Verify target staff exists if assigning to someone
      if (body.assignedToStaffId) {
        const targetStaff = await prisma.user.findUnique({
          where: { id: body.assignedToStaffId },
          select: { id: true, name: true, email: true, status: true, role: true },
        });

        if (
          !targetStaff ||
          targetStaff.status === "SUSPENDED" ||
          targetStaff.status === "INACTIVE" ||
          !isPlatformStaffRole(targetStaff.role)
        ) {
          return NextResponse.json(
            {
              success: false,
              error: "INVALID_ASSIGNEE",
              message: "Target user is not an active staff member authorized for ticket assignment.",
            },
            { status: 400 }
          );
        }
      }

      updateData.assignedToStaffId = body.assignedToStaffId || null;
      auditChanges.assignedToStaffId = {
        from: currentTicket.assignedToStaffId,
        to: body.assignedToStaffId || null,
      };
    }

    // 2. Status Mutation
    if (body.status !== undefined) {
      const validStatuses: SupportStatus[] = [
        "OPEN",
        "WAITING_FOR_USER",
        "WAITING_FOR_SUPPORT",
        "RESOLVED",
        "CLOSED",
      ];
      if (!validStatuses.includes(body.status)) {
        return NextResponse.json(
          {
            success: false,
            error: "INVALID_STATUS",
            message: `Status must be one of: ${validStatuses.join(", ")}`,
          },
          { status: 400 }
        );
      }

      const isReopen =
        (currentTicket.status === "RESOLVED" || currentTicket.status === "CLOSED") &&
        body.status !== "RESOLVED" &&
        body.status !== "CLOSED";

      if (isReopen) {
        const canReopen = isSuper || Boolean(auth.capabilities?.["support.ticket.reopen"]);
        if (!canReopen) {
          return NextResponse.json(
            {
              success: false,
              error: "INSUFFICIENT_CAPABILITY",
              requiredCapability: "support.ticket.reopen",
              message: "Staff member lacks permission to reopen resolved tickets.",
            },
            { status: 403 }
          );
        }
        updateData.resolvedAt = null;
        updateData.resolvedByStaffId = null;
      } else {
        const isResolveTarget = body.status === "RESOLVED" || body.status === "CLOSED";
        const canStatus =
          isSuper ||
          Boolean(auth.capabilities?.["support.ticket.status.change"]) ||
          (isResolveTarget && Boolean(auth.capabilities?.["support.ticket.resolve"]));
        if (!canStatus) {
          return NextResponse.json(
            {
              success: false,
              error: "INSUFFICIENT_CAPABILITY",
              requiredCapability: "support.ticket.status.change",
              message: "Staff member lacks permission to change ticket status.",
            },
            { status: 403 }
          );
        }

        const isAlreadyClosed =
          currentTicket.status === "RESOLVED" || currentTicket.status === "CLOSED";
        if ((body.status === "RESOLVED" || body.status === "CLOSED") && !isAlreadyClosed) {
          updateData.resolvedAt = new Date();
          updateData.resolvedByStaffId = auth.user.id;
        }
      }

      updateData.status = body.status;
      auditChanges.status = {
        from: currentTicket.status,
        to: body.status,
      };
    }

    // 3. Priority Mutation
    if (body.priority !== undefined) {
      const validPriorities: SupportPriority[] = ["LOW", "NORMAL", "HIGH", "URGENT"];
      if (!validPriorities.includes(body.priority)) {
        return NextResponse.json(
          {
            success: false,
            error: "INVALID_PRIORITY",
            message: `Priority must be one of: ${validPriorities.join(", ")}`,
          },
          { status: 400 }
        );
      }

      const canPriority = isSuper || Boolean(auth.capabilities?.["support.ticket.priority.change"]);
      if (!canPriority) {
        return NextResponse.json(
          {
            success: false,
            error: "INSUFFICIENT_CAPABILITY",
            requiredCapability: "support.ticket.priority.change",
            message: "Staff member lacks permission to change ticket priority.",
          },
          { status: 403 }
        );
      }

      updateData.priority = body.priority;
      auditChanges.priority = {
        from: currentTicket.priority,
        to: body.priority,
      };
    }

    // Execute atomic CAS update
    const casWhere: any = { id };
    if (body.expectedPreviousAssigneeId !== undefined) {
      casWhere.assignedToStaffId = body.expectedPreviousAssigneeId ?? null;
    }

    const casResult = await prisma.supportConversation.updateMany({
      where: casWhere,
      data: updateData,
    });

    if (casResult.count === 0) {
      const latestTicket = await prisma.supportConversation.findUnique({
        where: { id },
        include: {
          assignedStaff: { select: { id: true, name: true, email: true, role: true } },
        },
      });
      return NextResponse.json(
        {
          success: false,
          error: "CONCURRENCY_CONFLICT",
          message: "Ticket assignment has changed concurrently. Please refresh the ticket.",
          currentAssignee: latestTicket?.assignedStaff || null,
          currentAssigneeId: latestTicket?.assignedToStaffId || null,
        },
        { status: 409 }
      );
    }

    const canViewInternalNotes = Boolean(
      isSuper || (auth.capabilities && auth.capabilities["support.ticket.internal_notes.view"])
    );

    const updated = await prisma.supportConversation.findUniqueOrThrow({
      where: { id },
      include: {
        user: { select: { id: true, name: true, email: true } },
        assignedStaff: { select: { id: true, name: true, email: true, role: true } },
        team: { select: { id: true, name: true, code: true } },
        _count: {
          select: {
            messages: canViewInternalNotes ? true : { where: { isInternalNote: false } },
            attachments: canViewInternalNotes
              ? true
              : { where: { OR: [{ messageId: null }, { message: { isInternalNote: false } }] } },
          },
        },
      },
    });

    // Record audit trail
    await createAuditLog({
      action: "DESKTOP_SUPPORT_TICKET_UPDATE",
      adminId: auth.user.id,
      userId: updated.userId,
      metadata: {
        ticketId: id,
        changes: auditChanges,
        clientDeviceId: auth.device?.clientDeviceId || "desktop",
      },
    });

    const response: SupportActionResponse = {
      success: true,
      message: "Ticket updated successfully.",
      ticket: {
        id: updated.id,
        reference: `#${updated.id.slice(-6).toUpperCase()}`,
        subject: updated.subject,
        category: updated.category as SupportCategory,
        status: updated.status as SupportStatus,
        priority: updated.priority as SupportPriority,
        slaStatus: updated.slaStatus as SupportSlaStatus,
        userId: updated.userId,
        userName: updated.user?.name || null,
        userEmail: updated.user?.email || null,
        assignedStaffId: updated.assignedToStaffId,
        assignedStaffName: updated.assignedStaff?.name || updated.assignedStaff?.email || null,
        teamId: updated.teamId,
        teamName: updated.team?.name || null,
        messagesCount: updated._count?.messages ?? 0,
        attachmentsCount: updated._count?.attachments ?? 0,
        isUnreadForStaff: false,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    };

    return NextResponse.json(response);
  } catch (err: any) {
    console.error("[Desktop Admin Support Ticket Update API Error]:", err);
    return NextResponse.json(
      { success: false, error: "INTERNAL_ERROR", message: "Failed to update support ticket." },
      { status: 500 }
    );
  }
}
