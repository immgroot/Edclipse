/**
 * Edclipse 7.0 — Subtitle Confirmation Token Security Service
 *
 * Implements cryptographically signed, short-lived, single-use confirmation tokens
 * for operations on shared Bunny Stream video assets.
 *
 * Cryptographic Invariants:
 * 1. HMAC-SHA256 signature generated with NEXTAUTH_SECRET.
 * 2. Short TTL (15 minutes).
 * 3. Strict Staff User Binding (prevents cross-user token exchange).
 * 4. Operation Binding (distinguishes upload vs delete).
 * 5. Language Binding (bound to target srclang).
 * 6. Video GUID Binding (bound to target Bunny video GUID).
 * 7. Lecture Association Binding (detects concurrently modified lecture links).
 * 8. Cryptographic Nonce & In-Memory Replay Protection (prevents duplicate token redemption).
 * 9. Constant-Time Signature Comparison (mitigates timing side-channel attacks).
 */

import crypto from "crypto";

export interface ConfirmationTokenPayload {
  v: number;
  vid: string;
  lids: string;
  uid: string;
  act: "upload" | "delete";
  lang: string;
  exp: number;
  nonce: string;
}

// In-memory registry for replay protection with automatic expiration cleanup
const usedConfirmationNonces = new Map<string, number>();

function cleanExpiredNonces() {
  const now = Date.now();
  for (const [nonce, exp] of usedConfirmationNonces.entries()) {
    if (now > exp) {
      usedConfirmationNonces.delete(nonce);
    }
  }
}

export const TOKEN_TTL_MS = 15 * 60 * 1000; // 15 minutes TTL

/**
 * Generates an HMAC-SHA256 confirmation token cryptographically bound to:
 * - Specific Bunny video GUID
 * - Current sorted list of all linked lecture IDs
 * - The authenticated staff member (userId)
 * - The intended operation ('upload' vs 'delete')
 * - The target caption language (srclang)
 * - 15-minute expiration timestamp
 * - Random cryptographically secure nonce (replay protection)
 */
export function generateHardenedConfirmationToken(params: {
  bunnyVideoId: string;
  lectureIds: string[];
  userId: string;
  action: "upload" | "delete";
  srclang: string;
}): string {
  cleanExpiredNonces();
  const secret = process.env.NEXTAUTH_SECRET || "edclipse-shared-guid-secret";
  const sortedIds = [...params.lectureIds].sort().join(",");
  const payload: ConfirmationTokenPayload = {
    v: 1,
    vid: params.bunnyVideoId.trim().toLowerCase(),
    lids: sortedIds,
    uid: params.userId,
    act: params.action,
    lang: params.srclang.trim().toLowerCase(),
    exp: Date.now() + TOKEN_TTL_MS,
    nonce: crypto.randomBytes(8).toString("hex"),
  };

  const payloadStr = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto.createHmac("sha256", secret).update(payloadStr).digest("base64url");
  return `v1.${payloadStr}.${signature}`;
}

/**
 * Validates a hardened HMAC-SHA256 confirmation token against current server state.
 */
export function validateHardenedConfirmationToken(params: {
  token: string;
  bunnyVideoId: string;
  lectureIds: string[];
  userId: string;
  action: "upload" | "delete";
  srclang: string;
}): { valid: boolean; reason?: string; code?: string } {
  cleanExpiredNonces();
  if (!params.token || typeof params.token !== "string") {
    return { valid: false, reason: "Confirmation token is missing.", code: "STALE_SHARED_CONFIRMATION" };
  }

  const parts = params.token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") {
    return { valid: false, reason: "Invalid confirmation token format or outdated version.", code: "STALE_SHARED_CONFIRMATION" };
  }

  const [, payloadStr, signature] = parts;
  const secret = process.env.NEXTAUTH_SECRET || "edclipse-shared-guid-secret";
  const expectedSig = crypto.createHmac("sha256", secret).update(payloadStr).digest("base64url");

  // Constant-time signature comparison to prevent timing side-channels
  const sigBuf = Buffer.from(signature);
  const expectedSigBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedSigBuf.length || !crypto.timingSafeEqual(sigBuf, expectedSigBuf)) {
    return { valid: false, reason: "Invalid confirmation token signature.", code: "STALE_SHARED_CONFIRMATION" };
  }

  let payload: ConfirmationTokenPayload;
  try {
    payload = JSON.parse(Buffer.from(payloadStr, "base64url").toString("utf8"));
  } catch {
    return { valid: false, reason: "Malformed confirmation token payload.", code: "STALE_SHARED_CONFIRMATION" };
  }

  // 1. Expiration check (15 minutes)
  if (Date.now() > payload.exp) {
    return { valid: false, reason: "Confirmation token has expired. Please review and confirm again.", code: "CONFIRMATION_TOKEN_EXPIRED" };
  }

  // 2. Staff user binding
  if (payload.uid !== params.userId) {
    return { valid: false, reason: "Confirmation token was issued to a different staff member.", code: "CONFIRMATION_TOKEN_USER_MISMATCH" };
  }

  // 3. Action binding ('upload' vs 'delete')
  if (payload.act !== params.action) {
    return { valid: false, reason: `Confirmation token action mismatch (token: ${payload.act}, requested: ${params.action}).`, code: "CONFIRMATION_TOKEN_ACTION_MISMATCH" };
  }

  // 4. Language binding ('en', 'ar', etc.)
  if (payload.lang !== params.srclang.trim().toLowerCase()) {
    return { valid: false, reason: `Confirmation token language mismatch (token: ${payload.lang}, requested: ${params.srclang}).`, code: "CONFIRMATION_TOKEN_LANGUAGE_MISMATCH" };
  }

  // 5. Video GUID binding
  if (payload.vid !== params.bunnyVideoId.trim().toLowerCase()) {
    return { valid: false, reason: "Confirmation token video ID mismatch.", code: "CONFIRMATION_TOKEN_VIDEO_MISMATCH" };
  }

  // 6. Linked lecture set binding (stale lecture association detection)
  const currentSortedIds = [...params.lectureIds].sort().join(",");
  if (payload.lids !== currentSortedIds) {
    return { valid: false, reason: "The list of lectures linked to this video has changed. Please review and confirm again.", code: "STALE_SHARED_CONFIRMATION" };
  }

  // 7. Replay protection
  if (usedConfirmationNonces.has(payload.nonce)) {
    return { valid: false, reason: "Confirmation token has already been redeemed.", code: "CONFIRMATION_TOKEN_ALREADY_USED" };
  }

  return { valid: true };
}

/**
 * Marks a token's nonce as consumed to prevent replay attacks.
 */
export function markConfirmationTokenUsed(token: string) {
  try {
    const parts = token.split(".");
    if (parts.length === 3) {
      const payload: ConfirmationTokenPayload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
      if (payload.nonce && payload.exp) {
        usedConfirmationNonces.set(payload.nonce, payload.exp);
      }
    }
  } catch {}
}
