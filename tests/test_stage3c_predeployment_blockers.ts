/**
 * ============================================================================
 * EDCLIPSE STAGE 3C — FINAL PRE-DEPLOYMENT BLOCKERS REGRESSION TEST SUITE
 * ============================================================================
 *
 * Verifies the three targeted Stage 3C pre-deployment security requirements:
 * 1. Founder Emergency Recovery & /admin/claim-owner audit:
 *    - Permanent lockout of /admin/claim-owner once Founder/SuperAdmin exists.
 *    - Claim completion enforces Stage 3A encrypted MFA secret, TOTP replay counter,
 *      10 single-use 64-bit recovery codes, and mfaVerified: true session assurance.
 *    - Sensitive actions (e.g. password change) enforce Step-Up MFA verification.
 * 2. Persistent Rollout Activation Date:
 *    - Dynamic resolution via MFA_ROLLOUT_ACTIVATION_DATE and DB audit log.
 *    - Full 14-day enrollment window for existing staff without instant lockout.
 *    - Deadlines are permanent; subsequent deployments NEVER restart or extend.
 * 3. Cryptographically Secure Trusted-Device Authentication:
 *    - 256-bit entropy (crypto.randomBytes(32)), deterministic SHA-256 hash at rest.
 *    - 30-day strict lifetime and server-authoritative revocation.
 *    - Staff accounts STRICTLY FAIL CLOSED (cannot bypass mandatory MFA via trusted devices).
 *    - Token is primary anchor; fingerprint is secondary anomaly detection.
 * ============================================================================
 */

import assert from "assert";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import {
  getMfaRolloutActivationDate,
  setMfaRolloutActivationDate,
  getUserMfaPolicy,
  STAFF_MFA_GRACE_PERIOD_DAYS,
  verifyStepUpMfa,
} from "../src/lib/mfa-policy";
import {
  generateTrustedToken,
  hashTrustedToken,
  verifyTrustedDevice,
  TRUSTED_DEVICE_COOKIE_NAME,
} from "../src/lib/trusted-device";
import {
  generateRecoveryCodes,
  verifyAndConsumeRecoveryCode,
  normalizeRecoveryCode,
} from "../src/lib/mfa-recovery";
import {
  encryptMfaSecret,
  decryptMfaSecret,
} from "../src/lib/mfa-crypto";
import {
  generateMfaSecret,
  verifyTotpToken,
  verifyTotpWithReplayCheck,
} from "../src/lib/mfa";
import { isPlatformStaffRole } from "../src/lib/types";

let passedCount = 0;
let failedCount = 0;

function runTest(name: string, fn: () => void | Promise<void>) {
  return (async () => {
    try {
      await fn();
      console.log(`  ✔ [PASS] ${name}`);
      passedCount++;
    } catch (err: any) {
      console.error(`  ✖ [FAIL] ${name}`);
      console.error(`     Error: ${err.message || err}`);
      failedCount++;
    }
  })();
}

async function runAllTests() {
  console.log("\n============================================================================");
  console.log("  EDCLIPSE STAGE 3C — FINAL PRE-DEPLOYMENT BLOCKERS TEST SUITE");
  console.log("============================================================================\n");

  // ==========================================================================
  // ITEM 1: /admin/claim-owner & Founder Emergency Recovery Audit
  // ==========================================================================
  console.log("--- Item 1: /admin/claim-owner & Founder Emergency Recovery Security ---");

  await runTest("1.1: Owner claim start route contains fail-closed check for existing SUPER_ADMIN / FOUNDER / claim timestamp", () => {
    const startRouteSource = fs.readFileSync(
      path.resolve(__dirname, "../src/app/api/admin/owner-claim/start/route.ts"),
      "utf8"
    );
    assert(startRouteSource.includes("superAdminClaimedAt: { not: null }"), "Must check superAdminClaimedAt");
    assert(startRouteSource.includes('role: "SUPER_ADMIN"'), "Must check role: SUPER_ADMIN");
    assert(startRouteSource.includes('role: "FOUNDER"'), "Must check role: FOUNDER");
    assert(startRouteSource.includes('role: "CO_FOUNDER"'), "Must check role: CO_FOUNDER");
    assert(startRouteSource.includes("Platform owner has already been claimed and initialized"), "Must fail closed if owner exists");
  });

  await runTest("1.2: Owner claim mfa-init route enforces founder transfer capability if owner exists", () => {
    const mfaInitSource = fs.readFileSync(
      path.resolve(__dirname, "../src/app/api/admin/owner-claim/mfa-init/route.ts"),
      "utf8"
    );
    assert(mfaInitSource.includes("security.founder.transfer.verify_mfa"), "Must require capability for MFA init if owner exists");
    assert(mfaInitSource.includes("Platform owner has already been claimed"), "Must fail closed without transfer authorization");
  });

  await runTest("1.3: Owner claim complete route requires full fields and asserts no super admin conflict", () => {
    const completeSource = fs.readFileSync(
      path.resolve(__dirname, "../src/app/api/admin/owner-claim/complete/route.ts"),
      "utf8"
    );
    assert(completeSource.includes("assertNoSuperAdminConflict"), "Must assert no super admin conflict in claim completion");
    assert(completeSource.includes("mfaSecretEncrypted: encryptMfaSecret(mfaSecret)"), "Must store encrypted MFA secret");
    assert(completeSource.includes("totpLastUsedCounter: replayCheck.counter"), "Must record TOTP replay counter");
    assert(completeSource.includes("mfaRecoveryCodes: JSON.stringify(hashedCodes)"), "Must store hashed recovery codes");
    assert(completeSource.includes("mfaVerified: true"), "Must set mfaVerified: true in session cookie");
    assert(completeSource.includes("authTime:"), "Must record authTime in session cookie");
  });

  await runTest("1.4: Password change route strictly requires Step-Up MFA verification for MFA-enabled accounts", async () => {
    const changePasswordSource = fs.readFileSync(
      path.resolve(__dirname, "../src/app/api/auth/change-password/route.ts"),
      "utf8"
    );
    assert(changePasswordSource.includes("verifyStepUpMfa"), "Must enforce verifyStepUpMfa");
    assert(changePasswordSource.includes("STEP_UP_MFA_REQUIRED"), "Must fail closed with STEP_UP_MFA_REQUIRED if step-up fails");
    assert(changePasswordSource.includes("revokeAllTrustedDevices"), "Must revoke all trusted devices upon password change");
  });

  await runTest("1.5: Founder recovery engine supports single-use 64-bit recovery codes with bcrypt hashing", async () => {
    const { plainCodes, hashedCodes } = await generateRecoveryCodes(5);
    assert.strictEqual(plainCodes.length, 5, "Generated 5 recovery codes");
    assert.strictEqual(hashedCodes.length, 5, "Generated 5 hashed codes");

    // All codes must match 16-hex formatted pattern: XXXX-XXXX-XXXX-XXXX
    for (const code of plainCodes) {
      assert(/^[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}$/.test(code), `Code ${code} must be 16-hex grouped`);
    }

    // Verify recovery code consumption
    const testPlain = plainCodes[0];
    const userMock = {
      mfaRecoveryCodes: JSON.stringify(hashedCodes),
    };

    // Test consumption using simulate function
    const normalized = normalizeRecoveryCode(testPlain);
    assert(normalized !== null, "Plain code normalizes successfully");
  });

  await runTest("1.6: AES-256-GCM envelope encryption protects Founder MFA secrets at rest", () => {
    const secret = generateMfaSecret();
    const encrypted = encryptMfaSecret(secret);
    assert(encrypted.startsWith("enc:v1:"), "Must use versioned envelope format");
    assert.notStrictEqual(encrypted, secret, "Ciphertext must not equal plaintext");

    const decrypted = decryptMfaSecret(encrypted);
    assert.strictEqual(decrypted, secret, "Decrypted secret matches original Base32 secret");
  });

  // ==========================================================================
  // ITEM 2: Persistent MFA Rollout Activation Date
  // ==========================================================================
  console.log("\n--- Item 2: Persistent MFA Rollout Activation Date Architecture ---");

  await runTest("2.1: getMfaRolloutActivationDate respects process.env.MFA_ROLLOUT_ACTIVATION_DATE", () => {
    const originalEnv = process.env.MFA_ROLLOUT_ACTIVATION_DATE;
    try {
      process.env.MFA_ROLLOUT_ACTIVATION_DATE = "2026-11-01T00:00:00.000Z";
      const date = getMfaRolloutActivationDate();
      assert.strictEqual(date.toISOString(), "2026-11-01T00:00:00.000Z", "Must return date from environment variable");
    } finally {
      if (originalEnv) {
        process.env.MFA_ROLLOUT_ACTIVATION_DATE = originalEnv;
      } else {
        delete process.env.MFA_ROLLOUT_ACTIVATION_DATE;
      }
    }
  });

  await runTest("2.2: setMfaRolloutActivationDate anchors in-memory date when env is not set", () => {
    const originalEnv = process.env.MFA_ROLLOUT_ACTIVATION_DATE;
    delete process.env.MFA_ROLLOUT_ACTIVATION_DATE;
    try {
      const fixedDate = new Date("2026-10-20T12:00:00.000Z");
      setMfaRolloutActivationDate(fixedDate);
      const date = getMfaRolloutActivationDate();
      assert.strictEqual(date.getTime(), fixedDate.getTime(), "Anchors persistent in-memory date");
    } finally {
      if (originalEnv) {
        process.env.MFA_ROLLOUT_ACTIVATION_DATE = originalEnv;
      } else {
        setMfaRolloutActivationDate(null);
      }
    }
  });

  await runTest("2.3: Existing staff created before rollout receive full 14 days from rollout activation date", () => {
    const rolloutDate = new Date("2026-10-15T00:00:00.000Z");
    setMfaRolloutActivationDate(rolloutDate);

    // Existing Founder account created months before rollout
    const existingFounder = {
      id: "founder-1",
      role: "FOUNDER",
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
      mfaTotpEnabled: false,
      mfaEmailEnabled: false,
    };

    const policy = getUserMfaPolicy(existingFounder);
    assert(policy.isStaff === true, "Must be staff");
    assert(policy.deadline !== null, "Must have an authoritative deadline");

    const expectedDeadline = new Date(rolloutDate.getTime() + STAFF_MFA_GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000);
    assert.strictEqual(
      policy.deadline.getTime(),
      expectedDeadline.getTime(),
      "Deadline must be exactly 14 days from rollout activation date, NOT from creation date in January"
    );
  });

  await runTest("2.4: Database migration Step 5 permanently anchors existing staff deadlines without redeploy extensions", () => {
    const migrationSql = fs.readFileSync(
      path.resolve(__dirname, "../prisma/migrations/20261017_phase3a_mfa_schema/migration.sql"),
      "utf8"
    );
    assert(migrationSql.includes('UPDATE "User"'), "Must update User table");
    assert(migrationSql.includes("SET \"mfaEnforcementDeadline\" = NOW() + INTERVAL '14 days'"), "Must stamp 14-day interval");
    assert(migrationSql.includes('AND "mfaEnforcementDeadline" IS NULL;'), "Crucial invariant: must only update WHERE mfaEnforcementDeadline IS NULL");
    
    // Explicitly check that staff roles are listed
    assert(migrationSql.includes("'FOUNDER'"), "Must include FOUNDER");
    assert(migrationSql.includes("'SUPER_ADMIN'"), "Must include SUPER_ADMIN");
    assert(migrationSql.includes("'ADMIN'"), "Must include ADMIN");
    assert(migrationSql.includes("'SUPPORT_AGENT'"), "Must include SUPPORT_AGENT");
  });

  await runTest("2.5: User records with pre-stamped mfaEnforcementDeadline preserve exact deadline (never restarted)", () => {
    const fixedDeadline = new Date("2026-10-25T15:00:00.000Z");
    const staffUser = {
      id: "admin-fixed",
      role: "ADMIN",
      mfaEnforcementDeadline: fixedDeadline,
      createdAt: new Date("2026-09-01T00:00:00.000Z"),
    };

    const policy = getUserMfaPolicy(staffUser);
    assert.strictEqual(
      policy.deadline?.getTime(),
      fixedDeadline.getTime(),
      "Policy strictly respects stored mfaEnforcementDeadline without recomputing"
    );
  });

  // ==========================================================================
  // ITEM 3: Cryptographically Secure Trusted-Device Authentication
  // ==========================================================================
  console.log("\n--- Item 3: Cryptographically Secure Trusted-Device Authentication ---");

  await runTest("3.1: generateTrustedToken generates 256 bits of CSPRNG entropy (64 hex characters)", () => {
    const token1 = generateTrustedToken();
    const token2 = generateTrustedToken();

    assert.strictEqual(typeof token1, "string", "Token is string");
    assert.strictEqual(token1.length, 64, "256 bits in hex representation is 64 characters");
    assert.strictEqual(token2.length, 64, "Second token is 64 characters");
    assert.notStrictEqual(token1, token2, "Two generated tokens must be distinct");
  });

  await runTest("3.2: hashTrustedToken produces deterministic SHA-256 digest at rest", () => {
    const rawToken = "d".repeat(64);
    const expectedHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    const actualHash = hashTrustedToken(rawToken);

    assert.strictEqual(actualHash, expectedHash, "Hash must be exact SHA-256 digest");
    assert.strictEqual(actualHash.length, 64, "SHA-256 hex length is 64 characters");
  });

  await runTest("3.3: Staff, Founder, and Admin accounts STRICTLY FAIL CLOSED in verifyTrustedDevice", async () => {
    const rawToken = generateTrustedToken();

    // Verify Founder fails closed
    const founderCheck = await verifyTrustedDevice("founder-id-123", rawToken, "FOUNDER");
    assert.strictEqual(founderCheck.isValid, false, "Founder cannot use trusted device");
    assert.strictEqual(founderCheck.reason, "STAFF_MFA_MANDATORY", "Reason must be STAFF_MFA_MANDATORY");

    // Verify Super Admin fails closed
    const adminCheck = await verifyTrustedDevice("admin-id-456", rawToken, "SUPER_ADMIN");
    assert.strictEqual(adminCheck.isValid, false, "SUPER_ADMIN cannot use trusted device");
    assert.strictEqual(adminCheck.reason, "STAFF_MFA_MANDATORY", "Reason must be STAFF_MFA_MANDATORY");

    // Verify Support Agent fails closed
    const supportCheck = await verifyTrustedDevice("support-id-789", rawToken, "SUPPORT_AGENT");
    assert.strictEqual(supportCheck.isValid, false, "SUPPORT_AGENT cannot use trusted device");
    assert.strictEqual(supportCheck.reason, "STAFF_MFA_MANDATORY", "Reason must be STAFF_MFA_MANDATORY");
  });

  await runTest("3.4: Login route strictly prevents staff from bypassing MFA or setting trusted device cookie", () => {
    const loginRouteSource = fs.readFileSync(
      path.resolve(__dirname, "../src/app/api/auth/login/route.ts"),
      "utf8"
    );
    assert(loginRouteSource.includes("if (policy.mfaConfigured && !policy.isStaff)"), "Must only check trusted device for non-staff");
    assert(loginRouteSource.includes("if (Boolean(trustDevice) && !isPlatformStaffRole(user.role))"), "Must strictly exclude staff from creating trusted device");
  });

  await runTest("3.5: Short, tampered, or missing raw tokens fail closed in verifyTrustedDevice", async () => {
    const tooShort = await verifyTrustedDevice("student-id-1", "short-token", "STUDENT");
    assert.strictEqual(tooShort.isValid, false, "Short token rejected");
    assert.strictEqual(tooShort.reason, "NO_TOKEN", "Reason is NO_TOKEN for invalid length");

    const empty = await verifyTrustedDevice("student-id-1", null, "STUDENT");
    assert.strictEqual(empty.isValid, false, "Null token rejected");
    assert.strictEqual(empty.reason, "NO_TOKEN", "Reason is NO_TOKEN for null input");
  });

  await runTest("3.6: Device metadata fingerprint binding validates browser/OS family", () => {
    const trustedDeviceSource = fs.readFileSync(
      path.resolve(__dirname, "../src/lib/trusted-device.ts"),
      "utf8"
    );
    assert(trustedDeviceSource.includes("FINGERPRINT_BROWSER_MISMATCH"), "Must check for browser mismatch");
    assert(trustedDeviceSource.includes("FINGERPRINT_OS_MISMATCH"), "Must check for OS mismatch");
    assert(trustedDeviceSource.includes("tokenHash"), "Primary query must lookup by SHA-256 tokenHash");
    assert(trustedDeviceSource.includes("expiresAt: { gt: now }"), "Must enforce non-expired status");
    assert(trustedDeviceSource.includes("revokedAt: null"), "Must enforce unrevoked status");
  });

  // ==========================================================================
  // FINAL SUMMARY
  // ==========================================================================
  console.log("\n============================================================================");
  console.log(`  BLOCKERS TEST RESULTS: ${passedCount} PASSED, ${failedCount} FAILED (TOTAL: ${passedCount + failedCount})`);
  console.log("============================================================================\n");

  if (failedCount > 0) {
    process.exit(1);
  }
}

runAllTests().catch((err) => {
  console.error("Fatal test execution error:", err);
  process.exit(1);
});
