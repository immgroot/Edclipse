import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { isPlatformStaffRole } from "@/lib/types";
import { getEffectivePermissions } from "@/lib/permissions/service";

export const dynamic = "force-dynamic";

const SENSITIVE_KEY_REGEX = /token|secret|password|hash|key|authorization/i;

function redactSensitiveData(obj: any): any {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj === "string") return obj;
  if (Array.isArray(obj)) return obj.map(redactSensitiveData);
  if (typeof obj === "object") {
    const redacted: Record<string, any> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (SENSITIVE_KEY_REGEX.test(k)) {
        redacted[k] = "[REDACTED]";
      } else {
        redacted[k] = redactSensitiveData(v);
      }
    }
    return redacted;
  }
  return obj;
}

const HUMAN_ACTION_LABELS: Record<string, string> = {
  REGION_CHANGED: "Region Changed",
  USER_APPROVED: "User Approved",
  USER_SUSPENDED: "User Suspended",
  USER_REACTIVATED: "User Reactivated",
  USER_REJECTED: "User Rejected",
  PERMISSION_CHANGED: "Staff Permission Override",
  ROLE_PERMISSION_CHANGED: "Role Default Permission Updated",
  STAFF_INVITED: "Staff Member Invited",
  STAFF_REMOVED: "Staff Member Removed",
  PAYMENT_VERIFIED: "Payment Verified",
  PAYMENT_REJECTED: "Payment Rejected",
  PAYMENT_VOIDED: "Payment Voided",
  WALLET_ADJUSTED: "Wallet Balance Adjusted",
  OWNER_CLAIMED: "Platform Owner Claimed",
  MEMBERSHIP_EXTENDED: "Membership Extended",
  COURSE_GRANTED: "Course Direct Access Granted",
  FORCE_LOGOUT: "Active Sessions Revoked",
};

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
    const actionFilter = url.searchParams.get("action") || undefined;
    const actorIdFilter = url.searchParams.get("actorId") || undefined;
    const search = (url.searchParams.get("search") || "").trim();

    const where: any = {};

    if (actionFilter && actionFilter !== "ALL") {
      where.action = actionFilter;
    }

    if (actorIdFilter) {
      where.adminId = actorIdFilter;
    }

    if (search) {
      where.OR = [
        { action: { contains: search, mode: "insensitive" } },
        { metadata: { contains: search, mode: "insensitive" } },
        { user: { name: { contains: search, mode: "insensitive" } } },
        { user: { email: { contains: search, mode: "insensitive" } } },
      ];
    }

    const [total, auditLogs] = await Promise.all([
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
    ]);

    // Fetch actor users in batch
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
      let parsedMetadata: any = null;
      if (log.metadata) {
        try {
          parsedMetadata = redactSensitiveData(JSON.parse(log.metadata));
        } catch {
          parsedMetadata = { raw: log.metadata };
        }
      }

      const actor = log.adminId ? actorMap.get(log.adminId) : null;
      const humanLabel =
        HUMAN_ACTION_LABELS[log.action] ||
        log.action
          .toLowerCase()
          .replace(/_/g, " ")
          .replace(/\b\w/g, (c) => c.toUpperCase());

      return {
        id: log.id,
        rawAction: log.action,
        humanAction: humanLabel,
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
