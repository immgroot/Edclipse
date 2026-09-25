import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser, checkLectureEntitlement } from "@/lib/auth-server";

export async function POST(req: Request) {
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
    const { lectureId, currentPosition, duration, completed } = body;

    if (!lectureId) {
      return NextResponse.json({ error: "lectureId is required" }, { status: 400 });
    }

    // Security check: Verify user is entitled to this course/lecture
    const entitlement = await checkLectureEntitlement(user.id, lectureId, user.role);
    if (!entitlement.hasAccess) {
      return NextResponse.json(
        { error: "Course enrollment required", reason: entitlement.reason || "NOT_ENROLLED" },
        { status: 403 }
      );
    }

    const pos = Math.max(0, typeof currentPosition === "number" ? currentPosition : 0);
    const dur = Math.max(0, typeof duration === "number" ? duration : 0);

    // Fetch existing progress to enforce strict ONE-WAY completion
    const existing = await prisma.progress.findUnique({
      where: {
        userId_lectureId: {
          userId: user.id,
          lectureId,
        },
      },
    });

    // One-Way rule: Once a lecture is marked done, it CANNOT be reverted to incomplete.
    const alreadyCompleted = existing?.completed === true;
    const isCompleted =
      alreadyCompleted ||
      completed === true ||
      (dur > 10 && pos >= dur * 0.9);

    const record = await prisma.progress.upsert({
      where: {
        userId_lectureId: {
          userId: user.id,
          lectureId,
        },
      },
      update: {
        currentPosition: pos,
        ...(dur > 0 ? { duration: dur } : {}),
        completed: isCompleted,
        lastWatchedAt: new Date(),
      },
      create: {
        userId: user.id,
        lectureId,
        currentPosition: pos,
        duration: dur,
        completed: isCompleted,
        lastWatchedAt: new Date(),
      },
    });

    return NextResponse.json(
      {
        success: true,
        progress: {
          currentPosition: record.currentPosition,
          duration: record.duration,
          completed: record.completed,
          lastWatchedAt: record.lastWatchedAt.toISOString(),
        },
      },
      {
        headers: {
          "Cache-Control": "private, no-cache, no-store, max-age=0, must-revalidate",
        },
      }
    );
  } catch (error) {
    console.error("Progress save error:", error);
    return NextResponse.json(
      { error: "Failed to save progress" },
      {
        status: 500,
        headers: {
          "Cache-Control": "private, no-cache, no-store, max-age=0, must-revalidate",
        },
      }
    );
  }
}
