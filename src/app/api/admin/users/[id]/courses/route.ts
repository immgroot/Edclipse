import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAdmin, createAuditLog } from "@/lib/auth-server";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user: admin, error } = await requireAdmin();
  if (error || !admin) {
    return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
  }

  const { id } = await params;

  const enrollments = await prisma.enrollment.findMany({
    where: { userId: id },
    include: {
      course: {
        select: {
          id: true,
          title: true,
          slug: true,
          thumbnailUrl: true,
          priceMinor: true,
        },
      },
    },
    orderBy: { grantedAt: "desc" },
  });

  return NextResponse.json({ enrollments });
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user: admin, error } = await requireAdmin();
  if (error || !admin) {
    return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
  }

  const { id: userId } = await params;
  const body = await req.json();
  const {
    courseId,
    grantType = "ADMIN_COMPLIMENTARY",
    durationDays = 90,
    isUnlimited = false,
    customExpiresAt,
    consumesFreeSlot = false, // Admin grants do NOT consume free slots by default!
    notes,
  } = body;

  if (!courseId) {
    return NextResponse.json({ error: "courseId is required." }, { status: 400 });
  }

  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (!course) {
    return NextResponse.json({ error: "Course not found." }, { status: 404 });
  }

  const now = new Date();
  let expiresAt: Date | null = null;

  if (!isUnlimited) {
    if (customExpiresAt) {
      expiresAt = new Date(customExpiresAt);
    } else {
      const days = Number(durationDays) || course.accessDurationDays || 90;
      expiresAt = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
    }
  }

  const enrollment = await prisma.enrollment.upsert({
    where: {
      userId_courseId: {
        userId,
        courseId,
      },
    },
    create: {
      userId,
      courseId,
      enrollmentType: grantType,
      grantedAt: now,
      expiresAt,
      isUnlimited: Boolean(isUnlimited),
      status: "ACTIVE",
      consumesFreeSlot: Boolean(consumesFreeSlot),
      grantedByAdminId: admin.id,
      notes: notes || `Admin grant by ${admin.name || "Administrator"}`,
    },
    update: {
      enrollmentType: grantType,
      grantedAt: now,
      expiresAt,
      isUnlimited: Boolean(isUnlimited),
      status: "ACTIVE",
      consumesFreeSlot: Boolean(consumesFreeSlot),
      grantedByAdminId: admin.id,
      notes: notes || `Admin grant updated by ${admin.name || "Administrator"}`,
    },
    include: {
      course: true,
    },
  });

  await createAuditLog({
    action: "ADMIN_GRANT_COURSE",
    userId,
    adminId: admin.id,
    courseId,
    metadata: {
      grantType,
      isUnlimited,
      expiresAt,
      consumesFreeSlot,
      courseTitle: course.title,
    },
  });

  return NextResponse.json({ success: true, enrollment });
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user: admin, error } = await requireAdmin();
  if (error || !admin) {
    return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
  }

  const { id: userId } = await params;
  const { searchParams } = new URL(req.url);
  const courseId = searchParams.get("courseId");
  const enrollmentId = searchParams.get("enrollmentId");

  if (!courseId && !enrollmentId) {
    return NextResponse.json(
      { error: "courseId or enrollmentId is required." },
      { status: 400 }
    );
  }

  const where: any = enrollmentId
    ? { id: enrollmentId, userId }
    : { userId_courseId: { userId, courseId: courseId! } };

  const enrollment = await prisma.enrollment.update({
    where,
    data: {
      status: "REVOKED",
    },
  });

  await createAuditLog({
    action: "ADMIN_REVOKE_COURSE",
    userId,
    adminId: admin.id,
    courseId: enrollment.courseId,
    metadata: { enrollmentId: enrollment.id },
  });

  return NextResponse.json({ success: true, message: "Course access revoked." });
}
