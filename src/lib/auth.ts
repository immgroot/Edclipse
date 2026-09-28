import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { prisma } from "./db";
import { SessionUser, UserRole } from "./types";

export * from "./auth-server";

export interface PasscodeVerificationResult {
  role: UserRole;
  userName: string;
  userKey: string;
}

/**
 * @deprecated Legacy shared passcode authentication has been permanently retired in favor of
 * individual user credentials (email + password), Two-Factor Authentication (TOTP), and the
 * single Super Admin platform authority rule. This function now safely returns null.
 */
export async function verifyPasscode(
  _passcode: string
): Promise<PasscodeVerificationResult | null> {
  console.warn("[Auth Security] Attempt to use retired legacy passcode authentication rejected.");
  return null;
}

/**
 * @deprecated Retired alongside verifyPasscode.
 */
export async function getOrCreateUserForPasscode(_result: PasscodeVerificationResult) {
  throw new Error("Legacy passcode user provisioning has been permanently retired.");
}
