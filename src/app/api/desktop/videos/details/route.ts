import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireDesktopStaff } from "@/lib/desktop-auth";
import { isBunnyConfigured, getBunnyVideoStatus, isValidBunnyVideoId } from "@/lib/bunny";
import { createAuditLog } from "@/lib/auth-server";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * GET /api/desktop/videos/details?videoId=<GUID>
 * Retrieves comprehensive video metadata and all lecture linkages for a single Bunny GUID.
 * 
 * Security Guard: content.curriculum.video.browse (RBAC 4.0)
 * Data Protection: Sanitizes course titles if staff lacks content.courses.view capability.
 */
export async function GET(req: NextRequest) {
  try {
    // 1. Rate Limiting
    const ip = getClientIp(req);
    const rate = await rateLimit(`desktop:videos:details:${ip}`, RATE_LIMIT_CONFIGS.general);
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
          endpoint: "GET /api/desktop/videos/details",
          attemptedAction: "GET_DESKTOP_VIDEO_DETAILS",
          reason: auth.error || "Missing content.curriculum.video.browse capability",
        },
      });
      return NextResponse.json(
        { success: false, error: auth.error || "UNAUTHORIZED" },
        { status: auth.status || 401 }
      );
    }

    // 3. Extract and Validate Video ID
    const { searchParams } = new URL(req.url);
    const videoId = searchParams.get("videoId")?.trim();

    if (!videoId || !isValidBunnyVideoId(videoId)) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid or missing Bunny Video GUID format (expected UUID 8-4-4-4-12 hex).",
          code: "INVALID_VIDEO_ID",
        },
        { status: 400 }
      );
    }

    // 4. Configuration Check
    if (!isBunnyConfigured()) {
      return NextResponse.json(
        {
          success: false,
          error: "Bunny Stream is not configured on this server.",
          code: "BUNNY_NOT_CONFIGURED",
          isConfigured: false,
        },
        { status: 400 }
      );
    }

    // 5. Query Bunny Stream Status & Metadata
    const bunnyResult = await getBunnyVideoStatus(videoId);
    if (!bunnyResult.success && bunnyResult.httpStatus === 404) {
      return NextResponse.json(
        {
          success: false,
          error: "Video not found in Bunny Stream library.",
          code: "VIDEO_NOT_FOUND",
        },
        { status: 404 }
      );
    }

    // 6. Cross-reference Database Lectures
    const assignedLectures = await prisma.lecture.findMany({
      where: {
        bunnyVideoId: videoId,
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

    const assignments = assignedLectures.map((lec) => ({
      lectureId: lec.id,
      lectureTitle: lec.title,
      lectureStatus: lec.status,
      sectionId: lec.section.id,
      sectionTitle: lec.section.title,
      courseId: lec.section.course.id,
      courseTitle: canViewCourses ? lec.section.course.title : "[Restricted Course]",
      courseSlug: canViewCourses ? lec.section.course.slug : "restricted",
    }));

    return NextResponse.json({
      success: true,
      video: {
        id: bunnyResult.videoId || videoId,
        libraryId: bunnyResult.libraryId,
        title: bunnyResult.title || "",
        status: bunnyResult.status,
        rawStatusCode: bunnyResult.rawStatusCode,
        storageSize: bunnyResult.storageSize || 0,
        duration: bunnyResult.duration || 0,
        views: bunnyResult.views || 0,
        assignedLectures: assignments,
        isAssigned: assignments.length > 0,
        assignedCount: assignments.length,
      },
    });
  } catch (err: any) {
    console.error("Desktop /api/desktop/videos/details error:", err);
    return NextResponse.json(
      {
        success: false,
        error: "INTERNAL_SERVER_ERROR",
        message: "An unexpected error occurred while retrieving video details.",
      },
      { status: 500 }
    );
  }
}
