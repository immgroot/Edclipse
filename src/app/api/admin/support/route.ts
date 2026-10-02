import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffPermission, hasPlatformPermission, getEffectivePermissions } from "@/lib/permissions/service";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const auth = await requireStaffPermission("support.view");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { searchParams } = new URL(req.url);
    const q = searchParams.get("q")?.trim();
    const status = searchParams.get("status");
    const priority = searchParams.get("priority");
    const assignedTo = searchParams.get("assignedTo");

    const where: any = {};
    if (status && status !== "ALL") where.status = status;
    if (priority && priority !== "ALL") where.priority = priority;
    if (assignedTo === "ME") where.assignedToStaffId = auth.user.id;
    else if (assignedTo === "UNASSIGNED") where.assignedToStaffId = null;
    else if (assignedTo && assignedTo !== "ALL") where.assignedToStaffId = assignedTo;

    if (q) {
      where.OR = [
        { id: { contains: q, mode: "insensitive" } },
        { subject: { contains: q, mode: "insensitive" } },
        { user: { name: { contains: q, mode: "insensitive" } } },
        { user: { email: { contains: q, mode: "insensitive" } } },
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
            membershipType: true,
            membershipExpiresAt: true,
            walletBalanceMinor: true,
            walletCurrency: true,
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
        messages: {
          orderBy: { createdAt: "desc" },
          take: 1,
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

    const staffMembers = await prisma.user.findMany({
      where: {
        role: { in: ["SUPER_ADMIN", "ADMIN", "PLATFORM_ADMIN", "BILLING_ADMIN", "SUPPORT_AGENT"] },
        status: "ACTIVE",
      },
      select: { id: true, name: true, email: true, role: true },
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
      (await hasPlatformPermission(auth.user.id, "support.view_payment_context")) ||
      (await hasPlatformPermission(auth.user.id, "wallet.view")) ||
      (await hasPlatformPermission(auth.user.id, "payments.view"));

    const canManageWallet = await hasPlatformPermission(auth.user.id, "wallet.adjust");
    const canAssign = await hasPlatformPermission(auth.user.id, "support.assign");
    const canResolve = await hasPlatformPermission(auth.user.id, "support.resolve");

    return NextResponse.json({
      success: true,
      tickets: tickets.map((t) => {
        const activeSub = t.user.subscriptionPeriods?.[0];
        const tierName = activeSub?.tier?.name || activeSub?.tierNameSnapshot || (t.user.membershipType !== "NONE" ? t.user.membershipType : null);
        return {
          id: t.id,
          subject: t.subject,
          category: t.category,
          status: t.status,
          priority: t.priority,
          updatedAt: t.updatedAt,
          createdAt: t.createdAt,
          user: {
            id: t.user.id,
            name: t.user.name,
            email: t.user.email,
            status: t.user.status,
            createdAt: t.user.createdAt,
            tierName,
            enrollmentsCount: t.user._count?.enrollments || 0,
            walletBalance: canViewFinancialContext ? (t.user.walletBalanceMinor / 100) : null,
            walletCurrency: canViewFinancialContext ? (t.user.walletCurrency || "USD") : null,
          },
          assignedTo: t.assignedStaff,
          course: t.relatedCourseId ? courseMap.get(t.relatedCourseId) || null : null,
          lastMessage: t.messages[0] || null,
          _count: t._count,
        };
      }),
      staffMembers: staffMembersWithLoad,
      currentUserId: auth.user.id,
      permissions: {
        canAssign,
        canResolve,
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
    const auth = await requireStaffPermission("support.view");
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
      expectedPreviousAssigneeId,
      transferToStaffId,
      handoffNote,
      escalateToStaffId,
      escalationReason,
      escalationCategory,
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

    // Handle Specific Actions
    if (action === "TRANSFER") {
      const canAssign = await hasPlatformPermission(auth.user.id, "support.assign");
      if (!canAssign) {
        return NextResponse.json({ error: "Missing support.assign permission." }, { status: 403 });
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

      const updated = await prisma.supportConversation.findUnique({
        where: { id: ticketId },
        include: { assignedStaff: { select: { id: true, name: true, email: true, role: true } } },
      });

      return NextResponse.json({ success: true, ticket: updated });
    }

    if (action === "ESCALATE") {
      if (!escalationReason || !escalationReason.trim()) {
        return NextResponse.json({ error: "Escalation reason is required." }, { status: 400 });
      }

      const requiredCapability = body.requiredCapability || null;

      // Specialist Routing by EFFECTIVE PERMISSION
      if (escalateToStaffId && requiredCapability) {
        const hasCapability = await hasPlatformPermission(escalateToStaffId, requiredCapability);
        if (!hasCapability) {
          return NextResponse.json(
            { error: `Selected specialist does not have the required effective capability (${requiredCapability}).` },
            { status: 400 }
          );
        }
      }

      await prisma.$transaction(async (tx) => {
        const updateData: any = {
          // Preserve current ticket priority by default; allow explicit priority selection if requested
          priority: priority || currentTicket.priority,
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
            body: `[TICKET ESCALATED]\nRequired Capability: ${requiredCapability || "Specialist Handling"}\nReason: ${escalationReason.trim()}${
              escalateToStaffId ? `\nTarget Specialist ID: ${escalateToStaffId}` : ""
            }`,
          },
        });
      });

      const updated = await prisma.supportConversation.findUnique({
        where: { id: ticketId },
        include: { assignedStaff: { select: { id: true, name: true, email: true, role: true } } },
      });

      return NextResponse.json({ success: true, ticket: updated });
    }

    // Standard UPDATE / CLAIM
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
          select: { id: true, name: true, email: true, role: true },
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
