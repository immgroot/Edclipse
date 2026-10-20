import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireDesktopStaff } from "@/lib/desktop-auth";
import {
  AuditCategory,
  formatAuditEvent,
  getAuditCategoryForAction,
  getActionsForCategory,
  CATEGORY_PREFIX_MAP,
  CATEGORY_EXCLUDED_ACTIONS_MAP,
  CATEGORY_EXCLUDED_PREFIXES_MAP,
  getNonSystemCategoryRules,
  redactAuditMetadata,
  redactTechnicalMetadata,
} from "@/lib/audit/formatter";
import {
  maskIpAddress,
  maskStudentEmail,
  maskStudentName,
  redactStudentPiiInMetadata,
  determineAuditSeverity,
  extractTargetResource,
  buildSeverityFilterWhere,
} from "@/lib/audit/desktop-helpers";
import {
  DesktopAuditLogsResponse,
  AuditLogItemDTO,
} from "@edclipse/contracts/audit";
import { isPlatformStaffRole, STAFF_ROLE_SET } from "@/lib/types";

export const dynamic = "force-dynamic";

// Category alias map normalizing client terms
const CATEGORY_ALIAS_MAP: Record<string, AuditCategory> = {
  AUTH: "SECURITY",
  RBAC: "STAFF",
  COMMERCE: "BILLING",
};

/**
 * GET /api/desktop/admin/audit-logs
 *
 * Native Desktop Security Audit Log Explorer endpoint.
 * Provides bounded pagination, rich multi-attribute forensic filtering,
 * strict field-level redaction, and fail-closed error semantics.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireDesktopStaff(req);
    if (!auth.authorized || !auth.user) {
      return NextResponse.json(
        {
          success: false,
          error: auth.error || "UNAUTHORIZED",
          message: "Desktop staff authorization required.",
        },
        { status: auth.status || 401 }
      );
    }

    const isSuper =
      auth.user.role === "SUPER_ADMIN" ||
      auth.user.role === "FOUNDER" ||
      auth.user.superAdminClaimedAt != null;

    const hasViewPerm = Boolean(
      isSuper ||
      (auth.capabilities &&
        (auth.capabilities["security.audit.view"] ||
          auth.capabilities["view_audit_logs"]))
    );

    if (!hasViewPerm) {
      return NextResponse.json(
        {
          success: false,
          error: "INSUFFICIENT_CAPABILITY",
          requiredCapability: "security.audit.view",
          message: "Staff member lacks permission to view security audit logs.",
        },
        { status: 403 }
      );
    }

    const canViewTechnical = Boolean(
      isSuper ||
      (auth.capabilities && auth.capabilities["security.audit.data.technical"])
    );
    const canViewStudentPII = Boolean(
      isSuper ||
      (auth.capabilities && auth.capabilities["students.pii.view"])
    );

    const url = req.nextUrl;
    const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get("limit") || "50", 10) || 50));
    
    let rawCategory = (url.searchParams.get("category") || "ALL").toUpperCase();
    if (CATEGORY_ALIAS_MAP[rawCategory]) {
      rawCategory = CATEGORY_ALIAS_MAP[rawCategory];
    }
    const categoryParam = rawCategory as AuditCategory;

    const actionFilter = url.searchParams.get("action")?.trim() || undefined;
    const actorIdFilter = url.searchParams.get("actorId")?.trim() || undefined;
    const targetIdFilter = url.searchParams.get("targetId")?.trim() || undefined;
    const startDate = url.searchParams.get("startDate")?.trim() || undefined;
    const endDate = url.searchParams.get("endDate")?.trim() || undefined;
    const search = url.searchParams.get("search")?.trim() || "";
    const severityFilter = (url.searchParams.get("severity") || "ALL").toUpperCase();

    const andConditions: any[] = [];

    // Category filter
    if (categoryParam && categoryParam !== "ALL") {
      const explicitActions = getActionsForCategory(categoryParam);
      const prefixes = CATEGORY_PREFIX_MAP[categoryParam] || [];
      const excludedActions = CATEGORY_EXCLUDED_ACTIONS_MAP[categoryParam] || [];
      const excludedPrefixes = CATEGORY_EXCLUDED_PREFIXES_MAP[categoryParam] || [];
      const categoryConditions: any[] = [];

      if (explicitActions.length > 0) {
        categoryConditions.push({ action: { in: explicitActions } });
      }
      for (const prefix of prefixes) {
        const conds: any[] = [{ action: { startsWith: prefix } }];
        if (excludedActions.length > 0) {
          conds.push({ action: { notIn: excludedActions } });
        }
        if (excludedPrefixes.length > 0) {
          for (const ep of excludedPrefixes) {
            conds.push({ NOT: { action: { startsWith: ep } } });
          }
        }
        if (conds.length > 1) {
          categoryConditions.push({ AND: conds });
        } else {
          categoryConditions.push(conds[0]);
        }
      }

      // Parity with getAuditCategoryForAction fallback:
      // In getAuditCategoryForAction, any unmapped action that does not match other categories
      // falls back to "SYSTEM". Ensure querying category=SYSTEM includes unmapped fallback actions.
      if (categoryParam === "SYSTEM") {
        const { nonSystemExplicitActions, nonSystemPrefixes } = getNonSystemCategoryRules();
        categoryConditions.push({
          AND: [
            { action: { notIn: nonSystemExplicitActions } },
            {
              NOT: nonSystemPrefixes.map((prefix) => ({
                action: { startsWith: prefix },
              })),
            },
          ],
        });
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

    // Target resource / user filter:
    // Uses canonical structured columns (userId, courseId) and allowlisted metadata keys.
    // Unrestricted raw metadata substring matching is strictly removed to eliminate IP and secret oracles.
    if (targetIdFilter) {
      const sanitizedTarget = targetIdFilter.replace(/["\\]/g, "");
      const targetConditions: any[] = [
        { userId: targetIdFilter },
        { courseId: targetIdFilter },
      ];

      if (sanitizedTarget) {
        // Non-sensitive structured target keys in metadata
        const NON_SENSITIVE_TARGET_KEYS = [
          "deviceId",
          "targetResourceId",
          "ticketId",
          "orderNumber",
          "orderId",
          "refundId",
        ];
        for (const k of NON_SENSITIVE_TARGET_KEYS) {
          targetConditions.push({ metadata: { contains: `"${k}":"${sanitizedTarget}"` } });
        }

        // Student-specific target keys in metadata (only if caller holds students.pii.view)
        if (canViewStudentPII) {
          const STUDENT_TARGET_KEYS = [
            "deletedUserEmail",
            "deletedUserId",
            "studentEmail",
            "targetUserEmail",
          ];
          for (const k of STUDENT_TARGET_KEYS) {
            targetConditions.push({ metadata: { contains: `"${k}":"${sanitizedTarget}"` } });
          }
        }
      }

      andConditions.push({ OR: targetConditions });
    }

    // Date range filter: validate date strings and prevent reversed ranges (HTTP 400 on error)
    if (startDate || endDate) {
      let parsedStart: Date | undefined;
      let parsedEnd: Date | undefined;

      if (startDate) {
        parsedStart = new Date(startDate);
        if (Number.isNaN(parsedStart.getTime())) {
          return NextResponse.json(
            {
              success: false,
              error: "BAD_REQUEST",
              message: "Invalid startDate format. Expected ISO-8601 string (e.g. YYYY-MM-DD or YYYY-MM-DDTHH:mm:ssZ).",
            },
            { status: 400 }
          );
        }
      }

      if (endDate) {
        parsedEnd = new Date(endDate);
        if (Number.isNaN(parsedEnd.getTime())) {
          return NextResponse.json(
            {
              success: false,
              error: "BAD_REQUEST",
              message: "Invalid endDate format. Expected ISO-8601 string (e.g. YYYY-MM-DD or YYYY-MM-DDTHH:mm:ssZ).",
            },
            { status: 400 }
          );
        }
        if (!endDate.includes("T")) {
          parsedEnd.setUTCHours(23, 59, 59, 999);
        }
      }

      if (parsedStart && parsedEnd && parsedStart > parsedEnd) {
        return NextResponse.json(
          {
            success: false,
            error: "BAD_REQUEST",
            message: "Invalid date range: startDate cannot be after endDate.",
          },
          { status: 400 }
        );
      }

      const dateFilter: any = {};
      if (parsedStart) {
        dateFilter.gte = parsedStart;
      }
      if (parsedEnd) {
        dateFilter.lte = parsedEnd;
      }
      andConditions.push({ createdAt: dateFilter });
    }

    // Search filter: allowlisted field matching
    // Raw metadata substring contains search is completely removed to prevent secret and IP search oracles.
    if (search) {
      const sanitizedSearch = search.replace(/["\\]/g, "");
      const searchOrConditions: any[] = [
        { action: { contains: search, mode: "insensitive" } },
      ];

      // Safe non-sensitive metadata entity fields
      // NOTE: Free-text fields ticketTitle and deviceLabel are strictly excluded to prevent
      // student PII / secret side-channel probing oracles.
      if (sanitizedSearch) {
        const SAFE_METADATA_SEARCH_KEYS = [
          "courseTitle",
          "courseName",
          "orderNumber",
          "planName",
          "tierName",
          "roleName",
        ];
        for (const k of SAFE_METADATA_SEARCH_KEYS) {
          searchOrConditions.push({
            metadata: { contains: `"${k}":"${sanitizedSearch}`, mode: "insensitive" },
          });
        }
      }

      if (canViewStudentPII) {
        searchOrConditions.push(
          { user: { name: { contains: search, mode: "insensitive" } } },
          { user: { email: { contains: search, mode: "insensitive" } } }
        );

        if (sanitizedSearch) {
          const STUDENT_METADATA_SEARCH_KEYS = [
            "deletedUserName",
            "deletedUserEmail",
            "studentFullName",
            "customerName",
            "customerEmail",
          ];
          for (const k of STUDENT_METADATA_SEARCH_KEYS) {
            searchOrConditions.push({
              metadata: { contains: `"${k}":"${sanitizedSearch}`, mode: "insensitive" },
            });
          }
        }
      } else {
        // Without students.pii.view, restrict user relation search strictly to staff accounts
        searchOrConditions.push({
          user: {
            role: { in: Array.from(STAFF_ROLE_SET) },
            OR: [
              { name: { contains: search, mode: "insensitive" } },
              { email: { contains: search, mode: "insensitive" } },
            ],
          },
        });
      }

      andConditions.push({ OR: searchOrConditions });
    }

    // Severity filter (evaluated at database query level before count and pagination)
    if (severityFilter && severityFilter !== "ALL") {
      const severityWhere = buildSeverityFilterWhere(severityFilter as any);
      if (severityWhere && Object.keys(severityWhere).length > 0) {
        andConditions.push(severityWhere);
      }
    }

    const where = andConditions.length > 0 ? { AND: andConditions } : {};

    const [total, auditLogs, actionCounts, staffActors] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        take: limit,
        skip: (page - 1) * limit,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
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
          OR: [
            { superAdminClaimedAt: { not: null } },
            { staffRoleId: { not: null } },
            {
              role: {
                in: [
                  "SUPPORT",
                  "MODERATOR",
                  "HEAD_MODERATOR",
                  "ADMINISTRATOR",
                  "HEAD_ADMINISTRATOR",
                  "CO_FOUNDER",
                  "FOUNDER",
                  "SUPER_ADMIN",
                  "ADMIN",
                ],
              },
            },
          ],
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

    const actors =
      actorIds.length > 0
        ? await prisma.user.findMany({
            where: { id: { in: actorIds } },
            select: { id: true, name: true, email: true, role: true },
          })
        : [];

    const actorMap = new Map(actors.map((a) => [a.id, a]));

    let items: AuditLogItemDTO[] = auditLogs.map((log) => {
      let parsedMetadata = log.metadata ? redactAuditMetadata(log.metadata) : null;

      // Capture rawIp before technical metadata redaction, matching [id]/route.ts parity
      const rawIp =
        parsedMetadata?.ip ||
        parsedMetadata?.ipAddress ||
        parsedMetadata?.clientIp ||
        null;
      const ipAddress = maskIpAddress(rawIp);

      if (parsedMetadata && !canViewTechnical) {
        parsedMetadata = redactTechnicalMetadata(parsedMetadata);
      }

      const actor = log.adminId ? actorMap.get(log.adminId) : null;
      const severity = determineAuditSeverity(log.action);

      // Target user with privacy redaction for student records
      let targetUser = null;
      const isTargetStaff = log.user
        ? isPlatformStaffRole(log.user.role as any)
        : (parsedMetadata?.deletedUserRole
            ? isPlatformStaffRole(parsedMetadata.deletedUserRole as any)
            : false);
      const isStaffAction = /^(STAFF_|ROLE_|BRANCH_|TEAM_|DELEGATION_|BREAK_GLASS_|SENSITIVE_APPROVAL_)/.test(log.action);

      if (parsedMetadata && !canViewStudentPII) {
        const studentNameCandidates = !isTargetStaff && log.user?.name ? [log.user.name] : [];
        parsedMetadata = redactStudentPiiInMetadata(parsedMetadata, studentNameCandidates);
      }

      if (log.user) {
        const email =
          isTargetStaff || canViewStudentPII
            ? log.user.email
            : maskStudentEmail(log.user.email);

        const name =
          isTargetStaff || canViewStudentPII
            ? (log.user.name || "User")
            : maskStudentName(log.user.name);

        targetUser = {
          id: log.user.id,
          name,
          email,
          role: log.user.role,
          pricingRegion: log.user.pricingRegion,
        };
      }

      const targetResource = extractTargetResource({
        courseId: log.courseId,
        userId: log.userId,
        user: targetUser,
        metadata: parsedMetadata,
      });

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
        user: targetUser ? { ...targetUser } : null,
      });

      const category = getAuditCategoryForAction(log.action);

      return {
        id: log.id,
        action: log.action,
        humanAction: formatted.title,
        category,
        description: formatted.description,
        severity,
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
        targetResource,
        targetUser,
        ipAddress,
        device: parsedMetadata?.deviceId
          ? {
              id: String(parsedMetadata.deviceId),
              name: String(parsedMetadata.deviceLabel || "Desktop Workstation"),
              platform: String(parsedMetadata.osVersion || "Windows"),
            }
          : null,
        timestamp: log.createdAt.toISOString(),
        metadataSummary: parsedMetadata,
        metadata: parsedMetadata,
      };
    });

    const response: DesktopAuditLogsResponse = {
      success: true,
      items,
      categoryCounts,
      actors: staffActors.map((sa) => ({
        id: sa.id,
        name: sa.name,
        email: sa.email,
        role: sa.role,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };

    return NextResponse.json(response);
  } catch (error: any) {
    console.error("[DESKTOP_AUDIT_LOG_ERROR]", error);
    return NextResponse.json(
      {
        success: false,
        error: "INTERNAL_ERROR",
        message: "Failed to query audit logs from database.",
      },
      { status: 500 }
    );
  }
}

// Strictly read-only invariant: mutations return 405 Method Not Allowed
export async function POST() {
  return NextResponse.json(
    {
      success: false,
      error: "METHOD_NOT_ALLOWED",
      message: "Phase 2.7 is strictly read-only. Audit mutations are forbidden.",
    },
    { status: 405 }
  );
}

export async function PUT() {
  return NextResponse.json(
    {
      success: false,
      error: "METHOD_NOT_ALLOWED",
      message: "Phase 2.7 is strictly read-only. Audit mutations are forbidden.",
    },
    { status: 405 }
  );
}

export async function PATCH() {
  return NextResponse.json(
    {
      success: false,
      error: "METHOD_NOT_ALLOWED",
      message: "Phase 2.7 is strictly read-only. Audit mutations are forbidden.",
    },
    { status: 405 }
  );
}

export async function DELETE() {
  return NextResponse.json(
    {
      success: false,
      error: "METHOD_NOT_ALLOWED",
      message: "Phase 2.7 is strictly read-only. Audit mutations are forbidden.",
    },
    { status: 405 }
  );
}
