import { isPlatformStaffRole } from "@/lib/types";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser, checkLectureEntitlement } from "@/lib/auth-server";
import { extractGoogleDriveId, extractYouTubeId, extractVimeoId } from "@/lib/video-providers";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ lectureId: string }> }
) {
  const { user, error: authError } = await requireActiveUser();
  if (authError || !user) {
    if (authError === "ACCOUNT_PENDING") {
      return NextResponse.json({ error: "Your account is pending administrator approval." }, { status: 403 });
    }
    if (authError === "ACCOUNT_SUSPENDED") {
      return NextResponse.json({ error: "Your account has been suspended." }, { status: 403 });
    }
    if (authError === "ACCOUNT_REJECTED") {
      return NextResponse.json({ error: "Your account application was rejected." }, { status: 403 });
    }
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

    // Security: Strict course entitlement check
    const entitlement = await checkLectureEntitlement(user.id, lectureId, user.role);
    if (!entitlement.hasAccess) {
      return NextResponse.json(
        {
          error: "Course enrollment required",
          reason: entitlement.reason || "NOT_ENROLLED",
        },
        { status: 403 }
      );
    }

    // Security check for published status
    if (!isPlatformStaffRole(user.role)) {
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
