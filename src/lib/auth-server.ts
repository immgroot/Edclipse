import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { prisma } from "./db";
import { SessionUser, UserRole, AccountStatus, isSuperAdmin } from "./types";
import { resolveItemPriceForRegion } from "./payments/regional";
import { resolveCourseAccess } from "./course-access-resolver";
import { getJwtSecret } from "./auth-secrets";

export const SESSION_COOKIE_NAME = "private_lms_session";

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
    mfaVerified: Boolean(payload.mfaVerified),
    authTime: payload.authTime || Math.floor(Date.now() / 1000),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(getJwtSecret());
}

/**
 * Verifies a JWT session token string
 */
export async function verifySessionToken(token: string): Promise<SessionUser | null> {
  const secret = getJwtSecret();
  try {
    const { payload } = await jwtVerify(token, secret);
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
      mfaVerified: Boolean(payload.mfaVerified),
      authTime: typeof payload.authTime === "number" ? payload.authTime : undefined,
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
  let preloadedUser: any = null;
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

    if (
      val.session?.user &&
      val.session.user.id === session.userId &&
      val.session.user.email !== undefined
    ) {
      preloadedUser = val.session.user;
    }
  }

  const user =
    preloadedUser ??
    (await prisma.user.findUnique({
      where: { id: session.userId },
    }));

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
    | "ACCOUNT_UNVERIFIED"
    | "ACCOUNT_PENDING"
    | "ACCOUNT_SUSPENDED"
    | "ACCOUNT_REJECTED"
    | "NOT_FOUND";
}> {
  const { user, error } = await requireAuthenticatedUser();
  if (error || !user) {
    return { user: null, error: error || "UNAUTHENTICATED" };
  }

  if (user.status === "UNVERIFIED") {
    return { user: null, error: "ACCOUNT_UNVERIFIED" };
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

  if (user.status !== "ACTIVE") {
    return { user: null, error: "ACCOUNT_PENDING" };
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

  if (!isSuperAdmin(user.role)) {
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
  userRole?: string,
  preloadedUser?: any
): Promise<{
  hasAccess: boolean;
  reason?: "NOT_ENROLLED" | "EXPIRED" | "REVOKED" | "COURSE_NOT_FOUND";
  enrollment?: any;
}> {
  // Administrators and Platform Staff have universal preview access
  if (userRole === "ADMIN" || userRole === "SUPER_ADMIN" || userRole === "PLATFORM_ADMIN") {
    return { hasAccess: true };
  }

  // Fast path: check direct active Enrollment via indexed unique constraint (userId_courseId)
  const now = new Date();
  const enrollment = await prisma.enrollment.findUnique({
    where: {
      userId_courseId: {
        userId,
        courseId,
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
  });

  const isDirectMembershipInclusion =
    enrollment?.enrollmentType === "MEMBERSHIP_ALL_ACCESS" ||
    enrollment?.enrollmentType === "MEMBERSHIP_DIRECT" ||
    enrollment?.enrollmentType === "MEMBERSHIP_INCLUDED";

  if (
    enrollment &&
    enrollment.status === "ACTIVE" &&
    !isDirectMembershipInclusion &&
    !enrollment.isTrialEnrollment
  ) {
    const hasExplicitFutureExpiry = Boolean(
      enrollment.expiresAt && new Date(enrollment.expiresAt) > now
    );
    const isPermanentGrant =
      enrollment.isUnlimited ||
      enrollment.enrollmentType === "FREE_COURSE" ||
      enrollment.enrollmentType === "FREE" ||
      enrollment.enrollmentType === "ADMIN_COMPLIMENTARY" ||
      enrollment.enrollmentType === "ADMIN_FREE";

    if (hasExplicitFutureExpiry || isPermanentGrant) {
      return { hasAccess: true, enrollment };
    }
  }

  // Canonical server-authoritative evaluation for trials, memberships, and complex expiry rules
  const access = await resolveCourseAccess(userId, courseId, userRole, undefined, {
    enrollment,
    ...(preloadedUser ? { userRecord: preloadedUser } : {}),
  });

  if (access.hasAccess) {
    return { hasAccess: true, enrollment: enrollment || access.enrollment || access.canonical?.access };
  }

  let reason: "NOT_ENROLLED" | "EXPIRED" | "REVOKED" | "COURSE_NOT_FOUND" = "NOT_ENROLLED";
  if (access.enrollmentStatus === "REVOKED" || access.canonical?.access?.status === "REVOKED") reason = "REVOKED";
  else if (access.isExpired || access.canonical?.access?.status === "EXPIRED") reason = "EXPIRED";

  return { hasAccess: false, reason };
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

  // Canonical evaluation
  const access = await resolveCourseAccess(userId, courseId, user.role);

  const enrollment = await prisma.enrollment.findUnique({
    where: {
      userId_courseId: {
        userId,
        courseId,
      },
    },
  });

  if (access.hasAccess) {
    let status: CourseEntitlementStatus = "ACTIVE_PAID";
    if (access.accessSource === "TRIAL") {
      status = "ACTIVE_TRIAL";
    } else if (
      access.accessSource === "MEMBERSHIP_ALLOWANCE" ||
      access.accessSource === "MEMBERSHIP_DIRECT" ||
      access.accessSource === "MEMBERSHIP_ALL_ACCESS"
    ) {
      status = "ACTIVE_SUBSCRIPTION";
    } else if (access.accessSource === "ADMIN_COMPLIMENTARY") {
      status = "ACTIVE_COMPLIMENTARY";
    }

    return {
      status,
      hasActiveAccess: true,
      enrollment: enrollment || (access.canonical?.access as any),
      message: access.reason || "Active course access",
    };
  }

  if (access.isExpired) {
    return {
      status: "EXPIRED_ONLY",
      hasActiveAccess: false,
      enrollment,
      message: access.reason || "Course access expired",
    };
  }

  return {
    status: "NONE",
    hasActiveAccess: false,
    enrollment,
    message: access.reason || "No active enrollment found",
  };
}

/**
 * Checks entitlement for a specific lecture by looking up its course
 */
export async function checkLectureEntitlement(
  userId: string,
  lectureId: string,
  userRole?: string,
  preloadedUser?: any
): Promise<{
  hasAccess: boolean;
  reason?: string;
  lecture?: any;
  enrollment?: any;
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

  const result = await checkCourseEntitlement(userId, lecture.section.courseId, userRole, preloadedUser);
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
 * Authorizes student or staff access to a Course Workspace Asset.
 * Enforces course publication, active enrollment, standby quarantine, and download permissions.
 */
export async function checkAssetEntitlement(
  userId: string,
  assetId: string,
  userRole?: string
): Promise<{
  hasAccess: boolean;
  reason?: string;
  asset?: any;
  lectureAssociation?: any;
  courseAssociation?: any;
}> {
  // Administrators, Platform Staff, and Founder have universal staff preview access
  if (
    userRole === "ADMIN" ||
    userRole === "SUPER_ADMIN" ||
    userRole === "PLATFORM_ADMIN" ||
    userRole === "FOUNDER"
  ) {
    const asset = await prisma.asset.findUnique({
      where: { id: assetId },
    });
    if (!asset || asset.isDeleted) {
      return { hasAccess: false, reason: "ASSET_NOT_FOUND" };
    }
    return { hasAccess: true, asset };
  }

  // Fetch asset and all its lecture / course associations
  const asset = await prisma.asset.findUnique({
    where: { id: assetId },
    include: {
      lectureAssociations: {
        include: {
          lecture: {
            include: {
              section: {
                include: {
                  course: true,
                },
              },
            },
          },
        },
      },
      courseAssociations: {
        include: {
          course: true,
        },
      },
    },
  });

  if (!asset || asset.isDeleted) {
    return { hasAccess: false, reason: "ASSET_NOT_FOUND" };
  }

  // Quarantined local standby resources cannot be downloaded by students
  if (
    asset.status === "STANDBY" ||
    asset.providerRef.startsWith("local://standby/")
  ) {
    return { hasAccess: false, reason: "RESOURCE_IN_STANDBY_MODE" };
  }

  // Check lecture associations first
  for (const assoc of asset.lectureAssociations) {
    if (!assoc.studentVisibility) continue;

    const lec = assoc.lecture;
    const sec = lec.section;
    const crs = sec.course;

    const isLecPublished = lec.status?.toUpperCase() === "PUBLISHED";
    const isSecPublished = sec.status?.toUpperCase() === "PUBLISHED";
    const isCrsPublished = crs.status?.toUpperCase() === "PUBLISHED";

    if (isLecPublished && isSecPublished && isCrsPublished) {
      const entitlement = await checkCourseEntitlement(userId, crs.id, userRole);
      if (entitlement.hasAccess) {
        return { hasAccess: true, asset, lectureAssociation: assoc };
      }
    }
  }

  // Check direct course associations
  for (const assoc of asset.courseAssociations) {
    const crs = assoc.course;
    if (crs.status?.toUpperCase() === "PUBLISHED") {
      const entitlement = await checkCourseEntitlement(userId, crs.id, userRole);
      if (entitlement.hasAccess) {
        return { hasAccess: true, asset, courseAssociation: assoc };
      }
    }
  }

  return { hasAccess: false, reason: "NOT_ENROLLED_OR_UNPUBLISHED" };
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
  client?: any;
}) {
  const db = params.client || prisma;
  try {
    if (db?.auditLog?.create) {
      await db.auditLog.create({
        data: {
          action: params.action,
          userId: params.userId || null,
          adminId: params.adminId || null,
          courseId: params.courseId || null,
          metadata: params.metadata ? JSON.stringify(params.metadata) : null,
        },
      });
    }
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
  isFree?: boolean;
  membershipOptions?: any[];
  membershipAccessOptions?: any[];
}

function buildCourseEntitlementFilter(params: {
  userId: string;
  isAdmin: boolean;
  user: {
    membershipType?: string | null;
    membershipExpiresAt?: Date | string | null;
  };
  activeSub: any | null;
  options?: {
    includeAllCoursesForAdmin?: boolean;
    search?: string;
    category?: string;
    tag?: string;
    enrolledOnly?: boolean;
  };
  now: Date;
}) {
  const { userId, isAdmin, user, activeSub, options, now } = params;
  const courseFilter: any =
    isAdmin && options?.includeAllCoursesForAdmin
      ? {}
      : { status: { equals: "PUBLISHED", mode: "insensitive" as const } };

  const andConditions: any[] = [];

  if (options?.enrolledOnly) {
    if (isAdmin || activeSub?.tier?.accessMode === "ALL_PUBLISHED_COURSES_INCLUDED") {
      // Admin or All-Access subscriber has entitlement to all matching courses
    } else {
      const isMembershipSlotExpired = Boolean(
        user.membershipType !== "UNLIMITED" &&
          user.membershipExpiresAt &&
          new Date(user.membershipExpiresAt) <= now
      );
      const activeEnrollmentClause: any = {
        userId,
        status: "ACTIVE",
        OR: [
          { isUnlimited: true },
          { expiresAt: null },
          { expiresAt: { gt: now } },
        ],
      };
      if (isMembershipSlotExpired) {
        activeEnrollmentClause.consumesFreeSlot = false;
      }

      if (activeSub?.tier?.accessMode === "SELECTED_COURSE_RULES" && activeSub.tierId) {
        andConditions.push({
          OR: [
            { enrollments: { some: activeEnrollmentClause } },
            {
              accessRules: {
                some: {
                  tierId: activeSub.tierId,
                  isIncluded: true,
                },
              },
            },
          ],
        });
      } else {
        courseFilter.enrollments = { some: activeEnrollmentClause };
      }
    }
  }

  if (options?.search && options.search.trim()) {
    const q = options.search.trim();
    andConditions.push({
      OR: [
        { title: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } },
        { category: { contains: q, mode: "insensitive" } },
        { tags: { contains: q, mode: "insensitive" } },
      ],
    });
  }

  if (options?.category && options.category !== "ALL") {
    courseFilter.category = { equals: options.category, mode: "insensitive" };
  }

  if (options?.tag && options.tag.trim()) {
    courseFilter.courseTags = {
      some: {
        tag: {
          OR: [
            { slug: { equals: options.tag.trim(), mode: "insensitive" } },
            { name: { equals: options.tag.trim(), mode: "insensitive" } },
          ],
        },
      },
    };
  }

  if (andConditions.length > 0) {
    courseFilter.AND = andConditions;
  }

  return courseFilter;
}

function buildCourseOrderBy(sort?: string): any[] {
  if (sort === "title_asc") {
    return [{ title: "asc" }, { id: "asc" }];
  }
  if (sort === "title_desc") {
    return [{ title: "desc" }, { id: "asc" }];
  }
  return [{ sortOrder: "asc" }, { id: "asc" }];
}

function canUseDatabaseCoursePagination(options?: {
  status?: string;
  sort?: string;
}): boolean {
  const hasComputedStatusFilter = Boolean(options?.status && options.status !== "ALL");
  const hasComputedSort = Boolean(
    options?.sort &&
      options.sort !== "title_asc" &&
      options.sort !== "title_desc"
  );
  return !hasComputedStatusFilter && !hasComputedSort;
}

/**
 * Lightweight database-level count of courses a user currently has active access to.
 * Avoids loading sections, lectures, and progress records when only the count is needed (e.g. GET /api/auth/me).
 */
export async function countUserEnrolledCourses(
  userId: string,
  preloadedUser?: {
    id: string;
    role: string;
    membershipType?: string | null;
    membershipExpiresAt?: Date | string | null;
  } | null,
  preloadedActiveSub?: any
): Promise<number> {
  const now = new Date();
  const [user, activeSub] = await Promise.all([
    preloadedUser
      ? Promise.resolve(preloadedUser)
      : prisma.user.findUnique({
          where: { id: userId },
          select: {
            id: true,
            role: true,
            membershipType: true,
            membershipExpiresAt: true,
          },
        }),
    preloadedActiveSub !== undefined
      ? Promise.resolve(preloadedActiveSub)
      : prisma.subscriptionPeriod.findFirst({
          where: {
            userId,
            status: "ACTIVE",
            expiresAt: { gt: now },
          },
          include: { tier: true },
        }),
  ]);

  if (!user) return 0;

  const isAdmin =
    user.role === "ADMIN" ||
    user.role === "SUPER_ADMIN" ||
    user.role === "PLATFORM_ADMIN";

  const courseFilter = buildCourseEntitlementFilter({
    userId,
    isAdmin,
    user,
    activeSub,
    options: { enrolledOnly: true },
    now,
  });

  return await prisma.course.count({ where: courseFilter });
}

/**
 * Authoritative course entitlement and progress calculator for a single user
 */
export async function getUserCourseEntitlements(
  userId: string,
  options?: {
    includeAllCoursesForAdmin?: boolean;
    search?: string;
    category?: string;
    tag?: string;
    limit?: number;
    skip?: number;
    enrolledOnly?: boolean;
    status?: string;
    sort?: string;
    preloadedContext?: {
      user: any;
      activeTiers: any[];
      activeSub: any;
    };
  }
): Promise<UserCourseEntitlement[]> {
  const now = new Date();

  const [user, activeTiers, activeSub] = options?.preloadedContext
    ? [
        options.preloadedContext.user,
        options.preloadedContext.activeTiers,
        options.preloadedContext.activeSub,
      ]
    : await Promise.all([
        prisma.user.findUnique({
          where: { id: userId },
          select: {
            id: true,
            role: true,
            status: true,
            membershipType: true,
            membershipExpiresAt: true,
            pricingRegion: true,
          },
        }),
        prisma.membershipTier.findMany({
          where: { isActive: true },
          orderBy: [{ displayOrder: "asc" }, { priceMinor: "asc" }],
        }),
        prisma.subscriptionPeriod.findFirst({
          where: {
            userId,
            status: "ACTIVE",
            expiresAt: { gt: now },
          },
          include: { tier: true },
        }),
      ]);

  if (!user) return [];

  const isAdmin =
    user.role === "ADMIN" ||
    user.role === "SUPER_ADMIN" ||
    user.role === "PLATFORM_ADMIN";

  const courseFilter = buildCourseEntitlementFilter({
    userId,
    isAdmin,
    user,
    activeSub,
    options,
    now,
  });

  const shouldPaginateInPrisma =
    options?.limit !== undefined && canUseDatabaseCoursePagination(options);

  const courses = await prisma.course.findMany({
    where: courseFilter,
    orderBy: buildCourseOrderBy(options?.sort),
    take: shouldPaginateInPrisma ? options?.limit : undefined,
    skip: shouldPaginateInPrisma ? options?.skip : undefined,
    include: {
      courseTags: {
        include: { tag: true },
      },
      accessRules: {
        include: { tier: true },
      },
      sections: {
        where: { status: { equals: "PUBLISHED", mode: "insensitive" as const } },
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        select: {
          id: true,
          title: true,
          sortOrder: true,
          lectures: {
            where: { status: { equals: "PUBLISHED", mode: "insensitive" as const } },
            orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
            select: {
              id: true,
              title: true,
              duration: true,
              sortOrder: true,
            },
          },
        },
      },
    },
  });

  if (courses.length === 0) {
    return [];
  }

  const courseIds = courses.map((c) => c.id);

  const [userEnrollments, userProgress] = await Promise.all([
    prisma.enrollment.findMany({
      where: {
        userId,
        courseId: { in: courseIds },
      },
    }),
    prisma.progress.findMany({
      where: {
        userId,
        lecture: {
          section: {
            courseId: { in: courseIds },
          },
        },
      },
      select: {
        lectureId: true,
        completed: true,
        currentPosition: true,
        duration: true,
        lastWatchedAt: true,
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
  const lastWatchedByCourseMap = new Map<string, (typeof userProgress)[0]>();
  for (const p of userProgress) {
    progressMap.set(p.lectureId, p);
    const cId = p.lecture.section.courseId;
    if (!lastWatchedByCourseMap.has(cId)) {
      lastWatchedByCourseMap.set(cId, p);
    }
  }

  const enrollmentMap = new Map<string, (typeof userEnrollments)[0]>();
  for (const e of userEnrollments) {
    enrollmentMap.set(e.courseId, e);
  }

  const computedCourses: UserCourseEntitlement[] = courses.map((course) => {
    let totalDuration = 0;
    let totalLectures = 0;
    let completedLectures = 0;
    let firstLecture: { id: string; title: string; sectionTitle: string; duration: number } | null = null;

    for (const section of course.sections) {
      for (const lecture of section.lectures) {
        totalLectures++;
        totalDuration += lecture.duration || 0;
        if (!firstLecture) {
          firstLecture = {
            id: lecture.id,
            title: lecture.title,
            sectionTitle: section.title,
            duration: lecture.duration || 0,
          };
        }

        const p = progressMap.get(lecture.id);
        if (p && p.completed) {
          completedLectures++;
        }
      }
    }

    const progressPercentage =
      totalLectures > 0 ? Math.round((completedLectures / totalLectures) * 100) : 0;

    const lastWatchedInCourse = lastWatchedByCourseMap.get(course.id);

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
    } else if (firstLecture) {
      lastWatchedLecture = {
        id: firstLecture.id,
        title: firstLecture.title,
        sectionTitle: firstLecture.sectionTitle,
        currentPosition: 0,
        duration: firstLecture.duration,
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

    const isFree = Boolean((course as any).isFree || course.priceMinor === 0);

    // Build truthful membershipOptions for this course (omitted if course is free)
    const membershipOptions = isFree
      ? []
      : activeTiers.map((tier) => {
          let relationship = "NOT_INCLUDED";
          let allowanceCost = 1;

          if (tier.accessMode === "ALL_PUBLISHED_COURSES_INCLUDED") {
            relationship = "ALL_ACCESS";
          } else if (tier.accessMode === "UNLIMITED_ALLOWANCE") {
            relationship = "ALLOWANCE_ELIGIBLE";
            allowanceCost = 1;
          } else {
            const rule = (course as any).accessRules?.find((r: any) => r.tierId === tier.id);
            if (rule) {
              if ((rule as any).isIncludedInTier || rule.isIncluded) {
                relationship = "DIRECT_INCLUDED";
              } else if (rule.isAllowanceEligible) {
                relationship = "ALLOWANCE_ELIGIBLE";
                allowanceCost = rule.allowanceCost || 1;
              }
            }
          }

          return {
            tierId: tier.id,
            tierName: tier.name,
            tierSlug: tier.slug,
            accessMode: tier.accessMode,
            relationship,
            allowanceCost,
            isCurrentTier: activeSub ? activeSub.tierId === tier.id : false,
          };
        });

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
    } else if (activeSub && activeSub.tier) {
      // Direct membership entitlement without separate enrollment row
      if (activeSub.tier.accessMode === "ALL_PUBLISHED_COURSES_INCLUDED") {
        hasAccess = true;
        accessStatus = "ACTIVE";
        enrollmentType = "MEMBERSHIP_ALL_ACCESS";
        expiresAt = activeSub.expiresAt;
      } else if (activeSub.tier.accessMode === "SELECTED_COURSE_RULES") {
        const rule = (course as any).accessRules?.find((r: any) => r.tierId === activeSub.tierId);
        if ((rule as any)?.isIncludedInTier || rule?.isIncluded) {
          hasAccess = true;
          accessStatus = "ACTIVE";
          enrollmentType = "MEMBERSHIP_ALL_ACCESS";
          expiresAt = activeSub.expiresAt;
        }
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
      isFree,
      membershipOptions,
      membershipAccessOptions: membershipOptions,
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

  let result: UserCourseEntitlement[] = computedCourses;
  const { status, sort, limit, skip = 0 } = options || {};

  if (status && status !== "ALL") {
    if (status === "IN_PROGRESS") {
      result = result.filter((c: UserCourseEntitlement) => c.progressPercentage > 0 && c.progressPercentage < 100);
    } else if (status === "COMPLETED") {
      result = result.filter((c: UserCourseEntitlement) => c.progressPercentage === 100);
    } else if (status === "NOT_STARTED") {
      result = result.filter((c: UserCourseEntitlement) => c.progressPercentage === 0);
    }
  }

  if (sort) {
    if (sort === "title_asc") {
      result.sort((a: UserCourseEntitlement, b: UserCourseEntitlement) =>
        a.title.localeCompare(b.title) || a.id.localeCompare(b.id)
      );
    } else if (sort === "title_desc") {
      result.sort((a: UserCourseEntitlement, b: UserCourseEntitlement) =>
        b.title.localeCompare(a.title) || a.id.localeCompare(b.id)
      );
    } else if (sort === "progress_desc") {
      result.sort(
        (a: UserCourseEntitlement, b: UserCourseEntitlement) =>
          b.progressPercentage - a.progressPercentage ||
          (a.sortOrder || 0) - (b.sortOrder || 0) ||
          a.id.localeCompare(b.id)
      );
    } else if (sort === "progress_asc") {
      result.sort(
        (a: UserCourseEntitlement, b: UserCourseEntitlement) =>
          a.progressPercentage - b.progressPercentage ||
          (a.sortOrder || 0) - (b.sortOrder || 0) ||
          a.id.localeCompare(b.id)
      );
    } else if (sort === "recent") {
      result.sort((a: UserCourseEntitlement, b: UserCourseEntitlement) => {
        const aTime = a.lastWatchedAt ? new Date(a.lastWatchedAt).getTime() : 0;
        const bTime = b.lastWatchedAt ? new Date(b.lastWatchedAt).getTime() : 0;
        if (bTime !== aTime) return bTime - aTime;
        return (a.sortOrder || 0) - (b.sortOrder || 0) || a.id.localeCompare(b.id);
      });
    }
  }

  if (limit !== undefined && !shouldPaginateInPrisma) {
    return result.slice(skip, skip + limit);
  }

  return result;
}

export interface PaginatedUserCourseEntitlements {
  courses: UserCourseEntitlement[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasMore: boolean;
}

export async function getPaginatedUserCourseEntitlements(
  userId: string,
  options?: {
    includeAllCoursesForAdmin?: boolean;
    search?: string;
    category?: string;
    tag?: string;
    limit?: number;
    page?: number;
    enrolledOnly?: boolean;
    status?: string;
    sort?: string;
    preloadedUser?: any;
  }
): Promise<PaginatedUserCourseEntitlements> {
  const page = Math.max(1, options?.page || 1);
  const limit = options?.limit ? Math.min(Math.max(1, options.limit), 100) : 12;
  const skip = (page - 1) * limit;

  if (canUseDatabaseCoursePagination(options)) {
    const now = new Date();
    const [user, activeTiers, activeSub] = await Promise.all([
      options?.preloadedUser
        ? Promise.resolve(options.preloadedUser)
        : prisma.user.findUnique({
            where: { id: userId },
            select: {
              id: true,
              role: true,
              status: true,
              membershipType: true,
              membershipExpiresAt: true,
              pricingRegion: true,
            },
          }),
      prisma.membershipTier.findMany({
        where: { isActive: true },
        orderBy: [{ displayOrder: "asc" }, { priceMinor: "asc" }],
      }),
      prisma.subscriptionPeriod.findFirst({
        where: {
          userId,
          status: "ACTIVE",
          expiresAt: { gt: now },
        },
        include: { tier: true },
      }),
    ]);

    if (!user) {
      return { courses: [], total: 0, page, limit, totalPages: 0, hasMore: false };
    }

    const isAdmin =
      user.role === "ADMIN" ||
      user.role === "SUPER_ADMIN" ||
      user.role === "PLATFORM_ADMIN";

    const courseFilter = buildCourseEntitlementFilter({
      userId,
      isAdmin,
      user,
      activeSub,
      options,
      now,
    });

    const [total, courses] = await Promise.all([
      prisma.course.count({ where: courseFilter }),
      getUserCourseEntitlements(userId, {
        ...options,
        limit,
        skip,
        preloadedContext: {
          user,
          activeTiers,
          activeSub,
        },
      }),
    ]);

    const totalPages = Math.ceil(total / limit);
    const hasMore = page < totalPages;

    return {
      courses,
      total,
      page,
      limit,
      totalPages,
      hasMore,
    };
  }

  // Fallback for computed progress status filters (IN_PROGRESS, COMPLETED, NOT_STARTED) or progress/recent sorts
  const allMatching = await getUserCourseEntitlements(userId, {
    includeAllCoursesForAdmin: options?.includeAllCoursesForAdmin,
    search: options?.search,
    category: options?.category,
    tag: options?.tag,
    enrolledOnly: options?.enrolledOnly,
    status: options?.status,
    sort: options?.sort,
  });

  const total = allMatching.length;
  const totalPages = Math.ceil(total / limit);
  const courses = allMatching.slice(skip, skip + limit);
  const hasMore = page < totalPages;

  return {
    courses,
    total,
    page,
    limit,
    totalPages,
    hasMore,
  };
}

/**
 * Single Authoritative Source of Truth for a student's active subscription,
 * total course allowance, used allowance, and remaining allowance.
 */
export async function getUserSubscriptionAndAllowance(userId: string, preloadedUser?: any) {
  let user = preloadedUser;
  let activeSubscription: any = null;
  let overallExpiryFromSubs: Date | null = null;

  if (user && user.id === userId) {
    const nowDate = new Date();
    const subs = await prisma.subscriptionPeriod.findMany({
      where: {
        userId,
        status: "ACTIVE",
        expiresAt: { gt: nowDate },
      },
      orderBy: { startedAt: "desc" },
      include: {
        tier: true,
      },
    });
    const runningSub = subs.find(
      (s: any) => s.startedAt && new Date(s.startedAt) <= nowDate && new Date(s.expiresAt) > nowDate
    );
    activeSubscription = runningSub || null;
    overallExpiryFromSubs = subs.length > 0
      ? subs.reduce((max: Date, s: any) => (new Date(s.expiresAt) > new Date(max) ? new Date(s.expiresAt) : max), new Date(subs[0].expiresAt))
      : null;
  } else {
    const nowDate = new Date();
    const fetchedUser = await prisma.user.findUnique({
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
          where: {
            status: "ACTIVE",
            expiresAt: { gt: nowDate },
          },
          orderBy: { startedAt: "desc" },
          include: {
            tier: {
              select: { id: true, name: true, slug: true, isUnlimited: true, accessMode: true },
            },
          },
        },
      },
    });
    if (!fetchedUser) return null;
    user = fetchedUser;
    const subs = fetchedUser.subscriptionPeriods || [];
    // Prefer period that is currently running (startedAt <= now)
    const runningSub = subs.find(
      (s: any) => s.startedAt && new Date(s.startedAt) <= nowDate && new Date(s.expiresAt) > nowDate
    );
    activeSubscription = runningSub || null;
    overallExpiryFromSubs = subs.length > 0
      ? subs.reduce((max: Date, s: any) => (new Date(s.expiresAt) > new Date(max) ? new Date(s.expiresAt) : max), new Date(subs[0].expiresAt))
      : null;
  }

  if (!user) return null;

  const now = new Date();

  // 1. Authoritative Unlimited Access (Lifetime)
  const isUnlimited = user.membershipType === "UNLIMITED" || Boolean(user.isUnlimitedFreeCourses);

  // 2. Authoritative Subscription Period Record (must have started and not yet expired)
  const isSubPeriodActive = Boolean(
    activeSubscription &&
    new Date(activeSubscription.startedAt) <= now &&
    new Date(activeSubscription.expiresAt) > now
  );

  // 3. Authoritative User Table Expiration Date (Admin overrides / Direct grants)
  const isUserDateActive = Boolean(
    user.membershipExpiresAt && new Date(user.membershipExpiresAt) > now
  );

  // Canonical resolution: active if unlimited, has active subscription period, or has valid future date
  const isMembershipActive = isUnlimited || isSubPeriodActive || isUserDateActive;

  // Authoritative Expiration Date: Select latest applicable expiry so a stale past user date does not override an active period
  const candidateDates = [
    user.membershipExpiresAt ? new Date(user.membershipExpiresAt) : null,
    overallExpiryFromSubs ? new Date(overallExpiryFromSubs) : null,
    activeSubscription?.expiresAt ? new Date(activeSubscription.expiresAt) : null,
  ].filter((d): d is Date => d !== null && !isNaN(d.getTime()));

  const effectiveExpiresAt = isUnlimited
    ? null
    : candidateDates.length > 0
    ? new Date(Math.max(...candidateDates.map((d) => d.getTime())))
    : null;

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

  // Count active enrollments that consume free slots only when needed
  const activeUsedCount =
    isMembershipActive && !isUnlimited
      ? await prisma.enrollment.count({
          where: {
            userId: user.id,
            status: "ACTIVE",
            consumesFreeSlot: true,
            AND: [
              {
                OR: [
                  ...(activeSubId ? [{ subscriptionPeriodId: activeSubId }] : []),
                  { subscriptionPeriodId: null },
                ],
              },
              {
                OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
              },
            ],
          },
        })
      : 0;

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

