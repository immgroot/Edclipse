import { isPlatformStaffRole, isSuperAdmin } from "@/lib/types";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { hasPlatformPermission } from "@/lib/permissions/service";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session || !isPlatformStaffRole(session.role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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
  const session = await getSession();
  if (!session || !isPlatformStaffRole(session.role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const canManage = isSuperAdmin(session.role) || (await hasPlatformPermission(session.userId, "courses.manage"));
  if (!canManage) {
    return NextResponse.json({ error: "Forbidden: insufficient permissions." }, { status: 403 });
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

    // Normalized lowercase slug for uniqueness
    const slug = name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

    const existing = await prisma.tag.findUnique({
      where: { slug },
    });

    if (existing) {
      return NextResponse.json(
        { error: `Tag "${existing.name}" already exists.` },
        { status: 409 }
      );
    }

    const newTag = await prisma.tag.create({
      data: {
        name,
        slug,
        color,
      },
    });

    return NextResponse.json({ success: true, tag: newTag }, { status: 201 });
  } catch (error) {
    console.error("Admin tag create error:", error);
    return NextResponse.json({ error: "Failed to create tag" }, { status: 500 });
  }
}
