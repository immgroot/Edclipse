import { NextRequest, NextResponse } from "next/server";
import { requireDesktopStaff, parseJsonBody } from "@/lib/desktop-auth";
import { moveFolder, renameFolder, deleteFolder } from "@/lib/workspace-service";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * PATCH /api/desktop/workspace/folders/[id]
 * Renames or moves a folder.
 * Body: { action: "RENAME", name: "..." } | { action: "MOVE", newParentId: "..." | null }
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: folderId } = await params;
    const ip = getClientIp(req);
    const rate = await rateLimit(`desktop:workspace:folders:patch:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rate.success) {
      return NextResponse.json({ success: false, error: "TOO_MANY_REQUESTS" }, { status: 429 });
    }
    const parsed = await parseJsonBody(req);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;
    const { action, name, newParentId } = body;

    const requiredCap = action === "MOVE"
      ? "content.curriculum.sections.reorder"
      : "content.curriculum.sections.edit";

    const auth = await requireDesktopStaff(req, requiredCap);
    if (!auth.authorized || !auth.user) {
      return NextResponse.json({ success: false, error: auth.error || "UNAUTHORIZED" }, { status: auth.status || 401 });
    }

    if (action === "RENAME") {
      if (!name) {
        return NextResponse.json({ success: false, error: "New name is required." }, { status: 400 });
      }
      const updated = await renameFolder(folderId, name, auth.user.id, auth.user.email || undefined);
      return NextResponse.json({ success: true, folder: updated });
    }

    if (action === "MOVE") {
      const updated = await moveFolder({
        folderId,
        newParentId: newParentId === undefined ? null : newParentId,
        actorId: auth.user.id,
        actorEmail: auth.user.email || undefined,
      });
      return NextResponse.json({ success: true, folder: updated });
    }

    return NextResponse.json({ success: false, error: "Invalid action. Expected RENAME or MOVE." }, { status: 400 });
  } catch (error: any) {
    console.error("[Workspace Folder PATCH Error]:", error);
    return NextResponse.json({ success: false, error: error.message || "INTERNAL_SERVER_ERROR" }, { status: 400 });
  }
}

/**
 * DELETE /api/desktop/workspace/folders/[id]
 * Soft-deletes a folder (leaving underlying assets intact).
 */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: folderId } = await params;
    const ip = getClientIp(req);
    const rate = await rateLimit(`desktop:workspace:folders:delete:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rate.success) {
      return NextResponse.json({ success: false, error: "TOO_MANY_REQUESTS" }, { status: 429 });
    }

    const auth = await requireDesktopStaff(req, "content.curriculum.sections.delete");
    if (!auth.authorized || !auth.user) {
      return NextResponse.json({ success: false, error: auth.error || "UNAUTHORIZED" }, { status: auth.status || 401 });
    }

    const res = await deleteFolder(folderId, auth.user.id, auth.user.email || undefined);
    return NextResponse.json(res);
  } catch (error: any) {
    console.error("[Workspace Folder DELETE Error]:", error);
    return NextResponse.json({ success: false, error: error.message || "INTERNAL_SERVER_ERROR" }, { status: 400 });
  }
}
