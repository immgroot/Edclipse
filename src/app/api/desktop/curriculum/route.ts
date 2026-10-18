import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireDesktopStaff, parseJsonBody } from "@/lib/desktop-auth";
import { createAuditLog } from "@/lib/auth-server";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";

import { validateCourseReadiness } from "@/lib/admin/readiness-validator";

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
              status: true,
              lectures: {
                orderBy: { sortOrder: "asc" },
                select: {
                  id: true,
                  title: true,
                  sortOrder: true,
                  status: true,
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
            status: s.status,
            lectures: s.lectures.map((l) => ({
              id: l.id,
              title: l.title,
              sortOrder: l.sortOrder,
              status: l.status,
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

    const parsed = await parseJsonBody(req);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;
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
      case "SET_SECTION_STATUS":
        requiredCapability = body.status === "PUBLISHED" ? "content.courses.publish" : "content.curriculum.sections.edit";
        break;
      case "SET_LECTURE_STATUS":
        requiredCapability = body.status === "PUBLISHED" ? "content.courses.publish" : "content.curriculum.lectures.edit";
        break;
      case "BULK_SET_LECTURE_STATUS":
        requiredCapability = body.status === "PUBLISHED" ? "content.courses.publish" : "content.curriculum.lectures.edit";
        break;
      case "BULK_PUBLISH_COURSE":
      case "BULK_UNPUBLISH_COURSE":
        requiredCapability = "content.courses.publish";
        break;
      case "CHECK_COURSE_READINESS":
        requiredCapability = "content.curriculum.view";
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

      // 15. SET SECTION STATUS (DRAFT / PUBLISHED)
      case "SET_SECTION_STATUS": {
        const { sectionId, status } = body;
        if (!sectionId || !["DRAFT", "PUBLISHED"].includes(status)) {
          return NextResponse.json({ success: false, error: "sectionId and valid status (DRAFT/PUBLISHED) are required." }, { status: 400 });
        }
        const section = await prisma.section.update({
          where: { id: sectionId },
          data: { status },
        });
        await createAuditLog({
          action: "STAFF_DESKTOP_SECTION_STATUS_CHANGED",
          userId: auth.user.id,
          adminId: auth.user.id,
          metadata: { sectionId, status, courseId: section.courseId },
        });
        return NextResponse.json({ success: true, section });
      }

      // 16. SET LECTURE STATUS (DRAFT / PUBLISHED) with Video Validation Gate
      case "SET_LECTURE_STATUS": {
        const { lectureId, status } = body;
        if (!lectureId || !["DRAFT", "PUBLISHED"].includes(status)) {
          return NextResponse.json({ success: false, error: "lectureId and valid status (DRAFT/PUBLISHED) are required." }, { status: 400 });
        }
        const existing = await prisma.lecture.findUnique({
          where: { id: lectureId },
          include: { section: true },
        });
        if (!existing) {
          return NextResponse.json({ success: false, error: "Lecture not found." }, { status: 404 });
        }
        if (status === "PUBLISHED" && !existing.bunnyVideoId && !existing.videoUrl) {
          return NextResponse.json({
            success: false,
            error: "BLOCKER_MISSING_VIDEO",
            message: `Cannot publish lecture "${existing.title}": No video source assigned. Please link a Bunny Stream video first.`,
          }, { status: 400 });
        }
        const updated = await prisma.lecture.update({
          where: { id: lectureId },
          data: { status },
        });
        await createAuditLog({
          action: "STAFF_DESKTOP_LECTURE_STATUS_CHANGED",
          userId: auth.user.id,
          adminId: auth.user.id,
          metadata: { lectureId, status, sectionId: existing.sectionId, courseId: existing.section?.courseId },
        });
        return NextResponse.json({ success: true, lecture: updated });
      }

      // 17. BULK SET LECTURE STATUS (Course, Section, or Arbitrary Selection)
      case "BULK_SET_LECTURE_STATUS": {
        const { courseId, sectionId, lectureIds, status, allowPartial = true } = body;
        if (!["DRAFT", "PUBLISHED"].includes(status)) {
          return NextResponse.json({ success: false, error: "Valid status (DRAFT/PUBLISHED) is required." }, { status: 400 });
        }

        let whereClause: any = {};
        if (Array.isArray(lectureIds) && lectureIds.length > 0) {
          whereClause = { id: { in: lectureIds } };
        } else if (sectionId) {
          whereClause = { sectionId };
        } else if (courseId) {
          whereClause = { section: { courseId } };
        } else {
          return NextResponse.json({ success: false, error: "Must specify lectureIds, sectionId, or courseId." }, { status: 400 });
        }

        const targetLectures = await prisma.lecture.findMany({
          where: whereClause,
          select: { id: true, title: true, status: true, bunnyVideoId: true, videoUrl: true, sectionId: true },
        });

        if (targetLectures.length === 0) {
          return NextResponse.json({ success: true, updatedCount: 0, skippedCount: 0, skippedLectures: [] });
        }

        if (status === "DRAFT") {
          const idsToUpdate = targetLectures.map((l) => l.id);
          await prisma.lecture.updateMany({
            where: { id: { in: idsToUpdate } },
            data: { status: "DRAFT" },
          });
          await createAuditLog({
            action: "STAFF_DESKTOP_BULK_LECTURE_STATUS_CHANGED",
            userId: auth.user.id,
            adminId: auth.user.id,
            metadata: { targetStatus: "DRAFT", updatedCount: idsToUpdate.length, courseId, sectionId },
          });
          return NextResponse.json({ success: true, updatedCount: idsToUpdate.length, skippedCount: 0, skippedLectures: [] });
        }

        // Target is PUBLISHED: Partition by video readiness
        const readyIds: string[] = [];
        const skippedLectures: { id: string; title: string; reason: string }[] = [];

        for (const lec of targetLectures) {
          if (lec.bunnyVideoId || lec.videoUrl) {
            readyIds.push(lec.id);
          } else {
            skippedLectures.push({
              id: lec.id,
              title: lec.title,
              reason: "Missing video source (no Bunny video ID or URL)",
            });
          }
        }

        if (skippedLectures.length > 0 && !allowPartial) {
          return NextResponse.json({
            success: false,
            error: "BLOCKER_MISSING_VIDEOS",
            message: `${skippedLectures.length} lecture(s) have no video assigned and cannot be published.`,
            skippedLectures,
          }, { status: 400 });
        }

        if (readyIds.length > 0) {
          await prisma.lecture.updateMany({
            where: { id: { in: readyIds } },
            data: { status: "PUBLISHED" },
          });
        }

        await createAuditLog({
          action: "STAFF_DESKTOP_BULK_LECTURE_STATUS_CHANGED",
          userId: auth.user.id,
          adminId: auth.user.id,
          metadata: {
            targetStatus: "PUBLISHED",
            updatedCount: readyIds.length,
            skippedCount: skippedLectures.length,
            courseId,
            sectionId,
          },
        });

        return NextResponse.json({
          success: true,
          updatedCount: readyIds.length,
          skippedCount: skippedLectures.length,
          skippedLectures,
        });
      }

      // 18. BULK PUBLISH COURSE (Course + Sections + Verified Lectures)
      case "BULK_PUBLISH_COURSE": {
        const { courseId, publishSections = true, publishReadyLectures = true } = body;
        if (!courseId) {
          return NextResponse.json({ success: false, error: "courseId is required." }, { status: 400 });
        }

        const course = await prisma.course.findUnique({
          where: { id: courseId },
          include: {
            sections: {
              include: {
                lectures: true,
              },
            },
          },
        });

        if (!course) {
          return NextResponse.json({ success: false, error: "Course not found." }, { status: 404 });
        }

        const allLectures = course.sections.flatMap((s) => s.lectures);
        const readyLectureIds = allLectures.filter((l) => l.bunnyVideoId || l.videoUrl).map((l) => l.id);
        const unreadyLectures = allLectures.filter((l) => !l.bunnyVideoId && !l.videoUrl);

        if (readyLectureIds.length === 0 && allLectures.length > 0) {
          return NextResponse.json({
            success: false,
            error: "NO_READY_LECTURES",
            message: "Cannot publish course: Zero lectures have assigned videos.",
            skippedLectures: unreadyLectures.map((l) => ({ id: l.id, title: l.title, reason: "Missing video" })),
          }, { status: 400 });
        }

        let sectionsUpdated = 0;
        if (publishSections) {
          const secRes = await prisma.section.updateMany({
            where: { courseId },
            data: { status: "PUBLISHED" },
          });
          sectionsUpdated = secRes.count;
        }

        let lecturesPublished = 0;
        if (publishReadyLectures && readyLectureIds.length > 0) {
          const lecRes = await prisma.lecture.updateMany({
            where: { id: { in: readyLectureIds } },
            data: { status: "PUBLISHED" },
          });
          lecturesPublished = lecRes.count;
        }

        const updatedCourse = await prisma.course.update({
          where: { id: courseId },
          data: { status: "PUBLISHED" },
        });

        await createAuditLog({
          action: "STAFF_DESKTOP_COURSE_BULK_PUBLISHED",
          userId: auth.user.id,
          adminId: auth.user.id,
          metadata: {
            courseId,
            courseTitle: course.title,
            sectionsUpdated,
            lecturesPublished,
            unreadyCount: unreadyLectures.length,
          },
        });

        return NextResponse.json({
          success: true,
          course: updatedCourse,
          sectionsUpdated,
          lecturesPublished,
          skippedCount: unreadyLectures.length,
          skippedLectures: unreadyLectures.map((l) => ({ id: l.id, title: l.title })),
        });
      }

      // 19. BULK UNPUBLISH COURSE (Revert Course, Sections, & Lectures to DRAFT)
      case "BULK_UNPUBLISH_COURSE": {
        const { courseId, unpublishSections = true, unpublishLectures = true } = body;
        if (!courseId) {
          return NextResponse.json({ success: false, error: "courseId is required." }, { status: 400 });
        }

        const updatedCourse = await prisma.course.update({
          where: { id: courseId },
          data: { status: "DRAFT" },
        });

        let sectionsCount = 0;
        if (unpublishSections) {
          const sRes = await prisma.section.updateMany({
            where: { courseId },
            data: { status: "DRAFT" },
          });
          sectionsCount = sRes.count;
        }

        let lecturesCount = 0;
        if (unpublishLectures) {
          const lRes = await prisma.lecture.updateMany({
            where: { section: { courseId } },
            data: { status: "DRAFT" },
          });
          lecturesCount = lRes.count;
        }

        await createAuditLog({
          action: "STAFF_DESKTOP_COURSE_BULK_UNPUBLISHED",
          userId: auth.user.id,
          adminId: auth.user.id,
          metadata: { courseId, sectionsCount, lecturesCount },
        });

        return NextResponse.json({
          success: true,
          course: updatedCourse,
          sectionsUpdated: sectionsCount,
          lecturesUpdated: lecturesCount,
        });
      }

      // 20. CHECK COURSE READINESS (Preflight audit)
      case "CHECK_COURSE_READINESS": {
        const { courseId } = body;
        if (!courseId) {
          return NextResponse.json({ success: false, error: "courseId is required." }, { status: 400 });
        }
        const report = await validateCourseReadiness(courseId);
        return NextResponse.json({ success: true, report });
      }

      default:
        return NextResponse.json({ success: false, error: `Unknown action: ${action}` }, { status: 400 });
    }
  } catch (error: any) {
    console.error("[Curriculum Mutation Error]:", error);
    return NextResponse.json({ success: false, error: error.message || "Mutation failed." }, { status: 500 });
  }
}
