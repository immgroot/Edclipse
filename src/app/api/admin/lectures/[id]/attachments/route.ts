import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import {
  ensureAttachmentsDir,
  sanitizeFilename,
  formatBytes,
  detectFileType,
  ATTACHMENTS_DIR,
} from "@/lib/storage";
import { promises as fsPromises } from "fs";
import path from "path";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffCapability40("content.curriculum.view");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id: lectureId } = await params;

  try {
    const attachments = await prisma.attachment.findMany({
      where: { lectureId },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({ attachments });
  } catch (error) {
    console.error("Fetch attachments error:", error);
    return NextResponse.json({ error: "Failed to fetch attachments" }, { status: 500 });
  }
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffCapability40("content.curriculum.attachments.upload");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id: lectureId } = await params;

  try {
    const lecture = await prisma.lecture.findUnique({
      where: { id: lectureId },
    });
    if (!lecture) {
      return NextResponse.json({ error: "Lecture not found" }, { status: 404 });
    }

    const contentType = req.headers.get("content-type") || "";

    // 1. Multipart Form Data (Direct File Upload)
    if (contentType.includes("multipart/form-data")) {
      await ensureAttachmentsDir();
      const formData = await req.formData();
      const file = formData.get("file") as File | null;
      const customTitle = formData.get("title") as string | null;

      if (!file) {
        return NextResponse.json({ error: "No file provided" }, { status: 400 });
      }

      const originalName = file.name || "attachment";
      const cleanName = sanitizeFilename(originalName);
      const uniqueName = `att_${Date.now()}_${Math.random().toString(36).substring(2, 7)}_${cleanName}`;
      const destPath = path.join(ATTACHMENTS_DIR, uniqueName);

      const buffer = Buffer.from(await file.arrayBuffer());
      await fsPromises.writeFile(destPath, buffer);

      const title = customTitle?.trim() || originalName;
      const fileType = detectFileType(originalName, file.type);
      const fileSize = formatBytes(file.size);

      const attachment = await prisma.attachment.create({
        data: {
          lectureId,
          title,
          fileUrl: `local:${uniqueName}`,
          fileType,
          fileSize,
        },
      });

      return NextResponse.json({ success: true, attachment }, { status: 201 });
    }

    // 2. JSON Body (URL / Cloud Storage Attachment)
    const body = await req.json();
    const { title, fileUrl, fileType, fileSize } = body;

    if (!title || !title.trim()) {
      return NextResponse.json({ error: "Attachment title is required" }, { status: 400 });
    }
    if (!fileUrl || !fileUrl.trim()) {
      return NextResponse.json({ error: "Attachment file URL is required" }, { status: 400 });
    }

    const detectedType = fileType || detectFileType(fileUrl);
    const attachment = await prisma.attachment.create({
      data: {
        lectureId,
        title: title.trim(),
        fileUrl: fileUrl.trim(),
        fileType: detectedType,
        fileSize: fileSize || null,
      },
    });

    return NextResponse.json({ success: true, attachment }, { status: 201 });
  } catch (error) {
    console.error("Create attachment error:", error);
    return NextResponse.json({ error: "Failed to create attachment" }, { status: 500 });
  }
}
