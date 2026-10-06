import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";

export async function POST(req: Request) {
  const auth = await requireStaffCapability40("content.curriculum.lectures.create");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json();
    const {
      sectionId,
      title,
      description,
      videoProvider,
      videoUrl,
      duration,
      thumbnailUrl,
      status,
    } = body;

    if (!sectionId || !title || !title.trim() || !videoUrl || !videoUrl.trim()) {
      return NextResponse.json(
        { error: "Section, lecture title, and video URL are required." },
        { status: 400 }
      );
    }

    const count = await prisma.lecture.count({
      where: { sectionId },
    });

    const parsedDuration =
      typeof duration === "number"
        ? Math.max(0, duration)
        : typeof duration === "string"
        ? parseInt(duration, 10) || 0
        : 0;

    const lecture = await prisma.lecture.create({
      data: {
        sectionId,
        title: title.trim(),
        description: description?.trim() || null,
        videoProvider: videoProvider || "bunny",
        videoUrl: videoUrl.trim(),
        duration: parsedDuration,
        thumbnailUrl: thumbnailUrl?.trim() || null,
        status: status || "PUBLISHED",
        sortOrder: count + 1,
      },
    });

    return NextResponse.json({ success: true, lecture });
  } catch (error) {
    console.error("Lecture create error:", error);
    return NextResponse.json({ error: "Failed to create lecture" }, { status: 500 });
  }
}
