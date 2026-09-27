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

    return NextResponse.json({ success: true, section });
  } catch (error) {
    console.error("Section create error:", error);
    return NextResponse.json({ error: "Failed to create section" }, { status: 500 });
  }
}
