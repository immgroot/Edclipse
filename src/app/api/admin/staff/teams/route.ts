import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";

export const dynamic = "force-dynamic";

/**
 * HARD RULE:
 * TEAM MEMBERSHIP NEVER GRANTS SECURITY PERMISSIONS.
 * Operational teams exist solely for work distribution, ticket routing, and escalation assignment.
 */

export async function GET(req: Request) {
  try {
    const auth = await requireStaffCapability40("staff.teams.view");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { searchParams } = new URL(req.url);
    const branchCode = searchParams.get("branch");

    const teams = await prisma.staffTeam.findMany({
      where: branchCode
        ? { branch: { code: branchCode } }
        : undefined,
      include: {
        branch: { select: { id: true, code: true, name: true } },
        teamLead: { select: { id: true, name: true, email: true, role: true } },
        memberships: {
          include: {
            user: {
              select: {
                id: true,
                name: true,
                email: true,
                role: true,
                staffStatus: true,
                staffBranch: { select: { code: true } },
                staffRole: { select: { code: true, name: true } },
                availability: { select: { status: true, statusNote: true } },
              },
            },
          },
        },
        _count: {
          select: {
            tickets: { where: { status: { in: ["OPEN", "WAITING_STAFF", "ESCALATED"] } } },
          },
        },
      },
      orderBy: [{ branchId: "asc" }, { name: "asc" }],
    });

    return NextResponse.json({
      success: true,
      notice: "HARD RULE: Team membership never grants security permissions. Operational routing only.",
      teams: teams.map((t) => ({
        id: t.id,
        name: t.name,
        code: t.code,
        description: t.description,
        branch: t.branch,
        teamLead: t.teamLead,
        memberCount: t.memberships.length,
        openTicketsCount: t._count.tickets,
        isArchived: t.isArchived,
        assignmentStrategy: t.assignmentStrategy,
        roundRobinCursor: t.roundRobinCursor,
        members: t.memberships.map((m) => ({
          membershipId: m.id,
          userId: m.userId,
          user: m.user,
          isPrimary: m.isPrimary,
          joinedAt: m.createdAt,
        })),
      })),
    });
  } catch (err: any) {
    console.error("[Get Teams Error]:", err);
    return NextResponse.json({ error: "Failed to load operational teams" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireStaffCapability40("staff.teams.create");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json().catch(() => ({}));
    const { name, code, description, branchCode, leadUserId } = body;

    if (!name || !code || !branchCode) {
      return NextResponse.json({ error: "name, code, and branchCode are required" }, { status: 400 });
    }

    const branch = await prisma.staffBranch.findUnique({
      where: { code: branchCode.toUpperCase() },
    });

    if (!branch) {
      return NextResponse.json({ error: `Branch ${branchCode} not found` }, { status: 404 });
    }

    const normalizedCode = code.toUpperCase().trim().replace(/[^A-Z0-9_]/g, "_");

    const existingTeam = await prisma.staffTeam.findUnique({
      where: { code: normalizedCode },
    });

    if (existingTeam) {
      return NextResponse.json({ error: `Team with code ${normalizedCode} already exists` }, { status: 409 });
    }

    if (leadUserId) {
      const leadUser = await prisma.user.findUnique({ where: { id: leadUserId } });
      if (!leadUser) {
        return NextResponse.json({ error: "Designated team lead not found" }, { status: 404 });
      }
    }

    const newTeam = await prisma.staffTeam.create({
      data: {
        name: name.trim(),
        code: normalizedCode,
        description: description ? description.trim() : null,
        branchId: branch.id,
        teamLeadId: leadUserId || null,
      },
    });

    await prisma.auditLog.create({
      data: {
        action: "STAFF_TEAM_CREATED",
        userId: auth.user.id,
        metadata: JSON.stringify({
          teamId: newTeam.id,
          name: newTeam.name,
          code: newTeam.code,
          branchCode: branch.code,
        }),
      },
    });

    return NextResponse.json({
      success: true,
      message: `Operational team ${newTeam.name} created successfully.`,
      team: newTeam,
    });
  } catch (err: any) {
    console.error("[Create Team Error]:", err);
    return NextResponse.json({ error: "Failed to create operational team" }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const { teamId, action, name, description, leadUserId, targetUserId, isPrimary } = body;

    const requiredCapability = (action === "ADD_MEMBER" || action === "REMOVE_MEMBER")
      ? "staff.teams.members.manage"
      : "staff.teams.edit";
    const auth = await requireStaffCapability40(requiredCapability);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    if (!teamId) {
      return NextResponse.json({ error: "teamId is required" }, { status: 400 });
    }

    const team = await prisma.staffTeam.findUnique({
      where: { id: teamId },
    });

    if (!team) {
      return NextResponse.json({ error: "Team not found" }, { status: 404 });
    }

    // Action A: Add member to operational team
    if (action === "ADD_MEMBER") {
      if (!targetUserId) {
        return NextResponse.json({ error: "targetUserId is required" }, { status: 400 });
      }

      const user = await prisma.user.findUnique({
        where: { id: targetUserId },
        select: { id: true, name: true, email: true, staffStatus: true },
      });

      if (!user || user.staffStatus !== "ACTIVE") {
        return NextResponse.json({ error: "Target user is not an active staff member" }, { status: 400 });
      }

      const existingMembership = await prisma.staffTeamMembership.findUnique({
        where: {
          userId_teamId: {
            userId: targetUserId,
            teamId,
          },
        },
      });

      if (existingMembership) {
        return NextResponse.json({ error: "Staff member is already assigned to this team" }, { status: 400 });
      }

      if (isPrimary) {
        // Clear previous primary team for this user
        await prisma.staffTeamMembership.updateMany({
          where: { userId: targetUserId, isPrimary: true },
          data: { isPrimary: false },
        });
      }

      await prisma.staffTeamMembership.create({
        data: {
          userId: targetUserId,
          teamId,
          isPrimary: Boolean(isPrimary),
        },
      });

      await prisma.auditLog.create({
        data: {
          action: "STAFF_TEAM_MEMBER_ADDED",
          userId: targetUserId,
          adminId: auth.user.id,
          metadata: JSON.stringify({
            teamId,
            teamName: team.name,
            targetUserId,
            targetEmail: user.email,
            isPrimary: Boolean(isPrimary),
          }),
        },
      });

      return NextResponse.json({
        success: true,
        message: `${user.name || user.email} assigned to ${team.name}.`,
      });
    }

    // Action B: Remove member from operational team
    if (action === "REMOVE_MEMBER") {
      if (!targetUserId) {
        return NextResponse.json({ error: "targetUserId is required" }, { status: 400 });
      }

      await prisma.staffTeamMembership.deleteMany({
        where: {
          userId: targetUserId,
          teamId,
        },
      });

      await prisma.auditLog.create({
        data: {
          action: "STAFF_TEAM_MEMBER_REMOVED",
          userId: targetUserId,
          adminId: auth.user.id,
          metadata: JSON.stringify({
            teamId,
            teamName: team.name,
            targetUserId,
          }),
        },
      });

      return NextResponse.json({
        success: true,
        message: `Member removed from ${team.name}.`,
      });
    }

    // Action C: Archive operational team
    if (action === "ARCHIVE_TEAM") {
      const { reassignToTeamId, unassignTickets } = body;

      const activeTicketsCount = await prisma.supportConversation.count({
        where: {
          teamId,
          status: { in: ["OPEN", "WAITING_FOR_SUPPORT", "IN_PROGRESS", "ESCALATED"] },
        },
      });

      if (activeTicketsCount > 0 && !reassignToTeamId && !unassignTickets) {
        return NextResponse.json(
          {
            error: `Team has ${activeTicketsCount} active open tickets. Please select a transfer destination team or explicitly unassign tickets before archiving.`,
            activeTicketsCount,
            requiresRoutingDecision: true,
          },
          { status: 400 }
        );
      }

      await prisma.$transaction(async (tx) => {
        if (reassignToTeamId) {
          const targetTeam = await tx.staffTeam.findUnique({ where: { id: reassignToTeamId } });
          if (!targetTeam || targetTeam.isArchived) {
            throw new Error("Target reassignment team not found or is archived.");
          }
          await tx.supportConversation.updateMany({
            where: {
              teamId,
              status: { in: ["OPEN", "WAITING_FOR_SUPPORT", "IN_PROGRESS", "ESCALATED"] },
            },
            data: { teamId: reassignToTeamId },
          });
        } else if (unassignTickets) {
          await tx.supportConversation.updateMany({
            where: {
              teamId,
              status: { in: ["OPEN", "WAITING_FOR_SUPPORT", "IN_PROGRESS", "ESCALATED"] },
            },
            data: { teamId: null },
          });
        }

        await tx.staffTeam.update({
          where: { id: teamId },
          data: { isArchived: true },
        });

        await tx.auditLog.create({
          data: {
            action: "STAFF_TEAM_ARCHIVED",
            userId: auth.user.id,
            metadata: JSON.stringify({
              teamId,
              teamName: team.name,
              reassignedToTeamId: reassignToTeamId || null,
              unassignedTickets: Boolean(unassignTickets),
              affectedTicketsCount: activeTicketsCount,
            }),
          },
        });
      });

      return NextResponse.json({
        success: true,
        message: `Team '${team.name}' has been safely archived. Historical ticket references preserved.`,
      });
    }

    // Action D: Restore operational team
    if (action === "RESTORE_TEAM") {
      const restored = await prisma.staffTeam.update({
        where: { id: teamId },
        data: { isArchived: false },
      });

      await prisma.auditLog.create({
        data: {
          action: "STAFF_TEAM_RESTORED",
          userId: auth.user.id,
          metadata: JSON.stringify({
            teamId,
            teamName: team.name,
          }),
        },
      });

      return NextResponse.json({
        success: true,
        message: `Team '${team.name}' has been restored to active status.`,
        team: restored,
      });
    }

    // Action E: Update team details (name, description, leadUserId, assignmentStrategy)
    const { assignmentStrategy } = body;
    const updateData: any = {};
    if (typeof name === "string" && name.trim()) updateData.name = name.trim();
    if (typeof description === "string") updateData.description = description.trim();
    if (leadUserId !== undefined) updateData.teamLeadId = leadUserId || null;
    if (assignmentStrategy && ["MANUAL", "ROUND_ROBIN", "LEAST_ACTIVE"].includes(assignmentStrategy)) {
      updateData.assignmentStrategy = assignmentStrategy;
    }

    const updated = await prisma.staffTeam.update({
      where: { id: teamId },
      data: updateData,
    });

    await prisma.auditLog.create({
      data: {
        action: "STAFF_TEAM_UPDATED",
        userId: auth.user.id,
        metadata: JSON.stringify({
          teamId,
          updates: updateData,
        }),
      },
    });

    return NextResponse.json({
      success: true,
      message: `Team ${updated.name} updated.`,
      team: updated,
    });
  } catch (err: any) {
    console.error("[Update Team Error]:", err);
    return NextResponse.json({ error: err.message || "Failed to update team" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const auth = await requireStaffCapability40("staff.teams.delete");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { searchParams } = new URL(req.url);
    const teamId = searchParams.get("teamId");

    if (!teamId) {
      return NextResponse.json({ error: "teamId is required" }, { status: 400 });
    }

    const team = await prisma.staffTeam.findUnique({
      where: { id: teamId },
      include: {
        _count: {
          select: {
            tickets: { where: { status: { in: ["OPEN", "WAITING_STAFF", "ESCALATED"] } } },
          },
        },
      },
    });

    if (!team) {
      return NextResponse.json({ error: "Team not found" }, { status: 404 });
    }

    if (team._count.tickets > 0) {
      return NextResponse.json(
        {
          error: `Cannot archive team with ${team._count.tickets} active open tickets. Please reassign tickets first.`,
        },
        { status: 400 }
      );
    }

    // Soft archive team to preserve historical ticket and operational records
    await prisma.staffTeam.update({
      where: { id: teamId },
      data: { isArchived: true },
    });

    await prisma.auditLog.create({
      data: {
        action: "STAFF_TEAM_ARCHIVED",
        userId: auth.user.id,
        metadata: JSON.stringify({
          teamId,
          name: team.name,
          code: team.code,
        }),
      },
    });

    return NextResponse.json({
      success: true,
      message: `Team ${team.name} archived successfully. Historical operational records preserved.`,
    });
  } catch (err: any) {
    console.error("[Delete Team Error]:", err);
    return NextResponse.json({ error: "Failed to delete team" }, { status: 500 });
  }
}
