import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser } from "@/lib/auth-server";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function GET() {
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
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    });

    return NextResponse.json({
      success: true,
      conversations,
    });
  } catch (err: any) {
    console.error("[Get User Support Tickets Error]:", err);
    return NextResponse.json({ error: "Failed to load support tickets" }, { status: 500 });
  }
}

export async function POST(req: Request) {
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

    const conversation = await prisma.$transaction(async (tx) => {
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

      return conv;
    });

    return NextResponse.json({
      success: true,
      conversationId: conversation.id,
      message: "Support ticket created successfully.",
    });
  } catch (err: any) {
    console.error("[Create Support Ticket Error]:", err);
    return NextResponse.json({ error: "Failed to create support ticket" }, { status: 500 });
  }
}
