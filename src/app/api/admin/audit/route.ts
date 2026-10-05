import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { isPlatformStaffRole } from "@/lib/types";
import { getEffectivePermissions } from "@/lib/permissions/service";
import {
  AuditCategory,
  formatAuditEvent,
  getAuditCategoryForAction,
  getActionsForCategory,
  CATEGORY_PREFIX_MAP,
  redactAuditMetadata,
} from "@/lib/audit/formatter";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !session.userId || !isPlatformStaffRole(session.role)) {
      return NextResponse.json({ error: "Unauthorized access" }, { status: 403 });
    }

    const effective = await getEffectivePermissions(session.userId);
    // Audit viewer requires isSuperAdmin OR canonical audit.view OR security.manage OR settings.manage
    const canViewAudit =
      effective.isSuperAdmin ||
      effective.permissions["audit.view"] ||
      effective.permissions["security.manage"] ||
      effective.permissions["settings.manage"];

    if (!canViewAudit) {
      return NextResponse.json(
        { error: "Insufficient capability to inspect platform audit logs" },
        { status: 403 }
      );
    }

    const url = req.nextUrl;
    const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10));
    const limit = Math.min(50, Math.max(1, parseInt(url.searchParams.get("limit") || "20", 10)));
    const categoryParam = (url.searchParams.get("category") || "ALL").toUpperCase() as AuditCategory;
    const actionFilter = url.searchParams.get("action") || undefined;
    const actorIdFilter = url.searchParams.get("actorId") || undefined;
    const startDate = url.searchParams.get("startDate") || undefined;
    const endDate = url.searchParams.get("endDate") || undefined;
    const search = (url.searchParams.get("search") || "").trim();

    const andConditions: any[] = [];

    // Category filter
    if (categoryParam && categoryParam !== "ALL") {
      const explicitActions = getActionsForCategory(categoryParam);
      const prefixes = CATEGORY_PREFIX_MAP[categoryParam] || [];
      const categoryConditions: any[] = [];

      if (explicitActions.length > 0) {
        categoryConditions.push({ action: { in: explicitActions } });
      }
      for (const prefix of prefixes) {
        categoryConditions.push({ action: { startsWith: prefix } });
      }

      if (categoryConditions.length > 0) {
        andConditions.push({ OR: categoryConditions });
      }
    }

    // Specific Action filter
    if (actionFilter && actionFilter !== "ALL") {
      andConditions.push({ action: actionFilter });
    }

    // Actor filter
    if (actorIdFilter) {
      andConditions.push({ adminId: actorIdFilter });
    }

    // Date range filter
    if (startDate || endDate) {
      const dateFilter: any = {};
      if (startDate) {
        dateFilter.gte = new Date(startDate);
      }
      if (endDate) {
        const end = new Date(endDate);
        if (!endDate.includes("T")) {
          end.setHours(23, 59, 59, 999);
        }
        dateFilter.lte = end;
      }
      andConditions.push({ createdAt: dateFilter });
    }

    // Search filter
    if (search) {
      andConditions.push({
        OR: [
          { action: { contains: search, mode: "insensitive" } },
          { metadata: { contains: search, mode: "insensitive" } },
          { user: { name: { contains: search, mode: "insensitive" } } },
          { user: { email: { contains: search, mode: "insensitive" } } },
        ],
      });
    }

    const where = andConditions.length > 0 ? { AND: andConditions } : {};

    const [total, auditLogs, actionCounts, staffActors] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        take: limit,
        skip: (page - 1) * limit,
        orderBy: { createdAt: "desc" },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
              pricingRegion: true,
            },
          },
        },
      }),
      prisma.auditLog.groupBy({
        by: ["action"],
        _count: { action: true },
      }),
      prisma.user.findMany({
        where: {
          role: { in: ["SUPPORT", "MODERATOR", "HEAD_MODERATOR", "ADMINISTRATOR", "HEAD_ADMINISTRATOR", "CO_FOUNDER", "FOUNDER"] },
        },
        select: { id: true, name: true, email: true, role: true },
        orderBy: { name: "asc" },
      }),
    ]);

    // Build category counts
    const categoryCounts: Record<string, number> = {
      ALL: 0,
      STAFF: 0,
      USERS: 0,
      BILLING: 0,
      MEMBERSHIP: 0,
      COURSES: 0,
      SECURITY: 0,
      SUPPORT: 0,
      SYSTEM: 0,
    };

    for (const group of actionCounts) {
      categoryCounts.ALL += group._count.action;
      const cat = getAuditCategoryForAction(group.action);
      categoryCounts[cat] = (categoryCounts[cat] || 0) + group._count.action;
    }

    // Fetch actor users in batch for logs
    const actorIds = Array.from(
      new Set(auditLogs.map((l) => l.adminId).filter((id): id is string => Boolean(id)))
    );

    const actors = actorIds.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: actorIds } },
          select: { id: true, name: true, email: true, role: true },
        })
      : [];

    const actorMap = new Map(actors.map((a) => [a.id, a]));

    const items = auditLogs.map((log) => {
      const parsedMetadata = log.metadata ? redactAuditMetadata(log.metadata) : null;
      const actor = log.adminId ? actorMap.get(log.adminId) : null;

      const formatted = formatAuditEvent({
        id: log.id,
        action: log.action,
        createdAt: log.createdAt,
        metadata: parsedMetadata,
        adminId: log.adminId,
        userId: log.userId,
        actor: actor
          ? {
              id: actor.id,
              name: actor.name || "Administrator",
              email: actor.email,
              role: actor.role,
            }
          : log.adminId
          ? { id: log.adminId, name: "System / Admin", email: null, role: "SYSTEM" }
          : null,
        user: log.user,
      });

      return {
        ...formatted,
        humanAction: formatted.title,
        createdAt: log.createdAt.toISOString(),
        actor: actor
          ? {
              id: actor.id,
              name: actor.name || "Administrator",
              email: actor.email,
              role: actor.role,
            }
          : log.adminId
          ? { id: log.adminId, name: "System / Admin", email: null, role: "SYSTEM" }
          : null,
        targetUser: log.user
          ? {
              id: log.user.id,
              name: log.user.name || "Student",
              email: log.user.email,
              role: log.user.role,
              pricingRegion: log.user.pricingRegion,
            }
          : null,
        metadata: parsedMetadata,
      };
    });

    return NextResponse.json({
      items,
      categoryCounts,
      actors: staffActors,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error: any) {
    console.error("[AUDIT_LOG_API_ERROR]", error);
    return NextResponse.json({ error: "Failed to query audit logs" }, { status: 500 });
  }
}
