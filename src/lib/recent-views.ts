import { prisma } from "@/lib/db";
import { resolveCoursePresentation, CoursePresentation, UserContext } from "@/lib/presentation-resolver";

const MAX_RECENT_VIEWS_BOUND = 10;

/**
 * Records a course view for an authenticated user.
 * Bounded: keeps at most 10 most recent entries per student.
 */
export async function recordCourseView(userId: string, courseId: string): Promise<void> {
  try {
    const now = new Date();

    // 1. Upsert recently viewed entry
    await prisma.recentlyViewedCourse.upsert({
      where: {
        userId_courseId: {
          userId,
          courseId,
        },
      },
      update: { viewedAt: now },
      create: {
        userId,
        courseId,
        viewedAt: now,
      },
    });

    // 2. Bound to latest 10: delete any older views beyond the 10th
    const allUserViews = await prisma.recentlyViewedCourse.findMany({
      where: { userId },
      select: { id: true },
      orderBy: { viewedAt: "desc" },
    });

    if (allUserViews.length > MAX_RECENT_VIEWS_BOUND) {
      const idsToDelete = allUserViews.slice(MAX_RECENT_VIEWS_BOUND).map((v) => v.id);
      await prisma.recentlyViewedCourse.deleteMany({
        where: { id: { in: idsToDelete } },
      });
    }
  } catch (err) {
    console.warn("Failed to record course view:", err);
  }
}

/**
 * Retrieves the student's recently viewed courses as resolved CoursePresentations.
 */
export async function getRecentlyViewedCourses(
  userId: string,
  userContext: UserContext = {}
): Promise<CoursePresentation[]> {
  try {
    const views = await prisma.recentlyViewedCourse.findMany({
      where: { userId },
      include: {
        course: {
          include: {
            categoryRel: true,
            courseTags: { include: { tag: true } },
            sections: { include: { lectures: true } },
            accessRules: { include: { tier: true } },
            reviews: { where: { status: "PUBLISHED" } },
          },
        },
      },
      orderBy: { viewedAt: "desc" },
      take: MAX_RECENT_VIEWS_BOUND,
    });

    const presentations: CoursePresentation[] = [];
    for (const v of views) {
      if (v.course && v.course.status === "PUBLISHED") {
        const pres = await resolveCoursePresentation(v.course, {
          ...userContext,
          userId,
        });
        presentations.push(pres);
      }
    }
    return presentations;
  } catch (err) {
    console.warn("Failed to fetch recently viewed courses:", err);
    return [];
  }
}
