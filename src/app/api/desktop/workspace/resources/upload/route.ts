import { NextRequest, NextResponse } from "next/server";
import { requireDesktopStaff } from "@/lib/desktop-auth";
import { getOrCreateDefaultWorkspace } from "@/lib/workspace-service";
import { uploadAndRegisterWorkspaceAsset, getBunnyStorageConfig } from "@/lib/bunny-storage-service";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * GET /api/desktop/workspace/resources/upload
 * Returns current cloud storage configuration status and availability.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireDesktopStaff(req, "content.curriculum.view");
    if (!auth.authorized || !auth.user) {
      return NextResponse.json({ success: false, error: auth.error || "UNAUTHORIZED" }, { status: auth.status || 401 });
    }

    const config = getBunnyStorageConfig();
    return NextResponse.json({
      success: true,
      provider: "bunny_storage",
      isConfigured: config.isConfigured,
      zoneName: config.isConfigured ? config.zoneName : null,
      status: config.isConfigured ? "CONFIGURED" : "NOT_CONFIGURED",
      message: config.isConfigured
        ? "Bunny Storage edge zone is active and ready for cloud resource uploads."
        : "Bunny Storage edge zone is not configured on this server. Cloud resource uploads are disabled until an approved storage provider is provisioned."
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message || "INTERNAL_SERVER_ERROR" }, { status: 500 });
  }
}

/**
 * POST /api/desktop/workspace/resources/upload
 * Handles multipart file upload of non-stream educational resources (PDFs, Notes, Docs, Archives, Images)
 * Uploads to Bunny Storage or local disk fallback and registers in Course Workspace.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = await rateLimit(`desktop:workspace:resources:upload:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rate.success) {
      return NextResponse.json({ success: false, error: "TOO_MANY_REQUESTS" }, { status: 429 });
    }

    const auth = await requireDesktopStaff(req, "content.curriculum.attachments.upload");
    if (!auth.authorized || !auth.user) {
      return NextResponse.json({ success: false, error: auth.error || "UNAUTHORIZED" }, { status: auth.status || 401 });
    }

    const formData = await req.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json(
        { success: false, error: "No file was uploaded. Please provide a file field." },
        { status: 400 }
      );
    }

    let workspaceId = formData.get("workspaceId") as string | null;
    if (!workspaceId) {
      const defaultWs = await getOrCreateDefaultWorkspace();
      workspaceId = defaultWs.id;
    }

    const folderId = formData.get("folderId") as string | null;

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const asset = await uploadAndRegisterWorkspaceAsset({
      fileBuffer: buffer,
      filename: file.name,
      mimeType: file.type || undefined,
      workspaceId,
      folderId: folderId && folderId !== "root" ? folderId : null,
      actorId: auth.user.id,
      actorEmail: auth.user.email || undefined,
    });

    return NextResponse.json({
      success: true,
      asset: {
        ...asset,
        fileSize: Number(asset.fileSize),
        metadata: typeof asset.metadata === "string" ? JSON.parse(asset.metadata) : asset.metadata,
      },
    });
  } catch (error: any) {
    console.error("[Workspace Resource Upload Error]:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to upload resource." },
      { status: 500 }
    );
  }
}
