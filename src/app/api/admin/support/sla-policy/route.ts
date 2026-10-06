import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffCapability40, requireStaffAnyCapability40 } from "@/lib/permissions/service-4-0";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/support/sla-policy
 * Returns SLA policies configured for each priority tier.
 */
export async function GET(req: Request) {
  try {
    const auth = await requireStaffAnyCapability40(["support.desk.queue.view", "support.ticket.view"]);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const policies = await prisma.slaPolicy.findMany({
      orderBy: { firstResponseMinutes: "asc" },
    });

    return NextResponse.json({
      success: true,
      policies: policies.map((p) => ({
        id: p.id,
        priority: p.priority,
        firstResponseMinutes: p.firstResponseMinutes,
        firstResponseHours: Math.round((p.firstResponseMinutes / 60) * 10) / 10,
        resolutionMinutes: p.resolutionMinutes,
        resolutionHours: Math.round((p.resolutionMinutes / 60) * 10) / 10,
        warningThresholdMinutes: p.warningThresholdMinutes,
        updatedAt: p.updatedAt,
      })),
    });
  } catch (err: any) {
    console.error("[Get SLA Policy Error]:", err);
    return NextResponse.json({ error: "Failed to load SLA policies" }, { status: 500 });
  }
}

/**
 * PUT /api/admin/support/sla-policy
 * Updates or configures the SLA targets for a priority tier.
 */
export async function PUT(req: Request) {
  try {
    const auth = await requireStaffCapability40("support.ticket.escalate");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json().catch(() => ({}));
    const { priority, firstResponseMinutes, resolutionMinutes, warningThresholdMinutes } = body;

    const validPriorities = ["URGENT", "HIGH", "NORMAL", "LOW"];
    if (!priority || !validPriorities.includes(priority)) {
      return NextResponse.json(
        { error: `Valid priority (${validPriorities.join(", ")}) is required.` },
        { status: 400 }
      );
    }

    const firstResp = Number(firstResponseMinutes);
    const resol = Number(resolutionMinutes);
    const warn = Number(warningThresholdMinutes) || 60;

    if (isNaN(firstResp) || firstResp <= 0 || isNaN(resol) || resol <= 0) {
      return NextResponse.json(
        { error: "firstResponseMinutes and resolutionMinutes must be positive numbers." },
        { status: 400 }
      );
    }

    if (resol < firstResp) {
      return NextResponse.json(
        { error: "Resolution target cannot be shorter than First Response target." },
        { status: 400 }
      );
    }

    const updated = await prisma.slaPolicy.upsert({
      where: { priority },
      update: {
        firstResponseMinutes: firstResp,
        resolutionMinutes: resol,
        warningThresholdMinutes: warn,
      },
      create: {
        priority,
        firstResponseMinutes: firstResp,
        resolutionMinutes: resol,
        warningThresholdMinutes: warn,
      },
    });

    await prisma.auditLog.create({
      data: {
        action: "SLA_POLICY_UPDATED",
        userId: auth.user.id,
        metadata: JSON.stringify({
          priority,
          firstResponseMinutes: firstResp,
          resolutionMinutes: resol,
          warningThresholdMinutes: warn,
        }),
      },
    });

    return NextResponse.json({
      success: true,
      message: `SLA policy for ${priority} priority updated successfully.`,
      policy: updated,
    });
  } catch (err: any) {
    console.error("[Update SLA Policy Error]:", err);
    return NextResponse.json({ error: "Failed to update SLA policy" }, { status: 500 });
  }
}

/**
 * POST /api/admin/support/sla-policy
 * Evaluates active tickets against SLA targets and sends deduplicated warning/breach notifications.
 */
export async function POST(req: Request) {
  try {
    const auth = await requireStaffAnyCapability40(["support.ticket.escalate", "support.desk.queue.view"]);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const now = new Date();
    const fourHoursAgo = new Date(now.getTime() - 4 * 60 * 60 * 1000);

    // Fetch active unresolved tickets
    const activeTickets = await prisma.supportConversation.findMany({
      where: {
        status: { in: ["OPEN", "WAITING_FOR_SUPPORT", "IN_PROGRESS", "ESCALATED"] },
      },
      include: {
        assignedStaff: { select: { id: true, name: true, email: true } },
        team: { select: { id: true, name: true, teamLeadId: true } },
      },
      take: 50,
    });

    let warningsCount = 0;
    let breachesCount = 0;
    let notificationsSent = 0;

    for (const ticket of activeTickets) {
      let isBreached = false;
      let isWarning = false;

      if (ticket.firstResponseTarget && !ticket.firstResponseAt) {
        const msLeft = ticket.firstResponseTarget.getTime() - now.getTime();
        if (msLeft < 0) isBreached = true;
        else if (msLeft < 2 * 60 * 60 * 1000) isWarning = true;
      }

      if (ticket.resolutionTarget && !ticket.resolvedAt) {
        const msLeft = ticket.resolutionTarget.getTime() - now.getTime();
        if (msLeft < 0) isBreached = true;
        else if (msLeft < 2 * 60 * 60 * 1000) isWarning = true;
      }

      const targetStatus = isBreached ? "BREACHED" : isWarning ? "APPROACHING_BREACH" : "HEALTHY";

      if (targetStatus !== ticket.slaStatus) {
        await prisma.supportConversation.update({
          where: { id: ticket.id },
          data: { slaStatus: targetStatus },
        });

        if (isBreached) breachesCount++;
        else if (isWarning) warningsCount++;
      }

      // Deduplicated notification: only send if warning or breach and no recent notification exists
      if (isWarning || isBreached) {
        const notifTypeTitle = isBreached ? "SLA Breached" : "SLA Warning";
        const ticketRef = `#${ticket.id.slice(-6).toUpperCase()}`;

        // Deduplication check: check if notification exists within cooldown window (4 hours)
        const recentNotif = await prisma.notification.findFirst({
          where: {
            createdAt: { gt: fourHoursAgo },
            title: { startsWith: notifTypeTitle },
            message: { contains: ticketRef },
          },
        });

        if (!recentNotif) {
          const recipients = new Set<string>();
          if (ticket.assignedToStaffId) recipients.add(ticket.assignedToStaffId);
          if (ticket.team?.teamLeadId) recipients.add(ticket.team.teamLeadId);

          for (const recipientId of recipients) {
            await prisma.notification.create({
              data: {
                userId: recipientId,
                title: `${notifTypeTitle}: Ticket ${ticketRef}`,
                message: `Ticket ${ticketRef} (${ticket.subject}) is ${isBreached ? "in breach of" : "approaching"} its SLA target.`,
                link: `/admin/support?ticketId=${ticket.id}`,
                type: "SYSTEM",
              },
            });
            notificationsSent++;
          }
        }
      }
    }

    return NextResponse.json({
      success: true,
      evaluatedCount: activeTickets.length,
      warningsCount,
      breachesCount,
      notificationsSent,
    });
  } catch (err: any) {
    console.error("[Evaluate SLA Notifications Error]:", err);
    return NextResponse.json({ error: "Failed to evaluate SLA notifications" }, { status: 500 });
  }
}

