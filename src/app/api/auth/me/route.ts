import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  requireAuthenticatedUser,
  getUserCourseEntitlements,
  getUserSubscriptionAndAllowance,
} from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export async function GET() {
  const { user: authUser, error, revokeReason, newSignInContext } = await requireAuthenticatedUser();

  if (error || !authUser) {
    return NextResponse.json(
      {
        authenticated: false,
        error: error || "UNAUTHENTICATED",
        sessionExpired: error === "SESSION_EXPIRED",
        sessionRevoked: error === "SESSION_REVOKED",
        revokeReason,
        newSignInContext,
      },
      {
        status: 401,
        headers: {
          "Cache-Control": "private, no-cache, no-store, max-age=0, must-revalidate",
        },
      }
    );
  }

  const subData = await getUserSubscriptionAndAllowance(authUser.id);
  if (!subData) {
    return NextResponse.json({ authenticated: false, error: "NOT_FOUND" }, { status: 404 });
  }

  const { user, activeSubscription, membership, allowance } = subData;

  // Authoritatively compute active course entitlements
  const entitlements = await getUserCourseEntitlements(user.id);
  const enrolledCoursesCount = entitlements.filter((e) => e.hasAccess).length;

  const siteSetting = await prisma.siteSetting.findFirst();
  const trialDurationDays = siteSetting?.trialDurationDays ?? 3;
  const trialDurationValue = (siteSetting as any)?.trialDurationValue ?? trialDurationDays;
  const trialDurationUnit = (siteSetting as any)?.trialDurationUnit || "DAYS";

  return NextResponse.json(
    {
      authenticated: true,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        status: user.status,
        referralCode: user.referralCode,
        referredByCode: user.referredByCode,
        loyaltyPoints: user.loyaltyPoints || 0,
        walletBalanceMinor: user.walletBalanceMinor || 0,
        mfaEnabled: Boolean((user as any).mfaEnabled),
        devicePolicy: (user as any).devicePolicy || "SINGLE_DEVICE",
        // Authoritative top-level membership and subscription state
        membershipType: user.membershipType,
        membershipStartedAt: user.membershipStartedAt,
        membershipExpiresAt: user.membershipExpiresAt,
        hasActiveMembership: membership.isActive,
        daysRemaining: membership.daysRemaining,
        isUnlimited: membership.isUnlimited,
        trial: {
          used: Boolean(user.trialUsed),
          courseId: user.trialCourseId || null,
          startedAt: user.trialStartedAt || null,
          expiresAt: user.trialExpiresAt || null,
          isActive: Boolean(user.trialExpiresAt && new Date(user.trialExpiresAt) > new Date()),
          durationDays: trialDurationDays,
          durationValue: trialDurationValue,
          durationUnit: trialDurationUnit,
        },
        membership: {
          type: user.membershipType,
          isActive: membership.isActive,
          isUnlimited: membership.isUnlimited,
          startedAt: user.membershipStartedAt,
          expiresAt: user.membershipExpiresAt,
          daysRemaining: membership.daysRemaining,
        },
        activeSubscription: activeSubscription
          ? {
              id: activeSubscription.id,
              tierId: (activeSubscription as any).tierId || (activeSubscription as any).tier?.id || null,
              tierName: (activeSubscription as any).tierNameSnapshot || (activeSubscription as any).tier?.name || activeSubscription.offerNameSnapshot,
              tierSlug: (activeSubscription as any).tier?.slug || null,
              offerName: activeSubscription.offerNameSnapshot,
              durationDays: activeSubscription.durationDaysSnapshot,
              totalAllowance: activeSubscription.totalAllowanceSnapshot,
              startedAt: activeSubscription.startedAt,
              expiresAt: activeSubscription.expiresAt,
            }
          : null,
        freeCourseAllowance: allowance,
        freeCourseAllowanceRemaining: allowance.remaining ?? allowance.total ?? 0,
        freeCourseAllowanceTotal: allowance.total ?? 0,
        enrolledCoursesCount,
        mustChangePassword: authUser.mustChangePassword,
      },
    },
    {
      headers: {
        "Cache-Control": "private, no-cache, no-store, max-age=0, must-revalidate",
      },
    }
  );
}
