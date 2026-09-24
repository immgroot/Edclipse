import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(
  req: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { slug } = await params;

  try {
    const course = await prisma.course.findUnique({
      where: { slug },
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
              include: {
                attachments: true,
              },
            },
          },
        },
      },
    });

    if (!course || course.status?.toUpperCase() !== "PUBLISHED") {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }

    // Get student progress for this course's lectures
    const lectureIds = course.sections.flatMap((s) => s.lectures.map((l) => l.id));
    const userProgress = await prisma.progress.findMany({
      where: {
        userId: session.userId,
        lectureId: { in: lectureIds },
      },
    });

    const progressMap = new Map(userProgress.map((p) => [p.lectureId, p]));

    // Get user bookmarks for this course
    const bookmarks = await prisma.bookmark.findMany({
      where: {
        userId: session.userId,
        courseId: course.id,
      },
    });
    const bookmarkSet = new Set(bookmarks.map((b) => b.lectureId));

    let totalDuration = 0;
    let totalLectures = 0;
    let completedLectures = 0;
    let lastWatchedLecture = null;
    let mostRecentTimestamp = 0;

    const sectionsWithProgress = course.sections.map((section) => {
      let sectionDuration = 0;
      let sectionCompletedLectures = 0;

      const lectures = section.lectures.map((lecture) => {
        totalLectures++;
        totalDuration += lecture.duration || 0;
        sectionDuration += lecture.duration || 0;

        const p = progressMap.get(lecture.id);
        const isCompleted = p ? p.completed : false;
        if (isCompleted) {
          completedLectures++;
          sectionCompletedLectures++;
        }

        if (p && p.lastWatchedAt.getTime() > mostRecentTimestamp) {
          mostRecentTimestamp = p.lastWatchedAt.getTime();
          lastWatchedLecture = {
            id: lecture.id,
            title: lecture.title,
            currentPosition: p.currentPosition,
            duration: p.duration || lecture.duration,
          };
        }

        // For privacy, mask Google Drive / direct video links for students
        const isGoogleDriveOrDirect =
          lecture.videoProvider === "google-drive" || lecture.videoProvider === "direct";
        const maskedVideoUrl =
          session.role !== "ADMIN" && isGoogleDriveOrDirect
            ? `/api/video/${lecture.id}`
            : lecture.videoUrl;
        const maskedEmbedUrl =
          session.role !== "ADMIN" && isGoogleDriveOrDirect
            ? `/api/embed/${lecture.id}`
            : `/api/embed/${lecture.id}`;

        // Mask attachment URLs to secure authenticated endpoint
        const safeAttachments = lecture.attachments.map((att) => ({
          ...att,
          fileUrl: `/api/attachments/${att.id}`,
        }));

        return {
          id: lecture.id,
          sectionId: lecture.sectionId,
          title: lecture.title,
          description: lecture.description,
          videoProvider: lecture.videoProvider,
          videoUrl: maskedVideoUrl,
          embedUrl: maskedEmbedUrl,
          videoMetadata: lecture.videoMetadata,
          duration: lecture.duration,
          sortOrder: lecture.sortOrder,
          status: lecture.status,
          attachments: safeAttachments,
          isBookmarked: bookmarkSet.has(lecture.id),
          progress: p
            ? {
                currentPosition: p.currentPosition,
                duration: p.duration,
                completed: p.completed,
                lastWatchedAt: p.lastWatchedAt.toISOString(),
              }
            : null,
        };
      });

      return {
        id: section.id,
        courseId: section.courseId,
        title: section.title,
        description: section.description,
        sortOrder: section.sortOrder,
        totalDuration: sectionDuration,
        totalLectures: lectures.length,
        completedLectures: sectionCompletedLectures,
        lectures,
      };
    });

    const progressPercentage =
      totalLectures > 0 ? Math.round((completedLectures / totalLectures) * 100) : 0;

    return NextResponse.json(
      {
        course: {
          id: course.id,
          title: course.title,
          slug: course.slug,
          description: course.description,
          thumbnailUrl: course.thumbnailUrl,
          category: course.category,
          tags: course.tags,
          sortOrder: course.sortOrder,
          totalDuration,
          totalLectures,
          completedLectures,
          progressPercentage,
          lastWatchedLecture,
          sections: sectionsWithProgress,
        },
      },
      {
        headers: {
          "Cache-Control": "private, no-cache, no-store, max-age=0, must-revalidate",
        },
      }
    );
  } catch (error) {
    console.error("Course fetch error:", error);
    return NextResponse.json({ error: "Failed to load course details" }, { status: 500 });
  }
}
