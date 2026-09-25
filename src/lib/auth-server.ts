import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { prisma } from "./db";
import { SessionUser, UserRole, AccountStatus } from "./types";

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
 * Creates and signs a secure JWT session token containing userId, role, and sessionVersion
 */
export async function signSessionToken(payload: SessionUser): Promise<string> {
  return await new SignJWT({
    userId: payload.userId,
    email: payload.email,
    role: payload.role,
    name: payload.name,
    status: payload.status,
    sessionVersion: payload.sessionVersion || 1,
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
 * Validates the session cookie against the database sessionVersion to enforce ONE active login per student
 */
export async function requireAuthenticatedUser(): Promise<{
  user: any | null;
  error?: "UNAUTHENTICATED" | "SESSION_EXPIRED" | "NOT_FOUND";
}> {
  const session = await getSession();
  if (!session || !session.userId) {
    return { user: null, error: "UNAUTHENTICATED" };
  }

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
  });

  if (!user) {
    return { user: null, error: "NOT_FOUND" };
  }

  // Single-session validation:
  // If sessionVersion does not match the database sessionVersion, another device has logged in
  if (user.sessionVersion !== session.sessionVersion) {
    return { user: null, error: "SESSION_EXPIRED" };
  }

  return { user };
}

/**
 * Validates authenticated user AND verifies account status is ACTIVE (blocks PENDING, SUSPENDED, REJECTED)
 */
export async function requireActiveUser(): Promise<{
  user: any | null;
  error?:
    | "UNAUTHENTICATED"
    | "SESSION_EXPIRED"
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
 * Enforces administrator role and active account status
 */
export async function requireAdmin(): Promise<{
  user: any | null;
  error?: string;
}> {
  const { user, error } = await requireActiveUser();
  if (error || !user) {
    return { user: null, error: error || "UNAUTHENTICATED" };
  }

  if (user.role !== "ADMIN") {
    return { user: null, error: "FORBIDDEN" };
  }

  return { user };
}

/**
 * Evaluates whether a user's membership is active
 */
export function checkMembershipActive(user: {
  membershipType: string;
  membershipExpiresAt: Date | null;
}): {
  isActive: boolean;
  isUnlimited: boolean;
  daysRemaining: number;
} {
  if (user.membershipType === "UNLIMITED") {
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
  // Administrators have universal access
  if (userRole === "ADMIN") {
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

  return { hasAccess: true, enrollment };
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
  if (userRole === "ADMIN") {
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
  if (userRole === "ADMIN") {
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
