import { prisma } from "@/lib/db";
import { requireActiveUser } from "@/lib/auth-server";
import { isPlatformStaffRole } from "@/lib/types";
import { hasPlatformPermission } from "@/lib/permissions/service";

export const dynamic = "force-dynamic";

export async function GET(req: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const { user, error } = await requireActiveUser();
  if (error || !user) {
    return new Response("Unauthorized", { status: 401 });
  }

  const conversation = await prisma.supportConversation.findUnique({
    where: { id },
    select: { id: true, userId: true, status: true, updatedAt: true },
  });

  if (!conversation) {
    return new Response("Not found", { status: 404 });
  }

  // IDOR Authorization
  const isAuthor = conversation.userId === user.id;
  let isAuthorizedStaff = false;
  if (!isAuthor && isPlatformStaffRole(user.role)) {
    isAuthorizedStaff = await hasPlatformPermission(user.id, "support.view");
  }

  if (!isAuthor && !isAuthorizedStaff) {
    return new Response("Forbidden", { status: 403 });
  }

  const encoder = new TextEncoder();
  let isClosed = false;

  const stream = new ReadableStream({
    async start(controller) {
      let lastKnownStatus = conversation.status;
      let lastKnownUpdatedAt = conversation.updatedAt.getTime();
      let lastChecked = Date.now();

      // Send initial state event
      const initialPayload = JSON.stringify({
        ticketId: conversation.id,
        status: conversation.status,
        timestamp: Date.now(),
      });
      controller.enqueue(encoder.encode(`event: init\ndata: ${initialPayload}\n\n`));

      const interval = setInterval(async () => {
        if (isClosed) {
          clearInterval(interval);
          return;
        }

        try {
          // Check for status change or updated conversation
          const currentConv = await prisma.supportConversation.findUnique({
            where: { id },
            select: { status: true, updatedAt: true },
          });

          if (!currentConv) {
            clearInterval(interval);
            controller.close();
            return;
          }

          if (currentConv.status !== lastKnownStatus) {
            lastKnownStatus = currentConv.status;
            controller.enqueue(
              encoder.encode(
                `event: status_change\ndata: ${JSON.stringify({
                  status: currentConv.status,
                  updatedAt: currentConv.updatedAt,
                })}\n\n`
              )
            );
          }

          // Check for new messages since last check
          const messageWhere: any = {
            conversationId: id,
            createdAt: { gt: new Date(lastChecked - 1000) }, // 1s buffer for clock drift
          };
          if (!isAuthorizedStaff) {
            messageWhere.isInternalNote = false;
          }

          const newMessages = await prisma.supportMessage.findMany({
            where: messageWhere,
            orderBy: { createdAt: "asc" },
            include: {
              sender: {
                select: { id: true, name: true, email: true, role: true },
              },
            },
          });

          lastChecked = Date.now();

          for (const msg of newMessages) {
            controller.enqueue(
              encoder.encode(
                `event: message\ndata: ${JSON.stringify({
                  id: msg.id,
                  content: msg.body,
                  body: msg.body,
                  senderRole: msg.senderType === "STAFF" ? "STAFF" : "STUDENT",
                  senderType: msg.senderType,
                  createdAt: msg.createdAt.toISOString(),
                  sender: msg.sender,
                })}\n\n`
              )
            );
          }

          // Heartbeat ping
          controller.enqueue(encoder.encode(`: ping\n\n`));
        } catch (err) {
          console.error("[SSE Support Stream Error]:", err);
          clearInterval(interval);
          try {
            controller.close();
          } catch {}
        }
      }, 2500);

      // Cleanly end connection after 25s for serverless execution friendliness
      const timeout = setTimeout(() => {
        clearInterval(interval);
        if (!isClosed) {
          try {
            controller.enqueue(encoder.encode(`event: reconnect\ndata: {}\n\n`));
            controller.close();
          } catch {}
        }
      }, 25000);

      req.signal.addEventListener("abort", () => {
        isClosed = true;
        clearInterval(interval);
        clearTimeout(timeout);
      });
    },
    cancel() {
      isClosed = true;
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
