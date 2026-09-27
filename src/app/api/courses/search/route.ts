import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { isPlatformStaffRole } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").trim().toLowerCase();

  if (!q || q.length < 2) {
    return NextResponse.json({ suggestions: [], count: 0 });
  }

  const session = await getSession();
  const isStaff = session && isPlatformStaffRole(session.role);

  try {
    const courses = await prisma.course.findMany({
      where: {
        ...(isStaff ? {} : { status: "PUBLISHED" }),
        OR: [
          { title: { contains: q, mode: "insensitive" } },
          { description: { contains: q, mode: "insensitive" } },
          { category: { contains: q, mode: "insensitive" } },
          { tags: { contains: q, mode: "insensitive" } },
          {
            courseTags: {
              some: {
                tag: {
                  OR: [
                    { name: { contains: q, mode: "insensitive" } },
                    { slug: { contains: q, mode: "insensitive" } },
                  ],
                },
              },
            },
          },
        ],
      },
      select: {
        id: true,
        title: true,
        slug: true,
        description: true,
        thumbnailUrl: true,
        category: true,
        priceMinor: true,
        status: true,
        courseTags: {
          select: {
            tag: {
              select: {
                id: true,
                name: true,
                slug: true,
                color: true,
              },
            },
          },
        },
      },
      take: 8,
    });

    const suggestions = courses.map((c) => ({
      id: c.id,
      title: c.title,
      slug: c.slug,
      category: c.category,
      priceMinor: c.priceMinor,
      tags: c.courseTags.map((ct) => ct.tag),
    }));

    return NextResponse.json({
      suggestions,
      count: suggestions.length,
    });
  } catch (error) {
    console.error("Course search error:", error);
    return NextResponse.json({ suggestions: [], count: 0 }, { status: 500 });
  }
}
