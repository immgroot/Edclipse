import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireDesktopStaff, safeJsonParse } from "@/lib/desktop-auth";
import { removeAssetPlacement } from "@/lib/workspace-service";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * GET /api/desktop/workspace/assets/[id]
 * Retrieves asset details, technical specs, placements, and curriculum links.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: assetId } = await params;
    const ip = getClientIp(req);
    const rate = await rateLimit(`desktop:workspace:asset:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rate.success) {
      return NextResponse.json({ success: false, error: "TOO_MANY_REQUESTS" }, { status: 429 });
    }

    const auth = await requireDesktopStaff(req, "content.curriculum.view");
    if (!auth.authorized || !auth.user) {
      return NextResponse.json({ success: false, error: auth.error || "UNAUTHORIZED" }, { status: auth.status || 401 });
    }

    const asset = await prisma.asset.findUnique({
      where: { id: assetId },
      include: {
        placements: {
          include: {
            folder: true,
          },
        },
        lectureAssociations: {
          include: {
            lecture: {
              include: {
                section: {
                  include: {
                    course: {
                      select: { id: true, title: true, slug: true },
                    },
                  },
                },
              },
            },
          },
        },
        courseAssociations: {
          include: {
            course: {
              select: { id: true, title: true, slug: true },
            },
          },
        },
        versions: true,
      },
    });

    if (!asset || asset.isDeleted) {
      return NextResponse.json({ success: false, error: "Asset not found." }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      asset: {
        ...asset,
        fileSize: Number(asset.fileSize),
        metadata: safeJsonParse(asset.metadata, {}),
      },
    });
  } catch (error: any) {
    console.error("[Workspace Asset GET Error]:", error);
    return NextResponse.json({ success: false, error: error.message || "INTERNAL_SERVER_ERROR" }, { status: 500 });
  }
}

/**
 * DELETE /api/desktop/workspace/assets/[id]?folderId=...
 * If folderId is provided: removes placement from that specific folder.
 * If folderId is omitted: soft-deletes the asset (requires explicit deletion authority).
 */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: assetId } = await params;
    const ip = getClientIp(req);
    const rate = await rateLimit(`desktop:workspace:asset:delete:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rate.success) {
      return NextResponse.json({ success: false, error: "TOO_MANY_REQUESTS" }, { status: 429 });
    }

    const { searchParams } = new URL(req.url);
    const folderId = searchParams.get("folderId");

    let requiredCap = "content.curriculum.attachments.delete";
    if (folderId) {
      requiredCap = "content.curriculum.sections.edit";
    } else {
      const targetAsset = await prisma.asset.findUnique({
        where: { id: assetId },
        select: { type: true, isDeleted: true },
      });
      if (!targetAsset || targetAsset.isDeleted) {
        return NextResponse.json({ success: false, error: "Asset not found." }, { status: 404 });
      }
      if (targetAsset.type === "VIDEO") {
        requiredCap = "content.curriculum.video.delete_file";
      }
    }

    const auth = await requireDesktopStaff(req, requiredCap);
    if (!auth.authorized || !auth.user) {
      return NextResponse.json({ success: false, error: auth.error || "UNAUTHORIZED" }, { status: auth.status || 401 });
    }

    if (folderId) {
      // Remove placement only
      await removeAssetPlacement(assetId, folderId, auth.user.id, auth.user.email || undefined);
      return NextResponse.json({ success: true, removedPlacement: true });
    }

    // Full asset soft-delete
    await prisma.$transaction(async (tx) => {
      const asset = await tx.asset.findUnique({ where: { id: assetId } });
      if (!asset) throw new Error("Asset not found.");

      await tx.asset.update({
        where: { id: assetId },
        data: {
          isDeleted: true,
          deletedAt: new Date(),
        },
      });

      await tx.workspaceAuditEvent.create({
        data: {
          workspaceId: asset.workspaceId,
          action: "ASSET_DELETE",
          entityType: "ASSET",
          entityId: assetId,
          actorId: auth.user.id,
          actorEmail: auth.user.email || undefined,
          details: JSON.stringify({ softDeleted: true, title: asset.title }),
        },
      });
    });

    return NextResponse.json({ success: true, softDeleted: true });
  } catch (error: any) {
    console.error("[Workspace Asset DELETE Error]:", error);
    return NextResponse.json({ success: false, error: error.message || "INTERNAL_SERVER_ERROR" }, { status: 400 });
  }
}
