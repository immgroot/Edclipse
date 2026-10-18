import { NextRequest, NextResponse } from "next/server";
import { requireDesktopStaff, parseJsonBody } from "@/lib/desktop-auth";
import { listWorkspaceAssets, getOrCreateAssetAndPlace, getOrCreateDefaultWorkspace } from "@/lib/workspace-service";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * GET /api/desktop/workspace/assets?workspaceId=...&folderId=...&type=...&search=...&page=...
 * Lists unified assets with folder placements and lecture linkages.
 */
export async function GET(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = await rateLimit(`desktop:workspace:assets:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rate.success) {
      return NextResponse.json({ success: false, error: "TOO_MANY_REQUESTS" }, { status: 429 });
    }

    const auth = await requireDesktopStaff(req, "content.curriculum.view");
    if (!auth.authorized || !auth.user) {
      return NextResponse.json({ success: false, error: auth.error || "UNAUTHORIZED" }, { status: auth.status || 401 });
    }

    const { searchParams } = new URL(req.url);
    let workspaceId = searchParams.get("workspaceId");
    if (!workspaceId) {
      const defaultWs = await getOrCreateDefaultWorkspace(null);
      workspaceId = defaultWs.id;
    }

    const folderId = searchParams.has("folderId") ? searchParams.get("folderId") : undefined;
    const type = searchParams.get("type") || undefined;
    const search = searchParams.get("search") || undefined;
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "50", 10) || 50));

    const result = await listWorkspaceAssets({
      workspaceId,
      folderId,
      type,
      search,
      page,
      limit,
    });

    return NextResponse.json({
      success: true,
      items: result.assets,
      assets: result.assets,
      totalItems: result.totalCount,
      totalCount: result.totalCount,
      page: result.page,
      limit: result.limit,
      totalPages: result.totalPages,
    });
  } catch (error: any) {
    console.error("[Workspace Assets GET Error]:", error);
    return NextResponse.json({ success: false, error: error.message || "INTERNAL_SERVER_ERROR" }, { status: 500 });
  }
}

/**
 * POST /api/desktop/workspace/assets
 * Creates or registers an asset and optionally places it in a folder.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = await rateLimit(`desktop:workspace:assets:post:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rate.success) {
      return NextResponse.json({ success: false, error: "TOO_MANY_REQUESTS" }, { status: 429 });
    }
    const parsed = await parseJsonBody(req);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;
    let {
      workspaceId,
      folderId,
      title,
      type,
      provider = "bunny_stream",
      providerRef,
      providerLibraryId,
      fileName,
      fileSize,
      mimeType,
      extension,
      duration,
      width,
      height,
      thumbnailUrl,
      status = "READY",
      metadata,
    } = body;

    const requiredCap = type === "VIDEO"
      ? "content.curriculum.video.upload"
      : "content.curriculum.attachments.upload";

    const auth = await requireDesktopStaff(req, requiredCap);
    if (!auth.authorized || !auth.user) {
      return NextResponse.json({ success: false, error: auth.error || "UNAUTHORIZED" }, { status: auth.status || 401 });
    }

    if (!title || !type || !providerRef) {
      return NextResponse.json(
        { success: false, error: "title, type, and providerRef are required." },
        { status: 400 }
      );
    }

    if (!workspaceId) {
      const defaultWs = await getOrCreateDefaultWorkspace(null);
      workspaceId = defaultWs.id;
    }

    const asset = await getOrCreateAssetAndPlace({
      workspaceId,
      folderId,
      title,
      type,
      provider,
      providerRef,
      providerLibraryId,
      fileName,
      fileSize,
      mimeType,
      extension,
      duration,
      width,
      height,
      thumbnailUrl,
      status,
      metadata,
      actorId: auth.user.id,
      actorEmail: auth.user.email || undefined,
    });

    return NextResponse.json({
      success: true,
      asset,
    });
  } catch (error: any) {
    console.error("[Workspace Assets POST Error]:", error);
    return NextResponse.json({ success: false, error: error.message || "INTERNAL_SERVER_ERROR" }, { status: 400 });
  }
}
