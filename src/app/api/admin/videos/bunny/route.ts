import { NextRequest, NextResponse } from "next/server";
import {
  isBunnyConfigured,
  getBunnyPublicConfig,
  createBunnyVideo,
  generateBunnyUploadAuth,
  getBunnyVideoStatus,
} from "@/lib/bunny";
import { requireStaffCapability40, requireStaffAnyCapability40 } from "@/lib/permissions/service-4-0";
import { createAuditLog } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/videos/bunny
 * Checks configuration status or polls video processing status.
 */
export async function GET(req: NextRequest) {
  const auth = await requireStaffAnyCapability40(["content.curriculum.view", "content.courses.view"]);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { searchParams } = new URL(req.url);
  const videoId = searchParams.get("videoId");

  // If videoId is provided, fetch processing status
  if (videoId) {
    if (!isBunnyConfigured()) {
      return NextResponse.json(
        { error: "Bunny Stream is not configured", isConfigured: false },
        { status: 400 }
      );
    }
    const result = await getBunnyVideoStatus(videoId);
    return NextResponse.json(result);
  }

  // Otherwise return general safe config
  const config = getBunnyPublicConfig();
  return NextResponse.json({
    isConfigured: config.isConfigured,
    libraryId: config.libraryId,
    cdnHostname: config.cdnHostname,
  });
}

/**
 * POST /api/admin/videos/bunny
 * Creates a video entry in Bunny Stream and returns presigned direct upload credentials.
 */
export async function POST(req: NextRequest) {
  const auth = await requireStaffCapability40("content.curriculum.video.upload");
  if (!auth.authorized) {
    await createAuditLog({
      action: "SECURITY_UNAUTHORIZED_ACCESS",
      userId: auth.user?.id || null,
      adminId: auth.user?.id || null,
      metadata: {
        endpoint: "POST /api/admin/videos/bunny",
        attemptedAction: "INITIATE_VIDEO_UPLOAD",
        reason: auth.error || "Missing content.curriculum.video.upload capability",
      },
    });
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  if (!isBunnyConfigured()) {
    return NextResponse.json(
      {
        error: "Bunny Stream is not configured on this server.",
        code: "BUNNY_NOT_CONFIGURED",
        isConfigured: false,
      },
      { status: 400 }
    );
  }

  try {
    const body = await req.json();
    const title = (body.title || "Untitled Lecture Video").trim();

    // 1. Create video object in Bunny Library
    const createResult = await createBunnyVideo(title);
    if (!createResult.success || !createResult.videoId) {
      return NextResponse.json(
        { error: createResult.error || "Failed to create video object in Bunny Stream." },
        { status: 500 }
      );
    }

    const videoId = createResult.videoId;

    // 2. Generate presigned upload signature for direct client-to-Bunny upload
    const authResult = generateBunnyUploadAuth(videoId);
    if (!authResult.success) {
      return NextResponse.json(
        { error: authResult.error || "Failed to generate upload authorization." },
        { status: 500 }
      );
    }

    await createAuditLog({
      action: "BUNNY_VIDEO_UPLOAD_INITIATED",
      userId: auth.user.id,
      adminId: auth.user.id,
      metadata: {
        videoId,
        libraryId: authResult.libraryId,
        title,
      },
    });

    return NextResponse.json({
      success: true,
      videoId,
      libraryId: authResult.libraryId,
      signature: authResult.signature,
      expiration: authResult.expiration,
      endpoint: authResult.endpoint,
      directPutUrl: `https://video.bunnycdn.com/library/${authResult.libraryId}/videos/${videoId}`,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to initialize Bunny upload." },
      { status: 500 }
    );
  }
}
