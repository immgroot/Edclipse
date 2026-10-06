import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { hasPlatformPermission, assertCanManageStaff, isTruePlatformOwner } from "@/lib/permissions/service";
import { requireStaffCapability40, hasStaffCapability40 } from "@/lib/permissions/service-4-0";
import { requireAuthenticatedUser } from "@/lib/auth-server";
import { OWNER_ONLY_PERMISSIONS, BRANCH_CEILINGS } from "@/lib/permissions/registry";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/staff/delegations
 * Lists active and historical peer delegations.
 */
export async function GET(req: Request) {
  try {
    const { user, error } = await requireAuthenticatedUser();
    if (!user || error) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status"); // ACTIVE | EXPIRED | REVOKED
    const mineOnly = searchParams.get("mine") === "true";

    const canViewAll = await hasStaffCapability40(user.id, "staff.security.delegations.manage");
    const now = new Date();
    const where: any = {};

    if (mineOnly || !canViewAll) {
      where.OR = [{ delegatorId: user.id }, { delegateId: user.id }];
    }

    if (status === "ACTIVE") {
      where.status = "ACTIVE";
      where.expiresAt = { gt: now };
    } else if (status === "EXPIRED") {
      where.OR = [
        { status: "EXPIRED" },
        { status: "ACTIVE", expiresAt: { lte: now } },
      ];
    } else if (status === "REVOKED") {
      where.status = "REVOKED";
    }

    const delegations = await prisma.staffDelegation.findMany({
      where,
      include: {
        delegator: {
          select: { id: true, name: true, email: true, role: true, staffBranch: { select: { code: true } } },
        },
        delegate: {
          select: { id: true, name: true, email: true, role: true, staffBranch: { select: { code: true } } },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    return NextResponse.json({
      success: true,
      delegations: delegations.map((d) => {
        let parsedScope: string[] = [];
        try {
          parsedScope = JSON.parse(d.scope);
        } catch {
          parsedScope = [];
        }

        const isExpired = d.status === "ACTIVE" && d.expiresAt <= now;

        return {
          id: d.id,
          delegatorId: d.delegatorId,
          delegatorName: d.delegator.name || d.delegator.email,
          delegatorRole: d.delegator.role,
          delegateId: d.delegateId,
          delegateName: d.delegate.name || d.delegate.email,
          delegateRole: d.delegate.role,
          scope: parsedScope,
          reason: d.reason,
          startsAt: d.startsAt,
          expiresAt: d.expiresAt,
          status: isExpired ? "EXPIRED" : d.status,
          isExpired,
          revokedAt: d.revokedAt,
          createdAt: d.createdAt,
        };
      }),
    });
  } catch (err: any) {
    console.error("[Get Delegations Error]:", err);
    return NextResponse.json({ error: "Failed to load delegations" }, { status: 500 });
  }
}

/**
 * POST /api/admin/staff/delegations
 * Creates a controlled temporary peer delegation.
 */
export async function POST(req: Request) {
  try {
    const auth = await requireStaffCapability40("staff.security.delegations.manage");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const user = auth.user;

    const body = await req.json().catch(() => ({}));
    const { delegateId, scope, reason, durationHours } = body;

    if (!delegateId || !Array.isArray(scope) || scope.length === 0 || !reason) {
      return NextResponse.json(
        { error: "delegateId, scope (array of permission strings), and justification reason are required." },
        { status: 400 }
      );
    }

    if (delegateId === user.id) {
      return NextResponse.json({ error: "Cannot delegate authority to yourself." }, { status: 400 });
    }

    const targetDelegate = await prisma.user.findUnique({
      where: { id: delegateId },
      include: { staffBranch: true, staffRole: true },
    });

    if (!targetDelegate || targetDelegate.staffStatus !== "ACTIVE") {
      return NextResponse.json({ error: "Target delegate must be an active staff member." }, { status: 404 });
    }

    // Security Invariant 1: Delegator must outrank delegate in hierarchy
    const hierarchyCheck = await assertCanManageStaff(user.id, delegateId);
    if (!hierarchyCheck.authorized && !isTruePlatformOwner(user)) {
      return NextResponse.json(
        { error: hierarchyCheck.error || "Cannot delegate authority to a peer or superior staff member." },
        { status: 403 }
      );
    }

    // Security Invariant 2: Delegator can only delegate permissions they themselves possess
    for (const perm of scope) {
      if (OWNER_ONLY_PERMISSIONS.includes(perm)) {
        return NextResponse.json(
          { error: `Security Violation: Owner-only permission '${perm}' cannot be delegated.` },
          { status: 403 }
        );
      }

      const delegatorHasPerm = await hasPlatformPermission(user.id, perm);
      if (!delegatorHasPerm && !isTruePlatformOwner(user)) {
        return NextResponse.json(
          { error: `Security Violation: You do not possess the permission '${perm}' and cannot delegate it.` },
          { status: 403 }
        );
      }

      // Security Invariant 3: Must be inside target delegate's branch ceiling
      const branchCode = targetDelegate.staffBranch?.code || "PLATFORM";
      let branchCeiling: string[] = [];
      try {
        branchCeiling = targetDelegate.staffBranch?.ceilingJson ? JSON.parse(targetDelegate.staffBranch.ceilingJson) : BRANCH_CEILINGS[branchCode] || [];
      } catch {
        branchCeiling = BRANCH_CEILINGS[branchCode] || [];
      }

      if (!branchCeiling.includes(perm)) {
        return NextResponse.json(
          { error: `Permission '${perm}' exceeds the target delegate's branch ceiling (${branchCode}).` },
          { status: 400 }
        );
      }
    }

    const hours = Number(durationHours) || 24;
    if (hours < 1 || hours > 168) {
      return NextResponse.json({ error: "Delegation duration must be between 1 hour and 7 days (168 hours)." }, { status: 400 });
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + hours * 60 * 60 * 1000);

    const delegation = await prisma.staffDelegation.create({
      data: {
        delegatorId: user.id,
        delegateId,
        scope: JSON.stringify(scope),
        reason: String(reason).trim(),
        startsAt: now,
        expiresAt,
        status: "ACTIVE",
      },
    });

    await prisma.auditLog.create({
      data: {
        action: "DELEGATION_CREATED",
        userId: user.id,
        metadata: JSON.stringify({
          delegationId: delegation.id,
          delegatorId: user.id,
          delegateId,
          delegateEmail: targetDelegate.email,
          scope,
          durationHours: hours,
          expiresAt: expiresAt.toISOString(),
          reason: String(reason).trim(),
        }),
      },
    });

    // Notify delegate
    try {
      await prisma.notification.create({
        data: {
          userId: delegateId,
          title: "Temporary Authority Delegated to You",
          message: `${user.name || user.email} delegated ${scope.length} permission(s) to you until ${expiresAt.toLocaleDateString()}. Reason: "${reason.slice(0, 60)}"`,
          link: "/admin/platform-team?tab=delegations",
          type: "SYSTEM",
        },
      });
    } catch (notifErr) {
      console.error("[Notification Error] Failed to notify delegate:", notifErr);
    }

    return NextResponse.json({
      success: true,
      message: `Successfully delegated authority to ${targetDelegate.name || targetDelegate.email} for ${hours} hours.`,
      delegation,
    });
  } catch (err: any) {
    console.error("[Create Delegation Error]:", err);
    return NextResponse.json({ error: "Failed to create delegation" }, { status: 500 });
  }
}

/**
 * DELETE /api/admin/staff/delegations
 * Revokes an active delegation early.
 */
export async function DELETE(req: Request) {
  try {
    const { user, error } = await requireAuthenticatedUser();
    if (!user || error) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const delegationId = searchParams.get("delegationId");
    const reason = searchParams.get("reason") || "Revoked early by delegator.";

    if (!delegationId) {
      return NextResponse.json({ error: "delegationId is required" }, { status: 400 });
    }

    const delegation = await prisma.staffDelegation.findUnique({
      where: { id: delegationId },
      include: { delegate: true },
    });

    if (!delegation) {
      return NextResponse.json({ error: "Delegation not found" }, { status: 404 });
    }

    const canManageAll = await hasStaffCapability40(user.id, "staff.security.delegations.manage");
    // Authorization: only the delegator, Platform Owner, or delegation manager can revoke
    if (delegation.delegatorId !== user.id && !canManageAll && !isTruePlatformOwner(user)) {
      return NextResponse.json({ error: "You can only revoke delegations you created." }, { status: 403 });
    }

    const updated = await prisma.staffDelegation.update({
      where: { id: delegationId },
      data: {
        status: "REVOKED",
        revokedAt: new Date(),
      },
    });

    await prisma.auditLog.create({
      data: {
        action: "DELEGATION_REVOKED",
        userId: user.id,
        metadata: JSON.stringify({
          delegationId,
          delegateId: delegation.delegateId,
          delegateEmail: delegation.delegate.email,
          reason,
        }),
      },
    });

    try {
      await prisma.notification.create({
        data: {
          userId: delegation.delegateId,
          title: "Delegated Authority Revoked",
          message: `Temporary delegation was revoked early by ${user.name || user.email}.`,
          link: "/admin/platform-team",
          type: "SYSTEM",
        },
      });
    } catch (notifErr) {
      console.error("[Notification Error] Failed to notify delegate:", notifErr);
    }

    return NextResponse.json({
      success: true,
      message: "Delegation revoked successfully.",
      delegation: updated,
    });
  } catch (err: any) {
    console.error("[Revoke Delegation Error]:", err);
    return NextResponse.json({ error: "Failed to revoke delegation" }, { status: 500 });
  }
}
