import { NextRequest, NextResponse } from "next/server";
import {
  isBunnyConfigured,
  isBunnyTokenConfigured,
  getBunnyPublicConfig,
  generateBunnySignedEmbedUrl,
  isValidBunnyVideoId,
} from "@/lib/bunny";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import { createAuditLog } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/videos/bunny/preview?videoId=...&libraryId=...
 * Generates a short-lived signed embed URL for staff video preview.
 * Requires: content.curriculum.video.browse capability.
 * Fails closed: Never emits unsigned URLs; zero leakage of API keys or signing secrets.
 */
export async function GET(req: NextRequest) {
  // 1. RBAC Guard: content.curriculum.video.browse
  const auth = await requireStaffCapability40("content.curriculum.video.browse");
  if (!auth.authorized) {
    await createAuditLog({
      action: "SECURITY_UNAUTHORIZED_ACCESS",
      userId: auth.user?.id || null,
      adminId: auth.user?.id || null,
      metadata: {
        endpoint: "GET /api/admin/videos/bunny/preview",
        attemptedAction: "STAFF_VIDEO_PREVIEW",
        reason: auth.error || "Missing content.curriculum.video.browse capability",
      },
    });
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  // 2. Validate configuration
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

  // 3. Parse and validate parameters
  const { searchParams } = new URL(req.url);
  const videoId = searchParams.get("videoId")?.trim();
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

  // Strict Bunny Library Pinning: Reject mismatched client-supplied library IDs
  const clientLibraryId = searchParams.get("libraryId")?.trim();
  if (clientLibraryId && clientLibraryId !== configuredLibraryId) {
    await createAuditLog({
      action: "SECURITY_SUSPICIOUS_PAYLOAD",
      userId: auth.user.id,
      adminId: auth.user.id,
      metadata: {
        endpoint: "GET /api/admin/videos/bunny/preview",
        reason: "Mismatched Bunny library ID provided in staff preview request",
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

  // 4. Generate signed short-lived embed URL (300 seconds / 5 minutes expiry)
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

  // 5. Audit log preview generation
  await createAuditLog({
    action: "STAFF_VIDEO_PREVIEW_GENERATED",
    userId: auth.user.id,
    adminId: auth.user.id,
    metadata: {
      videoId,
      libraryId,
      expiresAt: signedResult.expires,
    },
  });

  // 6. Return safe preview response (embed URL only, no secrets)
  return NextResponse.json({
    success: true,
    videoId,
    libraryId,
    embedUrl: signedResult.url,
    expires: signedResult.expires,
  });
}
