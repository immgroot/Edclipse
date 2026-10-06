import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser } from "@/lib/auth-server";
import { isPlatformStaffRole } from "@/lib/types";
import { hasStaffCapability40 } from "@/lib/permissions/service-4-0";
import { syncTicketAttachmentsPurgeSchedule } from "@/lib/support-attachments";
import {
  sendStudentTicketReplyNotificationEmail,
  sendStaffTicketReplyNotificationEmail,
} from "@/lib/email";

export const dynamic = "force-dynamic";

export async function GET(req: Request, props: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await props.params;
    const { user, error } = await requireActiveUser();
    if (error || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const conversation = await prisma.supportConversation.findUnique({
      where: { id },
      include: {
        user: {
          select: { id: true, name: true, email: true },
        },
        assignedStaff: {
          select: { id: true, name: true, email: true, role: true },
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
                isPurged: true,
                purgedAt: true,
                purgeAfter: true,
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
            isPurged: true,
            purgedAt: true,
            purgeAfter: true,
            createdAt: true,
          },
        },
      },
    });

    if (!conversation) {
      return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
    }

    // IDOR Authorization Check
    const isAuthor = conversation.userId === user.id;
    let isAuthorizedStaff = false;

    if (!isAuthor && isPlatformStaffRole(user.role)) {
      isAuthorizedStaff =
        (await hasStaffCapability40(user.id, "support.ticket.view")) ||
        (await hasStaffCapability40(user.id, "support.desk.queue.view"));
    }

    if (!isAuthor && !isAuthorizedStaff) {
      return NextResponse.json({ error: "Access denied to this ticket" }, { status: 403 });
    }

    // Filter messages: exclude internal notes unless staff possesses support.ticket.internal_notes.view!
    const canViewInternalNotes = isAuthorizedStaff && (await hasStaffCapability40(user.id, "support.ticket.internal_notes.view"));
    const visibleMessages = canViewInternalNotes
      ? conversation.messages
      : conversation.messages.filter((m) => !m.isInternalNote);

    const visibleAttachments = isAuthorizedStaff
      ? (conversation.attachments || [])
      : (conversation.attachments || []).filter((a) => {
          if (!a.messageId) return true;
          const linkedMsg = conversation.messages.find((m) => m.id === a.messageId);
          return !linkedMsg || !linkedMsg.isInternalNote;
        });

    // Authoritative Read Tracking
    if (isAuthorizedStaff) {
      await prisma.supportConversation.update({
        where: { id },
        data: { lastStaffReadAt: new Date() },
      });
    } else if (isAuthor) {
      await prisma.supportConversation.update({
        where: { id },
        data: { lastStudentReadAt: new Date() },
      });
    }

    return NextResponse.json({
      success: true,
      conversation: {
        ...conversation,
        handoverSummary: isAuthorizedStaff ? conversation.handoverSummary : null,
        internalStaffOnly: isAuthorizedStaff,
        messages: visibleMessages.map((m) => ({
          id: m.id,
          content: m.body,
          body: m.body,
          senderRole: m.senderType === "STAFF" ? "STAFF" : "STUDENT",
          senderType: m.senderType,
          isInternalNote: isAuthorizedStaff ? m.isInternalNote : false,
          createdAt: m.createdAt.toISOString(),
          sender: isAuthorizedStaff
            ? m.sender
            : {
                id: m.sender.id,
                name: m.sender.role === "STUDENT" ? m.sender.name : "Edclipse Support",
                email: m.sender.role === "STUDENT" ? m.sender.email : null,
                role: m.sender.role,
              },
          attachments: (m.attachments || []).map((a) => ({
            id: a.id,
            filename: a.filename,
            originalName: a.originalName,
            mimeType: a.mimeType,
            fileSizeBytes: a.fileSizeBytes,
            isPurged: a.isPurged,
            purgedAt: a.purgedAt?.toISOString() || null,
            purgeAfter: a.purgeAfter?.toISOString() || null,
            createdAt: a.createdAt.toISOString(),
          })),
        })),
        attachments: visibleAttachments.map((a) => ({
          id: a.id,
          messageId: a.messageId,
          filename: a.filename,
          originalName: a.originalName,
          mimeType: a.mimeType,
          fileSizeBytes: a.fileSizeBytes,
          isPurged: a.isPurged,
          purgedAt: a.purgedAt?.toISOString() || null,
          purgeAfter: a.purgeAfter?.toISOString() || null,
          createdAt: a.createdAt.toISOString(),
        })),
      },
    });
  } catch (err: any) {
    console.error("[Get Support Ticket Messages Error]:", err);
    return NextResponse.json({ error: "Failed to load ticket messages" }, { status: 500 });
  }
}

export async function POST(req: Request, props: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await props.params;
    const { user, error } = await requireActiveUser();
    if (error || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const conversation = await prisma.supportConversation.findUnique({
      where: { id },
    });

    if (!conversation) {
      return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
    }

    const isAuthor = conversation.userId === user.id;
    let isAuthorizedStaff = false;

    if (!isAuthor && isPlatformStaffRole(user.role)) {
      isAuthorizedStaff = await hasStaffCapability40(user.id, "support.ticket.reply");
    }

    if (!isAuthor && !isAuthorizedStaff) {
      return NextResponse.json({ error: "Access denied to this ticket" }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const { content, attachmentIds, isInternalNote = false, statusUpdate } = body;

    if (isInternalNote) {
      if (!isAuthorizedStaff) {
        return NextResponse.json(
          { error: "Only platform staff may create internal notes" },
          { status: 403 }
        );
      }
      const canPostInternal = await hasStaffCapability40(user.id, "support.ticket.internal_notes.post");
      if (!canPostInternal) {
        return NextResponse.json(
          { error: "Access denied. Missing capability: support.ticket.internal_notes.post" },
          { status: 403 }
        );
      }
    }

    if ((!content || typeof content !== "string" || !content.trim()) && (!Array.isArray(attachmentIds) || attachmentIds.length === 0)) {
      return NextResponse.json({ error: "Message content or attachment is required" }, { status: 400 });
    }

    const effectiveIsInternal = Boolean(isInternalNote) && isAuthorizedStaff;
    const senderType = isAuthor ? "USER" : "STAFF";

    // Determine target conversation status
    let targetStatus = conversation.status;
    let resolvedAt: Date | null = conversation.resolvedAt;
    let resolvedByStaffId: string | null = conversation.resolvedByStaffId;

    if (effectiveIsInternal) {
      // Internal note does NOT change status unless explicitly requested by authorized staff
      if (statusUpdate && (await hasStaffCapability40(user.id, "support.ticket.status.change"))) {
        targetStatus = statusUpdate;
        if (targetStatus === "RESOLVED" || targetStatus === "CLOSED") {
          resolvedAt = new Date();
          resolvedByStaffId = user.id;
        }
      }
    } else {
      if (statusUpdate && isAuthorizedStaff && (await hasStaffCapability40(user.id, "support.ticket.status.change"))) {
        targetStatus = statusUpdate;
      } else {
        targetStatus = isAuthor
          ? (conversation.status === "CLOSED" ? "OPEN" : "WAITING_FOR_SUPPORT")
          : "WAITING_FOR_USER";
      }

      if (targetStatus === "RESOLVED" || targetStatus === "CLOSED") {
        resolvedAt = new Date();
        resolvedByStaffId = user.id;
      }
    }

    const [newMessage] = await prisma.$transaction([
      prisma.supportMessage.create({
        data: {
          conversationId: id,
          senderId: user.id,
          senderType,
          isInternalNote: effectiveIsInternal,
          body: (content || "").trim(),
        },
        include: {
          sender: {
            select: { id: true, name: true, email: true, role: true },
          },
        },
      }),
      prisma.supportConversation.update({
        where: { id },
        data: {
          status: targetStatus,
          resolvedAt,
          resolvedByStaffId,
          updatedAt: new Date(),
          ...(senderType === "USER"
            ? { lastStudentReadAt: new Date() }
            : { lastStaffReadAt: new Date() }),
        },
      }),
    ]);

    // Link any pending attachments to this new message
    if (Array.isArray(attachmentIds) && attachmentIds.length > 0) {
      await prisma.supportAttachment.updateMany({
        where: {
          id: { in: attachmentIds },
          conversationId: id,
        },
        data: {
          messageId: newMessage.id,
        },
      });
    }

    // Sync purge schedule if ticket status changed to/from resolved
    if (targetStatus === "RESOLVED" || targetStatus === "CLOSED" || conversation.status === "RESOLVED" || conversation.status === "CLOSED") {
      await syncTicketAttachmentsPurgeSchedule(id, targetStatus, resolvedAt);
    }

    const attachments = await prisma.supportAttachment.findMany({
      where: { messageId: newMessage.id },
      select: {
        id: true,
        filename: true,
        originalName: true,
        mimeType: true,
        fileSizeBytes: true,
        isPurged: true,
        purgedAt: true,
        purgeAfter: true,
        createdAt: true,
      },
    });

    // Multi-channel notifications via Resend and In-App Notifications (NEVER notify student for internal notes)
    if (!effectiveIsInternal) {
      const ticketRef = (conversation as any).ticketNumber || id.slice(-6).toUpperCase();
      if (isAuthor) {
        // 1. Notify assigned staff member via In-App Notification
        if (conversation.assignedToStaffId) {
          try {
            await prisma.notification.create({
              data: {
                userId: conversation.assignedToStaffId,
                title: `Student replied to #${ticketRef}`,
                message: `${user.name || "Student"} replied: "${(content || "New attachment added").slice(0, 80)}"`,
                link: `/admin/support?id=${id}`,
                type: "SYSTEM",
              },
            });
          } catch (notifErr) {
            console.error("[In-App Notification Error] Staff notification failed:", notifErr);
          }
        }

        // 2. Email notification
        try {
          await sendStudentTicketReplyNotificationEmail({
            ticketId: id,
            ticketNumber: ticketRef,
            studentName: user.name || "Student",
            message: (content || "New attachment added").trim(),
          });
        } catch (emailErr) {
          console.error("[Student Reply Email] Failed to notify support desk:", emailErr);
        }
      } else {
        // 1. Notify student via In-App Notification with deep link
        try {
          await prisma.notification.create({
            data: {
              userId: conversation.userId,
              title: `Support replied to #${ticketRef}`,
              message: `${user.name || "Support Specialist"} replied: "${(content || "New attachment added").slice(0, 80)}"`,
              link: `/support?id=${id}`,
              type: "SYSTEM",
            },
          });
        } catch (notifErr) {
          console.error("[In-App Notification Error] Student notification failed:", notifErr);
        }

        // 2. Email notification
        try {
          const student = await prisma.user.findUnique({
            where: { id: conversation.userId },
            select: { name: true, email: true },
          });
          if (student?.email) {
            await sendStaffTicketReplyNotificationEmail({
              ticketId: id,
              ticketNumber: ticketRef,
              studentName: student.name || "Student",
              studentEmail: student.email,
              staffName: user.name || "Support Specialist",
              message: (content || "New attachment added").trim(),
            });
          }
        } catch (emailErr) {
          console.error("[Staff Reply Email] Failed to notify student:", emailErr);
        }
      }
    } else {
      // Internal Note: Parse mentions for active staff members
      const ticketRef = (conversation as any).ticketNumber || id.slice(-6).toUpperCase();
      const mentionMatches = (content || "").match(/@([a-zA-Z0-9._-]+)/g);
      if (mentionMatches && mentionMatches.length > 0) {
        const cleanedMentions = mentionMatches.map((m: string) => m.slice(1).toLowerCase());
        const mentionedStaff = await prisma.user.findMany({
          where: {
            staffStatus: "ACTIVE",
            id: { not: user.id },
            OR: [
              ...cleanedMentions.map((handle: string) => ({ email: { contains: handle, mode: "insensitive" as const } })),
              ...cleanedMentions.map((handle: string) => ({ name: { contains: handle, mode: "insensitive" as const } })),
            ],
          },
          select: { id: true, email: true, name: true },
        });

        for (const target of mentionedStaff) {
          try {
            await prisma.notification.create({
              data: {
                userId: target.id,
                title: `Mentioned in #${ticketRef}`,
                message: `${user.name || user.email} mentioned you in an internal note: "${(content || "").slice(0, 80)}"`,
                link: `/admin/support?id=${id}`,
                type: "SYSTEM",
              },
            });
          } catch (notifErr) {
            console.error("[Mention Notification Error]:", notifErr);
          }
        }
      }
    }

    return NextResponse.json({
      success: true,
      message: {
        id: newMessage.id,
        content: newMessage.body,
        body: newMessage.body,
        senderRole: newMessage.senderType === "STAFF" ? "STAFF" : "STUDENT",
        senderType: newMessage.senderType,
        isInternalNote: newMessage.isInternalNote,
        createdAt: newMessage.createdAt.toISOString(),
        sender: newMessage.sender,
        attachments: attachments.map((a) => ({
          id: a.id,
          filename: a.filename,
          originalName: a.originalName,
          mimeType: a.mimeType,
          fileSizeBytes: a.fileSizeBytes,
          isPurged: a.isPurged,
          purgedAt: a.purgedAt?.toISOString() || null,
          purgeAfter: a.purgeAfter?.toISOString() || null,
          createdAt: a.createdAt.toISOString(),
        })),
      },
    });
  } catch (err: any) {
    console.error("[Post Support Message Error]:", err);
    return NextResponse.json({ error: "Failed to send message" }, { status: 500 });
  }
}
