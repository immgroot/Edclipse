import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { hashPassword, createAuditLog } from "@/lib/auth-server";
import { requireStaffCapability40, maskEmail } from "@/lib/permissions/service-4-0";
import { explainCapability40 } from "@/lib/permissions/effective-4-0";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await requireStaffCapability40("users.directory.view");
  if (!auth.authorized || !auth.context) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const canViewPii = explainCapability40(auth.context, "users.directory.data.pii").allowed;

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status"); // PENDING, ACTIVE, SUSPENDED, REJECTED
  const search = searchParams.get("search")?.toLowerCase().trim();

  const where: any = {};
  if (status && status !== "ALL") {
    const filterExplain = explainCapability40(auth.context, "users.directory.filter");
    if (!filterExplain.allowed) {
      return NextResponse.json(
        { error: filterExplain.explanation || "Insufficient capability for this operation" },
        { status: 403 }
      );
    }
    where.status = status;
  }
  if (search) {
    const searchExplain = explainCapability40(auth.context, "users.directory.search");
    if (!searchExplain.allowed) {
      return NextResponse.json(
        { error: searchExplain.explanation || "Insufficient capability for this operation" },
        { status: 403 }
      );
    }
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      { email: { contains: search, mode: "insensitive" } },
    ];
  }

  if (searchParams.get("format") === "csv") {
    const exportExplain = explainCapability40(auth.context, "users.directory.export");
    if (!exportExplain.allowed) {
      return NextResponse.json(
        { error: exportExplain.explanation || "Insufficient capability for this operation" },
        { status: 403 }
      );
    }
  }

  const now = new Date();

  const users = await prisma.user.findMany({
    where,
    orderBy: [{ createdAt: "desc" }],
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      status: true,
      membershipType: true,
      membershipStartedAt: true,
      membershipExpiresAt: true,
      freeCourseAllowance: true,
      isUnlimitedFreeCourses: true,
      trialUsed: true,
      trialCourseId: true,
      trialStartedAt: true,
      trialExpiresAt: true,
      lastLoginAt: true,
      createdAt: true,
      _count: {
        select: {
          progress: true,
        },
      },
      subscriptionPeriods: {
        where: { status: "ACTIVE", expiresAt: { gt: now } },
        include: { tier: true },
        orderBy: { expiresAt: "desc" },
        take: 1,
      },
      enrollments: {
        select: {
          id: true,
          status: true,
          expiresAt: true,
          consumesFreeSlot: true,
          allowanceCost: true,
          enrollmentType: true,
          subscriptionPeriodId: true,
        },
      },
    },
  });

  // Fetch trial courses for users
  const trialCourseIds = users
    .map((u) => u.trialCourseId)
    .filter(Boolean) as string[];

  const trialCourses = trialCourseIds.length > 0
    ? await prisma.course.findMany({
        where: { id: { in: trialCourseIds } },
        select: { id: true, title: true, slug: true },
      })
    : [];
  const courseMap = new Map(trialCourses.map((c) => [c.id, c]));

  const formatted = users.map((u) => {
    const activeSub = u.subscriptionPeriods?.[0];
    const tier = activeSub?.tier;
    const hasActiveMembership = Boolean(activeSub || (u.membershipExpiresAt && u.membershipExpiresAt > now));

    let freeAllowanceTotal = 0;
    let freeUsed = 0;
    let remaining = 0;
    let isUnlimitedAllowance = false;

    if (tier) {
      isUnlimitedAllowance = Boolean(tier.isUnlimited || tier.accessMode === "ALL_PUBLISHED_COURSES_INCLUDED");
      freeAllowanceTotal = isUnlimitedAllowance ? 9999 : tier.courseAllowance;
      freeUsed = u.enrollments
        .filter(
          (e) =>
            (e.status === "ACTIVE" || (e.status === "REVOKED" && e.consumesFreeSlot)) &&
            e.consumesFreeSlot &&
            (!e.subscriptionPeriodId || e.subscriptionPeriodId === activeSub.id)
        )
        .reduce((sum, e) => sum + ((e as any).allowanceCost || 1), 0);
      remaining = isUnlimitedAllowance ? Infinity : Math.max(0, freeAllowanceTotal - freeUsed);
    } else if (u.isUnlimitedFreeCourses) {
      isUnlimitedAllowance = true;
      freeAllowanceTotal = 9999;
      freeUsed = u.enrollments
        .filter(
          (e) => (e.status === "ACTIVE" || (e.status === "REVOKED" && e.consumesFreeSlot)) && e.consumesFreeSlot
        )
        .reduce((sum, e) => sum + ((e as any).allowanceCost || 1), 0);
      remaining = Infinity;
    }

    // Truthful enrollment status breakdown (Revoked/Expired NEVER count as active access)
    const activeCoursesCount = u.enrollments.filter(
      (e) => e.status === "ACTIVE" && (!e.expiresAt || new Date(e.expiresAt) > now)
    ).length;
    const revokedCoursesCount = u.enrollments.filter((e) => e.status === "REVOKED").length;
    const expiredCoursesCount = u.enrollments.filter(
      (e) => e.status === "EXPIRED" || (e.status === "ACTIVE" && e.expiresAt && new Date(e.expiresAt) <= now)
    ).length;

    const accessTier = tier
      ? tier.name
      : u.membershipType === "UNLIMITED"
      ? "UNLIMITED"
      : hasActiveMembership
      ? "PAID_MEMBERSHIP"
      : "FREE_TIER";

    const isTrialActive = Boolean(u.trialUsed && u.trialExpiresAt && u.trialExpiresAt > now);
    const isTrialExpired = Boolean(u.trialUsed && u.trialExpiresAt && u.trialExpiresAt <= now);
    const trialStatus = !u.trialUsed
      ? "AVAILABLE"
      : isTrialActive
      ? "ACTIVE"
      : "EXPIRED";

    const trialCourse = u.trialCourseId ? courseMap.get(u.trialCourseId) || null : null;

    return {
      id: u.id,
      email: canViewPii ? u.email : maskEmail(u.email),
      name: u.name,
      role: u.role,
      status: u.status,
      accessTier,
      hasActiveMembership,
      membershipType: tier?.name || u.membershipType,
      membershipStartedAt: activeSub?.startedAt || u.membershipStartedAt,
      membershipExpiresAt: activeSub?.expiresAt || u.membershipExpiresAt,
      freeCourseAllowance: freeAllowanceTotal,
      isUnlimitedFreeCourses: isUnlimitedAllowance,
      freeCoursesUsed: freeUsed,
      freeCoursesRemaining: remaining,
      // One-time 24-hour trial fields (0/1 allowance)
      trialUsed: u.trialUsed,
      trialStatus,
      isTrialActive,
      isTrialExpired,
      trialAllowanceUsed: u.trialUsed ? 1 : 0,
      trialAllowanceTotal: 1,
      trialAllowanceFormatted: u.trialUsed ? "1 / 1 used" : "0 / 1 used",
      trialCourseTitle: trialCourse?.title || null,
      trialCourseSlug: trialCourse?.slug || null,
      trialStartedAt: u.trialStartedAt,
      trialExpiresAt: u.trialExpiresAt,
      activeCoursesCount,
      revokedCoursesCount,
      expiredCoursesCount,
      totalEnrollments: activeCoursesCount, // Truthful: active courses only!
      allEnrollmentsCount: u.enrollments.length,
      totalCompletedLectures: u._count.progress,
      lastLoginAt: u.lastLoginAt,
      createdAt: u.createdAt,
    };
  });

  return NextResponse.json({ users: formatted });
}

export async function POST(req: Request) {
  const auth = await requireStaffCapability40("users.directory.approve");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json();
    if (
      (body.role !== undefined && body.role !== "STUDENT") ||
      body.staffRoleId !== undefined ||
      body.staffBranchId !== undefined ||
      body.staffStatus !== undefined
    ) {
      return NextResponse.json(
        { error: "Staff roles and attributes must be managed exclusively via Staff & Permissions (/admin/platform-team). Only standard STUDENT accounts can be provisioned here." },
        { status: 400 }
      );
    }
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
      select: { id: true },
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
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        membershipType: true,
        membershipStartedAt: true,
        membershipExpiresAt: true,
        freeCourseAllowance: true,
        isUnlimitedFreeCourses: true,
        mustChangePassword: true,
        createdAt: true,
      },
    });

    await createAuditLog({
      action: "ADMIN_CREATE_USER",
      userId: newUser.id,
      adminId: auth.user.id,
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
