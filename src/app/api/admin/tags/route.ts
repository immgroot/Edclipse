import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffCapability40, requireStaffAnyCapability40 } from "@/lib/permissions/service-4-0";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireStaffAnyCapability40(["content.courses.view", "content.courses.manage_tags"]);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const tags = await prisma.tag.findMany({
      orderBy: { name: "asc" },
      include: {
        _count: {
          select: { courses: true },
        },
      },
    });

    const formatted = tags.map((t) => ({
      id: t.id,
      name: t.name,
      slug: t.slug,
      color: t.color,
      courseCount: t._count.courses,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    }));

    return NextResponse.json({ tags: formatted });
  } catch (error) {
    console.error("Admin tags GET error:", error);
    return NextResponse.json({ error: "Failed to fetch tags" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireStaffCapability40("content.courses.manage_tags");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json();
    const name = String(body.name || "").trim();
    const color = body.color ? String(body.color).trim() : "violet";

    if (!name || name.length < 2 || name.length > 40) {
      return NextResponse.json(
        { error: "Tag name must be between 2 and 40 characters." },
        { status: 400 }
      );
    }

    const slug = name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

    const existing = await prisma.tag.findFirst({
      where: {
        OR: [{ name }, { slug }],
      },
    });

    if (existing) {
      return NextResponse.json(
        { error: `A tag with name "${name}" or slug "${slug}" already exists.` },
        { status: 409 }
      );
    }

    const tag = await prisma.tag.create({
      data: {
        name,
        slug,
        color,
      },
    });

    return NextResponse.json({
      success: true,
      tag: {
        id: tag.id,
        name: tag.name,
        slug: tag.slug,
        color: tag.color,
        courseCount: 0,
        createdAt: tag.createdAt.toISOString(),
        updatedAt: tag.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    console.error("Admin tag create error:", error);
    return NextResponse.json({ error: "Failed to create tag" }, { status: 500 });
  }
}
