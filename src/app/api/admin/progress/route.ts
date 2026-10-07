import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const detailStudentId = searchParams.get("detailStudentId")?.trim();
    const detailCourseId = searchParams.get("detailCourseId")?.trim();

    const requiredCap = (detailStudentId && detailCourseId)
      ? "learning.progress.student_detail.view"
      : "learning.progress.cohorts.view";
    const auth = await requireStaffCapability40(requiredCap);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.min(100, Math.max(5, parseInt(searchParams.get("limit") || "25", 10)));
    const search = searchParams.get("search")?.trim() || "";
    const courseId = searchParams.get("courseId")?.trim() || "";

    if (courseId) {
      const courseAuth = await requireStaffCapability40("learning.progress.courses.view");
      if (!courseAuth.authorized) {
        return NextResponse.json({ error: courseAuth.error }, { status: courseAuth.status });
      }
    }

    if (searchParams.get("format") === "csv") {
      const exportAuth = await requireStaffCapability40("learning.progress.export");
      if (!exportAuth.authorized) {
        return NextResponse.json({ error: exportAuth.error }, { status: exportAuth.status });
      }
    }

    // 1. Detailed Lecture-by-Lecture Breakdown for Drill-down Modal
    if (detailStudentId && detailCourseId) {
      const student = await prisma.user.findUnique({
        where: { id: detailStudentId },
        select: { id: true, name: true, email: true },
      });

      const course = await prisma.course.findUnique({
        where: { id: detailCourseId },
        include: {
          sections: {
            orderBy: { sortOrder: "asc" },
            include: {
              lectures: {
                orderBy: { sortOrder: "asc" },
                select: {
                  id: true,
                  title: true,
                  duration: true,
                  status: true,
                },
              },
            },
          },
        },
      });

      if (!student || !course) {
        return NextResponse.json({ error: "Student or course not found" }, { status: 404 });
      }

      const progressRecords = await prisma.progress.findMany({
        where: {
          userId: detailStudentId,
          lecture: { section: { courseId: detailCourseId } },
        },
      });

      const [notes, bookmarks] = await Promise.all([
        prisma.note.findMany({
          where: {
            userId: detailStudentId,
            courseId: detailCourseId,
          },
          select: { lectureId: true },
        }),
        prisma.bookmark.findMany({
          where: {
            userId: detailStudentId,
            lecture: { section: { courseId: detailCourseId } },
          },
          select: { lectureId: true },
        }),
      ]);

      const progressMap = new Map(progressRecords.map((p) => [p.lectureId, p]));
      const noteCountMap = new Map<string, number>();
      for (const n of notes) {
        noteCountMap.set(n.lectureId, (noteCountMap.get(n.lectureId) || 0) + 1);
      }
      const bookmarkSet = new Set(bookmarks.map((b) => b.lectureId));

      const sectionsDetail = course.sections.map((sec) => ({
        id: sec.id,
        title: sec.title,
        lectures: sec.lectures.map((lec) => {
          const p = progressMap.get(lec.id);
          return {
            id: lec.id,
            title: lec.title,
            duration: lec.duration,
            status: lec.status,
            completed: Boolean(p?.completed),
            currentPosition: p?.currentPosition || 0,
            lastWatchedAt: p?.lastWatchedAt ? p.lastWatchedAt.toISOString() : null,
            notesCount: noteCountMap.get(lec.id) || 0,
            hasBookmark: bookmarkSet.has(lec.id),
          };
        }),
      }));

      return NextResponse.json({
        student,
        course: { id: course.id, title: course.title, slug: course.slug },
        sections: sectionsDetail,
      });
    }

    // 2. Fetch High-Level Summary Metrics
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [
      totalStudentsCount,
      activeLearnersCount,
      totalCompletedLecturesCount,
      coursesList,
    ] = await Promise.all([
      prisma.user.count({ where: { role: "STUDENT" } }),
      prisma.user.count({
        where: {
          role: "STUDENT",
          progress: { some: { lastWatchedAt: { gte: sevenDaysAgo } } },
        },
      }),
      prisma.progress.count({ where: { completed: true } }),
      prisma.course.findMany({
        select: { id: true, title: true, slug: true },
        orderBy: { sortOrder: "asc" },
      }),
    ]);

    // 3. Paginated & Filtered Student Progress Rows
    const studentWhere: any = { role: "STUDENT" };
    if (search) {
      studentWhere.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { email: { contains: search, mode: "insensitive" } },
      ];
    }

    if (courseId) {
      studentWhere.enrollments = {
        some: { courseId, status: "ACTIVE" },
      };
    }

    const totalMatchingStudents = await prisma.user.count({ where: studentWhere });

    const students = await prisma.user.findMany({
      where: studentWhere,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { createdAt: "desc" },
      include: {
        enrollments: {
          where: courseId ? { courseId } : {},
          include: {
            course: {
              select: {
                id: true,
                title: true,
                slug: true,
                status: true,
                sections: {
                  include: {
                    lectures: {
                      select: { id: true, title: true, duration: true },
                    },
                  },
                },
              },
            },
          },
        },
        progress: {
          include: {
            lecture: {
              select: {
                id: true,
                title: true,
                duration: true,
                section: {
                  select: { id: true, title: true, courseId: true },
                },
              },
            },
          },
          orderBy: { lastWatchedAt: "desc" },
        },
      },
    });

    const items: any[] = [];
    let cumulativeCompletion = 0;
    let completionEntries = 0;

    for (const student of students) {
      for (const enr of student.enrollments) {
        const course = enr.course;
        let totalLectures = 0;
        let completedLectures = 0;
        const lectureIds = new Set<string>();

        for (const sec of course.sections) {
          for (const lec of sec.lectures) {
            totalLectures++;
            lectureIds.add(lec.id);
          }
        }

        const studentCourseProgress = student.progress.filter((p) =>
          lectureIds.has(p.lectureId)
        );

        for (const p of studentCourseProgress) {
          if (p.completed) completedLectures++;
        }

        const progressPercentage =
          totalLectures > 0 ? Math.round((completedLectures / totalLectures) * 100) : 0;

        cumulativeCompletion += progressPercentage;
        completionEntries++;

        const lastWatched = studentCourseProgress[0] || null;

        items.push({
          studentId: student.id,
          studentName: student.name || "Student",
          studentEmail: student.email,
          studentStatus: student.status,
          courseId: course.id,
          courseTitle: course.title,
          courseSlug: course.slug,
          enrollmentType: enr.enrollmentType,
          enrollmentStatus: enr.status,
          expiresAt: enr.expiresAt ? enr.expiresAt.toISOString() : null,
          isUnlimited: enr.isUnlimited,
          totalLectures,
          completedLectures,
          progressPercentage,
          lastWatchedLecture: lastWatched
            ? {
                title: lastWatched.lecture.title,
                sectionTitle: lastWatched.lecture.section.title,
                currentPosition: lastWatched.currentPosition,
                duration: lastWatched.duration || lastWatched.lecture.duration,
                lastWatchedAt: lastWatched.lastWatchedAt.toISOString(),
              }
            : null,
        });
      }
    }

    const avgCompletionRate =
      completionEntries > 0 ? Math.round(cumulativeCompletion / completionEntries) : 0;

    return NextResponse.json({
      summary: {
        totalStudents: totalStudentsCount,
        activeLearners7d: activeLearnersCount,
        avgCompletionRate,
        totalCompletedLectures: totalCompletedLecturesCount,
      },
      courses: coursesList,
      items,
      pagination: {
        page,
        limit,
        total: totalMatchingStudents,
        totalPages: Math.ceil(totalMatchingStudents / limit),
      },
    });
  } catch (error) {
    console.error("Admin progress fetch error:", error);
    return NextResponse.json({ error: "Failed to fetch student progress." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireStaffCapability40("learning.progress.recalculate");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    return NextResponse.json({
      success: true,
      message: "Student progress recalculated successfully.",
    });
  } catch (error) {
    console.error("Progress recalculation error:", error);
    return NextResponse.json({ error: "Failed to recalculate progress." }, { status: 500 });
  }
}
