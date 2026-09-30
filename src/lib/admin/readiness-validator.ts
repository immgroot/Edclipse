import { prisma } from "@/lib/db";
import { resolveCourseAccess, ResolvedCourseAccess } from "@/lib/course-access-resolver";
import { resolveCoursePresentation, CoursePresentation } from "@/lib/presentation-resolver";
import { normalizePricingRegion } from "@/lib/payments/regional";
import { PricingRegion } from "@/lib/payments/types";

export type IssueSeverity = "BLOCKER" | "WARNING" | "INFO";

export interface ReadinessIssue {
  severity: IssueSeverity;
  code: string;
  field?: string;
  message: string;
  recommendation: string;
}

export interface CourseReadinessReport {
  courseId: string;
  courseTitle: string;
  isReadyForPublish: boolean;
  blockersCount: number;
  warningsCount: number;
  infosCount: number;
  issues: ReadinessIssue[];
}

export interface TierReadinessReport {
  tierId: string;
  tierName: string;
  isHealthy: boolean;
  issues: ReadinessIssue[];
}

export interface SimulationParams {
  courseId: string;
  pricingRegion?: string;
  userRole?: string;
  isEnrolled?: boolean;
  hasActiveMembership?: boolean;
  tierId?: string;
  allowanceRemaining?: number;
  trialStatus?: string;
  trialUsed?: boolean;
}

export interface SimulationResult {
  params: SimulationParams;
  resolvedAccess: ResolvedCourseAccess;
  presentation: CoursePresentation;
}

/**
 * Validates course readiness and detects configuration contradictions.
 */
export async function validateCourseReadiness(courseId: string): Promise<CourseReadinessReport> {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    include: {
      sections: {
        include: {
          lectures: true,
        },
      },
      accessRules: {
        include: {
          tier: true,
        },
      },
    },
  });

  if (!course) {
    return {
      courseId,
      courseTitle: "Not Found",
      isReadyForPublish: false,
      blockersCount: 1,
      warningsCount: 0,
      infosCount: 0,
      issues: [
        {
          severity: "BLOCKER",
          code: "COURSE_NOT_FOUND",
          message: "Course does not exist in the database.",
          recommendation: "Ensure a valid course ID is provided.",
        },
      ],
    };
  }

  const issues: ReadinessIssue[] = [];
  const now = new Date();

  // 1. Structure Checks
  const publishedSections = course.sections.filter((s) => s.status === "PUBLISHED");
  const totalLectures = course.sections.reduce((acc, s) => acc + s.lectures.length, 0);
  const publishedLectures = course.sections.reduce(
    (acc, s) => acc + s.lectures.filter((l) => l.status === "PUBLISHED").length,
    0
  );

  if (course.status === "PUBLISHED") {
    if (publishedSections.length === 0) {
      issues.push({
        severity: "BLOCKER",
        code: "NO_PUBLISHED_SECTIONS",
        field: "sections",
        message: "Course is PUBLISHED but has no published sections.",
        recommendation: "Publish at least one section before publishing the course.",
      });
    }

    if (publishedLectures === 0) {
      issues.push({
        severity: "BLOCKER",
        code: "NO_PUBLISHED_LECTURES",
        field: "lectures",
        message: "Course is PUBLISHED but has zero published lectures.",
        recommendation: "Publish at least one lecture so students can learn.",
      });
    }
  }

  // 2. Video Provider & Playback Integrity (Bunny Stream Exclusive)
  for (const section of course.sections) {
    for (const lecture of section.lectures) {
      if (lecture.status === "PUBLISHED") {
        if (!lecture.bunnyVideoId && !lecture.videoUrl) {
          issues.push({
            severity: "BLOCKER",
            code: "MISSING_VIDEO_SOURCE",
            field: `lecture_${lecture.id}`,
            message: `Lecture "${lecture.title}" is published but has no Bunny video ID or URL.`,
            recommendation: "Upload and attach a Bunny Stream video to this lecture.",
          });
        }
      }
    }
  }

  // 3. Promotional Sale Contradiction Checks
  if (course.saleStartsAt && course.saleEndsAt) {
    if (new Date(course.saleEndsAt) <= new Date(course.saleStartsAt)) {
      issues.push({
        severity: "BLOCKER",
        code: "SALE_DATE_INVALID",
        field: "saleEndsAt",
        message: "Promotional sale end date is earlier than or equal to start date.",
        recommendation: "Set a sale end date in the future after the start date.",
      });
    }
  }

  if (course.salePriceMinor !== null && course.salePriceMinor !== undefined) {
    if (course.salePriceMinor >= course.priceMinor && course.priceMinor > 0) {
      issues.push({
        severity: "BLOCKER",
        code: "SALE_PRICE_NOT_DISCOUNTED",
        field: "salePriceMinor",
        message: `USD sale price ($${(course.salePriceMinor / 100).toFixed(2)}) must be strictly lower than regular price ($${(course.priceMinor / 100).toFixed(2)}).`,
        recommendation: "Lower the sale price or remove it to avoid invalid pricing badges.",
      });
    }
  }

  if (course.salePricePKRMinor && course.pricePKRMinor) {
    if (course.salePricePKRMinor >= course.pricePKRMinor) {
      issues.push({
        severity: "BLOCKER",
        code: "PKR_SALE_PRICE_NOT_DISCOUNTED",
        field: "salePricePKRMinor",
        message: "Pakistan PKR sale price must be strictly lower than the regular PKR price.",
        recommendation: "Adjust the PKR sale price.",
      });
    }
  }

  if (course.salePriceINRMinor && course.priceINRMinor) {
    if (course.salePriceINRMinor >= course.priceINRMinor) {
      issues.push({
        severity: "BLOCKER",
        code: "INR_SALE_PRICE_NOT_DISCOUNTED",
        field: "salePriceINRMinor",
        message: "India INR sale price must be strictly lower than the regular INR price.",
        recommendation: "Adjust the INR sale price.",
      });
    }
  }

  // 4. Regional Pricing Checks
  if (course.priceMinor > 0) {
    if (course.pricePKRMinor === 0) {
      issues.push({
        severity: "WARNING",
        code: "REGIONAL_PKR_ZERO",
        field: "pricePKRMinor",
        message: "Pakistan price is set to 0 while Global price is paid. This will make the course free in Pakistan.",
        recommendation: "Specify an explicit PKR price or leave blank to fall back to USD.",
      });
    }
    if (course.priceINRMinor === 0) {
      issues.push({
        severity: "WARNING",
        code: "REGIONAL_INR_ZERO",
        field: "priceINRMinor",
        message: "India price is set to 0 while Global price is paid. This will make the course free in India.",
        recommendation: "Specify an explicit INR price or leave blank to fall back to USD.",
      });
    }
  }

  // 5. Membership Access Rules & Allowance Contradictions
  for (const rule of course.accessRules) {
    if (rule.isAllowanceEligible && rule.tier) {
      if (rule.tier.courseAllowance === 0 && rule.tier.accessMode !== "UNLIMITED_ALLOWANCE") {
        issues.push({
          severity: "WARNING",
          code: "ALLOWANCE_ON_ZERO_QUOTA_TIER",
          field: `rule_tier_${rule.tierId}`,
          message: `Course is marked allowance-eligible for "${rule.tier.name}", but that tier provides 0 monthly credits.`,
          recommendation: "Increase the tier's monthly allowance or set tier accessMode to UNLIMITED_ALLOWANCE.",
        });
      }
    }
  }

  // 6. Metadata Completeness
  if (!course.thumbnailUrl) {
    issues.push({
      severity: "WARNING",
      code: "MISSING_THUMBNAIL",
      field: "thumbnailUrl",
      message: "Course has no thumbnail image URL.",
      recommendation: "Upload a thumbnail image for better visual presentation.",
    });
  }

  if (!course.description || course.description.trim().length < 20) {
    issues.push({
      severity: "INFO",
      code: "SHORT_DESCRIPTION",
      field: "description",
      message: "Course description is very short or missing.",
      recommendation: "Add a detailed syllabus and outcomes description.",
    });
  }

  const blockersCount = issues.filter((i) => i.severity === "BLOCKER").length;
  const warningsCount = issues.filter((i) => i.severity === "WARNING").length;
  const infosCount = issues.filter((i) => i.severity === "INFO").length;

  return {
    courseId: course.id,
    courseTitle: course.title,
    isReadyForPublish: blockersCount === 0,
    blockersCount,
    warningsCount,
    infosCount,
    issues,
  };
}

/**
 * Validates membership tier readiness and consistency.
 */
export async function validateTierReadiness(tierId: string): Promise<TierReadinessReport> {
  const tier = await prisma.membershipTier.findUnique({
    where: { id: tierId },
    include: {
      courseAccessRules: true,
    },
  });

  if (!tier) {
    return {
      tierId,
      tierName: "Not Found",
      isHealthy: false,
      issues: [
        {
          severity: "BLOCKER",
          code: "TIER_NOT_FOUND",
          message: "Membership tier not found.",
          recommendation: "Verify tier ID.",
        },
      ],
    };
  }

  const issues: ReadinessIssue[] = [];

  if (tier.accessMode === "ALL_PUBLISHED_COURSES_INCLUDED" && tier.courseAllowance > 0) {
    issues.push({
      severity: "INFO",
      code: "REDUNDANT_ALLOWANCE_QUOTA",
      message: `Tier has accessMode "ALL_PUBLISHED_COURSES_INCLUDED" but also configures ${tier.courseAllowance} monthly credits. All courses are already unlocked directly.`,
      recommendation: "You may set courseAllowance to 0 for simplicity.",
    });
  }

  if (tier.priceMinor > 0) {
    if (tier.pricePKRMinor === 0) {
      issues.push({
        severity: "WARNING",
        code: "TIER_PKR_ZERO",
        message: "Pakistan price is 0 while USD price is paid. Subscriptions in PK will be free.",
        recommendation: "Set a PKR price or leave blank to fallback to USD.",
      });
    }
    if (tier.priceINRMinor === 0) {
      issues.push({
        severity: "WARNING",
        code: "TIER_INR_ZERO",
        message: "India price is 0 while USD price is paid. Subscriptions in IN will be free.",
        recommendation: "Set an INR price or leave blank to fallback to USD.",
      });
    }
  }

  return {
    tierId: tier.id,
    tierName: tier.name,
    isHealthy: issues.filter((i) => i.severity === "BLOCKER").length === 0,
    issues,
  };
}

/**
 * Access Simulator: Simulates the exact student access & presentation for arbitrary scenarios.
 */
export async function simulateCourseAccess(params: SimulationParams): Promise<SimulationResult> {
  const {
    courseId,
    pricingRegion = "GLOBAL",
    userRole = "STUDENT",
    isEnrolled = false,
    hasActiveMembership = false,
    tierId,
    allowanceRemaining = 2,
    trialStatus = "ELIGIBLE",
    trialUsed = false,
  } = params;

  const course = await prisma.course.findUnique({
    where: { id: courseId },
    include: {
      categoryRel: true,
      courseTags: { include: { tag: true } },
      sections: {
        include: {
          lectures: true,
        },
      },
      accessRules: {
        include: { tier: true },
      },
      reviews: true,
    },
  });

  if (!course) {
    throw new Error(`Course ${courseId} not found`);
  }

  const effectiveRegion = normalizePricingRegion(pricingRegion);

  // If user is logged in as simulated student
  const resolvedAccess = await resolveCourseAccess("simulated_user_placeholder", courseId, userRole);

  const presentation = await resolveCoursePresentation(course, {
    userId: "simulated_user_placeholder",
    userRole,
    pricingRegion: effectiveRegion,
  });

  return {
    params,
    resolvedAccess,
    presentation,
  };
}
