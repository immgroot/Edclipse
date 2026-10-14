import { NextRequest, NextResponse } from "next/server";
import {
  isBunnyConfigured,
  getBunnyPublicConfig,
  createBunnyVideo,
  generateBunnyUploadAuth,
  getBunnyVideoStatus,
  verifyBunnyUploadCompletion,
  isValidBunnyVideoId,
} from "@/lib/bunny";
import { prisma } from "@/lib/db";
import { requireStaffCapability40, requireStaffAnyCapability40 } from "@/lib/permissions/service-4-0";
import { createAuditLog } from "@/lib/auth-server";
import { MAX_UPLOAD_SIZE_BYTES, DEFAULT_CHUNK_SIZE } from "@/lib/bunny-tus-client";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/videos/bunny
 * Checks configuration status or polls video transcoding status from Bunny Stream.
 */
export async function GET(req: NextRequest) {
  const auth = await requireStaffAnyCapability40(["content.curriculum.view", "content.courses.view"]);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { searchParams } = new URL(req.url);
  const videoId = searchParams.get("videoId");

  // If videoId is provided, fetch processing/transcoding status
  if (videoId) {
    if (!isBunnyConfigured()) {
      return NextResponse.json(
        { error: "Bunny Stream is not configured", isConfigured: false },
        { status: 400 }
      );
    }

    if (!isValidBunnyVideoId(videoId)) {
      return NextResponse.json(
        { error: "Invalid Bunny Video GUID format.", code: "INVALID_VIDEO_ID" },
        { status: 400 }
      );
    }

    const result = await getBunnyVideoStatus(videoId);
    return NextResponse.json(result);
  }

  // Otherwise return safe public configuration
  const config = getBunnyPublicConfig();
  return NextResponse.json({
    isConfigured: config.isConfigured,
    libraryId: config.libraryId,
    cdnHostname: config.cdnHostname,
    maxUploadSizeBytes: MAX_UPLOAD_SIZE_BYTES,
    defaultChunkSizeBytes: DEFAULT_CHUNK_SIZE,
  });
}

/**
 * POST /api/admin/videos/bunny
 * Creates a video entry in Bunny Stream and returns presigned direct TUS upload credentials.
 * Strictly enforces content.curriculum.video.upload and server library pinning.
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
    const body = await req.json().catch(() => ({}));
    const { title, fileSize, fileSizeBytes, fileType, libraryId: clientLibraryId } = body;
    const effectiveSize = typeof fileSize === "number" ? fileSize : typeof fileSizeBytes === "number" ? fileSizeBytes : undefined;

    const configuredLibraryId = process.env.BUNNY_STREAM_LIBRARY_ID?.trim();

    // Strict Library Pinning: Reject client attempts to direct upload to arbitrary libraries
    if (clientLibraryId && typeof clientLibraryId === "string" && configuredLibraryId) {
      if (clientLibraryId.trim() !== configuredLibraryId) {
        await createAuditLog({
          action: "SECURITY_SUSPICIOUS_PAYLOAD",
          userId: auth.user.id,
          adminId: auth.user.id,
          metadata: {
            endpoint: "POST /api/admin/videos/bunny",
            attemptedLibraryId: clientLibraryId,
            configuredLibraryId,
            reason: "Client supplied mismatched Bunny library ID",
          },
        });
        return NextResponse.json(
          {
            error: "Mismatched library ID. Upload authorization is strictly pinned to the server-configured library.",
            code: "MISMATCHED_LIBRARY_ID",
          },
          { status: 400 }
        );
      }
    }

    // Server-Side File Size Limit Enforcement (10 GB max ceiling)
    if (typeof effectiveSize === "number") {
      if (effectiveSize > MAX_UPLOAD_SIZE_BYTES) {
        return NextResponse.json(
          {
            error: `File size exceeds the maximum allowed upload limit of 10 GB.`,
            code: "FILE_TOO_LARGE",
          },
          { status: 400 }
        );
      }
      if (effectiveSize <= 0) {
        return NextResponse.json(
          {
            error: "Invalid file size. Empty files cannot be uploaded.",
            code: "INVALID_FILE_SIZE",
          },
          { status: 400 }
        );
      }
    }

    const sanitizedTitle =
      typeof title === "string" && title.trim()
        ? title.replace(/<[^>]*>?/gm, "").trim().slice(0, 255) || "Untitled Lecture Video"
        : "Untitled Lecture Video";

    // 1. Create video object in Bunny Library via server-authenticated REST call
    const createResult = await createBunnyVideo(sanitizedTitle);
    if (!createResult.success || !createResult.videoId) {
      return NextResponse.json(
        { error: createResult.error || "Failed to create video object in Bunny Stream." },
        { status: 500 }
      );
    }

    const videoId = createResult.videoId;

    // 2. Generate presigned SHA-256 upload signature for direct client-to-Bunny TUS upload
    const authResult = generateBunnyUploadAuth(videoId);
    if (!authResult.success || !authResult.signature || !authResult.libraryId) {
      return NextResponse.json(
        { error: authResult.error || "Failed to generate upload authorization." },
        { status: 500 }
      );
    }

    // 3. Persist audit log without leaking secrets, API keys, or signed tokens
    await createAuditLog({
      action: "BUNNY_VIDEO_UPLOAD_INITIATED",
      userId: auth.user.id,
      adminId: auth.user.id,
      metadata: {
        videoId,
        libraryId: authResult.libraryId,
        title: sanitizedTitle,
        fileSize: typeof fileSize === "number" ? fileSize : null,
        fileType: typeof fileType === "string" ? fileType.slice(0, 50) : null,
      },
    });

    return NextResponse.json({
      success: true,
      videoId,
      libraryId: authResult.libraryId,
      signature: authResult.signature,
      expiration: authResult.expiration,
      endpoint: authResult.endpoint || "https://video.bunnycdn.com/tusupload",
      chunkSize: DEFAULT_CHUNK_SIZE,
      maxUploadSizeBytes: MAX_UPLOAD_SIZE_BYTES,
      defaultChunkSizeBytes: DEFAULT_CHUNK_SIZE,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to initialize Bunny upload." },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/admin/videos/bunny
 * Authoritatively verifies and records completion of Bunny Stream video upload.
 * Strictly verifies video existence, server library ownership, and completed byte transfer
 * via server-to-Bunny REST query before recording BUNNY_VIDEO_UPLOAD_COMPLETED.
 */
export async function PATCH(req: NextRequest) {
  const auth = await requireStaffCapability40("content.curriculum.video.upload");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const { videoId, libraryId: clientLibraryId } = body;

    if (!videoId || !isValidBunnyVideoId(videoId)) {
      return NextResponse.json(
        { error: "Valid Bunny videoId GUID is required.", code: "INVALID_VIDEO_ID" },
        { status: 400 }
      );
    }

    const configuredLibraryId = process.env.BUNNY_STREAM_LIBRARY_ID?.trim() || null;

    // Strict library pinning: Reject client-supplied mismatched library ID
    if (clientLibraryId && typeof clientLibraryId === "string" && configuredLibraryId) {
      if (clientLibraryId.trim() !== configuredLibraryId) {
        return NextResponse.json(
          {
            error: "Mismatched library ID. Upload completion is strictly pinned to the server-configured library.",
            code: "MISMATCHED_LIBRARY_ID",
          },
          { status: 400 }
        );
      }
    }

    // 1. Replay & Duplicate Protection: Check if BUNNY_VIDEO_UPLOAD_COMPLETED was already recorded
    const existingCompletion = await prisma.auditLog.findFirst({
      where: {
        action: "BUNNY_VIDEO_UPLOAD_COMPLETED",
        metadata: { contains: videoId },
      },
    });

    if (existingCompletion) {
      return NextResponse.json({
        success: true,
        videoId,
        status: "TRANSFER_COMPLETE",
        alreadyRecorded: true,
        message: "Upload completion was already verified and recorded.",
      });
    }

    // 2. Authoritative Server-Side Verification: Query Bunny Stream REST API
    const verification = await verifyBunnyUploadCompletion(videoId);

    if (!verification.verified) {
      return NextResponse.json(
        {
          error: verification.error || "Bunny upload completion verification failed.",
          code: verification.code || "VERIFICATION_FAILED",
          details: {
            rawStatusCode: verification.rawStatusCode,
            storageSize: verification.storageSize,
          },
        },
        { status: verification.httpStatus || 400 }
      );
    }

    // 3. Persist immutable completion audit event with verified metadata
    await createAuditLog({
      action: "BUNNY_VIDEO_UPLOAD_COMPLETED",
      userId: auth.user.id,
      adminId: auth.user.id,
      metadata: {
        videoId,
        libraryId: verification.libraryId || configuredLibraryId,
        rawStatusCode: verification.rawStatusCode,
        verifiedStatus: verification.status,
        storageSize: verification.storageSize,
        duration: verification.duration,
        verifiedAt: new Date().toISOString(),
      },
    });

    return NextResponse.json({
      success: true,
      videoId,
      status: "TRANSFER_COMPLETE",
      verifiedStatus: verification.status,
      storageSize: verification.storageSize,
      duration: verification.duration,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to record upload completion." },
      { status: 500 }
    );
  }
}
