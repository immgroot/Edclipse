/**
 * ============================================================================
 * EDCLIPSE 7.0 — MFA SECRET ENCRYPTION ENGINE (AES-256-GCM)
 * ============================================================================
 *
 * Implements authenticated envelope encryption at rest for sensitive TOTP secrets.
 *
 * Security Invariants:
 * 1. Protocol: AES-256-GCM with 96-bit CSPRNG IV and 128-bit authentication tag.
 * 2. Envelope format: `enc:v1:<iv_hex>:<tag_hex>:<ciphertext_hex>`.
 * 3. Fail Closed: If `MFA_ENCRYPTION_KEY` is missing in production, fails immediately.
 * 4. Tamper Evident: Modifying any ciphertext, IV, or tag byte fails verification.
 */

import crypto from "crypto";

const ENVELOPE_PREFIX = "enc:v1";
const IV_LENGTH_BYTES = 12; // 96-bit IV recommended for AES-GCM
const AUTH_TAG_LENGTH_BYTES = 16; // 128-bit authentication tag

// Hermetic fallback key strictly for unit testing and local development
const DEV_TEST_FALLBACK_KEY_HEX = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

/**
 * Resolves the 256-bit encryption key with strict fail-closed production semantics.
 */
export function getMfaEncryptionKey(): Buffer {
  const envKey = process.env.MFA_ENCRYPTION_KEY?.trim();

  if (envKey) {
    // Key can be supplied as 64-char hex string (32 bytes) or raw 32-byte string
    if (envKey.length === 64 && /^[0-9a-fA-F]+$/.test(envKey)) {
      return Buffer.from(envKey, "hex");
    }
    if (Buffer.byteLength(envKey, "utf8") === 32) {
      return Buffer.from(envKey, "utf8");
    }
    throw new Error(
      "MFA_SECURITY_CRITICAL: MFA_ENCRYPTION_KEY must be exactly 32 bytes (or 64 hexadecimal characters)."
    );
  }

  // Strict Production Enforcement: Never fall back to dev key in production
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "MFA_SECURITY_CRITICAL: MFA_ENCRYPTION_KEY is unset in production. System is failing closed."
    );
  }

  // Non-production (dev/test) deterministic fallback
  return Buffer.from(DEV_TEST_FALLBACK_KEY_HEX, "hex");
}

/**
 * Encrypts a plaintext MFA secret (Base32 string) using AES-256-GCM.
 *
 * @param plaintext - The raw Base32 TOTP secret string.
 * @returns Serialized encrypted envelope: `enc:v1:<iv_hex>:<tag_hex>:<ciphertext_hex>`
 */
export function encryptMfaSecret(plaintext: string): string {
  if (!plaintext || typeof plaintext !== "string") {
    throw new Error("MFA_ENCRYPTION_ERROR: Plaintext secret is required for encryption.");
  }

  const key = getMfaEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH_BYTES);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv, {
    authTagLength: AUTH_TAG_LENGTH_BYTES,
  });

  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);

  const authTag = cipher.getAuthTag();

  return `${ENVELOPE_PREFIX}:${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

/**
 * Decrypts an encrypted envelope string back into plaintext using AES-256-GCM.
 * Validates authentication tag to detect any tampering or bit flips.
 *
 * @param envelope - Serialized string in `enc:v1:<iv_hex>:<tag_hex>:<ciphertext_hex>` format.
 * @returns The decrypted raw Base32 secret string.
 */
export function decryptMfaSecret(envelope: string): string {
  if (!envelope || typeof envelope !== "string") {
    throw new Error("MFA_DECRYPTION_ERROR: Encrypted envelope string is required.");
  }

  const parts = envelope.split(":");
  if (parts.length !== 5 || parts[0] !== "enc" || parts[1] !== "v1") {
    throw new Error(
      "MFA_DECRYPTION_ERROR: Invalid envelope format. Expected enc:v1:<iv>:<tag>:<ciphertext>."
    );
  }

  const [, , ivHex, tagHex, ciphertextHex] = parts;

  if (
    ivHex.length !== IV_LENGTH_BYTES * 2 ||
    tagHex.length !== AUTH_TAG_LENGTH_BYTES * 2 ||
    ciphertextHex.length === 0
  ) {
    throw new Error("MFA_DECRYPTION_ERROR: Envelope components have invalid lengths.");
  }

  const key = getMfaEncryptionKey();
  const iv = Buffer.from(ivHex, "hex");
  const authTag = Buffer.from(tagHex, "hex");
  const ciphertext = Buffer.from(ciphertextHex, "hex");

  try {
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv, {
      authTagLength: AUTH_TAG_LENGTH_BYTES,
    });
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);

    return decrypted.toString("utf8");
  } catch (err: any) {
    throw new Error(
      "MFA_SECURITY_INTEGRITY_VIOLATION: Authentication tag verification failed or ciphertext corrupted."
    );
  }
}
