import { isPlatformStaffRole } from "@/lib/types";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";

export async function POST(req: Request) {
  const session = await getSession();
  if (!session || !isPlatformStaffRole(session.role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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
        videoProvider: videoProvider || "google-drive",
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
