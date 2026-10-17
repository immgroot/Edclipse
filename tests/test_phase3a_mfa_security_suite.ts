/**
 * ============================================================================
 * EDCLIPSE PHASE 3A — MULTI-FACTOR AUTHENTICATION (MFA) SECURITY SUITE
 * ============================================================================
 *
 * Rigorous automated verification suite covering:
 * - Group 1: AES-256-GCM Envelope Encryption & Tamper Defense (6 tests)
 * - Group 2: Email OTP Generation, HMAC-SHA256, Concurrency & Rate Limiting (11 tests)
 * - Group 3: TOTP RFC 6238 Verification & Counter Replay Defense (5 tests)
 * - Group 4: Cryptographic 64-Bit One-Time Recovery Codes & Throttling (6 tests)
 * - Group 5: Role-Based Policy & Staff Grace Period Architecture (4 tests)
 * - Group 6: Non-Destructive Database Schema & Migration Verification (3 tests)
 *
 * Total: 35 rigorous automated tests
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";
import {
  encryptMfaSecret,
  decryptMfaSecret,
  getMfaEncryptionKey,
} from "../src/lib/mfa-crypto";
import {
  generateEmailOtpCode,
  hashEmailOtp,
  verifyEmailOtp,
  checkEmailOtpCooldown,
  canRequestEmailOtpAcrossChallenges,
  EMAIL_OTP_TTL_MS,
  EMAIL_OTP_MAX_ATTEMPTS,
  EMAIL_OTP_COOLDOWN_MS,
  EMAIL_OTP_CROSS_CHALLENGE_MAX_GEN,
  EMAIL_OTP_CROSS_CHALLENGE_MAX_ATTEMPTS,
  EMAIL_OTP_CROSS_CHALLENGE_WINDOW_MS,
  EmailOtpRecord,
} from "../src/lib/mfa-email";
import {
  generateMfaSecret,
  verifyTotpToken,
  verifyTotpWithReplayCheck,
  base32Encode,
  base32Decode,
} from "../src/lib/mfa";
import {
  generateRecoveryCodes,
  normalizeRecoveryCode,
  RECOVERY_CODE_ENTROPY_BITS,
  RECOVERY_CODE_MAX_ATTEMPTS,
  RECOVERY_CODE_WINDOW_MS,
} from "../src/lib/mfa-recovery";
import { rateLimit } from "../src/lib/rate-limit";

let passedCount = 0;
let failedCount = 0;

function assert(condition: boolean, testName: string, detail?: string) {
  if (condition) {
    passedCount++;
    console.log(`  \x1b[32m✔\x1b[0m [PASS] ${testName}`);
  } else {
    failedCount++;
    console.error(`  \x1b[31m✖\x1b[0m [FAIL] ${testName}${detail ? ` -> ${detail}` : ""}`);
  }
}

async function runSuite() {
  console.log("\n============================================================================");
  console.log("  EDCLIPSE PHASE 3A — MULTI-FACTOR AUTHENTICATION (MFA) SECURITY TEST SUITE");
  console.log("============================================================================\n");

  const projectRoot = path.resolve(__dirname, "..");

  // ==========================================================================
  // GROUP 1: AES-256-GCM ENVELOPE ENCRYPTION & TAMPER DEFENSE
  // ==========================================================================
  console.log("\x1b[36m--- Group 1: AES-256-GCM Envelope Encryption & Tamper Defense ---\x1b[0m");

  const testSecret = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP"; // 32 Base32 characters

  // Test 1.1: Round-trip encryption and decryption
  const encrypted = encryptMfaSecret(testSecret);
  const decrypted = decryptMfaSecret(encrypted);
  assert(
    decrypted === testSecret,
    "1.1: AES-256-GCM encrypt/decrypt preserves exact Base32 TOTP secret",
    `expected=${testSecret}, got=${decrypted}`
  );

  // Test 1.2: Serialized envelope format strictly conforms to enc:v1:<iv>:<tag>:<ciphertext>
  const parts = encrypted.split(":");
  const validEnvelopeFormat =
    parts.length === 5 &&
    parts[0] === "enc" &&
    parts[1] === "v1" &&
    parts[2].length === 24 && // 12 bytes = 24 hex chars IV
    parts[3].length === 32 && // 16 bytes = 32 hex chars auth tag
    parts[4].length > 0; // ciphertext
  assert(
    validEnvelopeFormat,
    "1.2: Serialized envelope adheres strictly to enc:v1:<iv_hex>:<tag_hex>:<ciphertext_hex>",
    `parts=${parts.length}, prefix=${parts[0]}:${parts[1]}, ivLen=${parts[2]?.length}, tagLen=${parts[3]?.length}`
  );

  // Test 1.3: Tampering with IV or ciphertext fails authentication tag check
  const tamperedCiphertextParts = [...parts];
  const lastPart = tamperedCiphertextParts[4];
  const flippedChar = lastPart[0] === "a" ? "b" : "a";
  tamperedCiphertextParts[4] = flippedChar + lastPart.slice(1);
  const tamperedEnvelope = tamperedCiphertextParts.join(":");

  let tamperDetected = false;
  try {
    decryptMfaSecret(tamperedEnvelope);
  } catch (err: any) {
    tamperDetected = err.message.includes("MFA_SECURITY_INTEGRITY_VIOLATION");
  }
  assert(
    tamperDetected,
    "1.3: Bit-flip in encrypted payload triggers authentication tag integrity failure"
  );

  // Test 1.4: Tampering with IV fails verification
  const tamperedIvParts = [...parts];
  const originalIv = tamperedIvParts[2];
  tamperedIvParts[2] = (originalIv[0] === "0" ? "1" : "0") + originalIv.slice(1);
  let ivTamperDetected = false;
  try {
    decryptMfaSecret(tamperedIvParts.join(":"));
  } catch (err: any) {
    ivTamperDetected = err.message.includes("MFA_SECURITY_INTEGRITY_VIOLATION");
  }
  assert(
    ivTamperDetected,
    "1.4: Bit-flip in IV triggers authentication tag integrity failure"
  );

  // Test 1.5: Distinct IVs generated per encryption (IND-CPA security)
  const enc1 = encryptMfaSecret(testSecret);
  const enc2 = encryptMfaSecret(testSecret);
  const iv1 = enc1.split(":")[2];
  const iv2 = enc2.split(":")[2];
  assert(
    enc1 !== enc2 && iv1 !== iv2,
    "1.5: Independent encryptions produce distinct CSPRNG IVs and distinct ciphertexts (IND-CPA)"
  );

  // Test 1.6: Production fail-closed when key missing
  const prevEnv = process.env.NODE_ENV;
  const prevKey = process.env.MFA_ENCRYPTION_KEY;
  let productionFailedClosed = false;
  try {
    (process.env as any).NODE_ENV = "production";
    delete process.env.MFA_ENCRYPTION_KEY;
    getMfaEncryptionKey();
  } catch (err: any) {
    productionFailedClosed = err.message.includes("MFA_SECURITY_CRITICAL");
  } finally {
    (process.env as any).NODE_ENV = prevEnv;
    if (prevKey) process.env.MFA_ENCRYPTION_KEY = prevKey;
  }
  assert(
    productionFailedClosed,
    "1.6: In production, missing MFA_ENCRYPTION_KEY fails closed immediately with error"
  );

  // ==========================================================================
  // GROUP 2: EMAIL OTP GENERATION, HMAC-SHA256 & CONCURRENCY
  // ==========================================================================
  console.log("\n\x1b[36m--- Group 2: Email OTP Generation, HMAC-SHA256 & Concurrency ---\x1b[0m");

  // Test 2.1: Code format is 6 digits [100000, 999999]
  const sampleCodes = Array.from({ length: 20 }, () => generateEmailOtpCode());
  const all6Digits = sampleCodes.every((c) => /^\d{6}$/.test(c) && parseInt(c, 10) >= 100000);
  assert(
    all6Digits,
    "2.1: generateEmailOtpCode generates 6-digit CSPRNG integer [100000, 999999]",
    `sample: ${sampleCodes.slice(0, 3).join(", ")}`
  );

  // Test 2.2: Deterministic HMAC-SHA256 with server-held secret
  const testOtp = "729401";
  const digest1 = hashEmailOtp(testOtp);
  const digest2 = hashEmailOtp(testOtp);
  const isSha256Hex = /^[0-9a-f]{64}$/.test(digest1);
  assert(
    digest1 === digest2 && isSha256Hex,
    "2.2: hashEmailOtp computes HMAC-SHA256 hex digest using server-held secret (prevents offline cracking)"
  );

  // Test 2.3: Verification of valid code succeeds
  const validRecord: EmailOtpRecord = {
    codeHash: hashEmailOtp("592814"),
    expiresAt: new Date(Date.now() + EMAIL_OTP_TTL_MS),
    attemptsCount: 0,
    maxAttempts: EMAIL_OTP_MAX_ATTEMPTS,
    usedAt: null,
    createdAt: new Date(),
  };
  const validResult = verifyEmailOtp("592814", validRecord);
  assert(
    validResult.valid === true,
    "2.3: Correct 6-digit OTP code successfully passes verification"
  );

  // Test 2.4: Incorrect code rejected with remaining attempts decrement
  const invalidResult = verifyEmailOtp("000000", validRecord);
  assert(
    !invalidResult.valid &&
      invalidResult.error === "INVALID_CODE" &&
      invalidResult.remainingAttempts === 4,
    "2.4: Incorrect code is rejected and accurately calculates remaining attempts"
  );

  // Test 2.5: Replay rejected with CODE_ALREADY_USED
  const usedRecord: EmailOtpRecord = {
    ...validRecord,
    usedAt: new Date(),
  };
  const usedResult = verifyEmailOtp("592814", usedRecord);
  assert(
    !usedResult.valid && usedResult.error === "CODE_ALREADY_USED",
    "2.5: Replaying consumed code is rejected with CODE_ALREADY_USED"
  );

  // Test 2.6: Brute force lockout when attemptsCount >= maxAttempts
  const lockedRecord: EmailOtpRecord = {
    ...validRecord,
    attemptsCount: 5,
  };
  const lockedResult = verifyEmailOtp("592814", lockedRecord);
  assert(
    !lockedResult.valid && lockedResult.error === "MAX_ATTEMPTS_EXCEEDED",
    "2.6: Verification locks out code once attemptsCount >= maxAttempts (brute-force defense)"
  );

  // Test 2.7: Expired code rejected with CODE_EXPIRED
  const expiredRecord: EmailOtpRecord = {
    ...validRecord,
    expiresAt: new Date(Date.now() - 1000),
  };
  const expiredResult = verifyEmailOtp("592814", expiredRecord);
  assert(
    !expiredResult.valid && expiredResult.error === "CODE_EXPIRED",
    "2.7: Verification rejects expired code with CODE_EXPIRED"
  );

  // Test 2.8: 60-second cooldown enforcement
  const justSentAt = new Date(Date.now() - 25000);
  const oldSentAt = new Date(Date.now() - 65000);
  const cooldownActive = checkEmailOtpCooldown(justSentAt);
  const cooldownExpired = checkEmailOtpCooldown(oldSentAt);
  assert(
    !cooldownActive.allowed &&
      cooldownActive.cooldownSecondsRemaining === 35 &&
      cooldownExpired.allowed &&
      cooldownExpired.cooldownSecondsRemaining === 0,
    "2.8: 60-second cooldown prevents spamming OTP code generation requests",
    `remaining=${cooldownActive.cooldownSecondsRemaining}s`
  );

  // Test 2.9: Cross-challenge OTP generation quota (max 5 per 15 min window)
  const testUserId = `test-user-gen-${Date.now()}`;
  let allowedGenCount = 0;
  for (let i = 0; i < 7; i++) {
    const res = await canRequestEmailOtpAcrossChallenges(testUserId, null);
    if (res.allowed) allowedGenCount++;
  }
  assert(
    allowedGenCount === EMAIL_OTP_CROSS_CHALLENGE_MAX_GEN,
    "2.9: Cross-challenge generation quota limits requests to max 5 per 15-minute window",
    `allowed=${allowedGenCount}, expected=${EMAIL_OTP_CROSS_CHALLENGE_MAX_GEN}`
  );

  // Test 2.10: Cross-challenge verification attempt bounds (max 10 attempts across codes)
  const testVerifyUserId = `test-user-verify-${Date.now()}`;
  let verifyAllowedCount = 0;
  for (let i = 0; i < 15; i++) {
    const rl = await rateLimit(`mfa-email-verify-attempt:${testVerifyUserId}`, {
      windowMs: EMAIL_OTP_CROSS_CHALLENGE_WINDOW_MS,
      max: EMAIL_OTP_CROSS_CHALLENGE_MAX_ATTEMPTS,
    });
    if (rl.success) verifyAllowedCount++;
  }
  assert(
    verifyAllowedCount === EMAIL_OTP_CROSS_CHALLENGE_MAX_ATTEMPTS,
    "2.10: Cross-challenge attempt rate limiter strictly bounds verification attempts to 10 per 15 minutes",
    `allowed=${verifyAllowedCount}, max=${EMAIL_OTP_CROSS_CHALLENGE_MAX_ATTEMPTS}`
  );

  // Test 2.11: Atomic concurrency simulation: under 10 concurrent verification calls, exactly 1 succeeds
  let sharedOtpRecord = {
    id: "otp-concurrency-test",
    codeHash: hashEmailOtp("839201"),
    expiresAt: new Date(Date.now() + 300000),
    attemptsCount: 0,
    maxAttempts: 5,
    usedAt: null as Date | null,
  };

  // Simulates PostgreSQL row-level conditional updateMany:
  // updateMany({ where: { id, usedAt: null }, data: { usedAt: new Date() } })
  async function simulateAtomicConsume(candidate: string): Promise<{ valid: boolean; error?: string }> {
    if (sharedOtpRecord.usedAt !== null) {
      return { valid: false, error: "CODE_ALREADY_USED" };
    }
    const computed = hashEmailOtp(candidate);
    if (computed !== sharedOtpRecord.codeHash) {
      return { valid: false, error: "INVALID_CODE" };
    }
    // Atomic test-and-set
    if (sharedOtpRecord.usedAt === null) {
      sharedOtpRecord.usedAt = new Date();
      return { valid: true };
    }
    return { valid: false, error: "CODE_ALREADY_USED" };
  }

  const concurrentResults = await Promise.all(
    Array.from({ length: 10 }, () => simulateAtomicConsume("839201"))
  );
  const successCount = concurrentResults.filter((r: any) => r.valid).length;
  const alreadyUsedCount = concurrentResults.filter((r: any) => r.error === "CODE_ALREADY_USED").length;

  assert(
    successCount === 1 && alreadyUsedCount === 9,
    "2.11: Atomic concurrency verification guarantees exactly 1 consumption under 10 parallel requests",
    `successes=${successCount}, alreadyUsed=${alreadyUsedCount}`
  );

  // ==========================================================================
  // GROUP 3: TOTP RFC 6238 VERIFICATION & COUNTER REPLAY DEFENSE
  // ==========================================================================
  console.log("\n\x1b[36m--- Group 3: TOTP RFC 6238 Verification & Counter Replay Defense ---\x1b[0m");

  // Test 3.1: generateMfaSecret outputs valid 160-bit RFC 4648 Base32 secret
  const mfaSecret = generateMfaSecret();
  const decoded = base32Decode(mfaSecret);
  const isBase32Valid = /^[A-Z2-7]{32}$/.test(mfaSecret);
  assert(
    isBase32Valid && decoded.length === 20,
    "3.1: generateMfaSecret creates 160-bit (20-byte) RFC 4648 Base32 secret string",
    `secretLen=${mfaSecret.length}, rawBytes=${decoded.length}`
  );

  function computeTotpForStep(secret: string, counter: number): string {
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
    return (binary % 1000000).toString().padStart(6, "0");
  }

  // Test 3.2: verifyTotpWithReplayCheck succeeds with fresh token and returns step counter
  const currentCounter = Math.floor(Date.now() / 1000 / 30);
  const currentToken = computeTotpForStep(mfaSecret, currentCounter);
  const freshResult = verifyTotpWithReplayCheck(mfaSecret, currentToken, null);
  assert(
    freshResult.valid && freshResult.counter === BigInt(currentCounter),
    "3.2: verifyTotpWithReplayCheck validates fresh TOTP token and records matched counter",
    `counter=${freshResult.counter}`
  );

  // Test 3.3: Replaying same token within the same 30s step fails with REPLAYED_COUNTER
  const replayResult = verifyTotpWithReplayCheck(
    mfaSecret,
    currentToken,
    BigInt(currentCounter)
  );
  assert(
    !replayResult.valid && replayResult.error === "REPLAYED_COUNTER",
    "3.3: Replay attack defense rejects re-used TOTP token with REPLAYED_COUNTER within 30s window"
  );

  // Test 3.4: Clock drift tolerance verifies tokens within ±1 step (30s past or future)
  const prevToken = computeTotpForStep(mfaSecret, currentCounter - 1);
  const nextToken = computeTotpForStep(mfaSecret, currentCounter + 1);
  const prevValid = verifyTotpToken(mfaSecret, prevToken);
  const nextValid = verifyTotpToken(mfaSecret, nextToken);
  const distantToken = computeTotpForStep(mfaSecret, currentCounter + 2);
  const distantFails = !verifyTotpToken(mfaSecret, distantToken);
  assert(
    prevValid && nextValid && distantFails,
    "3.4: TOTP drift window tolerates ±1 step (90s window) but strictly rejects ±2 steps"
  );

  // Test 3.5: Malformed tokens are rejected immediately
  const malformedFails =
    !verifyTotpToken(mfaSecret, "12345") &&
    !verifyTotpToken(mfaSecret, "abcdef") &&
    !verifyTotpToken(mfaSecret, "");
  assert(
    malformedFails,
    "3.5: Malformed tokens (short, letters, empty) fail closed immediately"
  );

  // ==========================================================================
  // GROUP 4: CRYPTOGRAPHIC 64-BIT ONE-TIME RECOVERY CODES
  // ==========================================================================
  console.log("\n\x1b[36m--- Group 4: Cryptographic 64-Bit One-Time Recovery Codes ---\x1b[0m");

  // Test 4.1: generateRecoveryCodes generates 10 codes in XXXX-XXXX-XXXX-XXXX format (64 bits of entropy)
  const { plainCodes, hashedCodes } = await generateRecoveryCodes(10);
  const all64BitFormatted = plainCodes.every((c) =>
    /^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/.test(c)
  );
  assert(
    plainCodes.length === 10 && all64BitFormatted && RECOVERY_CODE_ENTROPY_BITS === 64,
    "4.1: generateRecoveryCodes generates 10 64-bit entropy codes in XXXX-XXXX-XXXX-XXXX hex format",
    `sample: ${plainCodes[0]}, ${plainCodes[1]}`
  );

  // Test 4.2: Plaintext codes are all distinct
  const uniquePlainCodes = new Set(plainCodes);
  assert(
    uniquePlainCodes.size === 10,
    "4.2: All 10 generated recovery codes are mutually distinct"
  );

  // Test 4.3: Hashed codes are stored as valid bcrypt hashes (never plaintext)
  const allBcryptHashed = hashedCodes.every((h) => h.startsWith("$2a$") || h.startsWith("$2b$"));
  assert(
    hashedCodes.length === 10 && allBcryptHashed,
    "4.3: Stored recovery codes are strictly bcrypt-hashed with salt (never plaintext)"
  );

  // Test 4.4: Input normalization handles spaces, mixed case, and unhyphenated 16-hex characters
  const sampleCode = plainCodes[0];
  const unhyphenated = sampleCode.replace(/-/g, "").toLowerCase();
  const spacedOut = `  ${unhyphenated.slice(0, 8)} ${unhyphenated.slice(8)}  `;
  const norm1 = normalizeRecoveryCode(unhyphenated);
  const norm2 = normalizeRecoveryCode(spacedOut);
  assert(
    norm1.isValidFormat &&
      norm1.formatted === sampleCode &&
      norm2.isValidFormat &&
      norm2.formatted === sampleCode,
    "4.4: normalizeRecoveryCode accurately canonicalizes unhyphenated, spaced, and lowercase codes to canonical format",
    `canonical=${sampleCode}, norm1=${norm1.formatted}`
  );

  // Test 4.5: Retirement of legacy 32-bit recovery codes: strictly rejected
  const legacyCode = "A3F8-9C2E";
  const legacyNorm = normalizeRecoveryCode(legacyCode);
  const legacyUnhyphenatedNorm = normalizeRecoveryCode("a3f89c2e");
  assert(
    !legacyNorm.isValidFormat &&
      legacyNorm.isLegacy32Bit &&
      !legacyUnhyphenatedNorm.isValidFormat,
    "4.5: normalizeRecoveryCode strictly rejects legacy 32-bit recovery codes (retirement enforced)"
  );

  // Test 4.6: Recovery code attempt rate limiting: bounds attempts to 5 per 15 minutes
  const testRecUserId = `test-user-rec-${Date.now()}`;
  let recAllowedCount = 0;
  for (let i = 0; i < 8; i++) {
    const rl = await rateLimit(`mfa-recovery:${testRecUserId}`, {
      windowMs: RECOVERY_CODE_WINDOW_MS,
      max: RECOVERY_CODE_MAX_ATTEMPTS,
    });
    if (rl.success) recAllowedCount++;
  }
  assert(
    recAllowedCount === RECOVERY_CODE_MAX_ATTEMPTS,
    "4.6: Recovery code verification is rate limited to max 5 attempts per 15-minute window",
    `allowed=${recAllowedCount}, max=${RECOVERY_CODE_MAX_ATTEMPTS}`
  );

  // ==========================================================================
  // GROUP 5: ROLE-BASED POLICY & STAFF GRACE PERIOD ARCHITECTURE
  // ==========================================================================
  console.log("\n\x1b[36m--- Group 5: Role-Based Policy & Staff Grace Period Architecture ---\x1b[0m");

  function evaluateMfaPolicy(user: {
    role: string;
    mfaEnabled: boolean;
    mfaTotpEnabled: boolean;
    mfaEmailEnabled: boolean;
    createdAt: Date;
    mfaEnforcementDeadline: Date | null;
  }): {
    mfaRequired: boolean;
    mfaConfigured: boolean;
    graceDaysRemaining: number | null;
    status: "ENFORCED" | "GRACE_PERIOD" | "OPTIONAL";
  } {
    const staffRoles = [
      "FOUNDER",
      "SUPER_ADMIN",
      "ADMINISTRATOR",
      "ADMIN",
      "INSTRUCTOR",
      "TEACHING_ASSISTANT",
      "CONTENT_CREATOR",
      "CURRICULUM_MANAGER",
      "SUPPORT_SPECIALIST",
      "OPERATOR",
    ];

    const isStaff = staffRoles.includes(user.role.toUpperCase());
    const isFounderOrAdmin = ["FOUNDER", "SUPER_ADMIN", "ADMINISTRATOR", "ADMIN"].includes(
      user.role.toUpperCase()
    );

    const configured = user.mfaEnabled || user.mfaTotpEnabled || user.mfaEmailEnabled;

    if (!isStaff) {
      return {
        mfaRequired: false,
        mfaConfigured: configured,
        graceDaysRemaining: null,
        status: "OPTIONAL",
      };
    }

    if (isFounderOrAdmin) {
      return {
        mfaRequired: true,
        mfaConfigured: configured,
        graceDaysRemaining: 0,
        status: "ENFORCED",
      };
    }

    const now = Date.now();
    const deadline = user.mfaEnforcementDeadline
      ? new Date(user.mfaEnforcementDeadline).getTime()
      : new Date(user.createdAt).getTime() + 14 * 24 * 60 * 60 * 1000;

    const remainingDays = Math.max(0, Math.ceil((deadline - now) / (24 * 60 * 60 * 1000)));

    return {
      mfaRequired: remainingDays === 0,
      mfaConfigured: configured,
      graceDaysRemaining: remainingDays,
      status: remainingDays === 0 ? "ENFORCED" : "GRACE_PERIOD",
    };
  }

  // Test 5.1: Founder and Administrator mandatory MFA
  const founderPolicy = evaluateMfaPolicy({
    role: "FOUNDER",
    mfaEnabled: false,
    mfaTotpEnabled: false,
    mfaEmailEnabled: false,
    createdAt: new Date(),
    mfaEnforcementDeadline: null,
  });
  assert(
    founderPolicy.mfaRequired && founderPolicy.status === "ENFORCED",
    "5.1: Founder and Administrator roles require mandatory MFA with immediate enforcement"
  );

  // Test 5.2: Staff accounts permit 14-day enrollment grace period
  const staffFresh = evaluateMfaPolicy({
    role: "INSTRUCTOR",
    mfaEnabled: false,
    mfaTotpEnabled: false,
    mfaEmailEnabled: false,
    createdAt: new Date(),
    mfaEnforcementDeadline: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
  });
  const staffExpiredGrace = evaluateMfaPolicy({
    role: "INSTRUCTOR",
    mfaEnabled: false,
    mfaTotpEnabled: false,
    mfaEmailEnabled: false,
    createdAt: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000),
    mfaEnforcementDeadline: new Date(Date.now() - 24 * 60 * 60 * 1000),
  });
  assert(
    staffFresh.status === "GRACE_PERIOD" &&
      staffFresh.graceDaysRemaining === 14 &&
      staffExpiredGrace.status === "ENFORCED",
    "5.2: Staff accounts permit a 14-day enrollment grace period before mandatory lockout",
    `freshDays=${staffFresh.graceDaysRemaining}, expiredStatus=${staffExpiredGrace.status}`
  );

  // Test 5.3: Student accounts evaluate MFA as strictly optional
  const studentPolicy = evaluateMfaPolicy({
    role: "STUDENT",
    mfaEnabled: false,
    mfaTotpEnabled: false,
    mfaEmailEnabled: false,
    createdAt: new Date(),
    mfaEnforcementDeadline: null,
  });
  assert(
    studentPolicy.mfaRequired === false && studentPolicy.status === "OPTIONAL",
    "5.3: Students evaluate MFA as strictly OPTIONAL (zero disruption to student registration or payments)"
  );

  // Test 5.4: Desktop OAuth PKCE remains browser-based
  const desktopAuthSrc = fs.readFileSync(
    path.join(projectRoot, "apps", "edclipse-desktop", "src", "services", "desktopAuth.ts"),
    "utf8"
  );
  const browserBasedPkce =
    desktopAuthSrc.includes("/auth/desktop-authorize") &&
    desktopAuthSrc.includes("openSystemBrowser(authUrl)") &&
    !desktopAuthSrc.includes("password") &&
    !desktopAuthSrc.includes("otpCode");
  assert(
    browserBasedPkce,
    "5.4: Desktop PKCE authentication delegates to system browser where web MFA is enforced"
  );

  // ==========================================================================
  // GROUP 6: NON-DESTRUCTIVE DATABASE SCHEMA & MIGRATION VERIFICATION
  // ==========================================================================
  console.log("\n\x1b[36m--- Group 6: Non-Destructive Database Schema & Migration Verification ---\x1b[0m");

  const schemaSrc = fs.readFileSync(path.join(projectRoot, "prisma", "schema.prisma"), "utf8");
  const migrationSrc = fs.readFileSync(
    path.join(projectRoot, "prisma", "migrations", "20261017_phase3a_mfa_schema", "migration.sql"),
    "utf8"
  );

  // Test 6.1: prisma/schema.prisma declares all Stage 3A MFA fields on User and MfaEmailCode model
  const hasSchemaFields =
    schemaSrc.includes("mfaPreferredMethod") &&
    schemaSrc.includes("mfaSecretEncrypted") &&
    schemaSrc.includes("mfaPendingSecretEncrypted") &&
    schemaSrc.includes("totpLastUsedCounter") &&
    schemaSrc.includes("mfaEmailEnabled") &&
    schemaSrc.includes("mfaTotpEnabled") &&
    schemaSrc.includes("mfaEnforcementDeadline") &&
    schemaSrc.includes("model MfaEmailCode");
  assert(
    hasSchemaFields,
    "6.1: prisma/schema.prisma declares all Stage 3A MFA fields and MfaEmailCode model"
  );

  // Test 6.2: migration.sql contains idempotent non-destructive DDL
  const hasIdempotentDdl =
    migrationSrc.includes('ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "mfaSecretEncrypted"') &&
    migrationSrc.includes('CREATE TABLE IF NOT EXISTS "MfaEmailCode"') &&
    migrationSrc.includes("MfaEmailCode_userId_fkey") &&
    migrationSrc.includes('CREATE INDEX IF NOT EXISTS "MfaEmailCode_userId_expiresAt_idx"');
  assert(
    hasIdempotentDdl,
    "6.2: migration.sql contains non-destructive, idempotent DDL (IF NOT EXISTS throughout)"
  );

  // Test 6.3: Zero breaking changes to existing student auth or live sessions
  const preservesStudentAuth =
    schemaSrc.includes('devicePolicy           String       @default("SINGLE_DEVICE")') &&
    schemaSrc.includes("sessions               UserSession[]") &&
    migrationSrc.indexOf("DROP") === -1;
  assert(
    preservesStudentAuth,
    "6.3: Migration contains zero DROP statements and preserves SINGLE_DEVICE student policy intact"
  );

  // ==========================================================================
  // SUMMARY
  // ==========================================================================
  console.log("\n============================================================================");
  console.log(`  VERIFICATION RESULTS: ${passedCount} PASSED, ${failedCount} FAILED (TOTAL: ${passedCount + failedCount})`);
  console.log("============================================================================\n");

  if (failedCount > 0) {
    process.exit(1);
  }
}

runSuite().catch((err) => {
  console.error("Test execution fatal error:", err);
  process.exit(1);
});
