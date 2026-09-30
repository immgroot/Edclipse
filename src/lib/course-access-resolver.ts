import { prisma } from "@/lib/db";
import { resolveUserSubscription } from "@/lib/subscription-resolver";
import { isPlatformStaffRole } from "@/lib/types";
import { resolveItemPriceForRegion, formatMoney } from "@/lib/payments/regional";

export interface UnlockOption {
  type: "DIRECT_PURCHASE" | "MEMBERSHIP_ALLOWANCE" | "MEMBERSHIP_UPGRADE" | "FREE_TRIAL" | "FREE_ENROLL";
  label: string;
  subtext?: string;
  priceMinor?: number;
  currency?: string;
  actionUrl: string;
}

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
  isAllowanceEligible: boolean;
  allowanceCost: number;
  isTrialEligible: boolean;
  trialStatus?: string;
  trialDurationDays: number;
  trialDurationValue?: number;
  trialDurationUnit?: "HOURS" | "DAYS";
  trialDurationMs?: number;

  // User state snapshot
  hasActiveMembership: boolean;
  allowanceRemaining: number;
  isUnlimited: boolean;

  // Mutually exclusive unlock options ("OR" semantics)
  unlockOptions: UnlockOption[];

  // Diagnostics & UI messaging
  reason: string;
  bannerMessage?: string;
}

/**
 * Server-authoritative Course Access Resolver (Architecture Lock 2.0).
 * SINGLE SOURCE OF TRUTH for determining student course entitlements, enrollment eligibility,
 * allowance rules, dynamic trial permissions, and regional pricing.
 */
export async function resolveCourseAccess(
  userId: string | null | undefined,
  courseId: string,
  userRole?: string | null
): Promise<ResolvedCourseAccess> {
  const now = new Date();

  // 1. Fetch Course with Access Rules and Tier Metadata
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
      isAllowanceEligible: false,
      allowanceCost: 1,
      isTrialEligible: false,
      trialDurationDays: 3,
      trialDurationValue: 3,
      trialDurationUnit: "DAYS",
      trialDurationMs: 3 * 24 * 60 * 60 * 1000,
      hasActiveMembership: false,
      allowanceRemaining: 0,
      isUnlimited: false,
      unlockOptions: [],
      reason: "Course not found",
    };
  }

  // 2. Load Site Settings for default Trial configuration
  const siteSettings = await prisma.siteSetting.findFirst();
  const trialEnabled = siteSettings?.trialEnabled ?? true;
  let trialDurationDays = siteSettings?.trialDurationDays ?? 3;
  let trialDurationValue = (siteSettings as any)?.trialDurationValue ?? trialDurationDays;
  let trialDurationUnit: "HOURS" | "DAYS" =
    String((siteSettings as any)?.trialDurationUnit || "DAYS").toUpperCase() === "HOURS"
      ? "HOURS"
      : "DAYS";
  let trialDurationMs =
    trialDurationUnit === "HOURS"
      ? trialDurationValue * 60 * 60 * 1000
      : trialDurationValue * 24 * 60 * 60 * 1000;

  // Check if course is inherently free (priceMinor === 0 OR freeTierRule marked isIncluded)
  const freeTierRule = course.accessRules.find((r) => r.tierId === null);
  const isCourseFree = course.priceMinor === 0 || freeTierRule?.isIncluded === true;

  // 3. If user is not authenticated:
  if (!userId) {
    const regionalPrice = resolveItemPriceForRegion({
      pricingRegion: "GLOBAL",
      basePriceMinor: course.priceMinor,
      baseCurrency: course.currency,
      pricePKRMinor: (course as any).pricePKRMinor,
      priceINRMinor: (course as any).priceINRMinor,
    });

    const isSaleWindowActive =
      (!course.saleStartsAt || new Date(course.saleStartsAt) <= now) &&
      (!course.saleEndsAt || new Date(course.saleEndsAt) >= now);

    let salePriceMinor: number | null = null;
    if (isSaleWindowActive && (course as any).salePriceMinor && (course as any).salePriceMinor > 0) {
      salePriceMinor = (course as any).salePriceMinor;
    }

    const isLegitSale =
      salePriceMinor !== null &&
      salePriceMinor > 0 &&
      salePriceMinor < regionalPrice.effectivePriceMinor;

    const guestEffectivePrice = isLegitSale ? salePriceMinor! : regionalPrice.effectivePriceMinor;
    const guestFormattedPrice = isCourseFree
      ? "Free"
      : isLegitSale
      ? formatMoney({ amountMinor: guestEffectivePrice, currency: regionalPrice.effectiveCurrency })
      : regionalPrice.formattedPrice;

    const unlockOptions: UnlockOption[] = [];
    if (isCourseFree) {
      unlockOptions.push({
        type: "FREE_ENROLL",
        label: "Start Free Course",
        subtext: "Create a free account or login to enroll",
        actionUrl: `/login?redirect=/courses/${course.slug}`,
      });
    } else {
      unlockOptions.push({
        type: "DIRECT_PURCHASE",
        label: `Buy Course — ${guestFormattedPrice}`,
        priceMinor: guestEffectivePrice,
        currency: regionalPrice.effectiveCurrency,
        actionUrl: `/checkout?courseId=${course.id}`,
      });
      if (trialEnabled) {
        unlockOptions.push({
          type: "FREE_TRIAL",
          label: `Start ${trialDurationValue}-${trialDurationUnit.toLowerCase().replace(/s$/, "")} Free Trial`,
          subtext: "No credit card required to start",
          actionUrl: `/login?redirect=/courses/${course.slug}`,
        });
      }
      unlockOptions.push({
        type: "MEMBERSHIP_UPGRADE",
        label: "Unlock with Membership",
        subtext: "Subscribe for unlimited or credit-based access",
        actionUrl: "/membership",
      });
    }

    return {
      hasAccess: false,
      accessType: isCourseFree ? "FREE_COURSE" : "NONE",
      isEnrolled: false,
      canEnrollFree: isCourseFree,
      canUseAllowance: false,
      canStartTrial: !isCourseFree && trialEnabled,
      canPurchase: !isCourseFree && guestEffectivePrice > 0,
      effectivePriceMinor: isCourseFree ? 0 : guestEffectivePrice,
      originalPriceMinor: regionalPrice.effectivePriceMinor,
      currency: regionalPrice.effectiveCurrency,
      formattedPrice: guestFormattedPrice,
      pricingRegion: regionalPrice.region,
      isRegionalOverride: regionalPrice.isRegionalOverride,
      isIncludedInMembership: false,
      isAllowanceEligible: false,
      allowanceCost: 1,
      isTrialEligible: !isCourseFree && (freeTierRule?.isTrialEligible ?? true),
      trialDurationDays,
      trialDurationValue,
      trialDurationUnit,
      trialDurationMs,
      hasActiveMembership: false,
      allowanceRemaining: 0,
      isUnlimited: false,
      unlockOptions,
      reason: isCourseFree ? "Public free course (Login required to save progress)" : "Login required",
    };
  }

  // 4. Platform Staff Override (ADMIN, SUPER_ADMIN, etc.)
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
      isAllowanceEligible: true,
      allowanceCost: 1,
      isTrialEligible: false,
      trialDurationDays,
      trialDurationValue,
      trialDurationUnit,
      trialDurationMs,
      hasActiveMembership: true,
      allowanceRemaining: 999,
      isUnlimited: true,
      unlockOptions: [],
      reason: "Platform Administrator full access",
    };
  }

  // 5. Fetch User Profile for Overrides and Trial State
  const userRecord = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      trialUsed: true,
      trialCourseId: true,
      trialStartedAt: true,
      trialExpiresAt: true,
      trialStatus: true,
      trialCourseLimitOverride: true,
      trialDurationDaysOverride: true,
      trialDurationValueOverride: true,
      trialDurationUnitOverride: true,
      trialDurationValueSnapshot: true,
      trialDurationUnitSnapshot: true,
      trialCourseLimitSnapshot: true,
      status: true,
      pricingRegion: true,
    },
  });

  // For active trials, preserve the snapshotted duration value and unit
  if (userRecord?.trialStatus === "ACTIVE" && userRecord.trialDurationValueSnapshot) {
    trialDurationValue = userRecord.trialDurationValueSnapshot;
    trialDurationUnit = userRecord.trialDurationUnitSnapshot === "HOURS" ? "HOURS" : "DAYS";
    trialDurationMs =
      trialDurationUnit === "HOURS"
        ? trialDurationValue * 60 * 60 * 1000
        : trialDurationValue * 24 * 60 * 60 * 1000;
    trialDurationDays =
      trialDurationUnit === "HOURS"
        ? Math.max(1, Math.ceil(trialDurationValue / 24))
        : trialDurationValue;
  } else if (userRecord?.trialDurationValueOverride && userRecord.trialDurationValueOverride > 0) {
    // Apply per-user unit-safe trial duration override if configured for future trial
    trialDurationValue = userRecord.trialDurationValueOverride;
    trialDurationUnit = userRecord.trialDurationUnitOverride === "HOURS" ? "HOURS" : "DAYS";
    trialDurationMs =
      trialDurationUnit === "HOURS"
        ? trialDurationValue * 60 * 60 * 1000
        : trialDurationValue * 24 * 60 * 60 * 1000;
    trialDurationDays =
      trialDurationUnit === "HOURS"
        ? Math.max(1, Math.ceil(trialDurationValue / 24))
        : trialDurationValue;
  } else if (userRecord?.trialDurationDaysOverride && userRecord.trialDurationDaysOverride > 0) {
    trialDurationDays = userRecord.trialDurationDaysOverride;
    trialDurationValue = userRecord.trialDurationDaysOverride;
    trialDurationUnit = "DAYS";
    trialDurationMs = trialDurationDays * 24 * 60 * 60 * 1000;
  }

  // 6. Check Active Trial Status directly
  const hasActiveDirectTrial =
    Boolean(userRecord?.trialCourseId === course.id) &&
    userRecord?.trialStatus === "ACTIVE" &&
    Boolean(userRecord?.trialExpiresAt && userRecord.trialExpiresAt > now);

  // 7. Check Existing User Enrollment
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
    let accessType: ResolvedCourseAccess["accessType"] = "ACTIVE_ENROLLMENT";
    if (enrollment.isTrialEnrollment || enrollment.enrollmentType === "FREE_TRIAL") {
      accessType = "TRIAL";
    } else if (enrollment.enrollmentType === "FREE_ALLOWANCE" || enrollment.enrollmentType === "MEMBERSHIP_DIRECT") {
      accessType = "MEMBERSHIP";
    } else if (enrollment.enrollmentType === "FREE_COURSE") {
      accessType = "FREE_COURSE";
    }

    return {
      hasAccess: true,
      accessType,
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
      isAllowanceEligible: false,
      allowanceCost: 1,
      isTrialEligible: false,
      trialStatus: userRecord?.trialStatus,
      trialDurationDays,
      trialDurationValue,
      trialDurationUnit,
      trialDurationMs,
      hasActiveMembership: false,
      allowanceRemaining: 0,
      isUnlimited: false,
      unlockOptions: [],
      reason: accessType === "TRIAL" ? "Course is active under your Free Trial" : "User is actively enrolled",
    };
  }

  if (hasActiveDirectTrial) {
    return {
      hasAccess: true,
      accessType: "TRIAL",
      isEnrolled: true,
      enrollmentStatus: "ACTIVE",
      enrollmentExpiresAt: userRecord?.trialExpiresAt,
      canEnrollFree: false,
      canUseAllowance: false,
      canStartTrial: false,
      canPurchase: false,
      effectivePriceMinor: course.priceMinor,
      originalPriceMinor: course.priceMinor,
      currency: course.currency || "USD",
      isIncludedInMembership: false,
      isAllowanceEligible: false,
      allowanceCost: 1,
      isTrialEligible: false,
      trialStatus: "ACTIVE",
      trialDurationDays,
      trialDurationValue,
      trialDurationUnit,
      trialDurationMs,
      hasActiveMembership: false,
      allowanceRemaining: 0,
      isUnlimited: false,
      unlockOptions: [],
      reason: "Course is active under your Free Trial",
    };
  }

  // 8. User is NOT actively enrolled. Resolve Authoritative Subscription State
  const subState = await resolveUserSubscription(userId);

  const regionalPrice = resolveItemPriceForRegion({
    pricingRegion: userRecord?.pricingRegion || "GLOBAL",
    basePriceMinor: course.priceMinor,
    baseCurrency: course.currency,
    pricePKRMinor: (course as any).pricePKRMinor,
    priceINRMinor: (course as any).priceINRMinor,
  });

  // Calculate tier pricing, direct inclusion, and allowance eligibility
  let effectivePriceMinor = regionalPrice.effectivePriceMinor;
  let isIncludedInActiveTier = false;
  let isAllowanceEligible = false;
  let allowanceCost = 1;

  if (subState.hasActiveMembership && subState.tierId) {
    const activeTier = await prisma.membershipTier.findUnique({
      where: { id: subState.tierId },
    });

    if (activeTier?.accessMode === "ALL_PUBLISHED_COURSES_INCLUDED" || activeTier?.isUnlimited || subState.membershipType === "UNLIMITED") {
      isIncludedInActiveTier = true;
    } else {
      const tierRule = course.accessRules.find((r) => r.tierId === subState.tierId);
      if (tierRule) {
        if (tierRule.isIncluded) {
          isIncludedInActiveTier = true;
        }
        isAllowanceEligible = tierRule.isAllowanceEligible;
        allowanceCost = tierRule.allowanceCost > 0 ? tierRule.allowanceCost : 1;
        if (tierRule.priceOverrideMinor !== null && tierRule.priceOverrideMinor !== undefined) {
          effectivePriceMinor = tierRule.priceOverrideMinor;
        }
      }

      if (activeTier?.accessMode === "UNLIMITED_ALLOWANCE" && isAllowanceEligible) {
        // Unlimited allowance for allowance-eligible courses
        isIncludedInActiveTier = false;
      }
    }
  }

  // Check for promotional sale if tier hasn't specifically overridden price
  const isSaleWindowActive =
    (!course.saleStartsAt || new Date(course.saleStartsAt) <= now) &&
    (!course.saleEndsAt || new Date(course.saleEndsAt) >= now);

  let rawSaleMinor: number | null = null;
  if (isSaleWindowActive) {
    if (regionalPrice.region === "PK" && (course as any).salePricePKRMinor && (course as any).salePricePKRMinor > 0) {
      rawSaleMinor = (course as any).salePricePKRMinor;
    } else if (regionalPrice.region === "IN" && (course as any).salePriceINRMinor && (course as any).salePriceINRMinor > 0) {
      rawSaleMinor = (course as any).salePriceINRMinor;
    } else if ((course as any).salePriceMinor && (course as any).salePriceMinor > 0) {
      rawSaleMinor = (course as any).salePriceMinor;
    }
  }

  const isLegitSale =
    rawSaleMinor !== null &&
    rawSaleMinor > 0 &&
    rawSaleMinor < effectivePriceMinor;

  if (isLegitSale) {
    effectivePriceMinor = rawSaleMinor!;
  }

  // Check Trial Eligibility:
  const courseTrialEligible = freeTierRule ? freeTierRule.isTrialEligible : true;
  const isUserEligibleForTrial =
    (!userRecord?.trialUsed || userRecord?.trialStatus === "ELIGIBLE") &&
    userRecord?.trialStatus !== "ADMIN_BLOCKED" &&
    userRecord?.trialStatus !== "REVIEW_REQUIRED";

  const canStartTrial =
    trialEnabled &&
    !isCourseFree &&
    !isIncludedInActiveTier &&
    courseTrialEligible &&
    isUserEligibleForTrial;

  // Check Free Enrollment:
  const canEnrollFree = isCourseFree;

  // Check Allowance Enrollment (Fail-Closed: must be explicitly marked isAllowanceEligible):
  const canUseAllowance =
    !isCourseFree &&
    !isIncludedInActiveTier &&
    isAllowanceEligible &&
    subState.hasActiveMembership &&
    (subState.allowance.isUnlimited || subState.allowance.remaining >= allowanceCost);

  // Check Direct Purchase:
  const canPurchase = !isCourseFree && !isIncludedInActiveTier && effectivePriceMinor > 0;

  // 9. Build Mutually Exclusive Unlock Options ("OR" Semantics)
  const unlockOptions: UnlockOption[] = [];

  if (canEnrollFree) {
    unlockOptions.push({
      type: "FREE_ENROLL",
      label: "Start Free Course",
      actionUrl: `/courses/${course.slug}/start`,
    });
  } else if (isIncludedInActiveTier) {
    unlockOptions.push({
      type: "MEMBERSHIP_ALLOWANCE",
      label: "Included with your Membership — [Start Course]",
      subtext: "Directly unlocked with your active membership",
      actionUrl: `/courses/${course.slug}/start`,
    });
  } else {
    if (canPurchase) {
      const purchaseFormattedPrice = isLegitSale
        ? formatMoney({ amountMinor: effectivePriceMinor, currency: regionalPrice.effectiveCurrency })
        : regionalPrice.formattedPrice;

      unlockOptions.push({
        type: "DIRECT_PURCHASE",
        label: `Buy Course — ${purchaseFormattedPrice}`,
        subtext: "One-time purchase, lifetime access",
        priceMinor: effectivePriceMinor,
        currency: regionalPrice.effectiveCurrency,
        actionUrl: `/checkout?courseId=${course.id}`,
      });
    }

    if (canUseAllowance) {
      unlockOptions.push({
        type: "MEMBERSHIP_ALLOWANCE",
        label: `Unlock with Membership (${allowanceCost} Credit${allowanceCost > 1 ? "s" : ""})`,
        subtext: `${subState.allowance.remaining} monthly credits remaining`,
        actionUrl: `/courses/${course.slug}/claim`,
      });
    }

    if (canStartTrial) {
      unlockOptions.push({
        type: "FREE_TRIAL",
        label: `Start ${trialDurationValue}-${trialDurationUnit.toLowerCase().replace(/s$/, "")} Free Trial`,
        subtext: "Instant full access. No payment needed.",
        actionUrl: `/courses/${course.slug}/trial`,
      });
    }

    if (!subState.hasActiveMembership) {
      unlockOptions.push({
        type: "MEMBERSHIP_UPGRADE",
        label: "Unlock with Membership",
        subtext: "Explore plans with monthly course credits",
        actionUrl: "/membership",
      });
    }
  }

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
    formattedPrice: isCourseFree
      ? "Free"
      : isIncludedInActiveTier
      ? "Included"
      : isLegitSale
      ? formatMoney({ amountMinor: effectivePriceMinor, currency: regionalPrice.effectiveCurrency })
      : regionalPrice.formattedPrice,
    pricingRegion: regionalPrice.region,
    isRegionalOverride: regionalPrice.isRegionalOverride,
    isIncludedInMembership: isIncludedInActiveTier,
    isAllowanceEligible,
    allowanceCost,
    isTrialEligible: courseTrialEligible,
    trialStatus: userRecord?.trialStatus,
    trialDurationDays,
    trialDurationValue,
    trialDurationUnit,
    trialDurationMs,

    hasActiveMembership: subState.hasActiveMembership,
    allowanceRemaining: subState.allowance.remaining,
    isUnlimited: subState.allowance.isUnlimited,

    unlockOptions,

    reason: isCourseFree
      ? "Course is free to enroll"
      : isIncludedInActiveTier
      ? "Included with your active membership plan"
      : canUseAllowance
      ? `Available with membership allowance (${subState.allowance.remaining} credit${
          subState.allowance.remaining === 1 ? "" : "s"
        } remaining)`
      : "Enrollment requires course purchase or membership plan",
  };
}
