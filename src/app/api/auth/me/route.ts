import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  requireAuthenticatedUser,
  countUserEnrolledCourses,
  getUserSubscriptionAndAllowance,
} from "@/lib/auth-server";
import { loadUserContext40 } from "@/lib/permissions/service-4-0";
import { evaluateAllEffectiveCapabilities40 } from "@/lib/permissions/effective-4-0";
import { getEffectivePermissions } from "@/lib/permissions/service";
import { getAuthorizedWorkspaces40 } from "@/lib/permissions/navigation";
import { isPlatformStaffRole } from "@/lib/types";
import { checkAndSendPreExpiryNotification } from "@/lib/membership-renewal";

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

  const [subData, siteSetting] = await Promise.all([
    getUserSubscriptionAndAllowance(authUser.id, authUser),
    prisma.siteSetting.findFirst(),
  ]);
  if (!subData) {
    return NextResponse.json({ authenticated: false, error: "NOT_FOUND" }, { status: 404 });
  }

  const { user, activeSubscription, membership, allowance } = subData;

  // DEC-026: Idempotent pre-expiry alert when student has <= 3 days remaining
  if (membership?.isActive && typeof membership.daysRemaining === "number" && membership.daysRemaining <= 3 && membership.daysRemaining > 0) {
    checkAndSendPreExpiryNotification(user.id, {
      hasActiveMembership: true,
      expiresAt: user.membershipExpiresAt,
      tierName: (activeSubscription as any)?.tierNameSnapshot || (activeSubscription as any)?.tier?.name || "Membership",
    } as any).catch(() => {});
  }

  // Lightweight database-level count of enrolled/accessible courses (avoids loading all sections, lectures, and progress)
  const enrolledCoursesCount = await countUserEnrolledCourses(user.id, user, activeSubscription);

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
        walletCurrency: (user as any).walletCurrency || "USD",
        pricingRegion: (user as any).pricingRegion || "GLOBAL",
        registrationCountry: (user as any).detectedRegistrationCountry || (user as any).registrationCountry || null,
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
      effectivePermissions: await (async () => {
        if (!isPlatformStaffRole(user.role)) return null;
        try {
          const userCtx40 = await loadUserContext40(user.id);
          if (!userCtx40) return null;
          const ep40 = evaluateAllEffectiveCapabilities40(userCtx40, { includeExplanations: true });
          const ep34 = await getEffectivePermissions(user.id);
          const authorizedWorkspaces = getAuthorizedWorkspaces40({
            isOwner: ep40.isOwner,
            capabilities: ep40.capabilities,
          });
          return {
            userId: ep40.userId,
            role: ep40.role,
            branch: ep40.branchCode,
            isSuperAdmin: ep40.isOwner || user.role === "SUPER_ADMIN" || user.role === "FOUNDER",
            isOwner: ep40.isOwner,
            isPlatformStaff: true,
            permissions: ep34.permissions || {},
            capabilities: ep40.capabilities,
            presentations: ep40.presentations,
            explanations: ep40.explanations,
            authorizedWorkspaces,
          };
        } catch (err) {
          console.error("Failed to evaluate effective capabilities for /api/auth/me:", err);
          return null;
        }
      })(),
    },
    {
      headers: {
        "Cache-Control": "private, no-cache, no-store, max-age=0, must-revalidate",
      },
    }
  );
}
