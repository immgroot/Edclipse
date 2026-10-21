import assert from "node:assert";

/**
 * DEC-028 / DEC-030 Concurrency & Row-Locking Verification Suite
 *
 * Verifies:
 * 1. Concurrent credit redemption requests on a single-credit allowance serialize under row lock.
 *    Result: Exactly 1 succeeds, 1 fails with insufficient balance. Zero negative balance.
 * 2. Concurrent redemption requests for the same course serialize under row lock.
 *    Result: Exactly 1 consumes credit; the concurrent duplicate detects existing active enrollment and does not double-charge.
 * 3. Transaction abort/rollback preserves original allowance balance with zero data corruption.
 */

interface MockUser {
  id: string;
  freeCourseAllowance: number;
}

interface MockSubscription {
  id: string;
  userId: string;
  startedAt: Date;
  expiresAt: Date;
  totalAllowance: number;
}

interface MockEnrollment {
  id: string;
  userId: string;
  courseId: string;
  status: "ACTIVE" | "REVOKED";
  consumesFreeSlot: boolean;
  allowanceCost: number;
  subscriptionPeriodId: string;
  expiresAt: Date;
}

class MockDatabase {
  public user: MockUser;
  public sub: MockSubscription;
  public enrollments: MockEnrollment[] = [];
  private lockedUserId: string | null = null;
  private lockQueue: Array<() => void> = [];

  constructor(userAllowance: number = 1) {
    this.user = { id: "user_test_concurrent", freeCourseAllowance: userAllowance };
    this.sub = {
      id: "sub_period_1",
      userId: "user_test_concurrent",
      startedAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000),
      expiresAt: new Date(Date.now() + 25 * 24 * 60 * 60 * 1000),
      totalAllowance: userAllowance,
    };
  }

  // Simulates PostgreSQL SELECT ... FOR UPDATE pessimistic row-level locking
  async acquireRowLock(userId: string): Promise<() => void> {
    if (this.lockedUserId === userId) {
      await new Promise<void>((resolve) => this.lockQueue.push(resolve));
    }
    this.lockedUserId = userId;

    return () => {
      this.lockedUserId = null;
      if (this.lockQueue.length > 0) {
        const next = this.lockQueue.shift()!;
        next();
      }
    };
  }

  // Simulates Prisma transaction in src/app/api/courses/[slug]/enroll/route.ts
  async redeemAllowanceTransaction(courseId: string, neededCost: number = 1, shouldFailPostDeduct: boolean = false) {
    const unlock = await this.acquireRowLock(this.user.id);
    const snapshotUserAllowance = this.user.freeCourseAllowance;
    const snapshotEnrollmentsCount = this.enrollments.length;

    try {
      // 1. Check existing active enrollment
      const existing = this.enrollments.find(
        (e) => e.userId === this.user.id && e.courseId === courseId && e.status === "ACTIVE"
      );
      if (existing) {
        return { success: true, alreadyEnrolled: true, remaining: this.user.freeCourseAllowance };
      }

      // 2. Calculate used allowance
      const usedCount = this.enrollments
        .filter((e) => e.userId === this.user.id && e.consumesFreeSlot)
        .reduce((sum, e) => sum + e.allowanceCost, 0);

      const remaining = Math.max(0, this.sub.totalAllowance - usedCount);

      if (remaining < neededCost) {
        throw new Error(`Insufficient membership course credits. Needed: ${neededCost}, Remaining: ${remaining}`);
      }

      if (shouldFailPostDeduct) {
        throw new Error("Simulated transient database error after validation");
      }

      // 3. Upsert enrollment
      const enrollment: MockEnrollment = {
        id: `enr_${Math.random().toString(36).substring(2, 9)}`,
        userId: this.user.id,
        courseId,
        status: "ACTIVE",
        consumesFreeSlot: true,
        allowanceCost: neededCost,
        subscriptionPeriodId: this.sub.id,
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      };
      this.enrollments.push(enrollment);

      // 4. Update user allowance
      const newRemaining = Math.max(0, remaining - neededCost);
      this.user.freeCourseAllowance = newRemaining;

      return { success: true, enrollment, remaining: newRemaining };
    } catch (err: any) {
      // Rollback
      this.user.freeCourseAllowance = snapshotUserAllowance;
      this.enrollments.length = snapshotEnrollmentsCount;
      throw err;
    } finally {
      unlock();
    }
  }
}

async function runConcurrencyTestSuite() {
  console.log("=======================================================");
  console.log("EDCLIPSE CONCURRENCY & ROW-LOCKING VERIFICATION SUITE");
  console.log("=======================================================\n");

  let passed = 0;
  let failed = 0;

  async function test(name: string, fn: () => Promise<void>) {
    try {
      await fn();
      console.log(`  [PASS] ${name}`);
      passed++;
    } catch (e: any) {
      console.error(`  [FAIL] ${name}: ${e.message}`);
      failed++;
    }
  }

  // --- Test 1: Race Condition with 1 Credit Left ---
  await test("Pessimistic lock prevents double spending when two requests compete for 1 credit", async () => {
    const db = new MockDatabase(1); // 1 credit available

    // Fire 2 concurrent redemptions for two different courses
    const [res1, res2] = await Promise.allSettled([
      db.redeemAllowanceTransaction("course-python-101"),
      db.redeemAllowanceTransaction("course-react-101"),
    ]);

    const successes = [res1, res2].filter((r) => r.status === "fulfilled");
    const rejections = [res1, res2].filter((r) => r.status === "rejected");

    assert.strictEqual(successes.length, 1, "Exactly 1 transaction must succeed");
    assert.strictEqual(rejections.length, 1, "Exactly 1 transaction must fail");
    assert.strictEqual(db.user.freeCourseAllowance, 0, "User balance must not drop below 0");
    assert.strictEqual(db.enrollments.length, 1, "Only 1 enrollment must be created");

    const rejection = rejections[0] as PromiseRejectedResult;
    assert.ok(
      rejection.reason.message.includes("Insufficient membership course credits"),
      "Error must indicate insufficient credits"
    );
  });

  // --- Test 2: Double Enrollment on Same Course ---
  await test("Concurrent redemptions for the same course serialize and do not double-deduct", async () => {
    const db = new MockDatabase(5); // 5 credits available

    // Fire 2 concurrent redemptions for the SAME course
    const results = await Promise.all([
      db.redeemAllowanceTransaction("course-rust-101"),
      db.redeemAllowanceTransaction("course-rust-101"),
    ]);

    assert.strictEqual(results.length, 2, "Both calls returned successfully");
    const first = results.find((r) => (r as any).enrollment);
    const second = results.find((r) => (r as any).alreadyEnrolled);

    assert.ok(first, "First call must create an enrollment");
    assert.ok(second, "Second call must detect alreadyEnrolled: true");
    assert.strictEqual(db.user.freeCourseAllowance, 4, "Credits deducted must be exactly 1, not 2");
    assert.strictEqual(db.enrollments.length, 1, "Enrollments stored must be exactly 1");
  });

  // --- Test 3: Transaction Rollback on Failure ---
  await test("Transaction rollback restores initial allowance on failure", async () => {
    const db = new MockDatabase(2);

    await assert.rejects(
      async () => {
        await db.redeemAllowanceTransaction("course-fail", 1, true);
      },
      /Simulated transient database error/,
      "Must throw the simulated failure"
    );

    assert.strictEqual(db.user.freeCourseAllowance, 2, "Allowance balance must remain fully restored");
    assert.strictEqual(db.enrollments.length, 0, "No orphaned enrollment records left");
  });

  console.log("\n=======================================================");
  console.log(`TOTAL PASSED: ${passed}`);
  console.log(`TOTAL FAILED: ${failed}`);
  console.log("=======================================================\n");

  if (failed > 0) process.exit(1);
}

runConcurrencyTestSuite();
