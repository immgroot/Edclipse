import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAdmin, hashPassword, createAuditLog } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { user: admin, error } = await requireAdmin();
  if (error || !admin) {
    return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status"); // PENDING, ACTIVE, SUSPENDED, REJECTED
  const search = searchParams.get("search")?.toLowerCase().trim();

  const where: any = {};
  if (status && status !== "ALL") {
    where.status = status;
  }
  if (search) {
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      { email: { contains: search, mode: "insensitive" } },
    ];
  }

  const users = await prisma.user.findMany({
    where,
    orderBy: [{ createdAt: "desc" }],
    include: {
      _count: {
        select: {
          enrollments: true,
          progress: true,
        },
      },
      enrollments: {
        where: { consumesFreeSlot: true, status: "ACTIVE" },
        select: { id: true },
      },
    },
  });

  const formatted = users.map((u) => {
    const freeUsed = u.enrollments.length;
    const remaining = u.isUnlimitedFreeCourses
      ? Infinity
      : Math.max(0, u.freeCourseAllowance - freeUsed);

    return {
      id: u.id,
      email: u.email,
      name: u.name,
      role: u.role,
      status: u.status,
      membershipType: u.membershipType,
      membershipStartedAt: u.membershipStartedAt,
      membershipExpiresAt: u.membershipExpiresAt,
      freeCourseAllowance: u.freeCourseAllowance,
      isUnlimitedFreeCourses: u.isUnlimitedFreeCourses,
      freeCoursesUsed: freeUsed,
      freeCoursesRemaining: remaining,
      totalEnrollments: u._count.enrollments,
      totalCompletedLectures: u._count.progress,
      lastLoginAt: u.lastLoginAt,
      createdAt: u.createdAt,
    };
  });

  return NextResponse.json({ users: formatted });
}

export async function POST(req: Request) {
  const { user: admin, error } = await requireAdmin();
  if (error || !admin) {
    return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const {
      name,
      email,
      password,
      status = "ACTIVE",
      role = "STUDENT",
      membershipType = "NONE",
      membershipDays = 0,
      freeCourseAllowance = 0,
      isUnlimitedFreeCourses = false,
      mustChangePassword = false,
    } = body;

    if (!name || !name.trim()) {
      return NextResponse.json({ error: "Name is required." }, { status: 400 });
    }

    if (!email || !email.includes("@")) {
      return NextResponse.json({ error: "Valid email is required." }, { status: 400 });
    }

    if (!password || password.length < 6) {
      return NextResponse.json(
        { error: "Initial password must be at least 6 characters." },
        { status: 400 }
      );
    }

    const normalizedEmail = email.toLowerCase().trim();
    const existing = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existing) {
      return NextResponse.json(
        { error: "User with this email already exists." },
        { status: 400 }
      );
    }

    const passwordHash = await hashPassword(password);
    const now = new Date();
    const hasActiveSubscription = membershipType !== "NONE" && (membershipDays > 0 || membershipType === "UNLIMITED");
    const expiresAt =
      membershipType === "UNLIMITED"
        ? null
        : hasActiveSubscription
        ? new Date(now.getTime() + (membershipDays || 45) * 24 * 60 * 60 * 1000)
        : null;

    const newUser = await prisma.user.create({
      data: {
        name: name.trim(),
        email: normalizedEmail,
        passwordHash,
        role,
        status,
        membershipType,
        membershipStartedAt: hasActiveSubscription ? now : null,
        membershipExpiresAt: expiresAt,
        freeCourseAllowance: Number(freeCourseAllowance) || 0,
        isUnlimitedFreeCourses: Boolean(isUnlimitedFreeCourses),
        mustChangePassword: Boolean(mustChangePassword),
        sessionVersion: 1,
      },
    });

    await createAuditLog({
      action: "ADMIN_CREATE_USER",
      userId: newUser.id,
      adminId: admin.id,
      metadata: {
        name: newUser.name,
        email: newUser.email,
        status: newUser.status,
        membershipType: newUser.membershipType,
      },
    });

    return NextResponse.json({ success: true, user: newUser }, { status: 201 });
  } catch (err) {
    console.error("Admin create user error:", err);
    return NextResponse.json({ error: "Failed to create user." }, { status: 500 });
  }
}
