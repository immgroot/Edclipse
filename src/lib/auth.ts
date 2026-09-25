import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { prisma } from "./db";
import { SessionUser, UserRole } from "./types";

export * from "./auth-server";

// Fallback passcodes if not set in environment (for quick testing / admin bootstrap)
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
 * Validates entered passcode against Admin and Student passcodes (legacy bootstrap support)
 */
export async function verifyPasscode(
  passcode: string
): Promise<PasscodeVerificationResult | null> {
  if (!passcode || typeof passcode !== "string") return null;

  const trimmed = passcode.trim();

  // 1. Check if user entered "Name:Passcode" format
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

  // 3. Check configured STUDENT_PASSCODES list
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

  // 4. Check STUDENT_PASSCODE_2
  const student2Passcode = process.env.STUDENT_PASSCODE_2 || "student456";
  if (effectivePasscode === student2Passcode || effectivePasscode === "student2") {
    return {
      role: "STUDENT",
      userName: customName || "Student 2",
      userKey: "student:2",
    };
  }

  // 5. Check primary STUDENT passcode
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
 * Gets or creates the database user record for the verified passcode result
 */
export async function getOrCreateUserForPasscode(result: PasscodeVerificationResult) {
  if (result.role === "STUDENT" && result.userKey === "student:default") {
    const existing = await prisma.user.findFirst({
      where: { role: "STUDENT", name: "Student Learner" },
    });
    if (existing) return existing;
  }

  if (result.role === "ADMIN") {
    const admin = await prisma.user.findFirst({
      where: { role: "ADMIN" },
    });
    if (admin) return admin;
  }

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
        status: "ACTIVE",
        membershipType: result.role === "ADMIN" ? "UNLIMITED" : "NORMAL",
        membershipStartedAt: new Date(),
        membershipExpiresAt:
          result.role === "ADMIN"
            ? null
            : new Date(Date.now() + 45 * 24 * 60 * 60 * 1000),
        freeCourseAllowance: result.role === "ADMIN" ? 999 : 5,
        isUnlimitedFreeCourses: result.role === "ADMIN",
      },
    });
  }

  return user;
}
