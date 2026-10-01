import { isPlatformStaffRole } from "@/lib/types";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { slugify } from "@/lib/utils";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session || !isPlatformStaffRole(session.role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  try {
    const course = await prisma.course.findUnique({
      where: { id },
      include: {
        courseTags: {
          include: { tag: true },
        },
        sections: {
          orderBy: { sortOrder: "asc" },
          include: {
            lectures: {
              orderBy: { sortOrder: "asc" },
              include: {
                attachments: true,
              },
            },
          },
        },
      },
    });

    if (!course) {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }

    return NextResponse.json({ course });
  } catch (error) {
    console.error("Admin course fetch error:", error);
    return NextResponse.json({ error: "Failed to fetch course" }, { status: 500 });
  }
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session || !isPlatformStaffRole(session.role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  try {
    const body = await req.json();
    const {
      title,
      slug,
      description,
      category,
      tags,
      thumbnailUrl,
      status,
      sortOrder,
      priceMinor,
      pricePKRMinor,
      priceINRMinor,
      accessDurationDays,
    } = body;

    const existing = await prisma.course.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }

    let finalSlug = existing.slug;
    if (slug && slug.trim() && slug.trim() !== existing.slug) {
      const candidateSlug = slugify(slug.trim());
      const slugConflict = await prisma.course.findUnique({
        where: { slug: candidateSlug },
      });
      if (slugConflict && slugConflict.id !== id) {
        return NextResponse.json({ error: "Slug already in use" }, { status: 400 });
      }
      finalSlug = candidateSlug;
    }

    const updated = await prisma.course.update({
      where: { id },
      data: {
        title: title !== undefined ? title.trim() : existing.title,
        slug: finalSlug,
        description: description !== undefined ? description?.trim() || null : existing.description,
        category: category !== undefined ? category?.trim() || null : existing.category,
        tags: tags !== undefined ? tags?.trim() || null : existing.tags,
        thumbnailUrl: thumbnailUrl !== undefined ? thumbnailUrl?.trim() || null : existing.thumbnailUrl,
        status: status || existing.status,
        sortOrder: typeof sortOrder === "number" ? sortOrder : existing.sortOrder,
        priceMinor: typeof priceMinor === "number" ? Math.max(0, priceMinor) : existing.priceMinor,
        pricePKRMinor:
          pricePKRMinor === null
            ? null
            : typeof pricePKRMinor === "number" && pricePKRMinor > 0
            ? Math.round(pricePKRMinor)
            : existing.pricePKRMinor,
        priceINRMinor:
          priceINRMinor === null
            ? null
            : typeof priceINRMinor === "number" && priceINRMinor > 0
            ? Math.round(priceINRMinor)
            : existing.priceINRMinor,
        accessDurationDays:
          accessDurationDays === 0 || accessDurationDays === null
            ? 0
            : typeof accessDurationDays === "number" && accessDurationDays > 0
            ? Math.round(accessDurationDays)
            : existing.accessDurationDays,
      },
    });

    return NextResponse.json({ success: true, course: updated });
  } catch (error) {
    console.error("Admin course update error:", error);
    return NextResponse.json({ error: "Failed to update course" }, { status: 500 });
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

  const { id } = await params;

  try {
    const existing = await prisma.course.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }

    // Cascade delete course (Prisma relations have onDelete: Cascade)
    await prisma.course.delete({
      where: { id },
    });

    return NextResponse.json({ success: true, message: "Course deleted successfully" });
  } catch (error) {
    console.error("Admin course delete error:", error);
    return NextResponse.json({ error: "Failed to delete course" }, { status: 500 });
  }
}
