import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser, checkAssetEntitlement } from "@/lib/auth-server";
import {
  downloadResourceBuffer,
  getBunnyStorageConfig,
  signBunnyPullZoneUrl,
} from "@/lib/bunny-storage-service";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";
import { isPlatformStaffRole } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * GET /api/resources/[id]/download
 * Secure, server-authoritative download delivery endpoint for students and staff.
 * Enforces course publication, active student enrollment, standby quarantine,
 * download permission flags, rate-limiting, and safe headers.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ip = getClientIp(req);
    const rate = await rateLimit(`resource:download:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rate.success) {
      return NextResponse.json(
        { success: false, error: "TOO_MANY_REQUESTS", message: "Download rate limit exceeded. Please wait a moment." },
        { status: 429 }
      );
    }

    const { user, error: authError } = await requireActiveUser();
    if (authError || !user) {
      return NextResponse.json(
        {
          success: false,
          error: "UNAUTHORIZED",
          message: authError === "ACCOUNT_SUSPENDED"
            ? "Your account has been suspended."
            : "Sign in is required to download course resources.",
        },
        { status: 401 }
      );
    }

    const { id } = await params;
    if (!id) {
      return NextResponse.json({ success: false, error: "Asset ID is required." }, { status: 400 });
    }

    // 1. Authoritative entitlement and publication verification
    const entitlement = await checkAssetEntitlement(user.id, id, user.role);
    if (!entitlement.hasAccess || !entitlement.asset) {
      if (entitlement.reason === "RESOURCE_IN_STANDBY_MODE") {
        return NextResponse.json(
          {
            success: false,
            error: "RESOURCE_IN_STANDBY_MODE",
            message: "This resource is in local staging and has not been uploaded to cloud storage yet.",
          },
          { status: 409 }
        );
      }
      if (entitlement.reason === "ASSET_NOT_FOUND") {
        return NextResponse.json(
          { success: false, error: "NOT_FOUND", message: "Resource not found." },
          { status: 404 }
        );
      }
      return NextResponse.json(
        {
          success: false,
          error: "FORBIDDEN",
          message: "You must be enrolled in this published course to access this resource.",
          reason: entitlement.reason,
        },
        { status: 403 }
      );
    }

    const asset = entitlement.asset;

    // 2. Enforce downloadability flag for students
    const isStaff = isPlatformStaffRole(user.role);
    if (!isStaff && entitlement.lectureAssociation) {
      if (entitlement.lectureAssociation.isDownloadable === false) {
        return NextResponse.json(
          {
            success: false,
            error: "DOWNLOAD_DISABLED",
            message: "Direct download is not permitted for this resource.",
          },
          { status: 403 }
        );
      }
    }

    // 3. Option A: Direct CDN Token Delivery via Bunny Pull Zone
    const config = getBunnyStorageConfig();
    const { searchParams } = new URL(req.url);
    const forceProxy = searchParams.get("proxy") === "true";

    if (
      !forceProxy &&
      asset.provider === "bunny_storage" &&
      config.isConfigured &&
      config.cdnHost &&
      config.tokenAuthKey
    ) {
      const relativePath = asset.providerRef.replace(/^bunny:\/\/?/i, "");
      const signedUrl = signBunnyPullZoneUrl({
        pullZoneHost: config.cdnHost,
        path: `/${relativePath}`,
        securityKey: config.tokenAuthKey,
        expiresInSeconds: 600, // 10 minutes expiry
      });
      return NextResponse.redirect(signedUrl, { status: 307 });
    }

    // 4. Option B: Secure Server-Side Streaming Proxy
    const buffer = await downloadResourceBuffer(asset.providerRef);
    if (!buffer) {
      return NextResponse.json(
        {
          success: false,
          error: "STORAGE_DATA_NOT_FOUND",
          message: "Unable to retrieve file bytes from storage provider.",
        },
        { status: 404 }
      );
    }

    const filename = asset.fileName || `${asset.title}.bin`;
    const cleanFilename = filename.replace(/[\r\n\t"]/g, "_");
    const contentType = asset.mimeType || "application/octet-stream";

    return new Response(buffer as any, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Length": buffer.length.toString(),
        "Content-Disposition": `attachment; filename="${encodeURIComponent(cleanFilename)}"`,
        "Cache-Control": "private, no-transform, max-age=3600",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'",
        "X-Frame-Options": "DENY",
      },
    });
  } catch (error: any) {
    console.error("[Student Resource Delivery Error]:", error);
    return NextResponse.json(
      { success: false, error: "INTERNAL_ERROR", message: error.message || "Failed to deliver resource." },
      { status: 500 }
    );
  }
}
