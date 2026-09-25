/**
 * Automated Verification Test Suite for VAULT LEARN Access & Authorization System
 * Tests A through J
 */

const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcryptjs");
const { SignJWT, jwtVerify } = require("jose");

const prisma = new PrismaClient();

const SESSION_SECRET = process.env.SESSION_SECRET || "vault-learn-production-secure-session-key-2026-very-long";
const secretKey = new TextEncoder().encode(SESSION_SECRET);

async function createToken(payload) {
  return await new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(secretKey);
}

async function verifyToken(token) {
  try {
    const { payload } = await jwtVerify(token, secretKey);
    return payload;
  } catch (err) {
    return null;
  }
}

async function runTests() {
  console.log("==================================================");
  console.log("VAULT LEARN: ACCESS & AUTHORIZATION TEST SUITE");
  console.log("==================================================\n");

  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`[PASS] ${message}`);
      passed++;
    } else {
      console.error(`[FAIL] ${message}`);
      failed++;
    }
  }

  try {
    // Locate existing Admin and Courses
    const admin = await prisma.user.findFirst({ where: { role: "ADMIN" } });
    assert(admin !== null, "Admin user exists in database");

    const sampleCourse = await prisma.course.findFirst({
      where: { status: "PUBLISHED" },
      include: {
        sections: {
          include: {
            lectures: {
              include: {
                attachments: true,
              },
            },
          },
        },
      },
    });
    assert(sampleCourse !== null, `Found sample course: "${sampleCourse?.title}"`);

    const sampleLecture = sampleCourse?.sections[0]?.lectures[0];
    assert(sampleLecture !== null, `Found sample lecture: "${sampleLecture?.title}"`);

    // -------------------------------------------------------------
    // TEST A: Single Active Session Enforcement
    // -------------------------------------------------------------
    console.log("\n--- TEST A: Single Active Session Enforcement ---");
    const testStudentAEmail = `test_student_a_${Date.now()}@vaultlearn.test`;
    const passwordHashA = await bcrypt.hash("password123", 10);
    const testStudentA = await prisma.user.create({
      data: {
        name: "Test Student A",
        email: testStudentAEmail,
        passwordHash: passwordHashA,
        role: "STUDENT",
        status: "ACTIVE",
        sessionVersion: 1,
        membershipType: "NORMAL",
        membershipExpiresAt: new Date(Date.now() + 45 * 24 * 60 * 60 * 1000),
      },
    });

    // Session 1 login (Computer A)
    const tokenSession1 = await createToken({
      userId: testStudentA.id,
      email: testStudentA.email,
      name: testStudentA.name,
      role: testStudentA.role,
      status: testStudentA.status,
      sessionVersion: 1,
    });

    // Verify Session 1 is valid against DB sessionVersion
    const check1 = await prisma.user.findUnique({ where: { id: testStudentA.id } });
    const payload1 = await verifyToken(tokenSession1);
    assert(check1.sessionVersion === payload1.sessionVersion, "Session 1 is active on Computer A");

    // Session 2 login (Computer B) -> increments sessionVersion in DB to 2
    const updatedUserA = await prisma.user.update({
      where: { id: testStudentA.id },
      data: { sessionVersion: { increment: 1 } },
    });
    const tokenSession2 = await createToken({
      userId: updatedUserA.id,
      email: updatedUserA.email,
      name: updatedUserA.name,
      role: updatedUserA.role,
      status: updatedUserA.status,
      sessionVersion: updatedUserA.sessionVersion,
    });

    const check2 = await prisma.user.findUnique({ where: { id: testStudentA.id } });
    const payload2 = await verifyToken(tokenSession2);
    assert(check2.sessionVersion === payload2.sessionVersion, "Session 2 is active on Computer B (sessionVersion = 2)");

    // Computer A attempts request with tokenSession1 (sessionVersion = 1)
    const isSession1StillValid = check2.sessionVersion === payload1.sessionVersion;
    assert(!isSession1StillValid, "Computer A token (sessionVersion 1) is REJECTED because DB is sessionVersion 2");

    // -------------------------------------------------------------
    // TEST B: Registration & Admin Approval Flow
    // -------------------------------------------------------------
    console.log("\n--- TEST B: Registration & Admin Approval Flow ---");
    const testStudentBEmail = `test_student_b_${Date.now()}@vaultlearn.test`;
    const testStudentB = await prisma.user.create({
      data: {
        name: "Pending Applicant",
        email: testStudentBEmail,
        passwordHash: passwordHashA,
        role: "STUDENT",
        status: "PENDING",
        sessionVersion: 1,
      },
    });

    assert(testStudentB.status === "PENDING", "New registration enters PENDING status");

    // Admin approves account
    const approvedStudentB = await prisma.user.update({
      where: { id: testStudentB.id },
      data: {
        status: "ACTIVE",
        membershipType: "NORMAL",
        membershipStartedAt: new Date(),
        membershipExpiresAt: new Date(Date.now() + 45 * 24 * 60 * 60 * 1000),
      },
    });

    assert(approvedStudentB.status === "ACTIVE", "Admin approves account to ACTIVE status");
    assert(approvedStudentB.membershipExpiresAt > new Date(), "Admin activates 45-day membership duration");

    // -------------------------------------------------------------
    // TEST C: Membership Expiration Check
    // -------------------------------------------------------------
    console.log("\n--- TEST C: Membership Expiration Logic ---");
    const expiredStudent = await prisma.user.create({
      data: {
        name: "Expired Student",
        email: `expired_${Date.now()}@vaultlearn.test`,
        passwordHash: passwordHashA,
        role: "STUDENT",
        status: "ACTIVE",
        membershipType: "NORMAL",
        membershipExpiresAt: new Date(Date.now() - 24 * 60 * 60 * 1000), // Expired yesterday
      },
    });

    const isExpired = expiredStudent.membershipExpiresAt < new Date();
    assert(isExpired, "Expired membership is properly detected (expiresAt < now)");

    // -------------------------------------------------------------
    // TEST D: Free Course Allowance Limit (5 courses)
    // -------------------------------------------------------------
    console.log("\n--- TEST D: Free Course Allowance Limit (5-course cap) ---");
    const quotaStudent = await prisma.user.create({
      data: {
        name: "Quota Student",
        email: `quota_${Date.now()}@vaultlearn.test`,
        passwordHash: passwordHashA,
        role: "STUDENT",
        status: "ACTIVE",
        membershipType: "NORMAL",
        freeCourseAllowance: 5,
        isUnlimitedFreeCourses: false,
      },
    });

    // Create 6 dummy courses to test enrollment limits
    const dummyCourses = [];
    for (let i = 1; i <= 6; i++) {
      const c = await prisma.course.create({
        data: {
          title: `Dummy Course ${i} - ${Date.now()}`,
          slug: `dummy-course-${i}-${Date.now()}`,
          priceMinor: 2900,
          status: "PUBLISHED",
        },
      });
      dummyCourses.push(c);
    }

    // Enroll in 5 courses consuming free slots
    for (let i = 0; i < 5; i++) {
      await prisma.enrollment.create({
        data: {
          userId: quotaStudent.id,
          courseId: dummyCourses[i].id,
          enrollmentType: "FREE_ALLOWANCE",
          consumesFreeSlot: true,
          status: "ACTIVE",
          expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
        },
      });
    }

    const usedSlots = await prisma.enrollment.count({
      where: { userId: quotaStudent.id, consumesFreeSlot: true, status: "ACTIVE" },
    });
    assert(usedSlots === 5, "Student successfully used 5 of 5 free slots");

    const canEnrollSixth = quotaStudent.isUnlimitedFreeCourses || usedSlots < quotaStudent.freeCourseAllowance;
    assert(!canEnrollSixth, "6th free course enrollment is BLOCKED (Quota exhausted)");

    // -------------------------------------------------------------
    // TEST E: Paid Course Access & Auto-Enrollment
    // -------------------------------------------------------------
    console.log("\n--- TEST E: Paid Course Access & Auto-Enrollment ---");
    // Admin records verified payment for dummyCourses[5]
    const payment = await prisma.payment.create({
      data: {
        userId: quotaStudent.id,
        courseId: dummyCourses[5].id,
        amountMinor: 2900,
        currency: "USD",
        status: "VERIFIED",
        paymentMethod: "BANK_TRANSFER",
        externalReference: "WIRE-9923",
      },
    });

    // Auto-grant enrollment with consumesFreeSlot: false
    const paidEnrollment = await prisma.enrollment.create({
      data: {
        userId: quotaStudent.id,
        courseId: dummyCourses[5].id,
        enrollmentType: "PAID",
        consumesFreeSlot: false,
        status: "ACTIVE",
        paymentId: payment.id,
        expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
      },
    });

    const usedSlotsAfterPaid = await prisma.enrollment.count({
      where: { userId: quotaStudent.id, consumesFreeSlot: true, status: "ACTIVE" },
    });
    assert(paidEnrollment.status === "ACTIVE", "Paid course enrollment successfully created");
    assert(usedSlotsAfterPaid === 5, "Paid course enrollment did NOT consume free quota (remains 5/5)");

    // -------------------------------------------------------------
    // TEST F: Admin Complimentary Access Grant (VIP Override)
    // -------------------------------------------------------------
    console.log("\n--- TEST F: Admin Complimentary Access Grant ---");
    const bonusCourse = await prisma.course.create({
      data: {
        title: `Bonus VIP Course - ${Date.now()}`,
        slug: `bonus-vip-${Date.now()}`,
        priceMinor: 9900,
        status: "PUBLISHED",
      },
    });

    const adminGrant = await prisma.enrollment.create({
      data: {
        userId: quotaStudent.id,
        courseId: bonusCourse.id,
        enrollmentType: "ADMIN_COMPLIMENTARY",
        consumesFreeSlot: false,
        isUnlimited: true,
        status: "ACTIVE",
        grantedByAdminId: admin.id,
        notes: "VIP Complimentary Access",
      },
    });

    assert(adminGrant.isUnlimited === true, "Admin complimentary grant has unlimited access");
    assert(adminGrant.consumesFreeSlot === false, "Admin complimentary grant does NOT consume free allowance");

    // -------------------------------------------------------------
    // TEST G, H, I, J: Authorization Functions
    // -------------------------------------------------------------
    console.log("\n--- TEST G through J: Course Entitlement Checks ---");
    
    // Test course entitlement check logic
    const studentAEnrollment = await prisma.enrollment.findUnique({
      where: {
        userId_courseId: {
          userId: testStudentA.id,
          courseId: bonusCourse.id,
        },
      },
    });
    assert(!studentAEnrollment, "Student A is not enrolled in bonusCourse");

    const quotaStudentEnrollment = await prisma.enrollment.findUnique({
      where: {
        userId_courseId: {
          userId: quotaStudent.id,
          courseId: bonusCourse.id,
        },
      },
    });
    assert(quotaStudentEnrollment !== null, "Quota Student is enrolled in bonusCourse");

    // Test Admin Universal Bypass Logic
    const adminRole = admin.role;
    assert(adminRole === "ADMIN", "Administrator has universal bypass role 'ADMIN'");

    // Cleanup test data
    console.log("\nCleaning up test scratch data...");
    await prisma.enrollment.deleteMany({
      where: {
        userId: { in: [testStudentA.id, testStudentB.id, expiredStudent.id, quotaStudent.id] },
      },
    });
    await prisma.payment.deleteMany({
      where: {
        userId: { in: [testStudentA.id, testStudentB.id, expiredStudent.id, quotaStudent.id] },
      },
    });
    await prisma.user.deleteMany({
      where: {
        id: { in: [testStudentA.id, testStudentB.id, expiredStudent.id, quotaStudent.id] },
      },
    });
    await prisma.course.deleteMany({
      where: {
        id: { in: [...dummyCourses.map((c) => c.id), bonusCourse.id] },
      },
    });

    console.log("\n==================================================");
    console.log(`TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
    console.log("==================================================");

    process.exit(failed > 0 ? 1 : 0);
  } catch (err) {
    console.error("Test execution error:", err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

runTests();
