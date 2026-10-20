import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireDesktopStaff } from "@/lib/desktop-auth";
import {
  formatAuditEvent,
  getAuditCategoryForAction,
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
  extractStateDiff,
} from "@/lib/audit/desktop-helpers";
import {
  DesktopAuditLogDetailResponse,
  AuditLogDetailDTO,
} from "@edclipse/contracts/audit";
import { isPlatformStaffRole } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * GET /api/desktop/admin/audit-logs/[id]
 *
 * Detailed single-event inspector returning structured metadata diffs,
 * actor and target resolution, and redacted technical details.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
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

    const { id } = await params;
    if (!id || typeof id !== "string") {
      return NextResponse.json(
        { success: false, error: "BAD_REQUEST", message: "Audit log ID is required." },
        { status: 400 }
      );
    }

    const log = await prisma.auditLog.findUnique({
      where: { id },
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
    });

    if (!log) {
      return NextResponse.json(
        {
          success: false,
          error: "NOT_FOUND",
          message: "Audit log entry not found.",
        },
        { status: 404 }
      );
    }

    let actor = null;
    if (log.adminId) {
      actor = await prisma.user.findUnique({
        where: { id: log.adminId },
        select: { id: true, name: true, email: true, role: true },
      });
    }

    const canViewTechnical = Boolean(
      isSuper ||
      (auth.capabilities && auth.capabilities["security.audit.data.technical"])
    );
    const canViewStudentPII = Boolean(
      isSuper ||
      (auth.capabilities && auth.capabilities["students.pii.view"])
    );

    let parsedMetadata = log.metadata ? redactAuditMetadata(log.metadata) : null;

    const isTargetStaff = log.user
      ? isPlatformStaffRole(log.user.role as any)
      : (parsedMetadata?.deletedUserRole
          ? isPlatformStaffRole(parsedMetadata.deletedUserRole as any)
          : false);
    const isStaffAction = /^(STAFF_|ROLE_|BRANCH_|TEAM_|DELEGATION_|BREAK_GLASS_|SENSITIVE_APPROVAL_)/.test(log.action);

    // 1. Redact Student PII from metadata before deriving any standalone fields (like userAgent)
    if (parsedMetadata && !canViewStudentPII) {
      const studentNameCandidates = !isTargetStaff && log.user?.name ? [log.user.name] : [];
      parsedMetadata = redactStudentPiiInMetadata(parsedMetadata, studentNameCandidates);
    }

    // 2. Derive rawIp and userAgent from sanitized parsedMetadata (post-student-PII-redaction)
    const rawIp =
      parsedMetadata?.ip ||
      parsedMetadata?.ipAddress ||
      parsedMetadata?.clientIp ||
      null;
    const userAgent = parsedMetadata?.userAgent ? String(parsedMetadata.userAgent) : null;

    // 3. Redact technical metadata from the nested metadata object if caller lacks technical audit permission
    if (parsedMetadata && !canViewTechnical) {
      parsedMetadata = redactTechnicalMetadata(parsedMetadata);
    }

    const severity = determineAuditSeverity(log.action);

    let targetUser = null;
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

    const ipAddress = maskIpAddress(rawIp);
    const { previousState, newState } = extractStateDiff(parsedMetadata);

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

    const detail: AuditLogDetailDTO = {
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
      previousState,
      newState,
      userAgent: canViewTechnical ? userAgent : "[TECHNICAL_METADATA_RESTRICTED]",
      rawMetadata: parsedMetadata,
    };

    const response: DesktopAuditLogDetailResponse = {
      success: true,
      log: detail,
    };

    return NextResponse.json(response);
  } catch (error: any) {
    console.error("[DESKTOP_AUDIT_LOG_DETAIL_ERROR]", error);
    return NextResponse.json(
      {
        success: false,
        error: "INTERNAL_ERROR",
        message: "Failed to retrieve audit log details from database.",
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
