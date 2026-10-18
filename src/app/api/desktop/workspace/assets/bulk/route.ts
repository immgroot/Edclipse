import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireDesktopStaff, parseJsonBody } from "@/lib/desktop-auth";
import {
  bulkPlaceAssets,
  bulkUnlinkFolderPlacements,
  bulkDeleteAssets,
} from "@/lib/workspace-service";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * POST /api/desktop/workspace/assets/bulk
 * Executes bulk placement, unlinking, or deletion across multiple assets.
 * Body: { action: "BULK_PLACE" | "BULK_UNLINK_FOLDER" | "BULK_DELETE_GLOBALLY", assetIds: string[], folderId?: string }
 */
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = await rateLimit(`desktop:workspace:assets:bulk:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rate.success) {
      return NextResponse.json({ success: false, error: "TOO_MANY_REQUESTS" }, { status: 429 });
    }

    const parsed = await parseJsonBody(req);
    if (!parsed.ok) {
      return parsed.response;
    }
    const body = parsed.data;
    const { action, assetIds, folderId } = body;

    if (!Array.isArray(assetIds) || assetIds.length === 0) {
      return NextResponse.json(
        { success: false, error: "assetIds must be a non-empty array of asset IDs." },
        { status: 400 }
      );
    }

    // Verify all assetIds are valid strings
    if (assetIds.some((id) => typeof id !== "string" || !id.trim())) {
      return NextResponse.json(
        { success: false, error: "All assetIds must be non-empty strings." },
        { status: 400 }
      );
    }

    if (action === "BULK_DELETE_GLOBALLY") {
      // 1. Mandatory baseline authorization: attachments.delete
      const auth = await requireDesktopStaff(req, "content.curriculum.attachments.delete");
      if (!auth.authorized || !auth.user) {
        return NextResponse.json({ success: false, error: auth.error || "UNAUTHORIZED" }, { status: auth.status || 401 });
      }

      // 2. VULN-01: Audit all target assets in the batch.
      // If any asset is a VIDEO, require explicit 'content.curriculum.video.delete_file' authority.
      const targetAssets = await prisma.asset.findMany({
        where: { id: { in: assetIds }, isDeleted: false },
        select: { id: true, type: true },
      });

      const hasVideo = targetAssets.some((a) => a.type === "VIDEO");
      if (hasVideo && !auth.capabilities?.["content.curriculum.video.delete_file"]) {
        return NextResponse.json(
          {
            success: false,
            error: "INSUFFICIENT_CAPABILITY:content.curriculum.video.delete_file",
            message: "Bulk deletion includes video assets which require the 'content.curriculum.video.delete_file' capability.",
          },
          { status: 403 }
        );
      }

      const result = await bulkDeleteAssets({
        assetIds,
        actorId: auth.user.id,
        actorEmail: auth.user.email || undefined,
      });
      return NextResponse.json(result);
    }

    if (action === "BULK_PLACE") {
      const auth = await requireDesktopStaff(req, "content.curriculum.sections.reorder");
      if (!auth.authorized || !auth.user) {
        return NextResponse.json({ success: false, error: auth.error || "UNAUTHORIZED" }, { status: auth.status || 401 });
      }

      if (!folderId || typeof folderId !== "string") {
        return NextResponse.json(
          { success: false, error: "folderId is required for BULK_PLACE." },
          { status: 400 }
        );
      }
      const result = await bulkPlaceAssets({
        assetIds,
        folderId,
        actorId: auth.user.id,
        actorEmail: auth.user.email || undefined,
      });
      return NextResponse.json(result);
    }

    if (action === "BULK_UNLINK_FOLDER") {
      const auth = await requireDesktopStaff(req, "content.curriculum.sections.reorder");
      if (!auth.authorized || !auth.user) {
        return NextResponse.json({ success: false, error: auth.error || "UNAUTHORIZED" }, { status: auth.status || 401 });
      }

      if (!folderId || typeof folderId !== "string") {
        return NextResponse.json(
          { success: false, error: "folderId is required for BULK_UNLINK_FOLDER." },
          { status: 400 }
        );
      }
      const result = await bulkUnlinkFolderPlacements({
        assetIds,
        folderId,
        actorId: auth.user.id,
        actorEmail: auth.user.email || undefined,
      });
      return NextResponse.json(result);
    }

    return NextResponse.json(
      { success: false, error: "Invalid action. Supported: BULK_PLACE, BULK_UNLINK_FOLDER, BULK_DELETE_GLOBALLY." },
      { status: 400 }
    );
  } catch (error: any) {
    console.error("[Workspace Bulk Assets Error]:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to process bulk request." },
      { status: 500 }
    );
  }
}
