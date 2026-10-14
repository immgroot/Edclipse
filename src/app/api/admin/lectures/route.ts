import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffCapability40, hasStaffCapability40 } from "@/lib/permissions/service-4-0";
import { createAuditLog } from "@/lib/auth-server";
import { isValidBunnyVideoId } from "@/lib/bunny";
import { extractBunnyVideoId } from "@/lib/video-providers";

export async function POST(req: Request) {
  const auth = await requireStaffCapability40("content.curriculum.lectures.create");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json();
    const {
      sectionId,
      title,
      description,
      videoProvider = "bunny",
      videoUrl,
      bunnyVideoId,
      bunnyLibraryId,
      duration,
      thumbnailUrl,
      status,
    } = body;

    const trimmedTitle = typeof title === "string" ? title.trim() : "";
    if (!sectionId || !trimmedTitle) {
      return NextResponse.json(
        { error: "Section and lecture title are required." },
        { status: 400 }
      );
    }

    const trimmedVideoUrl = typeof videoUrl === "string" ? videoUrl.trim() : "";
    const rawBunnyVideoId =
      typeof bunnyVideoId === "string" && bunnyVideoId.trim() ? bunnyVideoId.trim() : null;

    // Detect Bunny video references within videoUrl (legacy embed or player URL)
    const urlExtracted = trimmedVideoUrl ? extractBunnyVideoId(trimmedVideoUrl) : null;

    // Check for conflicting videoUrl and bunnyVideoId payloads
    if (rawBunnyVideoId && urlExtracted?.videoId) {
      if (rawBunnyVideoId.toLowerCase() !== urlExtracted.videoId.toLowerCase()) {
        await createAuditLog({
          action: "SECURITY_SUSPICIOUS_PAYLOAD",
          userId: auth.user.id,
          adminId: auth.user.id,
          metadata: {
            endpoint: "POST /api/admin/lectures",
            reason: "Conflicting videoUrl and bunnyVideoId payloads",
            bunnyVideoId: rawBunnyVideoId,
            urlExtractedVideoId: urlExtracted.videoId,
          },
        });
        return NextResponse.json(
          { error: "Conflicting videoUrl and bunnyVideoId provided. Both reference different Bunny video identifiers." },
          { status: 400 }
        );
      }
    }

    // Resolve target Bunny video identifier
    const resolvedBunnyVideoId: string | null = rawBunnyVideoId || urlExtracted?.videoId || null;

    if (resolvedBunnyVideoId) {
      if (!isValidBunnyVideoId(resolvedBunnyVideoId)) {
        await createAuditLog({
          action: "SECURITY_INVALID_INPUT",
          userId: auth.user.id,
          adminId: auth.user.id,
          metadata: {
            endpoint: "POST /api/admin/lectures",
            reason: "Invalid Bunny video GUID format",
            attemptedVideoId: resolvedBunnyVideoId,
          },
        });
        return NextResponse.json(
          { error: "Invalid Bunny video GUID format. Expected standard UUID (8-4-4-4-12 hex format)." },
          { status: 400 }
        );
      }

      // Enforce content.curriculum.video.link capability regardless of whether GUID came from bunnyVideoId or videoUrl
      const canLink = await hasStaffCapability40(auth.user.id, "content.curriculum.video.link");
      if (!canLink) {
        await createAuditLog({
          action: "SECURITY_UNAUTHORIZED_VIDEO_ACTION",
          userId: auth.user.id,
          adminId: auth.user.id,
          metadata: {
            endpoint: "POST /api/admin/lectures",
            attemptedAction: "LINK_VIDEO",
            bunnyVideoId: resolvedBunnyVideoId,
            reason: "Missing content.curriculum.video.link capability",
          },
        });
        return NextResponse.json(
          { error: "Access denied. You lack required capability: content.curriculum.video.link to link video assets." },
          { status: 403 }
        );
      }
    }

    // Require either a videoUrl or a valid bunnyVideoId
    if (!trimmedVideoUrl && !resolvedBunnyVideoId) {
      return NextResponse.json(
        { error: "Lecture video URL or Bunny Video GUID is required." },
        { status: 400 }
      );
    }

    const resolvedLibraryId =
      bunnyLibraryId && typeof bunnyLibraryId === "string" && bunnyLibraryId.trim()
        ? bunnyLibraryId.trim()
        : urlExtracted?.libraryId
        ? urlExtracted.libraryId
        : resolvedBunnyVideoId
        ? process.env.BUNNY_STREAM_LIBRARY_ID?.trim() || null
        : null;

    const count = await prisma.lecture.count({
      where: { sectionId },
    });

    const parsedDuration =
      typeof duration === "number"
        ? Math.max(0, duration)
        : typeof duration === "string"
        ? parseInt(duration, 10) || 0
        : 0;

    const finalVideoUrl =
      trimmedVideoUrl ||
      (resolvedBunnyVideoId ? `/api/video/${resolvedBunnyVideoId}` : "");

    const lecture = await prisma.lecture.create({
      data: {
        sectionId,
        title: trimmedTitle,
        description: typeof description === "string" ? description.trim() || null : null,
        videoProvider: videoProvider || "bunny",
        videoUrl: finalVideoUrl,
        bunnyVideoId: resolvedBunnyVideoId,
        bunnyLibraryId: resolvedLibraryId,
        duration: parsedDuration,
        thumbnailUrl: typeof thumbnailUrl === "string" ? thumbnailUrl.trim() || null : null,
        status: status || "PUBLISHED",
        sortOrder: count + 1,
      },
    });

    await createAuditLog({
      action: "CONTENT_LECTURE_CREATE",
      userId: auth.user.id,
      adminId: auth.user.id,
      metadata: {
        lectureId: lecture.id,
        sectionId: lecture.sectionId,
        title: lecture.title,
        bunnyVideoId: lecture.bunnyVideoId,
        bunnyLibraryId: lecture.bunnyLibraryId,
        videoProvider: lecture.videoProvider,
      },
    });

    return NextResponse.json({ success: true, lecture });
  } catch (error) {
    console.error("Lecture create error:", error);
    return NextResponse.json({ error: "Failed to create lecture" }, { status: 500 });
  }
}
