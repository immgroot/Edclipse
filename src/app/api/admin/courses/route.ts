import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { slugify } from "@/lib/utils";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import { createAuditLog } from "@/lib/auth-server";

export async function GET() {
  const auth = await requireStaffCapability40("content.courses.view");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const courses = await prisma.course.findMany({
      orderBy: { sortOrder: "asc" },
      include: {
        courseTags: {
          include: { tag: true },
        },
        sections: {
          orderBy: { sortOrder: "asc" },
          include: {
            lectures: {
              orderBy: { sortOrder: "asc" },
              select: {
                id: true,
                duration: true,
                status: true,
              },
            },
          },
        },
      },
    });

    const coursesWithMetrics = courses.map((course) => {
      let totalDuration = 0;
      let totalLectures = 0;
      let publishedLectures = 0;

      for (const section of course.sections) {
        for (const lecture of section.lectures) {
          totalLectures++;
          totalDuration += lecture.duration || 0;
          if (lecture.status === "PUBLISHED") {
            publishedLectures++;
          }
        }
      }

      return {
        id: course.id,
        title: course.title,
        slug: course.slug,
        description: course.description,
        thumbnailUrl: course.thumbnailUrl,
        category: course.category,
        tags: course.tags,
        courseTags: course.courseTags.map((ct) => ct.tag),
        status: course.status,
        sortOrder: course.sortOrder,
        priceMinor: course.priceMinor,
        currency: course.currency,
        pricePKRMinor: course.pricePKRMinor,
        priceINRMinor: course.priceINRMinor,
        accessDurationDays: course.accessDurationDays,
        createdAt: course.createdAt.toISOString(),
        updatedAt: course.updatedAt.toISOString(),
        sectionsCount: course.sections.length,
        totalLectures,
        publishedLectures,
        totalDuration,
      };
    });

    return NextResponse.json({ courses: coursesWithMetrics });
  } catch (error) {
    console.error("Admin courses fetch error:", error);
    return NextResponse.json({ error: "Failed to fetch courses" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireStaffCapability40("content.courses.create");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json();
    const {
      title,
      description,
      category,
      tags,
      thumbnailUrl,
      status,
      priceMinor = 0,
      pricePKRMinor = null,
      priceINRMinor = null,
      accessDurationDays = null,
    } = body;

    if (!title || !title.trim()) {
      return NextResponse.json({ error: "Course title is required" }, { status: 400 });
    }

    let slug = slugify(title);
    if (!slug) slug = `course-${Date.now()}`;

    // Ensure unique slug
    let uniqueSlug = slug;
    let counter = 1;
    while (await prisma.course.findUnique({ where: { slug: uniqueSlug } })) {
      uniqueSlug = `${slug}-${counter}`;
      counter++;
    }

    const count = await prisma.course.count();

    const parsedDays = accessDurationDays !== undefined && accessDurationDays !== null && accessDurationDays !== ""
      ? Number(accessDurationDays)
      : null;
    const finalAccessDurationDays = parsedDays !== null && parsedDays > 0 ? Math.round(parsedDays) : 0;

    const course = await prisma.course.create({
      data: {
        title: title.trim(),
        slug: uniqueSlug,
        description: description?.trim() || null,
        category: category?.trim() || null,
        tags: tags?.trim() || null,
        thumbnailUrl: thumbnailUrl?.trim() || null,
        status: status || "PUBLISHED",
        sortOrder: count + 1,
        priceMinor: Number(priceMinor) || 0,
        pricePKRMinor: pricePKRMinor !== null && pricePKRMinor !== undefined && Number(pricePKRMinor) > 0 ? Math.round(Number(pricePKRMinor)) : null,
        priceINRMinor: priceINRMinor !== null && priceINRMinor !== undefined && Number(priceINRMinor) > 0 ? Math.round(Number(priceINRMinor)) : null,
        accessDurationDays: finalAccessDurationDays,
      },
    });

    await createAuditLog({
      action: "CONTENT_COURSE_CREATE",
      userId: auth.user.id,
      adminId: auth.user.id,
      courseId: course.id,
      metadata: {
        courseId: course.id,
        title: course.title,
        slug: course.slug,
        status: course.status,
      },
    });

    return NextResponse.json({ success: true, course });
  } catch (error) {
    console.error("Admin course create error:", error);
    return NextResponse.json({ error: "Failed to create course" }, { status: 500 });
  }
}
