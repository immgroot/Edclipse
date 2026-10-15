import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { downloadResourceBuffer, verifyResourceDownloadSignature } from "@/lib/bunny-storage-service";
import { verifyDesktopAccessToken } from "@/lib/desktop-auth";

export const dynamic = "force-dynamic";

/**
 * GET /api/desktop/workspace/resources/download?assetId=...&expires=...&signature=...
 * Authenticated resource retrieval and streaming endpoint for Course Workspace non-stream assets.
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const assetId = searchParams.get("assetId");
    const expires = searchParams.get("expires");
    const signature = searchParams.get("signature");

    if (!assetId) {
      return NextResponse.json({ success: false, error: "assetId is required." }, { status: 400 });
    }

    // Authenticate via either Bearer token (staff) or valid cryptographic HMAC signature
    let isAuthorized = false;
    const authHeader = req.headers.get("authorization");
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.replace("Bearer ", "").trim();
      const verified = await verifyDesktopAccessToken(token);
      if (verified.valid) {
        isAuthorized = true;
      }
    }

    if (!isAuthorized && expires && signature) {
      const expiresUnix = parseInt(expires, 10);
      if (verifyResourceDownloadSignature(assetId, expiresUnix, signature)) {
        isAuthorized = true;
      }
    }

    if (!isAuthorized) {
      return NextResponse.json(
        { success: false, error: "Access denied. Valid staff token or unexpired cryptographic signature required." },
        { status: 401 }
      );
    }

    const asset = await prisma.asset.findUnique({
      where: { id: assetId },
    });

    if (!asset || asset.isDeleted) {
      return NextResponse.json({ success: false, error: "Asset not found." }, { status: 404 });
    }

    const buffer = await downloadResourceBuffer(asset.providerRef);
    if (!buffer) {
      return NextResponse.json(
        { success: false, error: "File data not found in storage zone." },
        { status: 404 }
      );
    }

    const contentType = asset.mimeType || "application/octet-stream";
    const filename = asset.fileName || `${asset.title}.bin`;

    return new Response(buffer as any, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Length": buffer.length.toString(),
        "Content-Disposition": `inline; filename="${encodeURIComponent(filename)}"`,
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (error: any) {
    console.error("[Workspace Resource Download Error]:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to download resource." },
      { status: 500 }
    );
  }
}
