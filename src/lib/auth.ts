import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { prisma } from "./db";
import { SessionUser, UserRole } from "./types";

export const SESSION_COOKIE_NAME = "private_lms_session";
const JWT_SECRET = new TextEncoder().encode(
  process.env.SESSION_SECRET || "default-secret-change-in-production-vault-learn-key-32c"
);

// Fallback passcodes if not set in environment (for quick testing)
const ADMIN_PASSCODE = process.env.ADMIN_PASSCODE || "admin123";
const STUDENT_PASSCODE = process.env.STUDENT_PASSCODE || "student123";
const ADMIN_PASSCODE_HASH = process.env.ADMIN_PASSCODE_HASH;
const STUDENT_PASSCODE_HASH = process.env.STUDENT_PASSCODE_HASH;

/**
 * Validates entered passcode against Admin and Student passcodes (hashed or direct)
 */
export async function verifyPasscode(passcode: string): Promise<UserRole | null> {
  if (!passcode || typeof passcode !== "string") return null;

  const trimmed = passcode.trim();

  // 1. Check ADMIN passcode
  let isAdmin = false;
  if (ADMIN_PASSCODE_HASH) {
    try {
      isAdmin = await bcrypt.compare(trimmed, ADMIN_PASSCODE_HASH);
    } catch {
      isAdmin = false;
    }
  } else if (ADMIN_PASSCODE) {
    isAdmin = trimmed === ADMIN_PASSCODE;
  }

  if (isAdmin) {
    return "ADMIN";
  }

  // 2. Check STUDENT passcode
  let isStudent = false;
  if (STUDENT_PASSCODE_HASH) {
    try {
      isStudent = await bcrypt.compare(trimmed, STUDENT_PASSCODE_HASH);
    } catch {
      isStudent = false;
    }
  } else if (STUDENT_PASSCODE) {
    isStudent = trimmed === STUDENT_PASSCODE;
  }

  if (isStudent) {
    return "STUDENT";
  }

  return null;
}

/**
 * Gets or creates the database user record for the given role
 */
export async function getOrCreateUserForRole(role: UserRole) {
  let user = await prisma.user.findFirst({
    where: { role },
  });

  if (!user) {
    user = await prisma.user.create({
      data: {
        role,
        name: role === "ADMIN" ? "Administrator" : "Student Learner",
      },
    });
  }

  return user;
}

/**
 * Creates and signs a secure JWT session token
 */
export async function signSessionToken(payload: SessionUser): Promise<string> {
  return await new SignJWT({
    userId: payload.userId,
    role: payload.role,
    name: payload.name,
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
      role: payload.role as UserRole,
      name: (payload.name as string) || undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Sets the HTTP-only session cookie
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
 * Retrieves the current session user from request cookies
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
