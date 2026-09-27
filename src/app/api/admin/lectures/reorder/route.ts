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
    const { lectureIds, sectionId } = body as {
      lectureIds: string[];
      sectionId?: string;
    };

    if (!Array.isArray(lectureIds)) {
      return NextResponse.json({ error: "lectureIds array required" }, { status: 400 });
    }

    await prisma.$transaction(
      lectureIds.map((id, index) =>
        prisma.lecture.update({
          where: { id },
          data: {
            sortOrder: index + 1,
            ...(sectionId ? { sectionId } : {}),
          },
        })
      )
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Lecture reorder error:", error);
    return NextResponse.json({ error: "Failed to reorder lectures" }, { status: 500 });
  }
}
