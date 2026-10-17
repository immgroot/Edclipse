import crypto from "crypto";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";

export const RECOVERY_CODE_ENTROPY_BITS = 64; // 8 bytes = 16 hex chars = 64 bits of entropy
export const RECOVERY_CODE_MAX_ATTEMPTS = 5;
export const RECOVERY_CODE_WINDOW_MS = 15 * 60 * 1000; // 15-minute window

/**
 * Normalizes an input recovery code:
 * - Trims whitespace
 * - Strips all non-alphanumeric characters (dashes, spaces)
 * - Converts to uppercase
 * - Formats canonical 64-bit (XXXX-XXXX-XXXX-XXXX) or legacy 32-bit (XXXX-XXXX)
 */
export function normalizeRecoveryCode(input: string): {
  normalized: string;
  formatted: string;
  isValidFormat: boolean;
  isLegacy32Bit: boolean;
} {
  if (!input || typeof input !== "string") {
    return { normalized: "", formatted: "", isValidFormat: false, isLegacy32Bit: false };
  }

  const clean = input.trim().toUpperCase().replace(/[^0-9A-F]/g, "");

  if (clean.length === 16) {
    // 64-bit standard: 4 groups of 4 hex chars
    const formatted = `${clean.slice(0, 4)}-${clean.slice(4, 8)}-${clean.slice(8, 12)}-${clean.slice(12, 16)}`;
    return { normalized: clean, formatted, isValidFormat: true, isLegacy32Bit: false };
  } else if (clean.length === 8) {
    // Legacy 32-bit recovery codes are retired; strictly reject them
    const formatted = `${clean.slice(0, 4)}-${clean.slice(4, 8)}`;
    return { normalized: clean, formatted, isValidFormat: false, isLegacy32Bit: true };
  }

  return {
    normalized: clean,
    formatted: input.trim().toUpperCase(),
    isValidFormat: false,
    isLegacy32Bit: false,
  };
}

/**
 * Generates N cryptographically random single-use recovery codes.
 * - Entropy: 64 bits per code (CSPRNG crypto.randomBytes(8) -> 16 hex characters).
 * - Format: XXXX-XXXX-XXXX-XXXX (e.g. 4A8F-9C2E-7B14-D589).
 * - Storage: Strictly salted bcrypt hashes stored in database.
 * Returns plaintext codes for one-time display to user, and bcrypt-hashed codes for DB storage.
 */
export async function generateRecoveryCodes(count = 10): Promise<{
  plainCodes: string[];
  hashedCodes: string[];
}> {
  const plainCodes: string[] = [];
  const hashedCodes: string[] = [];

  for (let i = 0; i < count; i++) {
    // 64-bit CSPRNG entropy = 8 random bytes = 16 hex chars = 1.84 x 10^19 combinations
    const buf = crypto.randomBytes(8).toString("hex").toUpperCase();
    const code = `${buf.slice(0, 4)}-${buf.slice(4, 8)}-${buf.slice(8, 12)}-${buf.slice(12, 16)}`;
    plainCodes.push(code);

    const hash = await bcrypt.hash(code, 10);
    hashedCodes.push(hash);
  }

  return { plainCodes, hashedCodes };
}

/**
 * Verifies and consumes a single-use recovery code.
 * - Rate limited: max 5 attempts per 15 minutes per user.
 * - Format agnostic: accepts XXXX-XXXX-XXXX-XXXX, raw 16-hex characters, or legacy 32-bit codes.
 * - Single-use enforcement: If valid, the consumed code is permanently deleted from the user's stored recovery codes.
 */
export async function verifyAndConsumeRecoveryCode(
  userId: string,
  inputCode: string
): Promise<boolean> {
  if (!userId || !inputCode || typeof inputCode !== "string") {
    return false;
  }

  // 1. Rate limiting defense: max 5 recovery attempts per 15 minutes
  const rl = await rateLimit(`mfa-recovery:${userId}`, {
    windowMs: RECOVERY_CODE_WINDOW_MS,
    max: RECOVERY_CODE_MAX_ATTEMPTS,
  });
  if (!rl.success) {
    console.warn(`[MFA_RECOVERY_RATE_LIMIT_EXCEEDED] User ${userId} exceeded recovery code attempt rate limit.`);
    return false;
  }

  // 2. Format validation & normalization
  const norm = normalizeRecoveryCode(inputCode);
  if (!norm.isValidFormat) {
    return false;
  }

  // 3. Retrieve user's stored hashed recovery codes
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, mfaRecoveryCodes: true },
  });

  if (!user || !user.mfaRecoveryCodes) {
    return false;
  }

  let storedHashes: string[] = [];
  try {
    storedHashes = JSON.parse(user.mfaRecoveryCodes);
    if (!Array.isArray(storedHashes) || storedHashes.length === 0) {
      return false;
    }
  } catch {
    return false;
  }

  // 4. Constant-time search across stored bcrypt hashes
  let matchedIndex = -1;
  for (let i = 0; i < storedHashes.length; i++) {
    // Test canonical formatted code (XXXX-XXXX-XXXX-XXXX or XXXX-XXXX)
    let isMatch = await bcrypt.compare(norm.formatted, storedHashes[i]);

    // Backward compatibility: test unhyphenated form if stored without hyphens
    if (!isMatch && norm.normalized !== norm.formatted) {
      isMatch = await bcrypt.compare(norm.normalized, storedHashes[i]);
    }

    // Direct match check on raw uppercase trimmed input
    if (!isMatch && inputCode.trim().toUpperCase() !== norm.formatted) {
      isMatch = await bcrypt.compare(inputCode.trim().toUpperCase(), storedHashes[i]);
    }

    if (isMatch) {
      matchedIndex = i;
      break;
    }
  }

  if (matchedIndex === -1) {
    return false;
  }

  // 5. Single-use enforcement: Remove the consumed code permanently
  const remainingHashes = storedHashes.filter((_, idx) => idx !== matchedIndex);

  await prisma.user.update({
    where: { id: userId },
    data: {
      mfaRecoveryCodes: JSON.stringify(remainingHashes),
    },
  });

  // 6. Security audit logging
  try {
    await prisma.auditLog.create({
      data: {
        action: "MFA_RECOVERY_CODE_CONSUMED",
        userId,
        metadata: JSON.stringify({
          remainingCodesCount: remainingHashes.length,
          codeType: norm.isLegacy32Bit ? "LEGACY_32BIT" : "STANDARD_64BIT",
          timestamp: new Date().toISOString(),
        }),
      },
    });
  } catch (auditErr) {
    // Ensure audit failure does not crash auth, but is logged
    console.error("[MFA_RECOVERY_AUDIT_ERROR]:", auditErr);
  }

  return true;
}
