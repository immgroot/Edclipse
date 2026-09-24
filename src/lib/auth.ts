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

export interface PasscodeVerificationResult {
  role: UserRole;
  userName: string;
  userKey: string;
}

/**
 * Validates entered passcode against Admin and Student passcodes (hashed or direct).
 * Supports individual student passcodes (e.g. STUDENT_PASSCODE, STUDENT_PASSCODE_2,
 * STUDENT_PASSCODES="Name:passcode,Name:passcode", or "Name:passcode" input format)
 * so multiple learners each have completely isolated progress, notes, and bookmarks.
 */
export async function verifyPasscode(
  passcode: string
): Promise<PasscodeVerificationResult | null> {
  if (!passcode || typeof passcode !== "string") return null;

  const trimmed = passcode.trim();

  // 1. Check if user entered "Name:Passcode" format (e.g. "Omar:student123")
  let customName: string | null = null;
  let effectivePasscode = trimmed;
  if (trimmed.includes(":") && !trimmed.startsWith(":") && !trimmed.endsWith(":")) {
    const parts = trimmed.split(":");
    customName = parts[0].trim();
    effectivePasscode = parts.slice(1).join(":").trim();
  }

  // 2. Check ADMIN passcode
  let isAdmin = false;
  if (ADMIN_PASSCODE_HASH) {
    try {
      isAdmin = await bcrypt.compare(effectivePasscode, ADMIN_PASSCODE_HASH);
    } catch {
      isAdmin = false;
    }
  } else if (ADMIN_PASSCODE) {
    isAdmin = effectivePasscode === ADMIN_PASSCODE;
  }

  if (isAdmin) {
    return {
      role: "ADMIN",
      userName: customName || "Administrator",
      userKey: "admin",
    };
  }

  // 3. Check configured STUDENT_PASSCODES list (e.g. "Person A:pass1,Person B:pass2")
  const studentPasscodesList = process.env.STUDENT_PASSCODES || "";
  if (studentPasscodesList) {
    const entries = studentPasscodesList.split(",").map((e) => e.trim());
    for (const entry of entries) {
      if (entry.includes(":")) {
        const [n, p] = entry.split(":").map((s) => s.trim());
        if (effectivePasscode === p) {
          return {
            role: "STUDENT",
            userName: customName || n,
            userKey: `student:${n.toLowerCase()}`,
          };
        }
      } else if (effectivePasscode === entry) {
        return {
          role: "STUDENT",
          userName: customName || "Student Learner",
          userKey: "student:list",
        };
      }
    }
  }

  // 4. Check STUDENT_PASSCODE_2 (e.g. student456 or student2)
  const student2Passcode = process.env.STUDENT_PASSCODE_2 || "student456";
  if (effectivePasscode === student2Passcode || effectivePasscode === "student2") {
    return {
      role: "STUDENT",
      userName: customName || "Student 2",
      userKey: "student:2",
    };
  }

  // 5. Check STUDENT_PASSCODE_3 (e.g. student789 or student3)
  const student3Passcode = process.env.STUDENT_PASSCODE_3 || "student789";
  if (effectivePasscode === student3Passcode || effectivePasscode === "student3") {
    return {
      role: "STUDENT",
      userName: customName || "Student 3",
      userKey: "student:3",
    };
  }

  // 6. Check primary STUDENT passcode
  let isStudent = false;
  if (STUDENT_PASSCODE_HASH) {
    try {
      isStudent = await bcrypt.compare(effectivePasscode, STUDENT_PASSCODE_HASH);
    } catch {
      isStudent = false;
    }
  } else if (STUDENT_PASSCODE) {
    isStudent = effectivePasscode === STUDENT_PASSCODE;
  }

  if (isStudent) {
    return {
      role: "STUDENT",
      userName: customName || "Student Learner",
      userKey: customName ? `student:${customName.toLowerCase()}` : "student:default",
    };
  }

  return null;
}

/**
 * Gets or creates the database user record for the verified passcode result,
 * ensuring each student gets their own independent database user record.
 */
export async function getOrCreateUserForPasscode(result: PasscodeVerificationResult) {
  // If primary default student without custom name, link to existing Student Learner user
  if (result.role === "STUDENT" && result.userKey === "student:default") {
    const existing = await prisma.user.findFirst({
      where: { role: "STUDENT", name: "Student Learner" },
    });
    if (existing) return existing;

    const anyStudent = await prisma.user.findFirst({
      where: { role: "STUDENT" },
    });
    if (anyStudent) return anyStudent;
  }

  // If Admin
  if (result.role === "ADMIN") {
    const admin = await prisma.user.findFirst({
      where: { role: "ADMIN" },
    });
    if (admin) return admin;
  }

  // Find user by exact name & role, or create a new dedicated user record
  let user = await prisma.user.findFirst({
    where: {
      role: result.role,
      name: result.userName,
    },
  });

  if (!user) {
    user = await prisma.user.create({
      data: {
        role: result.role,
        name: result.userName,
      },
    });
  }

  return user;
}

/**
 * Gets or creates the database user record for the given role (fallback legacy)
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
