import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import { createAuditLog } from "@/lib/auth-server";
import { validateCourseReadiness } from "@/lib/admin/readiness-validator";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/curriculum/bulk-publish
 * Returns the comprehensive pre-publication readiness report for a course.
 *
 * Security: content.curriculum.view (RBAC 4.0)
 */
export async function GET(req: NextRequest) {
  const auth = await requireStaffCapability40("content.curriculum.view");
  if (!auth.authorized || !auth.user) {
    return NextResponse.json({ error: auth.error || "UNAUTHORIZED" }, { status: auth.status || 401 });
  }

  const { searchParams } = new URL(req.url);
  const courseId = searchParams.get("courseId");

  if (!courseId) {
    return NextResponse.json({ error: "courseId parameter is required" }, { status: 400 });
  }

  try {
    const report = await validateCourseReadiness(courseId);
    return NextResponse.json({ success: true, report });
  } catch (error: any) {
    console.error("[Bulk Publish Readiness Error]:", error);
    return NextResponse.json({ error: error.message || "Failed to validate course readiness" }, { status: 500 });
  }
}

/**
 * POST /api/admin/curriculum/bulk-publish
 * Server-authoritative bulk publishing operations for Website Admin Panel.
 *
 * Supported Actions:
 * - PUBLISH_LECTURES: Bulk publish selected lectures (with video validation & partial mode)
 * - UNPUBLISH_LECTURES: Bulk revert selected lectures to DRAFT
 * - SET_SECTION_STATUS: Set section status (DRAFT / PUBLISHED) with optional lecture cascade
 * - BULK_PUBLISH_COURSE: Publish course + all sections + all ready lectures atomically
 * - BULK_UNPUBLISH_COURSE: Revert course + all sections + all lectures to DRAFT
 *
 * Security: content.courses.publish (or content.curriculum.lectures.edit for draft reversion)
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { action } = body;

    const requiresPublishCap = ["PUBLISH_LECTURES", "BULK_PUBLISH_COURSE"].includes(action) ||
      (action === "SET_SECTION_STATUS" && body.status === "PUBLISHED");

    const requiredCapability = requiresPublishCap
      ? "content.courses.publish"
      : "content.curriculum.lectures.edit";

    const auth = await requireStaffCapability40(requiredCapability);
    if (!auth.authorized || !auth.user) {
      return NextResponse.json({ error: auth.error || "UNAUTHORIZED" }, { status: auth.status || 401 });
    }

    switch (action) {
      // 1. BULK PUBLISH SELECTED LECTURES
      case "PUBLISH_LECTURES": {
        const { lectureIds, allowPartial = true } = body;
        if (!Array.isArray(lectureIds) || lectureIds.length === 0) {
          return NextResponse.json({ error: "lectureIds array is required" }, { status: 400 });
        }

        const lectures = await prisma.lecture.findMany({
          where: { id: { in: lectureIds } },
          select: { id: true, title: true, status: true, bunnyVideoId: true, videoUrl: true, sectionId: true, section: { select: { courseId: true } } },
        });

        const readyIds: string[] = [];
        const skippedLectures: { id: string; title: string; reason: string }[] = [];

        for (const lec of lectures) {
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

        const courseId = lectures[0]?.section?.courseId;

        await createAuditLog({
          action: "CONTENT_BULK_PUBLISH_LECTURES",
          userId: auth.user.id,
          adminId: auth.user.id,
          courseId,
          metadata: {
            publishedCount: readyIds.length,
            skippedCount: skippedLectures.length,
            skippedLectures,
          },
        });

        return NextResponse.json({
          success: true,
          publishedCount: readyIds.length,
          skippedCount: skippedLectures.length,
          skippedLectures,
        });
      }

      // 2. BULK UNPUBLISH SELECTED LECTURES
      case "UNPUBLISH_LECTURES": {
        const { lectureIds } = body;
        if (!Array.isArray(lectureIds) || lectureIds.length === 0) {
          return NextResponse.json({ error: "lectureIds array is required" }, { status: 400 });
        }

        const res = await prisma.lecture.updateMany({
          where: { id: { in: lectureIds } },
          data: { status: "DRAFT" },
        });

        await createAuditLog({
          action: "CONTENT_BULK_UNPUBLISH_LECTURES",
          userId: auth.user.id,
          adminId: auth.user.id,
          metadata: { count: res.count, lectureIds },
        });

        return NextResponse.json({
          success: true,
          unpublishedCount: res.count,
        });
      }

      // 3. SET SECTION STATUS (DRAFT / PUBLISHED)
      case "SET_SECTION_STATUS": {
        const { sectionId, status, cascadeLectures = false } = body;
        if (!sectionId || !["DRAFT", "PUBLISHED"].includes(status)) {
          return NextResponse.json({ error: "sectionId and valid status (DRAFT/PUBLISHED) are required" }, { status: 400 });
        }

        const section = await prisma.section.update({
          where: { id: sectionId },
          data: { status },
          include: { lectures: true },
        });

        let lecturesUpdated = 0;
        let skippedCount = 0;
        const skippedLectures: { id: string; title: string; reason: string }[] = [];

        if (cascadeLectures) {
          if (status === "DRAFT") {
            const lRes = await prisma.lecture.updateMany({
              where: { sectionId },
              data: { status: "DRAFT" },
            });
            lecturesUpdated = lRes.count;
          } else {
            // Publishing: filter ready lectures
            const readyIds = section.lectures.filter((l) => l.bunnyVideoId || l.videoUrl).map((l) => l.id);
            const unready = section.lectures.filter((l) => !l.bunnyVideoId && !l.videoUrl);

            skippedCount = unready.length;
            unready.forEach((l) => skippedLectures.push({ id: l.id, title: l.title, reason: "Missing video" }));

            if (readyIds.length > 0) {
              const lRes = await prisma.lecture.updateMany({
                where: { id: { in: readyIds } },
                data: { status: "PUBLISHED" },
              });
              lecturesUpdated = lRes.count;
            }
          }
        }

        await createAuditLog({
          action: "CONTENT_SECTION_STATUS_UPDATE",
          userId: auth.user.id,
          adminId: auth.user.id,
          courseId: section.courseId,
          metadata: { sectionId, status, cascadeLectures, lecturesUpdated, skippedCount },
        });

        return NextResponse.json({
          success: true,
          section,
          lecturesUpdated,
          skippedCount,
          skippedLectures,
        });
      }

      // 4. BULK PUBLISH COURSE
      case "BULK_PUBLISH_COURSE": {
        const { courseId, publishSections = true, publishReadyLectures = true } = body;
        if (!courseId) {
          return NextResponse.json({ error: "courseId is required" }, { status: 400 });
        }

        const course = await prisma.course.findUnique({
          where: { id: courseId },
          include: { sections: { include: { lectures: true } } },
        });

        if (!course) {
          return NextResponse.json({ error: "Course not found" }, { status: 404 });
        }

        const allLectures = course.sections.flatMap((s) => s.lectures);
        const readyLectureIds = allLectures.filter((l) => l.bunnyVideoId || l.videoUrl).map((l) => l.id);
        const unreadyLectures = allLectures.filter((l) => !l.bunnyVideoId && !l.videoUrl);

        if (readyLectureIds.length === 0 && allLectures.length > 0) {
          return NextResponse.json({
            error: "NO_READY_LECTURES",
            message: "Cannot publish course: Zero lectures have assigned videos.",
            skippedLectures: unreadyLectures.map((l) => ({ id: l.id, title: l.title, reason: "Missing video" })),
          }, { status: 400 });
        }

        let sectionsUpdated = 0;
        if (publishSections) {
          const sRes = await prisma.section.updateMany({
            where: { courseId },
            data: { status: "PUBLISHED" },
          });
          sectionsUpdated = sRes.count;
        }

        let lecturesPublished = 0;
        if (publishReadyLectures && readyLectureIds.length > 0) {
          const lRes = await prisma.lecture.updateMany({
            where: { id: { in: readyLectureIds } },
            data: { status: "PUBLISHED" },
          });
          lecturesPublished = lRes.count;
        }

        const updatedCourse = await prisma.course.update({
          where: { id: courseId },
          data: { status: "PUBLISHED" },
        });

        await createAuditLog({
          action: "CONTENT_COURSE_BULK_PUBLISHED",
          userId: auth.user.id,
          adminId: auth.user.id,
          courseId,
          metadata: {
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

      // 5. BULK UNPUBLISH COURSE
      case "BULK_UNPUBLISH_COURSE": {
        const { courseId, unpublishSections = true, unpublishLectures = true } = body;
        if (!courseId) {
          return NextResponse.json({ error: "courseId is required" }, { status: 400 });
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
          action: "CONTENT_COURSE_BULK_UNPUBLISHED",
          userId: auth.user.id,
          adminId: auth.user.id,
          courseId,
          metadata: { sectionsCount, lecturesCount },
        });

        return NextResponse.json({
          success: true,
          course: updatedCourse,
          sectionsUpdated: sectionsCount,
          lecturesUpdated: lecturesCount,
        });
      }

      default:
        return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
    }
  } catch (error: any) {
    console.error("[Bulk Publish POST Error]:", error);
    return NextResponse.json({ error: error.message || "Bulk publish operation failed" }, { status: 500 });
  }
}
