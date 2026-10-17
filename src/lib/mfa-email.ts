/**
 * ============================================================================
 * EDCLIPSE 7.0 — EMAIL OTP MFA ENGINE (HMAC-SHA256 VERIFICATION & ATOMICITY)
 * ============================================================================
 *
 * Implements high-security Email OTP generation, verification, and rate limiting.
 *
 * Security Invariants:
 * 1. Entropy & Randomness: 6-digit CSPRNG integer derived via crypto.randomInt(100000, 1000000).
 * 2. Hash Engine: HMAC-SHA256 with server-held secret (`MFA_HMAC_SECRET`).
 *    - Rationale: Plain salted SHA-256 for 6 digits (10^6 combinations) can be cracked in <1 second
 *      if database is compromised. HMAC-SHA256 requires server secret to compute.
 * 3. Lifecycle & TTL: Strictly 5 minutes (300,000ms).
 * 4. Replay Defense: Single-use only. Marked with timestamp `usedAt` upon consumption.
 * 5. Atomic Concurrency: Uses conditional database updates (`updateMany` with `where: { usedAt: null }`)
 *    preventing race conditions and ensuring single-use across concurrent requests.
 * 6. Cross-Challenge Throttling:
 *    - Max 5 OTP requests per 15 minutes across all challenges.
 *    - Max 10 verification attempts per 15 minutes across all challenges.
 *    - 60 seconds minimum cooldown between consecutive code generation requests.
 */

import crypto from "crypto";
import { prisma } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";

export const EMAIL_OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
export const EMAIL_OTP_MAX_ATTEMPTS = 5; // Max 5 incorrect guesses per code
export const EMAIL_OTP_COOLDOWN_MS = 60 * 1000; // 60 seconds per-code cooldown
export const EMAIL_OTP_CROSS_CHALLENGE_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
export const EMAIL_OTP_CROSS_CHALLENGE_MAX_GEN = 5; // Max 5 requests per 15m
export const EMAIL_OTP_CROSS_CHALLENGE_MAX_ATTEMPTS = 10; // Max 10 attempts per 15m across all codes

const DEV_TEST_HMAC_SECRET = "edclipse_mfa_hmac_secret_development_key_32b!";

/**
 * Resolves the HMAC secret key with fail-closed production semantics.
 */
export function getMfaHmacSecret(): Buffer {
  const envSecret = process.env.MFA_HMAC_SECRET?.trim();

  if (envSecret) {
    if (envSecret.length < 32) {
      throw new Error(
        "MFA_SECURITY_CRITICAL: MFA_HMAC_SECRET must be at least 32 characters long."
      );
    }
    return Buffer.from(envSecret, "utf8");
  }

  // Strict Production Enforcement: Never fall back to dev secret in production
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "MFA_SECURITY_CRITICAL: MFA_HMAC_SECRET is unset in production. System is failing closed."
    );
  }

  return Buffer.from(DEV_TEST_HMAC_SECRET, "utf8");
}

/**
 * Generates a cryptographically secure 6-digit numeric OTP.
 */
export function generateEmailOtpCode(): string {
  // crypto.randomInt is cryptographically secure (CSPRNG)
  const codeInt = crypto.randomInt(100000, 1000000);
  return codeInt.toString();
}

/**
 * Computes deterministic HMAC-SHA256 hex digest of the OTP code using server-held secret.
 */
export function hashEmailOtp(code: string): string {
  const secret = getMfaHmacSecret();
  const cleanCode = code.trim();
  return crypto.createHmac("sha256", secret).update(cleanCode).digest("hex");
}

export interface EmailOtpRecord {
  id?: string;
  codeHash: string;
  expiresAt: Date;
  attemptsCount: number;
  maxAttempts: number;
  usedAt: Date | null;
  createdAt: Date;
}

export interface VerifyEmailOtpResult {
  valid: boolean;
  error?: "INVALID_CODE" | "CODE_EXPIRED" | "MAX_ATTEMPTS_EXCEEDED" | "CODE_ALREADY_USED";
  remainingAttempts?: number;
}

/**
 * Verifies an input OTP against an in-memory email code record with timing-safe comparison.
 * (Pure verification function for unit logic & crypto tests).
 */
export function verifyEmailOtp(
  inputCode: string,
  record: EmailOtpRecord
): VerifyEmailOtpResult {
  if (!inputCode || typeof inputCode !== "string") {
    return { valid: false, error: "INVALID_CODE" };
  }

  const cleanInput = inputCode.trim().replace(/\s+/g, "");
  if (!/^\d{6}$/.test(cleanInput)) {
    return { valid: false, error: "INVALID_CODE" };
  }

  // 1. Check if already consumed
  if (record.usedAt !== null) {
    return { valid: false, error: "CODE_ALREADY_USED" };
  }

  // 2. Check brute-force attempt lockout
  if (record.attemptsCount >= record.maxAttempts) {
    return { valid: false, error: "MAX_ATTEMPTS_EXCEEDED", remainingAttempts: 0 };
  }

  // 3. Check expiration (5-minute TTL)
  const now = new Date();
  if (now.getTime() > new Date(record.expiresAt).getTime()) {
    return { valid: false, error: "CODE_EXPIRED" };
  }

  // 4. Timing-safe cryptographic comparison
  const computedHash = hashEmailOtp(cleanInput);
  const computedBuffer = Buffer.from(computedHash, "hex");
  const storedBuffer = Buffer.from(record.codeHash, "hex");

  if (
    computedBuffer.length === storedBuffer.length &&
    crypto.timingSafeEqual(computedBuffer, storedBuffer)
  ) {
    return { valid: true };
  }

  const remaining = Math.max(0, record.maxAttempts - (record.attemptsCount + 1));
  return {
    valid: false,
    error: "INVALID_CODE",
    remainingAttempts: remaining,
  };
}

/**
 * Checks whether user is eligible to request a new Email OTP (enforcing 60-second cooldown).
 */
export function checkEmailOtpCooldown(lastCreatedAt: Date | null): {
  allowed: boolean;
  cooldownSecondsRemaining: number;
} {
  if (!lastCreatedAt) {
    return { allowed: true, cooldownSecondsRemaining: 0 };
  }

  const elapsedMs = Date.now() - new Date(lastCreatedAt).getTime();
  if (elapsedMs < EMAIL_OTP_COOLDOWN_MS) {
    const remainingSecs = Math.ceil((EMAIL_OTP_COOLDOWN_MS - elapsedMs) / 1000);
    return { allowed: false, cooldownSecondsRemaining: remainingSecs };
  }

  return { allowed: true, cooldownSecondsRemaining: 0 };
}

/**
 * Checks whether user is eligible to request a new Email OTP considering BOTH
 * the 60-second cooldown and the 15-minute cross-challenge rate limit (max 5 requests per 15 min).
 */
export async function canRequestEmailOtpAcrossChallenges(
  userId: string,
  lastCreatedAt: Date | null
): Promise<{
  allowed: boolean;
  reason?: "COOLDOWN" | "CROSS_CHALLENGE_RATE_LIMITED";
  retryAfterSeconds?: number;
}> {
  // 1. Check 60-second per-code cooldown
  const cooldown = checkEmailOtpCooldown(lastCreatedAt);
  if (!cooldown.allowed) {
    return {
      allowed: false,
      reason: "COOLDOWN",
      retryAfterSeconds: cooldown.cooldownSecondsRemaining,
    };
  }

  // 2. Check cross-challenge quota: max 5 requests per 15 minutes
  const rl = await rateLimit(`mfa-email-generate:${userId}`, {
    windowMs: EMAIL_OTP_CROSS_CHALLENGE_WINDOW_MS,
    max: EMAIL_OTP_CROSS_CHALLENGE_MAX_GEN,
  });

  if (!rl.success) {
    const retrySecs = Math.ceil(rl.resetMs / 1000);
    return {
      allowed: false,
      reason: "CROSS_CHALLENGE_RATE_LIMITED",
      retryAfterSeconds: retrySecs,
    };
  }

  return { allowed: true };
}

/**
 * Performs atomic verification and consumption of an Email OTP against the database.
 *
 * Guarantees under concurrency:
 * 1. Cross-challenge rate limiting bounds global attempts per user to 10 per 15 minutes.
 * 2. Row-level atomic increment of attemptsCount via `updateMany` with `attemptsCount: { lt: maxAttempts }`.
 * 3. Atomic consumption via `updateMany` with `where: { usedAt: null }` ensures exactly one
 *    concurrent thread can successfully consume a valid code.
 */
export async function verifyAndConsumeEmailOtpAtomic(
  userId: string,
  inputCode: string
): Promise<VerifyEmailOtpResult> {
  if (!userId || !inputCode || typeof inputCode !== "string") {
    return { valid: false, error: "INVALID_CODE" };
  }

  // 1. Cross-challenge rate limit check: max 10 attempts per 15 minutes across all challenges
  const attemptLimit = await rateLimit(`mfa-email-verify-attempt:${userId}`, {
    windowMs: EMAIL_OTP_CROSS_CHALLENGE_WINDOW_MS,
    max: EMAIL_OTP_CROSS_CHALLENGE_MAX_ATTEMPTS,
  });
  if (!attemptLimit.success) {
    return { valid: false, error: "MAX_ATTEMPTS_EXCEEDED", remainingAttempts: 0 };
  }

  const cleanInput = inputCode.trim().replace(/\s+/g, "");
  if (!/^\d{6}$/.test(cleanInput)) {
    return { valid: false, error: "INVALID_CODE" };
  }

  // 2. Fetch the most recent active unconsumed OTP challenge
  const activeRecord = await prisma.mfaEmailCode.findFirst({
    where: {
      userId,
      usedAt: null,
    },
    orderBy: { createdAt: "desc" },
  });

  if (!activeRecord) {
    return { valid: false, error: "INVALID_CODE" };
  }

  // 3. Expiration Check (5-minute TTL)
  const now = new Date();
  if (now.getTime() > new Date(activeRecord.expiresAt).getTime()) {
    return { valid: false, error: "CODE_EXPIRED" };
  }

  // 4. Atomic conditional increment of attemptsCount
  // PostgreSQL row lock + conditional update: ensures attemptsCount cannot exceed maxAttempts under concurrency
  const updateResult = await prisma.mfaEmailCode.updateMany({
    where: {
      id: activeRecord.id,
      usedAt: null,
      attemptsCount: { lt: activeRecord.maxAttempts },
    },
    data: {
      attemptsCount: { increment: 1 },
    },
  });

  if (updateResult.count === 0) {
    return { valid: false, error: "MAX_ATTEMPTS_EXCEEDED", remainingAttempts: 0 };
  }

  // 5. Timing-safe cryptographic comparison using server HMAC secret
  const computedHash = hashEmailOtp(cleanInput);
  const computedBuffer = Buffer.from(computedHash, "hex");
  const storedBuffer = Buffer.from(activeRecord.codeHash, "hex");

  const isMatch =
    computedBuffer.length === storedBuffer.length &&
    crypto.timingSafeEqual(computedBuffer, storedBuffer);

  if (!isMatch) {
    const remaining = Math.max(0, activeRecord.maxAttempts - (activeRecord.attemptsCount + 1));
    return {
      valid: false,
      error: "INVALID_CODE",
      remainingAttempts: remaining,
    };
  }

  // 6. Atomic Consumption: mark usedAt strictly where usedAt IS NULL
  // If two identical valid requests race, exactly one will update 1 row, the second updates 0
  const consumeResult = await prisma.mfaEmailCode.updateMany({
    where: {
      id: activeRecord.id,
      usedAt: null,
    },
    data: {
      usedAt: new Date(),
    },
  });

  if (consumeResult.count === 0) {
    return { valid: false, error: "CODE_ALREADY_USED" };
  }

  // 7. Audit log consumption
  try {
    await prisma.auditLog.create({
      data: {
        action: "MFA_EMAIL_OTP_CONSUMED",
        userId,
        metadata: JSON.stringify({
          codeId: activeRecord.id,
          timestamp: new Date().toISOString(),
        }),
      },
    });
  } catch (auditErr) {
    console.error("[MFA_EMAIL_AUDIT_ERROR]:", auditErr);
  }

  return { valid: true };
}
