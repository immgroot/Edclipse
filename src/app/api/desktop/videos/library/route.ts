import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireDesktopStaff } from "@/lib/desktop-auth";
import { listBunnyVideos, getBunnyPublicConfig } from "@/lib/bunny";
import { createAuditLog } from "@/lib/auth-server";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * GET /api/desktop/videos/library
 * Secure server-authoritative Bunny Stream library browser for Edclipse Desktop.
 * 
 * Security Guard: content.curriculum.video.browse (RBAC 4.0)
 * Protection: Device trust verification, Bearer JWT validation, rate limiting,
 * zero exposure of Bunny API keys, and course title sanitization if restricted.
 */
export async function GET(req: NextRequest) {
  try {
    // 1. Rate Limiting (Brute-force / DDoS mitigation)
    const ip = getClientIp(req);
    const rate = await rateLimit(`desktop:videos:library:${ip}`, RATE_LIMIT_CONFIGS.general);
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

    // 2. Server-Authoritative Desktop Staff Guard (content.curriculum.video.browse)
    const auth = await requireDesktopStaff(req, "content.curriculum.video.browse");
    if (!auth.authorized || !auth.user) {
      await createAuditLog({
        action: "SECURITY_UNAUTHORIZED_ACCESS",
        userId: auth.user?.id || null,
        adminId: auth.user?.id || null,
        metadata: {
          endpoint: "GET /api/desktop/videos/library",
          attemptedAction: "BROWSE_DESKTOP_BUNNY_LIBRARY",
          reason: auth.error || "Missing content.curriculum.video.browse capability",
        },
      });
      return NextResponse.json(
        { success: false, error: auth.error || "UNAUTHORIZED" },
        { status: auth.status || 401 }
      );
    }

    // 3. Parse and Clamp Query Parameters
    const { searchParams } = new URL(req.url);
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    const itemsPerPage = Math.min(
      100,
      Math.max(1, parseInt(searchParams.get("itemsPerPage") || "20", 10) || 20)
    );
    const search = searchParams.get("search") || undefined;
    const collection = searchParams.get("collection") || undefined;
    const orderBy = searchParams.get("orderBy") || undefined;
    const statusFilter = searchParams.get("status")?.toUpperCase(); // "ALL", "READY", "ASSIGNED", "UNASSIGNED", etc.

    // 4. Validate Configuration
    const publicConfig = getBunnyPublicConfig();
    if (!publicConfig.isConfigured) {
      return NextResponse.json(
        {
          success: false,
          isConfigured: false,
          error: "Bunny Stream library is not configured on this server.",
          totalItems: 0,
          currentPage: page,
          itemsPerPage,
          items: [],
        },
        { status: 200 }
      );
    }

    // 5. Fetch Video Assets from Bunny Stream
    const bunnyResult = await listBunnyVideos({
      page,
      itemsPerPage,
      search,
      collection,
      orderBy,
    });

    if (!bunnyResult.success) {
      return NextResponse.json(
        {
          success: false,
          error: bunnyResult.error || "Failed to fetch Bunny video library",
          items: [],
          totalItems: 0,
          currentPage: page,
          itemsPerPage,
        },
        { status: 502 }
      );
    }

    // 6. Cross-reference with Database Lectures to Resolve Assignments
    const videoGuids = bunnyResult.items.map((item) => item.id).filter(Boolean);

    const assignedLectures =
      videoGuids.length > 0
        ? await prisma.lecture.findMany({
            where: {
              bunnyVideoId: { in: videoGuids },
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
          })
        : [];

    // Evaluate course viewing capability to prevent metadata leakage
    const canViewCourses = Boolean(auth.capabilities?.["content.courses.view"]);

    const assignmentMap = new Map<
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
    >();

    for (const lec of assignedLectures) {
      if (!lec.bunnyVideoId) continue;
      const existing = assignmentMap.get(lec.bunnyVideoId) || [];
      existing.push({
        lectureId: lec.id,
        lectureTitle: lec.title,
        lectureStatus: lec.status,
        sectionId: lec.section.id,
        sectionTitle: lec.section.title,
        courseId: lec.section.course.id,
        courseTitle: canViewCourses ? lec.section.course.title : "[Restricted Course]",
        courseSlug: canViewCourses ? lec.section.course.slug : "restricted",
      });
      assignmentMap.set(lec.bunnyVideoId, existing);
    }

    let enrichedItems = bunnyResult.items.map((item) => {
      const assignments = assignmentMap.get(item.id) || [];
      return {
        ...item,
        assignedLectures: assignments,
        isAssigned: assignments.length > 0,
        assignedCount: assignments.length,
      };
    });

    // Optional status filtering (ASSIGNED / UNASSIGNED / Status code)
    if (statusFilter === "ASSIGNED") {
      enrichedItems = enrichedItems.filter((i) => i.isAssigned);
    } else if (statusFilter === "UNASSIGNED") {
      enrichedItems = enrichedItems.filter((i) => !i.isAssigned);
    } else if (statusFilter && statusFilter !== "ALL") {
      enrichedItems = enrichedItems.filter((i) => i.status === statusFilter);
    }

    return NextResponse.json({
      success: true,
      libraryId: publicConfig.libraryId,
      totalItems: bunnyResult.totalItems,
      currentPage: bunnyResult.currentPage,
      itemsPerPage: bunnyResult.itemsPerPage,
      items: enrichedItems,
    });
  } catch (err: any) {
    console.error("Desktop /api/desktop/videos/library error:", err);
    return NextResponse.json(
      {
        success: false,
        error: "INTERNAL_SERVER_ERROR",
        message: "An unexpected error occurred while retrieving the video library.",
      },
      { status: 500 }
    );
  }
}
