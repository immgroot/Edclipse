import { prisma } from "@/lib/db";
import { isPlatformStaffRole } from "@/lib/types";

export interface CreateReviewParams {
  courseId: string;
  userId: string;
  rating: number; // 1 to 5
  title?: string | null;
  content: string;
}

export interface ReviewResult {
  success: boolean;
  message: string;
  review?: any;
}

/**
 * Creates or updates a student review for a course.
 * Authoritatively determines verification classification:
 * - VERIFIED_PURCHASE: User purchased via paid checkout or direct wallet purchase.
 * - VERIFIED_LEARNER: User has an active truthful enrollment (membership allowance, tier-included, or free).
 *   [DECISION REQUIRED: Future completion/watch-time thresholds subject to business policy approval]
 * - UNVERIFIED: No active enrollment found.
 */
export async function submitCourseReview(
  params: CreateReviewParams
): Promise<ReviewResult> {
  const { courseId, userId, rating, title, content } = params;

  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return { success: false, message: "Rating must be an integer between 1 and 5." };
  }

  if (!content || content.trim().length < 10) {
    return { success: false, message: "Review content must be at least 10 characters." };
  }

  // 1. Verify User and Course exist
  const [course, user] = await Promise.all([
    prisma.course.findUnique({ where: { id: courseId }, select: { id: true } }),
    prisma.user.findUnique({ where: { id: userId }, select: { id: true, status: true } }),
  ]);

  if (!course) return { success: false, message: "Course not found." };
  if (!user || user.status !== "ACTIVE") {
    return { success: false, message: "Active user account required to post reviews." };
  }

  // 2. Determine Verification Classification
  // - VERIFIED_PURCHASE: Legitimate individual course purchase / paid enrollment.
  // - VERIFIED_LEARNER: Truthful active course enrollment (membership allowance, tier-included, or free enrolled).
  //   [DECISION REQUIRED: Product policy decision required if business wishes to enforce a specific completion threshold or minimum watch time for VERIFIED_LEARNER]
  // - UNVERIFIED: No active enrollment found.
  let verificationType: "VERIFIED_PURCHASE" | "VERIFIED_LEARNER" | "UNVERIFIED" = "UNVERIFIED";

  const activeEnrollment = await prisma.enrollment.findFirst({
    where: {
      userId,
      courseId,
      status: "ACTIVE",
    },
  });

  if (activeEnrollment) {
    const isPaid =
      activeEnrollment.enrollmentType === "PAID" ||
      activeEnrollment.enrollmentType === "ADMIN_PAID" ||
      activeEnrollment.paymentId !== null;

    if (isPaid) {
      verificationType = "VERIFIED_PURCHASE";
    } else {
      verificationType = "VERIFIED_LEARNER";
    }
  }

  // 3. Upsert CourseReview (1 review per student per course)
  const review = await prisma.courseReview.upsert({
    where: {
      courseId_userId: {
        courseId,
        userId,
      },
    },
    update: {
      rating,
      title: title?.trim() || null,
      content: content.trim(),
      verificationType,
      status: "PUBLISHED",
    },
    create: {
      courseId,
      userId,
      rating,
      title: title?.trim() || null,
      content: content.trim(),
      verificationType,
      status: "PUBLISHED",
    },
  });

  return {
    success: true,
    message: "Thank you! Your verified review has been published.",
    review,
  };
}

/**
 * Fetches published reviews for a course with author metadata.
 */
export async function getCourseReviews(courseId: string) {
  return prisma.courseReview.findMany({
    where: {
      courseId,
      status: "PUBLISHED",
    },
    include: {
      user: {
        select: {
          id: true,
          name: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
}
