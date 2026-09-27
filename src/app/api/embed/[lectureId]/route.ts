import { isPlatformStaffRole } from "@/lib/types";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser, checkLectureEntitlement } from "@/lib/auth-server";
import { extractGoogleDriveId, extractYouTubeId, extractVimeoId, extractBunnyVideoId } from "@/lib/video-providers";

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

    const { searchParams } = new URL(req.url);
    const requestedProvider = searchParams.get("provider"); // "bunny" | "google-drive"

    const { videoProvider, videoUrl, videoMetadata } = lecture;
    const lectureAny = lecture as any;

    // Detect available sources for this lecture
    const googleId = lectureAny.googleDriveId || extractGoogleDriveId(videoUrl);
    const hasGoogle = Boolean(googleId || (videoProvider === "google-drive" && videoUrl));

    let bunnyId = lectureAny.bunnyVideoId;
    let bunnyLib = lectureAny.bunnyLibraryId || process.env.BUNNY_STREAM_LIBRARY_ID || "";
    if (!bunnyId && videoProvider === "bunny") {
      const extracted = extractBunnyVideoId(videoUrl);
      bunnyId = extracted?.videoId || (videoUrl.includes("mediadelivery.net") ? videoUrl : null);
      if (extracted?.libraryId) bunnyLib = extracted.libraryId;
    }
    if (!bunnyId && videoMetadata) {
      try {
        const meta = JSON.parse(videoMetadata);
        bunnyId = meta.bunnyVideoId || meta.bunny?.videoId || (meta.provider === "bunny" ? meta.videoId : null);
        if (meta.bunnyLibraryId || meta.bunny?.libraryId) bunnyLib = meta.bunnyLibraryId || meta.bunny.libraryId;
      } catch {}
    }
    const hasBunny = Boolean(bunnyId);

    // Resolve provider: explicit request -> default to Bunny if available -> default to Google if available
    let activeProvider = requestedProvider;
    if (!activeProvider) {
      if (hasBunny) activeProvider = "bunny";
      else if (hasGoogle) activeProvider = "google-drive";
      else activeProvider = videoProvider;
    }

    if (activeProvider === "bunny") {
      if (!hasBunny || !bunnyId) {
        return NextResponse.json({ error: "Bunny Stream source unavailable for this lecture." }, { status: 404 });
      }
      const embedUrl = bunnyLib
        ? `https://iframe.mediadelivery.net/embed/${bunnyLib}/${bunnyId}?autoplay=false&preload=true&responsive=true`
        : `https://iframe.mediadelivery.net/play/${bunnyId}`;
      return NextResponse.redirect(embedUrl, 307);
    }

    if (activeProvider === "google-drive") {
      if (!hasGoogle || !googleId) {
        return NextResponse.json({ error: "Google Drive source unavailable for this lecture." }, { status: 404 });
      }
      return NextResponse.redirect(`https://drive.google.com/file/d/${googleId}/preview`, 307);
    }

    if (activeProvider === "youtube") {
      const ytId = extractYouTubeId(videoUrl);
      if (!ytId) {
        return NextResponse.json({ error: "Invalid YouTube configuration" }, { status: 400 });
      }
      return NextResponse.redirect(`https://www.youtube-nocookie.com/embed/${ytId}?rel=0&modestbranding=1`, 307);
    }

    if (activeProvider === "vimeo") {
      const vimeoId = extractVimeoId(videoUrl);
      if (!vimeoId) {
        return NextResponse.json({ error: "Invalid Vimeo configuration" }, { status: 400 });
      }
      return NextResponse.redirect(`https://player.vimeo.com/video/${vimeoId}`, 307);
    }

    if (!videoUrl) {
      return NextResponse.json({ error: "No video configured" }, { status: 404 });
    }

    // Direct stream
    return NextResponse.redirect(videoUrl, 307);
  } catch (error) {
    console.error("Embed route error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
