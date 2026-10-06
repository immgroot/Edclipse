import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import { getSafeAttachmentPath } from "@/lib/storage";
import { promises as fsPromises } from "fs";

export const dynamic = "force-dynamic";

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffCapability40("content.curriculum.attachments.delete");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;

  try {
    const attachment = await prisma.attachment.findUnique({
      where: { id },
    });

    if (!attachment) {
      return NextResponse.json({ error: "Attachment not found" }, { status: 404 });
    }

    // If local file, delete from disk
    if (attachment.fileUrl.startsWith("local:")) {
      const localPath = getSafeAttachmentPath(attachment.fileUrl);
      if (localPath) {
        try {
          await fsPromises.unlink(localPath);
        } catch (e) {
          console.warn("Could not remove file on disk:", e);
        }
      }
    }

    await prisma.attachment.delete({
      where: { id },
    });

    return NextResponse.json({ success: true, message: "Attachment deleted" });
  } catch (error) {
    console.error("Delete attachment error:", error);
    return NextResponse.json({ error: "Failed to delete attachment" }, { status: 500 });
  }
}
