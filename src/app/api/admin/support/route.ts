import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  requireStaffCapability40,
  requireStaffAnyCapability40,
  hasStaffCapability40,
} from "@/lib/permissions/service-4-0";
import { formatMoney } from "@/lib/payments/regional";
import { getEffectivePermissions } from "@/lib/permissions/service";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const auth = await requireStaffAnyCapability40(["support.desk.queue.view", "support.ticket.view"]);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { searchParams } = new URL(req.url);
    const q = searchParams.get("q")?.trim();
    const status = searchParams.get("status");
    const priority = searchParams.get("priority");
    const assignedTo = searchParams.get("assignedTo");
    const category = searchParams.get("category");
    const slaStatus = searchParams.get("slaStatus");
    const teamId = searchParams.get("teamId");

    const where: any = {};
    if (status === "RESOLVED_CLOSED" || status === "RESOLVED") {
      where.status = { in: ["RESOLVED", "CLOSED"] };
    } else if (status === "ACTIVE") {
      where.status = { notIn: ["RESOLVED", "CLOSED"] };
    } else if (status && status !== "ALL") {
      where.status = status;
    }

    if (priority === "URGENT_HIGH") {
      where.priority = { in: ["URGENT", "HIGH"] };
    } else if (priority && priority !== "ALL") {
      where.priority = priority;
    }

    if (category && category !== "ALL") {
      where.category = category;
    }

    if (slaStatus && slaStatus !== "ALL") {
      where.slaStatus = slaStatus;
    }

    if (assignedTo === "ME") where.assignedToStaffId = auth.user.id;
    else if (assignedTo === "UNASSIGNED") where.assignedToStaffId = null;
    else if (assignedTo && assignedTo !== "ALL") where.assignedToStaffId = assignedTo;

    if (teamId && teamId !== "ALL") {
      where.teamId = teamId;
    }


    if (q) {
      const cleanRef = q.trim().replace(/^#/, "");
      where.OR = [
        { id: { contains: cleanRef, mode: "insensitive" } },
        { id: { contains: q.trim(), mode: "insensitive" } },
        { subject: { contains: q.trim(), mode: "insensitive" } },
        { user: { name: { contains: q.trim(), mode: "insensitive" } } },
        { user: { email: { contains: q.trim(), mode: "insensitive" } } },
      ];
    }

    const tickets = await prisma.supportConversation.findMany({
      where,
      orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            status: true,
            createdAt: true,
            lastLoginAt: true,
            mfaEnabled: true,
            membershipType: true,
            membershipExpiresAt: true,
            walletBalanceMinor: true,
            walletCurrency: true,
            pricingRegion: true,
            sessions: {
              where: { revokedAt: null, expiresAt: { gt: new Date() } },
              select: { id: true, browserFamily: true, osFamily: true, lastSeenAt: true },
            },
            subscriptionPeriods: {
              where: { status: "ACTIVE" },
              select: {
                id: true,
                status: true,
                tierNameSnapshot: true,
                tier: { select: { id: true, name: true, slug: true } },
              },
            },
            _count: {
              select: { enrollments: true },
            },
          },
        },
        assignedStaff: {
          select: { id: true, name: true, email: true, role: true },
        },
        team: {
          select: { id: true, name: true, code: true },
        },
        messages: {
          orderBy: { createdAt: "desc" },
          take: 5,
          select: {
            id: true,
            body: true,
            senderType: true,
            isInternalNote: true,
            createdAt: true,
          },
        },
        _count: {
          select: { messages: true, attachments: true },
        },
      },
    });

    // Fetch linked courses if any
    const courseIds = tickets.map((t) => t.relatedCourseId).filter(Boolean) as string[];
    const courses = courseIds.length > 0
      ? await prisma.course.findMany({
          where: { id: { in: courseIds } },
          select: { id: true, title: true, slug: true },
        })
      : [];
    const courseMap = new Map(courses.map((c) => [c.id, c]));

    // Fetch operational teams
    const teams = await prisma.staffTeam.findMany({
      select: { id: true, name: true, code: true, branch: { select: { code: true } } },
      orderBy: { name: "asc" },
    });

    // Fetch staff members with availability and active load
    const staffMembers = await prisma.user.findMany({
      where: {
        staffStatus: "ACTIVE",
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        staffBranch: { select: { code: true } },
        staffRole: { select: { code: true, name: true } },
        availability: { select: { status: true, statusNote: true } },
      },
    });

    const staffMembersWithLoad = await Promise.all(
      staffMembers.map(async (sm) => {
        const [activeCount, eff] = await Promise.all([
          prisma.supportConversation.count({
            where: {
              assignedToStaffId: sm.id,
              status: { notIn: ["RESOLVED", "CLOSED"] },
            },
          }),
          getEffectivePermissions(sm.id),
        ]);
        const grantedPerms = Object.keys(eff.permissions).filter((k) => eff.permissions[k]);
        return {
          ...sm,
          activeTicketsCount: activeCount,
          permissions: grantedPerms,
        };
      })
    );

    const canViewFinancialContext =
      (await hasStaffCapability40(auth.user.id, "support.context.student.purchase_summary_view")) ||
      (await hasStaffCapability40(auth.user.id, "users.detail.wallet.view")) ||
      (await hasStaffCapability40(auth.user.id, "commerce.payments.view"));

    const canManageWallet = await hasStaffCapability40(auth.user.id, "users.detail.wallet.adjust_balance");
    const canAssign = await hasStaffCapability40(auth.user.id, "support.ticket.assign_agent");
    const canResolve = await hasStaffCapability40(auth.user.id, "support.ticket.status.change");
    const canReopen = await hasStaffCapability40(auth.user.id, "support.ticket.reopen");
    const canReply = await hasStaffCapability40(auth.user.id, "support.ticket.reply");
    const canInternalNote = await hasStaffCapability40(auth.user.id, "support.ticket.internal_notes.post");
    const canEscalate = await hasStaffCapability40(auth.user.id, "support.ticket.escalate");
    // Handover retired in 3.2
    const canHandover = false;
    const now = new Date();

    const [activeCount, resolvedCount, assignedToMeCount, urgentHighCount] = await Promise.all([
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

    return NextResponse.json({
      success: true,
      queueCounts: {
        ACTIVE: activeCount,
        RESOLVED: resolvedCount,
        ME: assignedToMeCount,
        URGENT_HIGH: urgentHighCount,
      },
      tickets: tickets.map((t) => {

        const activeSub = t.user.subscriptionPeriods?.[0];
        const tierName = activeSub?.tier?.name || activeSub?.tierNameSnapshot || (t.user.membershipType !== "NONE" ? t.user.membershipType : null);
        const ref = `#${t.id.slice(-6).toUpperCase()}`;

        // True Unread Tracking: Staff unread if latest user public message is newer than lastStaffReadAt
        const lastStudentMsg = t.messages.find((m) => !m.isInternalNote && m.senderType === "USER");
        const isUnreadForStaff = Boolean(
          lastStudentMsg && (!t.lastStaffReadAt || lastStudentMsg.createdAt > t.lastStaffReadAt)
        );

        const activeSessions = (t.user as any).sessions || [];
        const sessionCount = activeSessions.length;
        const sessionSummary = `${sessionCount} active session${sessionCount !== 1 ? "s" : ""}`;

        const reg = (t.user as any).pricingRegion || "GLOBAL";
        const pricingRegionFormatted = reg === "PK" ? "Pakistan (PK)" : reg === "IN" ? "India (IN)" : "Global (USD)";

        const curr = t.user.walletCurrency || (reg === "PK" ? "PKR" : reg === "IN" ? "INR" : "USD");
        const walletBalanceFormatted = canViewFinancialContext
          ? formatMoney({
              amountMinor: t.user.walletBalanceMinor,
              currency: curr,
              context: "detailed",
            })
          : null;

        // SLA Status calculation
        let calculatedSlaStatus: "HEALTHY" | "WARNING" | "BREACHED" = "HEALTHY";
        if (t.slaStatus === "BREACHED") {
          calculatedSlaStatus = "BREACHED";
        } else if (t.slaStatus === "APPROACHING_BREACH") {
          calculatedSlaStatus = "WARNING";
        } else if (t.firstResponseTarget && !t.firstResponseAt) {
          const msLeft = t.firstResponseTarget.getTime() - now.getTime();
          if (msLeft < 0) calculatedSlaStatus = "BREACHED";
          else if (msLeft < 2 * 60 * 60 * 1000) calculatedSlaStatus = "WARNING";
        } else if (t.resolutionTarget && !t.resolvedAt) {
          const msLeft = t.resolutionTarget.getTime() - now.getTime();
          if (msLeft < 0) calculatedSlaStatus = "BREACHED";
          else if (msLeft < 4 * 60 * 60 * 1000) calculatedSlaStatus = "WARNING";
        }

        return {
          id: t.id,
          reference: ref,
          subject: t.subject,
          category: t.category,
          status: t.status,
          priority: t.priority,
          isUnread: isUnreadForStaff,
          lastStaffReadAt: t.lastStaffReadAt,
          lastStudentReadAt: t.lastStudentReadAt,
          slaStatus: calculatedSlaStatus,
          firstResponseTarget: t.firstResponseTarget,
          firstResponseAt: t.firstResponseAt,
          resolutionTarget: t.resolutionTarget,
          handoverSummary: t.handoverSummary,
          team: t.team,
          updatedAt: t.updatedAt,
          createdAt: t.createdAt,
          user: {
            id: t.user.id,
            name: t.user.name,
            email: t.user.email,
            status: t.user.status,
            createdAt: t.user.createdAt,
            pricingRegion: reg,
            pricingRegionFormatted,
            tierName,
            enrollmentsCount: t.user._count?.enrollments || 0,
            activeSessionsCount: sessionCount,
            sessionSummary,
            walletBalance: canViewFinancialContext ? (t.user.walletBalanceMinor / 100) : null,
            walletCurrency: canViewFinancialContext ? curr : null,
            walletBalanceFormatted,
          },
          assignedTo: t.assignedStaff,
          course: t.relatedCourseId ? courseMap.get(t.relatedCourseId) || null : null,
          lastMessage: t.messages[0] || null,
          _count: t._count,
        };
      }),
      staffMembers: staffMembersWithLoad,
      teams,
      currentUserId: auth.user.id,
      permissions: {
        canAssign,
        canResolve,
        canReopen,
        canReply,
        canInternalNote,
        canEscalate,
        canHandover,
        canManageWallet,
        canViewFinancialContext,
      },
    });
  } catch (err: any) {
    console.error("[Get Admin Support Queue Error]:", err);
    return NextResponse.json({ error: "Failed to load support queue" }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const auth = await requireStaffAnyCapability40([
      "support.ticket.assign_agent",
      "support.ticket.assign_team",
      "support.ticket.priority.change",
      "support.ticket.status.change",
      "support.ticket.reopen",
      "support.ticket.escalate",
    ]);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json().catch(() => ({}));
    const {
      ticketId,
      action = "UPDATE",
      status,
      priority,
      assignedToId,
      teamId,
      expectedPreviousAssigneeId,
      transferToStaffId,
      handoffNote,
      escalateToStaffId,
      escalationReason,
      escalationCategory,
      handoverSummary,
      handoverTargetStaffId,
    } = body;

    if (!ticketId) {
      return NextResponse.json({ error: "Ticket ID is required" }, { status: 400 });
    }

    const currentTicket = await prisma.supportConversation.findUnique({
      where: { id: ticketId },
      include: {
        assignedStaff: { select: { id: true, name: true, email: true } },
      },
    });

    if (!currentTicket) {
      return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
    }

    // Optimistic Concurrency Check for Claim / Take Over / Transfer
    if (expectedPreviousAssigneeId !== undefined) {
      if (currentTicket.assignedToStaffId !== expectedPreviousAssigneeId) {
        return NextResponse.json(
          {
            error: "Concurrency conflict: Ticket assignment has changed.",
            currentAssignee: currentTicket.assignedStaff,
          },
          { status: 409 }
        );
      }
    }

    // Action: HANDOVER (Shift Handover retired in Staff & Permissions 3.2)
    if (action === "HANDOVER") {
      return NextResponse.json(
        { error: "Shift handover functionality has been retired in Staff & Permissions 3.2. Please use Escalation or Transfer instead." },
        { status: 410 }
      );
    }

    // Action: TRANSFER
    if (action === "TRANSFER") {
      const canAssign = await hasStaffCapability40(auth.user.id, "support.ticket.assign_agent");
      if (!canAssign) {
        return NextResponse.json({ error: "Missing support.ticket.assign_agent capability." }, { status: 403 });
      }
      if (!transferToStaffId) {
        return NextResponse.json({ error: "Target staff member is required for transfer." }, { status: 400 });
      }

      await prisma.$transaction(async (tx) => {
        await tx.supportConversation.update({
          where: { id: ticketId },
          data: {
            assignedToStaffId: transferToStaffId,
            updatedAt: new Date(),
          },
        });

        if (handoffNote && handoffNote.trim()) {
          await tx.supportMessage.create({
            data: {
              conversationId: ticketId,
              senderId: auth.user.id,
              senderType: "STAFF",
              isInternalNote: true,
              body: `[TRANSFER HANDOFF NOTE]\n${handoffNote.trim()}`,
            },
          });
        }
      });

      const transferRef = (currentTicket as any).ticketNumber || ticketId.slice(-6).toUpperCase();
      try {
        await prisma.notification.create({
          data: {
            userId: transferToStaffId,
            title: `Ticket #${transferRef} assigned to you`,
            message: `Ticket transferred by ${auth.user.name || auth.user.email}${handoffNote ? `: "${handoffNote.slice(0, 80)}"` : ""}`,
            link: `/admin/support?id=${ticketId}`,
            type: "SYSTEM",
          },
        });
      } catch (notifErr) {
        console.error("[In-App Notification Error] Transfer notification failed:", notifErr);
      }

      const updated = await prisma.supportConversation.findUnique({
        where: { id: ticketId },
        include: { assignedStaff: { select: { id: true, name: true, email: true, role: true } } },
      });

      return NextResponse.json({ success: true, ticket: updated });
    }

    // Action: ESCALATE
    if (action === "ESCALATE") {
      const canEscalate = await hasStaffCapability40(auth.user.id, "support.ticket.escalate");
      if (!canEscalate) {
        return NextResponse.json({ error: "Missing support.ticket.escalate capability." }, { status: 403 });
      }

      if (!escalationReason || !escalationReason.trim()) {
        return NextResponse.json({ error: "Escalation reason is required." }, { status: 400 });
      }

      const ESCALATION_CATEGORY_MAP: Record<
        string,
        { capability: string; branch: string; label: string }
      > = {
        REGION_CURRENCY: { capability: "users.detail.region.manage", branch: "BILLING", label: "Region / Currency" },
        REGION_PRICING: { capability: "users.detail.region.manage", branch: "BILLING", label: "Region / Currency" },
        PAYMENT_INVOICE: { capability: "commerce.payments.review_offline", branch: "BILLING", label: "Payment / Invoice" },
        OFFLINE_PAYMENT: { capability: "commerce.payments.review_offline", branch: "BILLING", label: "Payment / Invoice" },
        WALLET_ADJUST: { capability: "users.detail.wallet.adjust", branch: "BILLING", label: "Wallet / Balance" },
        MEMBERSHIP_SUBSCRIPTION: { capability: "commerce.tiers.edit_metadata", branch: "PLATFORM", label: "Membership / Subscription" },
        MEMBERSHIP_ENTITLEMENT: { capability: "commerce.tiers.edit_metadata", branch: "PLATFORM", label: "Membership / Subscription" },
        ACCOUNT_SECURITY: { capability: "users.detail.account.suspend", branch: "PLATFORM", label: "Account / Security" },
        SECURITY_RESTRICTION: { capability: "users.detail.account.suspend", branch: "PLATFORM", label: "Account / Security" },
        SESSION_DEVICE: { capability: "users.detail.security.sessions_revoke", branch: "PLATFORM", label: "Account / Security" },
        COURSE_VIDEO: { capability: "content.curriculum.sections.edit", branch: "PLATFORM", label: "Course / Video" },
        VIDEO_COURSE: { capability: "content.curriculum.sections.edit", branch: "PLATFORM", label: "Course / Video" },
        OTHER_SENIOR: { capability: "support.ticket.assign_agent", branch: "SUPPORT", label: "Other / Senior Support" },
        SOMETHING_ELSE: { capability: "support.ticket.assign_agent", branch: "SUPPORT", label: "Other / Senior Support" },
      };

      const categoryConfig = escalationCategory && ESCALATION_CATEGORY_MAP[escalationCategory]
        ? ESCALATION_CATEGORY_MAP[escalationCategory]
        : body.requiredCapability
        ? { capability: body.requiredCapability, branch: "PLATFORM", label: escalationCategory || "Specialist Handling" }
        : ESCALATION_CATEGORY_MAP.OTHER_SENIOR;

      const requiredCapability = categoryConfig.capability;
      const targetBranch = categoryConfig.branch;

      if (escalateToStaffId && requiredCapability) {
        const hasCapability = await hasStaffCapability40(escalateToStaffId, requiredCapability);
        if (!hasCapability) {
          return NextResponse.json(
            { error: `Selected specialist does not have the required effective capability (${requiredCapability}).` },
            { status: 400 }
          );
        }
      }

      await prisma.$transaction(async (tx) => {
        const updateData: any = {
          priority: priority || currentTicket.priority,
          status: "ESCALATED",
          updatedAt: new Date(),
        };
        if (escalateToStaffId) {
          updateData.assignedToStaffId = escalateToStaffId;
        }
        if (escalationCategory) {
          updateData.category = escalationCategory;
        }

        await tx.supportConversation.update({
          where: { id: ticketId },
          data: updateData,
        });

        await tx.supportMessage.create({
          data: {
            conversationId: ticketId,
            senderId: auth.user.id,
            senderType: "STAFF",
            isInternalNote: true,
            body: `[TICKET ESCALATED - ${categoryConfig.label}]\nRouting Branch: ${targetBranch}\nRequired Capability: ${requiredCapability}\nReason: ${escalationReason.trim()}${
              escalateToStaffId ? `\nTarget Specialist ID: ${escalateToStaffId}` : ""
            }`,
          },
        });
      });

      if (escalateToStaffId) {
        const escRef = (currentTicket as any).ticketNumber || ticketId.slice(-6).toUpperCase();
        try {
          await prisma.notification.create({
            data: {
              userId: escalateToStaffId,
              title: `Ticket #${escRef} escalated to you`,
              message: `Escalated by ${auth.user.name || auth.user.email}: "${escalationReason.slice(0, 80)}"`,
              link: `/admin/support?id=${ticketId}`,
              type: "SYSTEM",
            },
          });
        } catch (notifErr) {
          console.error("[In-App Notification Error] Escalation notification failed:", notifErr);
        }
      }

      const updated = await prisma.supportConversation.findUnique({
        where: { id: ticketId },
        include: { assignedStaff: { select: { id: true, name: true, email: true, role: true } } },
      });

      return NextResponse.json({ success: true, ticket: updated });
    }

    // Standard UPDATE / CLAIM
    const dataToUpdate: any = {};

    if (status) {
      const normalizedStatus = typeof status === "string" ? status.trim().toUpperCase() : status;
      const validStatuses = ["OPEN", "WAITING_FOR_USER", "WAITING_FOR_SUPPORT", "RESOLVED", "CLOSED"];
      if (!validStatuses.includes(normalizedStatus)) {
        return NextResponse.json({ error: `Invalid ticket status: '${status}'. Must be one of ${validStatuses.join(", ")}.` }, { status: 400 });
      }

      const isReopen =
        (currentTicket.status === "RESOLVED" || currentTicket.status === "CLOSED") &&
        normalizedStatus !== "RESOLVED" &&
        normalizedStatus !== "CLOSED";

      if (isReopen) {
        const canReopen = await hasStaffCapability40(auth.user.id, "support.ticket.reopen");
        if (!canReopen) {
          return NextResponse.json(
            { error: "You lack the support.ticket.reopen capability to reopen a resolved ticket." },
            { status: 403 }
          );
        }
      } else {
        const canResolve = await hasStaffCapability40(auth.user.id, "support.ticket.status.change");
        if (!canResolve) {
          return NextResponse.json(
            { error: "You lack the support.ticket.status.change capability to change ticket status." },
            { status: 403 }
          );
        }
      }

      dataToUpdate.status = normalizedStatus;
      if (normalizedStatus === "RESOLVED" || normalizedStatus === "CLOSED") {
        dataToUpdate.resolvedAt = new Date();
        dataToUpdate.resolvedByStaffId = auth.user.id;
      } else if (isReopen) {
        dataToUpdate.resolvedAt = null;
        dataToUpdate.resolvedByStaffId = null;
      }
    }

    if (priority) {
      const canPriority = await hasStaffCapability40(auth.user.id, "support.ticket.priority.change");
      if (!canPriority) {
        return NextResponse.json(
          { error: "You lack the support.ticket.priority.change capability to change ticket priority." },
          { status: 403 }
        );
      }
      dataToUpdate.priority = priority;
    }

    if (teamId !== undefined) {
      const canTeam = await hasStaffCapability40(auth.user.id, "support.ticket.assign_team");
      if (!canTeam) {
        return NextResponse.json(
          { error: "You lack the support.ticket.assign_team capability to assign tickets to teams." },
          { status: 403 }
        );
      }
      dataToUpdate.teamId = teamId === "" ? null : teamId;
    }

    if (assignedToId !== undefined) {
      const canAssign = await hasStaffCapability40(auth.user.id, "support.ticket.assign_agent");
      if (!canAssign) {
        return NextResponse.json(
          { error: "You lack the support.ticket.assign_agent capability to assign tickets." },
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
          select: { id: true, name: true, email: true, role: true },
        },
        team: {
          select: { id: true, name: true, code: true },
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
