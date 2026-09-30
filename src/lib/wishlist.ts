import { prisma } from "@/lib/db";
import { isFeatureAvailable } from "@/lib/features/service";
import { resolveCoursePresentation, CoursePresentation, UserContext } from "@/lib/presentation-resolver";

export interface WishlistItemResult {
  id: string;
  courseId: string;
  addedAt: Date;
  course: CoursePresentation;
}

/**
 * Checks if the course wishlist feature is globally available.
 */
export async function isWishlistEnabled(userId?: string): Promise<boolean> {
  return await isFeatureAvailable("feature.wishlist", userId);
}

/**
 * Returns all wishlist items for a given user, resolved with full CoursePresentation.
 */
export async function getUserWishlist(
  userId: string,
  userContext: UserContext = {}
): Promise<WishlistItemResult[]> {
  const allowed = await isWishlistEnabled(userId);
  if (!allowed) {
    return [];
  }

  const items = await prisma.courseWishlist.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    include: {
      course: {
        include: {
          categoryRel: true,
          courseTags: {
            include: { tag: true },
          },
          sections: {
            where: { status: "PUBLISHED" },
            include: {
              lectures: {
                where: { status: "PUBLISHED" },
              },
            },
          },
          reviews: {
            where: { status: "PUBLISHED" },
          },
        },
      },
    },
  });

  const resolved: WishlistItemResult[] = [];
  for (const item of items) {
    if (!item.course || item.course.status !== "PUBLISHED") continue;
    const presentation = await resolveCoursePresentation(item.course, {
      userId,
      userRole: userContext.userRole,
      pricingRegion: userContext.pricingRegion,
    });
    resolved.push({
      id: item.id,
      courseId: item.courseId,
      addedAt: item.createdAt,
      course: presentation,
    });
  }

  return resolved;
}

/**
 * Checks if a specific course is currently in the user's wishlist.
 */
export async function isCourseInWishlist(userId: string, courseId: string): Promise<boolean> {
  const count = await prisma.courseWishlist.count({
    where: {
      userId,
      courseId,
    },
  });
  return count > 0;
}

/**
 * Adds a course to the user's wishlist.
 */
export async function addToWishlist(userId: string, courseId: string): Promise<{ success: boolean; message: string }> {
  const allowed = await isWishlistEnabled(userId);
  if (!allowed) {
    return { success: false, message: "Wishlist feature is currently disabled." };
  }

  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: { id: true, status: true },
  });

  if (!course || course.status === "ARCHIVED") {
    return { success: false, message: "Course not found or unavailable." };
  }

  await prisma.courseWishlist.upsert({
    where: {
      userId_courseId: {
        userId,
        courseId,
      },
    },
    update: {},
    create: {
      userId,
      courseId,
    },
  });

  return { success: true, message: "Course added to your wishlist." };
}

/**
 * Removes a course from the user's wishlist.
 */
export async function removeFromWishlist(userId: string, courseId: string): Promise<{ success: boolean; message: string }> {
  await prisma.courseWishlist.deleteMany({
    where: {
      userId,
      courseId,
    },
  });

  return { success: true, message: "Course removed from your wishlist." };
}

/**
 * Toggles a course in the user's wishlist.
 */
export async function toggleWishlist(
  userId: string,
  courseId: string
): Promise<{ inWishlist: boolean; message: string }> {
  const exists = await isCourseInWishlist(userId, courseId);
  if (exists) {
    await removeFromWishlist(userId, courseId);
    return { inWishlist: false, message: "Removed from wishlist" };
  } else {
    const res = await addToWishlist(userId, courseId);
    if (!res.success) {
      throw new Error(res.message);
    }
    return { inWishlist: true, message: "Added to wishlist" };
  }
}
