import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";

export async function POST(req: Request) {
  const session = await getSession();
  if (!session || session.role !== "ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { courseIds } = body as { courseIds: string[] };

    if (!Array.isArray(courseIds)) {
      return NextResponse.json({ error: "courseIds array required" }, { status: 400 });
    }

    await prisma.$transaction(
      courseIds.map((id, index) =>
        prisma.course.update({
          where: { id },
          data: { sortOrder: index + 1 },
        })
      )
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Course reorder error:", error);
    return NextResponse.json({ error: "Failed to reorder courses" }, { status: 500 });
  }
}
