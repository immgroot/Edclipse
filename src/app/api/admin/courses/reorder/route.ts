import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";

export async function POST(req: Request) {
  const auth = await requireStaffCapability40("content.courses.edit_metadata");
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
