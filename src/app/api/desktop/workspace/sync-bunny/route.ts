import { NextRequest, NextResponse } from "next/server";
import { requireDesktopStaff } from "@/lib/desktop-auth";
import { listBunnyVideos, isBunnyConfigured } from "@/lib/bunny";
import { getOrCreateAssetAndPlace, getOrCreateDefaultWorkspace } from "@/lib/workspace-service";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * POST /api/desktop/workspace/sync-bunny
 * Synchronizes existing Bunny Stream videos into the unified workspace asset repository
 * without duplicating underlying assets.
 * Security: content.curriculum.video.sync_bunny
 */
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = await rateLimit(`desktop:workspace:sync-bunny:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rate.success) {
      return NextResponse.json({ success: false, error: "TOO_MANY_REQUESTS" }, { status: 429 });
    }

    const auth = await requireDesktopStaff(req, "content.curriculum.video.sync_bunny");
    if (!auth.authorized || !auth.user) {
      return NextResponse.json({ success: false, error: auth.error || "UNAUTHORIZED" }, { status: auth.status || 401 });
    }

    if (!isBunnyConfigured()) {
      return NextResponse.json(
        { success: false, error: "BUNNY_NOT_CONFIGURED", message: "Bunny Stream credentials not configured on server." },
        { status: 503 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { workspaceId: reqWorkspaceId, folderId } = body;

    const workspace = reqWorkspaceId
      ? { id: reqWorkspaceId }
      : await getOrCreateDefaultWorkspace();

    // Fetch batch of videos from Bunny
    const result = await listBunnyVideos({ page: 1, itemsPerPage: 100 });
    if (!result.success || !result.items) {
      return NextResponse.json({ success: false, error: result.error || "Failed to list Bunny videos." }, { status: 502 });
    }

    let syncedCount = 0;
    for (const vid of result.items) {
      await getOrCreateAssetAndPlace({
        workspaceId: workspace.id,
        folderId: folderId || null,
        title: vid.title || "Untitled Video",
        type: "VIDEO",
        provider: "bunny_stream",
        providerRef: vid.id,
        providerLibraryId: (vid as any).videoLibraryId ? String((vid as any).videoLibraryId) : "763761",
        fileSize: vid.storageSize || 0,
        duration: vid.length || 0,
        width: vid.width || 0,
        height: vid.height || 0,
        thumbnailUrl: vid.thumbnailUrl || undefined,
        status: vid.status || "READY",
        actorId: auth.user.id,
        actorEmail: auth.user.email || undefined,
      });
      syncedCount++;
    }

    return NextResponse.json({
      success: true,
      syncedCount,
      totalBunnyItems: result.totalItems,
      workspaceId: workspace.id,
    });
  } catch (error: any) {
    console.error("[Workspace Sync Bunny Error]:", error);
    return NextResponse.json({ success: false, error: error.message || "INTERNAL_SERVER_ERROR" }, { status: 500 });
  }
}
