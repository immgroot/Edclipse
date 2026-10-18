import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireDesktopStaff, parseJsonBody } from "@/lib/desktop-auth";
import {
  isBunnyConfigured,
  createBunnyVideo,
  generateBunnyUploadAuth,
  verifyBunnyUploadCompletion,
  isValidBunnyVideoId,
} from "@/lib/bunny";
import { createAuditLog } from "@/lib/auth-server";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";
import { MAX_UPLOAD_SIZE_BYTES, DEFAULT_CHUNK_SIZE } from "@/lib/bunny-tus-client";

export const dynamic = "force-dynamic";

/**
 * POST /api/desktop/videos/upload
 * Creates a video entity in Bunny Stream and generates short-lived presigned TUS credentials
 * for direct, resumable upload from Edclipse Desktop.
 *
 * Security Guard: content.curriculum.video.upload (RBAC 4.0)
 * Protection: Device trust verification, Bearer JWT validation, rate limiting,
 * server library pinning, file size ceiling enforcement, and zero master key exposure.
 */
export async function POST(req: NextRequest) {
  try {
    // 1. Rate Limiting
    const ip = getClientIp(req);
    const rate = await rateLimit(`desktop:videos:upload:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rate.success) {
      return NextResponse.json(
        {
          success: false,
          error: "TOO_MANY_REQUESTS",
          message: "Upload rate limit exceeded. Please wait before retrying.",
          retryAfterMs: rate.resetMs,
        },
        { status: 429 }
      );
    }

    // 2. Server-Authoritative Desktop Staff Guard (content.curriculum.video.upload)
    const auth = await requireDesktopStaff(req, "content.curriculum.video.upload");
    if (!auth.authorized || !auth.user) {
      await createAuditLog({
        action: "SECURITY_UNAUTHORIZED_ACCESS",
        userId: auth.user?.id || null,
        adminId: auth.user?.id || null,
        metadata: {
          endpoint: "POST /api/desktop/videos/upload",
          attemptedAction: "INITIATE_DESKTOP_VIDEO_UPLOAD",
          reason: auth.error || "Missing content.curriculum.video.upload capability",
        },
      });
      return NextResponse.json(
        { success: false, error: auth.error || "UNAUTHORIZED" },
        { status: auth.status || 401 }
      );
    }

    // 3. Verify Bunny Configuration
    if (!isBunnyConfigured()) {
      return NextResponse.json(
        {
          success: false,
          error: "Bunny Stream is not configured on this server.",
          code: "BUNNY_NOT_CONFIGURED",
          isConfigured: false,
        },
        { status: 400 }
      );
    }

    // 4. Parse & Validate Payload
    const parsed = await parseJsonBody(req);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;
    const { title, fileSize, fileSizeBytes, fileType, libraryId: clientLibraryId } = body;
    const effectiveSize =
      typeof fileSize === "number"
        ? fileSize
        : typeof fileSizeBytes === "number"
        ? fileSizeBytes
        : undefined;

    const configuredLibraryId = process.env.BUNNY_STREAM_LIBRARY_ID?.trim();

    // Strict Library Pinning: Reject attempts to direct upload to arbitrary libraries
    if (clientLibraryId && typeof clientLibraryId === "string" && configuredLibraryId) {
      if (clientLibraryId.trim() !== configuredLibraryId) {
        await createAuditLog({
          action: "SECURITY_SUSPICIOUS_PAYLOAD",
          userId: auth.user.id,
          adminId: auth.user.id,
          metadata: {
            endpoint: "POST /api/desktop/videos/upload",
            attemptedLibraryId: clientLibraryId,
            configuredLibraryId,
            reason: "Client supplied mismatched Bunny library ID",
          },
        });
        return NextResponse.json(
          {
            success: false,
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
            success: false,
            error: "File size exceeds the maximum allowed upload limit of 10 GB.",
            code: "FILE_TOO_LARGE",
          },
          { status: 400 }
        );
      }
      if (effectiveSize <= 0) {
        return NextResponse.json(
          {
            success: false,
            error: "Invalid file size. Empty files cannot be uploaded.",
            code: "INVALID_FILE_SIZE",
          },
          { status: 400 }
        );
      }
    }

    const sanitizedTitle =
      typeof title === "string" && title.trim()
        ? title.replace(/<[^>]*>?/gm, "").trim().slice(0, 255) || "Untitled Desktop Video"
        : "Untitled Desktop Video";

    // 5. Create Video Object in Bunny Stream via authenticated server REST call
    const createResult = await createBunnyVideo(sanitizedTitle);
    if (!createResult.success || !createResult.videoId) {
      return NextResponse.json(
        {
          success: false,
          error: createResult.error || "Failed to create video object in Bunny Stream.",
          code: "BUNNY_VIDEO_CREATION_FAILED",
        },
        { status: 500 }
      );
    }

    const videoId = createResult.videoId;

    // 6. Generate presigned SHA-256 upload signature for direct desktop-to-Bunny TUS upload
    const authResult = generateBunnyUploadAuth(videoId);
    if (!authResult.success || !authResult.signature || !authResult.libraryId) {
      return NextResponse.json(
        {
          success: false,
          error: authResult.error || "Failed to generate upload authorization.",
          code: "AUTH_GENERATION_FAILED",
        },
        { status: 500 }
      );
    }

    // 7. Persist immutable audit log without leaking master API key or secret
    await createAuditLog({
      action: "STAFF_DESKTOP_VIDEO_UPLOAD_INITIATED",
      userId: auth.user.id,
      adminId: auth.user.id,
      metadata: {
        videoId,
        libraryId: authResult.libraryId,
        title: sanitizedTitle,
        fileSize: typeof effectiveSize === "number" ? effectiveSize : null,
        fileType: typeof fileType === "string" ? fileType.slice(0, 50) : null,
        deviceId: auth.device?.id || null,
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
    });
  } catch (err: any) {
    return NextResponse.json(
      {
        success: false,
        error: err.message || "Failed to initialize desktop video upload.",
        code: "INTERNAL_ERROR",
      },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/desktop/videos/upload
 * Authoritatively verifies and records completion of Bunny Stream video upload.
 * Strictly verifies video existence, server library ownership, and completed byte transfer
 * via server-to-Bunny REST query before recording STAFF_DESKTOP_VIDEO_UPLOAD_COMPLETED.
 */
export async function PATCH(req: NextRequest) {
  try {
    // 1. Rate Limiting
    const ip = getClientIp(req);
    const rate = await rateLimit(`desktop:videos:upload_complete:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rate.success) {
      return NextResponse.json(
        {
          success: false,
          error: "TOO_MANY_REQUESTS",
          message: "Completion check rate limit exceeded.",
          retryAfterMs: rate.resetMs,
        },
        { status: 429 }
      );
    }

    // 2. Server-Authoritative Desktop Staff Guard (content.curriculum.video.upload)
    const auth = await requireDesktopStaff(req, "content.curriculum.video.upload");
    if (!auth.authorized || !auth.user) {
      return NextResponse.json(
        { success: false, error: auth.error || "UNAUTHORIZED" },
        { status: auth.status || 401 }
      );
    }

    const parsed = await parseJsonBody(req);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;
    const { videoId, libraryId: clientLibraryId } = body;

    if (!videoId || !isValidBunnyVideoId(videoId)) {
      return NextResponse.json(
        {
          success: false,
          error: "Valid Bunny videoId GUID is required.",
          code: "INVALID_VIDEO_ID",
        },
        { status: 400 }
      );
    }

    const configuredLibraryId = process.env.BUNNY_STREAM_LIBRARY_ID?.trim() || null;

    // Strict library pinning: Reject client-supplied mismatched library ID
    if (clientLibraryId && typeof clientLibraryId === "string" && configuredLibraryId) {
      if (clientLibraryId.trim() !== configuredLibraryId) {
        return NextResponse.json(
          {
            success: false,
            error: "Mismatched library ID. Upload completion is strictly pinned to the server-configured library.",
            code: "MISMATCHED_LIBRARY_ID",
          },
          { status: 400 }
        );
      }
    }

    // 3. Replay & Duplicate Protection
    const existingCompletion = await prisma.auditLog.findFirst({
      where: {
        action: { in: ["STAFF_DESKTOP_VIDEO_UPLOAD_COMPLETED", "BUNNY_VIDEO_UPLOAD_COMPLETED"] },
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

    // 4. Authoritative Server-Side Verification: Query Bunny Stream REST API
    const verification = await verifyBunnyUploadCompletion(videoId);

    if (!verification.verified) {
      return NextResponse.json(
        {
          success: false,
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

    // 5. Persist immutable completion audit event with verified metadata
    await createAuditLog({
      action: "STAFF_DESKTOP_VIDEO_UPLOAD_COMPLETED",
      userId: auth.user.id,
      adminId: auth.user.id,
      metadata: {
        videoId,
        libraryId: verification.libraryId || configuredLibraryId,
        rawStatusCode: verification.rawStatusCode,
        verifiedStatus: verification.status,
        storageSize: verification.storageSize,
        duration: verification.duration,
        deviceId: auth.device?.id || null,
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
      {
        success: false,
        error: err.message || "Failed to record upload completion.",
        code: "INTERNAL_ERROR",
      },
      { status: 500 }
    );
  }
}
