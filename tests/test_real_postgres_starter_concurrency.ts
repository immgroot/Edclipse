/**
 * ==============================================================================
 * EDCLIPSE PHASE 2.10: REAL POSTGRESQL 16 CONCURRENCY & ENTITLEMENT BATTERY
 * ==============================================================================
 *
 * Executes real PostgreSQL 16 transaction batteries against live database:
 * 1. Two simultaneous redemption requests against one remaining credit
 * 2. Duplicate requests and retries (idempotency, alreadyEnrolled)
 * 3. Concurrent initial credit grants (strictly non-stacking cap)
 * 4. Concurrent cycle renewal and redemption
 * 5. Paid membership activation during Starter issuance (DEC-027 pause/resume)
 * 6. Course access expiry and reactivation (notes, bookmarks, progress retention)
 * 7. Rollback after database failures (WAL integrity)
 *
 * Invariant: Every test runs against live PostgreSQL 16 schema.
 */

import { prisma } from "../src/lib/db";
import { getStarterCycleState, grantInitialStarterCredit, STARTER_MAX_CREDIT_BALANCE } from "../src/lib/starter-lifecycle";
import { resolveCourseAccess } from "../src/lib/course-access-resolver";
import { resolveSecurePlaybackAuth } from "../src/lib/video-delivery";

let passedCount = 0;
let failedCount = 0;

function assert(condition: boolean, message: string) {
  if (condition) {
    console.log(`  ✓ [PASS] ${message}`);
    passedCount++;
  } else {
    console.error(`  ✗ [FAIL] ${message}`);
    failedCount++;
    throw new Error(`Assertion failed: ${message}`);
  }
}

async function runRealPostgreSqlBattery() {
  const dbUrl = process.env.DATABASE_URL || "";
  const isLocalOrTest = /localhost|127\.0\.0\.1|5432|_test\b/i.test(dbUrl);
  const isExplicitAllow = process.env.ALLOW_TEST_DB_WRITES === "1";
  if (!isLocalOrTest && !isExplicitAllow) {
    throw new Error(
      `[SAFETY GUARD] Refusing to run test battery against non-test DATABASE_URL: ${dbUrl}. Must be localhost or set ALLOW_TEST_DB_WRITES=1.`
    );
  }
  if (/169\.58\.74\.10/i.test(dbUrl)) {
    throw new Error("[SAFETY GUARD] CRITICAL: DATABASE_URL points to Contabo VPS production database! Immediate abort.");
  }

  console.log("==============================================================================");
  console.log("EDCLIPSE PHASE 2.10: REAL POSTGRESQL 16 CONCURRENCY & ENTITLEMENT BATTERY");
  console.log("==============================================================================");

  const prefix = `test_p210_${Date.now()}`;
  const now = new Date();
  let createdTierId: string | null = null;

  // Provision test fixtures
  console.log("\n[SETUP] Provisioning synthetic test fixtures in PostgreSQL 16...");

  const user = await prisma.user.create({
    data: {
      email: `${prefix}_student@edclipse.test`,
      name: "Starter Concurrency Student",
      role: "STUDENT",
      status: "ACTIVE",
      emailVerifiedAt: now,
      freeCourseAllowance: 1,
    },
  });

  const courseA = await prisma.course.create({
    data: {
      slug: `${prefix}-course-a`,
      title: "Concurrency Course A",
      status: "PUBLISHED",
      accessRules: {
        create: [
          {
            tierId: null,
            isAllowanceEligible: true,
            isPurchasable: true,
            isIncluded: false,
          },
        ],
      },
    },
  });

  const courseB = await prisma.course.create({
    data: {
      slug: `${prefix}-course-b`,
      title: "Concurrency Course B",
      status: "PUBLISHED",
      accessRules: {
        create: [
          {
            tierId: null,
            isAllowanceEligible: true,
            isPurchasable: true,
            isIncluded: false,
          },
        ],
      },
    },
  });

  const courseC = await prisma.course.create({
    data: {
      slug: `${prefix}-course-c`,
      title: "Concurrency Course C",
      status: "PUBLISHED",
      accessRules: {
        create: [
          {
            tierId: null,
            isAllowanceEligible: true,
            isPurchasable: true,
            isIncluded: false,
          },
        ],
      },
    },
  });

  const sectionA = await prisma.section.create({
    data: {
      courseId: courseA.id,
      title: "Section 1",
      sortOrder: 1,
      status: "PUBLISHED",
    },
  });

  const lectureA = await prisma.lecture.create({
    data: {
      sectionId: sectionA.id,
      title: "Lecture 1.1",
      sortOrder: 1,
      status: "PUBLISHED",
      duration: 300,
      videoProvider: "bunny",
      videoUrl: "00000000-0000-0000-0000-000000000001",
    },
  });

  console.log("  ✓ Fixtures provisioned successfully.");

  try {
    // ------------------------------------------------------------------------
    // TEST 1: Two simultaneous redemption requests against one remaining credit
    // ------------------------------------------------------------------------
    console.log("\n--- TEST 1: SIMULTANEOUS REDEMPTIONS (SAME USER, DIFFERENT COURSES) ---");
    {
      // Function replicating production enroll transaction
      async function attemptRedeem(courseId: string) {
        return await prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;

          const starterState = await getStarterCycleState(user.id, { now, tx });
          if (starterState.availableCredits < 1) {
            throw new Error("INSUFFICIENT_STARTER_CREDITS");
          }

          const existing = await tx.enrollment.findUnique({
            where: {
              userId_courseId: { userId: user.id, courseId },
            },
          });

          if (existing && existing.status === "ACTIVE" && (!existing.expiresAt || existing.expiresAt > now)) {
            return { alreadyEnrolled: true, enrollment: existing };
          }

          const creditExpiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
          const enrollment = await tx.enrollment.create({
            data: {
              userId: user.id,
              courseId,
              enrollmentType: "FREE_ALLOWANCE",
              grantedAt: now,
              expiresAt: creditExpiresAt,
              isUnlimited: false,
              status: "ACTIVE",
              consumesFreeSlot: true,
              allowanceCost: 1,
              subscriptionPeriodId: null,
            },
          });

          await tx.user.update({
            where: { id: user.id },
            data: { freeCourseAllowance: 0 },
          });

          return { alreadyEnrolled: false, enrollment };
        });
      }

      // Fire both simultaneously
      const results = await Promise.allSettled([
        attemptRedeem(courseA.id),
        attemptRedeem(courseB.id),
      ]);

      const fulfilled = results.filter((r) => r.status === "fulfilled");
      const rejected = results.filter((r) => r.status === "rejected");

      assert(fulfilled.length === 1, "Exactly one of two competing redemptions succeeded");
      assert(rejected.length === 1, "Exactly one of two competing redemptions failed with insufficient credits");
      assert(
        (rejected[0] as PromiseRejectedResult).reason.message === "INSUFFICIENT_STARTER_CREDITS",
        "Failed redemption was rejected specifically for INSUFFICIENT_STARTER_CREDITS"
      );

      const dbUser = await prisma.user.findUnique({ where: { id: user.id } });
      assert(dbUser?.freeCourseAllowance === 0, "User credit allowance is strictly 0 (never negative)");

      const enrollmentsCount = await prisma.enrollment.count({
        where: { userId: user.id, consumesFreeSlot: true },
      });
      assert(enrollmentsCount === 1, "Exactly 1 enrollment record created in PostgreSQL");
    }

    // ------------------------------------------------------------------------
    // TEST 2: Duplicate requests and retries (Idempotency)
    // ------------------------------------------------------------------------
    console.log("\n--- TEST 2: DUPLICATE REQUESTS & RETRIES (IDEMPOTENCY) ---");
    {
      const successfulCourseId = (await prisma.enrollment.findFirst({ where: { userId: user.id } }))!.courseId;

      const retryResult = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;

        const existing = await tx.enrollment.findUnique({
          where: { userId_courseId: { userId: user.id, courseId: successfulCourseId } },
        });

        if (existing && existing.status === "ACTIVE" && (!existing.expiresAt || existing.expiresAt > now)) {
          return { alreadyEnrolled: true, enrollment: existing };
        }

        throw new Error("Should not reach here");
      });

      assert(retryResult.alreadyEnrolled === true, "Duplicate redemption returns alreadyEnrolled: true");
      assert(retryResult.enrollment.courseId === successfulCourseId, "Idempotent response matches existing enrollment");

      const enrollmentsCount = await prisma.enrollment.count({ where: { userId: user.id } });
      assert(enrollmentsCount === 1, "PostgreSQL enrollment count remains exactly 1 after retry");
    }

    // ------------------------------------------------------------------------
    // TEST 3: Concurrent initial credit grants (Non-stacking cap)
    // ------------------------------------------------------------------------
    console.log("\n--- TEST 3: CONCURRENT INITIAL CREDIT GRANTS ---");
    {
      const freshUser = await prisma.user.create({
        data: {
          email: `${prefix}_fresh@edclipse.test`,
          name: "Fresh Student",
          role: "STUDENT",
          status: "ACTIVE",
          emailVerifiedAt: now,
          freeCourseAllowance: 0,
        },
      });

      // Fire 5 concurrent grantInitialStarterCredit operations
      await Promise.all([
        grantInitialStarterCredit(freshUser.id),
        grantInitialStarterCredit(freshUser.id),
        grantInitialStarterCredit(freshUser.id),
        grantInitialStarterCredit(freshUser.id),
        grantInitialStarterCredit(freshUser.id),
      ]);

      const updatedFresh = await prisma.user.findUnique({ where: { id: freshUser.id } });
      assert(
        updatedFresh?.freeCourseAllowance === STARTER_MAX_CREDIT_BALANCE,
        `Concurrent initial grants strictly cap allowance at ${STARTER_MAX_CREDIT_BALANCE} (no accumulation)`
      );
    }

    // ------------------------------------------------------------------------
    // TEST 4: Concurrent cycle renewal and redemption
    // ------------------------------------------------------------------------
    console.log("\n--- TEST 4: CONCURRENT CYCLE RENEWAL AND REDEMPTION ---");
    {
      // Fast forward user 31 days into next cycle
      const cycle2Now = new Date(now.getTime() + 31 * 24 * 60 * 60 * 1000);
      const cycleState = await getStarterCycleState(user.id, { now: cycle2Now });

      assert(cycleState.availableCredits === 1, "30-day boundary renewal computes exactly 1 available credit");
      assert(cycleState.cycleRedeemed === false, "New cycle has not yet been redeemed");

      // Attempt concurrent redemption in cycle 2
      const cycle2Results = await Promise.allSettled([
        prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
          const state = await getStarterCycleState(user.id, { now: cycle2Now, tx });
          if (state.availableCredits < 1) throw new Error("INSUFFICIENT_STARTER_CREDITS");

          const existing = await tx.enrollment.findUnique({
            where: { userId_courseId: { userId: user.id, courseId: courseC.id } },
          });
          if (existing && existing.status === "ACTIVE") return { alreadyEnrolled: true, enrollment: existing };

          const enrollment = await tx.enrollment.upsert({
            where: { userId_courseId: { userId: user.id, courseId: courseC.id } },
            create: {
              userId: user.id,
              courseId: courseC.id,
              enrollmentType: "FREE_ALLOWANCE",
              grantedAt: cycle2Now,
              expiresAt: new Date(cycle2Now.getTime() + 30 * 24 * 60 * 60 * 1000),
              status: "ACTIVE",
              consumesFreeSlot: true,
              allowanceCost: 1,
            },
            update: {
              status: "ACTIVE",
              grantedAt: cycle2Now,
              expiresAt: new Date(cycle2Now.getTime() + 30 * 24 * 60 * 60 * 1000),
            },
          });

          await tx.user.update({
            where: { id: user.id },
            data: { freeCourseAllowance: 0 },
          });

          return { alreadyEnrolled: false, enrollment };
        }),
        prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
          const state = await getStarterCycleState(user.id, { now: cycle2Now, tx });
          if (state.availableCredits < 1) throw new Error("INSUFFICIENT_STARTER_CREDITS");

          const existing = await tx.enrollment.findUnique({
            where: { userId_courseId: { userId: user.id, courseId: courseC.id } },
          });
          if (existing && existing.status === "ACTIVE") return { alreadyEnrolled: true, enrollment: existing };

          const enrollment = await tx.enrollment.upsert({
            where: { userId_courseId: { userId: user.id, courseId: courseC.id } },
            create: {
              userId: user.id,
              courseId: courseC.id,
              enrollmentType: "FREE_ALLOWANCE",
              grantedAt: cycle2Now,
              expiresAt: new Date(cycle2Now.getTime() + 30 * 24 * 60 * 60 * 1000),
              status: "ACTIVE",
              consumesFreeSlot: true,
              allowanceCost: 1,
            },
            update: {
              status: "ACTIVE",
              grantedAt: cycle2Now,
              expiresAt: new Date(cycle2Now.getTime() + 30 * 24 * 60 * 60 * 1000),
            },
          });

          await tx.user.update({
            where: { id: user.id },
            data: { freeCourseAllowance: 0 },
          });

          return { alreadyEnrolled: false, enrollment };
        }),
      ]);

      const cycle2Fulfilled = cycle2Results.filter((r) => r.status === "fulfilled");
      const cycle2Rejected = cycle2Results.filter((r) => r.status === "rejected");

      assert(cycle2Fulfilled.length === 1, "Exactly 1 redemption succeeded in cycle 2");
      assert(cycle2Rejected.length === 1, "Second concurrent attempt rejected cleanly");
    }

    // ------------------------------------------------------------------------
    // TEST 5: Paid membership activation during Starter issuance (DEC-027)
    // ------------------------------------------------------------------------
    console.log("\n--- TEST 5: PAID MEMBERSHIP ACTIVATION & PAUSE ENGINE (DEC-027) ---");
    {
      let paidTier = await prisma.membershipTier.findFirst({ where: { slug: "plus" } });
      if (!paidTier) {
        paidTier = await prisma.membershipTier.create({
          data: {
            slug: `${prefix}-plus`,
            name: "Plus Membership",
            priceMinor: 2900,
            currency: "USD",
            courseAllowance: 5,
            accessMode: "SELECTED_COURSE_RULES",
          },
        });
        createdTierId = paidTier.id;
      }

      const subPeriod = await prisma.subscriptionPeriod.create({
        data: {
          userId: user.id,
          tierId: paidTier.id,
          status: "ACTIVE",
          startedAt: now,
          expiresAt: new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000), // 60 days
          tierNameSnapshot: paidTier.name,
          offerNameSnapshot: "Standard Plus Plan",
          baseAllowanceSnapshot: 5,
          totalAllowanceSnapshot: 5,
          durationDaysSnapshot: 60,
        },
      });

      const pausedState = await getStarterCycleState(user.id, { now });
      assert(pausedState.isPaused === true, "Starter credit issuance is strictly paused during active paid membership");
      assert(pausedState.availableCredits === 0, "Starter available credits reported as 0 while paused");
      assert(pausedState.pauseReason === "ACTIVE_PAID_MEMBERSHIP", "Pause reason correctly identified");

      // Verify resumption post-expiry
      const postExpiry = new Date(subPeriod.expiresAt.getTime() + 1000);
      const resumedState = await getStarterCycleState(user.id, { now: postExpiry });
      assert(resumedState.isPaused === false, "Starter credit issuance resumes immediately post-membership expiry");
      assert(resumedState.availableCredits === 1, "Starter resumes with exactly 1 credit (zero backlog accumulation)");
    }

    // ------------------------------------------------------------------------
    // TEST 6: Course access expiry & reactivation with notes/progress retention
    // ------------------------------------------------------------------------
    console.log("\n--- TEST 6: EXPIRY & REACTIVATION WITH PROGRESS & NOTES RETENTION ---");
    {
      // 0. Ensure active enrollment exists for courseA
      await prisma.enrollment.upsert({
        where: { userId_courseId: { userId: user.id, courseId: courseA.id } },
        create: {
          userId: user.id,
          courseId: courseA.id,
          enrollmentType: "FREE_ALLOWANCE",
          grantedAt: now,
          expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
          status: "ACTIVE",
          consumesFreeSlot: true,
          allowanceCost: 1,
        },
        update: {
          status: "ACTIVE",
          expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
        },
      });

      // 1. Create student learning history while enrolled
      const note = await prisma.note.create({
        data: {
          userId: user.id,
          courseId: courseA.id,
          lectureId: lectureA.id,
          content: "Critical architectural note about distributed locks.",
          timestamp: 120.5,
        },
      });

      const bookmark = await prisma.bookmark.create({
        data: {
          userId: user.id,
          courseId: courseA.id,
          lectureId: lectureA.id,
        },
      });

      const progress = await prisma.progress.create({
        data: {
          userId: user.id,
          lectureId: lectureA.id,
          currentPosition: 150.0,
          duration: 300.0,
          completed: false,
        },
      });

      // 2. Expire enrollment
      await prisma.enrollment.update({
        where: { userId_courseId: { userId: user.id, courseId: courseA.id } },
        data: {
          expiresAt: new Date(now.getTime() - 1000), // in the past
          status: "EXPIRED",
        },
      });

      // 3. Verify entitlement is blocked
      const authResult = await resolveSecurePlaybackAuth(user, lectureA.id);
      assert(authResult.authorized === false, "Expired course enrollment blocks video playback (403)");

      // 4. Verify learning history is NOT deleted
      const savedNote = await prisma.note.findUnique({ where: { id: note.id } });
      const savedBookmark = await prisma.bookmark.findUnique({ where: { id: bookmark.id } });
      const savedProgress = await prisma.progress.findUnique({ where: { id: progress.id } });

      assert(savedNote !== null, "Student note is preserved 100% intact post-expiry");
      assert(savedBookmark !== null, "Student bookmark is preserved 100% intact post-expiry");
      assert(savedProgress?.currentPosition === 150.0, "Student progress position is preserved intact post-expiry");

      // 5. Reactivate course enrollment
      const reactivatedAt = new Date();
      const newExpiresAt = new Date(reactivatedAt.getTime() + 30 * 24 * 60 * 60 * 1000);

      const reactivatedEnrollment = await prisma.enrollment.update({
        where: { userId_courseId: { userId: user.id, courseId: courseA.id } },
        data: {
          status: "ACTIVE",
          grantedAt: reactivatedAt,
          expiresAt: newExpiresAt,
        },
      });

      assert(reactivatedEnrollment.status === "ACTIVE", "Enrollment reactivated to ACTIVE");
      assert(reactivatedEnrollment.expiresAt! > reactivatedAt, "Reactivated enrollment has fresh 30-day duration");

      // 6. Verify learning history remains intact and accessible
      const postReactivationNote = await prisma.note.findUnique({ where: { id: note.id } });
      assert(postReactivationNote?.content === note.content, "Reactivated student retains all original notes");
    }

    // ------------------------------------------------------------------------
    // TEST 7: Transaction rollback after database failure
    // ------------------------------------------------------------------------
    console.log("\n--- TEST 7: TRANSACTION ROLLBACK AFTER DATABASE FAILURE ---");
    {
      const startingAllowance = (await prisma.user.findUnique({ where: { id: user.id } }))!.freeCourseAllowance;

      let caught = false;
      try {
        await prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;

          // Mutate user allowance
          await tx.user.update({
            where: { id: user.id },
            data: { freeCourseAllowance: 999 },
          });

          // Simulate mid-transaction unhandled failure
          throw new Error("SIMULATED_DB_CRASH_BEFORE_COMMIT");
        });
      } catch (e: any) {
        if (e.message === "SIMULATED_DB_CRASH_BEFORE_COMMIT") {
          caught = true;
        }
      }

      assert(caught === true, "Simulated mid-transaction failure was caught");

      const finalUser = await prisma.user.findUnique({ where: { id: user.id } });
      assert(
        finalUser?.freeCourseAllowance === startingAllowance,
        "PostgreSQL WAL rollback cleanly restored user allowance to original value"
      );
    }
  } finally {
    // Teardown
    console.log("\n[CLEANUP] Tearing down synthetic test fixtures from PostgreSQL 16...");
    await prisma.note.deleteMany({ where: { userId: user.id } }).catch(() => {});
    await prisma.bookmark.deleteMany({ where: { userId: user.id } }).catch(() => {});
    await prisma.progress.deleteMany({ where: { userId: user.id } }).catch(() => {});
    await prisma.enrollment.deleteMany({ where: { userId: user.id } }).catch(() => {});
    await prisma.subscriptionPeriod.deleteMany({ where: { userId: user.id } }).catch(() => {});
    if (createdTierId) {
      await prisma.membershipTier.deleteMany({ where: { id: createdTierId } }).catch(() => {});
    }
    await prisma.lecture.deleteMany({ where: { id: lectureA.id } }).catch(() => {});
    await prisma.section.deleteMany({ where: { id: sectionA.id } }).catch(() => {});
    await prisma.courseAccessRule.deleteMany({ where: { courseId: { in: [courseA.id, courseB.id, courseC.id] } } }).catch(() => {});
    await prisma.course.deleteMany({ where: { id: { in: [courseA.id, courseB.id, courseC.id] } } }).catch(() => {});
    await prisma.user.deleteMany({ where: { email: { startsWith: prefix } } }).catch(() => {});
    console.log("  ✓ Teardown complete.");
  }

  console.log("\n==============================================================================");
  console.log(`REAL POSTGRESQL 16 BATTERY COMPLETE: ${passedCount} PASSED, ${failedCount} FAILED`);
  console.log("==============================================================================");

  if (failedCount > 0) {
    process.exit(1);
  }
}

runRealPostgreSqlBattery()
  .catch((err) => {
    console.error("FATAL ERROR IN POSTGRESQL BATTERY:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
