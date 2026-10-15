import { NextRequest, NextResponse } from "next/server";
import { requireDesktopStaff } from "@/lib/desktop-auth";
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

    const body = await req.json();
    const { action, assetIds, folderId } = body;

    const requiredCap = action === "BULK_DELETE_GLOBALLY"
      ? "content.curriculum.attachments.delete"
      : "content.curriculum.sections.reorder";

    const auth = await requireDesktopStaff(req, requiredCap);
    if (!auth.authorized || !auth.user) {
      return NextResponse.json({ success: false, error: auth.error || "UNAUTHORIZED" }, { status: auth.status || 401 });
    }

    if (!Array.isArray(assetIds) || assetIds.length === 0) {
      return NextResponse.json(
        { success: false, error: "assetIds must be a non-empty array of asset IDs." },
        { status: 400 }
      );
    }

    if (action === "BULK_PLACE") {
      if (!folderId) {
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
      if (!folderId) {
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

    if (action === "BULK_DELETE_GLOBALLY") {
      const result = await bulkDeleteAssets({
        assetIds,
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
