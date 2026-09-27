import { isPlatformStaffRole } from "@/lib/types";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser, checkLectureEntitlement } from "@/lib/auth-server";
import { extractGoogleDriveId } from "@/lib/video-providers";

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

    // Security: Student cannot access unpublished courses, sections, or lectures
    if (!isPlatformStaffRole(user.role)) {
      const isLecturePub = lecture.status?.toUpperCase() === "PUBLISHED";
      const isSectionPub = lecture.section.status?.toUpperCase() === "PUBLISHED";
      const isCoursePub = lecture.section.course.status?.toUpperCase() === "PUBLISHED";

      if (!isLecturePub || !isSectionPub || !isCoursePub) {
        return NextResponse.json({ error: "Lecture not available" }, { status: 404 });
      }
    }

    const urlObj = new URL(req.url);
    const requestedQuality = urlObj.searchParams.get("quality");

    let sourceUrl = lecture.videoUrl;
    let effectiveProvider = lecture.videoProvider;

    // Check if videoMetadata specifies quality renditions
    if (requestedQuality && requestedQuality !== "auto" && lecture.videoMetadata) {
      try {
        const meta = JSON.parse(lecture.videoMetadata);
        if (meta.qualities && meta.qualities[requestedQuality]) {
          sourceUrl = meta.qualities[requestedQuality];
          if (sourceUrl.includes("drive.google.com")) {
            effectiveProvider = "google-drive";
          } else {
            effectiveProvider = "direct";
          }
        }
      } catch {
        // Fallback to primary sourceUrl
      }
    }

    if (!sourceUrl) {
      return NextResponse.json({ error: "No video configured" }, { status: 404 });
    }

    // 1. Google Drive resolution
    if (effectiveProvider === "google-drive") {
      const fileId = extractGoogleDriveId(sourceUrl);
      if (!fileId) {
        return NextResponse.json({ error: "Invalid Google Drive video configuration" }, { status: 400 });
      }
      sourceUrl = `https://drive.usercontent.google.com/download?id=${fileId}&export=download&confirm=t`;
    }

    // 2. Prepare request with client's Range header for video seeking
    const clientRange = req.headers.get("range");
    const fetchHeaders: Record<string, string> = {};
    if (clientRange) {
      fetchHeaders["Range"] = clientRange;
    }

    // Stream directly from target source without buffering huge video in memory
    const remoteRes = await fetch(sourceUrl, {
      method: "GET",
      headers: fetchHeaders,
    });

    if (!remoteRes.ok && remoteRes.status !== 206) {
      console.error(`Upstream video stream error from ${sourceUrl}: ${remoteRes.status} ${remoteRes.statusText}`);
      return NextResponse.json(
        { error: "Video source currently unreachable or permissions restricted" },
        { status: 502 }
      );
    }

    const responseHeaders = new Headers();
    responseHeaders.set("Content-Type", remoteRes.headers.get("content-type") || "video/mp4");
    responseHeaders.set("Accept-Ranges", "bytes");
    responseHeaders.set("Content-Disposition", "inline");
    responseHeaders.set("Cache-Control", "private, no-cache, no-store, max-age=0, must-revalidate");
    responseHeaders.set("X-Content-Type-Options", "nosniff");

    const contentRange = remoteRes.headers.get("content-range");
    if (contentRange) {
      responseHeaders.set("Content-Range", contentRange);
    }

    const contentLength = remoteRes.headers.get("content-length");
    if (contentLength) {
      responseHeaders.set("Content-Length", contentLength);
    }

    const status = remoteRes.status === 206 ? 206 : 200;

    return new NextResponse(remoteRes.body, {
      status,
      headers: responseHeaders,
    });
  } catch (error) {
    console.error("Video proxy streaming error:", error);
    return NextResponse.json({ error: "Internal video streaming error" }, { status: 500 });
  }
}
