import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireDesktopStaff } from "@/lib/desktop-auth";
import { createAuditLog } from "@/lib/auth-server";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * GET /api/desktop/curriculum
 * Returns full course curriculum tree with sections, lectures, video linkages, and resources.
 *
 * Security: content.curriculum.view (RBAC 4.0)
 */
export async function GET(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = await rateLimit(`desktop:curriculum:get:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rate.success) {
      return NextResponse.json({ success: false, error: "TOO_MANY_REQUESTS" }, { status: 429 });
    }

    const auth = await requireDesktopStaff(req, "content.curriculum.view");
    if (!auth.authorized || !auth.user) {
      return NextResponse.json({ success: false, error: auth.error || "UNAUTHORIZED" }, { status: auth.status || 401 });
    }

    const { searchParams } = new URL(req.url);
    const courseId = searchParams.get("courseId");

    if (!courseId) {
      // Return all courses summary
      const allCourses = await prisma.course.findMany({
        select: {
          id: true,
          title: true,
          slug: true,
          description: true,
          status: true,
          updatedAt: true,
          sections: {
            orderBy: { sortOrder: "asc" },
            select: {
              id: true,
              title: true,
              sortOrder: true,
              lectures: {
                orderBy: { sortOrder: "asc" },
                select: {
                  id: true,
                  title: true,
                  sortOrder: true,
                  bunnyVideoId: true,
                  duration: true,
                },
              },
            },
          },
        },
        orderBy: { updatedAt: "desc" },
      });

      return NextResponse.json({
        success: true,
        courses: allCourses.map((c) => ({
          id: c.id,
          title: c.title,
          slug: c.slug,
          description: c.description,
          status: c.status,
          sectionsCount: c.sections.length,
          lecturesCount: c.sections.reduce((acc, s) => acc + s.lectures.length, 0),
          videosLinkedCount: c.sections.reduce(
            (acc, s) => acc + s.lectures.filter((l) => Boolean(l.bunnyVideoId)).length,
            0
          ),
          sections: c.sections.map((s) => ({
            id: s.id,
            title: s.title,
            sortOrder: s.sortOrder,
            lectures: s.lectures.map((l) => ({
              id: l.id,
              title: l.title,
              sortOrder: l.sortOrder,
              bunnyVideoId: l.bunnyVideoId,
              hasVideo: Boolean(l.bunnyVideoId),
              duration: l.duration,
              associationsCount: 0,
            })),
          })),
        })),
      });
    }

    // Specific course detailed fetch
    const course = await prisma.course.findUnique({
      where: { id: courseId },
      include: {
        sections: {
          orderBy: { sortOrder: "asc" },
          include: {
            lectures: {
              orderBy: { sortOrder: "asc" },
              include: {
                lectureAssociations: {
                  include: {
                    asset: true,
                  },
                },
              },
            },
          },
        },
        courseAssociations: {
          include: {
            asset: true,
          },
        },
      },
    });

    if (!course) {
      return NextResponse.json({ success: false, error: "Course not found" }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      course: {
        id: course.id,
        title: course.title,
        slug: course.slug,
        description: course.description,
        status: course.status,
        updatedAt: course.updatedAt,
        sections: course.sections.map((s) => ({
          id: s.id,
          title: s.title,
          sortOrder: s.sortOrder,
          status: s.status,
          lectures: s.lectures.map((l) => ({
            id: l.id,
            title: l.title,
            sortOrder: l.sortOrder,
            bunnyVideoId: l.bunnyVideoId,
            videoUrl: l.videoUrl,
            duration: l.duration,
            status: l.status,
            resources: l.lectureAssociations.map((la) => ({
              id: la.asset.id,
              associationId: la.id,
              title: la.asset.title,
              type: la.asset.type,
              provider: la.asset.provider,
              providerRef: la.asset.providerRef,
              fileName: la.asset.fileName,
              fileSize: Number(la.asset.fileSize),
              role: la.role,
            })),
          })),
        })),
        resources: course.courseAssociations.map((ca) => ({
          id: ca.asset.id,
          associationId: ca.id,
          title: ca.asset.title,
          type: ca.asset.type,
          provider: ca.asset.provider,
          providerRef: ca.asset.providerRef,
          fileName: ca.asset.fileName,
          fileSize: Number(ca.asset.fileSize),
          role: ca.role,
        })),
      },
    });
  } catch (error: any) {
    console.error("[Curriculum GET Error]:", error);
    return NextResponse.json({ success: false, error: error.message || "Failed to retrieve curriculum." }, { status: 500 });
  }
}

/**
 * POST /api/desktop/curriculum
 * Server-authoritative curriculum editing actions (Phase D3.6)
 *
 * Supported Actions:
 * - RENAME_COURSE: updates course title & description
 * - SET_COURSE_STATUS: updates course status (DRAFT / PUBLISHED)
 * - CREATE_SECTION: creates a new section
 * - RENAME_SECTION: renames an existing section
 * - DELETE_SECTION: deletes a section
 * - REORDER_SECTIONS: persists updated section order
 * - CREATE_LECTURE: creates a new lecture
 * - RENAME_LECTURE: renames an existing lecture
 * - DELETE_LECTURE: deletes a lecture
 * - MOVE_LECTURE: moves a lecture to a different section
 * - REORDER_LECTURES: persists updated lecture order within a section
 * - LINK_VIDEO: attaches or updates Bunny Stream video GUID on lecture
 * - UNLINK_VIDEO: removes Bunny Stream video GUID from lecture (preserves physical Bunny asset)
 * - MOVE_RESOURCE: reassigns a resource between lectures/sections
 */
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = await rateLimit(`desktop:curriculum:mutation:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rate.success) {
      return NextResponse.json({ success: false, error: "TOO_MANY_REQUESTS" }, { status: 429 });
    }

    const body = await req.json().catch(() => ({}));
    const { action } = body;

    // Canonical RBAC 4.0 capability mapping per curriculum mutation
    let requiredCapability = "";
    switch (action) {
      case "RENAME_COURSE":
        requiredCapability = "content.courses.edit_metadata";
        break;
      case "SET_COURSE_STATUS":
        if (body.status === "PUBLISHED") {
          requiredCapability = "content.courses.publish";
        } else {
          requiredCapability = "content.courses.edit_metadata";
        }
        break;
      case "CREATE_SECTION":
        requiredCapability = "content.curriculum.sections.create";
        break;
      case "RENAME_SECTION":
        requiredCapability = "content.curriculum.sections.edit";
        break;
      case "DELETE_SECTION":
        requiredCapability = "content.curriculum.sections.delete";
        break;
      case "REORDER_SECTIONS":
        requiredCapability = "content.curriculum.sections.reorder";
        break;
      case "CREATE_LECTURE":
        requiredCapability = "content.curriculum.lectures.create";
        break;
      case "RENAME_LECTURE":
        requiredCapability = "content.curriculum.lectures.edit";
        break;
      case "DELETE_LECTURE":
        requiredCapability = "content.curriculum.lectures.delete";
        break;
      case "MOVE_LECTURE":
        requiredCapability = "content.curriculum.lectures.move";
        break;
      case "REORDER_LECTURES":
        requiredCapability = "content.curriculum.lectures.reorder";
        break;
      case "LINK_VIDEO":
      case "UNLINK_VIDEO":
        requiredCapability = "content.curriculum.video.link";
        break;
      case "MOVE_RESOURCE":
        requiredCapability = "content.curriculum.attachments.upload";
        break;
      default:
        return NextResponse.json({ success: false, error: `Unknown action: ${action}` }, { status: 400 });
    }

    const auth = await requireDesktopStaff(req, requiredCapability);
    if (!auth.authorized || !auth.user) {
      return NextResponse.json({ success: false, error: auth.error || "UNAUTHORIZED" }, { status: auth.status || 401 });
    }

    switch (action) {
      // 1. RENAME COURSE / METADATA
      case "RENAME_COURSE": {
        const { courseId, title, description } = body;
        if (!courseId || !title?.trim()) {
          return NextResponse.json({ success: false, error: "courseId and title are required." }, { status: 400 });
        }
        const updated = await prisma.course.update({
          where: { id: courseId },
          data: {
            title: title.trim(),
            description: typeof description === "string" ? description.trim() : undefined,
          },
        });
        await createAuditLog({
          action: "STAFF_DESKTOP_COURSE_RENAMED",
          userId: auth.user.id,
          adminId: auth.user.id,
          metadata: { courseId, title: updated.title },
        });
        return NextResponse.json({ success: true, course: updated });
      }

      // 2. SET COURSE STATUS
      case "SET_COURSE_STATUS": {
        const { courseId, status } = body;
        if (!courseId || !["DRAFT", "PUBLISHED"].includes(status)) {
          return NextResponse.json({ success: false, error: "Invalid course status." }, { status: 400 });
        }
        const existing = await prisma.course.findUnique({
          where: { id: courseId },
          select: { id: true, status: true, title: true },
        });
        if (!existing) {
          return NextResponse.json({ success: false, error: "Course not found." }, { status: 404 });
        }
        const updated = await prisma.course.update({
          where: { id: courseId },
          data: { status },
        });
        await createAuditLog({
          action: "STAFF_DESKTOP_COURSE_STATUS_CHANGED",
          userId: auth.user.id,
          adminId: auth.user.id,
          metadata: {
            courseId,
            courseTitle: existing.title,
            previousStatus: existing.status,
            status,
            requiredCapability,
            grantedViaSuperuser: auth.capabilities?.founder || false,
          },
        });
        return NextResponse.json({ success: true, course: updated });
      }

      // 3. CREATE SECTION
      case "CREATE_SECTION": {
        const { courseId, title, sortOrder } = body;
        if (!courseId || !title?.trim()) {
          return NextResponse.json({ success: false, error: "courseId and title are required." }, { status: 400 });
        }
        const maxSort = await prisma.section.aggregate({
          where: { courseId },
          _max: { sortOrder: true },
        });
        const nextOrder = typeof sortOrder === "number" ? sortOrder : (maxSort._max.sortOrder || 0) + 1;

        const section = await prisma.section.create({
          data: {
            courseId,
            title: title.trim(),
            sortOrder: nextOrder,
            status: "DRAFT",
          },
        });
        return NextResponse.json({ success: true, section });
      }

      // 4. RENAME SECTION
      case "RENAME_SECTION": {
        const { sectionId, title } = body;
        if (!sectionId || !title?.trim()) {
          return NextResponse.json({ success: false, error: "sectionId and title are required." }, { status: 400 });
        }
        const section = await prisma.section.update({
          where: { id: sectionId },
          data: { title: title.trim() },
        });
        return NextResponse.json({ success: true, section });
      }

      // 5. DELETE SECTION
      case "DELETE_SECTION": {
        const { sectionId } = body;
        if (!sectionId) {
          return NextResponse.json({ success: false, error: "sectionId is required." }, { status: 400 });
        }
        await prisma.section.delete({
          where: { id: sectionId },
        });
        await createAuditLog({
          action: "STAFF_DESKTOP_SECTION_DELETED",
          userId: auth.user.id,
          adminId: auth.user.id,
          metadata: { sectionId },
        });
        return NextResponse.json({ success: true, deletedSectionId: sectionId });
      }

      // 6. REORDER SECTIONS
      case "REORDER_SECTIONS": {
        const { sectionIds } = body;
        if (!Array.isArray(sectionIds) || sectionIds.length === 0) {
          return NextResponse.json({ success: false, error: "sectionIds array is required." }, { status: 400 });
        }
        await prisma.$transaction(
          sectionIds.map((id: string, idx: number) =>
            prisma.section.update({
              where: { id },
              data: { sortOrder: idx + 1 },
            })
          )
        );
        return NextResponse.json({ success: true, reorderedCount: sectionIds.length });
      }

      // 7. CREATE LECTURE
      case "CREATE_LECTURE": {
        const { sectionId, title, sortOrder, bunnyVideoId, duration } = body;
        if (!sectionId || !title?.trim()) {
          return NextResponse.json({ success: false, error: "sectionId and title are required." }, { status: 400 });
        }
        const maxSort = await prisma.lecture.aggregate({
          where: { sectionId },
          _max: { sortOrder: true },
        });
        const nextOrder = typeof sortOrder === "number" ? sortOrder : (maxSort._max.sortOrder || 0) + 1;
        const bId = bunnyVideoId?.trim() || null;
        const dur = typeof duration === "number" ? Math.round(duration) : 0;
        const libraryId = process.env.BUNNY_STREAM_LIBRARY_ID || "763761";

        const lecture = await prisma.lecture.create({
          data: {
            sectionId,
            title: title.trim(),
            sortOrder: nextOrder,
            bunnyVideoId: bId,
            bunnyLibraryId: bId ? libraryId : null,
            videoUrl: bId ? `https://video.bunnycdn.com/play/${libraryId}/${bId}` : "",
            duration: dur,
            status: "DRAFT",
          },
        });
        return NextResponse.json({ success: true, lecture });
      }

      // 8. RENAME LECTURE
      case "RENAME_LECTURE": {
        const { lectureId, title } = body;
        if (!lectureId || !title?.trim()) {
          return NextResponse.json({ success: false, error: "lectureId and title are required." }, { status: 400 });
        }
        const lecture = await prisma.lecture.update({
          where: { id: lectureId },
          data: { title: title.trim() },
        });
        return NextResponse.json({ success: true, lecture });
      }

      // 9. DELETE LECTURE
      case "DELETE_LECTURE": {
        const { lectureId } = body;
        if (!lectureId) {
          return NextResponse.json({ success: false, error: "lectureId is required." }, { status: 400 });
        }
        await prisma.lecture.delete({
          where: { id: lectureId },
        });
        await createAuditLog({
          action: "STAFF_DESKTOP_LECTURE_DELETED",
          userId: auth.user.id,
          adminId: auth.user.id,
          metadata: { lectureId },
        });
        return NextResponse.json({ success: true, deletedLectureId: lectureId });
      }

      // 10. MOVE LECTURE (To different section)
      case "MOVE_LECTURE": {
        const { lectureId, targetSectionId, newSortOrder } = body;
        if (!lectureId || !targetSectionId) {
          return NextResponse.json({ success: false, error: "lectureId and targetSectionId are required." }, { status: 400 });
        }
        const maxSort = await prisma.lecture.aggregate({
          where: { sectionId: targetSectionId },
          _max: { sortOrder: true },
        });
        const nextOrder = typeof newSortOrder === "number" ? newSortOrder : (maxSort._max.sortOrder || 0) + 1;

        const lecture = await prisma.lecture.update({
          where: { id: lectureId },
          data: {
            sectionId: targetSectionId,
            sortOrder: nextOrder,
          },
        });
        return NextResponse.json({ success: true, lecture });
      }

      // 11. REORDER LECTURES
      case "REORDER_LECTURES": {
        const { lectureIds } = body;
        if (!Array.isArray(lectureIds) || lectureIds.length === 0) {
          return NextResponse.json({ success: false, error: "lectureIds array is required." }, { status: 400 });
        }
        await prisma.$transaction(
          lectureIds.map((id: string, idx: number) =>
            prisma.lecture.update({
              where: { id },
              data: { sortOrder: idx + 1 },
            })
          )
        );
        return NextResponse.json({ success: true, reorderedCount: lectureIds.length });
      }

      // 12. LINK VIDEO (Attach Bunny Video GUID)
      case "LINK_VIDEO": {
        const { lectureId, bunnyVideoId, duration } = body;
        if (!lectureId || !bunnyVideoId?.trim()) {
          return NextResponse.json({ success: false, error: "lectureId and bunnyVideoId are required." }, { status: 400 });
        }
        const bId = bunnyVideoId.trim();
        const libraryId = process.env.BUNNY_STREAM_LIBRARY_ID || "763761";
        const dur = typeof duration === "number" ? Math.round(duration) : undefined;

        const lecture = await prisma.lecture.update({
          where: { id: lectureId },
          data: {
            bunnyVideoId: bId,
            bunnyLibraryId: libraryId,
            videoUrl: `https://video.bunnycdn.com/play/${libraryId}/${bId}`,
            ...(dur !== undefined ? { duration: dur } : {}),
          },
        });
        await createAuditLog({
          action: "STAFF_DESKTOP_VIDEO_LINKED",
          userId: auth.user.id,
          adminId: auth.user.id,
          metadata: { lectureId, bunnyVideoId: bId, duration: dur },
        });
        return NextResponse.json({ success: true, lecture });
      }

      // 13. UNLINK VIDEO (Remove Bunny Video GUID from lecture, preserve physical Bunny file)
      case "UNLINK_VIDEO": {
        const { lectureId } = body;
        if (!lectureId) {
          return NextResponse.json({ success: false, error: "lectureId is required." }, { status: 400 });
        }
        const lecture = await prisma.lecture.update({
          where: { id: lectureId },
          data: {
            bunnyVideoId: null,
            bunnyLibraryId: null,
            videoUrl: "",
          },
        });
        await createAuditLog({
          action: "STAFF_DESKTOP_VIDEO_UNLINKED",
          userId: auth.user.id,
          adminId: auth.user.id,
          metadata: { lectureId },
        });
        return NextResponse.json({ success: true, lecture });
      }

      // 14. MOVE RESOURCE (Attach / Move between lectures)
      case "MOVE_RESOURCE": {
        const { assetId, targetLectureId, role } = body;
        if (!assetId || !targetLectureId) {
          return NextResponse.json({ success: false, error: "assetId and targetLectureId are required." }, { status: 400 });
        }
        const association = await prisma.lectureAssociation.upsert({
          where: {
            lectureId_assetId: {
              lectureId: targetLectureId,
              assetId,
            },
          },
          update: {
            role: role || "ATTACHMENT_PDF",
          },
          create: {
            lectureId: targetLectureId,
            assetId,
            role: role || "ATTACHMENT_PDF",
            studentVisibility: true,
            isDownloadable: true,
          },
        });
        await createAuditLog({
          action: "STAFF_DESKTOP_RESOURCE_MOVED",
          userId: auth.user.id,
          adminId: auth.user.id,
          metadata: { assetId, targetLectureId, role: role || "ATTACHMENT_PDF" },
        });
        return NextResponse.json({ success: true, association });
      }

      default:
        return NextResponse.json({ success: false, error: `Unknown action: ${action}` }, { status: 400 });
    }
  } catch (error: any) {
    console.error("[Curriculum Mutation Error]:", error);
    return NextResponse.json({ success: false, error: error.message || "Mutation failed." }, { status: 500 });
  }
}
