import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import { createAuditLog } from "@/lib/auth-server";

export async function POST(req: Request) {
  const auth = await requireStaffCapability40("content.curriculum.sections.create");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json();
    const { courseId, title, description, status } = body;

    if (!courseId || !title || !title.trim()) {
      return NextResponse.json(
        { error: "courseId and title are required" },
        { status: 400 }
      );
    }

    const count = await prisma.section.count({
      where: { courseId },
    });

    const section = await prisma.section.create({
      data: {
        courseId,
        title: title.trim(),
        description: description?.trim() || null,
        status: status || "PUBLISHED",
        sortOrder: count + 1,
      },
      include: {
        lectures: true,
      },
    });

    await createAuditLog({
      action: "CONTENT_SECTION_CREATE",
      userId: auth.user.id,
      adminId: auth.user.id,
      courseId: section.courseId,
      metadata: {
        sectionId: section.id,
        courseId: section.courseId,
        title: section.title,
        status: section.status,
      },
    });

    return NextResponse.json({ success: true, section });
  } catch (error) {
    console.error("Section create error:", error);
    return NextResponse.json({ error: "Failed to create section" }, { status: 500 });
  }
}
