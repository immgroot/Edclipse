import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  assertCanManageStaff,
  getEffectivePermissions,
  isTruePlatformOwner,
} from "@/lib/permissions/service";
import {
  requireStaffCapability40,
  requireStaffAnyCapability40,
  hasStaffCapability40,
} from "@/lib/permissions/service-4-0";
import { DEFAULT_ROLE_PERMISSIONS, BRANCH_CEILINGS } from "@/lib/permissions/registry";
import { isSuperAdmin, isPlatformStaffRole } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/staff
 * Lists platform staff directory with branches, roles, teams, availability, and overrides count.
 */
export async function GET(req: Request) {
  try {
    const auth = await requireStaffCapability40("staff.roster.view");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { searchParams } = new URL(req.url);
    const profileId = searchParams.get("staffId") || searchParams.get("profileId");

    if (profileId) {
      const targetUser = await prisma.user.findUnique({
        where: { id: profileId },
        include: {
          staffBranch: true,
          staffRole: true,
          staffTeamMemberships: {
            include: { team: true },
          },
          staffOverrides: true,
          temporaryPermissions: {
            where: { status: "ACTIVE", expiresAt: { gt: new Date() } },
            include: { grantor: { select: { id: true, name: true, email: true } } },
          },
          delegationsSent: {
            where: { status: "ACTIVE", expiresAt: { gt: new Date() } },
            include: { delegate: { select: { id: true, name: true, email: true } } },
          },
          delegationsReceived: {
            where: { status: "ACTIVE", expiresAt: { gt: new Date() } },
            include: { delegator: { select: { id: true, name: true, email: true } } },
          },
          availability: true,
          sessions: {
            where: { revokedAt: null, expiresAt: { gt: new Date() } },
            orderBy: { lastSeenAt: "desc" },
            take: 10,
          },
          _count: {
            select: {
              assignedSupportTickets: true,
              sessions: { where: { revokedAt: null, expiresAt: { gt: new Date() } } },
            },
          },
        },
      });

      if (!targetUser) {
        return NextResponse.json({ error: "Staff member not found" }, { status: 404 });
      }

      // Fetch chronological activity timeline from AuditLog
      const activityTimeline = await prisma.auditLog.findMany({
        where: {
          OR: [
            { userId: targetUser.id },
            { adminId: targetUser.id },
          ],
        },
        orderBy: { createdAt: "desc" },
        take: 30,
      });

      // Field-Level Privacy Redaction:
      // Only Super Admin or authorized manager can see IP addresses
      const canViewSensitiveSecurity = isTruePlatformOwner(auth.user) || (await hasStaffCapability40(auth.user.id, "staff.security.view")) || (await hasStaffCapability40(auth.user.id, "security.audit.data.technical"));

      const sanitizedSessions = targetUser.sessions.map((s) => ({
        id: s.id,
        browserFamily: s.browserFamily,
        osFamily: s.osFamily,
        ipAddress: canViewSensitiveSecurity ? s.ipAddress : "[REDACTED]",
        lastSeenAt: s.lastSeenAt,
        createdAt: s.createdAt,
      }));

      // Compute canonical effective permissions & branch ceiling for Staff 360
      const eff = await getEffectivePermissions(targetUser.id, { includeDetails: true });
      const branchCode = targetUser.staffBranch?.code || (
        targetUser.role.startsWith("PLATFORM") ? "PLATFORM" :
        targetUser.role.startsWith("BILLING") || targetUser.role.startsWith("FINANCE") ? "BILLING" :
        targetUser.role.startsWith("SUPPORT") ? "SUPPORT" : "PLATFORM"
      );
      let branchCeiling = BRANCH_CEILINGS[branchCode] || [];
      if (targetUser.staffBranch?.ceilingJson) {
        try {
          branchCeiling = JSON.parse(targetUser.staffBranch.ceilingJson);
        } catch {}
      }

      const openTicketsCount = await prisma.supportConversation.count({
        where: {
          assignedToStaffId: targetUser.id,
          status: { in: ["OPEN", "WAITING_FOR_USER", "WAITING_FOR_SUPPORT"] },
        },
      });

      return NextResponse.json({
        success: true,
        staff360: {
          id: targetUser.id,
          name: targetUser.name,
          email: targetUser.email,
          role: targetUser.role,
          isPlatformOwner: isTruePlatformOwner(targetUser),
          staffRole: targetUser.staffRole,
          staffBranch: targetUser.staffBranch,
          staffStatus: targetUser.staffStatus,
          mfaEnabled: targetUser.mfaEnabled,
          isBreakGlassEligible: targetUser.isBreakGlassEligible,
          teams: targetUser.staffTeamMemberships.map((m) => ({
            id: m.team.id,
            name: m.team.name,
            code: m.team.code,
            isPrimary: m.isPrimary,
          })),
          overrides: targetUser.staffOverrides,
          effectivePermissions: Object.keys(eff.permissions).filter((k) => eff.permissions[k]),
          permissionDetails: eff.details,
          branchCeiling,
          openAssignedTicketsCount: openTicketsCount,
          temporaryGrants: targetUser.temporaryPermissions,
          delegationsSent: targetUser.delegationsSent,
          delegationsReceived: targetUser.delegationsReceived,
          availability: targetUser.availability,
          activeTicketsCount: targetUser._count.assignedSupportTickets,
          activeSessionsCount: targetUser._count.sessions,
          sessions: sanitizedSessions,
          timeline: activityTimeline.map((t) => {
            let meta = null;
            try { meta = t.metadata ? JSON.parse(t.metadata) : null; } catch {}
            return {
              id: t.id,
              action: t.action,
              timestamp: t.createdAt,
              metadata: meta,
            };
          }),
          createdAt: targetUser.createdAt,
          lastLoginAt: targetUser.lastLoginAt,
        },
      });
    }

    const branchFilter = searchParams.get("branch");
    const roleFilter = searchParams.get("role");
    const statusFilter = searchParams.get("status");
    const teamFilter = searchParams.get("team");
    const searchQuery = searchParams.get("search")?.toLowerCase().trim();

    const whereClause: any = {
      role: { not: "STUDENT" },
      OR: [
        { staffRoleId: { not: null } },
        { staffBranchId: { not: null } },
        {
          role: {
            in: [
              "FOUNDER",
              "CO_FOUNDER",
              "HEAD_ADMINISTRATOR",
              "ADMINISTRATOR",
              "HEAD_MODERATOR",
              "MODERATOR",
              "SUPPORT",
              "SUPER_ADMIN",
              "ADMIN",
              "PLATFORM_ADMIN",
              "BILLING_ADMIN",
              "SUPPORT_AGENT",
              "PLATFORM_MANAGER",
              "CONTENT_MANAGER",
              "PLATFORM_MODERATOR",
              "BILLING_MANAGER",
              "PAYMENTS_SPECIALIST",
              "BILLING_SUPPORT",
              "SUPPORT_ADMIN",
              "SUPPORT_MANAGER",
              "SENIOR_SUPPORT_AGENT",
            ],
          },
        },
      ],
    };

    if (statusFilter && statusFilter !== "ALL") {
      whereClause.staffStatus = statusFilter;
    } else {
      whereClause.staffStatus = { not: "REMOVED" };
    }

    if (branchFilter && branchFilter !== "ALL") {
      whereClause.staffBranch = { code: branchFilter };
    }

    const conditions: any[] = [];

    if (roleFilter && roleFilter !== "ALL") {
      conditions.push({
        OR: [
          { role: roleFilter },
          { staffRole: { code: roleFilter } },
        ],
      });
    }

    if (teamFilter && teamFilter !== "ALL") {
      whereClause.staffTeamMemberships = {
        some: { team: { code: teamFilter } },
      };
    }

    if (searchQuery) {
      conditions.push({
        OR: [
          { name: { contains: searchQuery, mode: "insensitive" } },
          { email: { contains: searchQuery, mode: "insensitive" } },
        ],
      });
    }

    if (conditions.length > 0) {
      whereClause.AND = conditions;
    }

    const staffMembers = await prisma.user.findMany({
      where: whereClause,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        staffStatus: true,
        staffRemovalReason: true,
        staffSuspensionReason: true,
        superAdminClaimedAt: true,
        lastLoginAt: true,
        createdAt: true,
        mfaEnabled: true,
        isBreakGlassEligible: true,
        staffBranch: {
          select: {
            id: true,
            code: true,
            name: true,
          },
        },
        staffRole: {
          select: {
            id: true,
            code: true,
            name: true,
            hierarchyLevel: true,
            isSystemRole: true,
          },
        },
        staffTeamMemberships: {
          select: {
            isPrimary: true,
            team: {
              select: {
                id: true,
                code: true,
                name: true,
              },
            },
          },
        },
        staffOverrides: {
          select: {
            id: true,
            permission: true,
            effect: true,
            reason: true,
          },
        },
        temporaryPermissions: {
          where: {
            status: "ACTIVE",
            expiresAt: { gt: new Date() },
          },
          select: {
            id: true,
            permission: true,
            reason: true,
            expiresAt: true,
            grantor: {
              select: { name: true, email: true },
            },
          },
        },
        availability: {
          select: {
            status: true,
            statusNote: true,
            updatedAt: true,
          },
        },
        _count: {
          select: {
            assignedSupportTickets: true,
            sessions: {
              where: {
                revokedAt: null,
                expiresAt: { gt: new Date() },
              },
            },
          },
        },
      },
      orderBy: [{ superAdminClaimedAt: "desc" }, { createdAt: "asc" }],
    });

    const mappedStaffMembers = staffMembers.map((m) => ({
      ...m,
      isPlatformOwner: isTruePlatformOwner(m),
    }));

    return NextResponse.json({
      success: true,
      staff: mappedStaffMembers,
      currentUserId: auth.user.id,
      isSuperAdmin: isTruePlatformOwner(auth.user) || isSuperAdmin(auth.user.role),
      canEditPermissions: isTruePlatformOwner(auth.user) || (await hasStaffCapability40(auth.user.id, "staff.designer.overrides.edit")),
    });
  } catch (err: any) {
    console.error("[Get Staff Error]:", err);
    return NextResponse.json({ error: "Failed to list staff members" }, { status: 500 });
  }
}

/**
 * PATCH /api/admin/staff
 * Handles staff lifecycle mutations: role changes, team updates, branch transfers, suspension, and restoration.
 */
export async function PATCH(req: Request) {
  try {
    const auth = await requireStaffAnyCapability40([
      "staff.roster.suspend",
      "staff.roster.restore",
      "staff.roles.change_role",
      "staff.teams.members.manage",
      "staff.branch.manage",
      "staff.security.co_founder.assign",
    ]);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json().catch(() => ({}));
    const {
      userId,
      action,
      roleCode,
      branchCode,
      primaryTeamCode,
      secondaryTeamCodes,
      reason,
    } = body;

    if (!userId) {
      return NextResponse.json({ error: "User ID is required" }, { status: 400 });
    }

    // Check hierarchy authority
    const canManage = await assertCanManageStaff(auth.user.id, userId);
    if (!canManage.authorized) {
      return NextResponse.json({ error: canManage.error || "Permission denied" }, { status: 403 });
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        staffBranch: true,
        staffRole: true,
      },
    });

    if (!targetUser) {
      return NextResponse.json({ error: "Staff member not found" }, { status: 404 });
    }

    // ACTION: SUSPEND
    if (action === "SUSPEND") {
      const permAuth = await requireStaffCapability40("staff.roster.suspend");
      if (!permAuth.authorized) {
        return NextResponse.json({ error: "Unauthorized to suspend staff members." }, { status: 403 });
      }

      const updated = await prisma.$transaction(async (tx) => {
        const u = await tx.user.update({
          where: { id: userId },
          data: {
            staffStatus: "SUSPENDED",
            staffSuspensionReason: reason || "Suspended by administrator",
            sessionVersion: { increment: 1 },
          },
        });

        // Revoke active sessions
        await tx.userSession.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: new Date(), revokeReason: "STAFF_SUSPENDED" },
        });

        // Audit Log
        await tx.auditLog.create({
          data: {
            userId: targetUser.id,
            adminId: auth.user.id,
            action: "STAFF_SUSPENDED",
            metadata: JSON.stringify({
              details: `Suspended staff access for ${targetUser.email} (${targetUser.role}). Reason: ${reason || "None"}`,
              reason: reason || "None",
            }),
          },
        });

        return u;
      });

      return NextResponse.json({
        success: true,
        message: `Staff member ${targetUser.name || targetUser.email} has been suspended.`,
        user: updated,
      });
    }

    // ACTION: RESTORE
    if (action === "RESTORE") {
      const permAuth = await requireStaffCapability40("staff.roster.restore");
      if (!permAuth.authorized) {
        return NextResponse.json({ error: "Unauthorized to restore staff members." }, { status: 403 });
      }

      const updated = await prisma.$transaction(async (tx) => {
        const u = await tx.user.update({
          where: { id: userId },
          data: {
            staffStatus: "ACTIVE",
            staffSuspensionReason: null,
          },
        });

        await tx.auditLog.create({
          data: {
            userId: targetUser.id,
            adminId: auth.user.id,
            action: "STAFF_RESTORED",
            metadata: JSON.stringify({
              details: `Restored staff access for ${targetUser.email} (${targetUser.role}). Reason: ${reason || "None"}`,
              reason: reason || "None",
            }),
          },
        });

        return u;
      });

      return NextResponse.json({
        success: true,
        message: `Staff member ${targetUser.name || targetUser.email} has been restored to active status.`,
        user: updated,
      });
    }

    // ACTIONS: ROLE MANAGEMENT (CHANGE_ROLE, PROMOTE_STAFF, DEMOTE_STAFF)
    if (action === "CHANGE_ROLE" || action === "PROMOTE_STAFF" || action === "DEMOTE_STAFF") {
      // 1. Server authorization: Must have staff.roles.change_role capability
      const permAuth = await requireStaffCapability40("staff.roles.change_role");
      if (!permAuth.authorized) {
        return NextResponse.json({ error: "Unauthorized: 'staff.roles.change_role' capability required to change staff roles." }, { status: 403 });
      }

      // 2. Prevent self-promotion / self-modification
      if (auth.user.id === userId) {
        return NextResponse.json({ error: "Self-modification of staff roles is strictly prohibited." }, { status: 403 });
      }

      // 3. Platform Owner cannot be modified
      if (isTruePlatformOwner(targetUser)) {
        return NextResponse.json({ error: "The Platform Owner / Founder cannot be modified through ordinary staff controls." }, { status: 403 });
      }

      const CANONICAL_ORDINARY_HIERARCHY = [
        "SUPPORT",
        "MODERATOR",
        "HEAD_MODERATOR",
        "ADMINISTRATOR",
        "HEAD_ADMINISTRATOR",
        "CO_FOUNDER",
      ];

      const currentRoleCode = targetUser.staffRole?.code || targetUser.role;
      const currentIndex = CANONICAL_ORDINARY_HIERARCHY.indexOf(currentRoleCode);

      let computedTargetRoleCode = roleCode;

      if (action === "PROMOTE_STAFF") {
        if (currentIndex === -1 || currentIndex >= CANONICAL_ORDINARY_HIERARCHY.length - 1) {
          return NextResponse.json({ error: `Cannot promote staff member beyond ${currentRoleCode}.` }, { status: 400 });
        }
        computedTargetRoleCode = CANONICAL_ORDINARY_HIERARCHY[currentIndex + 1];
      } else if (action === "DEMOTE_STAFF") {
        if (currentIndex <= 0) {
          return NextResponse.json({ error: `Cannot demote staff member below ${currentRoleCode}.` }, { status: 400 });
        }
        computedTargetRoleCode = CANONICAL_ORDINARY_HIERARCHY[currentIndex - 1];
      } else if (action === "CHANGE_ROLE") {
        if (!computedTargetRoleCode) {
          return NextResponse.json({ error: "Target roleCode is required." }, { status: 400 });
        }
        // If not True Platform Owner, require adjacent transition
        if (!isTruePlatformOwner(auth.user)) {
          const targetIndex = CANONICAL_ORDINARY_HIERARCHY.indexOf(computedTargetRoleCode);
          if (Math.abs(targetIndex - currentIndex) > 1) {
            return NextResponse.json({
              error: "Non-adjacent role jumps require Platform Owner authority. Please promote or demote step-by-step.",
            }, { status: 403 });
          }
        }
      }

      if (
        computedTargetRoleCode === "SUPER_ADMIN" ||
        computedTargetRoleCode === "FOUNDER" ||
        computedTargetRoleCode === "ADMIN"
      ) {
        return NextResponse.json({ error: "Cannot assign Founder role. Exactly one Founder is permitted." }, { status: 403 });
      }

      const targetRole = await prisma.staffRole.findUnique({
        where: { code: computedTargetRoleCode },
        include: { branch: true },
      });

      if (!targetRole) {
        return NextResponse.json({ error: `Role '${computedTargetRoleCode}' not found.` }, { status: 400 });
      }

      if (targetRole.isArchived) {
        return NextResponse.json({ error: `Role '${targetRole.name}' is archived and cannot be assigned.` }, { status: 400 });
      }

      // Hierarchy authorization check: Actor cannot assign a role with hierarchyLevel <= actor's level
      if (!isTruePlatformOwner(auth.user)) {
        const actorStaffUser = await prisma.user.findUnique({
          where: { id: auth.user.id },
          include: { staffRole: true },
        });
        const actorLevel = actorStaffUser?.staffRole?.hierarchyLevel ?? (auth.user.role === "CO_FOUNDER" ? 10 : 100);
        if (targetRole.hierarchyLevel <= actorLevel) {
          return NextResponse.json({
            error: `Cannot promote a staff member to or above your own authority level (${actorStaffUser?.staffRole?.name || auth.user.role}).`,
          }, { status: 403 });
        }
      }

      // In Staff 4.0, canonical roles represent global job levels and default capability presets.
      // Role changes preserve the target user's current staffBranchId unless an explicit branch transfer is performed.
      // StaffRole.branchId is legacy structural metadata and does NOT constrain user role assignment.

      // Check active assigned support tickets
      const { reassignTicketsToStaffId, reassignTicketsToTeamId, unassignTickets } = body;
      const targetRolePerms = DEFAULT_ROLE_PERMISSIONS[computedTargetRoleCode] || [];
      const hasSupportInNewRole = targetRolePerms.includes("support.ticket.reply") || targetRolePerms.includes("support.reply");

      const activeTicketsCount = await prisma.supportConversation.count({
        where: {
          assignedToStaffId: userId,
          status: { in: ["OPEN", "WAITING_FOR_SUPPORT", "IN_PROGRESS"] },
        },
      });

      if (!hasSupportInNewRole && activeTicketsCount > 0 && !reassignTicketsToStaffId && !reassignTicketsToTeamId && !unassignTickets) {
        return NextResponse.json(
          {
            error: `Target staff member has ${activeTicketsCount} active open ticket(s) assigned. Changing to '${targetRole.name}' will remove support authority. Please choose to transfer or unassign these tickets.`,
            activeTicketsCount,
            requiresTicketReassignment: true,
          },
          { status: 400 }
        );
      }

      // Compute gained and lost default permissions for audit
      const oldRolePerms = DEFAULT_ROLE_PERMISSIONS[currentRoleCode] || [];
      const gainedCount = targetRolePerms.filter((p) => !oldRolePerms.includes(p)).length;
      const lostCount = oldRolePerms.filter((p) => !targetRolePerms.includes(p)).length;

      const auditAction =
        action === "PROMOTE_STAFF"
          ? "STAFF_ROLE_PROMOTED"
          : action === "DEMOTE_STAFF"
          ? "STAFF_ROLE_DEMOTED"
          : "STAFF_ROLE_CHANGED";

      const updated = await prisma.$transaction(async (tx) => {
        if (reassignTicketsToStaffId) {
          await tx.supportConversation.updateMany({
            where: { assignedToStaffId: userId, status: { in: ["OPEN", "WAITING_FOR_SUPPORT", "IN_PROGRESS"] } },
            data: { assignedToStaffId: reassignTicketsToStaffId },
          });
        } else if (reassignTicketsToTeamId) {
          await tx.supportConversation.updateMany({
            where: { assignedToStaffId: userId, status: { in: ["OPEN", "WAITING_FOR_SUPPORT", "IN_PROGRESS"] } },
            data: { assignedToStaffId: null, teamId: reassignTicketsToTeamId },
          });
        } else if (unassignTickets) {
          await tx.supportConversation.updateMany({
            where: { assignedToStaffId: userId, status: { in: ["OPEN", "WAITING_FOR_SUPPORT", "IN_PROGRESS"] } },
            data: { assignedToStaffId: null },
          });
        }

        const u = await tx.user.update({
          where: { id: userId },
          data: {
            role: computedTargetRoleCode,
            staffRole: { connect: { id: targetRole.id } },
            sessionVersion: { increment: 1 },
          },
        });

        await tx.auditLog.create({
          data: {
            userId: targetUser.id,
            adminId: auth.user.id,
            action: auditAction,
            metadata: JSON.stringify({
              details: `${action === "PROMOTE_STAFF" ? "Promoted" : action === "DEMOTE_STAFF" ? "Demoted" : "Changed role for"} ${targetUser.email} from ${currentRoleCode} to ${computedTargetRoleCode}. Reason: ${reason || "Role update"}`,
              previousRole: currentRoleCode,
              newRole: computedTargetRoleCode,
              gainedCount,
              lostCount,
              reassignedTicketsCount: activeTicketsCount,
              reason: reason || "Role update",
            }),
          },
        });

        return u;
      });

      return NextResponse.json({
        success: true,
        message: `Role successfully updated to ${targetRole.name}.`,
        user: updated,
        action: auditAction,
      });
    }

    // ACTION: TOGGLE_BREAK_GLASS_ELIGIBILITY
    if (action === "TOGGLE_BREAK_GLASS_ELIGIBILITY") {
      if (!isTruePlatformOwner(auth.user)) {
        return NextResponse.json({ error: "Only the Platform Owner can manage emergency break-glass eligibility." }, { status: 403 });
      }
      const { eligible } = body;
      const updated = await prisma.user.update({
        where: { id: userId },
        data: { isBreakGlassEligible: Boolean(eligible) },
      });
      await prisma.auditLog.create({
        data: {
          action: "BREAK_GLASS_ELIGIBILITY_CHANGED",
          userId: auth.user.id,
          metadata: JSON.stringify({
            targetUserId: userId,
            targetEmail: targetUser.email,
            isBreakGlassEligible: Boolean(eligible),
          }),
        },
      });
      return NextResponse.json({
        success: true,
        message: `Break-glass eligibility ${Boolean(eligible) ? "granted to" : "revoked from"} ${targetUser.name || targetUser.email}.`,
        user: updated,
      });
    }

    // ACTION: CHANGE_TEAMS
    if (action === "CHANGE_TEAMS") {
      const canManageTeamMembers = await hasStaffCapability40(auth.user.id, "staff.teams.members.manage");
      if (!canManageTeamMembers) {
        return NextResponse.json({ error: "Unauthorized: 'staff.teams.members.manage' capability required." }, { status: 403 });
      }
      // TEAM CHANGE HARD RULE: Does NOT grant or change security permissions!
      const teamUpdates = await prisma.$transaction(async (tx) => {
        // Clear old memberships
        await tx.staffTeamMembership.deleteMany({ where: { userId } });

        // Add primary team
        if (primaryTeamCode) {
          const primaryTeam = await tx.staffTeam.findUnique({ where: { code: primaryTeamCode } });
          if (primaryTeam) {
            await tx.staffTeamMembership.create({
              data: { userId, teamId: primaryTeam.id, isPrimary: true },
            });
          }
        }

        // Add secondary teams
        if (Array.isArray(secondaryTeamCodes)) {
          for (const sCode of secondaryTeamCodes) {
            if (sCode !== primaryTeamCode) {
              const secTeam = await tx.staffTeam.findUnique({ where: { code: sCode } });
              if (secTeam) {
                await tx.staffTeamMembership.create({
                  data: { userId, teamId: secTeam.id, isPrimary: false },
                });
              }
            }
          }
        }

        await tx.auditLog.create({
          data: {
            userId: targetUser.id,
            adminId: auth.user.id,
            action: "STAFF_TEAM_CHANGED",
            metadata: JSON.stringify({
              details: `Updated operational team routing for ${targetUser.email}. Primary: ${primaryTeamCode}. Secondary: ${(secondaryTeamCodes || []).join(", ")}. Note: Team membership conveys zero security permissions.`,
            }),
          },
        });
      });

      return NextResponse.json({
        success: true,
        message: "Operational team assignments updated successfully.",
      });
    }

    // ACTION: TRANSFER_BRANCH
    if (action === "TRANSFER_BRANCH" && branchCode) {
      const canManageBranch = await hasStaffCapability40(auth.user.id, "staff.branch.manage");
      if (!canManageBranch) {
        return NextResponse.json({ error: "Unauthorized: 'staff.branch.manage' capability required." }, { status: 403 });
      }
      if (!isTruePlatformOwner(auth.user)) {
        return NextResponse.json({ error: "Branch transfers require Platform Owner authority." }, { status: 403 });
      }

      const newBranch = await prisma.staffBranch.findUnique({ where: { code: branchCode } });
      if (!newBranch) {
        return NextResponse.json({ error: `Target branch '${branchCode}' not found.` }, { status: 400 });
      }

      let newRole = null;
      if (roleCode) {
        newRole = await prisma.staffRole.findUnique({ where: { code: roleCode } });
        if (!newRole) {
          return NextResponse.json({ error: `Target role '${roleCode}' not found.` }, { status: 400 });
        }
        if (newRole.isArchived) {
          return NextResponse.json({ error: `Target role '${newRole.name}' is archived and cannot be assigned.` }, { status: 400 });
        }
      }

      await prisma.$transaction(async (tx) => {
        // 1. Update User Branch (and optionally Role)
        const updateData: any = {
          staffBranch: { connect: { id: newBranch.id } },
          sessionVersion: { increment: 1 },
        };
        if (newRole) {
          updateData.role = newRole.code;
          updateData.staffRole = { connect: { id: newRole.id } };
        }

        await tx.user.update({
          where: { id: userId },
          data: updateData,
        });

        // 2. Remove old team memberships
        await tx.staffTeamMembership.deleteMany({ where: { userId } });

        // 3. Set new primary team if provided
        if (primaryTeamCode) {
          const pTeam = await tx.staffTeam.findUnique({ where: { code: primaryTeamCode } });
          if (pTeam && pTeam.branchId === newBranch.id) {
            await tx.staffTeamMembership.create({
              data: { userId, teamId: pTeam.id, isPrimary: true },
            });
          }
        }

        // 4. Revoke active temporary grants (cannot leak old branch access!)
        await tx.temporaryPermissionGrant.updateMany({
          where: { userId, status: "ACTIVE" },
          data: {
            status: "REVOKED",
            revokedAt: new Date(),
            revokedById: auth.user.id,
          },
        });

        // 4b. Revoke active peer delegations (both granted and received, to prevent branch privilege leak)
        await tx.staffDelegation.updateMany({
          where: {
            OR: [{ delegatorId: userId }, { delegateId: userId }],
            status: "ACTIVE",
          },
          data: {
            status: "REVOKED",
            revokedAt: new Date(),
          },
        });

        // 5. Invalidate sessions
        await tx.userSession.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: new Date(), revokeReason: "BRANCH_TRANSFER" },
        });

        // 6. Audit event
        await tx.auditLog.create({
          data: {
            userId: targetUser.id,
            adminId: auth.user.id,
            action: "STAFF_BRANCH_CHANGED",
            metadata: JSON.stringify({
              details: `Transferred ${targetUser.email} from ${targetUser.staffBranch?.name || "Unassigned"} to ${newBranch.name} branch. New Role: ${newRole ? newRole.name : (targetUser.staffRole?.name || targetUser.role)}. Cleared previous overrides and temporary grants.`,
            }),
          },
        });
      });

      return NextResponse.json({
        success: true,
        message: `Successfully transferred ${targetUser.name || targetUser.email} to ${newBranch.name} branch.`,
      });
    }

    return NextResponse.json({ error: "Unknown action specified." }, { status: 400 });
  } catch (err: any) {
    console.error("[Update Staff Error]:", err);
    return NextResponse.json({ error: err.message || "Failed to update staff member" }, { status: 500 });
  }
}

/**
 * DELETE /api/admin/staff
 * Implements "Remove From Staff" (Bug #2 Fix):
 * Safely removes staff privileges, reverts role to STUDENT, evicts sessions,
 * while strictly PRESERVING user account, student purchases, and audit history.
 */
export async function DELETE(req: Request) {
  try {
    const auth = await requireStaffCapability40("staff.roster.remove");
    if (!auth.authorized) {
      return NextResponse.json({ error: "Unauthorized to remove staff members." }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const userId = searchParams.get("userId");
    const reassignTicketStaffId = searchParams.get("reassignToStaffId");
    const reason = searchParams.get("reason") || "Removed from platform staff team";

    if (!userId) {
      return NextResponse.json({ error: "User ID is required" }, { status: 400 });
    }

    const canManage = await assertCanManageStaff(auth.user.id, userId);
    if (!canManage.authorized) {
      return NextResponse.json({ error: canManage.error || "Permission denied" }, { status: 403 });
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        staffRole: true,
        staffBranch: true,
        _count: { select: { assignedSupportTickets: true } },
      },
    });

    if (!targetUser) {
      return NextResponse.json({ error: "Staff member not found" }, { status: 404 });
    }

    // Owner protection: only the unique single Platform Owner / Founder is immutable
    if (isTruePlatformOwner(targetUser)) {
      return NextResponse.json({ error: "The Platform Owner / Founder cannot be removed from staff." }, { status: 403 });
    }

    const openTicketsCount = await prisma.supportConversation.count({
      where: {
        assignedToStaffId: userId,
        status: { in: ["OPEN", "WAITING_FOR_USER", "WAITING_FOR_SUPPORT"] },
      },
    });

    if (searchParams.get("checkTicketsOnly") === "true") {
      return NextResponse.json({
        success: true,
        openTicketsCount,
        requiresReassignment: openTicketsCount > 0,
      });
    }

    await prisma.$transaction(async (tx) => {
      // 1. Reassign or unassign open tickets
      if (openTicketsCount > 0) {
        if (reassignTicketStaffId) {
          await tx.supportConversation.updateMany({
            where: {
              assignedToStaffId: userId,
              status: { in: ["OPEN", "WAITING_FOR_USER", "WAITING_FOR_SUPPORT"] },
            },
            data: { assignedToStaffId: reassignTicketStaffId },
          });
        } else {
          await tx.supportConversation.updateMany({
            where: {
              assignedToStaffId: userId,
              status: { in: ["OPEN", "WAITING_FOR_USER", "WAITING_FOR_SUPPORT"] },
            },
            data: { assignedToStaffId: null },
          });
        }
      }

      // 2. Clear staff privileges: reset role to STUDENT, staffStatus to REMOVED, revoke break-glass eligibility
      await tx.user.update({
        where: { id: userId },
        data: {
          role: "STUDENT",
          staffStatus: "REMOVED",
          staffRemovalReason: reason,
          isBreakGlassEligible: false,
          staffBranch: { disconnect: true },
          staffRole: { disconnect: true },
          sessionVersion: { increment: 1 },
        },
      });

      // 3. Clear team memberships, team leadership, and individual overrides
      await tx.staffTeamMembership.deleteMany({ where: { userId } });
      await tx.staffTeam.updateMany({ where: { teamLeadId: userId }, data: { teamLeadId: null } });
      await tx.staffPermissionOverride.deleteMany({ where: { userId } });

      // 4. Revoke active temporary grants and peer delegations (both directions)
      await tx.temporaryPermissionGrant.updateMany({
        where: { userId, status: "ACTIVE" },
        data: {
          status: "REVOKED",
          revokedAt: new Date(),
          revokedById: auth.user.id,
        },
      });

      await tx.staffDelegation.updateMany({
        where: {
          OR: [{ delegatorId: userId }, { delegateId: userId }],
          status: "ACTIVE",
        },
        data: {
          status: "REVOKED",
          revokedAt: new Date(),
        },
      });

      // 5. Terminate active emergency break-glass sessions
      await tx.breakGlassSession.updateMany({
        where: { userId, endedAt: null },
        data: { endedAt: new Date() },
      });

      // 6. Cancel pending permission requests and deny pending sensitive actions
      await tx.permissionRequest.updateMany({
        where: { userId, status: "PENDING" },
        data: {
          status: "CANCELLED",
          decisionReason: "Staff privileges revoked",
          reviewedAt: new Date(),
        },
      });

      await tx.sensitiveActionApproval.updateMany({
        where: { requesterId: userId, status: "PENDING" },
        data: {
          status: "DENIED",
          decisionReason: "Staff privileges revoked",
          updatedAt: new Date(),
        },
      });

      // 7. Clear staff availability status
      await tx.staffAvailability.deleteMany({ where: { userId } });

      // 8. Invalidate all active user sessions immediately
      await tx.userSession.updateMany({
        where: { userId, revokedAt: null },
        data: {
          revokedAt: new Date(),
          revokeReason: "STAFF_REMOVED",
        },
      });

      // 6. Record audit log
      await tx.auditLog.create({
        data: {
          userId: targetUser.id,
          adminId: auth.user.id,
          action: "STAFF_REMOVED_SAFELY",
          metadata: JSON.stringify({
            details: `Safely removed ${targetUser.email} from staff. Reverted to STUDENT. Open tickets handled (${openTicketsCount}). Reason: ${reason}. Historical learner account and financial records preserved.`,
          }),
        },
      });
    });

    return NextResponse.json({
      success: true,
      message: `Staff member ${targetUser.name || targetUser.email} removed from platform staff. Learner account and audit history preserved.`,
      ticketsHandled: openTicketsCount,
    });
  } catch (err: any) {
    console.error("[Remove Staff Error]:", err);
    return NextResponse.json({ error: err.message || "Failed to remove staff member" }, { status: 500 });
  }
}
