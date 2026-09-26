import crypto from "crypto";
import { SignJWT, jwtVerify } from "jose";
import { prisma } from "./db";
import { createAuditLog } from "./auth-server";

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

const STATUS_TOKEN_SECRET = new TextEncoder().encode(
  process.env.SESSION_SECRET || "default-secret-change-in-production-vault-learn-key-32c"
);

export async function signStatusToken(userId: string, email: string): Promise<string> {
  return await new SignJWT({ userId, email, purpose: "account_status" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(STATUS_TOKEN_SECRET);
}

export async function verifyStatusToken(token: string): Promise<{ userId: string; email: string } | null> {
  try {
    const { payload } = await jwtVerify(token, STATUS_TOKEN_SECRET);
    if (!payload.userId || payload.purpose !== "account_status") return null;
    return { userId: payload.userId as string, email: (payload.email as string) || "" };
  } catch {
    return null;
  }
}

