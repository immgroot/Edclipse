import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/db";
import {
  requireStaffCapability40,
  hasStaffCapability40,
  requireStaffAnyCapability40,
} from "@/lib/permissions/service-4-0";
import { requireDesktopStaff } from "@/lib/desktop-auth";
import { createAuditLog } from "@/lib/auth-server";
import {
  isBunnyConfigured,
  isValidBunnyVideoId,
  listBunnyCaptions,
  uploadBunnyCaption,
  deleteBunnyCaption,
  fetchBunnyCaptionFile,
} from "@/lib/bunny";
import {
  parseAndValidateSubtitle,
  encodeVttToBase64,
  isValidLanguageCode,
  isValidTrackLabel,
} from "@/lib/subtitles";
import {
  generateHardenedConfirmationToken,
  validateHardenedConfirmationToken,
  markConfirmationTokenUsed,
} from "@/lib/subtitle-tokens";

export const dynamic = "force-dynamic";

/**
 * Resolves lecture and validates attached Bunny Stream video GUID.
 */
async function resolveLectureAndVideo(lectureId: string) {
  const lecture = await prisma.lecture.findUnique({
    where: { id: lectureId },
    include: {
      section: {
        include: {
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
  });

  if (!lecture) {
    return { error: "Lecture not found.", status: 404, lecture: null, bunnyVideoId: null };
  }

  const bunnyVideoId = lecture.bunnyVideoId?.trim();
  if (!bunnyVideoId || !isValidBunnyVideoId(bunnyVideoId)) {
    return {
      error: "Lecture does not have a valid Bunny Stream video attached.",
      status: 400,
      lecture,
      bunnyVideoId: null,
    };
  }

  return { error: null, status: 200, lecture, bunnyVideoId };
}

/**
 * Resolves all lectures sharing the same Bunny video GUID and checks confirmation token.
 */
async function checkSharedGuidStatus(
  bunnyVideoId: string,
  currentLectureId: string,
  userId: string,
  confirmShared: boolean = false,
  clientConfirmationToken?: string,
  action: "upload" | "delete" = "upload",
  srclang: string = "default"
) {
  const linkedLectures = await prisma.lecture.findMany({
    where: {
      bunnyVideoId: {
        equals: bunnyVideoId,
        mode: "insensitive",
      },
    },
    select: {
      id: true,
      title: true,
      section: {
        select: {
          id: true,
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
    orderBy: { id: "asc" },
  });

  const isShared = linkedLectures.length > 1;
  const linkedIds = linkedLectures.map((l) => l.id);

  // Generate fresh hardened confirmation token if shared
  const freshConfirmationToken = isShared
    ? generateHardenedConfirmationToken({
        bunnyVideoId,
        lectureIds: linkedIds,
        userId,
        action,
        srclang,
      })
    : "";

  const canViewCourses = await hasStaffCapability40(userId, "content.courses.view");
  const affectedLectures = linkedLectures.map((l) => ({
    lectureId: l.id,
    lectureTitle: canViewCourses ? l.title : "Restricted Lecture",
    sectionId: l.section?.id || "",
    sectionTitle: canViewCourses ? (l.section?.title || "Untitled Section") : "Restricted Section",
    courseId: l.section?.course?.id || "",
    courseTitle: canViewCourses ? (l.section?.course?.title || "Untitled Course") : "Restricted Course",
    courseSlug: canViewCourses ? (l.section?.course?.slug || "") : "restricted",
    isCurrentLecture: l.id === currentLectureId,
  }));

  // If shared across multiple lectures and not confirmed
  if (isShared && !confirmShared) {
    return {
      isShared: true,
      confirmed: false,
      stale: false,
      sharedCount: linkedLectures.length,
      affectedLectures,
      confirmationToken: freshConfirmationToken,
    };
  }

  // If confirmed, validate the token cryptographically
  if (isShared && confirmShared) {
    const validation = validateHardenedConfirmationToken({
      token: clientConfirmationToken || "",
      bunnyVideoId,
      lectureIds: linkedIds,
      userId,
      action,
      srclang,
    });

    if (!validation.valid) {
      return {
        isShared: true,
        confirmed: false,
        stale: true,
        reason: validation.reason,
        code: validation.code || "STALE_SHARED_CONFIRMATION",
        sharedCount: linkedLectures.length,
        affectedLectures,
        confirmationToken: freshConfirmationToken,
      };
    }
  }

  return {
    isShared,
    confirmed: true,
    stale: false,
    sharedCount: linkedLectures.length,
    affectedLectures,
    confirmationToken: freshConfirmationToken,
  };
}

/**
 * GET /api/admin/curriculum/lectures/[id]/subtitles
 * Lists subtitle tracks for the lecture's Bunny video.
 * If ?srclang=xx is passed, retrieves the parsed cues/VTT file for preview or editing.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  let auth: any;
  if (req.headers.get("authorization")?.startsWith("Bearer ")) {
    auth = await requireDesktopStaff(req, "content.curriculum.view");
  } else {
    auth = await requireStaffAnyCapability40([
      "content.curriculum.subtitles.manage",
      "content.curriculum.lectures.edit",
      "content.courses.view",
    ]);
  }

  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id: lectureId } = await params;
  const resolved = await resolveLectureAndVideo(lectureId);
  if (resolved.error || !resolved.bunnyVideoId) {
    return NextResponse.json({ error: resolved.error }, { status: resolved.status });
  }

  const { searchParams } = new URL(req.url);
  const targetSrclang = searchParams.get("srclang")?.trim().toLowerCase();

  // If specific track content is requested for editing / preview
  if (targetSrclang) {
    if (!isValidLanguageCode(targetSrclang)) {
      return NextResponse.json(
        { error: "Invalid language code format.", code: "INVALID_LANGUAGE_CODE" },
        { status: 400 }
      );
    }

    const fileResult = await fetchBunnyCaptionFile(resolved.bunnyVideoId, targetSrclang);
    if (!fileResult.success || !fileResult.vttContent) {
      return NextResponse.json(
        { error: fileResult.error || "Failed to fetch subtitle file.", code: "SUBTITLE_NOT_FOUND" },
        { status: fileResult.httpStatus || 404 }
      );
    }

    const parsed = parseAndValidateSubtitle(fileResult.vttContent);
    return NextResponse.json({
      success: true,
      videoId: resolved.bunnyVideoId,
      srclang: targetSrclang,
      vttContent: fileResult.vttContent,
      cues: parsed.parsed?.cues || [],
      cueCount: parsed.parsed?.cueCount || 0,
      totalDuration: parsed.parsed?.totalDuration || 0,
    });
  }

  // Otherwise, list tracks and shared GUID metadata
  const listResult = await listBunnyCaptions(resolved.bunnyVideoId);
  if (!listResult.success) {
    return NextResponse.json(
      { error: listResult.error, code: listResult.code },
      { status: listResult.httpStatus || 502 }
    );
  }

  const sharedStatus = await checkSharedGuidStatus(
    resolved.bunnyVideoId,
    lectureId,
    auth.user.id
  );

  return NextResponse.json({
    success: true,
    lectureId,
    lectureTitle: resolved.lecture.title,
    bunnyVideoId: resolved.bunnyVideoId,
    isShared: sharedStatus.isShared,
    sharedCount: sharedStatus.sharedCount,
    affectedLectures: sharedStatus.affectedLectures,
    confirmationToken: sharedStatus.confirmationToken,
    captions: listResult.captions,
  });
}

/**
 * POST /api/admin/curriculum/lectures/[id]/subtitles
 * Uploads a new caption track or updates an existing track from a .vtt/.srt file or raw text cues.
 * Strictly enforces content.curriculum.subtitles.manage and shared GUID safeguards.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: lectureId } = await params;
  let auth: any;
  if (req.headers.get("authorization")?.startsWith("Bearer ")) {
    auth = await requireDesktopStaff(req, "content.curriculum.subtitles.manage");
  } else {
    auth = await requireStaffCapability40("content.curriculum.subtitles.manage");
  }
  if (!auth.authorized) {
    await createAuditLog({
      action: "SECURITY_UNAUTHORIZED_ACCESS",
      userId: auth.user?.id || null,
      adminId: auth.user?.id || null,
      metadata: {
        endpoint: "POST /api/admin/curriculum/lectures/[id]/subtitles",
        attemptedAction: "SUBTITLE_UPLOAD",
        reason: auth.error || "Missing content.curriculum.subtitles.manage capability",
        lectureId,
      },
    });
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const resolved = await resolveLectureAndVideo(lectureId);
  if (resolved.error || !resolved.bunnyVideoId) {
    return NextResponse.json({ error: resolved.error }, { status: resolved.status });
  }

  let srclang = "";
  let label = "";
  let rawSubtitleText = "";
  let confirmShared = false;
  let clientConfirmationToken = "";

  const contentType = req.headers.get("content-type") || "";
  const { searchParams } = new URL(req.url);
  const querySrclang = searchParams.get("srclang")?.trim().toLowerCase() || "";
  const queryLabel = searchParams.get("label")?.trim() || "";
  const queryConfirmShared = searchParams.get("confirmShared") === "true";
  const queryConfirmationToken = searchParams.get("confirmationToken")?.trim() || "";

  if (contentType.includes("multipart/form-data")) {
    const formData = await req.formData();
    srclang = (formData.get("srclang") as string || querySrclang).trim().toLowerCase();
    label = (formData.get("label") as string || queryLabel).trim();
    confirmShared = formData.get("confirmShared") === "true" || queryConfirmShared;
    clientConfirmationToken = (formData.get("confirmationToken") as string || queryConfirmationToken).trim();

    const file = formData.get("file") as File | null;
    if (!file) {
      return NextResponse.json({ error: "Subtitle file is required.", code: "MISSING_FILE" }, { status: 400 });
    }

    if (file.size > 2 * 1024 * 1024) {
      return NextResponse.json(
        { error: "Subtitle file exceeds maximum permitted size of 2 MB.", code: "FILE_TOO_LARGE" },
        { status: 400 }
      );
    }

    rawSubtitleText = await file.text();
  } else if (
    contentType.includes("text/vtt") ||
    contentType.includes("text/plain") ||
    contentType.includes("application/x-subrip")
  ) {
    // Direct raw subtitle stream (e.g. Content-Type: text/vtt)
    rawSubtitleText = await req.text();
    srclang = querySrclang || (req.headers.get("x-srclang") || "").trim().toLowerCase();
    label = queryLabel || (req.headers.get("x-label") || "").trim();
    confirmShared = queryConfirmShared || req.headers.get("x-confirm-shared") === "true";
    clientConfirmationToken = queryConfirmationToken || (req.headers.get("x-confirmation-token") || "").trim();
  } else {
    // Default to JSON body parsing
    const body = await req.json().catch(() => ({}));
    srclang = (body.srclang || querySrclang).trim().toLowerCase();
    label = (body.label || queryLabel).trim();
    rawSubtitleText = body.vttContent || body.content || "";
    confirmShared = Boolean(body.confirmShared || queryConfirmShared);
    clientConfirmationToken = (body.confirmationToken || queryConfirmationToken).trim();
  }

  // 1. Validate Language Code
  if (!isValidLanguageCode(srclang)) {
    return NextResponse.json(
      {
        error: "Invalid language code. Must be valid ISO 639 format (e.g. 'en', 'ar', 'es', 'fr', 'en-US').",
        code: "INVALID_LANGUAGE_CODE",
      },
      { status: 400 }
    );
  }

  // 2. Validate Track Label
  if (!label) {
    label = srclang.toUpperCase();
  } else if (!isValidTrackLabel(label)) {
    return NextResponse.json(
      {
        error: "Invalid track label. Must be between 1 and 50 characters.",
        code: "INVALID_TRACK_LABEL",
      },
      { status: 400 }
    );
  }

  // 3. Parse and Validate Subtitle Format (VTT / SRT)
  const validation = parseAndValidateSubtitle(rawSubtitleText);
  if (!validation.valid || !validation.parsed) {
    return NextResponse.json(
      {
        error: "Subtitle format validation failed.",
        code: "INVALID_SUBTITLE_FORMAT",
        validationErrors: validation.errors,
        validationWarnings: validation.warnings,
      },
      { status: 422 }
    );
  }

  // 4. Shared Bunny GUID Collision Guard
  const sharedStatus = await checkSharedGuidStatus(
    resolved.bunnyVideoId,
    lectureId,
    auth.user.id,
    confirmShared,
    clientConfirmationToken,
    "upload",
    srclang
  );

  if (sharedStatus.isShared && !sharedStatus.confirmed) {
    if (sharedStatus.stale) {
      return NextResponse.json(
        {
          error: sharedStatus.reason || "The list of lectures linked to this video has changed. Please review and confirm again.",
          code: sharedStatus.code || "STALE_SHARED_CONFIRMATION",
          sharedCount: sharedStatus.sharedCount,
          affectedLectures: sharedStatus.affectedLectures,
          confirmationToken: sharedStatus.confirmationToken,
        },
        { status: 409 }
      );
    }

    return NextResponse.json(
      {
        error: "This Bunny video is used in multiple lectures. Uploading or modifying captions will update playback across all linked lectures.",
        code: "SHARED_BUNNY_GUID_CONFIRMATION_REQUIRED",
        sharedCount: sharedStatus.sharedCount,
        affectedLectures: sharedStatus.affectedLectures,
        confirmationToken: sharedStatus.confirmationToken,
      },
      { status: 409 }
    );
  }

  // 5. Upload Base64-Encoded WebVTT to Bunny Stream API
  const base64Vtt = encodeVttToBase64(validation.parsed.vttContent);
  const bunnyResult = await uploadBunnyCaption(
    resolved.bunnyVideoId,
    srclang,
    label,
    base64Vtt
  );

  if (!bunnyResult.success) {
    return NextResponse.json(
      { error: bunnyResult.error, code: bunnyResult.code },
      { status: bunnyResult.httpStatus || 502 }
    );
  }

  if (clientConfirmationToken) {
    markConfirmationTokenUsed(clientConfirmationToken);
  }

  // Synchronize Lecture videoMetadata captions array with pessimistic row lock
  try {
    await prisma.$transaction(async (tx) => {
      const linked = await tx.$queryRaw<Array<{ id: string; videoMetadata: string | null }>>`
        SELECT "id", "videoMetadata" FROM "Lecture"
        WHERE LOWER("bunnyVideoId") = LOWER(${resolved.bunnyVideoId})
        FOR UPDATE
      `;
      for (const item of linked) {
        let meta: any = {};
        try { meta = JSON.parse(item.videoMetadata || "{}"); } catch {}
        const existingCaptions = Array.isArray(meta.captions) ? meta.captions : [];
        const updatedCaptions = existingCaptions.filter((c: any) => c.srclang !== srclang);
        updatedCaptions.push({
          srclang,
          label,
          url: `/api/lectures/${item.id}/captions/${encodeURIComponent(srclang)}`,
        });
        meta.captions = updatedCaptions;
        meta.updatedAt = new Date().toISOString();
        await tx.lecture.update({
          where: { id: item.id },
          data: { videoMetadata: JSON.stringify(meta) },
        });
      }
    });
  } catch (err) {
    console.warn("Failed to synchronize lecture videoMetadata captions on upload:", err);
  }

  // 6. Record Audit Log
  await createAuditLog({
    action: "BUNNY_SUBTITLE_UPLOAD",
    userId: auth.user.id,
    adminId: auth.user.id,
    metadata: {
      lectureId,
      bunnyVideoId: resolved.bunnyVideoId,
      srclang,
      label,
      cueCount: validation.parsed.cueCount,
      duration: validation.parsed.totalDuration,
      isShared: sharedStatus.isShared,
      affectedLectureCount: sharedStatus.sharedCount,
    },
  });

  return NextResponse.json({
    success: true,
    message: "Subtitle track uploaded successfully.",
    srclang,
    label,
    cueCount: validation.parsed.cueCount,
    totalDuration: validation.parsed.totalDuration,
    isShared: sharedStatus.isShared,
    affectedLectureCount: sharedStatus.sharedCount,
  });
}

/**
 * PUT /api/admin/curriculum/lectures/[id]/subtitles
 * Replaces or saves edits to an existing caption track.
 */
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  // Uses identical authorization and upload semantics as POST (Bunny Stream uses POST for upsert)
  return POST(req, { params });
}

/**
 * DELETE /api/admin/curriculum/lectures/[id]/subtitles
 * Deletes a caption track by srclang.
 * Strictly enforces content.curriculum.subtitles.manage and shared GUID confirmation.
 */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: lectureId } = await params;
  let auth: any;
  if (req.headers.get("authorization")?.startsWith("Bearer ")) {
    auth = await requireDesktopStaff(req, "content.curriculum.subtitles.manage");
  } else {
    auth = await requireStaffCapability40("content.curriculum.subtitles.manage");
  }
  if (!auth.authorized) {
    await createAuditLog({
      action: "SECURITY_UNAUTHORIZED_ACCESS",
      userId: auth.user?.id || null,
      adminId: auth.user?.id || null,
      metadata: {
        endpoint: "DELETE /api/admin/curriculum/lectures/[id]/subtitles",
        attemptedAction: "SUBTITLE_DELETE",
        reason: auth.error || "Missing content.curriculum.subtitles.manage capability",
        lectureId,
      },
    });
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const resolved = await resolveLectureAndVideo(lectureId);
  if (resolved.error || !resolved.bunnyVideoId) {
    return NextResponse.json({ error: resolved.error }, { status: resolved.status });
  }

  const { searchParams } = new URL(req.url);
  let srclang = searchParams.get("srclang")?.trim().toLowerCase() || "";
  let confirmShared = searchParams.get("confirmShared") === "true";
  let clientConfirmationToken = searchParams.get("confirmationToken")?.trim() || "";

  // Also support JSON body if DELETE has payload
  if (!srclang) {
    const body = await req.json().catch(() => ({}));
    srclang = (body.srclang || "").trim().toLowerCase();
    if (body.confirmShared) confirmShared = Boolean(body.confirmShared);
    if (body.confirmationToken) clientConfirmationToken = String(body.confirmationToken).trim();
  }

  if (!isValidLanguageCode(srclang)) {
    return NextResponse.json(
      { error: "Language code (srclang) is required.", code: "INVALID_LANGUAGE_CODE" },
      { status: 400 }
    );
  }

  // Shared GUID Collision Guard
  const sharedStatus = await checkSharedGuidStatus(
    resolved.bunnyVideoId,
    lectureId,
    auth.user.id,
    confirmShared,
    clientConfirmationToken,
    "delete",
    srclang
  );

  if (sharedStatus.isShared && !sharedStatus.confirmed) {
    if (sharedStatus.stale) {
      return NextResponse.json(
        {
          error: sharedStatus.reason || "The list of lectures linked to this video has changed. Please review and confirm again.",
          code: sharedStatus.code || "STALE_SHARED_CONFIRMATION",
          sharedCount: sharedStatus.sharedCount,
          affectedLectures: sharedStatus.affectedLectures,
          confirmationToken: sharedStatus.confirmationToken,
        },
        { status: 409 }
      );
    }

    return NextResponse.json(
      {
        error: "This Bunny video is used in multiple lectures. Deleting this caption track will remove it from all linked lectures.",
        code: "SHARED_BUNNY_GUID_CONFIRMATION_REQUIRED",
        sharedCount: sharedStatus.sharedCount,
        affectedLectures: sharedStatus.affectedLectures,
        confirmationToken: sharedStatus.confirmationToken,
      },
      { status: 409 }
    );
  }

  const deleteResult = await deleteBunnyCaption(resolved.bunnyVideoId, srclang);
  if (!deleteResult.success) {
    return NextResponse.json(
      { error: deleteResult.error, code: deleteResult.code },
      { status: deleteResult.httpStatus || 502 }
    );
  }

  if (clientConfirmationToken) {
    markConfirmationTokenUsed(clientConfirmationToken);
  }

  // Synchronize Lecture videoMetadata captions array on deletion with pessimistic row lock
  try {
    await prisma.$transaction(async (tx) => {
      const linked = await tx.$queryRaw<Array<{ id: string; videoMetadata: string | null }>>`
        SELECT "id", "videoMetadata" FROM "Lecture"
        WHERE LOWER("bunnyVideoId") = LOWER(${resolved.bunnyVideoId})
        FOR UPDATE
      `;
      for (const item of linked) {
        let meta: any = {};
        try { meta = JSON.parse(item.videoMetadata || "{}"); } catch {}
        if (Array.isArray(meta.captions)) {
          meta.captions = meta.captions.filter((c: any) => c.srclang !== srclang);
          meta.updatedAt = new Date().toISOString();
          await tx.lecture.update({
            where: { id: item.id },
            data: { videoMetadata: JSON.stringify(meta) },
          });
        }
      }
    });
  } catch (err) {
    console.warn("Failed to synchronize lecture videoMetadata captions on delete:", err);
  }

  // Record Audit Log
  await createAuditLog({
    action: "BUNNY_SUBTITLE_DELETE",
    userId: auth.user.id,
    adminId: auth.user.id,
    metadata: {
      lectureId,
      bunnyVideoId: resolved.bunnyVideoId,
      srclang,
      isShared: sharedStatus.isShared,
      affectedLectureCount: sharedStatus.sharedCount,
    },
  });

  return NextResponse.json({
    success: true,
    message: `Subtitle track (${srclang}) deleted successfully.`,
    srclang,
    isShared: sharedStatus.isShared,
    affectedLectureCount: sharedStatus.sharedCount,
  });
}
