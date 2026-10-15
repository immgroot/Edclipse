import { NextRequest, NextResponse } from "next/server";
import {
  isBunnyConfigured,
  isBunnyTokenConfigured,
  getBunnyPublicConfig,
  generateBunnySignedEmbedUrl,
  isValidBunnyVideoId,
} from "@/lib/bunny";
import { requireDesktopStaff } from "@/lib/desktop-auth";
import { createAuditLog } from "@/lib/auth-server";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * GET /api/desktop/videos/preview?videoId=<GUID>&libraryId=<optional>
 * Generates a short-lived signed embed URL for desktop staff video preview.
 * 
 * Security Guard: content.curriculum.video.browse (RBAC 4.0)
 * Invariants: Strict library pinning, signed embed tokens only, zero credential exposure.
 */
export async function GET(req: NextRequest) {
  try {
    // 1. Rate Limiting
    const ip = getClientIp(req);
    const rate = await rateLimit(`desktop:videos:preview:${ip}`, RATE_LIMIT_CONFIGS.general);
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
          endpoint: "GET /api/desktop/videos/preview",
          attemptedAction: "STAFF_DESKTOP_VIDEO_PREVIEW",
          reason: auth.error || "Missing content.curriculum.video.browse capability",
        },
      });
      return NextResponse.json(
        { success: false, error: auth.error || "UNAUTHORIZED" },
        { status: auth.status || 401 }
      );
    }

    // 3. Validate Configuration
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

    if (!isBunnyTokenConfigured()) {
      return NextResponse.json(
        {
          success: false,
          error: "Bunny Stream token authentication is not configured on this server.",
          code: "BUNNY_TOKEN_NOT_CONFIGURED",
        },
        { status: 500 }
      );
    }

    const publicConfig = getBunnyPublicConfig();
    const configuredLibraryId = publicConfig.libraryId;

    if (!configuredLibraryId) {
      return NextResponse.json(
        {
          success: false,
          error: "Bunny Stream Library ID is not configured on this server.",
          code: "MISSING_LIBRARY_ID",
        },
        { status: 500 }
      );
    }

    // 4. Parse and Validate Parameters
    const { searchParams } = new URL(req.url);
    const videoId = searchParams.get("videoId")?.trim();

    // Strict Bunny Library Pinning: Reject mismatched client-supplied library IDs
    const clientLibraryId = searchParams.get("libraryId")?.trim();
    if (clientLibraryId && clientLibraryId !== configuredLibraryId) {
      await createAuditLog({
        action: "SECURITY_SUSPICIOUS_PAYLOAD",
        userId: auth.user.id,
        adminId: auth.user.id,
        metadata: {
          endpoint: "GET /api/desktop/videos/preview",
          reason: "Mismatched Bunny library ID provided in desktop preview request",
          suppliedLibraryId: clientLibraryId,
          configuredLibraryId,
        },
      });
      return NextResponse.json(
        {
          success: false,
          error: `Mismatched Bunny Stream library ID. Expected server-configured library "${configuredLibraryId}", but received "${clientLibraryId}".`,
          code: "MISMATCHED_LIBRARY_ID",
        },
        { status: 400 }
      );
    }

    // Always use the server-pinned library ID
    const libraryId = configuredLibraryId;

    if (!videoId || !isValidBunnyVideoId(videoId)) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid or missing Bunny video GUID. Expected standard UUID format (8-4-4-4-12 hex).",
          code: "INVALID_BUNNY_VIDEO_ID",
        },
        { status: 400 }
      );
    }

    // 5. Generate Signed Short-Lived Embed URL (300 seconds / 5 minutes expiry)
    const signedResult = generateBunnySignedEmbedUrl(libraryId, videoId, {
      expiresInSeconds: 300,
      autoplay: false,
      preload: true,
      responsive: true,
    });

    if (!signedResult.isSigned || !signedResult.url) {
      return NextResponse.json(
        {
          success: false,
          error: signedResult.error || "Failed to generate signed preview embed URL.",
          code: "SIGNED_URL_GENERATION_FAILED",
        },
        { status: 500 }
      );
    }

    // 6. Audit Log Preview Generation
    await createAuditLog({
      action: "STAFF_DESKTOP_VIDEO_PREVIEW_GENERATED",
      userId: auth.user.id,
      adminId: auth.user.id,
      metadata: {
        videoId,
        libraryId,
        expiresAt: signedResult.expires,
      },
    });

    // 7. Return Safe Preview Response (Signed URL only, zero raw secrets)
    return NextResponse.json({
      success: true,
      videoId,
      libraryId,
      embedUrl: signedResult.url,
      expires: signedResult.expires,
    });
  } catch (err: any) {
    console.error("Desktop /api/desktop/videos/preview error:", err);
    return NextResponse.json(
      {
        success: false,
        error: "INTERNAL_SERVER_ERROR",
        message: "An unexpected error occurred while generating the preview URL.",
      },
      { status: 500 }
    );
  }
}
