import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser } from "@/lib/auth-server";
import { isPlatformStaffRole } from "@/lib/types";
import { hasStaffCapability40 } from "@/lib/permissions/service-4-0";
import {
  MAX_ATTACHMENT_SIZE_BYTES,
  validateImageMagicBytes,
  saveSupportAttachmentFile,
} from "@/lib/support-attachments";

export const dynamic = "force-dynamic";

/**
 * POST /api/support/[id]/attachments
 *
 * Uploads an image attachment (JPEG, PNG, WEBP <= 5MB) for a support conversation.
 * Verifies authentication, IDOR permissions, extension, file size, and magic bytes.
 */
export async function POST(
  req: Request,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await props.params;
    const { user, error } = await requireActiveUser();
    if (error || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const conversation = await prisma.supportConversation.findUnique({
      where: { id },
    });

    if (!conversation) {
      return NextResponse.json({ error: "Support ticket not found" }, { status: 404 });
    }

    // Permission check
    const isAuthor = conversation.userId === user.id;
    let isAuthorizedStaff = false;

    if (!isAuthor && isPlatformStaffRole(user.role)) {
      isAuthorizedStaff = await hasStaffCapability40(user.id, "support.ticket.reply");
    }

    if (!isAuthor && !isAuthorizedStaff) {
      return NextResponse.json({ error: "Access denied to upload attachments to this ticket" }, { status: 403 });
    }

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const messageId = (formData.get("messageId") as string) || null;

    if (!file) {
      return NextResponse.json({ error: "No file attached" }, { status: 400 });
    }

    // 1. File Size Verification (Max 5 MB)
    if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
      return NextResponse.json(
        { error: "Image file size exceeds the 5 MB limit.", code: "FILE_TOO_LARGE" },
        { status: 400 }
      );
    }

    const originalName = file.name || "attachment.jpg";
    const lowerName = originalName.toLowerCase();
    const hasValidExt =
      lowerName.endsWith(".jpg") ||
      lowerName.endsWith(".jpeg") ||
      lowerName.endsWith(".png") ||
      lowerName.endsWith(".webp");

    if (!hasValidExt) {
      return NextResponse.json(
        { error: "Unsupported file extension. Only JPG, PNG, and WEBP images are allowed.", code: "INVALID_EXTENSION" },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // 2. Magic Bytes / Deep Content MIME Verification
    const magicCheck = validateImageMagicBytes(buffer);
    if (!magicCheck.isValid) {
      return NextResponse.json(
        { error: "Invalid image format. Magic bytes verification failed for this file.", code: "INVALID_MAGIC_BYTES" },
        { status: 400 }
      );
    }

    // 3. Save to disk
    const { filename, storagePath } = await saveSupportAttachmentFile(
      buffer,
      originalName,
      magicCheck.detectedMime
    );

    // 4. Calculate purge timestamp if ticket is already resolved/closed
    let purgeAfter: Date | null = null;
    if (conversation.status === "RESOLVED" || conversation.status === "CLOSED") {
      const baseTime = conversation.resolvedAt || new Date();
      purgeAfter = new Date(baseTime.getTime() + 5 * 60 * 60 * 1000); // 5 hours post-resolution
    }

    // 5. Create database record
    const attachment = await prisma.supportAttachment.create({
      data: {
        conversationId: id,
        messageId: messageId || undefined,
        uploadedById: user.id,
        filename,
        originalName,
        mimeType: magicCheck.detectedMime,
        fileSizeBytes: buffer.length,
        storagePath,
        purgeAfter,
      },
      select: {
        id: true,
        filename: true,
        originalName: true,
        mimeType: true,
        fileSizeBytes: true,
        isPurged: true,
        purgeAfter: true,
        createdAt: true,
      },
    });

    return NextResponse.json({
      success: true,
      attachment,
    });
  } catch (err: any) {
    console.error("[Support Attachment Upload Error]:", err);
    if (err?.code === "STORAGE_CONFIG_MISSING") {
      return NextResponse.json(
        {
          error: "Support storage is temporarily unconfigured. Please contact support via email or Discord.",
          code: "STORAGE_CONFIG_MISSING",
        },
        { status: 503 }
      );
    }
    if (err?.code === "BUNNY_STORAGE_ERROR" || err?.code === "BUNNY_NETWORK_ERROR") {
      return NextResponse.json(
        {
          error: "Storage upload service failed. Please try again with a different image or submit text only.",
          code: err.code,
        },
        { status: 502 }
      );
    }
    return NextResponse.json(
      { error: err?.message || "Couldn't upload image. Please try again.", code: "UPLOAD_FAILED" },
      { status: 500 }
    );
  }
}
