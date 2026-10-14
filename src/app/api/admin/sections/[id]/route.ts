import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import { createAuditLog } from "@/lib/auth-server";

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffCapability40("content.curriculum.sections.edit");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;

  try {
    const body = await req.json();
    const { title, description, status, sortOrder } = body;

    const existing = await prisma.section.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Section not found" }, { status: 404 });
    }

    const updated = await prisma.section.update({
      where: { id },
      data: {
        title: title !== undefined ? title.trim() : existing.title,
        description: description !== undefined ? description?.trim() || null : existing.description,
        status: status || existing.status,
        sortOrder: typeof sortOrder === "number" ? sortOrder : existing.sortOrder,
      },
    });

    await createAuditLog({
      action: "CONTENT_SECTION_UPDATE",
      userId: auth.user.id,
      adminId: auth.user.id,
      courseId: existing.courseId,
      metadata: {
        sectionId: updated.id,
        courseId: updated.courseId,
        title: updated.title,
        status: updated.status,
      },
    });

    return NextResponse.json({ success: true, section: updated });
  } catch (error) {
    console.error("Section update error:", error);
    return NextResponse.json({ error: "Failed to update section" }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffCapability40("content.curriculum.sections.delete");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;

  try {
    const existing = await prisma.section.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Section not found" }, { status: 404 });
    }

    await prisma.section.delete({
      where: { id },
    });

    await createAuditLog({
      action: "CONTENT_SECTION_DELETE",
      userId: auth.user.id,
      adminId: auth.user.id,
      courseId: existing.courseId,
      metadata: {
        sectionId: id,
        courseId: existing.courseId,
        title: existing.title,
      },
    });

    return NextResponse.json({ success: true, message: "Section deleted successfully" });
  } catch (error) {
    console.error("Section delete error:", error);
    return NextResponse.json({ error: "Failed to delete section" }, { status: 500 });
  }
}
