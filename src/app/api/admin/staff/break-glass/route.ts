import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuthenticatedUser } from "@/lib/auth-server";
import { OWNER_ONLY_PERMISSIONS, BRANCH_CEILINGS } from "@/lib/permissions/registry";
import { isTruePlatformOwner, getAuthoritativePlatformOwner } from "@/lib/permissions/service";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/staff/break-glass
 * Returns active break-glass emergency elevation sessions.
 */
export async function GET(req: Request) {
  try {
    const { user, error } = await requireAuthenticatedUser();
    if (!user || error) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const now = new Date();

    // Fetch active session for current user
    const userSession = await prisma.breakGlassSession.findFirst({
      where: {
        userId: user.id,
        startsAt: { lte: now },
        expiresAt: { gt: now },
        endedAt: null,
      },
    });

    let activePlatformSessions: any[] = [];
    if (isTruePlatformOwner(user)) {
      activePlatformSessions = await prisma.breakGlassSession.findMany({
        where: {
          startsAt: { lte: now },
          expiresAt: { gt: now },
          endedAt: null,
        },
        include: {
          user: { select: { id: true, name: true, email: true, role: true } },
        },
        orderBy: { startsAt: "desc" },
      });
    }

    return NextResponse.json({
      success: true,
      hasActiveBreakGlass: Boolean(userSession),
      isEligible: user.isBreakGlassEligible || isTruePlatformOwner(user),
      currentSession: userSession
        ? {
            id: userSession.id,
            reason: userSession.reason,
            scope: JSON.parse(userSession.scope),
            startsAt: userSession.startsAt,
            expiresAt: userSession.expiresAt,
          }
        : null,
      activePlatformSessions: activePlatformSessions.map((s) => ({
        id: s.id,
        userId: s.userId,
        userName: s.user.name || s.user.email,
        userRole: s.user.role,
        reason: s.reason,
        scope: JSON.parse(s.scope),
        startsAt: s.startsAt,
        expiresAt: s.expiresAt,
      })),
    });
  } catch (err: any) {
    console.error("[Get Break Glass Error]:", err);
    return NextResponse.json({ error: "Failed to load break-glass status" }, { status: 500 });
  }
}

/**
 * POST /api/admin/staff/break-glass
 * Activates a strictly scoped emergency elevation session for an eligible staff member.
 */
export async function POST(req: Request) {
  try {
    const { user, error } = await requireAuthenticatedUser();
    if (!user || error) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Security Invariant 1: Staff member must be explicitly marked as break-glass eligible or Super Admin
    if (!user.isBreakGlassEligible && !isTruePlatformOwner(user)) {
      return NextResponse.json(
        { error: "Access Denied: You are not authorized for Emergency Break-Glass access." },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { reason, scope, durationHours } = body;

    if (!reason || !String(reason).trim() || !Array.isArray(scope) || scope.length === 0) {
      return NextResponse.json(
        { error: "Explicit emergency justification reason and narrow permission scope are required." },
        { status: 400 }
      );
    }

    // Security Invariant 2: Scope CANNOT contain Owner-only capabilities and MUST be within user's branch ceiling
    const targetUser = await prisma.user.findUnique({
      where: { id: user.id },
      include: { staffBranch: true },
    });

    const branchCode = targetUser?.staffBranch?.code || "PLATFORM";
    let branchCeiling: string[] = [];
    try {
      branchCeiling = targetUser?.staffBranch?.ceilingJson ? JSON.parse(targetUser.staffBranch.ceilingJson) : BRANCH_CEILINGS[branchCode] || [];
    } catch {
      branchCeiling = BRANCH_CEILINGS[branchCode] || [];
    }

    for (const perm of scope) {
      if (OWNER_ONLY_PERMISSIONS.includes(perm)) {
        return NextResponse.json(
          { error: `Security Violation: Owner-only capability '${perm}' cannot be activated via Emergency Break-Glass.` },
          { status: 403 }
        );
      }
      if (!branchCeiling.includes(perm) && !isTruePlatformOwner(user)) {
        return NextResponse.json(
          { error: `Security Violation: Requested permission '${perm}' exceeds your branch ceiling (${branchCode}).` },
          { status: 403 }
        );
      }
    }

    // Security Invariant 3: Short duration bound (maximum 4 hours)
    const hours = Math.min(Math.max(Number(durationHours) || 1, 1), 4);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + hours * 60 * 60 * 1000);

    // Check if an active session already exists
    const existingActive = await prisma.breakGlassSession.findFirst({
      where: {
        userId: user.id,
        startsAt: { lte: now },
        expiresAt: { gt: now },
        endedAt: null,
      },
    });

    if (existingActive) {
      return NextResponse.json(
        { error: "You already have an active emergency break-glass session running." },
        { status: 400 }
      );
    }

    const session = await prisma.breakGlassSession.create({
      data: {
        userId: user.id,
        reason: String(reason).trim(),
        scope: JSON.stringify(scope),
        startsAt: now,
        expiresAt,
      },
    });

    await prisma.auditLog.create({
      data: {
        action: "BREAK_GLASS_STARTED",
        userId: user.id,
        metadata: JSON.stringify({
          sessionId: session.id,
          userEmail: user.email,
          scope,
          durationHours: hours,
          expiresAt: expiresAt.toISOString(),
          reason: String(reason).trim(),
        }),
      },
    });

    // Notify Super Admin / Owner immediately
    try {
      const canonicalOwner = await getAuthoritativePlatformOwner();
      if (canonicalOwner) {
        await prisma.notification.create({
          data: {
            userId: canonicalOwner.id,
            title: "URGENT: Emergency Break-Glass Activated",
            message: `${user.name || user.email} initiated emergency break-glass elevation (${hours}h): "${reason.slice(0, 80)}"`,
            link: "/admin/platform-team?tab=security",
            type: "SYSTEM",
          },
        });
      }
    } catch (notifErr) {
      console.error("[Notification Error] Failed to notify owner of break-glass:", notifErr);
    }

    return NextResponse.json({
      success: true,
      message: `Emergency break-glass elevation active until ${expiresAt.toLocaleTimeString()}.`,
      session: {
        id: session.id,
        scope,
        reason: session.reason,
        startsAt: session.startsAt,
        expiresAt: session.expiresAt,
      },
    });
  } catch (err: any) {
    console.error("[Start Break Glass Error]:", err);
    return NextResponse.json({ error: "Failed to initiate emergency access" }, { status: 500 });
  }
}

/**
 * DELETE /api/admin/staff/break-glass
 * Terminates an active emergency elevation session immediately.
 */
export async function DELETE(req: Request) {
  try {
    const { user, error } = await requireAuthenticatedUser();
    if (!user || error) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const sessionId = searchParams.get("sessionId");

    const session = sessionId
      ? await prisma.breakGlassSession.findUnique({ where: { id: sessionId } })
      : await prisma.breakGlassSession.findFirst({
          where: {
            userId: user.id,
            endedAt: null,
            expiresAt: { gt: new Date() },
          },
        });

    if (!session) {
      return NextResponse.json({ error: "No active emergency session found." }, { status: 404 });
    }

    if (session.userId !== user.id && !isTruePlatformOwner(user)) {
      return NextResponse.json({ error: "You can only terminate your own emergency session." }, { status: 403 });
    }

    const updated = await prisma.breakGlassSession.update({
      where: { id: session.id },
      data: { endedAt: new Date() },
    });

    await prisma.auditLog.create({
      data: {
        action: "BREAK_GLASS_ENDED",
        userId: user.id,
        metadata: JSON.stringify({
          sessionId: session.id,
          userEmail: user.email,
        }),
      },
    });

    return NextResponse.json({
      success: true,
      message: "Emergency break-glass access terminated successfully.",
      session: updated,
    });
  } catch (err: any) {
    console.error("[End Break Glass Error]:", err);
    return NextResponse.json({ error: "Failed to terminate emergency access" }, { status: 500 });
  }
}
