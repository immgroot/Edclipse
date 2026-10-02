import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser } from "@/lib/auth-server";
import { isPlatformStaffRole } from "@/lib/types";
import { hasPlatformPermission } from "@/lib/permissions/service";
import { downloadSupportAttachmentBuffer } from "@/lib/support-attachments";

export const dynamic = "force-dynamic";

/**
 * GET /api/support/attachments/[id]
 *
 * Secure private attachment serving endpoint:
 * - Checks user authentication and IDOR entitlement (ticket author or staff with support.view).
 * - If attachment is purged, returns 410 Gone with audit tombstone details.
 * - Streams/serves private image binary with proper Content-Type and caching headers.
 */
export async function GET(
  req: Request,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await props.params;
    const { user, error } = await requireActiveUser();
    if (error || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const attachment = await prisma.supportAttachment.findUnique({
      where: { id },
      include: {
        conversation: {
          select: { id: true, userId: true },
        },
        message: {
          select: { id: true, isInternalNote: true },
        },
      },
    });

    if (!attachment) {
      return NextResponse.json({ error: "Attachment not found" }, { status: 404 });
    }

    // IDOR / Permission verification
    const isAuthor = attachment.conversation.userId === user.id || attachment.uploadedById === user.id;
    let isAuthorizedStaff = false;

    if (!isAuthor && isPlatformStaffRole(user.role)) {
      isAuthorizedStaff =
        (await hasPlatformPermission(user.id, "support.view")) ||
        (await hasPlatformPermission(user.id, "support.resolve"));
    }

    if (!isAuthor && !isAuthorizedStaff) {
      return NextResponse.json({ error: "Access denied to this attachment" }, { status: 403 });
    }

    // Confidentiality Check: Attachments linked to internal notes are strictly staff-only
    if (attachment.message?.isInternalNote && !isAuthorizedStaff) {
      return NextResponse.json({ error: "Access denied to this attachment" }, { status: 403 });
    }

    // 5-Hour Retention Purge Check
    if (attachment.isPurged) {
      return NextResponse.json(
        {
          error: "Attachment has been purged per privacy retention policy (5-hour post-resolution purge).",
          isPurged: true,
          purgedAt: attachment.purgedAt,
          filename: attachment.originalName,
        },
        { status: 410 }
      );
    }

    // Fetch file buffer from Bunny Storage or safe local fallback
    const fileBuffer = await downloadSupportAttachmentBuffer(attachment.storagePath);
    if (!fileBuffer) {
      return NextResponse.json(
        { error: "Attachment file missing from storage." },
        { status: 404 }
      );
    }

    return new NextResponse(new Uint8Array(fileBuffer), {
      status: 200,
      headers: {
        "Content-Type": attachment.mimeType || "application/octet-stream",
        "Content-Length": fileBuffer.length.toString(),
        "Content-Disposition": `inline; filename="${encodeURIComponent(attachment.originalName)}"`,
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err: any) {
    console.error("[Serve Support Attachment Error]:", err);
    return NextResponse.json(
      { error: "Failed to retrieve attachment" },
      { status: 500 }
    );
  }
}
