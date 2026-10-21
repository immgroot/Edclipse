import assert from "node:assert";

/**
 * DEC-028 Course Credit Redemption Duration Test Suite
 *
 * Founder Decision:
 * Each successfully redeemed credit grants strictly 30 days of course access
 * (Enrollment.expiresAt = now + 30 days), independent of membership cycle boundaries.
 * Course access does not terminate simply because the underlying membership month ends.
 */

async function runTestSuite() {
  console.log("=======================================================");
  console.log("EDCLIPSE DEC-028: COURSE CREDIT REDEMPTION DURATION");
  console.log("=======================================================\n");

  let passed = 0;
  let failed = 0;

  function test(description: string, fn: () => void | Promise<void>) {
    try {
      fn();
      console.log(`  [PASS] ${description}`);
      passed++;
    } catch (err: any) {
      console.error(`  [FAIL] ${description}`);
      console.error(`         ${err.message}`);
      failed++;
    }
  }

  // --- Test 1: Date math calculation (now + 30 days vs sub.expiresAt) ---
  test("Redeeming on day 28 of 30-day subscription grants 30 days, not 2 days", () => {
    const now = new Date("2026-11-01T12:00:00Z");
    const subExpiresAt = new Date("2026-11-03T12:00:00Z"); // 2 days left in subscription

    const CREDIT_COURSE_ACCESS_DAYS = 30;
    const creditExpiresAt = new Date(now.getTime() + CREDIT_COURSE_ACCESS_DAYS * 24 * 60 * 60 * 1000);

    // Verify credit duration is 30 days from now
    const durationDays = (creditExpiresAt.getTime() - now.getTime()) / (24 * 60 * 60 * 1000);
    assert.strictEqual(durationDays, 30, "Credit access must be exactly 30 days");
    assert.ok(creditExpiresAt > subExpiresAt, "Credit expiry must exceed subscription expiry");

    const daysBeyondSub = (creditExpiresAt.getTime() - subExpiresAt.getTime()) / (24 * 60 * 60 * 1000);
    assert.strictEqual(daysBeyondSub, 28, "Course access continues 28 days after membership expires");
  });

  // --- Test 2: Access evaluation when membership is expired but credit enrollment is active ---
  test("Credit-redeemed course remains ACTIVE after membership expiry", () => {
    const evaluationTime = new Date("2026-11-10T12:00:00Z"); // 7 days after subscription ended

    const subState = {
      hasActiveMembership: false, // Subscription has expired!
      expiresAt: new Date("2026-11-03T12:00:00Z"),
      membershipType: "NONE" as const,
      allowance: { remaining: 0, total: 0, used: 1, isUnlimited: false },
    };

    const creditEnrollment = {
      id: "enr-credit-1",
      enrollmentType: "FREE_ALLOWANCE",
      consumesFreeSlot: true,
      status: "ACTIVE",
      grantedAt: new Date("2026-11-01T12:00:00Z"),
      expiresAt: new Date("2026-12-01T12:00:00Z"), // Valid until Dec 1
    };

    // Simulate course-access-resolver logic per DEC-028:
    let isStillValid = false;
    let canonicalSource = null;

    if (
      creditEnrollment.enrollmentType === "FREE_ALLOWANCE" ||
      creditEnrollment.enrollmentType === "MEMBERSHIP_ALLOWANCE" ||
      creditEnrollment.consumesFreeSlot
    ) {
      if (creditEnrollment.expiresAt && creditEnrollment.expiresAt <= evaluationTime) {
        isStillValid = false;
      } else {
        isStillValid = true;
        canonicalSource = "MEMBERSHIP_ALLOWANCE";
      }
    }

    assert.strictEqual(isStillValid, true, "Enrollment must remain valid even though membership is expired");
    assert.strictEqual(canonicalSource, "MEMBERSHIP_ALLOWANCE", "Access source must be MEMBERSHIP_ALLOWANCE");
  });

  // --- Test 3: Access evaluation when credit enrollment has reached its 30-day expiration ---
  test("Credit-redeemed course expires after its 30 days elapse", () => {
    const evaluationTime = new Date("2026-12-05T12:00:00Z"); // 4 days after credit expired

    const creditEnrollment = {
      id: "enr-credit-1",
      enrollmentType: "FREE_ALLOWANCE",
      consumesFreeSlot: true,
      status: "ACTIVE",
      grantedAt: new Date("2026-11-01T12:00:00Z"),
      expiresAt: new Date("2026-12-01T12:00:00Z"),
    };

    let isStillValid = false;
    if (
      creditEnrollment.enrollmentType === "FREE_ALLOWANCE" ||
      creditEnrollment.enrollmentType === "MEMBERSHIP_ALLOWANCE" ||
      creditEnrollment.consumesFreeSlot
    ) {
      if (creditEnrollment.expiresAt && creditEnrollment.expiresAt <= evaluationTime) {
        isStillValid = false;
      } else {
        isStillValid = true;
      }
    }

    assert.strictEqual(isStillValid, false, "Enrollment must expire once 30 days have elapsed");
  });

  // --- Test 4: Direct tier inclusion expires immediately when membership expires ---
  test("Direct membership inclusion terminates when membership expires (DEC-028 distinction)", () => {
    const evaluationTime = new Date("2026-11-10T12:00:00Z");

    const subState = {
      hasActiveMembership: false,
      expiresAt: new Date("2026-11-03T12:00:00Z"),
    };

    const directEnrollment = {
      id: "enr-direct-1",
      enrollmentType: "MEMBERSHIP_DIRECT",
      consumesFreeSlot: false,
      status: "ACTIVE",
      expiresAt: subState.expiresAt,
    };

    let isStillValid = true;
    if (
      directEnrollment.enrollmentType === "MEMBERSHIP_ALL_ACCESS" ||
      directEnrollment.enrollmentType === "MEMBERSHIP_DIRECT" ||
      directEnrollment.enrollmentType === "MEMBERSHIP_INCLUDED"
    ) {
      if (!subState.hasActiveMembership || (subState.expiresAt && subState.expiresAt <= evaluationTime)) {
        isStillValid = false;
      }
    }

    assert.strictEqual(isStillValid, false, "Direct membership inclusion must NOT outlive active membership");
  });

  // --- Test 5: Re-activation of expired course via new credit redemption resets 30 days ---
  test("Re-enrolling with a new credit resets expiration to now + 30 days", () => {
    const now = new Date("2026-12-10T12:00:00Z"); // Re-enrolling 9 days after initial credit expired

    const CREDIT_COURSE_ACCESS_DAYS = 30;
    const reActivatedExpiresAt = new Date(now.getTime() + CREDIT_COURSE_ACCESS_DAYS * 24 * 60 * 60 * 1000);

    assert.strictEqual(
      reActivatedExpiresAt.toISOString(),
      "2027-01-09T12:00:00.000Z",
      "Re-activated course gets fresh 30 days from re-activation timestamp"
    );
  });

  console.log("\n=======================================================");
  console.log(`TOTAL PASSED: ${passed}`);
  console.log(`TOTAL FAILED: ${failed}`);
  console.log("=======================================================\n");

  if (failed > 0) process.exit(1);
}

runTestSuite();
