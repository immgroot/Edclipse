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

    let buffer: Buffer;
    let filename: string;
    let mimeType: string | undefined;
    let workspaceId: string | null = null;
    let folderId: string | null = null;

    const contentType = req.headers.get("content-type") || "";
    const { searchParams } = new URL(req.url);

    let courseId: string | null = null;
    let assetId: string | null = null;
    let versionId: string | null = null;

    if (contentType.includes("application/json")) {
      const body = await req.json().catch(() => ({}));
      filename = body.fileName || body.filename || body.title || "resource.vtt";
      mimeType = body.mimeType || "text/vtt";
      workspaceId = body.workspaceId || null;
      folderId = body.folderId || null;
      courseId = body.courseId || null;
      assetId = body.assetId || null;
      versionId = body.versionId || null;

      if (body.contentBase64) {
        buffer = Buffer.from(body.contentBase64, "base64");
      } else if (body.contentText !== undefined || body.content !== undefined) {
        buffer = Buffer.from(body.contentText || body.content || "", "utf8");
      } else {
        return NextResponse.json(
          { success: false, error: "Missing contentText or contentBase64 payload in JSON request." },
          { status: 400 }
        );
      }
    } else if (
      contentType.includes("text/vtt") ||
      contentType.includes("text/plain") ||
      contentType.includes("application/x-subrip")
    ) {
      const rawText = await req.text();
      buffer = Buffer.from(rawText, "utf8");
      filename =
        req.headers.get("x-filename") ||
        searchParams.get("filename") ||
        (contentType.includes("text/vtt") ? "subtitles.vtt" : "subtitles.srt");
      mimeType = contentType.includes("text/vtt")
        ? "text/vtt"
        : contentType.includes("application/x-subrip")
        ? "application/x-subrip"
        : "text/plain";
      workspaceId = req.headers.get("x-workspace-id") || searchParams.get("workspaceId") || null;
      folderId = req.headers.get("x-folder-id") || searchParams.get("folderId") || null;
      courseId = req.headers.get("x-course-id") || searchParams.get("courseId") || null;
      assetId = req.headers.get("x-asset-id") || searchParams.get("assetId") || null;
      versionId = req.headers.get("x-version-id") || searchParams.get("versionId") || null;
    } else {
      const formData = await req.formData();
      const file = formData.get("file") as File | null;

      if (!file) {
        return NextResponse.json(
          { success: false, error: "No file was uploaded. Please provide a file field." },
          { status: 400 }
        );
      }

      filename = file.name;
      mimeType = file.type || undefined;
      workspaceId = formData.get("workspaceId") as string | null;
      folderId = formData.get("folderId") as string | null;
      courseId = formData.get("courseId") as string | null;
      assetId = formData.get("assetId") as string | null;
      versionId = formData.get("versionId") as string | null;

      const arrayBuffer = await file.arrayBuffer();
      buffer = Buffer.from(arrayBuffer);
    }

    // Safe MIME fallback if missing or generic binary
    if (!mimeType || mimeType === "application/octet-stream") {
      const lower = filename.toLowerCase();
      if (lower.endsWith(".vtt")) mimeType = "text/vtt";
      else if (lower.endsWith(".srt")) mimeType = "application/x-subrip";
      else if (lower.endsWith(".pdf")) mimeType = "application/pdf";
      else if (lower.endsWith(".txt")) mimeType = "text/plain";
      else if (lower.endsWith(".md")) mimeType = "text/markdown";
      else if (lower.endsWith(".json")) mimeType = "application/json";
    }

    if (!workspaceId) {
      const defaultWs = await getOrCreateDefaultWorkspace();
      workspaceId = defaultWs.id;
    }

    const asset = await uploadAndRegisterWorkspaceAsset({
      fileBuffer: buffer,
      filename,
      mimeType,
      workspaceId,
      folderId: folderId && folderId !== "root" ? folderId : null,
      courseId: courseId || undefined,
      assetId: assetId || undefined,
      versionId: versionId || undefined,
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
