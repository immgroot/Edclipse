import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { prisma } from "./db";
import { SessionUser, UserRole, AccountStatus } from "./types";
import { resolveItemPriceForRegion } from "./payments/regional";

export const SESSION_COOKIE_NAME = "private_lms_session";
const JWT_SECRET = new TextEncoder().encode(
  process.env.SESSION_SECRET || "default-secret-change-in-production-vault-learn-key-32c"
);

/**
 * Hashes a plaintext password using bcrypt
 */
export async function hashPassword(password: string): Promise<string> {
  return await bcrypt.hash(password, 10);
}

/**
 * Verifies a plaintext password against a bcrypt hash
 */
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return await bcrypt.compare(password, hash);
}

/**
 * Creates and signs a secure JWT session token containing userId, role, sessionVersion, and sessionId
 */
export async function signSessionToken(payload: SessionUser): Promise<string> {
  return await new SignJWT({
    userId: payload.userId,
    email: payload.email,
    role: payload.role,
    name: payload.name,
    status: payload.status,
    sessionVersion: payload.sessionVersion || 1,
    sessionId: payload.sessionId || null,
    sessionToken: payload.sessionToken || null,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(JWT_SECRET);
}

/**
 * Verifies a JWT session token string
 */
export async function verifySessionToken(token: string): Promise<SessionUser | null> {
  try {
    const { payload } = await jwtVerify(token, JWT_SECRET);
    if (!payload.userId || !payload.role) return null;
    return {
      userId: payload.userId as string,
      email: (payload.email as string) || null,
      role: payload.role as UserRole,
      name: (payload.name as string) || null,
      status: (payload.status as AccountStatus) || "ACTIVE",
      sessionVersion: typeof payload.sessionVersion === "number" ? payload.sessionVersion : 1,
      sessionId: (payload.sessionId as string) || null,
      sessionToken: (payload.sessionToken as string) || null,
    };
  } catch {
    return null;
  }
}

/**
 * Sets the HTTP-only secure session cookie
 */
export async function setSessionCookie(user: SessionUser) {
  const token = await signSessionToken(user);
  const cookieStore = await cookies();

  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 30 * 24 * 60 * 60, // 30 days
  });
}

/**
 * Clears the session cookie
 */
export async function clearSessionCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

/**
 * Retrieves the current raw session user from cookies
 */
export async function getSession(): Promise<SessionUser | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!token) return null;
    return await verifySessionToken(token);
  } catch {
    return null;
  }
}

/**
 * Validates the session cookie against server sessions and database sessionVersion
 */
export async function requireAuthenticatedUser(): Promise<{
  user: any | null;
  error?: "UNAUTHENTICATED" | "SESSION_EXPIRED" | "SESSION_REVOKED" | "NOT_FOUND";
  revokeReason?: string | null;
  newSignInContext?: {
    browserFamily?: string | null;
    osFamily?: string | null;
    countryName?: string | null;
  } | null;
  session?: any;
}> {
  const session = await getSession();
  if (!session || !session.userId) {
    return { user: null, error: "UNAUTHENTICATED" };
  }

  // 1. Server-authoritative UserSession validation
  if (session.sessionId) {
    const { validateServerSession } = await import("./session");
    const val = await validateServerSession(session.sessionId, session.sessionToken);

    if (!val.valid) {
      if (val.error === "SESSION_REVOKED") {
        return {
          user: null,
          error: "SESSION_REVOKED",
          revokeReason: val.revokeReason,
          newSignInContext: val.newSignInContext,
          session: val.session,
        };
      }
      return { user: null, error: val.error === "SESSION_EXPIRED" ? "SESSION_EXPIRED" : "UNAUTHENTICATED" };
    }
  }

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
  });

  if (!user) {
    return { user: null, error: "NOT_FOUND" };
  }

  // 2. Global sessionVersion check (for administrative Force Logout & password change revocation)
  if (user.sessionVersion !== session.sessionVersion) {
    return { user: null, error: "SESSION_EXPIRED" };
  }

  return { user, session };
}

/**
 * Validates authenticated user AND verifies account status is ACTIVE (blocks PENDING, SUSPENDED, REJECTED)
 */
export async function requireActiveUser(): Promise<{
  user: any | null;
  error?:
    | "UNAUTHENTICATED"
    | "SESSION_EXPIRED"
    | "SESSION_REVOKED"
    | "ACCOUNT_PENDING"
    | "ACCOUNT_SUSPENDED"
    | "ACCOUNT_REJECTED"
    | "NOT_FOUND";
}> {
  const { user, error } = await requireAuthenticatedUser();
  if (error || !user) {
    return { user: null, error: error || "UNAUTHENTICATED" };
  }

  if (user.status === "PENDING") {
    return { user: null, error: "ACCOUNT_PENDING" };
  }

  if (user.status === "SUSPENDED") {
    return { user: null, error: "ACCOUNT_SUSPENDED" };
  }

  if (user.status === "REJECTED") {
    return { user: null, error: "ACCOUNT_REJECTED" };
  }

  return { user };
}

/**
 * Enforces platform staff role and active account status
 */
export async function requireAdmin(): Promise<{
  user: any | null;
  error?: string;
}> {
  const { user, error } = await requireActiveUser();
  if (error || !user) {
    return { user: null, error: error || "UNAUTHENTICATED" };
  }

  const { isPlatformStaffRole } = await import("./types");
  if (!isPlatformStaffRole(user.role)) {
    return { user: null, error: "FORBIDDEN" };
  }

  return { user };
}

/**
 * Enforces unique Super Admin role and active account status
 */
export async function requireSuperAdmin(): Promise<{
  user: any | null;
  error?: string;
}> {
  const { user, error } = await requireActiveUser();
  if (error || !user) {
    return { user: null, error: error || "UNAUTHENTICATED" };
  }

  if (user.role !== "SUPER_ADMIN" && user.role !== "ADMIN") {
    return { user: null, error: "FORBIDDEN_SUPER_ADMIN_REQUIRED" };
  }

  return { user };
}

/**
 * Evaluates whether a user's membership is active
 */
export function checkMembershipActive(user: {
  membershipType: string;
  membershipExpiresAt: Date | null;
  isUnlimitedFreeCourses?: boolean;
}): {
  isActive: boolean;
  isUnlimited: boolean;
  daysRemaining: number;
} {
  if (user.membershipType === "UNLIMITED" || Boolean(user.isUnlimitedFreeCourses)) {
    return { isActive: true, isUnlimited: true, daysRemaining: Infinity };
  }

  if (!user.membershipExpiresAt) {
    return { isActive: false, isUnlimited: false, daysRemaining: 0 };
  }

  const now = new Date();
  const diffMs = user.membershipExpiresAt.getTime() - now.getTime();
  const daysRemaining = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
  const isActive = diffMs > 0;

  return { isActive, isUnlimited: false, daysRemaining };
}

/**
 * Checks course entitlement for a given user
 */
export async function checkCourseEntitlement(
  userId: string,
  courseId: string,
  userRole?: string
): Promise<{
  hasAccess: boolean;
  reason?: "NOT_ENROLLED" | "EXPIRED" | "REVOKED" | "COURSE_NOT_FOUND";
  enrollment?: any;
}> {
  // Administrators and Platform Staff have universal preview access
  if (userRole === "ADMIN" || userRole === "SUPER_ADMIN" || userRole === "PLATFORM_ADMIN") {
    return { hasAccess: true };
  }

  const enrollment = await prisma.enrollment.findUnique({
    where: {
      userId_courseId: {
        userId,
        courseId,
      },
    },
  });

  if (!enrollment) {
    return { hasAccess: false, reason: "NOT_ENROLLED" };
  }

  if (enrollment.status !== "ACTIVE") {
    return { hasAccess: false, reason: "REVOKED", enrollment };
  }

  // If not unlimited, check expiration
  if (!enrollment.isUnlimited && enrollment.expiresAt) {
    if (new Date(enrollment.expiresAt) < new Date()) {
      return { hasAccess: false, reason: "EXPIRED", enrollment };
    }
  }

  // If this enrollment is tied to a subscription (consumesFreeSlot), ensure user's membership is still active
  if (enrollment.consumesFreeSlot) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { membershipType: true, membershipExpiresAt: true },
    });
    if (
      user &&
      user.membershipType !== "UNLIMITED" &&
      user.membershipExpiresAt &&
      new Date(user.membershipExpiresAt) < new Date()
    ) {
      return { hasAccess: false, reason: "EXPIRED", enrollment };
    }
  }

  return { hasAccess: true, enrollment };
}

/**
 * Centralized Course Entitlement Status Enum & Helper
 */
export type CourseEntitlementStatus =
  | "NONE"
  | "ACTIVE_TRIAL"
  | "ACTIVE_SUBSCRIPTION"
  | "ACTIVE_PAID"
  | "ACTIVE_COMPLIMENTARY"
  | "EXPIRED_ONLY";

export interface UserCourseEntitlementStatusResult {
  status: CourseEntitlementStatus;
  hasActiveAccess: boolean;
  enrollment: any | null;
  message?: string;
}

/**
 * Authoritative check for a user's entitlement state for a specific course.
 * Distinguishes NONE, ACTIVE_TRIAL, ACTIVE_SUBSCRIPTION, ACTIVE_PAID, ACTIVE_COMPLIMENTARY, and EXPIRED_ONLY.
 */
export async function getUserCourseEntitlementStatus(
  userId: string,
  courseId: string
): Promise<UserCourseEntitlementStatusResult> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      role: true,
      membershipType: true,
      membershipExpiresAt: true,
    },
  });

  if (!user) {
    return { status: "NONE", hasActiveAccess: false, enrollment: null, message: "User not found" };
  }

  // Staff admins have universal active access
  if (user.role === "ADMIN" || user.role === "SUPER_ADMIN" || user.role === "PLATFORM_ADMIN") {
    return {
      status: "ACTIVE_COMPLIMENTARY",
      hasActiveAccess: true,
      enrollment: null,
      message: "Administrator access",
    };
  }

  const enrollment = await prisma.enrollment.findUnique({
    where: {
      userId_courseId: {
        userId,
        courseId,
      },
    },
  });

  if (!enrollment) {
    return { status: "NONE", hasActiveAccess: false, enrollment: null };
  }

  const now = new Date();

  // If status is not ACTIVE (e.g. REVOKED or EXPIRED)
  if (enrollment.status !== "ACTIVE") {
    return {
      status: "EXPIRED_ONLY",
      hasActiveAccess: false,
      enrollment,
      message: "Previous access is no longer active",
    };
  }

  // Check enrollment expiration date if not unlimited
  const isExpiredByDate =
    !enrollment.isUnlimited && enrollment.expiresAt && new Date(enrollment.expiresAt) <= now;

  // One-Time Course Trial access
  if (enrollment.enrollmentType === "TRIAL") {
    if (isExpiredByDate) {
      return {
        status: "EXPIRED_ONLY",
        hasActiveAccess: false,
        enrollment,
        message: "Course trial period has expired.",
      };
    }

    return {
      status: "ACTIVE_TRIAL",
      hasActiveAccess: true,
      enrollment,
      message: "Student has active trial access to this course.",
    };
  }

  // Subscription-tied course access
  if (
    enrollment.consumesFreeSlot ||
    enrollment.enrollmentType === "FREE_ALLOWANCE" ||
    enrollment.enrollmentType === "MEMBERSHIP_ALL_ACCESS"
  ) {
    const isMembershipExpired =
      user.membershipType !== "UNLIMITED" &&
      user.membershipExpiresAt &&
      new Date(user.membershipExpiresAt) <= now;

    if (isExpiredByDate || isMembershipExpired) {
      return {
        status: "EXPIRED_ONLY",
        hasActiveAccess: false,
        enrollment,
        message: "Subscription course access expired",
      };
    }

    return {
      status: "ACTIVE_SUBSCRIPTION",
      hasActiveAccess: true,
      enrollment,
      message: "Student already has active access to this course through their subscription.",
    };
  }

  // Paid course access
  if (enrollment.enrollmentType === "PAID") {
    if (isExpiredByDate) {
      return {
        status: "EXPIRED_ONLY",
        hasActiveAccess: false,
        enrollment,
        message: "Paid course access expired",
      };
    }

    return {
      status: "ACTIVE_PAID",
      hasActiveAccess: true,
      enrollment,
      message: "Student already has active paid access to this course.",
    };
  }

  // Complimentary / Admin grant access
  if (enrollment.enrollmentType === "ADMIN_GRANT") {
    if (isExpiredByDate) {
      return {
        status: "EXPIRED_ONLY",
        hasActiveAccess: false,
        enrollment,
        message: "Complimentary course access expired",
      };
    }

    return {
      status: "ACTIVE_COMPLIMENTARY",
      hasActiveAccess: true,
      enrollment,
      message: "Student already has active complimentary access to this course.",
    };
  }

  // Fallback for other active enrollments
  if (isExpiredByDate) {
    return {
      status: "EXPIRED_ONLY",
      hasActiveAccess: false,
      enrollment,
      message: "Course access expired",
    };
  }

  return {
    status: "ACTIVE_PAID",
    hasActiveAccess: true,
    enrollment,
    message: "Active course access",
  };
}

/**
 * Checks entitlement for a specific lecture by looking up its course
 */
export async function checkLectureEntitlement(
  userId: string,
  lectureId: string,
  userRole?: string
): Promise<{
  hasAccess: boolean;
  reason?: string;
  lecture?: any;
}> {
  if (userRole === "ADMIN" || userRole === "SUPER_ADMIN" || userRole === "PLATFORM_ADMIN") {
    return { hasAccess: true };
  }

  const lecture = await prisma.lecture.findUnique({
    where: { id: lectureId },
    include: {
      section: {
        select: { courseId: true, status: true },
      },
    },
  });

  if (!lecture) {
    return { hasAccess: false, reason: "LECTURE_NOT_FOUND" };
  }

  const result = await checkCourseEntitlement(userId, lecture.section.courseId, userRole);
  return { ...result, lecture };
}

/**
 * Checks entitlement for an attachment by looking up its lecture and course
 */
export async function checkAttachmentEntitlement(
  userId: string,
  attachmentId: string,
  userRole?: string
): Promise<{
  hasAccess: boolean;
  reason?: string;
  attachment?: any;
}> {
  if (userRole === "ADMIN" || userRole === "SUPER_ADMIN" || userRole === "PLATFORM_ADMIN") {
    return { hasAccess: true };
  }

  const attachment = await prisma.attachment.findUnique({
    where: { id: attachmentId },
    include: {
      lecture: {
        include: {
          section: {
            select: { courseId: true },
          },
        },
      },
    },
  });

  if (!attachment) {
    return { hasAccess: false, reason: "ATTACHMENT_NOT_FOUND" };
  }

  const result = await checkCourseEntitlement(
    userId,
    attachment.lecture.section.courseId,
    userRole
  );
  return { ...result, attachment };
}

/**
 * Records an entry in the administrative audit log
 */
export async function createAuditLog(params: {
  action: string;
  userId?: string | null;
  adminId?: string | null;
  courseId?: string | null;
  metadata?: any;
}) {
  try {
    await prisma.auditLog.create({
      data: {
        action: params.action,
        userId: params.userId || null,
        adminId: params.adminId || null,
        courseId: params.courseId || null,
        metadata: params.metadata ? JSON.stringify(params.metadata) : null,
      },
    });
  } catch (err) {
    console.error("Failed to write audit log:", err);
  }
}

export const authorizeCourseAccess = checkCourseEntitlement;
export const authorizeLessonAccess = checkLectureEntitlement;

export interface UserCourseEntitlement {
  id: string;
  courseId: string;
  title: string;
  courseTitle: string;
  slug: string;
  courseSlug: string;
  description: string | null;
  courseDescription: string | null;
  thumbnailUrl: string | null;
  category: string | null;
  tags: string | null;
  courseTags?: Array<{ id: string; name: string; slug: string; color?: string | null }>;
  sortOrder: number;
  priceMinor: number;
  currency: string;
  formattedPrice?: string;
  isRegionalOverride?: boolean;
  pricingRegion?: string;
  accessDurationDays: number;
  sectionsCount: number;
  isEnrolled: boolean;
  hasAccess: boolean;
  accessStatus: "ACTIVE" | "EXPIRED" | "REVOKED" | "NOT_ENROLLED";
  enrollmentType: "FREE_ALLOWANCE" | "PAID" | "ADMIN_GRANT" | "MEMBERSHIP_ALL_ACCESS" | "TRIAL" | "NONE";
  grantedAt: Date | string | null;
  expiresAt: Date | string | null;
  isUnlimited: boolean;
  consumesFreeSlot: boolean;
  entitlement: {
    enrollmentType: string;
    expiresAt: string | null;
    isUnlimited: boolean;
    status: string;
    consumesFreeSlot: boolean;
  } | null;
  totalLectures: number;
  publishedLectures: number;
  completedLectures: number;
  progressPercentage: number;
  totalDuration: number;
  lastWatchedAt: Date | string | null;
  lastWatchedLecture?: {
    id: string;
    title: string;
    sectionTitle: string;
    currentPosition: number;
    duration: number;
  } | null;
}

/**
 * Authoritative course entitlement and progress calculator for a single user
 */
export async function getUserCourseEntitlements(
  userId: string,
  options?: { includeAllCoursesForAdmin?: boolean }
): Promise<UserCourseEntitlement[]> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      role: true,
      status: true,
      membershipType: true,
      membershipExpiresAt: true,
      pricingRegion: true,
    },
  });

  if (!user) return [];

  const isAdmin = user.role === "ADMIN" || user.role === "SUPER_ADMIN" || user.role === "PLATFORM_ADMIN";
  const courseFilter = isAdmin && options?.includeAllCoursesForAdmin
    ? {}
    : { status: { equals: "PUBLISHED", mode: "insensitive" as const } };

  const courses = await prisma.course.findMany({
    where: courseFilter,
    orderBy: { sortOrder: "asc" },
    include: {
      courseTags: {
        include: { tag: true },
      },
      sections: {
        where: { status: { equals: "PUBLISHED", mode: "insensitive" as const } },
        orderBy: { sortOrder: "asc" },
        include: {
          lectures: {
            where: { status: { equals: "PUBLISHED", mode: "insensitive" as const } },
            orderBy: { sortOrder: "asc" },
          },
        },
      },
    },
  });

  const [userEnrollments, userProgress] = await Promise.all([
    prisma.enrollment.findMany({
      where: { userId },
    }),
    prisma.progress.findMany({
      where: { userId },
      include: {
        lecture: {
          select: {
            id: true,
            title: true,
            duration: true,
            section: {
              select: {
                id: true,
                title: true,
                courseId: true,
              },
            },
          },
        },
      },
      orderBy: { lastWatchedAt: "desc" },
    }),
  ]);

  const progressMap = new Map<string, (typeof userProgress)[0]>();
  for (const p of userProgress) {
    progressMap.set(p.lectureId, p);
  }

  const enrollmentMap = new Map<string, (typeof userEnrollments)[0]>();
  for (const e of userEnrollments) {
    enrollmentMap.set(e.courseId, e);
  }

  const now = new Date();

  return courses.map((course) => {
    let totalDuration = 0;
    let totalLectures = 0;
    let completedLectures = 0;
    const allCourseLectures: { id: string; title: string; sectionTitle: string; duration: number }[] = [];

    for (const section of course.sections) {
      for (const lecture of section.lectures) {
        totalLectures++;
        totalDuration += lecture.duration || 0;
        allCourseLectures.push({
          id: lecture.id,
          title: lecture.title,
          sectionTitle: section.title,
          duration: lecture.duration || 0,
        });

        const p = progressMap.get(lecture.id);
        if (p && p.completed) {
          completedLectures++;
        }
      }
    }

    const progressPercentage =
      totalLectures > 0 ? Math.round((completedLectures / totalLectures) * 100) : 0;

    const lastWatchedInCourse = userProgress.find(
      (p) => p.lecture.section.courseId === course.id
    );

    let lastWatchedLecture: UserCourseEntitlement["lastWatchedLecture"] = null;
    let lastWatchedAt: Date | null = null;

    if (lastWatchedInCourse) {
      lastWatchedAt = lastWatchedInCourse.lastWatchedAt;
      lastWatchedLecture = {
        id: lastWatchedInCourse.lecture.id,
        title: lastWatchedInCourse.lecture.title,
        sectionTitle: lastWatchedInCourse.lecture.section.title,
        currentPosition: lastWatchedInCourse.currentPosition,
        duration: lastWatchedInCourse.duration || lastWatchedInCourse.lecture.duration,
      };
    } else if (allCourseLectures.length > 0) {
      const first = allCourseLectures[0];
      lastWatchedLecture = {
        id: first.id,
        title: first.title,
        sectionTitle: first.sectionTitle,
        currentPosition: 0,
        duration: first.duration,
      };
    }

    const enrollment = enrollmentMap.get(course.id);
    let hasAccess = false;
    let accessStatus: "ACTIVE" | "EXPIRED" | "REVOKED" | "NOT_ENROLLED" = "NOT_ENROLLED";
    let enrollmentType: UserCourseEntitlement["enrollmentType"] = "NONE";
    let grantedAt: Date | null = null;
    let expiresAt: Date | null = null;
    let isUnlimited = false;
    let consumesFreeSlot = false;

    if (isAdmin) {
      hasAccess = true;
      accessStatus = "ACTIVE";
      enrollmentType = "ADMIN_GRANT";
      isUnlimited = true;
    } else if (enrollment) {
      grantedAt = enrollment.grantedAt;
      expiresAt = enrollment.expiresAt;
      isUnlimited = enrollment.isUnlimited;
      consumesFreeSlot = enrollment.consumesFreeSlot;
      enrollmentType = enrollment.enrollmentType as UserCourseEntitlement["enrollmentType"];

      if (enrollment.status !== "ACTIVE") {
        hasAccess = false;
        accessStatus = "REVOKED";
      } else if (!enrollment.isUnlimited && enrollment.expiresAt && new Date(enrollment.expiresAt) <= now) {
        hasAccess = false;
        accessStatus = "EXPIRED";
      } else if (
        enrollment.consumesFreeSlot &&
        user.membershipType !== "UNLIMITED" &&
        user.membershipExpiresAt &&
        new Date(user.membershipExpiresAt) <= now
      ) {
        hasAccess = false;
        accessStatus = "EXPIRED";
      } else {
        hasAccess = true;
        accessStatus = "ACTIVE";
      }
    }

    const entitlement = enrollment
      ? {
          enrollmentType: enrollment.enrollmentType,
          expiresAt: enrollment.expiresAt ? enrollment.expiresAt.toISOString() : null,
          isUnlimited: enrollment.isUnlimited,
          status: enrollment.status,
          consumesFreeSlot: enrollment.consumesFreeSlot,
        }
      : null;

    const priceResolution = resolveItemPriceForRegion({
      pricingRegion: user.pricingRegion,
      basePriceMinor: course.priceMinor,
      baseCurrency: course.currency,
      pricePKRMinor: (course as any).pricePKRMinor,
      priceINRMinor: (course as any).priceINRMinor,
    });

    return {
      id: course.id,
      courseId: course.id,
      title: course.title,
      courseTitle: course.title,
      slug: course.slug,
      courseSlug: course.slug,
      description: course.description,
      courseDescription: course.description,
      thumbnailUrl: course.thumbnailUrl,
      category: course.category,
      tags: course.tags,
      courseTags: (course as any).courseTags?.map((ct: any) => ({
        id: ct.tag.id,
        name: ct.tag.name,
        slug: ct.tag.slug,
        color: ct.tag.color,
      })) || [],
      sortOrder: course.sortOrder,
      priceMinor: priceResolution.effectivePriceMinor,
      currency: priceResolution.effectiveCurrency,
      formattedPrice: priceResolution.formattedPrice,
      isRegionalOverride: priceResolution.isRegionalOverride,
      pricingRegion: priceResolution.region,
      accessDurationDays: course.accessDurationDays,
      sectionsCount: course.sections.length,
      isEnrolled: hasAccess,
      hasAccess,
      accessStatus,
      enrollmentType,
      grantedAt,
      expiresAt,
      isUnlimited,
      consumesFreeSlot,
      entitlement,
      totalLectures,
      publishedLectures: totalLectures,
      completedLectures,
      progressPercentage,
      totalDuration,
      lastWatchedAt,
      lastWatchedLecture,
    };
  });
}

/**
 * Single Authoritative Source of Truth for a student's active subscription,
 * total course allowance, used allowance, and remaining allowance.
 */
export async function getUserSubscriptionAndAllowance(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      status: true,
      membershipType: true,
      membershipStartedAt: true,
      membershipExpiresAt: true,
      freeCourseAllowance: true,
      isUnlimitedFreeCourses: true,
      loyaltyPoints: true,
      referralCode: true,
      referredByCode: true,
      walletBalanceMinor: true,
      trialUsed: true,
      trialCourseId: true,
      trialStartedAt: true,
      trialExpiresAt: true,
      mfaEnabled: true,
      devicePolicy: true,
      subscriptionPeriods: {
        where: { status: "ACTIVE" },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
  });

  if (!user) return null;

  const now = new Date();
  const activeSubscription = user.subscriptionPeriods[0] || null;

  // 1. Authoritative Unlimited Access (Lifetime)
  const isUnlimited = user.membershipType === "UNLIMITED" || Boolean(user.isUnlimitedFreeCourses);

  // 2. Authoritative Subscription Period Record
  const isSubPeriodActive = Boolean(
    activeSubscription && new Date(activeSubscription.expiresAt) > now
  );

  // 3. Authoritative User Table Expiration Date (Admin overrides / Direct grants)
  const isUserDateActive = Boolean(
    user.membershipExpiresAt && new Date(user.membershipExpiresAt) > now
  );

  // Canonical resolution: active if unlimited, has active subscription period, or has valid future date
  const isMembershipActive = isUnlimited || isSubPeriodActive || isUserDateActive;

  // Authoritative Expiration Date
  const effectiveExpiresAt = isUnlimited
    ? null
    : isSubPeriodActive && activeSubscription
    ? activeSubscription.expiresAt
    : user.membershipExpiresAt || null;

  const daysRemaining = isUnlimited
    ? Infinity
    : effectiveExpiresAt
    ? Math.max(0, Math.ceil((new Date(effectiveExpiresAt).getTime() - now.getTime()) / (1000 * 60 * 60 * 24)))
    : 0;

  // Authoritative Allowance
  let totalAllowance = 0;
  let activeSubId: string | null = null;
  let offerNameSnapshot: string | null = null;

  if (isUnlimited) {
    totalAllowance = 999;
    offerNameSnapshot = "Lifetime Unlimited Access";
  } else if (isSubPeriodActive && activeSubscription) {
    totalAllowance = activeSubscription.totalAllowanceSnapshot;
    activeSubId = activeSubscription.id;
    offerNameSnapshot = activeSubscription.offerNameSnapshot || (activeSubscription as any).tierNameSnapshot || "Membership Plan";
  } else if (isMembershipActive) {
    totalAllowance = user.freeCourseAllowance || 3;
    offerNameSnapshot = "Administrative Membership Grant";
  }

  // Count active enrollments that consume free slots
  const usedEnrollments = await prisma.enrollment.findMany({
    where: {
      userId: user.id,
      status: "ACTIVE",
      consumesFreeSlot: true,
      OR: [
        ...(activeSubId ? [{ subscriptionPeriodId: activeSubId }] : []),
        { subscriptionPeriodId: null },
      ],
    },
    select: {
      id: true,
      courseId: true,
      subscriptionPeriodId: true,
      expiresAt: true,
    },
  });

  // Filter out any enrollments whose expiration date has already passed
  const activeUsedCount = usedEnrollments.filter(
    (e) => !e.expiresAt || new Date(e.expiresAt) > now
  ).length;

  const remainingAllowance = !isMembershipActive
    ? 0
    : isUnlimited
    ? Infinity
    : Math.max(0, totalAllowance - activeUsedCount);

  const effectiveType = isUnlimited
    ? "UNLIMITED"
    : isMembershipActive
    ? (user.membershipType && user.membershipType !== "NONE" ? user.membershipType : "STANDARD")
    : "NONE";

  const membership = {
    isActive: isMembershipActive,
    type: effectiveType,
    isUnlimited,
    expiresAt: effectiveExpiresAt,
    daysRemaining,
  };

  return {
    user: {
      ...user,
      membershipType: effectiveType,
      freeCourseAllowance: remainingAllowance === Infinity ? 999 : remainingAllowance,
    },
    activeSubscription: isSubPeriodActive ? activeSubscription : null,
    membership,
    allowance: {
      total: isMembershipActive ? totalAllowance : 0,
      used: activeUsedCount,
      remaining: remainingAllowance === Infinity ? 999 : remainingAllowance,
      isUnlimited,
      offerName: offerNameSnapshot,
    },
  };
}

