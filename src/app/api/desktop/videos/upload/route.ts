import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireDesktopStaff, parseJsonBody } from "@/lib/desktop-auth";
import {
  isBunnyConfigured,
  createBunnyVideo,
  generateBunnyUploadAuth,
  verifyBunnyUploadCompletion,
  isValidBunnyVideoId,
  getBunnyVideoStatus,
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
    const {
      title,
      fileSize,
      fileSizeBytes,
      fileType,
      libraryId: clientLibraryId,
      existingVideoId,
      courseId,
      lectureId,
    } = body;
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

    // 5. Existing Video Ticket Refresh Pathway
    if (existingVideoId) {
      if (typeof existingVideoId !== "string" || !isValidBunnyVideoId(existingVideoId)) {
        return NextResponse.json(
          {
            success: false,
            error: "Invalid existingVideoId format. Must be a valid UUID GUID.",
            code: "INVALID_VIDEO_ID",
          },
          { status: 400 }
        );
      }

      // 5a. Verify Server-Side Ownership and Binding
      const initiationAudit = await prisma.auditLog.findFirst({
        where: {
          action: "STAFF_DESKTOP_VIDEO_UPLOAD_INITIATED",
          metadata: { contains: existingVideoId },
        },
      });

      const isAdmin = auth.user.role === "ADMIN" || auth.user.role === "SUPER_ADMIN";

      if (initiationAudit) {
        const isOwner = initiationAudit.userId === auth.user.id;
        if (!isOwner && !isAdmin) {
          await createAuditLog({
            action: "SECURITY_UNAUTHORIZED_ACCESS",
            userId: auth.user.id,
            adminId: auth.user.id,
            metadata: {
              endpoint: "POST /api/desktop/videos/upload",
              attemptedAction: "REFRESH_VIDEO_UPLOAD_TICKET",
              targetVideoId: existingVideoId,
              originalOwnerId: initiationAudit.userId,
              reason: "Attempted cross-user ticket refresh without administrative privilege",
            },
          });
          return NextResponse.json(
            {
              success: false,
              error: "Unauthorized: You do not own this upload and lack administrative privilege to refresh it.",
              code: "UNAUTHORIZED_TICKET_REFRESH",
            },
            { status: 403 }
          );
        }
      } else {
        // Fallback: Verify independent database registration in Lecture or Asset
        const existingLecture = await prisma.lecture.findFirst({
          where: { bunnyVideoId: existingVideoId },
          include: { section: true },
        });
        const existingAsset = await prisma.asset.findFirst({
          where: { providerRef: existingVideoId },
          include: { workspace: true },
        });

        if (!existingLecture && !existingAsset) {
          return NextResponse.json(
            {
              success: false,
              error: "The specified existingVideoId is not recognized as an active or authorized upload on this platform.",
              code: "VIDEO_NOT_RECOGNIZED",
            },
            { status: 404 }
          );
        }

        // If no initiation audit record exists, ordinary staff CANNOT refresh tickets.
        if (!isAdmin) {
          await createAuditLog({
            action: "SECURITY_UNAUTHORIZED_ACCESS",
            userId: auth.user.id,
            adminId: auth.user.id,
            metadata: {
              endpoint: "POST /api/desktop/videos/upload",
              attemptedAction: "REFRESH_VIDEO_UPLOAD_TICKET_FALLBACK",
              targetVideoId: existingVideoId,
              reason: "Non-administrative staff attempted to refresh an upload ticket lacking an initiation ownership record.",
            },
          });
          return NextResponse.json(
            {
              success: false,
              error: "Unauthorized: Only administrators can refresh upload tickets for videos without an initiation ownership record.",
              code: "UNAUTHORIZED_TICKET_REFRESH",
            },
            { status: 403 }
          );
        }

        // Cross-course authorization guard
        if (typeof courseId === "string" && courseId.trim().length > 0) {
          const boundCourseId = existingLecture?.section?.courseId || existingAsset?.workspace?.courseId;
          if (boundCourseId && boundCourseId !== courseId.trim()) {
            await createAuditLog({
              action: "SECURITY_UNAUTHORIZED_ACCESS",
              userId: auth.user.id,
              adminId: auth.user.id,
              metadata: {
                endpoint: "POST /api/desktop/videos/upload",
                attemptedAction: "REFRESH_VIDEO_UPLOAD_TICKET_CROSS_COURSE",
                targetVideoId: existingVideoId,
                requestedCourseId: courseId,
                boundCourseId,
                reason: "Target video is bound to a different course curriculum.",
              },
            });
            return NextResponse.json(
              {
                success: false,
                error: "Cross-course authorization error: Target video belongs to a different course curriculum.",
                code: "CROSS_COURSE_MISMATCH",
              },
              { status: 403 }
            );
          }
        }
      }

      // 5b. Authoritative Bunny status check: ensure video exists and is not already completed
      const bunnyStatus = await getBunnyVideoStatus(existingVideoId);
      if (!bunnyStatus.success) {
        if (bunnyStatus.httpStatus === 404) {
          return NextResponse.json(
            {
              success: false,
              error: "The video entity does not exist on Bunny Stream.",
              code: "VIDEO_NOT_FOUND",
            },
            { status: 404 }
          );
        }
        return NextResponse.json(
          {
            success: false,
            error: bunnyStatus.error || "Failed to verify video status with Bunny Stream.",
            code: bunnyStatus.code || "BUNNY_API_FAILURE",
          },
          { status: 502 }
        );
      }

      // If video has completed upload (rawStatusCode >= 1 and != 6), prevent re-uploading
      if (
        typeof bunnyStatus.rawStatusCode === "number" &&
        bunnyStatus.rawStatusCode >= 1 &&
        bunnyStatus.rawStatusCode !== 6
      ) {
        return NextResponse.json(
          {
            success: false,
            error: "This video has already finished uploading and is processing or ready. New upload tickets cannot be issued for completed videos.",
            code: "VIDEO_ALREADY_COMPLETED",
            lifecycleStatus: bunnyStatus.status,
          },
          { status: 409 }
        );
      }

      // 5c. Generate refreshed presigned upload ticket
      const authResult = generateBunnyUploadAuth(existingVideoId);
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

      await createAuditLog({
        action: "STAFF_DESKTOP_VIDEO_UPLOAD_RESUMED",
        userId: auth.user.id,
        adminId: auth.user.id,
        metadata: {
          videoId: existingVideoId,
          libraryId: authResult.libraryId,
          title: sanitizedTitle,
          fileSize: typeof effectiveSize === "number" ? effectiveSize : null,
          deviceId: auth.device?.id || null,
          ip,
        },
      });

      return NextResponse.json({
        success: true,
        videoId: existingVideoId,
        libraryId: authResult.libraryId,
        signature: authResult.signature,
        expiration: authResult.expiration,
        endpoint: authResult.endpoint || "https://video.bunnycdn.com/tusupload",
        chunkSize: DEFAULT_CHUNK_SIZE,
        maxUploadSizeBytes: MAX_UPLOAD_SIZE_BYTES,
        isRefreshed: true,
      });
    }

    // 6. Create New Video Object in Bunny Stream via authenticated server REST call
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
