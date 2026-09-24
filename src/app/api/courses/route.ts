import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    // Only published courses for students, excluding archived
    const courses = await prisma.course.findMany({
      where: {
        status: "PUBLISHED",
      },
      orderBy: {
        sortOrder: "asc",
      },
      include: {
        sections: {
          where: {
            status: "PUBLISHED",
          },
          orderBy: {
            sortOrder: "asc",
          },
          include: {
            lectures: {
              where: {
                status: "PUBLISHED",
              },
              orderBy: {
                sortOrder: "asc",
              },
            },
          },
        },
      },
    });

    // Fetch user progress for all published lectures
    const userProgress = await prisma.progress.findMany({
      where: {
        userId: session.userId,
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

    const progressMap = new Map<string, (typeof userProgress)[0]>();
    for (const p of userProgress) {
      progressMap.set(p.lectureId, p);
    }

    // Process courses with computed stats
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

      // Find the most recently watched lecture in this course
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
        // Fallback to first lecture if never watched
        const first = allCourseLectures[0];
        lastWatchedLecture = {
          id: first.id,
          title: first.title,
          sectionTitle: first.sectionTitle,
          currentPosition: 0,
          duration: first.duration,
        };
      }

      return {
        id: course.id,
        title: course.title,
        slug: course.slug,
        description: course.description,
        thumbnailUrl: course.thumbnailUrl,
        category: course.category,
        tags: course.tags,
        sortOrder: course.sortOrder,
        sectionsCount: course.sections.length,
        totalLectures,
        totalDuration,
        completedLectures,
        progressPercentage,
        lastWatchedLecture,
      };
    });

    // Determine the global "Continue Learning" top course (most recently watched)
    let heroContinueCourse = null;
    const mostRecentProgress = userProgress[0];
    if (mostRecentProgress) {
      const match = processedCourses.find(
        (c) => c.id === mostRecentProgress.lecture.section.courseId
      );
      if (match) {
        heroContinueCourse = {
          ...match,
          lastWatchedLecture: {
            id: mostRecentProgress.lecture.id,
            title: mostRecentProgress.lecture.title,
            sectionTitle: mostRecentProgress.lecture.section.title,
            currentPosition: mostRecentProgress.currentPosition,
            duration: mostRecentProgress.duration || mostRecentProgress.lecture.duration,
          },
        };
      }
    } else if (processedCourses.length > 0) {
      heroContinueCourse = processedCourses[0];
    }

    return NextResponse.json({
      courses: processedCourses,
      heroContinueCourse,
    });
  } catch (error) {
    console.error("Courses fetch error:", error);
    return NextResponse.json({ error: "Failed to fetch courses" }, { status: 500 });
  }
}
