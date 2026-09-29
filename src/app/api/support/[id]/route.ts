import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser } from "@/lib/auth-server";
import { isPlatformStaffRole } from "@/lib/types";
import { hasPlatformPermission } from "@/lib/permissions/service";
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
        (await hasPlatformPermission(user.id, "support.view")) ||
        (await hasPlatformPermission(user.id, "support.resolve"));
    }

    if (!isAuthor && !isAuthorizedStaff) {
      return NextResponse.json({ error: "Access denied to this ticket" }, { status: 403 });
    }

    return NextResponse.json({
      success: true,
      conversation: {
        ...conversation,
        messages: conversation.messages.map((m) => ({
          id: m.id,
          content: m.body,
          body: m.body,
          senderRole: m.senderType === "STAFF" ? "STAFF" : "STUDENT",
          senderType: m.senderType,
          createdAt: m.createdAt.toISOString(),
          sender: m.sender,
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
        attachments: (conversation.attachments || []).map((a) => ({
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
      isAuthorizedStaff = await hasPlatformPermission(user.id, "support.reply");
    }

    if (!isAuthor && !isAuthorizedStaff) {
      return NextResponse.json({ error: "Access denied to this ticket" }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const { content, attachmentIds } = body;

    if ((!content || typeof content !== "string" || !content.trim()) && (!Array.isArray(attachmentIds) || attachmentIds.length === 0)) {
      return NextResponse.json({ error: "Message content or attachment is required" }, { status: 400 });
    }

    const senderType = isAuthor ? "USER" : "STAFF";
    const nextStatus = isAuthor ? "WAITING_FOR_SUPPORT" : "WAITING_FOR_USER";

    const [newMessage] = await prisma.$transaction([
      prisma.supportMessage.create({
        data: {
          conversationId: id,
          senderId: user.id,
          senderType,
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
          status: conversation.status === "CLOSED" ? "OPEN" : nextStatus,
          updatedAt: new Date(),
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

    // Cancel purge schedule if ticket was reopened
    if (conversation.status === "RESOLVED" || conversation.status === "CLOSED") {
      await syncTicketAttachmentsPurgeSchedule(id, nextStatus);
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

    // Multi-channel notifications via Resend (failure never rolls back DB message)
    if (isAuthor) {
      try {
        await sendStudentTicketReplyNotificationEmail({
          ticketId: id,
          ticketNumber: (conversation as any).ticketNumber || id.slice(-6).toUpperCase(),
          studentName: user.name || "Student",
          message: (content || "New attachment added").trim(),
        });
      } catch (emailErr) {
        console.error("[Student Reply Email] Failed to notify support desk:", emailErr);
      }
    } else {
      try {
        const student = await prisma.user.findUnique({
          where: { id: conversation.userId },
          select: { name: true, email: true },
        });
        if (student?.email) {
          await sendStaffTicketReplyNotificationEmail({
            ticketId: id,
            ticketNumber: (conversation as any).ticketNumber || id.slice(-6).toUpperCase(),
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

    return NextResponse.json({
      success: true,
      message: {
        id: newMessage.id,
        content: newMessage.body,
        body: newMessage.body,
        senderRole: newMessage.senderType === "STAFF" ? "STAFF" : "STUDENT",
        senderType: newMessage.senderType,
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
