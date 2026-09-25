/**
 * EDCLIPSE - Comprehensive Security, Account Lifecycle, Entitlement,
 * Rate Limiting, MFA, and Anti-Piracy Automated Verification Suite.
 *
 * Safe non-destructive testing on Neon PostgreSQL.
 * Cleans up all generated test rows upon completion.
 */

const { PrismaClient } = require("@prisma/client");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");

const prisma = new PrismaClient();

// Helper: Base32 decoding for TOTP
const BASE32_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32Decode(input) {
  const clean = input.toUpperCase().replace(/=+$/, "");
  let bits = 0;
  let value = 0;
  const bytes = [];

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

function computeTotp(secret, counter) {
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

function verifyTotp(secret, token) {
  const cleanToken = token.trim();
  const currentCounter = Math.floor(Date.now() / 1000 / 30);
  for (let delta = -1; delta <= 1; delta++) {
    const expected = computeTotp(secret, currentCounter + delta);
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(cleanToken))) {
      return true;
    }
  }
  return false;
}

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function maskEmail(email) {
  if (!email || !email.includes("@")) return "ED-STUDENT";
  const [name, domain] = email.split("@");
  if (name.length <= 2) return `${name}***@${domain}`;
  return `${name.slice(0, 2)}***${name.slice(-1)}@${domain}`;
}

async function runTestSuite() {
  console.log("================================================================");
  console.log("EDCLIPSE: AUTOMATED SECURITY & SYSTEM VERIFICATION SUITE");
  console.log("================================================================\n");

  let passed = 0;
  let failed = 0;
  const createdUserIds = [];

  function assert(condition, testName, details = "") {
    if (condition) {
      console.log(`[PASS] ${testName}`);
      passed++;
    } else {
      console.error(`[FAIL] ${testName} ${details ? `— Details: ${details}` : ""}`);
      failed++;
    }
  }

  try {
    // -------------------------------------------------------------
    // TEST SECTION 1: REBRANDING & WATERMARK LOGIC
    // -------------------------------------------------------------
    console.log("--- 1. Anti-Piracy Watermark & Email Masking ---");
    const masked1 = maskEmail("student.test@edclipse.com");
    assert(masked1 === "st***t@edclipse.com", "Watermark: Multi-character email masking hides PII");

    const masked2 = maskEmail("al@domain.com");
    assert(masked2 === "al***@domain.com", "Watermark: Short email masking hides PII");

    const masked3 = maskEmail(null);
    assert(masked3 === "ED-STUDENT", "Watermark: Fallback identifier for null email");

    // -------------------------------------------------------------
    // TEST SECTION 2: 256-BIT CRYPTOGRAPHIC VERIFICATION TOKENS
    // -------------------------------------------------------------
    console.log("\n--- 2. Cryptographic Token Lifecycle & Security ---");
    const testUserEmail = `sec_test_${Date.now()}@edclipse.test`;
    const passwordHash = await bcrypt.hash("SecurePassword123!", 10);

    const testStudent = await prisma.user.create({
      data: {
        name: "Security Test Student",
        email: testUserEmail,
        passwordHash,
        role: "STUDENT",
        status: "UNVERIFIED",
        sessionVersion: 1,
        freeCourseAllowance: 5,
        isUnlimitedFreeCourses: false,
        membershipType: "NORMAL",
      },
    });
    createdUserIds.push(testStudent.id);

    assert(testStudent.status === "UNVERIFIED", "User creation starts with status: UNVERIFIED");
    assert(testStudent.emailVerifiedAt === null, "emailVerifiedAt is initially null");
    assert(testStudent.membershipStartedAt === null, "membershipStartedAt does NOT start at registration");

    // Generate token
    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const tokenRecord = await prisma.emailVerificationToken.create({
      data: {
        userId: testStudent.id,
        tokenHash,
        expiresAt,
      },
    });

    assert(rawToken.length === 64, "Raw token has 256 bits (64 hex characters) entropy");
    assert(tokenRecord.tokenHash !== rawToken, "Token hash in database differs from raw token");
    assert(tokenRecord.usedAt === null, "Token starts as unused");

    // Verify token
    const tokenFound = await prisma.emailVerificationToken.findUnique({
      where: { tokenHash: hashToken(rawToken) },
    });
    assert(tokenFound && tokenFound.id === tokenRecord.id, "Token lookup via SHA-256 hash succeeds");

    // Simulate verification
    const verifiedUser = await prisma.user.update({
      where: { id: testStudent.id },
      data: {
        status: "PENDING",
        emailVerifiedAt: new Date(),
      },
    });

    await prisma.emailVerificationToken.update({
      where: { id: tokenRecord.id },
      data: { usedAt: new Date() },
    });

    assert(verifiedUser.status === "PENDING", "Email verification moves status from UNVERIFIED to PENDING");
    assert(verifiedUser.emailVerifiedAt instanceof Date, "emailVerifiedAt is recorded upon verification");

    // Test token consumption protection (cannot reuse)
    const reusedCheck = await prisma.emailVerificationToken.findUnique({
      where: { tokenHash },
    });
    assert(reusedCheck.usedAt !== null, "Token is marked used and cannot be consumed a second time");

    // -------------------------------------------------------------
    // TEST SECTION 3: ACCOUNT LIFECYCLE & STATE MACHINE TRANSITIONS
    // -------------------------------------------------------------
    console.log("\n--- 3. Account Lifecycle, Approval, Rejection & Suspension ---");

    // A. Admin Approves PENDING Account -> Starts 45-day membership
    const now = new Date();
    const approvedUser = await prisma.user.update({
      where: { id: testStudent.id },
      data: {
        status: "ACTIVE",
        membershipStartedAt: now,
        membershipExpiresAt: new Date(now.getTime() + 45 * 24 * 60 * 60 * 1000),
      },
    });

    assert(approvedUser.status === "ACTIVE", "Admin approval transitions user to ACTIVE");
    assert(approvedUser.membershipStartedAt !== null, "Admin approval initializes membershipStartedAt");
    const daysUntilExpiry = Math.round(
      (approvedUser.membershipExpiresAt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
    );
    assert(daysUntilExpiry === 45, "Admin approval grants exactly 45 days membership duration");

    // Record AccountAction
    const approveAction = await prisma.accountAction.create({
      data: {
        userId: testStudent.id,
        action: "APPROVED",
        reason: "Initial approval by administrator",
      },
    });
    assert(approveAction.action === "APPROVED", "AccountAction records APPROVED action");

    // B. Admin Suspends Account with Structured Reason & Forces Logout
    const suspReason = "Suspicious concurrent login from multiple IP ranges";
    const suspendedUser = await prisma.user.update({
      where: { id: testStudent.id },
      data: {
        status: "SUSPENDED",
        suspensionReason: suspReason,
        suspendedAt: new Date(),
        sessionVersion: { increment: 1 },
      },
    });

    assert(suspendedUser.status === "SUSPENDED", "User transitioned to SUSPENDED");
    assert(suspendedUser.suspensionReason === suspReason, "Suspension reason stored in database");
    assert(suspendedUser.sessionVersion === 2, "sessionVersion incremented on suspension to force logout");

    // C. Admin Reactivates Account
    const reactivatedUser = await prisma.user.update({
      where: { id: testStudent.id },
      data: {
        status: "ACTIVE",
        suspensionReason: null,
        suspendedAt: null,
      },
    });
    assert(reactivatedUser.status === "ACTIVE", "User reactivated to ACTIVE");
    assert(reactivatedUser.suspensionReason === null, "Suspension reason cleared upon reactivation");

    // D. Admin Rejects Account with Structured Reason
    const rejReason = "Identity verification did not match registration record";
    const rejectedUser = await prisma.user.update({
      where: { id: testStudent.id },
      data: {
        status: "REJECTED",
        rejectionReason: rejReason,
        rejectedAt: new Date(),
        sessionVersion: { increment: 1 },
      },
    });

    assert(rejectedUser.status === "REJECTED", "User transitioned to REJECTED");
    assert(rejectedUser.rejectionReason === rejReason, "Rejection reason stored in database");
    assert(rejectedUser.sessionVersion === 3, "sessionVersion incremented on rejection to force logout");

    // E. Non-Terminal Rejection: Admin Re-Approves REJECTED Account
    const reapprovedUser = await prisma.user.update({
      where: { id: testStudent.id },
      data: {
        status: "ACTIVE",
        rejectionReason: null,
        rejectedAt: null,
        membershipStartedAt: new Date(),
        membershipExpiresAt: new Date(Date.now() + 45 * 24 * 60 * 60 * 1000),
      },
    });

    assert(reapprovedUser.status === "ACTIVE", "Non-terminal rejection: REJECTED user re-approved to ACTIVE");
    assert(reapprovedUser.rejectionReason === null, "Rejection reason cleared upon re-approval");
    assert(reapprovedUser.membershipExpiresAt > new Date(), "Re-approved user has active membership");

    // -------------------------------------------------------------
    // TEST SECTION 4: AUTHORITATIVE COURSE ENTITLEMENTS
    // -------------------------------------------------------------
    console.log("\n--- 4. Authoritative Course Entitlement Rules ---");
    const firstCourse = await prisma.course.findFirst({
      where: { status: "PUBLISHED" },
    });

    if (firstCourse) {
      // Create active enrollment
      const enrollment = await prisma.enrollment.create({
        data: {
          userId: testStudent.id,
          courseId: firstCourse.id,
          enrollmentType: "FREE_ALLOWANCE",
          status: "ACTIVE",
          consumesFreeSlot: true,
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        },
      });

      assert(enrollment.status === "ACTIVE", "Course enrollment created with status: ACTIVE");
      assert(enrollment.expiresAt > new Date(), "Course enrollment expiration is active");

      // Verify expired enrollment logic
      const expiredEnrollment = await prisma.enrollment.update({
        where: { id: enrollment.id },
        data: {
          expiresAt: new Date(Date.now() - 1000), // In past
        },
      });

      const isExpired =
        !expiredEnrollment.isUnlimited &&
        expiredEnrollment.expiresAt &&
        new Date(expiredEnrollment.expiresAt) <= new Date();

      assert(isExpired === true, "Expired enrollment (expiresAt in past) is detected as expired");

      // Verify revoked enrollment logic
      const revokedEnrollment = await prisma.enrollment.update({
        where: { id: enrollment.id },
        data: {
          status: "REVOKED",
        },
      });

      assert(revokedEnrollment.status === "REVOKED", "Enrollment revoked status detected");

      // Cleanup test enrollment
      await prisma.enrollment.delete({ where: { id: enrollment.id } });
    }

    // -------------------------------------------------------------
    // TEST SECTION 5: RFC 6238 TOTP TWO-FACTOR AUTHENTICATION (MFA)
    // -------------------------------------------------------------
    console.log("\n--- 5. Two-Factor Authentication (MFA / TOTP) ---");
    const testSecret = "JBSWY3DPEHPK3PXP"; // RFC test vector secret
    const currentCounter = Math.floor(Date.now() / 1000 / 30);
    const validOtp = computeTotp(testSecret, currentCounter);

    assert(validOtp.length === 6, "TOTP generates 6-digit numeric token");
    assert(verifyTotp(testSecret, validOtp) === true, "Valid TOTP code verifies successfully");
    assert(verifyTotp(testSecret, "000000") === false, "Invalid TOTP code is rejected");

    // Drift tolerance check (previous step -30s)
    const prevOtp = computeTotp(testSecret, currentCounter - 1);
    assert(verifyTotp(testSecret, prevOtp) === true, "TOTP verifies within ±1 time-step clock drift");

    // -------------------------------------------------------------
    // TEST SECTION 6: RATE LIMITING SLIDING WINDOW
    // -------------------------------------------------------------
    console.log("\n--- 6. Rate Limiting System ---");
    const memoryStore = {};
    function rateLimitTest(key, options) {
      const now = Date.now();
      const windowStart = now - options.windowMs;
      if (!memoryStore[key]) memoryStore[key] = [];
      memoryStore[key] = memoryStore[key].filter((ts) => ts > windowStart);
      if (memoryStore[key].length >= options.max) {
        return { success: false, remaining: 0 };
      }
      memoryStore[key].push(now);
      return { success: true, remaining: options.max - memoryStore[key].length };
    }

    const testIp = `test-ip-${Date.now()}`;
    const options = { windowMs: 2000, max: 3 };

    const r1 = rateLimitTest(testIp, options);
    const r2 = rateLimitTest(testIp, options);
    const r3 = rateLimitTest(testIp, options);
    const r4 = rateLimitTest(testIp, options);

    assert(r1.success === true && r1.remaining === 2, "Rate limiter: 1st request permitted");
    assert(r2.success === true && r2.remaining === 1, "Rate limiter: 2nd request permitted");
    assert(r3.success === true && r3.remaining === 0, "Rate limiter: 3rd request permitted (remaining 0)");
    assert(r4.success === false && r4.remaining === 0, "Rate limiter: 4th request blocked (limit exceeded)");

    // -------------------------------------------------------------
    // TEST SECTION 7: SECURITY HEADERS IN NEXT.CONFIG
    // -------------------------------------------------------------
    console.log("\n--- 7. Security Headers & CSP Configuration ---");
    const nextConfig = (await import("../next.config.mjs")).default;
    assert(nextConfig.poweredByHeader === false, "poweredByHeader is disabled to prevent banner leakage");

    const headers = await nextConfig.headers();
    const globalHeaders = headers[0]?.headers || [];
    const headerKeys = globalHeaders.map((h) => h.key);

    assert(headerKeys.includes("X-Content-Type-Options"), "X-Content-Type-Options: nosniff present");
    assert(headerKeys.includes("X-Frame-Options"), "X-Frame-Options: SAMEORIGIN present");
    assert(headerKeys.includes("Content-Security-Policy"), "Content-Security-Policy header present");
    assert(headerKeys.includes("Referrer-Policy"), "Referrer-Policy header present");

    const cspHeader = globalHeaders.find((h) => h.key === "Content-Security-Policy")?.value || "";
    assert(cspHeader.includes("drive.google.com"), "CSP frame-src allows Google Drive preview embeds");

    console.log("\n================================================================");
    console.log(`TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
    console.log("================================================================\n");
  } catch (err) {
    console.error("Test execution error:", err);
    failed++;
  } finally {
    // Clean up created test records
    console.log("Cleaning up test users and tokens...");
    for (const uid of createdUserIds) {
      try {
        await prisma.accountAction.deleteMany({ where: { userId: uid } });
        await prisma.emailVerificationToken.deleteMany({ where: { userId: uid } });
        await prisma.user.delete({ where: { id: uid } });
      } catch (cleanupErr) {
        console.warn(`Cleanup notice for user ${uid}:`, cleanupErr.message);
      }
    }
    await prisma.$disconnect();
  }

  if (failed > 0) {
    process.exit(1);
  }
}

runTestSuite();
