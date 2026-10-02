import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser } from "@/lib/auth-server";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";
import { sendNewTicketNotificationEmail } from "@/lib/email";
import { requireFeature } from "@/lib/features/service";

export const dynamic = "force-dynamic";

const UNRESOLVED_STATUSES = [
  "OPEN",
  "WAITING_FOR_USER",
  "WAITING_FOR_SUPPORT",
  "STAFF_REPLIED",
];

export async function GET() {
  const gate = await requireFeature("feature.support");
  if (!gate.allowed) return gate.response;

  try {
    const { user, error } = await requireActiveUser();
    if (error || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const conversations = await prisma.supportConversation.findMany({
      where: { userId: user.id },
      orderBy: { updatedAt: "desc" },
      include: {
        messages: {
          where: { isInternalNote: false },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    });

    const activeTicket = conversations.find((c) => UNRESOLVED_STATUSES.includes(c.status));

    return NextResponse.json({
      success: true,
      conversations,
      hasActiveTicket: Boolean(activeTicket),
      activeTicketId: activeTicket?.id || null,
      activeTicket: activeTicket || null,
    });
  } catch (err: any) {
    console.error("[Get User Support Tickets Error]:", err);
    return NextResponse.json({ error: "Failed to load support tickets" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const gate = await requireFeature("feature.support");
  if (!gate.allowed) return gate.response;

  try {
    const ip = getClientIp(req);
    const rl = await rateLimit(`create-ticket:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rl.success) {
      return NextResponse.json(
        { error: "Too many tickets created. Please wait a moment before trying again." },
        { status: 429 }
      );
    }

    const { user, error } = await requireActiveUser();
    if (error || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const { subject, message, priority = "NORMAL", category = "COURSE_VIDEO", courseId } = body;

    if (!subject || typeof subject !== "string" || !subject.trim()) {
      return NextResponse.json({ error: "Subject is required" }, { status: 400 });
    }

    if (!message || typeof message !== "string" || !message.trim()) {
      return NextResponse.json({ error: "Message content is required" }, { status: 400 });
    }

    const validPriorities = ["LOW", "NORMAL", "HIGH", "URGENT"];
    const effectivePriority = validPriorities.includes(priority) ? priority : "NORMAL";

    // Concurrency-safe creation: execute inside transaction with row-level lock on user
    const result = await prisma.$transaction(async (tx) => {
      // 1. Acquire exclusive lock on the student's User row to serialize concurrent creation requests
      await tx.$executeRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;

      // 2. Authoritative check: does the student already have an unresolved ticket?
      const existingActiveTicket = await tx.supportConversation.findFirst({
        where: {
          userId: user.id,
          status: { in: UNRESOLVED_STATUSES },
        },
        select: { id: true, subject: true, status: true },
      });

      if (existingActiveTicket) {
        return {
          conflict: true,
          activeTicketId: existingActiveTicket.id,
        };
      }

      // 3. Create new conversation and initial message atomically
      const conv = await tx.supportConversation.create({
        data: {
          userId: user.id,
          subject: subject.trim(),
          category: category || "OTHER",
          priority: effectivePriority,
          status: "WAITING_FOR_SUPPORT",
          relatedCourseId: courseId || null,
        },
      });

      await tx.supportMessage.create({
        data: {
          conversationId: conv.id,
          senderId: user.id,
          senderType: "USER",
          body: message.trim(),
        },
      });

      return {
        conflict: false,
        conversation: conv,
      };
    });

    if (result.conflict) {
      return NextResponse.json(
        {
          error: "You already have an unresolved support request in progress. Please continue your existing conversation.",
          code: "ACTIVE_SUPPORT_TICKET_EXISTS",
          activeTicketId: result.activeTicketId,
        },
        { status: 409 }
      );
    }

    // Notify official support desk (failure never rolls back DB record)
    try {
      await sendNewTicketNotificationEmail({
        ticketId: result.conversation!.id,
        ticketNumber: (result.conversation as any).ticketNumber || result.conversation!.id.slice(-6).toUpperCase(),
        studentName: user.name || "Student",
        studentEmail: user.email,
        subject: result.conversation!.subject,
        category: result.conversation!.category || "General",
        message: message.trim(),
      });
    } catch (emailErr) {
      console.error("[Support Ticket Email] Failed to notify support desk:", emailErr);
    }

    return NextResponse.json({
      success: true,
      conversationId: result.conversation!.id,
      message: "Support ticket created successfully.",
    });
  } catch (err: any) {
    console.error("[Create Support Ticket Error]:", err);
    return NextResponse.json({ error: "Failed to create support ticket" }, { status: 500 });
  }
}
