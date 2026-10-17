import crypto from "crypto";

const BASE32_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/**
 * Encodes a buffer into a Base32 string (RFC 4648)
 */
export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";

  for (let i = 0; i < buffer.length; i++) {
    value = (value << 8) | buffer[i];
    bits += 8;

    while (bits >= 5) {
      output += BASE32_CHARS[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_CHARS[(value << (5 - bits)) & 31];
  }

  return output;
}

/**
 * Decodes a Base32 string into a Buffer
 */
export function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/=+$/, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_CHARS.indexOf(clean[i]);
    if (idx === -1) continue;

    value = (value << 5) | idx;
    bits += 5;

    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}

/**
 * Generates a cryptographically random 160-bit Base32 secret for TOTP (Google Authenticator, 1Password, etc.)
 */
export function generateMfaSecret(): string {
  const buffer = crypto.randomBytes(20);
  return base32Encode(buffer);
}

import { generateQrSvg, generateQrDataUrl } from "./qr-generator";

/**
 * Generates the standard otpauth:// URI for QR code generators
 */
export function getMfaOtpAuthUrl({
  secret,
  accountName,
  issuer = "Edclipse",
}: {
  secret: string;
  accountName: string;
  issuer?: string;
}): string {
  const encodedIssuer = encodeURIComponent(issuer);
  const encodedAccount = encodeURIComponent(accountName);
  return `otpauth://totp/${encodedIssuer}:${encodedAccount}?secret=${secret}&issuer=${encodedIssuer}&algorithm=SHA1&digits=6&period=30`;
}

/**
 * Generates both raw SVG and data URL QR codes for TOTP setup
 */
export function generateMfaQrCode(otpAuthUrl: string): { svg: string; dataUrl: string } {
  return {
    svg: generateQrSvg(otpAuthUrl, 220),
    dataUrl: generateQrDataUrl(otpAuthUrl, 220),
  };
}

/**
 * Computes a TOTP code for a given secret at time step T
 */
function computeTotp(secret: string, counter: number): string {
  const key = base32Decode(secret);
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigInt64BE(BigInt(counter));

  const hmac = crypto.createHmac("sha1", key);
  hmac.update(counterBuffer);
  const digest = hmac.digest();

  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);

  const otp = (binary % 1000000).toString().padStart(6, "0");
  return otp;
}

/**
 * Verifies a 6-digit TOTP code with ±1 step (90 second window) to tolerate client clock drift
 */
export function verifyTotpToken(secret: string, token: string): boolean {
  if (!secret || !token) return false;
  const cleanToken = token.trim().replace(/\s+/g, "");
  if (cleanToken.length !== 6 || !/^\d{6}$/.test(cleanToken)) return false;

  const currentCounter = Math.floor(Date.now() / 1000 / 30);

  // Check current window, previous window (-30s), and next window (+30s)
  for (let delta = -1; delta <= 1; delta++) {
    const expected = computeTotp(secret, currentCounter + delta);
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(cleanToken))) {
      return true;
    }
  }

  return false;
}

export interface TotpVerificationResult {
  valid: boolean;
  counter?: bigint;
  error?: "INVALID_TOKEN" | "REPLAYED_COUNTER";
}

/**
 * Verifies TOTP token with ±1 window and enforces counter monotonic advancement
 * to prevent replay attacks within the 30-second time window.
 */
export function verifyTotpWithReplayCheck(
  secret: string,
  token: string,
  lastUsedCounter?: bigint | number | null
): TotpVerificationResult {
  if (!secret || !token) return { valid: false, error: "INVALID_TOKEN" };
  const cleanToken = token.trim().replace(/\s+/g, "");
  if (cleanToken.length !== 6 || !/^\d{6}$/.test(cleanToken)) {
    return { valid: false, error: "INVALID_TOKEN" };
  }

  const currentCounter = Math.floor(Date.now() / 1000 / 30);
  const lastCounterBigInt =
    lastUsedCounter !== undefined && lastUsedCounter !== null
      ? BigInt(lastUsedCounter)
      : null;

  for (let delta = -1; delta <= 1; delta++) {
    const stepCounter = BigInt(currentCounter + delta);
    const expected = computeTotp(secret, Number(stepCounter));
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(cleanToken))) {
      if (lastCounterBigInt !== null && stepCounter <= lastCounterBigInt) {
        return { valid: false, error: "REPLAYED_COUNTER" };
      }
      return { valid: true, counter: stepCounter };
    }
  }

  return { valid: false, error: "INVALID_TOKEN" };
}

