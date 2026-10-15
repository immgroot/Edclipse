import { NextRequest, NextResponse } from "next/server";
import { requireDesktopStaff } from "@/lib/desktop-auth";
import { listWorkspaceAssets, getOrCreateAssetAndPlace } from "@/lib/workspace-service";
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
    const workspaceId = searchParams.get("workspaceId");
    if (!workspaceId) {
      return NextResponse.json({ success: false, error: "workspaceId is required." }, { status: 400 });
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
      ...result,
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
    const body = await req.json();
    const {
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

    if (!workspaceId || !title || !type || !providerRef) {
      return NextResponse.json(
        { success: false, error: "workspaceId, title, type, and providerRef are required." },
        { status: 400 }
      );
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
