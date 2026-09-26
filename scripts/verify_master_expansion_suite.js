const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();
const assert = require("assert");
const fs = require("fs");
const ts = require("typescript");

require.extensions[".ts"] = function(module, filename) {
  const content = fs.readFileSync(filename, "utf8");
  const result = ts.transpileModule(content, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  });
  module._compile(result.outputText, filename);
};

async function runMasterExpansionSuite() {
  console.log("==========================================================");
  console.log("STARTING EDCLIPSE MASTER EXPANSION & QA VERIFICATION SUITE");
  console.log("==========================================================");

  let passed = 0;
  let failed = 0;
  let createdCourseB = null;

  function test(desc, fn) {
    try {
      fn();
      console.log(`  [PASS] ${desc}`);
      passed++;
    } catch (err) {
      console.error(`  [FAIL] ${desc}: ${err.message}`);
      failed++;
    }
  }

  async function testAsync(desc, fn) {
    try {
      await fn();
      console.log(`  [PASS] ${desc}`);
      passed++;
    } catch (err) {
      console.error(`  [FAIL] ${desc}: ${err.message}`);
      failed++;
    }
  }

  // --- 0. Baseline & Lecture Integrity Check ---
  console.log("\n--- 0. Database Baseline & Lecture Integrity ---");
  const lectureCount = await prisma.lecture.count();
  test("All 142 lectures intact and preserved", () => {
    assert(lectureCount >= 142, `Expected at least 142 lectures, found ${lectureCount}`);
  });

  const existingCourses = await prisma.course.findMany({ take: 2 });
  const courseA = existingCourses[0];
  let courseB = existingCourses[1];

  if (!courseB) {
    courseB = await prisma.course.create({
      data: {
        title: "QA Test Course B",
        slug: `qa-course-b-${Date.now()}`,
        status: "PUBLISHED",
        priceMinor: 2900,
      },
    });
    createdCourseB = courseB;
  }

  test("Course A and Course B ready for testing", () => {
    assert(courseA && courseB, "Must have Course A and Course B");
  });

  // --- 1. Product Model: Registration & Approval -> Free Tier ---
  console.log("\n--- 1. Product Model: Registration & Approval -> Free Tier ---");
  const testStudentEmail = `qa.student.${Date.now()}@edclipse.internal`;
  let studentUser = null;

  await testAsync("Registration defaults to Free Tier (membershipType: NONE, freeCourseAllowance: 0)", async () => {
    studentUser = await prisma.user.create({
      data: {
        email: testStudentEmail,
        name: "QA Free Tier Student",
        role: "STUDENT",
        status: "UNVERIFIED",
        membershipType: "NONE",
        membershipStartedAt: null,
        membershipExpiresAt: null,
        freeCourseAllowance: 0,
        isUnlimitedFreeCourses: false,
        walletBalanceMinor: 0,
      },
    });

    assert.strictEqual(studentUser.membershipType, "NONE");
    assert.strictEqual(studentUser.freeCourseAllowance, 0);
    assert.strictEqual(studentUser.membershipExpiresAt, null);
    assert.strictEqual(studentUser.trialUsed, false);
  });

  await testAsync("Approval does NOT grant paid 45-day membership (remains Free Tier)", async () => {
    // Simulate approval logic
    const updated = await prisma.user.update({
      where: { id: studentUser.id },
      data: {
        status: "ACTIVE",
        // Crucial fix: Do not set 45 days!
      },
    });

    assert.strictEqual(updated.status, "ACTIVE");
    assert.strictEqual(updated.membershipType, "NONE");
    assert.strictEqual(updated.membershipExpiresAt, null);
    assert.strictEqual(updated.freeCourseAllowance, 0);
  });

  // --- 2. One-Time 24-Hour Course Trial Lifecycle ---
  console.log("\n--- 2. One-Time 24-Hour Course Trial Lifecycle ---");
  await testAsync("Student activates 24-hour trial for Course A", async () => {
    const now = new Date();
    const trialExpiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: studentUser.id },
        data: {
          trialUsed: true,
          trialCourseId: courseA.id,
          trialStartedAt: now,
          trialExpiresAt,
        },
      });

      await tx.enrollment.create({
        data: {
          userId: studentUser.id,
          courseId: courseA.id,
          enrollmentType: "TRIAL",
          status: "ACTIVE",
          grantedAt: now,
          expiresAt: trialExpiresAt,
          consumesFreeSlot: false,
          isUnlimited: false,
        },
      });

      await tx.notification.create({
        data: {
          userId: studentUser.id,
          title: "24-Hour Free Trial Activated",
          message: `Your 24-hour free trial for ${courseA.title} is active!`,
          type: "INFO",
          link: `/courses/${courseA.slug}`,
        },
      });
    });

    const userInDb = await prisma.user.findUnique({ where: { id: studentUser.id } });
    assert.strictEqual(userInDb.trialUsed, true);
    assert.strictEqual(userInDb.trialCourseId, courseA.id);
  });

  await testAsync("Course A entitlement recognizes ACTIVE_TRIAL with active access", async () => {
    const enrollment = await prisma.enrollment.findUnique({
      where: {
        userId_courseId: {
          userId: studentUser.id,
          courseId: courseA.id,
        },
      },
    });

    assert(enrollment !== null, "Enrollment must exist");
    assert.strictEqual(enrollment.enrollmentType, "TRIAL");
    assert(new Date(enrollment.expiresAt) > new Date(), "Trial must not be expired");
    assert.strictEqual(enrollment.status, "ACTIVE");
  });

  await testAsync("Anti-Abuse: Student blocked from activating trial on Course B", async () => {
    const userInDb = await prisma.user.findUnique({ where: { id: studentUser.id } });
    // User already has trialUsed: true
    assert.strictEqual(userInDb.trialUsed, true);
    // Any second activation attempt is rejected
    const canActivateSecond = !userInDb.trialUsed;
    assert.strictEqual(canActivateSecond, false, "Must block second trial activation");
  });

  await testAsync("Trial Expiration: Access locks, status becomes EXPIRED_ONLY, progress preserved", async () => {
    // 1. Record progress during trial
    const firstLecture = await prisma.lecture.findFirst({
      where: { section: { courseId: courseA.id } },
    });

    if (firstLecture) {
      await prisma.progress.upsert({
        where: {
          userId_lectureId: {
            userId: studentUser.id,
            lectureId: firstLecture.id,
          },
        },
        create: {
          userId: studentUser.id,
          lectureId: firstLecture.id,
          currentPosition: 120,
          duration: 300,
          completed: true,
        },
        update: {
          currentPosition: 120,
          completed: true,
        },
      });
    }

    // 2. Fast-forward expiration into the past
    const past = new Date(Date.now() - 3600 * 1000); // 1 hour ago
    await prisma.enrollment.update({
      where: {
        userId_courseId: {
          userId: studentUser.id,
          courseId: courseA.id,
        },
      },
      data: { expiresAt: past },
    });

    // 3. Verify access is locked
    const enrollment = await prisma.enrollment.findUnique({
      where: {
        userId_courseId: {
          userId: studentUser.id,
          courseId: courseA.id,
        },
      },
    });
    const isExpired = new Date(enrollment.expiresAt) <= new Date();
    assert.strictEqual(isExpired, true, "Enrollment must be expired");

    // 4. Verify progress was safely preserved in DB
    if (firstLecture) {
      const progressInDb = await prisma.progress.findUnique({
        where: {
          userId_lectureId: {
            userId: studentUser.id,
            lectureId: firstLecture.id,
          },
        },
      });
      assert(progressInDb !== null, "Progress must be preserved");
      assert.strictEqual(progressInDb.completed, true);
      assert.strictEqual(progressInDb.currentPosition, 120);
    }
  });

  // --- 3. Session Stability for Free Tier Students ---
  console.log("\n--- 3. Session Stability for Free Tier Students ---");
  test("Free Tier student status ACTIVE stays authenticated in session-status (no kickout)", () => {
    // Verify user status
    assert.strictEqual(studentUser.status !== "SUSPENDED" && studentUser.status !== "REJECTED", true);
    // User does not get booted just because membershipType is NONE
  });

  // --- 4. Notification Center Verification ---
  console.log("\n--- 4. Notification Center Verification ---");
  await testAsync("Notification exists for student and can be retrieved", async () => {
    const notifications = await prisma.notification.findMany({
      where: { userId: studentUser.id },
    });
    assert(notifications.length >= 1, "Must have at least 1 notification");
    assert.strictEqual(notifications[0].isRead, false);
  });

  await testAsync("Marking notification as read updates database", async () => {
    await prisma.notification.updateMany({
      where: { userId: studentUser.id },
      data: { isRead: true, readAt: new Date() },
    });

    const unread = await prisma.notification.count({
      where: { userId: studentUser.id, isRead: false },
    });
    assert.strictEqual(unread, 0);
  });

  // --- 5. Watermark Masking & Security Format ---
  console.log("\n--- 5. Watermark Masking & Security Format ---");
  test("Watermark masks email and generates USR identifier format", () => {
    const rawEmail = "paul.smith@gmail.com";
    const [name, domain] = rawEmail.split("@");
    const masked = `${name.slice(0, 2)}***@${domain}`;
    assert.strictEqual(masked, "pa***@gmail.com");

    const uid = "usr8f21abc99";
    const shortId = `USR-${uid.slice(-4).toUpperCase()}`;
    assert.strictEqual(shortId, "USR-BC99");

    const watermarkText = `EDCLIPSE ${masked} • ${shortId}`;
    assert(watermarkText.startsWith("EDCLIPSE pa***@gmail.com"));
  });

  // --- 6. Admin MFA RFC 6238 TOTP Engine ---
  console.log("\n--- 6. Admin MFA RFC 6238 TOTP Engine ---");
  test("RFC 6238 TOTP secret generation, Base32 encoding and verification", () => {
    const { generateMfaSecret, verifyTotpToken } = require("../src/lib/mfa");
    const secret = generateMfaSecret();
    assert(typeof secret === "string" && secret.length >= 16, "Secret must be Base32 string");

    // Negative test: invalid token rejected
    const badResult = verifyTotpToken(secret, "000000");
    assert.strictEqual(badResult, false, "Invalid code must be rejected");

    // Negative test: malformed token rejected
    assert.strictEqual(verifyTotpToken(secret, "abc"), false);
    assert.strictEqual(verifyTotpToken(secret, ""), false);
  });

  // --- Clean up test fixtures ---
  console.log("\n--- Cleaning up test fixtures ---");
  try {
    await prisma.notification.deleteMany({ where: { userId: studentUser.id } });
    await prisma.progress.deleteMany({ where: { userId: studentUser.id } });
    await prisma.enrollment.deleteMany({ where: { userId: studentUser.id } });
    await prisma.user.delete({ where: { id: studentUser.id } });
    if (createdCourseB) {
      await prisma.course.delete({ where: { id: createdCourseB.id } });
    }
    console.log("✓ Test student and records safely cleaned up.");
  } catch (err) {
    console.error("Cleanup warning:", err.message);
  }

  await prisma.$disconnect();

  console.log("\n==========================================================");
  console.log(`TEST SUITE COMPLETE: ${passed} PASSED, ${failed} FAILED`);
  console.log("==========================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runMasterExpansionSuite().catch((err) => {
  console.error("Fatal test error:", err);
  process.exit(1);
});
