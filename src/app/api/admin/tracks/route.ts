import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { isPlatformStaffRole } from "@/lib/types";
import { createAuditLog } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/tracks
 * Lists all learning tracks with their assigned courses.
 */
export async function GET() {
  const session = await getSession();
  if (!session || !isPlatformStaffRole(session.role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const tracks = await prisma.learningTrack.findMany({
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
      orderBy: { displayOrder: "asc" },
    });

    return NextResponse.json({ success: true, tracks });
  } catch (err: any) {
    console.error("GET /api/admin/tracks error:", err);
    return NextResponse.json({ error: "Failed to fetch tracks" }, { status: 500 });
  }
}

/**
 * POST /api/admin/tracks
 * Creates a new learning track with optional ordered course associations.
 */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session || !isPlatformStaffRole(session.role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { title, slug, description, icon, color, displayOrder = 0, isActive = true, courseIds = [] } = body;

    if (!title || typeof title !== "string" || !title.trim()) {
      return NextResponse.json({ error: "Track title is required" }, { status: 400 });
    }

    const cleanSlug = (
      slug?.trim() ||
      title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
    ).toLowerCase();

    // Check slug uniqueness
    const existing = await prisma.learningTrack.findUnique({
      where: { slug: cleanSlug },
    });

    if (existing) {
      return NextResponse.json({ error: "A track with this slug already exists" }, { status: 400 });
    }

    const createdTrack = await prisma.$transaction(async (tx) => {
      const track = await tx.learningTrack.create({
        data: {
          title: title.trim(),
          slug: cleanSlug,
          description: description?.trim() || null,
          icon: icon?.trim() || null,
          color: color?.trim() || null,
          displayOrder: Number(displayOrder) || 0,
          isActive: Boolean(isActive),
        },
      });

      if (Array.isArray(courseIds) && courseIds.length > 0) {
        const trackCourseData = courseIds.map((courseId: string, idx: number) => ({
          trackId: track.id,
          courseId,
          sortOrder: idx,
        }));

        await tx.trackCourse.createMany({
          data: trackCourseData,
        });
      }

      return tx.learningTrack.findUnique({
        where: { id: track.id },
        include: {
          trackCourses: {
            include: { course: true },
            orderBy: { sortOrder: "asc" },
          },
        },
      });
    });

    await createAuditLog({
      action: "LEARNING_TRACK_CREATED",
      userId: session.userId,
      metadata: JSON.stringify({
        trackId: createdTrack?.id,
        slug: cleanSlug,
        coursesCount: courseIds.length,
      }),
    });

    return NextResponse.json({ success: true, track: createdTrack }, { status: 201 });
  } catch (err: any) {
    console.error("POST /api/admin/tracks error:", err);
    return NextResponse.json({ error: err.message || "Failed to create track" }, { status: 500 });
  }
}
