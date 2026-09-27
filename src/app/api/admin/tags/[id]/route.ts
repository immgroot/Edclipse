import { isPlatformStaffRole, isSuperAdmin } from "@/lib/types";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { hasPlatformPermission } from "@/lib/permissions/service";

export const dynamic = "force-dynamic";

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session || !isPlatformStaffRole(session.role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const canManage = isSuperAdmin(session.role) || (await hasPlatformPermission(session.userId, "courses.manage"));
  if (!canManage) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;

  try {
    const body = await req.json();
    const name = body.name !== undefined ? String(body.name).trim() : undefined;
    const color = body.color !== undefined ? String(body.color).trim() : undefined;

    const existing = await prisma.tag.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Tag not found" }, { status: 404 });
    }

    let slug = existing.slug;
    if (name && name !== existing.name) {
      slug = name
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");

      const slugConflict = await prisma.tag.findFirst({
        where: { slug, NOT: { id } },
      });
      if (slugConflict) {
        return NextResponse.json(
          { error: `Another tag with name "${slugConflict.name}" already exists.` },
          { status: 409 }
        );
      }
    }

    const updated = await prisma.tag.update({
      where: { id },
      data: {
        name: name || existing.name,
        slug,
        color: color !== undefined ? color : existing.color,
      },
    });

    return NextResponse.json({ success: true, tag: updated });
  } catch (error) {
    console.error("Admin tag update error:", error);
    return NextResponse.json({ error: "Failed to update tag" }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session || !isPlatformStaffRole(session.role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const canManage = isSuperAdmin(session.role) || (await hasPlatformPermission(session.userId, "courses.manage"));
  if (!canManage) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;

  try {
    const existing = await prisma.tag.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Tag not found" }, { status: 404 });
    }

    await prisma.tag.delete({ where: { id } });

    return NextResponse.json({ success: true, message: `Tag "${existing.name}" deleted successfully.` });
  } catch (error) {
    console.error("Admin tag delete error:", error);
    return NextResponse.json({ error: "Failed to delete tag" }, { status: 500 });
  }
}
