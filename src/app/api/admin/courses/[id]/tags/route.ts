import { isPlatformStaffRole, isSuperAdmin } from "@/lib/types";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { hasPlatformPermission } from "@/lib/permissions/service";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session || !isPlatformStaffRole(session.role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: courseId } = await params;

  try {
    const course = await prisma.course.findUnique({
      where: { id: courseId },
      include: {
        courseTags: {
          include: { tag: true },
        },
      },
    });

    if (!course) {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }

    const tags = course.courseTags.map((ct) => ({
      id: ct.tag.id,
      name: ct.tag.name,
      slug: ct.tag.slug,
      color: ct.tag.color,
      assignedAt: ct.assignedAt.toISOString(),
    }));

    return NextResponse.json({ tags });
  } catch (error) {
    console.error("Course tags GET error:", error);
    return NextResponse.json({ error: "Failed to fetch course tags" }, { status: 500 });
  }
}

export async function POST(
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

  const { id: courseId } = await params;

  try {
    const body = await req.json();
    let tagId = body.tagId ? String(body.tagId).trim() : null;
    const tagName = body.tagName ? String(body.tagName).trim() : null;

    const course = await prisma.course.findUnique({ where: { id: courseId } });
    if (!course) {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }

    // If tagId wasn't provided but tagName was, find or create the tag
    if (!tagId && tagName) {
      const slug = tagName
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");

      const tag = await prisma.tag.upsert({
        where: { slug },
        update: {},
        create: {
          name: tagName,
          slug,
          color: body.color || "violet",
        },
      });
      tagId = tag.id;
    }

    if (!tagId) {
      return NextResponse.json({ error: "tagId or tagName is required." }, { status: 400 });
    }

    const assignment = await prisma.courseTag.upsert({
      where: {
        courseId_tagId: {
          courseId,
          tagId,
        },
      },
      update: {},
      create: {
        courseId,
        tagId,
      },
      include: { tag: true },
    });

    return NextResponse.json({ success: true, tag: assignment.tag });
  } catch (error) {
    console.error("Assign course tag error:", error);
    return NextResponse.json({ error: "Failed to assign tag" }, { status: 500 });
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

  const { id: courseId } = await params;
  const { searchParams } = new URL(req.url);
  const tagId = searchParams.get("tagId");

  if (!tagId) {
    return NextResponse.json({ error: "tagId query parameter is required." }, { status: 400 });
  }

  try {
    await prisma.courseTag.deleteMany({
      where: {
        courseId,
        tagId,
      },
    });

    return NextResponse.json({ success: true, message: "Tag unassigned from course." });
  } catch (error) {
    console.error("Remove course tag error:", error);
    return NextResponse.json({ error: "Failed to remove tag" }, { status: 500 });
  }
}
