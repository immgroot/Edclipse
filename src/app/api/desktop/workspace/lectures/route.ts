import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireDesktopStaff } from "@/lib/desktop-auth";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const COURSE_CURRICULUM_SELECT = {
  id: true,
  title: true,
  slug: true,
  description: true,
  status: true,
  sections: {
    orderBy: { sortOrder: "asc" as const },
    select: {
      id: true,
      title: true,
      sortOrder: true,
      status: true,
      lectures: {
        orderBy: { sortOrder: "asc" as const },
        select: {
          id: true,
          title: true,
          sortOrder: true,
          status: true,
          duration: true,
          bunnyVideoId: true,
          videoUrl: true,
          lectureAssociations: {
            select: {
              id: true,
              assetId: true,
              role: true,
              asset: {
                select: {
                  id: true,
                  title: true,
                  type: true,
                  provider: true,
                  providerRef: true,
                  fileSize: true,
                },
              },
            },
          },
        },
      },
    },
  },
};

function formatCourseCurriculum(c: any) {
  return {
    id: c.id,
    title: c.title,
    slug: c.slug,
    description: c.description,
    status: c.status,
    sections: (c.sections || []).map((s: any) => ({
      id: s.id,
      title: s.title,
      sortOrder: s.sortOrder,
      status: s.status,
      lectures: (s.lectures || []).map((l: any) => ({
        id: l.id,
        title: l.title,
        sortOrder: l.sortOrder,
        status: l.status,
        duration: l.duration,
        bunnyVideoId: l.bunnyVideoId,
        hasVideo: Boolean(l.bunnyVideoId || l.videoUrl),
        associationsCount: l.lectureAssociations?.length || 0,
        resources: (l.lectureAssociations || []).map((la: any) => ({
          id: la.asset?.id || la.assetId,
          associationId: la.id,
          title: la.asset?.title || "Resource",
          fileName: la.asset?.title || "",
          type: la.asset?.type || "FILE",
          role: la.role,
          fileSize: la.asset?.fileSize ? Number(la.asset.fileSize) : 0,
          provider: la.asset?.provider || "BUNNY_STORAGE",
          providerRef: la.asset?.providerRef || "",
        })),
      })),
    })),
  };
}

/**
 * GET /api/desktop/workspace/lectures
 * Returns courses, sections, and lectures for curriculum asset linking.
 * Supports course-scoping (?courseId=...) and bounded pagination (?page=1&limit=50&search=...).
 */
export async function GET(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = await rateLimit(`desktop:workspace:lectures:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rate.success) {
      return NextResponse.json({ success: false, error: "TOO_MANY_REQUESTS" }, { status: 429 });
    }

    const auth = await requireDesktopStaff(req, "content.curriculum.view");
    if (!auth.authorized || !auth.user) {
      return NextResponse.json({ success: false, error: auth.error || "UNAUTHORIZED" }, { status: auth.status || 401 });
    }

    const { searchParams } = new URL(req.url);
    const courseId = searchParams.get("courseId")?.trim() || undefined;
    const search = searchParams.get("search")?.trim() || undefined;

    // Fast-path: Single course scoped lookup by unique ID
    if (courseId) {
      const course = await prisma.course.findUnique({
        where: { id: courseId },
        select: COURSE_CURRICULUM_SELECT,
      });

      const courses = course ? [course] : [];
      return NextResponse.json({
        success: true,
        courses: courses.map(formatCourseCurriculum),
        pagination: {
          page: 1,
          limit: 1,
          totalCourses: courses.length,
          totalPages: courses.length > 0 ? 1 : 0,
          hasNextPage: false,
          hasPrevPage: false,
        },
      });
    }

    // Bounded multi-course pagination (default limit 50, max 100)
    const pageParam = parseInt(searchParams.get("page") || "1", 10);
    const page = isNaN(pageParam) || pageParam < 1 ? 1 : pageParam;

    const limitParam = parseInt(searchParams.get("limit") || "50", 10);
    const limit = isNaN(limitParam) || limitParam < 1 ? 50 : Math.min(limitParam, 100);

    const where: any = {};
    if (search) {
      where.OR = [
        { title: { contains: search, mode: "insensitive" } },
        { slug: { contains: search, mode: "insensitive" } },
      ];
    }

    const [totalCourses, courses] = await Promise.all([
      prisma.course.count({ where }),
      prisma.course.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        select: COURSE_CURRICULUM_SELECT,
        orderBy: [{ title: "asc" }, { id: "asc" }],
      }),
    ]);

    const totalPages = Math.ceil(totalCourses / limit);

    return NextResponse.json({
      success: true,
      courses: courses.map(formatCourseCurriculum),
      pagination: {
        page,
        limit,
        totalCourses,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
    });
  } catch (error: any) {
    console.error("[Workspace Lectures GET Error]:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to retrieve lectures." },
      { status: 500 }
    );
  }
}
