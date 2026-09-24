import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";

export async function GET() {
  const session = await getSession();
  if (!session || session.role !== "ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const courses = await prisma.course.findMany({
      orderBy: { sortOrder: "asc" },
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

    const students = await prisma.user.findMany({
      where: { role: "STUDENT" },
      include: {
        progress: {
          include: {
            lecture: {
              select: {
                id: true,
                title: true,
                duration: true,
                section: {
                  select: {
                    id: true,
                    title: true,
                    courseId: true,
                  },
                },
              },
            },
          },
          orderBy: {
            lastWatchedAt: "desc",
          },
        },
      },
    });

    const progressReports = students.map((student) => {
      const courseReports = courses.map((course) => {
        let totalLectures = 0;
        let completedLectures = 0;
        const lectureIds = new Set<string>();

        course.sections.forEach((sec) => {
          sec.lectures.forEach((lec) => {
            totalLectures++;
            lectureIds.add(lec.id);
          });
        });

        const studentProgressForCourse = student.progress.filter((p) =>
          lectureIds.has(p.lectureId)
        );

        studentProgressForCourse.forEach((p) => {
          if (p.completed) completedLectures++;
        });

        const lastWatched = studentProgressForCourse[0] || null;
        const progressPercentage =
          totalLectures > 0 ? Math.round((completedLectures / totalLectures) * 100) : 0;

        return {
          courseId: course.id,
          courseTitle: course.title,
          courseSlug: course.slug,
          courseStatus: course.status,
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
        };
      });

      return {
        studentId: student.id,
        studentName: student.name || "Student",
        courses: courseReports,
      };
    });

    return NextResponse.json({ reports: progressReports });
  } catch (error) {
    console.error("Admin progress error:", error);
    return NextResponse.json({ error: "Failed to fetch progress" }, { status: 500 });
  }
}
