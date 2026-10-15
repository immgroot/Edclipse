import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireDesktopStaff } from "@/lib/desktop-auth";
import { isValidBunnyVideoId } from "@/lib/bunny";
import { createAuditLog } from "@/lib/auth-server";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * GET /api/desktop/videos/assignments?videoId=<GUID> (or ?videoIds=<GUID1,GUID2...>)
 * Audits lecture, section, and course assignments for one or more Bunny video GUIDs.
 * 
 * Security Guard: content.curriculum.video.browse (RBAC 4.0)
 * Data Protection: Enforces branch ceilings and sanitizes course titles if content.courses.view is absent.
 */
export async function GET(req: NextRequest) {
  try {
    // 1. Rate Limiting
    const ip = getClientIp(req);
    const rate = await rateLimit(`desktop:videos:assignments:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rate.success) {
      return NextResponse.json(
        {
          success: false,
          error: "TOO_MANY_REQUESTS",
          message: "Rate limit exceeded. Please wait before retrying.",
          retryAfterMs: rate.resetMs,
        },
        { status: 429 }
      );
    }

    // 2. Desktop Staff Guard (content.curriculum.video.browse)
    const auth = await requireDesktopStaff(req, "content.curriculum.video.browse");
    if (!auth.authorized || !auth.user) {
      await createAuditLog({
        action: "SECURITY_UNAUTHORIZED_ACCESS",
        userId: auth.user?.id || null,
        adminId: auth.user?.id || null,
        metadata: {
          endpoint: "GET /api/desktop/videos/assignments",
          attemptedAction: "AUDIT_DESKTOP_VIDEO_ASSIGNMENTS",
          reason: auth.error || "Missing content.curriculum.video.browse capability",
        },
      });
      return NextResponse.json(
        { success: false, error: auth.error || "UNAUTHORIZED" },
        { status: auth.status || 401 }
      );
    }

    // 3. Extract and Validate Video GUIDs
    const { searchParams } = new URL(req.url);
    const singleVideoId = searchParams.get("videoId")?.trim();
    const multiVideoIds = searchParams.get("videoIds")?.split(",").map((s) => s.trim()).filter(Boolean);

    const candidateIds = singleVideoId ? [singleVideoId] : multiVideoIds || [];
    const validGuids = candidateIds.filter((id) => isValidBunnyVideoId(id));

    if (candidateIds.length === 0 || validGuids.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: "No valid Bunny Video GUIDs provided. Expected UUID format (8-4-4-4-12 hex).",
          code: "INVALID_VIDEO_ID",
        },
        { status: 400 }
      );
    }

    // 4. Query Database Lecture Assignments
    const assignedLectures = await prisma.lecture.findMany({
      where: {
        bunnyVideoId: { in: validGuids },
      },
      select: {
        id: true,
        title: true,
        status: true,
        duration: true,
        bunnyVideoId: true,
        section: {
          select: {
            id: true,
            title: true,
            course: {
              select: {
                id: true,
                title: true,
                slug: true,
              },
            },
          },
        },
      },
    });

    const canViewCourses = Boolean(auth.capabilities?.["content.courses.view"]);

    const assignmentsByVideoId: Record<
      string,
      Array<{
        lectureId: string;
        lectureTitle: string;
        lectureStatus: string;
        sectionId: string;
        sectionTitle: string;
        courseId: string;
        courseTitle: string;
        courseSlug: string;
      }>
    > = {};

    for (const guid of validGuids) {
      assignmentsByVideoId[guid] = [];
    }

    for (const lec of assignedLectures) {
      if (!lec.bunnyVideoId) continue;
      if (!assignmentsByVideoId[lec.bunnyVideoId]) {
        assignmentsByVideoId[lec.bunnyVideoId] = [];
      }
      assignmentsByVideoId[lec.bunnyVideoId].push({
        lectureId: lec.id,
        lectureTitle: lec.title,
        lectureStatus: lec.status,
        sectionId: lec.section.id,
        sectionTitle: lec.section.title,
        courseId: lec.section.course.id,
        courseTitle: canViewCourses ? lec.section.course.title : "[Restricted Course]",
        courseSlug: canViewCourses ? lec.section.course.slug : "restricted",
      });
    }

    return NextResponse.json({
      success: true,
      assignments: assignmentsByVideoId,
      totalAssignedLectures: assignedLectures.length,
      queriedVideoCount: validGuids.length,
    });
  } catch (err: any) {
    console.error("Desktop /api/desktop/videos/assignments error:", err);
    return NextResponse.json(
      {
        success: false,
        error: "INTERNAL_SERVER_ERROR",
        message: "An unexpected error occurred while auditing video assignments.",
      },
      { status: 500 }
    );
  }
}
