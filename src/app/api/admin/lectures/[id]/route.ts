import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffCapability40, requireStaffAnyCapability40 } from "@/lib/permissions/service-4-0";

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffAnyCapability40([
    "content.curriculum.lectures.edit",
    "content.curriculum.lectures.move",
  ]);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;

  try {
    const body = await req.json();
    const {
      title,
      description,
      videoProvider,
      videoUrl,
      duration,
      thumbnailUrl,
      status,
      sectionId,
      sortOrder,
    } = body;

    const existing = await prisma.lecture.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Lecture not found" }, { status: 404 });
    }

    const updated = await prisma.lecture.update({
      where: { id },
      data: {
        title: title !== undefined ? title.trim() : existing.title,
        description: description !== undefined ? description?.trim() || null : existing.description,
        videoProvider: videoProvider || existing.videoProvider,
        videoUrl: videoUrl !== undefined ? videoUrl.trim() : existing.videoUrl,
        duration: typeof duration === "number" ? Math.max(0, duration) : existing.duration,
        thumbnailUrl: thumbnailUrl !== undefined ? thumbnailUrl?.trim() || null : existing.thumbnailUrl,
        status: status || existing.status,
        sectionId: sectionId || existing.sectionId,
        sortOrder: typeof sortOrder === "number" ? sortOrder : existing.sortOrder,
      },
    });

    return NextResponse.json({ success: true, lecture: updated });
  } catch (error) {
    console.error("Lecture update error:", error);
    return NextResponse.json({ error: "Failed to update lecture" }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffCapability40("content.curriculum.lectures.delete");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;

  try {
    const existing = await prisma.lecture.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Lecture not found" }, { status: 404 });
    }

    await prisma.lecture.delete({
      where: { id },
    });

    return NextResponse.json({ success: true, message: "Lecture deleted successfully" });
  } catch (error) {
    console.error("Lecture delete error:", error);
    return NextResponse.json({ error: "Failed to delete lecture" }, { status: 500 });
  }
}
