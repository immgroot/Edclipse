import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser, checkLectureEntitlement } from "@/lib/auth-server";
import { requireFeature } from "@/lib/features/service";

export const dynamic = "force-dynamic";

export async function GET() {
  const gate = await requireFeature("feature.bookmarks");
  if (!gate.allowed) return gate.response;

  const { user, error: authError } = await requireActiveUser();
  if (authError || !user) {
    if (authError === "ACCOUNT_PENDING") {
      return NextResponse.json({ error: "Your account is pending administrator approval." }, { status: 403 });
    }
    if (authError === "ACCOUNT_SUSPENDED") {
      return NextResponse.json({ error: "Your account has been suspended." }, { status: 403 });
    }
    if (authError === "ACCOUNT_REJECTED") {
      return NextResponse.json({ error: "Your account application was rejected." }, { status: 403 });
    }
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const bookmarks = await prisma.bookmark.findMany({
      where: {
        userId: user.id,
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

    const lectureIds = bookmarks.map((b) => b.lectureId);
    const progressList = await prisma.progress.findMany({
      where: {
        userId: user.id,
        lectureId: { in: lectureIds },
      },
      select: {
        lectureId: true,
        currentPosition: true,
        duration: true,
        completed: true,
      },
    });
    const progressMap = new Map(progressList.map((p) => [p.lectureId, p]));

    const enrichedBookmarks = bookmarks.map((b) => {
      const p = progressMap.get(b.lectureId);
      return {
        ...b,
        currentPosition: p ? p.currentPosition : 0,
        progress: p || null,
      };
    });

    return NextResponse.json(
      { bookmarks: enrichedBookmarks },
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
  const gate = await requireFeature("feature.bookmarks");
  if (!gate.allowed) return gate.response;

  const { user, error: authError } = await requireActiveUser();
  if (authError || !user) {
    if (authError === "ACCOUNT_PENDING") {
      return NextResponse.json({ error: "Your account is pending administrator approval." }, { status: 403 });
    }
    if (authError === "ACCOUNT_SUSPENDED") {
      return NextResponse.json({ error: "Your account has been suspended." }, { status: 403 });
    }
    if (authError === "ACCOUNT_REJECTED") {
      return NextResponse.json({ error: "Your account application was rejected." }, { status: 403 });
    }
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

    const entitlement = await checkLectureEntitlement(user.id, lectureId, user.role);
    if (!entitlement.hasAccess) {
      return NextResponse.json(
        { error: "Course enrollment required", reason: entitlement.reason || "NOT_ENROLLED" },
        { status: 403 }
      );
    }

    const existing = await prisma.bookmark.findUnique({
      where: {
        userId_lectureId: {
          userId: user.id,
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
          userId: user.id,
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
