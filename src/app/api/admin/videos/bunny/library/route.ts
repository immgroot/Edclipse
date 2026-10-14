import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import { listBunnyVideos, getBunnyPublicConfig } from "@/lib/bunny";
import { createAuditLog } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  // 1. RBAC Guard: content.curriculum.video.browse
  const auth = await requireStaffCapability40("content.curriculum.video.browse");
  if (!auth.authorized) {
    await createAuditLog({
      action: "SECURITY_UNAUTHORIZED_ACCESS",
      userId: auth.user?.id || null,
      adminId: auth.user?.id || null,
      metadata: {
        endpoint: "GET /api/admin/videos/bunny/library",
        attemptedAction: "BROWSE_BUNNY_LIBRARY",
        reason: auth.error || "Missing content.curriculum.video.browse capability",
      },
    });
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  // 2. Parse query parameters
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

  // 3. Check configuration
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

  // 4. Fetch video assets from Bunny Stream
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

  // 5. Cross-reference with database lectures to resolve assignments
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
      courseTitle: lec.section.course.title,
      courseSlug: lec.section.course.slug,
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

  // Optional status filtering (ASSIGNED / UNASSIGNED)
  if (statusFilter === "ASSIGNED") {
    enrichedItems = enrichedItems.filter((i) => i.isAssigned);
  } else if (statusFilter === "UNASSIGNED") {
    enrichedItems = enrichedItems.filter((i) => !i.isAssigned);
  } else if (statusFilter && statusFilter !== "ALL") {
    enrichedItems = enrichedItems.filter((i) => i.status === statusFilter);
  }

  return NextResponse.json({
    success: true,
    isConfigured: true,
    libraryId: publicConfig.libraryId,
    totalItems: bunnyResult.totalItems,
    currentPage: bunnyResult.currentPage,
    itemsPerPage: bunnyResult.itemsPerPage,
    items: enrichedItems,
  });
}
