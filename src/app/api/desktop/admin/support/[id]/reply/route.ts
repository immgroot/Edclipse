import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireDesktopStaff, parseJsonBody } from "@/lib/desktop-auth";
import { createAuditLog } from "@/lib/auth-server";
import {
  SupportReplyRequest,
  SupportActionResponse,
  SupportStatus,
} from "@edclipse/contracts/support";

export const dynamic = "force-dynamic";

/**
 * POST /api/desktop/admin/support/[id]/reply
 * Posts a staff reply or internal note to a support ticket.
 *
 * Security & RBAC:
 * - Requires authenticated desktop staff session (`requireDesktopStaff`).
 * - Validates active device trust and non-suspended account standing.
 * - Granular RBAC 4.0 capability enforcement:
 *   - Public reply: `support.ticket.reply` (or SuperAdmin).
 *   - Internal note: `support.ticket.internal_notes.post` (or SuperAdmin).
 * - Automatic status lifecycle transition:
 *   - Public staff reply: auto-advances ticket status to `WAITING_FOR_USER`.
 *   - Internal note: preserves existing ticket status unless explicit `statusUpdate` is passed.
 * - Records full audit log.
 */
export async function POST(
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

    const parsed = await parseJsonBody<SupportReplyRequest>(req);
    if (!parsed.ok) {
      return parsed.response;
    }
    const { body: messageText, isInternalNote = false, statusUpdate } = parsed.data || {};

    if (typeof isInternalNote !== "boolean") {
      return NextResponse.json(
        { success: false, error: "INVALID_REQUEST", message: "isInternalNote must be a boolean." },
        { status: 400 }
      );
    }

    if (!messageText || typeof messageText !== "string" || !messageText.trim()) {
      return NextResponse.json(
        { success: false, error: "EMPTY_BODY", message: "Reply body cannot be empty." },
        { status: 400 }
      );
    }

    const isSuper =
      auth.user.role === "SUPER_ADMIN" ||
      auth.user.role === "FOUNDER" ||
      auth.user.superAdminClaimedAt != null;

    // Granular capability check
    if (isInternalNote) {
      const canPostInternal =
        isSuper || Boolean(auth.capabilities?.["support.ticket.internal_notes.post"]);
      if (!canPostInternal) {
        return NextResponse.json(
          {
            success: false,
            error: "INSUFFICIENT_CAPABILITY",
            requiredCapability: "support.ticket.internal_notes.post",
            message: "Staff member lacks permission to post internal notes.",
          },
          { status: 403 }
        );
      }
    } else {
      const canReply = isSuper || Boolean(auth.capabilities?.["support.ticket.reply"]);
      if (!canReply) {
        return NextResponse.json(
          {
            success: false,
            error: "INSUFFICIENT_CAPABILITY",
            requiredCapability: "support.ticket.reply",
            message: "Staff member lacks permission to reply to support tickets.",
          },
          { status: 403 }
        );
      }
    }

    const ticket = await prisma.supportConversation.findUnique({
      where: { id },
    });

    if (!ticket) {
      return NextResponse.json(
        { success: false, error: "NOT_FOUND", message: "Support ticket not found." },
        { status: 404 }
      );
    }

    const validStatuses: SupportStatus[] = [
      "OPEN",
      "WAITING_FOR_USER",
      "WAITING_FOR_SUPPORT",
      "RESOLVED",
      "CLOSED",
    ];

    if (statusUpdate !== undefined && !validStatuses.includes(statusUpdate)) {
      return NextResponse.json(
        {
          success: false,
          error: "INVALID_STATUS",
          message: `Status must be one of: ${validStatuses.join(", ")}`,
        },
        { status: 400 }
      );
    }

    const now = new Date();
    let targetStatus: SupportStatus = ticket.status as SupportStatus;
    let resolvedAt: Date | null = ticket.resolvedAt;
    let resolvedByStaffId: string | null = ticket.resolvedByStaffId;

    if (isInternalNote) {
      // Internal note does NOT change status unless explicit statusUpdate is provided
      if (statusUpdate) {
        const canChangeStatus =
          isSuper || Boolean(auth.capabilities?.["support.ticket.status.change"]);
        if (!canChangeStatus) {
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
        targetStatus = statusUpdate;
      }
    } else {
      // Public reply transitions status to WAITING_FOR_USER unless explicit statusUpdate provided
      if (statusUpdate) {
        const canChangeStatus =
          isSuper || Boolean(auth.capabilities?.["support.ticket.status.change"]);
        if (!canChangeStatus) {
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
        targetStatus = statusUpdate;
      } else {
        targetStatus = "WAITING_FOR_USER";
      }
    }

    // Handle reopening a RESOLVED or CLOSED ticket
    const isCurrentlyClosedOrResolved =
      ticket.status === "RESOLVED" || ticket.status === "CLOSED";
    const isOpenStatus =
      targetStatus === "OPEN" ||
      targetStatus === "WAITING_FOR_USER" ||
      targetStatus === "WAITING_FOR_SUPPORT";

    if (isCurrentlyClosedOrResolved && isOpenStatus) {
      const canReopen =
        isSuper || Boolean(auth.capabilities?.["support.ticket.reopen"]);
      if (!canReopen) {
        return NextResponse.json(
          {
            success: false,
            error: "INSUFFICIENT_CAPABILITY",
            requiredCapability: "support.ticket.reopen",
            message: "Staff member lacks permission to reopen resolved or closed tickets.",
          },
          { status: 403 }
        );
      }
      resolvedAt = null;
      resolvedByStaffId = null;
    } else if (
      (targetStatus === "RESOLVED" || targetStatus === "CLOSED") &&
      !isCurrentlyClosedOrResolved
    ) {
      const canResolve =
        isSuper ||
        Boolean(auth.capabilities?.["support.ticket.status.change"] || auth.capabilities?.["support.ticket.resolve"]);
      if (!canResolve) {
        return NextResponse.json(
          {
            success: false,
            error: "INSUFFICIENT_CAPABILITY",
            requiredCapability: "support.ticket.status.change",
            message: "Staff member lacks permission to resolve tickets.",
          },
          { status: 403 }
        );
      }
      resolvedAt = now;
      resolvedByStaffId = auth.user.id;
    }

    // Set firstResponseAt if this is the first staff response on ticket
    const isFirstStaffResponse = !isInternalNote && !ticket.firstResponseAt;

    // Atomic interactive transaction for message creation and conversation state update with CAS protection
    let transactionResult: {
      newMessage: any;
      updatedTicket: any;
    };

    try {
      transactionResult = await prisma.$transaction(async (tx) => {
        const updateResult = await tx.supportConversation.updateMany({
          where: {
            id,
            status: ticket.status,
          },
          data: {
            status: targetStatus,
            resolvedAt,
            resolvedByStaffId,
            lastStaffReadAt: now,
            updatedAt: now,
            ...(isFirstStaffResponse ? { firstResponseAt: now } : {}),
          },
        });

        if (updateResult.count === 0) {
          throw new Error("CONCURRENCY_CONFLICT");
        }

        const msg = await tx.supportMessage.create({
          data: {
            conversationId: id,
            senderId: auth.user.id,
            senderType: "STAFF",
            isInternalNote: Boolean(isInternalNote),
            body: messageText.trim(),
          },
        });

        const updated = await tx.supportConversation.findUniqueOrThrow({
          where: { id },
        });

        return {
          newMessage: msg,
          updatedTicket: updated,
        };
      });
    } catch (err: any) {
      if (err?.message === "CONCURRENCY_CONFLICT") {
        return NextResponse.json(
          {
            success: false,
            error: "CONCURRENCY_CONFLICT",
            message: "Ticket status was modified concurrently by another staff member. Please reload the ticket.",
          },
          { status: 409 }
        );
      }
      throw err;
    }

    const { newMessage, updatedTicket } = transactionResult;

    // Record audit log
    await createAuditLog({
      action: isInternalNote
        ? "DESKTOP_SUPPORT_INTERNAL_NOTE_POST"
        : "DESKTOP_SUPPORT_REPLY_POST",
      adminId: auth.user.id,
      userId: ticket.userId,
      metadata: {
        ticketId: id,
        messageId: newMessage.id,
        isInternalNote: Boolean(isInternalNote),
        statusTransition: {
          from: ticket.status,
          to: targetStatus,
        },
        clientDeviceId: auth.device?.clientDeviceId || "desktop",
      },
    });

    const response: SupportActionResponse = {
      success: true,
      message: isInternalNote ? "Internal note posted successfully." : "Reply sent successfully.",
    };

    return NextResponse.json(response);
  } catch (err: any) {
    console.error("[Desktop Admin Support Reply API Error]:", err);
    return NextResponse.json(
      { success: false, error: "INTERNAL_ERROR", message: "Failed to post reply." },
      { status: 500 }
    );
  }
}
