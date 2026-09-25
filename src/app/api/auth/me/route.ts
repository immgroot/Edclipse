import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuthenticatedUser, checkMembershipActive } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export async function GET() {
  const { user, error } = await requireAuthenticatedUser();

  if (error || !user) {
    return NextResponse.json(
      {
        authenticated: false,
        error: error || "UNAUTHENTICATED",
        sessionExpired: error === "SESSION_EXPIRED",
      },
      {
        status: 401,
        headers: {
          "Cache-Control": "private, no-cache, no-store, max-age=0, must-revalidate",
        },
      }
    );
  }

  // Calculate free courses used
  const freeCoursesUsed = await prisma.enrollment.count({
    where: {
      userId: user.id,
      consumesFreeSlot: true,
      status: "ACTIVE",
    },
  });

  const enrolledCoursesCount = await prisma.enrollment.count({
    where: {
      userId: user.id,
      status: "ACTIVE",
    },
  });

  const membership = checkMembershipActive(user);

  return NextResponse.json(
    {
      authenticated: true,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        status: user.status,
        membership: {
          type: user.membershipType,
          isActive: membership.isActive,
          isUnlimited: membership.isUnlimited,
          startedAt: user.membershipStartedAt,
          expiresAt: user.membershipExpiresAt,
          daysRemaining: membership.daysRemaining,
        },
        freeCourseAllowance: {
          total: user.freeCourseAllowance,
          used: freeCoursesUsed,
          remaining: user.isUnlimitedFreeCourses
            ? Infinity
            : Math.max(0, user.freeCourseAllowance - freeCoursesUsed),
          isUnlimited: user.isUnlimitedFreeCourses,
        },
        enrolledCoursesCount,
        mustChangePassword: user.mustChangePassword,
      },
    },
    {
      headers: {
        "Cache-Control": "private, no-cache, no-store, max-age=0, must-revalidate",
      },
    }
  );
}
