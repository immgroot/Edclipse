import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffPermission } from "@/lib/permissions/service";

export async function POST(req: Request) {
  const auth = await requireStaffPermission("courses.structure.manage");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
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
