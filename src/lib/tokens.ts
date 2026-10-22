import crypto from "crypto";
import { SignJWT, jwtVerify } from "jose";
import { prisma } from "./db";
import { createAuditLog } from "./auth-server";
import { getJwtSecret } from "./auth-secrets";

/**
 * Generates a high-entropy 256-bit cryptographic token.
 * The raw token is returned to the user via email link.
 * The SHA-256 hash is persisted in the database to prevent token leakage.
 */
export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function createVerificationToken(userId: string): Promise<{
  rawToken: string;
  expiresAt: Date;
}> {
  // Invalidate any existing unused tokens for this user
  await prisma.emailVerificationToken.deleteMany({
    where: {
      userId,
      usedAt: null,
    },
  });

  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours validity

  await prisma.emailVerificationToken.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
    },
  });

  return { rawToken, expiresAt };
}

export type TokenVerificationResult =
  | { success: true; user: any }
  | { success: false; reason: "INVALID_TOKEN" | "ALREADY_USED" | "EXPIRED"; user?: any };

export async function verifyEmailToken(rawToken: string): Promise<TokenVerificationResult> {
  if (!rawToken || typeof rawToken !== "string" || rawToken.length < 16) {
    return { success: false, reason: "INVALID_TOKEN" };
  }

  const tokenHash = hashToken(rawToken.trim());

  const tokenRecord = await prisma.emailVerificationToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!tokenRecord) {
    return { success: false, reason: "INVALID_TOKEN" };
  }

  if (tokenRecord.usedAt) {
    return { success: false, reason: "ALREADY_USED", user: tokenRecord.user };
  }

  if (new Date(tokenRecord.expiresAt) < new Date()) {
    return { success: false, reason: "EXPIRED" };
  }

  const now = new Date();

  // Atomically mark token as used and verify user
  const [, updatedUser] = await prisma.$transaction([
    prisma.emailVerificationToken.update({
      where: { id: tokenRecord.id },
      data: { usedAt: now },
    }),
    prisma.user.update({
      where: { id: tokenRecord.userId },
      data: {
        emailVerifiedAt: now,
        // DEC-004: grant the initial Starter credit only on first verification
        ...(tokenRecord.user.emailVerifiedAt ? {} : { freeCourseAllowance: 1 }),
        // Move UNVERIFIED accounts to PENDING (awaiting admin approval)
        ...(tokenRecord.user.status === "UNVERIFIED" ? { status: "PENDING" } : {}),
      },
    }),
  ]);

  await createAuditLog({
    action: "EMAIL_VERIFIED",
    userId: updatedUser.id,
    metadata: { email: updatedUser.email },
  });

  await prisma.accountAction.create({
    data: {
      userId: updatedUser.id,
      action: "EMAIL_VERIFIED",
      reason: "Email address successfully verified via security token",
    },
  });

  return { success: true, user: updatedUser };
}

/**
 * Safely masks an email address to protect student privacy (e.g. game.immgroot@gmail.com -> ga***@gmail.com).
 */
export function maskEmail(email: string | null | undefined): string {
  if (!email || typeof email !== "string" || !email.includes("@")) {
    return "Learner";
  }
  const [local, domain] = email.split("@");
  if (local.length <= 2) {
    return `${local}***@${domain}`;
  }
  const prefix = local.slice(0, 2);
  return `${prefix}***@${domain}`;
}

export async function signStatusToken(userId: string, email: string): Promise<string> {
  return await new SignJWT({ userId, email, purpose: "account_status" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getJwtSecret());
}

export async function verifyStatusToken(token: string): Promise<{ userId: string; email: string } | null> {
  const secret = getJwtSecret();
  try {
    const { payload } = await jwtVerify(token, secret);
    if (!payload.userId || payload.purpose !== "account_status") return null;
    return { userId: payload.userId as string, email: (payload.email as string) || "" };
  } catch {
    return null;
  }
}

export interface MfaChallengeTokenPayload {
  userId: string;
  email: string;
  allowedMethods: ("TOTP" | "EMAIL" | "RECOVERY_CODE")[];
  preferredMethod?: "TOTP" | "EMAIL" | null;
}

/**
 * Signs a short-lived (5-minute) purpose-bound MFA challenge token.
 * This token is issued after successful primary password verification and
 * CANNOT be used to access protected platform APIs.
 */
export async function signMfaChallengeToken(payload: MfaChallengeTokenPayload): Promise<string> {
  return await new SignJWT({
    userId: payload.userId,
    email: payload.email,
    allowedMethods: payload.allowedMethods,
    preferredMethod: payload.preferredMethod || null,
    purpose: "mfa_challenge",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("5m") // Strictly 5 minutes TTL
    .sign(getJwtSecret());
}

/**
 * Verifies an MFA challenge token string
 */
export async function verifyMfaChallengeToken(
  token: string
): Promise<MfaChallengeTokenPayload | null> {
  if (!token || typeof token !== "string") return null;
  const secret = getJwtSecret();
  try {
    const { payload } = await jwtVerify(token, secret);
    if (!payload.userId || payload.purpose !== "mfa_challenge") return null;
    return {
      userId: payload.userId as string,
      email: (payload.email as string) || "",
      allowedMethods: (payload.allowedMethods as any) || ["TOTP", "EMAIL", "RECOVERY_CODE"],
      preferredMethod: (payload.preferredMethod as any) || null,
    };
  } catch {
    return null;
  }
}

export interface MfaSetupTokenPayload {
  userId: string;
  email: string;
}

/**
 * Signs a short-lived (15-minute) purpose-bound MFA setup token for staff accounts
 * that have reached their enforcement deadline without enrolling.
 * Restricts access strictly to MFA enrollment endpoints.
 */
export async function signMfaSetupToken(payload: MfaSetupTokenPayload): Promise<string> {
  return await new SignJWT({
    userId: payload.userId,
    email: payload.email,
    purpose: "mfa_setup_required",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("15m") // 15 minutes TTL
    .sign(getJwtSecret());
}

/**
 * Verifies an MFA setup token string
 */
export async function verifyMfaSetupToken(token: string): Promise<MfaSetupTokenPayload | null> {
  if (!token || typeof token !== "string") return null;
  const secret = getJwtSecret();
  try {
    const { payload } = await jwtVerify(token, secret);
    if (!payload.userId || payload.purpose !== "mfa_setup_required") return null;
    return {
      userId: payload.userId as string,
      email: (payload.email as string) || "",
    };
  } catch {
    return null;
  }
}


