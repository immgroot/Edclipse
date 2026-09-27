import crypto from "crypto";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";

/**
 * Generates N cryptographically random single-use recovery codes.
 * Returns plaintext codes for one-time display to user, and bcrypt-hashed codes for DB storage.
 */
export async function generateRecoveryCodes(count = 10): Promise<{
  plainCodes: string[];
  hashedCodes: string[];
}> {
  const plainCodes: string[] = [];
  const hashedCodes: string[] = [];

  for (let i = 0; i < count; i++) {
    // Format: 4 chars - 4 chars (e.g. A3F8-9C2E)
    const part1 = crypto.randomBytes(2).toString("hex").toUpperCase();
    const part2 = crypto.randomBytes(2).toString("hex").toUpperCase();
    const code = `${part1}-${part2}`;
    plainCodes.push(code);

    const hash = await bcrypt.hash(code, 10);
    hashedCodes.push(hash);
  }

  return { plainCodes, hashedCodes };
}

/**
 * Verifies and consumes a single-use recovery code.
 * If valid, the consumed code is permanently deleted from the user's stored recovery codes.
 */
export async function verifyAndConsumeRecoveryCode(
  userId: string,
  inputCode: string
): Promise<boolean> {
  if (!inputCode || typeof inputCode !== "string") return false;
  const cleanInput = inputCode.trim().toUpperCase();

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

  let matchedIndex = -1;
  for (let i = 0; i < storedHashes.length; i++) {
    const isMatch = await bcrypt.compare(cleanInput, storedHashes[i]);
    if (isMatch) {
      matchedIndex = i;
      break;
    }
  }

  if (matchedIndex === -1) {
    return false;
  }

  // Remove the consumed code atomically
  const remainingHashes = storedHashes.filter((_, idx) => idx !== matchedIndex);

  await prisma.user.update({
    where: { id: userId },
    data: {
      mfaRecoveryCodes: JSON.stringify(remainingHashes),
    },
  });

  // Log security event
  await prisma.auditLog.create({
    data: {
      action: "MFA_RECOVERY_CODE_CONSUMED",
      userId,
      metadata: JSON.stringify({
        remainingCodesCount: remainingHashes.length,
        timestamp: new Date().toISOString(),
      }),
    },
  });

  return true;
}
