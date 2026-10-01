import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * GET /api/tracks
 * Public storefront endpoint to retrieve active specialized curriculum tracks.
 */
export async function GET() {
  try {
    const tracks = await prisma.learningTrack.findMany({
      where: { isActive: true },
      include: {
        trackCourses: {
          where: {
            course: { status: "PUBLISHED" },
          },
          include: {
            course: {
              select: {
                id: true,
                title: true,
                slug: true,
                description: true,
                thumbnailUrl: true,
                priceMinor: true,
                currency: true,
                category: true,
                accessDurationDays: true,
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
    console.error("GET /api/tracks error:", err);
    return NextResponse.json({ error: "Failed to fetch tracks" }, { status: 500 });
  }
}
