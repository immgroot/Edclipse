import { NextRequest, NextResponse } from "next/server";
import { requireDesktopStaff, parseJsonBody } from "@/lib/desktop-auth";
import { getFolderHierarchy, createFolder, getOrCreateDefaultWorkspace } from "@/lib/workspace-service";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * GET /api/desktop/workspace/folders?workspaceId=...
 * Lists all folders and tree hierarchy in the workspace.
 * Security: content.curriculum.view
 */
export async function GET(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = await rateLimit(`desktop:workspace:folders:${ip}`, RATE_LIMIT_CONFIGS.general);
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

    const folders = await getFolderHierarchy(workspaceId);

    return NextResponse.json({
      success: true,
      folders,
    });
  } catch (error: any) {
    console.error("[Workspace Folders GET Error]:", error);
    return NextResponse.json({ success: false, error: error.message || "INTERNAL_SERVER_ERROR" }, { status: 500 });
  }
}

/**
 * POST /api/desktop/workspace/folders
 * Creates a new subfolder in the workspace.
 * Security: content.curriculum.sections.create (write capability)
 */
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = await rateLimit(`desktop:workspace:folders:create:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rate.success) {
      return NextResponse.json({ success: false, error: "TOO_MANY_REQUESTS" }, { status: 429 });
    }

    const auth = await requireDesktopStaff(req, "content.curriculum.sections.create");
    if (!auth.authorized || !auth.user) {
      return NextResponse.json({ success: false, error: auth.error || "UNAUTHORIZED" }, { status: auth.status || 401 });
    }

    const parsed = await parseJsonBody(req);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;
    let { workspaceId, name, parentId, color, icon } = body;

    if (!name) {
      return NextResponse.json({ success: false, error: "Folder name is required." }, { status: 400 });
    }

    if (!workspaceId) {
      const defaultWs = await getOrCreateDefaultWorkspace(null);
      workspaceId = defaultWs.id;
    }

    const folder = await createFolder({
      workspaceId,
      name,
      parentId: parentId || null,
      color,
      icon,
      actorId: auth.user.id,
      actorEmail: auth.user.email || undefined,
    });

    return NextResponse.json({
      success: true,
      folder,
    });
  } catch (error: any) {
    console.error("[Workspace Folders POST Error]:", error);
    return NextResponse.json({ success: false, error: error.message || "INTERNAL_SERVER_ERROR" }, { status: 400 });
  }
}
