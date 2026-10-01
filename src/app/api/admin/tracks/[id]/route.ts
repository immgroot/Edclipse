import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { isPlatformStaffRole } from "@/lib/types";
import { createAuditLog } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/tracks/[id]
 */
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
    const track = await prisma.learningTrack.findUnique({
      where: { id },
      include: {
        trackCourses: {
          include: {
            course: {
              select: {
                id: true,
                title: true,
                slug: true,
                thumbnailUrl: true,
                status: true,
                priceMinor: true,
                currency: true,
              },
            },
          },
          orderBy: { sortOrder: "asc" },
        },
      },
    });

    if (!track) {
      return NextResponse.json({ error: "Track not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true, track });
  } catch (err: any) {
    console.error("GET /api/admin/tracks/[id] error:", err);
    return NextResponse.json({ error: "Failed to fetch track" }, { status: 500 });
  }
}

/**
 * PUT /api/admin/tracks/[id]
 * Updates a learning track and atomically synchronizes course associations.
 */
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
    const { title, slug, description, icon, color, displayOrder, isActive, courseIds } = body;

    const existing = await prisma.learningTrack.findUnique({
      where: { id },
    });

    if (!existing) {
      return NextResponse.json({ error: "Track not found" }, { status: 404 });
    }

    let cleanSlug = existing.slug;
    if (slug && slug.trim() !== existing.slug) {
      cleanSlug = slug
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");

      const slugClash = await prisma.learningTrack.findUnique({
        where: { slug: cleanSlug },
      });
      if (slugClash && slugClash.id !== id) {
        return NextResponse.json({ error: "A track with this slug already exists" }, { status: 400 });
      }
    }

    const updatedTrack = await prisma.$transaction(async (tx) => {
      await tx.learningTrack.update({
        where: { id },
        data: {
          title: typeof title === "string" ? title.trim() : existing.title,
          slug: cleanSlug,
          description: description !== undefined ? (description?.trim() || null) : existing.description,
          icon: icon !== undefined ? (icon?.trim() || null) : existing.icon,
          color: color !== undefined ? (color?.trim() || null) : existing.color,
          displayOrder: displayOrder !== undefined ? Number(displayOrder) : existing.displayOrder,
          isActive: isActive !== undefined ? Boolean(isActive) : existing.isActive,
        },
      });

      // Synchronize course associations if courseIds was provided
      if (Array.isArray(courseIds)) {
        await tx.trackCourse.deleteMany({
          where: { trackId: id },
        });

        if (courseIds.length > 0) {
          const trackCourseData = courseIds.map((courseId: string, idx: number) => ({
            trackId: id,
            courseId,
            sortOrder: idx,
          }));

          await tx.trackCourse.createMany({
            data: trackCourseData,
          });
        }
      }

      return tx.learningTrack.findUnique({
        where: { id },
        include: {
          trackCourses: {
            include: { course: true },
            orderBy: { sortOrder: "asc" },
          },
        },
      });
    });

    await createAuditLog({
      action: "LEARNING_TRACK_UPDATED",
      userId: session.userId,
      metadata: JSON.stringify({
        trackId: id,
        slug: cleanSlug,
        coursesCount: Array.isArray(courseIds) ? courseIds.length : undefined,
      }),
    });

    return NextResponse.json({ success: true, track: updatedTrack });
  } catch (err: any) {
    console.error("PUT /api/admin/tracks/[id] error:", err);
    return NextResponse.json({ error: err.message || "Failed to update track" }, { status: 500 });
  }
}

/**
 * DELETE /api/admin/tracks/[id]
 */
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
    const existing = await prisma.learningTrack.findUnique({
      where: { id },
    });

    if (!existing) {
      return NextResponse.json({ error: "Track not found" }, { status: 404 });
    }

    await prisma.learningTrack.delete({
      where: { id },
    });

    await createAuditLog({
      action: "LEARNING_TRACK_DELETED",
      userId: session.userId,
      metadata: JSON.stringify({
        trackId: id,
        slug: existing.slug,
        title: existing.title,
      }),
    });

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("DELETE /api/admin/tracks/[id] error:", err);
    return NextResponse.json({ error: "Failed to delete track" }, { status: 500 });
  }
}
