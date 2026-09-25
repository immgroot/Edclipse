import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser } from "@/lib/auth-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  const { user, error } = await requireActiveUser();
  if (error || !user) {
    const status = error === "ACCOUNT_PENDING" ? 403 : 401;
    return NextResponse.json({ error: error || "Unauthorized" }, { status });
  }

  try {
    // Only published courses for students
    const courses = await prisma.course.findMany({
      where: {
        status: {
          equals: "PUBLISHED",
          mode: "insensitive",
        },
      },
      orderBy: {
        sortOrder: "asc",
      },
      include: {
        sections: {
          where: {
            status: {
              equals: "PUBLISHED",
              mode: "insensitive",
            },
          },
          orderBy: {
            sortOrder: "asc",
          },
          include: {
            lectures: {
              where: {
                status: {
                  equals: "PUBLISHED",
                  mode: "insensitive",
                },
              },
              orderBy: {
                sortOrder: "asc",
              },
            },
          },
        },
      },
    });

    // Fetch user progress
    const userProgress = await prisma.progress.findMany({
      where: {
        userId: user.id,
      },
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
    });

    // Fetch user enrollments
    const userEnrollments = await prisma.enrollment.findMany({
      where: {
        userId: user.id,
        status: "ACTIVE",
      },
    });

    const progressMap = new Map<string, (typeof userProgress)[0]>();
    for (const p of userProgress) {
      progressMap.set(p.lectureId, p);
    }

    const now = new Date();

    // Process courses with computed stats & enrollment status
    const processedCourses = courses.map((course) => {
      let totalDuration = 0;
      let totalLectures = 0;
      let completedLectures = 0;

      const allCourseLectures: { id: string; title: string; sectionTitle: string; duration: number }[] = [];

      for (const section of course.sections) {
        for (const lecture of section.lectures) {
          totalLectures++;
          totalDuration += lecture.duration || 0;
          allCourseLectures.push({
            id: lecture.id,
            title: lecture.title,
            sectionTitle: section.title,
            duration: lecture.duration || 0,
          });

          const p = progressMap.get(lecture.id);
          if (p && p.completed) {
            completedLectures++;
          }
        }
      }

      const progressPercentage =
        totalLectures > 0 ? Math.round((completedLectures / totalLectures) * 100) : 0;

      const lastWatchedInCourse = userProgress.find(
        (p) => p.lecture.section.courseId === course.id
      );

      let lastWatchedLecture = null;
      if (lastWatchedInCourse) {
        lastWatchedLecture = {
          id: lastWatchedInCourse.lecture.id,
          title: lastWatchedInCourse.lecture.title,
          sectionTitle: lastWatchedInCourse.lecture.section.title,
          currentPosition: lastWatchedInCourse.currentPosition,
          duration: lastWatchedInCourse.duration || lastWatchedInCourse.lecture.duration,
        };
      } else if (allCourseLectures.length > 0) {
        const first = allCourseLectures[0];
        lastWatchedLecture = {
          id: first.id,
          title: first.title,
          sectionTitle: first.sectionTitle,
          currentPosition: 0,
          duration: first.duration,
        };
      }

      // Check enrollment
      const enrollment = userEnrollments.find((e) => e.courseId === course.id);
      const isEnrolled =
        user.role === "ADMIN" ||
        Boolean(
          enrollment &&
            (enrollment.isUnlimited || !enrollment.expiresAt || new Date(enrollment.expiresAt) > now)
        );

      return {
        id: course.id,
        title: course.title,
        slug: course.slug,
        description: course.description,
        thumbnailUrl: course.thumbnailUrl,
        category: course.category,
        tags: course.tags,
        sortOrder: course.sortOrder,
        priceMinor: course.priceMinor,
        currency: course.currency,
        accessDurationDays: course.accessDurationDays,
        isEnrolled,
        entitlement: enrollment
          ? {
              enrollmentType: enrollment.enrollmentType,
              expiresAt: enrollment.expiresAt ? enrollment.expiresAt.toISOString() : null,
              isUnlimited: enrollment.isUnlimited,
              status: enrollment.status,
              consumesFreeSlot: enrollment.consumesFreeSlot,
            }
          : null,
        sectionsCount: course.sections.length,
        totalLectures,
        publishedLectures: totalLectures,
        totalDuration,
        completedLectures,
        progressPercentage,
        lastWatchedLecture,
      };
    });

    return NextResponse.json(
      { courses: processedCourses },
      {
        headers: {
          "Cache-Control": "private, no-cache, no-store, max-age=0, must-revalidate",
        },
      }
    );
  } catch (error) {
    console.error("Courses list fetch error:", error);
    return NextResponse.json({ error: "Failed to fetch courses" }, { status: 500 });
  }
}
