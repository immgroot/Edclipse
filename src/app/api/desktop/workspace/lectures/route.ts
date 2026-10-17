import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireDesktopStaff } from "@/lib/desktop-auth";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * GET /api/desktop/workspace/lectures
 * Returns courses, sections, and lectures for curriculum asset linking.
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
    const courseId = searchParams.get("courseId") || undefined;

    const courses = await prisma.course.findMany({
      where: courseId ? { id: courseId } : {},
      select: {
        id: true,
        title: true,
        slug: true,
        description: true,
        status: true,
        sections: {
          orderBy: { sortOrder: "asc" },
          select: {
            id: true,
            title: true,
            sortOrder: true,
            status: true,
            lectures: {
              orderBy: { sortOrder: "asc" },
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
      },
      orderBy: { title: "asc" },
    });

    return NextResponse.json({
      success: true,
      courses: courses.map((c) => ({
        id: c.id,
        title: c.title,
        slug: c.slug,
        description: c.description,
        status: c.status,
        sections: c.sections.map((s) => ({
          id: s.id,
          title: s.title,
          sortOrder: s.sortOrder,
          status: s.status,
          lectures: s.lectures.map((l) => ({
            id: l.id,
            title: l.title,
            sortOrder: l.sortOrder,
            status: l.status,
            duration: l.duration,
            bunnyVideoId: l.bunnyVideoId,
            hasVideo: Boolean(l.bunnyVideoId || l.videoUrl),
            associationsCount: l.lectureAssociations.length,
            resources: l.lectureAssociations.map((la) => ({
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
      })),
    });
  } catch (error: any) {
    console.error("[Workspace Lectures GET Error]:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to retrieve lectures." },
      { status: 500 }
    );
  }
}
