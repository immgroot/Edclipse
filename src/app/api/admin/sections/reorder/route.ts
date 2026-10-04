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
    const { sectionIds } = body as { sectionIds: string[] };

    if (!Array.isArray(sectionIds)) {
      return NextResponse.json({ error: "sectionIds array required" }, { status: 400 });
    }

    await prisma.$transaction(
      sectionIds.map((id, index) =>
        prisma.section.update({
          where: { id },
          data: { sortOrder: index + 1 },
        })
      )
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Section reorder error:", error);
    return NextResponse.json({ error: "Failed to reorder sections" }, { status: 500 });
  }
}
