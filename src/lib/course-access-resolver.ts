import { prisma } from "@/lib/db";
import { resolveUserSubscription } from "@/lib/subscription-resolver";
import { CourseAccessMode, determineCourseAccessMode } from "@/lib/starter-lifecycle";

export type { CourseAccessMode };
import { isPlatformStaffRole } from "@/lib/types";
import { resolveItemPriceForRegion, formatMoney, currencyToPricingRegion, getFxPricingConfig, normalizePricingRegion } from "@/lib/payments/regional";

export type CanonicalAccessSource =
  | "FREE"
  | "PURCHASE"
  | "MEMBERSHIP_DIRECT"
  | "MEMBERSHIP_ALLOWANCE"
  | "MEMBERSHIP_ALL_ACCESS"
  | "TRIAL"
  | "ADMIN_COMPLIMENTARY"
  | null;

export type TierCourseRelationship =
  | "CURRENT_PLAN"
  | "DIRECT_INCLUDED"
  | "ALLOWANCE_ELIGIBLE"
  | "ALL_ACCESS"
  | "NOT_INCLUDED";

export interface ResolvedTierOption {
  tierId: string;
  tierName: string;
  tierSlug: string;
  accessMode: "SELECTED_COURSE_RULES" | "ALL_PUBLISHED_COURSES_INCLUDED" | "UNLIMITED_ALLOWANCE" | string;
  relationship: TierCourseRelationship;
  isCurrentPlan: boolean;
  allowanceCost: number;
  allowanceTotal: number;
  allowanceRemaining: number;
  priceMinor: number;
  currency: string;
  formattedPrice: string;
  durationDays: number;
  badgeText: string | null;
  active: boolean;
  explanation: string;
  canUnlockWithCurrentAllowance?: boolean;
}

export interface CanonicalCourseAccess {
  access: {
    granted: boolean;
    source: CanonicalAccessSource;
    expiresAt: Date | null;
    enrollmentId: string | null;
    status: string;
  };
  course: {
    id: string;
    title: string;
    slug: string;
    isFree: boolean;
    purchasable: boolean;
    purchasePriceMinor: number;
    purchaseCurrency: string;
    formattedPrice: string;
    purchaseAccessDurationDays: number | null;
    trialEligibleForCourse: boolean;
    accessMode: CourseAccessMode;
  };
  user: {
    id: string | null;
    pricingRegion: string;
    activeMembership: {
      tierId: string | null;
      tierName: string | null;
      tierSlug: string | null;
      accessMode: string | null;
      expiresAt: Date | null;
      startedAt: Date | null;
    } | null;
    trialStatus: string;
    allowanceRemaining: number;
    allowanceTotal: number;
    isUnlimited: boolean;
  };
  actions: {
    canEnrollFree: boolean;
    canPurchase: boolean;
    canStartTrial: boolean;
    canRedeemAllowance: boolean;
    canStartCourse: boolean;
    canUpgradeMembership: boolean;
  };
  membershipOptions: ResolvedTierOption[];
}

export interface UnlockOption {
  type: "DIRECT_PURCHASE" | "MEMBERSHIP_ALLOWANCE" | "MEMBERSHIP_UPGRADE" | "FREE_TRIAL" | "FREE_ENROLL";
  label: string;
  subtext?: string;
  priceMinor?: number;
  currency?: string;
  actionUrl: string;
}

export interface ResolvedCourseAccess {
  // Canonical Server-Authoritative Root
  canonical: CanonicalCourseAccess;

  // Legacy Top-Level Fields for 100% Backwards Compatibility
  hasAccess: boolean;
  accessType: "ADMIN" | "ACTIVE_ENROLLMENT" | "MEMBERSHIP" | "TRIAL" | "FREE_COURSE" | "NONE";
  accessSource: CanonicalAccessSource;
  isEnrolled: boolean;
  enrollment?: any;
  enrollmentStatus?: string;
  enrollmentExpiresAt?: Date | null;
  accessExpiresAt?: Date | null;
  isFree?: boolean;
  isExpired?: boolean;

  accessMode: CourseAccessMode;

  // Actions available to the user
  canEnrollFree: boolean;
  canUseAllowance: boolean;
  canStartTrial: boolean;
  canPurchase: boolean;
  canStartCourse: boolean;
  canUpgradeMembership: boolean;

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

  // Membership Options for Course Cards & Access Card
  membershipOptions: ResolvedTierOption[];

  // Mutually exclusive unlock options ("OR" semantics)
  unlockOptions: UnlockOption[];

  // Diagnostics & UI messaging
  reason: string;
  bannerMessage?: string;
}

/**
 * Server-authoritative Course Access Resolver (Architecture Lock 4.0).
 * SINGLE CANONICAL SOURCE OF TRUTH for determining student course entitlements,
 * access precedence, allowance consumption, dynamic trial permissions, and regional pricing.
 */
export async function resolveCourseAccess(
  userId: string | null | undefined,
  courseId: string,
  userRole?: string | null,
  selectedCurrency?: string | null,
  preloaded?: {
    course?: any;
    siteSettings?: any;
    fxConfig?: any;
    userRecord?: any;
    enrollment?: any;
  }
): Promise<ResolvedCourseAccess> {
  const now = new Date();

  // 1. Fetch Course with Access Rules, Tier Metadata, Site Settings, and User Record in parallel (skipping any preloaded items)
  const [course, siteSettings, activeTiers, preloadedUserRecord] = await Promise.all([
    preloaded?.course
      ? Promise.resolve(preloaded.course)
      : prisma.course.findUnique({
          where: { id: courseId },
          include: {
            accessRules: {
              include: { tier: true },
            },
          },
        }),
    preloaded?.siteSettings !== undefined
      ? Promise.resolve(preloaded.siteSettings)
      : prisma.siteSetting.findFirst(),
    prisma.membershipTier.findMany({
      where: { isActive: true },
      orderBy: [{ displayOrder: "asc" }, { priceMinor: "asc" }],
    }),
    preloaded?.userRecord !== undefined &&
    preloaded.userRecord !== null &&
    preloaded.userRecord.emailVerifiedAt !== undefined &&
    preloaded.userRecord.status !== undefined &&
    preloaded.userRecord.freeCourseAllowance !== undefined
      ? Promise.resolve(preloaded.userRecord)
      : userId
      ? prisma.user.findUnique({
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
            detectedRegistrationCountry: true,
            emailVerifiedAt: true,
            createdAt: true,
            freeCourseAllowance: true,
          },
        })
      : Promise.resolve(null),
  ]);

  if (!course) {
    const dummyCanonical: CanonicalCourseAccess = {
      access: { granted: false, source: null, expiresAt: null, enrollmentId: null, status: "NOT_FOUND" },
      course: {
        id: courseId,
        title: "Course not found",
        slug: "",
        isFree: false,
        purchasable: false,
        purchasePriceMinor: 0,
        purchaseCurrency: "USD",
        formattedPrice: "$0",
        purchaseAccessDurationDays: null,
        trialEligibleForCourse: false,
        accessMode: "PAID",
      },
      user: {
        id: userId || null,
        pricingRegion: "GLOBAL",
        activeMembership: null,
        trialStatus: "ELIGIBLE",
        allowanceRemaining: 0,
        allowanceTotal: 0,
        isUnlimited: false,
      },
      actions: {
        canEnrollFree: false,
        canPurchase: false,
        canStartTrial: false,
        canRedeemAllowance: false,
        canStartCourse: false,
        canUpgradeMembership: false,
      },
      membershipOptions: [],
    };

    return {
      canonical: dummyCanonical,
      hasAccess: false,
      accessType: "NONE",
      accessMode: "PAID",
      accessSource: null,
      isEnrolled: false,
      accessExpiresAt: null,
      isFree: false,
      isExpired: false,
      canEnrollFree: false,
      canUseAllowance: false,
      canStartTrial: false,
      canPurchase: false,
      canStartCourse: false,
      canUpgradeMembership: false,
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
      membershipOptions: [],
      unlockOptions: [],
      reason: "Course not found",
    };
  }

  // 2. Load Site Settings for default Trial configuration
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
  const freeTierRule = course.accessRules.find((r: any) => r.tierId === null);
  const isCourseFree = course.priceMinor === 0 || freeTierRule?.isIncluded === true;
  const courseTrialEligible = !isCourseFree && (freeTierRule?.isTrialEligible ?? true);

  // 3. Resolve Viewer Pricing Region and Regional Price
  let userPricingRegion = "GLOBAL";
  const userRecord: any = preloadedUserRecord;

  if (userRecord) {
    if (userRecord.pricingRegion && userRecord.pricingRegion !== "GLOBAL") {
      userPricingRegion = userRecord.pricingRegion;
    } else if (userRecord.detectedRegistrationCountry) {
      userPricingRegion = normalizePricingRegion(userRecord.detectedRegistrationCountry);
    }
  }

  if (selectedCurrency) {
    userPricingRegion = currencyToPricingRegion(selectedCurrency);
  }

  const fxConfig = preloaded?.fxConfig || (await getFxPricingConfig(siteSettings));

  const regionalPrice = resolveItemPriceForRegion({
    pricingRegion: userPricingRegion,
    basePriceMinor: course.priceMinor,
    baseCurrency: course.currency || "USD",
    pricePKRMinor: (course as any).pricePKRMinor,
    priceINRMinor: (course as any).priceINRMinor,
    fxConfig,
  });

  // Calculate promotional sale price if applicable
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
    rawSaleMinor < regionalPrice.effectivePriceMinor;

  const purchasePriceMinor = isCourseFree
    ? 0
    : isLegitSale
    ? rawSaleMinor!
    : regionalPrice.effectivePriceMinor;

  const formattedPurchasePrice: string = isCourseFree
    ? "Free"
    : isLegitSale
    ? formatMoney({ amountMinor: purchasePriceMinor, currency: regionalPrice.effectiveCurrency })
    : regionalPrice.formattedPrice || formatMoney({ amountMinor: regionalPrice.effectivePriceMinor, currency: regionalPrice.effectiveCurrency });

  // Resolve trial duration snapshots / overrides for authenticated users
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

  // Helper: Build Truthful Membership Options for Course (Section 12, 13, 14, 83)
  // For free courses: Membership chips / ads are omitted because access is free.
  const buildMembershipOptions = (
    activeUserSub: any = null
  ): ResolvedTierOption[] => {
    if (isCourseFree) return [];

    return activeTiers.map((t) => {
      const isCurrent = Boolean(
        activeUserSub?.hasActiveMembership && activeUserSub?.tierId === t.id
      );

      let relationship: TierCourseRelationship = "NOT_INCLUDED";
      let allowanceCost = 1;
      let explanation = `Not included with ${t.name}`;

      if (t.accessMode === "ALL_PUBLISHED_COURSES_INCLUDED") {
        relationship = "ALL_ACCESS";
        explanation = `All published courses included with ${t.name}`;
      } else if (t.accessMode === "SELECTED_COURSE_RULES") {
        const rule = course.accessRules.find((r: any) => r.tierId === t.id);
        if (rule?.isIncluded) {
          relationship = "DIRECT_INCLUDED";
          explanation = `Included directly with ${t.name}`;
        } else if (rule?.isAllowanceEligible) {
          relationship = "ALLOWANCE_ELIGIBLE";
          allowanceCost = 1; // DEC-002: Fixed 1-Credit Course Redemption Invariant
          explanation = "Use 1 course allowance";
        } else {
          relationship = "NOT_INCLUDED";
          explanation = `Not included with ${t.name}`;
        }
      } else if (t.accessMode === "UNLIMITED_ALLOWANCE") {
        // Mode 3: Catalog-wide allowance eligibility unless explicitly excluded
        const rule = course.accessRules.find((r: any) => r.tierId === t.id);
        if (rule?.isIncluded) {
          relationship = "DIRECT_INCLUDED";
          explanation = `Included directly with ${t.name}`;
        } else if (rule && !rule.isAllowanceEligible && !rule.isIncluded && rule.isPurchasable) {
          relationship = "NOT_INCLUDED";
          explanation = `Not included with ${t.name}`;
        } else {
          relationship = "ALLOWANCE_ELIGIBLE";
          allowanceCost = 1; // DEC-002: Fixed 1-Credit Course Redemption Invariant
          explanation = "Use 1 course allowance";
        }
      }

      const tierPrice = resolveItemPriceForRegion({
        pricingRegion: userPricingRegion,
        basePriceMinor: t.priceMinor,
        baseCurrency: t.currency || "USD",
        pricePKRMinor: (t as any).pricePKRMinor,
        priceINRMinor: (t as any).priceINRMinor,
        fxConfig,
      });

      const canUnlock =
        isCurrent &&
        relationship === "ALLOWANCE_ELIGIBLE" &&
        (activeUserSub?.allowance?.isUnlimited ||
          activeUserSub?.allowance?.remaining >= allowanceCost);

      return {
        tierId: t.id,
        tierName: t.name,
        tierSlug: t.slug,
        accessMode: t.accessMode,
        relationship,
        isCurrentPlan: isCurrent,
        allowanceCost,
        allowanceTotal: t.courseAllowance,
        allowanceRemaining: isCurrent ? activeUserSub?.allowance?.remaining ?? 0 : t.courseAllowance,
        priceMinor: tierPrice.effectivePriceMinor,
        currency: tierPrice.effectiveCurrency,
        formattedPrice: tierPrice.formattedPrice || formatMoney({ amountMinor: tierPrice.effectivePriceMinor, currency: tierPrice.effectiveCurrency }),
        durationDays: t.durationDays,
        badgeText: t.badgeText,
        active: t.isActive,
        explanation,
        canUnlockWithCurrentAllowance: canUnlock,
      };
    });
  };

  // General allowance eligibility checks
  const isStarterAllowanceEligible = course.accessRules.some(
    (r: any) => (r.tierId === null || r.tier?.slug === "starter") && r.isAllowanceEligible === true
  );
  const isAllowanceEligibleGeneral = course.accessRules.some(
    (r: any) => r.isAllowanceEligible === true
  );
  const hasPurchasableExclusion = course.accessRules.some(
    (r: any) => r.tierId === null && r.isPurchasable === false
  );
  const guestPurchasable = !isCourseFree && purchasePriceMinor > 0 && !hasPurchasableExclusion;
  const guestAccessMode = determineCourseAccessMode({
    isFree: isCourseFree,
    isPurchasable: guestPurchasable,
    isAllowanceEligible: isAllowanceEligibleGeneral,
    isIncludedInActiveMembership: false,
  });

  // 4. GUEST / UNAUTHENTICATED STATE
  if (!userId) {
    const membershipOptions = buildMembershipOptions(null);
    const unlockOptions: UnlockOption[] = [];

    if (isCourseFree) {
      unlockOptions.push({
        type: "FREE_ENROLL",
        label: "Start Free Course",
        subtext: "Create a free account or login to enroll",
        actionUrl: `/login?redirect=/courses/${course.slug}`,
      });
    } else {
      if (guestPurchasable) {
        unlockOptions.push({
          type: "DIRECT_PURCHASE",
          label: `Buy Course — ${formattedPurchasePrice}`,
          subtext: course.accessDurationDays ? `${course.accessDurationDays} days individual access` : "Lifetime individual access",
          priceMinor: purchasePriceMinor,
          currency: regionalPrice.effectiveCurrency,
          actionUrl: `/checkout?courseId=${course.id}`,
        });
      }
      if (trialEnabled && courseTrialEligible) {
        unlockOptions.push({
          type: "FREE_TRIAL",
          label: `Start ${trialDurationValue}-${trialDurationUnit.toLowerCase().replace(/s$/, "")} Free Trial`,
          subtext: "No credit card required to start",
          actionUrl: `/login?redirect=/courses/${course.slug}`,
        });
      }
      if (membershipOptions.length > 0) {
        unlockOptions.push({
          type: "MEMBERSHIP_UPGRADE",
          label: "Unlock with Membership",
          subtext: "Subscribe for course allowances or all-access pass",
          actionUrl: "/subscribe",
        });
      }
    }

    const canonical: CanonicalCourseAccess = {
      access: {
        granted: false,
        source: null,
        expiresAt: null,
        enrollmentId: null,
        status: "UNAUTHENTICATED",
      },
      course: {
        id: course.id,
        title: course.title,
        slug: course.slug,
        isFree: isCourseFree,
        purchasable: guestPurchasable,
        purchasePriceMinor,
        purchaseCurrency: regionalPrice.effectiveCurrency,
        formattedPrice: formattedPurchasePrice,
        purchaseAccessDurationDays: course.accessDurationDays ?? null,
        trialEligibleForCourse: courseTrialEligible,
        accessMode: guestAccessMode,
      },
      user: {
        id: null,
        pricingRegion: regionalPrice.region,
        activeMembership: null,
        trialStatus: "ELIGIBLE",
        allowanceRemaining: 0,
        allowanceTotal: 0,
        isUnlimited: false,
      },
      actions: {
        canEnrollFree: isCourseFree,
        canPurchase: guestPurchasable,
        canStartTrial: !isCourseFree && trialEnabled && courseTrialEligible,
        canRedeemAllowance: false,
        canStartCourse: false,
        canUpgradeMembership: !isCourseFree,
      },
      membershipOptions,
    };

    return {
      canonical,
      hasAccess: false,
      accessType: isCourseFree ? "FREE_COURSE" : "NONE",
      accessMode: guestAccessMode,
      accessSource: null,
      isEnrolled: false,
      accessExpiresAt: null,
      isFree: isCourseFree,
      isExpired: false,
      canEnrollFree: isCourseFree,
      canUseAllowance: false,
      canStartTrial: !isCourseFree && trialEnabled && courseTrialEligible,
      canPurchase: guestPurchasable,
      canStartCourse: false,
      canUpgradeMembership: !isCourseFree,
      effectivePriceMinor: purchasePriceMinor,
      originalPriceMinor: regionalPrice.effectivePriceMinor,
      currency: regionalPrice.effectiveCurrency,
      formattedPrice: formattedPurchasePrice,
      pricingRegion: regionalPrice.region,
      isRegionalOverride: regionalPrice.isRegionalOverride,
      isIncludedInMembership: false,
      isAllowanceEligible: false,
      allowanceCost: 1,
      isTrialEligible: courseTrialEligible,
      trialDurationDays,
      trialDurationValue,
      trialDurationUnit,
      trialDurationMs,
      hasActiveMembership: false,
      allowanceRemaining: 0,
      isUnlimited: false,
      membershipOptions,
      unlockOptions,
      reason: isCourseFree ? "Public free course (Login required to save progress)" : "Login required to access",
    };
  }

  // 5. PLATFORM STAFF OVERRIDE (ADMIN, SUPER_ADMIN, PLATFORM_ADMIN)
  if (userRole && isPlatformStaffRole(userRole)) {
    const canonical: CanonicalCourseAccess = {
      access: {
        granted: true,
        source: "ADMIN_COMPLIMENTARY",
        expiresAt: null,
        enrollmentId: null,
        status: "ACTIVE",
      },
      course: {
        id: course.id,
        title: course.title,
        slug: course.slug,
        isFree: isCourseFree,
        purchasable: false,
        purchasePriceMinor,
        purchaseCurrency: regionalPrice.effectiveCurrency,
        formattedPrice: formattedPurchasePrice,
        purchaseAccessDurationDays: course.accessDurationDays ?? null,
        trialEligibleForCourse: false,
        accessMode: isCourseFree ? "FREE" : "MEMBERSHIP_INCLUDED",
      },
      user: {
        id: userId,
        pricingRegion: regionalPrice.region,
        activeMembership: null,
        trialStatus: "ADMIN_OVERRIDE",
        allowanceRemaining: 999,
        allowanceTotal: 999,
        isUnlimited: true,
      },
      actions: {
        canEnrollFree: false,
        canPurchase: false,
        canStartTrial: false,
        canRedeemAllowance: false,
        canStartCourse: true,
        canUpgradeMembership: false,
      },
      membershipOptions: [],
    };

    return {
      canonical,
      hasAccess: true,
      accessType: "ADMIN",
      accessMode: isCourseFree ? "FREE" : "MEMBERSHIP_INCLUDED",
      accessSource: "ADMIN_COMPLIMENTARY",
      isEnrolled: true,
      enrollmentStatus: "ACTIVE",
      enrollmentExpiresAt: null,
      accessExpiresAt: null,
      isFree: isCourseFree,
      isExpired: false,
      canEnrollFree: false,
      canUseAllowance: false,
      canStartTrial: false,
      canPurchase: false,
      canStartCourse: true,
      canUpgradeMembership: false,
      effectivePriceMinor: purchasePriceMinor,
      originalPriceMinor: regionalPrice.effectivePriceMinor,
      currency: regionalPrice.effectiveCurrency,
      formattedPrice: formattedPurchasePrice,
      pricingRegion: regionalPrice.region,
      isRegionalOverride: regionalPrice.isRegionalOverride,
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
      membershipOptions: [],
      unlockOptions: [],
      reason: "Platform Administrator full preview access",
    };
  }

  // 6 & 7. RESOLVE ACTIVE SUBSCRIPTION STATE & EXISTING ENROLLMENT IN PARALLEL (Section 2, 4, 5, 8, 9, 46)
  const [subState, enrollment] = await Promise.all([
    resolveUserSubscription(userId),
    preloaded?.enrollment !== undefined
      ? Promise.resolve(preloaded.enrollment)
      : prisma.enrollment.findUnique({
          where: {
            userId_courseId: {
              userId,
              courseId: course.id,
            },
          },
          include: {
            payment: {
              select: {
                id: true,
                durationDaysSnapshot: true,
                createdAt: true,
                status: true,
              },
            },
          },
        }),
  ]);
  const membershipOptions = buildMembershipOptions(subState);

  // Evaluate enrollment validity strictly based on why access was granted:
  let isEnrollmentActive = false;
  let activeAccessExpiry: Date | null = null;
  let requiresAdminRepair = false;

  if (enrollment && enrollment.status === "ACTIVE") {
    if (enrollment.expiresAt) {
      // 1. Trustworthy explicit expiry exists on enrollment -> use it
      isEnrollmentActive = enrollment.expiresAt > now;
      activeAccessExpiry = enrollment.expiresAt;
    } else if (enrollment.isUnlimited) {
      // 2. Explicit enrollment.isUnlimited === true -> permanent
      isEnrollmentActive = true;
      activeAccessExpiry = null;
    } else if (enrollment.enrollmentType === "FREE_COURSE" || enrollment.enrollmentType === "FREE" || isCourseFree) {
      // 3. Free courses are permanent/ongoing
      isEnrollmentActive = true;
      activeAccessExpiry = null;
    } else if (enrollment.enrollmentType === "PAID" || enrollment.enrollmentType === "ADMIN_PAID") {
      // 4. PAID/ADMIN_PAID with missing expiresAt:
      // Check if trustworthy snapshotted purchase duration exists on payment
      let snapshottedDurationDays: number | null = null;
      if (typeof (enrollment as any).payment?.durationDaysSnapshot === "number" && (enrollment as any).payment.durationDaysSnapshot > 0) {
        snapshottedDurationDays = (enrollment as any).payment.durationDaysSnapshot;
      } else {
        try {
          // Query trustworthy historical completed payment snapshot for this user and course if not directly linked
          const historicalPayment = await prisma.payment.findFirst({
            where: {
              userId,
              courseId: course.id,
              status: { in: ["COMPLETED", "VERIFIED", "MANUALLY_VERIFIED", "PAID"] },
              durationDaysSnapshot: { not: null },
            },
            orderBy: { createdAt: "desc" },
            select: { durationDaysSnapshot: true },
          });
          if (typeof historicalPayment?.durationDaysSnapshot === "number" && historicalPayment.durationDaysSnapshot > 0) {
            snapshottedDurationDays = historicalPayment.durationDaysSnapshot;
          }
        } catch {
          // Fail safely if DB is unreachable or payment table query fails
        }
      }

      if (snapshottedDurationDays !== null && snapshottedDurationDays > 0) {
        // Trustworthy snapshotted purchase duration exists: compute expiry strictly against purchase terms
        const grantedTime = enrollment.grantedAt ? new Date(enrollment.grantedAt).getTime() : now.getTime();
        const computedExpiry = new Date(grantedTime + snapshottedDurationDays * 24 * 60 * 60 * 1000);
        isEnrollmentActive = computedExpiry > now;
        activeAccessExpiry = computedExpiry;
      } else {
        // FAIL SAFELY:
        // No trustworthy snapshot exists. DO NOT invent 90 or 30 days.
        // DO NOT silently use current course configuration (which could rewrite historical purchase terms).
        // Fail-safe to closed access and flag for manual/admin repair.
        isEnrollmentActive = false;
        activeAccessExpiry = null;
        requiresAdminRepair = true;
      }
    } else {
      isEnrollmentActive = true;
      activeAccessExpiry = null;
    }
  }

  if (isEnrollmentActive && enrollment) {
    // Determine exact authoritative entitlement source
    let canonicalSource: CanonicalAccessSource = "PURCHASE";
    let accessType: ResolvedCourseAccess["accessType"] = "ACTIVE_ENROLLMENT";
    let isStillValid = true;

    if (enrollment.isTrialEnrollment || enrollment.enrollmentType === "FREE_TRIAL" || enrollment.enrollmentType === "TRIAL") {
      canonicalSource = "TRIAL";
      accessType = "TRIAL";
    } else if (enrollment.enrollmentType === "FREE_COURSE" || enrollment.enrollmentType === "FREE") {
      canonicalSource = "FREE";
      accessType = "FREE_COURSE";
    } else if (enrollment.enrollmentType === "ADMIN_COMPLIMENTARY" || enrollment.enrollmentType === "ADMIN_GRANT" || enrollment.enrollmentType === "MANUAL") {
      canonicalSource = "ADMIN_COMPLIMENTARY";
      accessType = "ACTIVE_ENROLLMENT";
    } else if (
      enrollment.enrollmentType === "MEMBERSHIP_ALL_ACCESS" ||
      enrollment.enrollmentType === "MEMBERSHIP_DIRECT" ||
      enrollment.enrollmentType === "MEMBERSHIP_INCLUDED"
    ) {
      // Direct membership-included access requires active membership!
      if (!subState.hasActiveMembership || (subState.expiresAt && subState.expiresAt <= now)) {
        isStillValid = false;
      } else {
        if (enrollment.enrollmentType === "MEMBERSHIP_ALL_ACCESS") {
          canonicalSource = "MEMBERSHIP_ALL_ACCESS";
          accessType = "MEMBERSHIP";
        } else {
          canonicalSource = "MEMBERSHIP_DIRECT";
          accessType = "MEMBERSHIP";
        }
      }
    } else if (
      enrollment.enrollmentType === "FREE_ALLOWANCE" ||
      enrollment.enrollmentType === "MEMBERSHIP_ALLOWANCE" ||
      enrollment.consumesFreeSlot
    ) {
      // DEC-028: Each redeemed credit grants strictly 30 full days of course access
      // from timestamp of redemption, independent of underlying membership cycle.
      if (enrollment.expiresAt && enrollment.expiresAt <= now) {
        isStillValid = false;
      } else {
        canonicalSource = "MEMBERSHIP_ALLOWANCE";
        accessType = "MEMBERSHIP";
      }
    } else {
      // Individual course purchase (PAID, ADMIN_PAID)
      canonicalSource = "PURCHASE";
      accessType = "ACTIVE_ENROLLMENT";
    }

    if (isStillValid) {
      const canonical: CanonicalCourseAccess = {
        access: {
          granted: true,
          source: canonicalSource,
          expiresAt: activeAccessExpiry || enrollment.expiresAt,
          enrollmentId: enrollment.id,
          status: "ACTIVE",
        },
        course: {
          id: course.id,
          title: course.title,
          slug: course.slug,
          isFree: isCourseFree,
          purchasable: false,
          purchasePriceMinor,
          purchaseCurrency: regionalPrice.effectiveCurrency,
          formattedPrice: formattedPurchasePrice,
          purchaseAccessDurationDays: course.accessDurationDays ?? null,
          trialEligibleForCourse: false,
          accessMode: isCourseFree
            ? "FREE"
            : canonicalSource === "MEMBERSHIP_DIRECT" || canonicalSource === "MEMBERSHIP_ALL_ACCESS"
            ? "MEMBERSHIP_INCLUDED"
            : "PAID",
        },
        user: {
          id: userId,
          pricingRegion: regionalPrice.region,
          activeMembership: subState.hasActiveMembership
            ? {
                tierId: subState.tierId,
                tierName: subState.tierName,
                tierSlug: subState.tierSlug,
                accessMode: subState.accessMode,
                expiresAt: subState.expiresAt,
                startedAt: subState.startedAt,
              }
            : null,
          trialStatus: userRecord?.trialStatus || "ELIGIBLE",
          allowanceRemaining: subState.allowance.remaining,
          allowanceTotal: subState.allowance.total,
          isUnlimited: subState.allowance.isUnlimited,
        },
        actions: {
          canEnrollFree: false,
          canPurchase: false,
          canStartTrial: false,
          canRedeemAllowance: false,
          canStartCourse: true,
          canUpgradeMembership: false,
        },
        membershipOptions,
      };

      return {
        canonical,
        hasAccess: true,
        accessType,
        accessSource: canonicalSource,
        accessMode: canonical.course.accessMode,
        isEnrolled: true,
        enrollment,
        enrollmentStatus: "ACTIVE",
        enrollmentExpiresAt: activeAccessExpiry || enrollment.expiresAt,
        accessExpiresAt: activeAccessExpiry || enrollment.expiresAt,
        isFree: isCourseFree,
        isExpired: false,
        canEnrollFree: false,
        canUseAllowance: false,
        canStartTrial: false,
        canPurchase: false,
        canStartCourse: true,
        canUpgradeMembership: false,
        effectivePriceMinor: purchasePriceMinor,
        originalPriceMinor: regionalPrice.effectivePriceMinor,
        currency: regionalPrice.effectiveCurrency,
        formattedPrice: formattedPurchasePrice,
        pricingRegion: regionalPrice.region,
        isRegionalOverride: regionalPrice.isRegionalOverride,
        isIncludedInMembership: canonicalSource === "MEMBERSHIP_DIRECT" || canonicalSource === "MEMBERSHIP_ALL_ACCESS",
        isAllowanceEligible: canonicalSource === "MEMBERSHIP_ALLOWANCE",
        allowanceCost: enrollment.allowanceCost || 1,
        isTrialEligible: false,
        trialStatus: userRecord?.trialStatus,
        trialDurationDays,
        trialDurationValue,
        trialDurationUnit,
        trialDurationMs,
        hasActiveMembership: subState.hasActiveMembership,
        allowanceRemaining: subState.allowance.remaining,
        isUnlimited: subState.allowance.isUnlimited,
        membershipOptions,
        unlockOptions: [],
        reason:
          canonicalSource === "PURCHASE"
            ? "Purchased Course Access"
            : canonicalSource === "TRIAL"
            ? "Course is active under Free Trial"
            : canonicalSource === "FREE"
            ? "Enrolled in Free Course"
            : canonicalSource === "MEMBERSHIP_ALL_ACCESS"
            ? `Included with ${subState.tierName || "All-Access"} Pass`
            : canonicalSource === "MEMBERSHIP_DIRECT"
            ? `Directly included with ${subState.tierName || "Membership"}`
            : canonicalSource === "MEMBERSHIP_ALLOWANCE"
            ? `Unlocked with ${subState.tierName || "Membership"} allowance`
            : "Active Course Enrollment",
      };
    }
  }

  // 8. CHECK DIRECT ACTIVE TRIAL ON USER RECORD
  const hasActiveDirectTrial =
    Boolean(userRecord?.trialCourseId === course.id) &&
    userRecord?.trialStatus === "ACTIVE" &&
    Boolean(userRecord?.trialExpiresAt && userRecord.trialExpiresAt > now);

  if (hasActiveDirectTrial) {
    const canonical: CanonicalCourseAccess = {
      access: {
        granted: true,
        source: "TRIAL",
        expiresAt: userRecord?.trialExpiresAt,
        enrollmentId: enrollment?.id || null,
        status: "ACTIVE",
      },
      course: {
        id: course.id,
        title: course.title,
        slug: course.slug,
        isFree: isCourseFree,
        purchasable: false,
        purchasePriceMinor,
        purchaseCurrency: regionalPrice.effectiveCurrency,
        formattedPrice: formattedPurchasePrice,
        purchaseAccessDurationDays: course.accessDurationDays ?? null,
        trialEligibleForCourse: false,
        accessMode: isCourseFree ? "FREE" : "PAID",
      },
      user: {
        id: userId,
        pricingRegion: regionalPrice.region,
        activeMembership: subState.hasActiveMembership
          ? {
              tierId: subState.tierId,
              tierName: subState.tierName,
              tierSlug: subState.tierSlug,
              accessMode: subState.accessMode,
              expiresAt: subState.expiresAt,
              startedAt: subState.startedAt,
            }
          : null,
        trialStatus: "ACTIVE",
        allowanceRemaining: subState.allowance.remaining,
        allowanceTotal: subState.allowance.total,
        isUnlimited: subState.allowance.isUnlimited,
      },
      actions: {
        canEnrollFree: false,
        canPurchase: false,
        canStartTrial: false,
        canRedeemAllowance: false,
        canStartCourse: true,
        canUpgradeMembership: false,
      },
      membershipOptions,
    };

    return {
      canonical,
      hasAccess: true,
      accessType: "TRIAL",
      accessSource: "TRIAL",
      accessMode: canonical.course.accessMode,
      isEnrolled: true,
      enrollment,
      enrollmentStatus: "ACTIVE",
      enrollmentExpiresAt: userRecord?.trialExpiresAt,
      accessExpiresAt: userRecord?.trialExpiresAt,
      isFree: isCourseFree,
      isExpired: false,
      canEnrollFree: false,
      canUseAllowance: false,
      canStartTrial: false,
      canPurchase: false,
      canStartCourse: true,
      canUpgradeMembership: false,
      effectivePriceMinor: purchasePriceMinor,
      originalPriceMinor: regionalPrice.effectivePriceMinor,
      currency: regionalPrice.effectiveCurrency,
      formattedPrice: formattedPurchasePrice,
      pricingRegion: regionalPrice.region,
      isRegionalOverride: regionalPrice.isRegionalOverride,
      isIncludedInMembership: false,
      isAllowanceEligible: false,
      allowanceCost: 1,
      isTrialEligible: false,
      trialStatus: "ACTIVE",
      trialDurationDays,
      trialDurationValue,
      trialDurationUnit,
      trialDurationMs,
      hasActiveMembership: subState.hasActiveMembership,
      allowanceRemaining: subState.allowance.remaining,
      isUnlimited: subState.allowance.isUnlimited,
      membershipOptions,
      unlockOptions: [],
      reason: "Course is active under your Free Trial",
    };
  }

  // 9. EVALUATE MEMBERSHIP & STARTER CREDIT POLICY UNLOCK (Section 5, 6, 8, 44, 45, DEC-002, DEC-004)
  let isIncludedInActiveTier = false;
  let activeTierAccessSource: CanonicalAccessSource = null;
  let isAllowanceEligibleForUser = false;
  let userAllowanceCost = 1; // DEC-002: Fixed 1-Credit Course Redemption Invariant

  if (subState.hasActiveMembership && subState.tierId) {
    const activeTier = activeTiers.find((t) => t.id === subState.tierId);
    const tierMode = activeTier?.accessMode || subState.accessMode || "SELECTED_COURSE_RULES";

    if (tierMode === "ALL_PUBLISHED_COURSES_INCLUDED") {
      // Mode 2: Every published course is directly accessible without spending allowance
      if (course.status === "PUBLISHED") {
        isIncludedInActiveTier = true;
        activeTierAccessSource = "MEMBERSHIP_ALL_ACCESS";
      }
    } else if (tierMode === "SELECTED_COURSE_RULES") {
      // Mode 1: Access is defined strictly per course via CourseAccessRule (FAIL CLOSED)
      const tierRule = course.accessRules.find((r: any) => r.tierId === subState.tierId);
      if (tierRule) {
        if (tierRule.isIncluded) {
          isIncludedInActiveTier = true;
          activeTierAccessSource = "MEMBERSHIP_DIRECT";
        } else if (tierRule.isAllowanceEligible) {
          isAllowanceEligibleForUser = true;
          userAllowanceCost = 1; // DEC-002: Fixed 1-Credit Invariant
        }
      }
    } else if (tierMode === "UNLIMITED_ALLOWANCE") {
      // Mode 3: Credit-Based Catalog Selection
      // General catalog eligibility; check for explicit exclusion rule
      const tierRule = course.accessRules.find((r: any) => r.tierId === subState.tierId);
      if (tierRule?.isIncluded) {
        isIncludedInActiveTier = true;
        activeTierAccessSource = "MEMBERSHIP_DIRECT";
      } else if (tierRule && !tierRule.isAllowanceEligible && !tierRule.isIncluded && tierRule.isPurchasable) {
        // Explicitly excluded from allowance
        isAllowanceEligibleForUser = false;
      } else {
        isAllowanceEligibleForUser = true;
        userAllowanceCost = 1; // DEC-002: Fixed 1-Credit Invariant
      }
    }
  } else {
    // Starter Free Tier learner: eligible if course has universal or Starter allowance rule AND user email is verified
    const isEmailVerified = Boolean(userRecord?.emailVerifiedAt);
    if (isStarterAllowanceEligible && isEmailVerified && userRecord?.status === "ACTIVE") {
      isAllowanceEligibleForUser = true;
      userAllowanceCost = 1; // DEC-002: Fixed 1-Credit Invariant
    }
  }

  // 10. ACTIVE DIRECT MEMBERSHIP INCLUSION / ALL-ACCESS GRANTED (Section 5, 8, 44)
  if (isIncludedInActiveTier && activeTierAccessSource) {
    const canonical: CanonicalCourseAccess = {
      access: {
        granted: true,
        source: activeTierAccessSource,
        expiresAt: subState.expiresAt,
        enrollmentId: enrollment?.id || null,
        status: "ACTIVE",
      },
      course: {
        id: course.id,
        title: course.title,
        slug: course.slug,
        isFree: isCourseFree,
        purchasable: false,
        purchasePriceMinor,
        purchaseCurrency: regionalPrice.effectiveCurrency,
        formattedPrice: formattedPurchasePrice,
        purchaseAccessDurationDays: course.accessDurationDays ?? null,
        trialEligibleForCourse: false,
        accessMode: "MEMBERSHIP_INCLUDED",
      },
      user: {
        id: userId,
        pricingRegion: regionalPrice.region,
        activeMembership: {
          tierId: subState.tierId,
          tierName: subState.tierName,
          tierSlug: subState.tierSlug,
          accessMode: subState.accessMode,
          expiresAt: subState.expiresAt,
          startedAt: subState.startedAt,
        },
        trialStatus: userRecord?.trialStatus || "ELIGIBLE",
        allowanceRemaining: subState.allowance.remaining,
        allowanceTotal: subState.allowance.total,
        isUnlimited: subState.allowance.isUnlimited,
      },
      actions: {
        canEnrollFree: false,
        canPurchase: false,
        canStartTrial: false,
        canRedeemAllowance: false,
        canStartCourse: true,
        canUpgradeMembership: false,
      },
      membershipOptions,
    };

    return {
      canonical,
      hasAccess: true,
      accessType: "MEMBERSHIP",
      accessSource: activeTierAccessSource,
      accessMode: "MEMBERSHIP_INCLUDED",
      isEnrolled: true,
      enrollment,
      enrollmentStatus: "ACTIVE",
      enrollmentExpiresAt: subState.expiresAt,
      accessExpiresAt: subState.expiresAt,
      isFree: isCourseFree,
      isExpired: false,
      canEnrollFree: false,
      canUseAllowance: false,
      canStartTrial: false,
      canPurchase: false,
      canStartCourse: true,
      canUpgradeMembership: false,
      effectivePriceMinor: purchasePriceMinor,
      originalPriceMinor: regionalPrice.effectivePriceMinor,
      currency: regionalPrice.effectiveCurrency,
      formattedPrice: formattedPurchasePrice,
      pricingRegion: regionalPrice.region,
      isRegionalOverride: regionalPrice.isRegionalOverride,
      isIncludedInMembership: true,
      isAllowanceEligible: false,
      allowanceCost: 1,
      isTrialEligible: false,
      trialStatus: userRecord?.trialStatus,
      trialDurationDays,
      trialDurationValue,
      trialDurationUnit,
      trialDurationMs,
      hasActiveMembership: true,
      allowanceRemaining: subState.allowance.remaining,
      isUnlimited: subState.allowance.isUnlimited,
      membershipOptions,
      unlockOptions: [],
      reason:
        activeTierAccessSource === "MEMBERSHIP_ALL_ACCESS"
          ? `Included with your ${subState.tierName || "All-Access"} Pass`
          : `Directly included with your ${subState.tierName || "Membership"} plan`,
    };
  }

  // 11. USER DOES NOT HAVE GRANTED ACCESS. EVALUATE NEXT ACTIONS BY PRECEDENCE (Section 4, 11)
  const isUserEligibleForTrial =
    !userRecord?.trialUsed &&
    userRecord?.trialStatus !== "EXPIRED" &&
    userRecord?.trialStatus !== "ACTIVE" &&
    userRecord?.trialStatus !== "ADMIN_BLOCKED" &&
    userRecord?.trialStatus !== "REVIEW_REQUIRED" &&
    (userRecord?.trialStatus === "ELIGIBLE" || !userRecord?.trialStatus);

  const canEnrollFree = isCourseFree;

  // Check if course has explicit purchase exclusion
  const hasPurchasableExclusionForUser = course.accessRules.some(
    (r: any) =>
      (r.tierId === null || (subState?.tierId && r.tierId === subState.tierId)) &&
      r.isPurchasable === false
  );

  // Authoritative remaining allowance: for active memberships, subState tracks tier quota;
  // for non-members / Starter learners, subState.allowance.remaining tracks getStarterCycleState(...).availableCredits.
  const effectiveRemainingAllowance = subState.hasActiveMembership
    ? subState.allowance.remaining
    : (subState.allowance.remaining ?? 0);

  // Can redeem allowance if course is allowance-eligible and user has enough credits (paid allowance or Starter credit)
  const canUseAllowance =
    !isCourseFree &&
    isAllowanceEligibleForUser &&
    (subState.allowance.isUnlimited || effectiveRemainingAllowance >= userAllowanceCost);

  // Can start trial if:
  // - Trial feature enabled & course eligible & user eligible
  // - Course is NOT free
  // - Member does not already have access through active tier
  // - Member cannot directly unlock using active allowance (Section 11: "If current membership already grants access, do NOT promote trial. But Core member without course access MAY use trial.")
  const canStartTrial =
    trialEnabled &&
    !isCourseFree &&
    courseTrialEligible &&
    isUserEligibleForTrial &&
    !canUseAllowance;

  // Direct individual purchase is available for paid courses unless restricted to CREDIT_ONLY
  const canPurchase = !isCourseFree && purchasePriceMinor > 0 && !hasPurchasableExclusionForUser;

  // Determine current authoritative Course Access Mode across 5 canonical modes
  const currentAccessMode: CourseAccessMode = determineCourseAccessMode({
    isFree: isCourseFree,
    isPurchasable: canPurchase,
    isAllowanceEligible: isAllowanceEligibleForUser || isAllowanceEligibleGeneral,
    isIncludedInActiveMembership: false,
  });

  // Can upgrade membership if user has no membership, or higher tier unlocks it
  const hasHigherTierAccess = membershipOptions.some(
    (opt) => !opt.isCurrentPlan && (opt.relationship === "ALL_ACCESS" || opt.relationship === "DIRECT_INCLUDED" || opt.relationship === "ALLOWANCE_ELIGIBLE")
  );
  const canUpgradeMembership = !isCourseFree && hasHigherTierAccess;

  // 12. Build Unlock Options
  const unlockOptions: UnlockOption[] = [];

  if (canEnrollFree) {
    unlockOptions.push({
      type: "FREE_ENROLL",
      label: "Enroll Free",
      actionUrl: `/courses/${course.slug}/start`,
    });
  } else {
    if (canUseAllowance) {
      unlockOptions.push({
        type: "MEMBERSHIP_ALLOWANCE",
        label: subState.hasActiveMembership ? "Use 1 Course Allowance" : "Use 1 Course Credit",
        subtext: subState.hasActiveMembership
          ? `${subState.allowance.remaining} of ${subState.allowance.total} allowances remaining (30-day access per DEC-028)`
          : "1 Starter credit available (30-day access per DEC-028)",
        actionUrl: `/courses/${course.slug}/claim`,
      });
    }

    if (canPurchase) {
      unlockOptions.push({
        type: "DIRECT_PURCHASE",
        label: `Buy Course — ${formattedPurchasePrice}`,
        subtext: course.accessDurationDays ? `${course.accessDurationDays} days individual access` : "Lifetime individual access",
        priceMinor: purchasePriceMinor,
        currency: regionalPrice.effectiveCurrency,
        actionUrl: `/checkout?courseId=${course.id}`,
      });
    }

    if (canStartTrial) {
      unlockOptions.push({
        type: "FREE_TRIAL",
        label: `Start Free Trial (${trialDurationValue}-${trialDurationUnit.toLowerCase().replace(/s$/, "")})`,
        subtext: "Instant full access. No payment needed.",
        actionUrl: `/courses/${course.slug}/trial`,
      });
    }

    if (canUpgradeMembership) {
      unlockOptions.push({
        type: "MEMBERSHIP_UPGRADE",
        label: subState.hasActiveMembership ? "Upgrade Membership" : "Get with Membership",
        subtext: "Explore plans with course allowances or all-access",
        actionUrl: "/subscribe",
      });
    }
  }

  const canonical: CanonicalCourseAccess = {
    access: {
      granted: false,
      source: null,
      expiresAt: enrollment?.expiresAt || null,
      enrollmentId: enrollment?.id || null,
      status: enrollment?.status === "EXPIRED" ? "EXPIRED" : "NONE",
    },
    course: {
      id: course.id,
      title: course.title,
      slug: course.slug,
      isFree: isCourseFree,
      purchasable: canPurchase,
      purchasePriceMinor,
      purchaseCurrency: regionalPrice.effectiveCurrency,
      formattedPrice: formattedPurchasePrice,
      purchaseAccessDurationDays: course.accessDurationDays ?? null,
      trialEligibleForCourse: courseTrialEligible,
      accessMode: currentAccessMode,
    },
    user: {
      id: userId,
      pricingRegion: regionalPrice.region,
      activeMembership: subState.hasActiveMembership
        ? {
            tierId: subState.tierId,
            tierName: subState.tierName,
            tierSlug: subState.tierSlug,
            accessMode: subState.accessMode,
            expiresAt: subState.expiresAt,
            startedAt: subState.startedAt,
          }
        : null,
      trialStatus: userRecord?.trialStatus || "ELIGIBLE",
      allowanceRemaining: effectiveRemainingAllowance,
      allowanceTotal: subState.allowance.total,
      isUnlimited: subState.allowance.isUnlimited,
    },
    actions: {
      canEnrollFree,
      canPurchase,
      canStartTrial,
      canRedeemAllowance: canUseAllowance,
      canStartCourse: false,
      canUpgradeMembership,
    },
    membershipOptions,
  };

  return {
    canonical,
    hasAccess: false,
    accessType: "NONE",
    accessSource: null,
    accessMode: currentAccessMode,
    isEnrolled: false,
    enrollment,
    enrollmentStatus: enrollment?.status,
    enrollmentExpiresAt: enrollment?.expiresAt || null,
    accessExpiresAt: null,
    isFree: isCourseFree,
    isExpired: Boolean(
      enrollment && (
        (enrollment.expiresAt && enrollment.expiresAt <= now) ||
        (!isEnrollmentActive && (enrollment.enrollmentType === "PAID" || enrollment.enrollmentType === "ADMIN_PAID"))
      )
    ),

    canEnrollFree,
    canUseAllowance,
    canStartTrial,
    canPurchase,
    canStartCourse: false,
    canUpgradeMembership,

    effectivePriceMinor: purchasePriceMinor,
    originalPriceMinor: regionalPrice.effectivePriceMinor,
    currency: regionalPrice.effectiveCurrency,
    formattedPrice: formattedPurchasePrice,
    pricingRegion: regionalPrice.region,
    isRegionalOverride: regionalPrice.isRegionalOverride,
    isIncludedInMembership: false,
    isAllowanceEligible: isAllowanceEligibleForUser,
    allowanceCost: userAllowanceCost,
    isTrialEligible: courseTrialEligible,
    trialStatus: userRecord?.trialStatus,
    trialDurationDays,
    trialDurationValue,
    trialDurationUnit,
    trialDurationMs,

    hasActiveMembership: subState.hasActiveMembership,
    allowanceRemaining: effectiveRemainingAllowance,
    isUnlimited: subState.allowance.isUnlimited,

    membershipOptions,
    unlockOptions,

    reason: isCourseFree
      ? "Course is free to enroll"
      : canUseAllowance
      ? `Available with ${subState.tierName || "Membership"} allowance (${subState.allowance.remaining} of ${subState.allowance.total} remaining)`
      : isAllowanceEligibleForUser && subState.hasActiveMembership && subState.allowance.remaining < userAllowanceCost
      ? `Allowance exhausted (${subState.allowance.remaining} remaining, requires ${userAllowanceCost})`
      : subState.hasActiveMembership
      ? `This course is not included with your ${subState.tierName || "current"} plan`
      : "Course enrollment requires individual purchase, trial, or membership plan",
  };
}
