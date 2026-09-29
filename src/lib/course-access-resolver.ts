import { prisma } from "@/lib/db";
import { resolveUserSubscription } from "@/lib/subscription-resolver";
import { isPlatformStaffRole } from "@/lib/types";
import { resolveItemPriceForRegion } from "@/lib/payments/regional";

export interface ResolvedCourseAccess {
  hasAccess: boolean;
  accessType: "ADMIN" | "ACTIVE_ENROLLMENT" | "MEMBERSHIP" | "TRIAL" | "FREE_COURSE" | "NONE";
  isEnrolled: boolean;
  enrollmentStatus?: string;
  enrollmentExpiresAt?: Date | null;

  // Actions available to the user
  canEnrollFree: boolean;
  canUseAllowance: boolean;
  canStartTrial: boolean;
  canPurchase: boolean;

  // Commercial details
  effectivePriceMinor: number;
  originalPriceMinor: number;
  currency: string;
  formattedPrice?: string;
  pricingRegion?: string;
  isRegionalOverride?: boolean;
  isIncludedInMembership: boolean;
  isTrialEligible: boolean;
  trialDurationDays: number;
  trialDurationValue?: number;
  trialDurationUnit?: "HOURS" | "DAYS";
  trialDurationMs?: number;

  // User state snapshot
  hasActiveMembership: boolean;
  allowanceRemaining: number;
  isUnlimited: boolean;

  // Diagnostics & UI messaging
  reason: string;
  bannerMessage?: string;
}

/**
 * Server-authoritative Course Access Resolver.
 * SINGLE SOURCE OF TRUTH for determining student course entitlements, enrollment eligibility,
 * pricing, and trial availability.
 */
export async function resolveCourseAccess(
  userId: string | null | undefined,
  courseId: string,
  userRole?: string | null
): Promise<ResolvedCourseAccess> {
  const now = new Date();

  // 1. Fetch Course with Access Rules
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    include: {
      accessRules: {
        include: { tier: true },
      },
    },
  });

  if (!course) {
    return {
      hasAccess: false,
      accessType: "NONE",
      isEnrolled: false,
      canEnrollFree: false,
      canUseAllowance: false,
      canStartTrial: false,
      canPurchase: false,
      effectivePriceMinor: 0,
      originalPriceMinor: 0,
      currency: "USD",
      isIncludedInMembership: false,
      isTrialEligible: false,
      trialDurationDays: 3,
      trialDurationValue: 3,
      trialDurationUnit: "DAYS",
      trialDurationMs: 3 * 24 * 60 * 60 * 1000,
      hasActiveMembership: false,
      allowanceRemaining: 0,
      isUnlimited: false,
      reason: "Course not found",
    };
  }

  // 2. Load Site Settings for Trial configuration
  const siteSettings = await prisma.siteSetting.findFirst();
  const trialEnabled = siteSettings?.trialEnabled ?? true;
  const trialDurationDays = siteSettings?.trialDurationDays ?? 3;
  const trialDurationValue = (siteSettings as any)?.trialDurationValue ?? trialDurationDays;
  const trialDurationUnit: "HOURS" | "DAYS" =
    String((siteSettings as any)?.trialDurationUnit || "DAYS").toUpperCase() === "HOURS"
      ? "HOURS"
      : "DAYS";
  const trialDurationMs =
    trialDurationUnit === "HOURS"
      ? trialDurationValue * 60 * 60 * 1000
      : trialDurationValue * 24 * 60 * 60 * 1000;

  // Check if course is inherently free
  // Either priceMinor === 0 OR an access rule exists for tierId === null (Free Tier) with isIncluded === true
  const freeTierRule = course.accessRules.find((r) => r.tierId === null);
  const isCourseFree = course.priceMinor === 0 || freeTierRule?.isIncluded === true;

  // If user is not authenticated:
  if (!userId) {
    const regionalPrice = resolveItemPriceForRegion({
      pricingRegion: "GLOBAL",
      basePriceMinor: course.priceMinor,
      baseCurrency: course.currency,
      pricePKRMinor: (course as any).pricePKRMinor,
      priceINRMinor: (course as any).priceINRMinor,
    });

    return {
      hasAccess: false,
      accessType: isCourseFree ? "FREE_COURSE" : "NONE",
      isEnrolled: false,
      canEnrollFree: isCourseFree,
      canUseAllowance: false,
      canStartTrial: !isCourseFree && trialEnabled,
      canPurchase: !isCourseFree && regionalPrice.effectivePriceMinor > 0,
      effectivePriceMinor: isCourseFree ? 0 : regionalPrice.effectivePriceMinor,
      originalPriceMinor: regionalPrice.effectivePriceMinor,
      currency: regionalPrice.effectiveCurrency,
      formattedPrice: isCourseFree ? "Free" : regionalPrice.formattedPrice,
      pricingRegion: regionalPrice.region,
      isRegionalOverride: regionalPrice.isRegionalOverride,
      isIncludedInMembership: false,
      isTrialEligible: !isCourseFree && (freeTierRule?.isTrialEligible ?? true),
      trialDurationDays,
      trialDurationValue,
      trialDurationUnit,
      trialDurationMs,
      hasActiveMembership: false,
      allowanceRemaining: 0,
      isUnlimited: false,
      reason: isCourseFree ? "Public free course (Login required to save progress)" : "Login required",
    };
  }

  // 3. Platform Staff Override (ADMIN, SUPER_ADMIN, etc.)
  if (userRole && isPlatformStaffRole(userRole)) {
    return {
      hasAccess: true,
      accessType: "ADMIN",
      isEnrolled: true,
      enrollmentStatus: "ACTIVE",
      enrollmentExpiresAt: null,
      canEnrollFree: false,
      canUseAllowance: false,
      canStartTrial: false,
      canPurchase: false,
      effectivePriceMinor: 0,
      originalPriceMinor: course.priceMinor,
      currency: course.currency || "USD",
      isIncludedInMembership: true,
      isTrialEligible: false,
      trialDurationDays,
      trialDurationValue,
      trialDurationUnit,
      trialDurationMs,
      hasActiveMembership: true,
      allowanceRemaining: 999,
      isUnlimited: true,
      reason: "Platform Administrator full access",
    };
  }

  // 4. Check Existing User Enrollment
  const enrollment = await prisma.enrollment.findUnique({
    where: {
      userId_courseId: {
        userId,
        courseId: course.id,
      },
    },
  });

  const isEnrollmentActive =
    Boolean(enrollment) &&
    enrollment?.status === "ACTIVE" &&
    (!enrollment?.expiresAt || enrollment.expiresAt > now);

  if (isEnrollmentActive && enrollment) {
    return {
      hasAccess: true,
      accessType: (enrollment.enrollmentType as any) || "ACTIVE_ENROLLMENT",
      isEnrolled: true,
      enrollmentStatus: "ACTIVE",
      enrollmentExpiresAt: enrollment.expiresAt,
      canEnrollFree: false,
      canUseAllowance: false,
      canStartTrial: false,
      canPurchase: false,
      effectivePriceMinor: course.priceMinor,
      originalPriceMinor: course.priceMinor,
      currency: course.currency || "USD",
      isIncludedInMembership: false,
      isTrialEligible: false,
      trialDurationDays,
      trialDurationValue,
      trialDurationUnit,
      trialDurationMs,
      hasActiveMembership: false,
      allowanceRemaining: 0,
      isUnlimited: false,
      reason: "User is actively enrolled",
    };
  }

  // 5. User is NOT actively enrolled. Resolve Authoritative Subscription State
  const subState = await resolveUserSubscription(userId);
  const userRecord = await prisma.user.findUnique({
    where: { id: userId },
    select: { trialUsed: true, trialCourseId: true, status: true, pricingRegion: true },
  });

  const regionalPrice = resolveItemPriceForRegion({
    pricingRegion: userRecord?.pricingRegion,
    basePriceMinor: course.priceMinor,
    baseCurrency: course.currency,
    pricePKRMinor: (course as any).pricePKRMinor,
    priceINRMinor: (course as any).priceINRMinor,
  });

  // Calculate tier pricing and inclusion
  let effectivePriceMinor = regionalPrice.effectivePriceMinor;
  let isIncludedInActiveTier = false;

  if (subState.hasActiveMembership && subState.tierId) {
    const tierRule = course.accessRules.find((r) => r.tierId === subState.tierId);
    if (tierRule) {
      if (tierRule.isIncluded) {
        isIncludedInActiveTier = true;
      }
      if (tierRule.priceOverrideMinor !== null && tierRule.priceOverrideMinor !== undefined) {
        effectivePriceMinor = tierRule.priceOverrideMinor;
      }
    }
  }

  // Unlimited tier automatically includes all courses
  if (subState.membershipType === "UNLIMITED") {
    isIncludedInActiveTier = true;
  }

  // Check Trial Eligibility:
  // - Trial is enabled globally
  // - Course is NOT free
  // - Course is NOT already included in user's active tier
  // - Course rule doesn't disable trial (default isTrialEligible = true)
  // - User has not used their lifetime trial
  const courseTrialEligible = freeTierRule ? freeTierRule.isTrialEligible : true;
  const canStartTrial =
    trialEnabled &&
    !isCourseFree &&
    !isIncludedInActiveTier &&
    courseTrialEligible &&
    !userRecord?.trialUsed;

  // Check Free Enrollment:
  // - Course price is 0 or Free Tier included
  // - Available to ANY active user, even if their membership expired!
  const canEnrollFree = isCourseFree;

  // Check Allowance Enrollment:
  // - User has active membership
  // - Remaining allowance > 0 (or unlimited)
  // - Course is not free (if free, canEnrollFree takes precedence and preserves allowance!)
  const canUseAllowance =
    !isCourseFree &&
    subState.hasActiveMembership &&
    (subState.allowance.isUnlimited || subState.allowance.remaining > 0);

  // Check Direct Purchase:
  // - Course has a positive price
  const canPurchase = !isCourseFree && !isIncludedInActiveTier && effectivePriceMinor > 0;

  return {
    hasAccess: false,
    accessType: "NONE",
    isEnrolled: false,
    enrollmentStatus: enrollment?.status || undefined,
    enrollmentExpiresAt: enrollment?.expiresAt || null,

    canEnrollFree,
    canUseAllowance,
    canStartTrial,
    canPurchase,

    effectivePriceMinor: isCourseFree || isIncludedInActiveTier ? 0 : effectivePriceMinor,
    originalPriceMinor: regionalPrice.effectivePriceMinor,
    currency: regionalPrice.effectiveCurrency,
    formattedPrice: isCourseFree ? "Free" : isIncludedInActiveTier ? "Included" : regionalPrice.formattedPrice,
    pricingRegion: regionalPrice.region,
    isRegionalOverride: regionalPrice.isRegionalOverride,
    isIncludedInMembership: isIncludedInActiveTier,
    isTrialEligible: courseTrialEligible,
    trialDurationDays,
    trialDurationValue,
    trialDurationUnit,
    trialDurationMs,

    hasActiveMembership: subState.hasActiveMembership,
    allowanceRemaining: subState.allowance.remaining,
    isUnlimited: subState.allowance.isUnlimited,

    reason: isCourseFree
      ? "Course is free to enroll"
      : isIncludedInActiveTier
      ? "Included with your active membership plan"
      : canUseAllowance
      ? `Available with membership allowance (${subState.allowance.remaining} slot${
          subState.allowance.remaining === 1 ? "" : "s"
        } remaining)`
      : "Enrollment requires course purchase or membership plan",
  };
}
