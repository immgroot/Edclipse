import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { slugify } from "@/lib/utils";
import { requireStaffCapability40, requireStaffAnyCapability40, hasStaffCapability40 } from "@/lib/permissions/service-4-0";
import { createAuditLog } from "@/lib/auth-server";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffCapability40("content.courses.view");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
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
  const auth = await requireStaffAnyCapability40([
    "content.courses.edit_metadata",
    "content.courses.edit_pricing",
    "content.courses.publish",
    "content.courses.archive",
  ]);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;

  try {
    const existing = await prisma.course.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }

    const body = await req.json();
    const {
      title,
      slug,
      description,
      category,
      tags,
      thumbnailUrl,
      status,
      priceMinor,
      pricePKRMinor,
      priceINRMinor,
      accessDurationDays,
    } = body;

    let finalSlug = existing.slug;
    if (slug && slug !== existing.slug) {
      finalSlug = slugify(slug);
      // Check collision
      const collision = await prisma.course.findFirst({
        where: { slug: finalSlug, NOT: { id } },
      });
      if (collision) {
        return NextResponse.json({ error: "Slug already in use" }, { status: 400 });
      }
    } else if (title && title !== existing.title && !slug) {
      // Auto-update slug if title changed and slug not explicitly provided
      const autoSlug = slugify(title);
      const collision = await prisma.course.findFirst({
        where: { slug: autoSlug, NOT: { id } },
      });
      if (!collision) {
        finalSlug = autoSlug;
      }
    }

    if (status !== undefined && status !== existing.status) {
      if (status === "PUBLISHED") {
        const canPublish = await hasStaffCapability40(auth.user.id, "content.courses.publish");
        if (!canPublish) {
          return NextResponse.json(
            { error: "Access denied. You lack required capability: content.courses.publish." },
            { status: 403 }
          );
        }
      } else if (status === "ARCHIVED") {
        const canArchive = await hasStaffCapability40(auth.user.id, "content.courses.archive");
        if (!canArchive) {
          return NextResponse.json(
            { error: "Access denied. You lack required capability: content.courses.archive." },
            { status: 403 }
          );
        }
      }
    }
    const priceChanged =
      (priceMinor !== undefined && priceMinor !== existing.priceMinor) ||
      (pricePKRMinor !== undefined && pricePKRMinor !== existing.pricePKRMinor) ||
      (priceINRMinor !== undefined && priceINRMinor !== existing.priceINRMinor);

    if (priceChanged) {
      const canPricing = await hasStaffCapability40(auth.user.id, "content.courses.edit_pricing");
      if (!canPricing) {
        return NextResponse.json(
          { error: "Access denied. You lack required capability: content.courses.edit_pricing." },
          { status: 403 }
        );
      }
    }

    const metaChanged =
      (title !== undefined && title.trim() !== existing.title) ||
      (slug !== undefined && slug.trim() !== existing.slug) ||
      (description !== undefined && (description?.trim() || null) !== existing.description) ||
      (category !== undefined && (category?.trim() || null) !== existing.category) ||
      (tags !== undefined && (tags?.trim() || null) !== existing.tags) ||
      (thumbnailUrl !== undefined && (thumbnailUrl?.trim() || null) !== existing.thumbnailUrl) ||
      (accessDurationDays !== undefined && accessDurationDays !== existing.accessDurationDays);

    if (metaChanged) {
      const canMeta = await hasStaffCapability40(auth.user.id, "content.courses.edit_metadata");
      if (!canMeta) {
        return NextResponse.json(
          { error: "Access denied. You lack required capability: content.courses.edit_metadata." },
          { status: 403 }
        );
      }
    }

    const updated = await prisma.course.update({
      where: { id },
      data: {
        title: title !== undefined ? title.trim() : existing.title,
        slug: finalSlug,
        description: description !== undefined ? (description?.trim() || null) : existing.description,
        category: category !== undefined ? (category?.trim() || null) : existing.category,
        tags: tags !== undefined ? (tags?.trim() || null) : existing.tags,
        thumbnailUrl: thumbnailUrl !== undefined ? (thumbnailUrl?.trim() || null) : existing.thumbnailUrl,
        status: status !== undefined ? status : existing.status,
        priceMinor: priceMinor !== undefined ? (Number(priceMinor) || 0) : existing.priceMinor,
        pricePKRMinor:
          pricePKRMinor === 0 || pricePKRMinor === null
            ? null
            : typeof pricePKRMinor === "number" && pricePKRMinor > 0
            ? Math.round(pricePKRMinor)
            : existing.pricePKRMinor,
        priceINRMinor:
          priceINRMinor === 0 || priceINRMinor === null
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

    await createAuditLog({
      action: "CONTENT_COURSE_UPDATE",
      userId: auth.user.id,
      adminId: auth.user.id,
      courseId: updated.id,
      metadata: {
        courseId: updated.id,
        title: updated.title,
        slug: updated.slug,
        status: updated.status,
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
  const auth = await requireStaffCapability40("content.courses.delete");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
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

    await createAuditLog({
      action: "CONTENT_COURSE_DELETE",
      userId: auth.user.id,
      adminId: auth.user.id,
      courseId: id,
      metadata: {
        courseId: id,
        title: existing.title,
        slug: existing.slug,
      },
    });

    return NextResponse.json({ success: true, message: "Course deleted successfully" });
  } catch (error) {
    console.error("Admin course delete error:", error);
    return NextResponse.json({ error: "Failed to delete course" }, { status: 500 });
  }
}
