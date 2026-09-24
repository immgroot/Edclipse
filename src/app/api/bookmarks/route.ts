import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const bookmarks = await prisma.bookmark.findMany({
      where: {
        userId: session.userId,
      },
      include: {
        lecture: {
          select: {
            id: true,
            title: true,
            duration: true,
            section: {
              select: {
                title: true,
              },
            },
          },
        },
        course: {
          select: {
            id: true,
            title: true,
            slug: true,
            thumbnailUrl: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    return NextResponse.json(
      { bookmarks },
      {
        headers: {
          "Cache-Control": "private, no-cache, no-store, max-age=0, must-revalidate",
        },
      }
    );
  } catch (error) {
    console.error("Bookmarks fetch error:", error);
    return NextResponse.json({ error: "Failed to fetch bookmarks" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { courseId, lectureId } = body;

    if (!courseId || !lectureId) {
      return NextResponse.json(
        { error: "courseId and lectureId are required" },
        { status: 400 }
      );
    }

    const existing = await prisma.bookmark.findUnique({
      where: {
        userId_lectureId: {
          userId: session.userId,
          lectureId,
        },
      },
    });

    if (existing) {
      await prisma.bookmark.delete({
        where: { id: existing.id },
      });
      return NextResponse.json({ isBookmarked: false });
    } else {
      await prisma.bookmark.create({
        data: {
          userId: session.userId,
          courseId,
          lectureId,
        },
      });
      return NextResponse.json({ isBookmarked: true });
    }
  } catch (error) {
    console.error("Bookmark toggle error:", error);
    return NextResponse.json({ error: "Failed to toggle bookmark" }, { status: 500 });
  }
}
