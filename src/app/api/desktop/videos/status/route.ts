import { NextRequest, NextResponse } from "next/server";
import { requireDesktopStaff } from "@/lib/desktop-auth";
import { isBunnyConfigured, getBunnyVideoStatus, isValidBunnyVideoId } from "@/lib/bunny";
import { createAuditLog } from "@/lib/auth-server";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * GET /api/desktop/videos/status?videoId=<GUID>
 * Retrieves real-time processing and transcoding status of a Bunny Stream video asset.
 * 
 * Security Guard: content.curriculum.video.browse (RBAC 4.0)
 * Validation: Strict Bunny UUID format verification, rate limiting, and device trust check.
 */
export async function GET(req: NextRequest) {
  try {
    // 1. Rate Limiting
    const ip = getClientIp(req);
    const rate = await rateLimit(`desktop:videos:status:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rate.success) {
      return NextResponse.json(
        {
          success: false,
          error: "TOO_MANY_REQUESTS",
          message: "Rate limit exceeded. Please wait before retrying.",
          retryAfterMs: rate.resetMs,
        },
        { status: 429 }
      );
    }

    // 2. Desktop Staff Guard (content.curriculum.video.browse)
    const auth = await requireDesktopStaff(req, "content.curriculum.video.browse");
    if (!auth.authorized || !auth.user) {
      await createAuditLog({
        action: "SECURITY_UNAUTHORIZED_ACCESS",
        userId: auth.user?.id || null,
        adminId: auth.user?.id || null,
        metadata: {
          endpoint: "GET /api/desktop/videos/status",
          attemptedAction: "CHECK_DESKTOP_VIDEO_STATUS",
          reason: auth.error || "Missing content.curriculum.video.browse capability",
        },
      });
      return NextResponse.json(
        { success: false, error: auth.error || "UNAUTHORIZED" },
        { status: auth.status || 401 }
      );
    }

    // 3. Extract and Validate Video ID
    const { searchParams } = new URL(req.url);
    const videoId = searchParams.get("videoId")?.trim();

    if (!videoId || !isValidBunnyVideoId(videoId)) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid or missing Bunny Video GUID format (expected UUID 8-4-4-4-12 hex).",
          code: "INVALID_VIDEO_ID",
        },
        { status: 400 }
      );
    }

    // 4. Configuration Check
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

    // 5. Query Bunny Stream for Status
    const result = await getBunnyVideoStatus(videoId);

    return NextResponse.json(
      {
        success: result.success,
        videoId: result.videoId || videoId,
        libraryId: result.libraryId,
        status: result.status,
        rawStatusCode: result.rawStatusCode,
        title: result.title,
        storageSize: result.storageSize,
        duration: result.duration,
        views: result.views,
        error: result.error,
        code: result.code,
      },
      { status: result.httpStatus || 200 }
    );
  } catch (err: any) {
    console.error("Desktop /api/desktop/videos/status error:", err);
    return NextResponse.json(
      {
        success: false,
        error: "INTERNAL_SERVER_ERROR",
        message: "An unexpected error occurred while checking video status.",
      },
      { status: 500 }
    );
  }
}
