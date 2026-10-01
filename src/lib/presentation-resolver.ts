import { prisma } from "@/lib/db";
import { resolveCourseAccess, ResolvedCourseAccess, UnlockOption } from "@/lib/course-access-resolver";
import { formatMoney, normalizePricingRegion, resolveItemPriceForRegion } from "@/lib/payments/regional";

export interface CoursePresentation {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  thumbnailUrl: string | null;
  category: {
    id: string;
    name: string;
    slug: string;
  } | null;
  tags: Array<{
    id: string;
    name: string;
    slug: string;
    color: string | null;
  }>;
  durationSeconds: number;
  lectureCount: number;
  instructorName: string;

  // Pricing Authority (Resolved by User Region: PK -> PKR, IN -> INR, GLOBAL -> USD)
  pricing: {
    region: "PK" | "IN" | "GLOBAL";
    currency: "PKR" | "INR" | "USD";
    amountMinor: number;
    formatted: string;
    isFree: boolean;
    isRegionalOverride: boolean;
    sale?: {
      isOnSale: boolean;
      originalAmountMinor: number;
      originalFormatted: string;
      saleAmountMinor: number;
      saleFormatted: string;
      savingsPercent: number;
      endsAt: string | null;
    } | null;
  };

  // Student Access Authority (Relative to Requesting User)
  access: {
    hasEffectiveAccess: boolean;
    accessType: "ADMIN" | "PURCHASED" | "MEMBERSHIP_INCLUDED" | "ALLOWANCE_REDEEMED" | "TRIAL_ACTIVE" | "FREE" | "NONE";
    primaryActionLabel: string;
    primaryActionUrl: string;
    unlockOptions: UnlockOption[];
    membershipOptions?: any[];
    canonical?: any;
  };

  // Social Proof & Metadata
  rating: {
    average: number;
    count: number;
  };
}

export interface UserContext {
  userId?: string | null;
  userRole?: string | null;
  pricingRegion?: string | null;
}

/**
 * Resolves the unified CoursePresentation contract for a given course and viewer context.
 * Used identically across Homepage rows, Catalog, Search, Recommendations, and Course Overview.
 */
export async function resolveCoursePresentation(
  course: any,
  userContext: UserContext = {}
): Promise<CoursePresentation> {
  const { userId, userRole, pricingRegion } = userContext;

  // 1. Resolve Access Authority
  const resolvedAccess: ResolvedCourseAccess = await resolveCourseAccess(
    userId,
    course.id,
    userRole
  );

  // 2. Resolve Regional Pricing Authority
  const effectiveRegion = normalizePricingRegion(pricingRegion || resolvedAccess.pricingRegion);
  const regionalPrice = resolveItemPriceForRegion({
    pricingRegion: effectiveRegion,
    basePriceMinor: course.priceMinor,
    baseCurrency: course.currency || "USD",
    pricePKRMinor: course.pricePKRMinor,
    priceINRMinor: course.priceINRMinor,
  });

  // 2b. Evaluate Promotional Sale Window and Pricing
  const now = new Date();
  const isSaleWindowActive =
    (!course.saleStartsAt || new Date(course.saleStartsAt) <= now) &&
    (!course.saleEndsAt || new Date(course.saleEndsAt) >= now);

  let rawSaleMinor: number | null = null;
  if (isSaleWindowActive) {
    if (effectiveRegion === "PK" && course.salePricePKRMinor && course.salePricePKRMinor > 0) {
      rawSaleMinor = course.salePricePKRMinor;
    } else if (effectiveRegion === "IN" && course.salePriceINRMinor && course.salePriceINRMinor > 0) {
      rawSaleMinor = course.salePriceINRMinor;
    } else if (course.salePriceMinor && course.salePriceMinor > 0) {
      rawSaleMinor = course.salePriceMinor;
    }
  }

  const isLegitSale =
    rawSaleMinor !== null &&
    rawSaleMinor > 0 &&
    rawSaleMinor < regionalPrice.effectivePriceMinor;

  let saleInfo: CoursePresentation["pricing"]["sale"] = null;
  let finalAmountMinor = regionalPrice.effectivePriceMinor;
  let finalFormatted =
    course.priceMinor === 0
      ? "Free"
      : regionalPrice.formattedPrice ||
        formatMoney({
          amountMinor: regionalPrice.effectivePriceMinor,
          currency: regionalPrice.effectiveCurrency,
        });

  if (isLegitSale && course.priceMinor > 0) {
    const saleFormatted = formatMoney({
      amountMinor: rawSaleMinor!,
      currency: regionalPrice.effectiveCurrency,
    });
    const savingsPercent = Math.round(
      ((regionalPrice.effectivePriceMinor - rawSaleMinor!) / regionalPrice.effectivePriceMinor) * 100
    );

    saleInfo = {
      isOnSale: true,
      originalAmountMinor: regionalPrice.effectivePriceMinor,
      originalFormatted: finalFormatted,
      saleAmountMinor: rawSaleMinor!,
      saleFormatted,
      savingsPercent,
      endsAt: course.saleEndsAt ? new Date(course.saleEndsAt).toISOString() : null,
    };

    finalAmountMinor = rawSaleMinor!;
    finalFormatted = saleFormatted;
  }

  // 3. Calculate Course Duration and Lecture Count
  let durationSeconds = 0;
  let lectureCount = 0;

  if (course.sections && Array.isArray(course.sections)) {
    for (const section of course.sections) {
      if (section.lectures && Array.isArray(section.lectures)) {
        for (const lecture of section.lectures) {
          durationSeconds += lecture.duration || 0;
          lectureCount += 1;
        }
      }
    }
  }

  // 4. Map Category Information
  let categoryObj: CoursePresentation["category"] = null;
  if (course.categoryRel) {
    categoryObj = {
      id: course.categoryRel.id,
      name: course.categoryRel.name,
      slug: course.categoryRel.slug,
    };
  } else if (course.category) {
    categoryObj = {
      id: "legacy",
      name: course.category,
      slug: course.category.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    };
  }

  // 5. Map Tags
  const tags: CoursePresentation["tags"] = [];
  if (course.courseTags && Array.isArray(course.courseTags)) {
    for (const ct of course.courseTags) {
      if (ct.tag) {
        tags.push({
          id: ct.tag.id,
          name: ct.tag.name,
          slug: ct.tag.slug,
          color: ct.tag.color || null,
        });
      }
    }
  } else if (typeof course.tags === "string" && course.tags.trim()) {
    const rawTags = course.tags.split(",").map((t: string) => t.trim()).filter(Boolean);
    for (const tagStr of rawTags) {
      tags.push({
        id: tagStr.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        name: tagStr,
        slug: tagStr.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        color: null,
      });
    }
  }

  // 6. Aggregate Reviews / Rating
  let ratingAvg = 0.0;
  let reviewCount = 0;

  if (course.reviews && Array.isArray(course.reviews) && course.reviews.length > 0) {
    const published = course.reviews.filter((r: any) => r.status === "PUBLISHED");
    const validRatings = published.filter(
      (r: any) => typeof r.rating === "number" && Number.isInteger(r.rating) && r.rating >= 1 && r.rating <= 5
    );
    if (validRatings.length > 0) {
      const sum = validRatings.reduce((acc: number, r: any) => acc + r.rating, 0);
      ratingAvg = Number((sum / validRatings.length).toFixed(1));
      reviewCount = validRatings.length;
    }
  }

  // 7. Determine Primary Action Button
  let primaryActionLabel = "View Course";
  let primaryActionUrl = `/courses/${course.slug}`;
  let mappedAccessType: CoursePresentation["access"]["accessType"] = "NONE";

  if (resolvedAccess.hasAccess) {
    if (resolvedAccess.accessType === "ADMIN") {
      primaryActionLabel = "Access (Admin)";
      primaryActionUrl = `/courses/${course.slug}/learn`;
      mappedAccessType = "ADMIN";
    } else if (resolvedAccess.accessType === "TRIAL") {
      primaryActionLabel = "Continue Free Trial";
      primaryActionUrl = `/courses/${course.slug}/learn`;
      mappedAccessType = "TRIAL_ACTIVE";
    } else if (resolvedAccess.accessType === "MEMBERSHIP") {
      primaryActionLabel = "Continue Learning";
      primaryActionUrl = `/courses/${course.slug}/learn`;
      mappedAccessType = "ALLOWANCE_REDEEMED";
    } else if (resolvedAccess.accessType === "FREE_COURSE") {
      primaryActionLabel = "Start Learning";
      primaryActionUrl = `/courses/${course.slug}/learn`;
      mappedAccessType = "FREE";
    } else {
      primaryActionLabel = "Continue Learning";
      primaryActionUrl = `/courses/${course.slug}/learn`;
      mappedAccessType = "PURCHASED";
    }
  } else {
    if (resolvedAccess.isIncludedInMembership) {
      primaryActionLabel = "Included — [Start Course]";
      primaryActionUrl = `/courses/${course.slug}/start`;
      mappedAccessType = "MEMBERSHIP_INCLUDED";
    } else if (resolvedAccess.canEnrollFree) {
      primaryActionLabel = "Enroll Free";
      primaryActionUrl = `/courses/${course.slug}/start`;
      mappedAccessType = "FREE";
    } else if (resolvedAccess.canUseAllowance) {
      primaryActionLabel = `Unlock (${resolvedAccess.allowanceCost} Credit${resolvedAccess.allowanceCost > 1 ? "s" : ""})`;
      primaryActionUrl = `/courses/${course.slug}/claim`;
    } else if (resolvedAccess.canStartTrial) {
      primaryActionLabel = "Start Free Trial";
      primaryActionUrl = `/courses/${course.slug}/trial`;
    } else if (resolvedAccess.canPurchase) {
      primaryActionLabel = `Enroll — ${finalFormatted}`;
      primaryActionUrl = `/checkout?courseId=${course.id}`;
    }
  }

  return {
    id: course.id,
    title: course.title,
    slug: course.slug,
    description: course.description || null,
    thumbnailUrl: course.thumbnailUrl || null,
    category: categoryObj,
    tags,
    durationSeconds,
    lectureCount,
    instructorName: "Edclipse Instructor Team",

    pricing: {
      region: regionalPrice.region,
      currency: regionalPrice.effectiveCurrency as any,
      amountMinor: finalAmountMinor,
      formatted: finalFormatted,
      isFree: course.priceMinor === 0,
      isRegionalOverride: regionalPrice.isRegionalOverride,
      sale: saleInfo,
    },

    access: {
      hasEffectiveAccess: resolvedAccess.hasAccess,
      accessType: mappedAccessType,
      primaryActionLabel,
      primaryActionUrl,
      unlockOptions: resolvedAccess.unlockOptions,
      membershipOptions: resolvedAccess.membershipOptions,
      canonical: resolvedAccess.canonical,
    },

    rating: {
      average: ratingAvg,
      count: reviewCount,
    },
  };
}
