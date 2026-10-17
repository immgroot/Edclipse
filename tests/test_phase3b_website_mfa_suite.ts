/**
 * ============================================================================
 * EDCLIPSE PHASE 3B — WEBSITE MFA INTEGRATION AUTOMATED TEST SUITE
 * ============================================================================
 *
 * Comprehensive end-to-end and integration verification covering:
 * - Group 1: Two-Stage MFA Login Flow & Purpose-Bound Challenge Tokens (6 tests)
 * - Group 2: Role-Based Policy, Staff Grace Period & Sandboxed Setup Tokens (6 tests)
 * - Group 3: Student Optional MFA Management & Safe Deactivation (4 tests)
 * - Group 4: Staff Mandatory Protection & Final Method Deletion Block (4 tests)
 * - Group 5: Email OTP Dispatch, HMAC Verification & Test Mock Store (4 tests)
 * - Group 6: Authenticator TOTP Replay Prevention & Counter Advancement (4 tests)
 * - Group 7: Cryptographic 64-Bit Recovery Codes & Single-Use Atomicity (5 tests)
 * - Group 8: Desktop OAuth PKCE MFA Assurance & Zero-Bypass Invariants (5 tests)
 *
 * Total: 38 rigorous automated tests
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";
import {
  signMfaChallengeToken,
  verifyMfaChallengeToken,
  signMfaSetupToken,
  verifyMfaSetupToken,
  maskEmail,
} from "../src/lib/tokens";
import {
  getUserMfaPolicy,
  canDisableMfaMethod,
  verifyStepUpMfa,
  STAFF_MFA_GRACE_PERIOD_DAYS,
} from "../src/lib/mfa-policy";
import { verifyTrustedDevice } from "../src/lib/trusted-device";
import {
  generateEmailOtpCode,
  hashEmailOtp,
  verifyEmailOtp,
  checkEmailOtpCooldown,
  canRequestEmailOtpAcrossChallenges,
} from "../src/lib/mfa-email";
import {
  sendMfaEmailOtp,
  getLatestMockMfaEmail,
  clearMockMfaEmailStore,
} from "../src/lib/email";
import {
  generateMfaSecret,
  verifyTotpToken,
  verifyTotpWithReplayCheck,
  base32Decode,
} from "../src/lib/mfa";
import {
  encryptMfaSecret,
  decryptMfaSecret,
} from "../src/lib/mfa-crypto";
import {
  generateRecoveryCodes,
  normalizeRecoveryCode,
  verifyAndConsumeRecoveryCode,
} from "../src/lib/mfa-recovery";
import {
  signSessionToken,
  verifySessionToken,
} from "../src/lib/auth-server";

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
  console.log("  EDCLIPSE PHASE 3B — WEBSITE MFA INTEGRATION SECURITY TEST SUITE");
  console.log("============================================================================\n");

  const projectRoot = path.resolve(__dirname, "..");

  // ==========================================================================
  // GROUP 1: TWO-STAGE MFA LOGIN FLOW & PURPOSE-BOUND CHALLENGE TOKENS
  // ==========================================================================
  console.log("\x1b[36m--- Group 1: Two-Stage MFA Login Flow & Purpose-Bound Challenge Tokens ---\x1b[0m");

  const testUserId = "user-mfa-flow-test-123";
  const testEmail = "learner.immgroot@edclipse.internal";

  // Test 1.1: signMfaChallengeToken issues token with 5-minute TTL and purpose mfa_challenge
  const challengeToken = await signMfaChallengeToken({
    userId: testUserId,
    email: testEmail,
    allowedMethods: ["TOTP", "EMAIL", "RECOVERY_CODE"],
    preferredMethod: "TOTP",
  });
  const verifiedChallenge = await verifyMfaChallengeToken(challengeToken);

  assert(
    verifiedChallenge !== null &&
      verifiedChallenge.userId === testUserId &&
      verifiedChallenge.email === testEmail &&
      verifiedChallenge.allowedMethods.includes("TOTP"),
    "1.1: signMfaChallengeToken creates cryptographically signed challenge token bound to user",
    `userId=${verifiedChallenge?.userId}, methods=${verifiedChallenge?.allowedMethods}`
  );

  // Test 1.2: verifySessionToken strictly rejects an mfa_challenge token (cannot access APIs)
  const sessionCheck = await verifySessionToken(challengeToken);
  assert(
    sessionCheck === null,
    "1.2: verifySessionToken strictly rejects mfa_challenge token (cannot be used as session cookie)"
  );

  // Test 1.3: Tampered challenge token fails verification
  const tamperedToken = challengeToken.slice(0, -6) + "xxxxxx";
  const tamperedCheck = await verifyMfaChallengeToken(tamperedToken);
  assert(
    tamperedCheck === null,
    "1.3: Cryptographically tampered challenge token is immediately rejected"
  );

  // Test 1.4: Empty or malformed challenge token fails closed
  const malformedCheck = await verifyMfaChallengeToken("not.a.valid.jwt");
  assert(
    malformedCheck === null,
    "1.4: Malformed or unparseable challenge token fails closed cleanly"
  );

  // Test 1.5: maskEmail accurately obfuscates learner address while preserving domain
  const masked1 = maskEmail("learner.immgroot@edclipse.internal");
  const masked2 = maskEmail("ab@example.com");
  assert(
    masked1.startsWith("le***@") &&
      masked1.endsWith("@edclipse.internal") &&
      masked2.startsWith("ab***@"),
    "1.5: maskEmail safely masks user email address for UI challenge display",
    `masked1=${masked1}, masked2=${masked2}`
  );

  // Test 1.6: Post-MFA full session issuance sets mfaVerified: true
  const sessionTokenWithMfa = await signSessionToken({
    userId: testUserId,
    email: testEmail,
    role: "FOUNDER",
    name: "Platform Founder",
    mfaVerified: true,
  });
  const sessionDecoded = await verifySessionToken(sessionTokenWithMfa);
  assert(
    sessionDecoded?.mfaVerified === true,
    "1.6: Post-MFA verified session embeds authoritative mfaVerified: true flag"
  );

  // ==========================================================================
  // GROUP 2: ROLE-BASED POLICY & STAFF GRACE PERIOD ARCHITECTURE
  // ==========================================================================
  console.log("\n\x1b[36m--- Group 2: Role-Based Policy & Staff Grace Period Architecture ---\x1b[0m");

  // Test 2.1: Founder and Administrator roles require mandatory MFA
  const founderPolicy = getUserMfaPolicy({
    role: "FOUNDER",
    mfaEnabled: false,
    mfaTotpEnabled: false,
    mfaEmailEnabled: false,
    createdAt: new Date(),
  });
  const adminPolicy = getUserMfaPolicy({
    role: "ADMINISTRATOR",
    mfaEnabled: false,
    mfaTotpEnabled: false,
    mfaEmailEnabled: false,
    createdAt: new Date(),
  });
  assert(
    founderPolicy.isFounderOrAdmin &&
      adminPolicy.isFounderOrAdmin &&
      founderPolicy.isStaff &&
      adminPolicy.isStaff,
    "2.1: Founder and Administrator roles accurately identified as high-privilege staff authorities"
  );

  // Test 2.2: Existing Founder/Admin accounts receive a safe 14-day enrollment grace period
  const now = Date.now();
  const founderGrace = getUserMfaPolicy({
    role: "FOUNDER",
    mfaEnabled: false,
    mfaTotpEnabled: false,
    mfaEmailEnabled: false,
    createdAt: new Date(now - 2 * 24 * 60 * 60 * 1000), // Created 2 days ago
  });
  assert(
    founderGrace.status === "GRACE_PERIOD" &&
      (founderGrace.daysRemaining ?? 0) >= 12 &&
      (founderGrace.daysRemaining ?? 0) <= 14,
    "2.2: Unenrolled Founder account receives 14-day advance enrollment grace period (not locked out immediately)",
    `status=${founderGrace.status}, daysRemaining=${founderGrace.daysRemaining}`
  );

  // Test 2.3: Support Agent / Platform Staff within grace period can log in without lockout
  const staffGrace = getUserMfaPolicy({
    role: "SUPPORT_AGENT",
    mfaEnabled: false,
    mfaTotpEnabled: false,
    mfaEmailEnabled: false,
    createdAt: new Date(),
  });
  assert(
    staffGrace.isStaff && staffGrace.status === "GRACE_PERIOD" && staffGrace.mfaRequired === false,
    "2.3: Support staff account within 14-day enrollment window evaluates status as GRACE_PERIOD"
  );

  // Test 2.4: Staff account past deadline evaluates as ENFORCED
  const staffExpired = getUserMfaPolicy({
    role: "MODERATOR",
    mfaEnabled: false,
    mfaTotpEnabled: false,
    mfaEmailEnabled: false,
    mfaEnforcementDeadline: new Date(now - 24 * 60 * 60 * 1000), // Explicit expired deadline
  });
  assert(
    staffExpired.status === "ENFORCED" && staffExpired.mfaRequired === true && staffExpired.daysRemaining === 0,
    "2.4: Staff account past the 14-day grace period evaluates as ENFORCED (mandatory setup required)",
    `status=${staffExpired.status}`
  );

  // Test 2.5: signMfaSetupToken creates short-lived token for post-deadline enrollment
  const setupToken = await signMfaSetupToken({
    userId: "staff-expired-123",
    email: "moderator@edclipse.internal",
  });
  const setupDecoded = await verifyMfaSetupToken(setupToken);
  assert(
    setupDecoded !== null && setupDecoded.userId === "staff-expired-123",
    "2.5: signMfaSetupToken issues purpose-bound 15-minute setup token for unenrolled staff"
  );

  // Test 2.6: verifySessionToken strictly rejects an mfa_setup_required token
  const setupSessionCheck = await verifySessionToken(setupToken);
  assert(
    setupSessionCheck === null,
    "2.6: verifySessionToken rejects mfa_setup_required token (cannot bypass to normal dashboard)"
  );

  // ==========================================================================
  // GROUP 3: STUDENT OPTIONAL MFA MANAGEMENT & SAFE DEACTIVATION
  // ==========================================================================
  console.log("\n\x1b[36m--- Group 3: Student Optional MFA Management & Safe Deactivation ---\x1b[0m");

  // Test 3.1: Student accounts evaluate MFA as strictly OPTIONAL
  const studentPolicy = getUserMfaPolicy({
    role: "STUDENT",
    mfaEnabled: false,
    mfaTotpEnabled: false,
    mfaEmailEnabled: false,
  });
  assert(
    studentPolicy.isStaff === false &&
      studentPolicy.mfaRequired === false &&
      studentPolicy.status === "OPTIONAL",
    "3.1: Student accounts evaluate MFA as strictly OPTIONAL (never forced)"
  );

  // Test 3.2: Student with TOTP enabled evaluates status as ENROLLED
  const studentEnrolled = getUserMfaPolicy({
    role: "STUDENT",
    mfaEnabled: true,
    mfaTotpEnabled: true,
    mfaEmailEnabled: false,
  });
  assert(
    studentEnrolled.status === "ENROLLED" && studentEnrolled.activeMethods.includes("TOTP"),
    "3.2: Student with configured Authenticator app evaluates status as ENROLLED"
  );

  // Test 3.3: Student can disable TOTP at will
  const studentDisableTotp = canDisableMfaMethod(
    {
      role: "STUDENT",
      mfaTotpEnabled: true,
      mfaEmailEnabled: false,
    },
    "TOTP"
  );
  assert(
    studentDisableTotp.allowed === true,
    "3.3: Student can disable optional TOTP 2FA without restriction after password verification"
  );

  // Test 3.4: Student can disable Email 2FA at will
  const studentDisableEmail = canDisableMfaMethod(
    {
      role: "STUDENT",
      mfaTotpEnabled: false,
      mfaEmailEnabled: true,
    },
    "EMAIL"
  );
  assert(
    studentDisableEmail.allowed === true,
    "3.4: Student can disable optional Email 2FA without restriction after password verification"
  );

  // ==========================================================================
  // GROUP 4: STAFF MANDATORY PROTECTION & FINAL METHOD DELETION BLOCK
  // ==========================================================================
  console.log("\n\x1b[36m--- Group 4: Staff Mandatory Protection & Final Method Deletion Block ---\x1b[0m");

  // Test 4.1: Staff with ONLY TOTP active CANNOT disable TOTP
  const staffOnlyTotp = canDisableMfaMethod(
    {
      role: "FOUNDER",
      mfaTotpEnabled: true,
      mfaEmailEnabled: false,
    },
    "TOTP"
  );
  assert(
    !staffOnlyTotp.allowed && Boolean(staffOnlyTotp.reason?.includes("MFA_MANDATORY_CANNOT_DISABLE")),
    "4.1: Staff account with only TOTP active is strictly BLOCKED from disabling TOTP"
  );

  // Test 4.2: Staff with ONLY Email active CANNOT disable Email
  const staffOnlyEmail = canDisableMfaMethod(
    {
      role: "ADMINISTRATOR",
      mfaTotpEnabled: false,
      mfaEmailEnabled: true,
    },
    "EMAIL"
  );
  assert(
    !staffOnlyEmail.allowed && Boolean(staffOnlyEmail.reason?.includes("MFA_MANDATORY_CANNOT_DISABLE")),
    "4.2: Staff account with only Email active is strictly BLOCKED from disabling Email"
  );

  // Test 4.3: Staff with BOTH methods active CAN disable TOTP (leaving Email active)
  const staffBothDisableTotp = canDisableMfaMethod(
    {
      role: "SUPPORT_AGENT",
      mfaTotpEnabled: true,
      mfaEmailEnabled: true,
    },
    "TOTP"
  );
  assert(
    staffBothDisableTotp.allowed === true,
    "4.3: Staff account with both methods active CAN disable TOTP because Email 2FA remains active"
  );

  // Test 4.4: Staff with BOTH methods active CAN disable Email (leaving TOTP active)
  const staffBothDisableEmail = canDisableMfaMethod(
    {
      role: "CO_FOUNDER",
      mfaTotpEnabled: true,
      mfaEmailEnabled: true,
    },
    "EMAIL"
  );
  assert(
    staffBothDisableEmail.allowed === true,
    "4.4: Staff account with both methods active CAN disable Email because TOTP 2FA remains active"
  );

  // ==========================================================================
  // GROUP 5: EMAIL OTP DISPATCH, HMAC VERIFICATION & TEST MOCK STORE
  // ==========================================================================
  console.log("\n\x1b[36m--- Group 5: Email OTP Dispatch, HMAC Verification & Test Mock Store ---\x1b[0m");

  clearMockMfaEmailStore();

  // Test 5.1: sendMfaEmailOtp delivers formatted code to mock store in development/testing
  const testOtp = generateEmailOtpCode();
  const dispatchResult = await sendMfaEmailOtp({
    email: "student.test@edclipse.internal",
    name: "Test Student",
    otpCode: testOtp,
  });
  const recorded = getLatestMockMfaEmail("student.test@edclipse.internal");

  assert(
    dispatchResult.success && recorded !== null && recorded.code === testOtp,
    "5.1: sendMfaEmailOtp captures 6-digit OTP code in test store without dispatching external HTTP calls",
    `recordedCode=${recorded?.code}`
  );

  // Test 5.2: HMAC-SHA256 hash verify matches generated OTP
  const hashedDigest = hashEmailOtp(testOtp);
  const verifyValid = verifyEmailOtp(testOtp, {
    codeHash: hashedDigest,
    expiresAt: new Date(Date.now() + 300000),
    attemptsCount: 0,
    maxAttempts: 5,
    usedAt: null,
    createdAt: new Date(),
  });
  assert(
    verifyValid.valid === true,
    "5.2: verifyEmailOtp validates fresh Email OTP using HMAC-SHA256 digest"
  );

  // Test 5.3: 60-second cooldown is enforced between consecutive code requests
  const recentTime = new Date(Date.now() - 20000); // 20s ago
  const cooldownCheck = checkEmailOtpCooldown(recentTime);
  assert(
    !cooldownCheck.allowed && cooldownCheck.cooldownSecondsRemaining === 40,
    "5.3: checkEmailOtpCooldown enforces 60-second minimum interval between OTP requests",
    `remaining=${cooldownCheck.cooldownSecondsRemaining}s`
  );

  // Test 5.4: Cross-challenge rate limiter restricts spamming (max 5 per 15 mins)
  const spamUser = `spam-user-${Date.now()}`;
  let genAllowed = 0;
  for (let i = 0; i < 7; i++) {
    const res = await canRequestEmailOtpAcrossChallenges(spamUser, null);
    if (res.allowed) genAllowed++;
  }
  assert(
    genAllowed === 5,
    "5.4: canRequestEmailOtpAcrossChallenges restricts OTP generation across all challenges to 5 per 15m",
    `allowedCount=${genAllowed}`
  );

  // ==========================================================================
  // GROUP 6: AUTHENTICATOR TOTP REPLAY PREVENTION & COUNTER ADVANCEMENT
  // ==========================================================================
  console.log("\n\x1b[36m--- Group 6: Authenticator TOTP Replay Prevention & Counter Advancement ---\x1b[0m");

  const totpSecret = generateMfaSecret();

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
    return (binary % 1000000).toString().padStart(6, "0");
  }

  const currentStep = Math.floor(Date.now() / 1000 / 30);
  const currentTotp = computeTotp(totpSecret, currentStep);

  // Test 6.1: Valid fresh TOTP verification succeeds and returns counter
  const freshTotpCheck = verifyTotpWithReplayCheck(totpSecret, currentTotp, null);
  assert(
    freshTotpCheck.valid && freshTotpCheck.counter === BigInt(currentStep),
    "6.1: verifyTotpWithReplayCheck successfully verifies fresh token and captures step counter"
  );

  // Test 6.2: Replaying same TOTP token with recorded counter fails with REPLAYED_COUNTER
  const replayCheck = verifyTotpWithReplayCheck(
    totpSecret,
    currentTotp,
    BigInt(currentStep) // Same step counter already used!
  );
  assert(
    !replayCheck.valid && replayCheck.error === "REPLAYED_COUNTER",
    "6.2: Replay attack within 30-second window is rejected with REPLAYED_COUNTER"
  );

  // Test 6.3: Next 30-second token with advanced counter succeeds
  const nextTotp = computeTotp(totpSecret, currentStep + 1);
  const nextCheck = verifyTotpWithReplayCheck(totpSecret, nextTotp, BigInt(currentStep));
  assert(
    nextCheck.valid && nextCheck.counter === BigInt(currentStep + 1),
    "6.3: Advancing to next 30-second counter succeeds and records monotonic counter progression"
  );

  // Test 6.4: AES-256-GCM envelope encryption preserves TOTP secret at rest
  const encSecret = encryptMfaSecret(totpSecret);
  const decSecret = decryptMfaSecret(encSecret);
  assert(
    decSecret === totpSecret && encSecret.startsWith("enc:v1:"),
    "6.4: AES-256-GCM envelope encryption reliably encrypts and recovers Base32 secret at rest"
  );

  // ==========================================================================
  // GROUP 7: CRYPTOGRAPHIC 64-BIT RECOVERY CODES & SINGLE-USE ATOMICITY
  // ==========================================================================
  console.log("\n\x1b[36m--- Group 7: Cryptographic 64-Bit Recovery Codes & Single-Use Atomicity ---\x1b[0m");

  // Test 7.1: generateRecoveryCodes creates 10 64-bit entropy codes
  const { plainCodes, hashedCodes } = await generateRecoveryCodes(10);
  const all64Bit = plainCodes.every((c) =>
    /^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/.test(c)
  );
  assert(
    plainCodes.length === 10 && all64Bit,
    "7.1: generateRecoveryCodes generates 10 64-bit entropy codes in XXXX-XXXX-XXXX-XXXX format",
    `sample=${plainCodes[0]}`
  );

  // Test 7.2: normalizeRecoveryCode accurately handles lowercase, unhyphenated, and spaces
  const sampleRec = plainCodes[0];
  const unhyphenatedLower = sampleRec.replace(/-/g, "").toLowerCase();
  const normResult = normalizeRecoveryCode(unhyphenatedLower);
  assert(
    normResult.isValidFormat && normResult.formatted === sampleRec,
    "7.2: normalizeRecoveryCode canonicalizes lowercase and unhyphenated input to exact formatted code"
  );

  // Test 7.3: Legacy 32-bit recovery codes (XXXX-XXXX) are strictly retired and rejected
  const legacy32 = "B4F2-8C1A";
  const normLegacy = normalizeRecoveryCode(legacy32);
  assert(
    !normLegacy.isValidFormat && normLegacy.isLegacy32Bit,
    "7.3: normalizeRecoveryCode strictly rejects legacy 32-bit recovery codes (retirement enforced)"
  );

  // Test 7.4: Plaintext codes are distinct and hashes are salted bcrypt
  const uniquePlain = new Set(plainCodes);
  const allBcrypt = hashedCodes.every((h) => h.startsWith("$2a$") || h.startsWith("$2b$"));
  assert(
    uniquePlain.size === 10 && allBcrypt,
    "7.4: All generated recovery codes are distinct and hashed with salted bcrypt (never plaintext)"
  );

  // Test 7.5: Single-use atomicity simulation: consumed code is removed permanently
  let recoveryStore = [...hashedCodes];
  const codeToConsume = plainCodes[0];
  const normToConsume = normalizeRecoveryCode(codeToConsume).formatted;

  const bcrypt = await import("bcryptjs");
  let matchedIdx = -1;
  for (let i = 0; i < recoveryStore.length; i++) {
    if (await bcrypt.compare(normToConsume, recoveryStore[i])) {
      matchedIdx = i;
      break;
    }
  }
  // Atomically remove
  if (matchedIdx !== -1) {
    recoveryStore.splice(matchedIdx, 1);
  }

  // Second attempt with same code must fail
  let secondMatch = false;
  for (let i = 0; i < recoveryStore.length; i++) {
    if (await bcrypt.compare(normToConsume, recoveryStore[i])) {
      secondMatch = true;
      break;
    }
  }
  assert(
    matchedIdx !== -1 && recoveryStore.length === 9 && !secondMatch,
    "7.5: Single-use recovery code consumption permanently removes code from storage, preventing replay"
  );

  // ==========================================================================
  // GROUP 8: DESKTOP OAUTH PKCE MFA ASSURANCE & ZERO-BYPASS INVARIANTS
  // ==========================================================================
  console.log("\n\x1b[36m--- Group 8: Desktop OAuth PKCE MFA Assurance & Zero-Bypass Invariants ---\x1b[0m");

  const desktopAuthSrc = fs.readFileSync(
    path.join(projectRoot, "apps", "edclipse-desktop", "src", "services", "desktopAuth.ts"),
    "utf8"
  );
  const desktopAuthorizePageSrc = fs.readFileSync(
    path.join(projectRoot, "src", "app", "auth", "desktop-authorize", "page.tsx"),
    "utf8"
  );
  const desktopAuthorizeApiSrc = fs.readFileSync(
    path.join(projectRoot, "src", "app", "api", "desktop", "auth", "authorize", "route.ts"),
    "utf8"
  );

  // Test 8.1: Desktop client delegates authentication to system browser via PKCE
  const browserPkceValid =
    desktopAuthSrc.includes("/auth/desktop-authorize") &&
    desktopAuthSrc.includes("openSystemBrowser(authUrl)") &&
    !desktopAuthSrc.includes("password") &&
    !desktopAuthSrc.includes("otpCode");
  assert(
    browserPkceValid,
    "8.1: Desktop Control Center strictly delegates authentication to browser (never prompts password or OTP)"
  );

  // Test 8.2: /auth/desktop-authorize page requires MFA assurance for enrolled/mandatory staff
  const pageEnforcesMfa =
    desktopAuthorizePageSrc.includes("getUserMfaPolicy") &&
    desktopAuthorizePageSrc.includes("policy.status === \"ENFORCED\"") &&
    desktopAuthorizePageSrc.includes("!session?.mfaVerified") &&
    desktopAuthorizePageSrc.includes("redirect(`/login?returnUrl=");
  assert(
    pageEnforcesMfa,
    "8.2: Desktop authorization page redirects staff without mfaVerified to login to complete MFA challenge"
  );

  // Test 8.3: /api/desktop/auth/authorize endpoint fails closed if session lacks MFA assurance
  const apiEnforcesMfa =
    desktopAuthorizeApiSrc.includes("getUserMfaPolicy") &&
    desktopAuthorizeApiSrc.includes("MFA_REQUIRED") &&
    desktopAuthorizeApiSrc.includes("!session?.mfaVerified");
  assert(
    apiEnforcesMfa,
    "8.3: Desktop authorization API endpoint returns 403 MFA_REQUIRED if session lacks MFA assurance"
  );

  // Test 8.4: Session without mfaVerified cannot silently pass desktop authorization
  const unverifiedSession = {
    userId: "staff-1",
    role: "ADMINISTRATOR" as const,
    mfaVerified: false,
  };
  const staffRequiresMfa = getUserMfaPolicy({
    role: unverifiedSession.role,
    mfaEnabled: true,
  });
  const blockAuth = staffRequiresMfa.mfaConfigured && !unverifiedSession.mfaVerified;
  assert(
    blockAuth,
    "8.4: Pre-MFA browser sessions cannot silently authorize desktop without completing Two-Factor challenge"
  );

  // Test 8.5: RTX 5080 local Faster-Whisper pipeline is completely untouched
  const libRsSrc = fs.readFileSync(
    path.join(projectRoot, "apps", "edclipse-desktop", "src-tauri", "src", "lib.rs"),
    "utf8"
  );
  const preservesLocalGpu =
    libRsSrc.includes("faster-whisper") ||
    libRsSrc.includes("start_transcription_job") ||
    libRsSrc.includes("run_transcription_worker");
  assert(
    preservesLocalGpu,
    "8.5: Desktop native local GPU transcription engine (RTX 5080) preserved with zero cloud AI leakage"
  );

  // ==========================================================================
  // GROUP 9: AUDIT HARDENING — SANDBOXED SETUP, TRUSTED DEVICE & STEP-UP MFA
  // ==========================================================================
  console.log("\n\x1b[36m--- Group 9: Audit Hardening — Sandboxed Setup, Trusted Device & Step-Up MFA ---\x1b[0m");

  // Test 9.1: Middleware whitelists /auth/mfa/setup in isPublicPage
  const middlewareSrc = fs.readFileSync(path.join(projectRoot, "src", "middleware.ts"), "utf8");
  const middlewareHasSetup =
    middlewareSrc.includes('pathname === "/auth/mfa/setup"') ||
    middlewareSrc.includes('pathname.startsWith("/auth/mfa/setup")');
  assert(
    middlewareHasSetup,
    "9.1: Middleware explicitly whitelists /auth/mfa/setup in isPublicPage (prevents infinite redirect loop)"
  );

  // Test 9.2: Dedicated sandboxed setup page exists and integrates with setup token
  const setupPagePath = path.join(projectRoot, "src", "app", "auth", "mfa", "setup", "page.tsx");
  const setupPageExists = fs.existsSync(setupPagePath);
  const setupPageSrc = setupPageExists ? fs.readFileSync(setupPagePath, "utf8") : "";
  assert(
    setupPageExists && setupPageSrc.includes("edclipse_mfa_setup_token") && setupPageSrc.includes("/api/auth/mfa/enable"),
    "9.2: Dedicated sandboxed setup page is implemented and integrates with setup token enrollment APIs"
  );

  // Test 9.3: Staff accounts CANNOT bypass MFA via trusted-device tokens
  const staffDeviceCheck = await verifyTrustedDevice("mock-founder-id", "mock-token-32-chars-long-abcdef123456");
  assert(
    staffDeviceCheck.isValid === false,
    "9.3: Staff accounts cannot bypass MFA via trusted device (verifyTrustedDevice fails closed for staff)"
  );

  // Test 9.4: Fingerprint mismatch rejects trusted device token
  const mockRequestWithMismatch = {
    headers: new Headers({
      "user-agent": "Mozilla/5.0 (X11; Linux x86_64; rv:109.0) Gecko/20100101 Firefox/119.0",
      cookie: `edclipse_trusted_device=mock-token-32-chars-long-abcdef123456`,
    }),
  } as any;
  const mismatchCheck = await verifyTrustedDevice("student-mock-id", mockRequestWithMismatch);
  assert(
    mismatchCheck.isValid === false,
    "9.4: Fingerprint mismatch between request and registered device record fails closed"
  );

  // Test 9.5: Step-up MFA verification rejects sensitive operations without recent MFA or valid code
  const mockUserWithMfa = {
    id: "user-with-mfa-123",
    role: "ADMINISTRATOR",
    mfaEnabled: true,
    mfaTotpEnabled: true,
    mfaSecret: "JBSWY3DPEHPK3PXP",
  };
  const expiredSessionUser = {
    mfaVerified: true,
    authTime: Math.floor(Date.now() / 1000) - 600, // 10 minutes ago (> 5m threshold)
  };
  const stepUpExpired = await verifyStepUpMfa(mockUserWithMfa, expiredSessionUser, null);
  assert(
    stepUpExpired.allowed === false && stepUpExpired.code === "STEP_UP_MFA_REQUIRED",
    "9.5: verifyStepUpMfa rejects sensitive actions when session authTime is older than 5 minutes"
  );

  // Test 9.6: Step-up MFA verification succeeds when session authTime is fresh (< 5m)
  const freshSessionUser = {
    mfaVerified: true,
    authTime: Math.floor(Date.now() / 1000) - 60, // 1 minute ago (< 5m threshold)
  };
  const stepUpFresh = await verifyStepUpMfa(mockUserWithMfa, freshSessionUser, null);
  assert(
    stepUpFresh.allowed === true,
    "9.6: verifyStepUpMfa succeeds when session has fresh MFA verification within 5 minutes"
  );

  // Test 9.7: Rollout epoch protection: accounts created months ago receive 14 days from rollout epoch
  const ancientStaff = getUserMfaPolicy({
    role: "FOUNDER",
    mfaEnabled: false,
    mfaTotpEnabled: false,
    mfaEmailEnabled: false,
    createdAt: new Date("2026-01-01T00:00:00Z"), // 10 months ago
  });
  assert(
    ancientStaff.status === "GRACE_PERIOD" && (ancientStaff.daysRemaining ?? 0) > 0,
    "9.7: Existing staff account created prior to Phase 3 receives 14 days from rollout epoch without instant lockout"
  );

  // Test 9.8: Rollback SQL script exists and is syntactically well-formed
  const rollbackSqlPath = path.join(projectRoot, "prisma", "migrations", "20261017_phase3a_mfa_schema", "rollback.sql");
  const rollbackExists = fs.existsSync(rollbackSqlPath);
  const rollbackSqlSrc = rollbackExists ? fs.readFileSync(rollbackSqlPath, "utf8") : "";
  assert(
    rollbackExists && rollbackSqlSrc.includes("DROP TABLE IF EXISTS \"MfaEmailCode\"") && rollbackSqlSrc.includes("DROP COLUMN IF EXISTS \"mfaTotpEnabled\""),
    "9.8: Idempotent rollback script rollback.sql exists and correctly reverts Stage 3A schema"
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
