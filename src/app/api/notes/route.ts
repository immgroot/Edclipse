import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser, checkCourseEntitlement } from "@/lib/auth-server";
import { requireFeature } from "@/lib/features/service";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const gate = await requireFeature("feature.notes");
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

  const { searchParams } = new URL(req.url);
  const lectureId = searchParams.get("lectureId");
  const courseId = searchParams.get("courseId");

  try {
    const notes = await prisma.note.findMany({
      where: {
        userId: user.id,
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
  const gate = await requireFeature("feature.notes");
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
    const { lectureId, courseId, content, timestamp } = body;

    if (!lectureId || !courseId || !content || !content.trim()) {
      return NextResponse.json(
        { error: "lectureId, courseId and content are required" },
        { status: 400 }
      );
    }

    // Entitlement check
    const courseEnt = await checkCourseEntitlement(user.id, courseId, user.role);
    if (!courseEnt.hasAccess) {
      return NextResponse.json(
        { error: "Course enrollment required", reason: courseEnt.reason || "NOT_ENROLLED" },
        { status: 403 }
      );
    }

    const note = await prisma.note.create({
      data: {
        userId: user.id,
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
