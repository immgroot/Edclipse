import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const lectureId = searchParams.get("lectureId");
  const courseId = searchParams.get("courseId");

  try {
    const notes = await prisma.note.findMany({
      where: {
        userId: session.userId,
        ...(lectureId ? { lectureId } : {}),
        ...(courseId ? { courseId } : {}),
      },
      include: {
        lecture: {
          select: {
            id: true,
            title: true,
          },
        },
        course: {
          select: {
            id: true,
            title: true,
            slug: true,
          },
        },
      },
      orderBy: {
        timestamp: "asc",
      },
    });

    return NextResponse.json(
      { notes },
      {
        headers: {
          "Cache-Control": "private, no-cache, no-store, max-age=0, must-revalidate",
        },
      }
    );
  } catch (error) {
    console.error("Notes get error:", error);
    return NextResponse.json({ error: "Failed to fetch notes" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { lectureId, courseId, content, timestamp } = body;

    if (!lectureId || !courseId || !content || !content.trim()) {
      return NextResponse.json(
        { error: "lectureId, courseId and content are required" },
        { status: 400 }
      );
    }

    const note = await prisma.note.create({
      data: {
        userId: session.userId,
        lectureId,
        courseId,
        content: content.trim(),
        timestamp: typeof timestamp === "number" ? timestamp : null,
      },
      include: {
        lecture: {
          select: { id: true, title: true },
        },
      },
    });

    return NextResponse.json({ success: true, note });
  } catch (error) {
    console.error("Note create error:", error);
    return NextResponse.json({ error: "Failed to create note" }, { status: 500 });
  }
}
