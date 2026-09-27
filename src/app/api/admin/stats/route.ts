import { isPlatformStaffRole } from "@/lib/types";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";

export async function GET() {
  const session = await getSession();
  if (!session || !isPlatformStaffRole(session.role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const [coursesCount, sectionsCount, lectures, recentCourses, recentProgress] =
      await Promise.all([
        prisma.course.count(),
        prisma.section.count(),
        prisma.lecture.findMany({
          select: { duration: true, status: true },
        }),
        prisma.course.findMany({
          orderBy: { updatedAt: "desc" },
          take: 5,
          include: {
            _count: {
              select: { sections: true },
            },
          },
        }),
        prisma.progress.findMany({
          orderBy: { lastWatchedAt: "desc" },
          take: 8,
          include: {
            lecture: {
              select: {
                id: true,
                title: true,
                duration: true,
                section: {
                  select: {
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
            },
            user: {
              select: {
                id: true,
                name: true,
                role: true,
              },
            },
          },
        }),
      ]);

    const totalLecturesCount = lectures.length;
    const totalDurationSeconds = lectures.reduce((acc, l) => acc + (l.duration || 0), 0);

    return NextResponse.json({
      totalCourses: coursesCount,
      totalSections: sectionsCount,
      totalLectures: totalLecturesCount,
      totalDurationSeconds,
      recentCourses,
      recentActivity: recentProgress.map((p) => ({
        id: p.id,
        userRole: p.user.role,
        userName: p.user.name,
        lectureTitle: p.lecture.title,
        sectionTitle: p.lecture.section.title,
        courseTitle: p.lecture.section.course.title,
        courseSlug: p.lecture.section.course.slug,
        currentPosition: p.currentPosition,
        duration: p.duration || p.lecture.duration,
        completed: p.completed,
        lastWatchedAt: p.lastWatchedAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error("Admin stats error:", error);
    return NextResponse.json({ error: "Failed to fetch stats" }, { status: 500 });
  }
}
