import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { extractGoogleDriveId, extractYouTubeId, extractVimeoId } from "@/lib/video-providers";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ lectureId: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { lectureId } = await params;

  try {
    const lecture = await prisma.lecture.findUnique({
      where: { id: lectureId },
      include: {
        section: {
          include: {
            course: true,
          },
        },
      },
    });

    if (!lecture) {
      return NextResponse.json({ error: "Lecture not found" }, { status: 404 });
    }

    // Security check for published status
    if (session.role !== "ADMIN") {
      const isLecturePub = lecture.status?.toUpperCase() === "PUBLISHED";
      const isSectionPub = lecture.section.status?.toUpperCase() === "PUBLISHED";
      const isCoursePub = lecture.section.course.status?.toUpperCase() === "PUBLISHED";

      if (!isLecturePub || !isSectionPub || !isCoursePub) {
        return NextResponse.json({ error: "Lecture not available" }, { status: 404 });
      }
    }

    const { videoProvider, videoUrl } = lecture;
    if (!videoUrl) {
      return NextResponse.json({ error: "No video configured" }, { status: 404 });
    }

    if (videoProvider === "google-drive") {
      const fileId = extractGoogleDriveId(videoUrl);
      if (!fileId) {
        return NextResponse.json({ error: "Invalid Google Drive configuration" }, { status: 400 });
      }
      return NextResponse.redirect(`https://drive.google.com/file/d/${fileId}/preview`, 307);
    }

    if (videoProvider === "youtube") {
      const ytId = extractYouTubeId(videoUrl);
      if (!ytId) {
        return NextResponse.json({ error: "Invalid YouTube configuration" }, { status: 400 });
      }
      return NextResponse.redirect(`https://www.youtube-nocookie.com/embed/${ytId}?rel=0&modestbranding=1`, 307);
    }

    if (videoProvider === "vimeo") {
      const vimeoId = extractVimeoId(videoUrl);
      if (!vimeoId) {
        return NextResponse.json({ error: "Invalid Vimeo configuration" }, { status: 400 });
      }
      return NextResponse.redirect(`https://player.vimeo.com/video/${vimeoId}`, 307);
    }

    // Direct stream
    return NextResponse.redirect(videoUrl, 307);
  } catch (error) {
    console.error("Embed route error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
