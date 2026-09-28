import crypto from "crypto";

/**
 * Generates a cryptographically random, human-readable Order or Receipt ID.
 * Example formats: EDC-SUB-7K29P4 or EDC-PAY-8X3M9L
 */
export function generateOrderNumber(prefix: "EDC-SUB" | "EDC-PAY" | "EDC-ORD" | "EDC-TOP" | "EDC-MEM" = "EDC-SUB"): string {
  const chars = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // 32 characters, no ambiguous 0/O or 1/I
  const bytes = crypto.randomBytes(6);
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars[bytes[i] % chars.length];
  }
  return `${prefix}-${code}`;
}
