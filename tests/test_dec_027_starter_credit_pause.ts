import assert from "node:assert";
import { isStarterCreditPaused, evaluateStarterCreditIssuance } from "../src/lib/starter-tier";

/**
 * DEC-027 Starter Credit Issuance Pause / Resume Test Suite
 *
 * Founder Decision:
 * - Free Starter 30-day rolling credit issuance is paused while an active qualifying paid membership exists.
 * - Zero deferred Starter credits accumulate during paid periods (No backlog debt).
 * - Resumes deterministically post-expiry without backlog stacking.
 * - Legitimate existing course entitlements and learning progress remain 100% preserved.
 */

async function runTestSuite() {
  console.log("=======================================================");
  console.log("EDCLIPSE DEC-027: STARTER CREDIT PAUSE & RESUME ENGINE");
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

  // --- Test 1: Active Paid Subscription Pauses Starter Issuance ---
  test("Active Core/Plus/Elite subscription pauses Starter credit issuance", () => {
    const now = new Date("2026-11-15T12:00:00Z");
    const activeSub = {
      status: "ACTIVE",
      expiresAt: new Date("2026-12-01T12:00:00Z"),
      tier: { slug: "core" },
    };

    const isPaused = isStarterCreditPaused(activeSub, now);
    assert.strictEqual(isPaused, true, "Paid membership must pause Starter issuance");

    const evalResult = evaluateStarterCreditIssuance({
      userId: "u-123",
      activeSubscription: activeSub,
      now,
    });

    assert.strictEqual(evalResult.isPaused, true);
    assert.strictEqual(evalResult.isEligible, false);
    assert.strictEqual(evalResult.pauseReason, "ACTIVE_PAID_MEMBERSHIP");
    assert.strictEqual(evalResult.activePaidTierSlug, "core");
    assert.strictEqual(evalResult.accumulatedDeferredCredits, 0, "No deferred credits during pause");
    assert.strictEqual(evalResult.resumeDate?.toISOString(), activeSub.expiresAt.toISOString());
  });

  // --- Test 2: Active Starter Tier Does NOT Pause Issuance ---
  test("Active Starter tier itself does not pause its own issuance", () => {
    const now = new Date("2026-11-15T12:00:00Z");
    const activeSub = {
      status: "ACTIVE",
      expiresAt: new Date("2026-12-01T12:00:00Z"),
      tier: { slug: "starter" },
    };

    const isPaused = isStarterCreditPaused(activeSub, now);
    assert.strictEqual(isPaused, false, "Starter tier must not pause Starter issuance");
  });

  // --- Test 3: Zero Deferred Credits Accumulate Over Multiple Skipped Cycles ---
  test("Multiple months of active paid membership produce strictly ZERO accumulated deferred credits", () => {
    // Student was subscribed to Elite for 90 days (3 months)
    const now = new Date("2027-02-01T12:00:00Z");
    const activeSub = {
      status: "ACTIVE",
      expiresAt: new Date("2027-02-15T12:00:00Z"),
      tier: { slug: "elite" },
    };

    const evalResult = evaluateStarterCreditIssuance({
      userId: "u-456",
      userCreatedAt: new Date("2026-10-01T12:00:00Z"),
      activeSubscription: activeSub,
      now,
    });

    // Invariant: Zero deferred credits
    assert.strictEqual(
      evalResult.accumulatedDeferredCredits,
      0,
      "Zero deferred Starter credits must accumulate across paid period"
    );
  });

  // --- Test 4: Deterministic Resume Post-Expiry Without Backlog Stacking ---
  test("Starter issuance resumes post-expiry with deterministic cycle and zero backlog", () => {
    const paidExpiry = new Date("2026-12-01T12:00:00Z");
    const now = new Date("2026-12-05T12:00:00Z"); // 4 days after Core membership expired

    const lastExpiredSub = {
      expiresAt: paidExpiry,
      tier: { slug: "core" },
    };

    const isPaused = isStarterCreditPaused(null, now);
    assert.strictEqual(isPaused, false, "Must not be paused when membership is expired");

    const evalResult = evaluateStarterCreditIssuance({
      userId: "u-123",
      activeSubscription: null,
      lastExpiredSubscription: lastExpiredSub,
      now,
    });

    assert.strictEqual(evalResult.isPaused, false);
    assert.strictEqual(evalResult.isEligible, true);
    assert.strictEqual(evalResult.accumulatedDeferredCredits, 0, "No retroactive credit dump");

    // Current cycle starts from paid subscription expiry anchor
    assert.strictEqual(evalResult.currentCycleStart.toISOString(), paidExpiry.toISOString());

    // Next cycle is exactly 30 days after cycle start
    const expectedNext = new Date(paidExpiry.getTime() + 30 * 24 * 60 * 60 * 1000);
    assert.strictEqual(evalResult.nextCycleDate.toISOString(), expectedNext.toISOString());
  });

  // --- Test 5: Fresh Learner Without Paid Subscriptions Follows Registration Cycle ---
  test("Fresh learner without paid memberships anchors to registration date", () => {
    const registeredAt = new Date("2026-10-01T12:00:00Z");
    const now = new Date("2026-10-15T12:00:00Z"); // Day 14 of first cycle

    const evalResult = evaluateStarterCreditIssuance({
      userId: "u-fresh",
      userCreatedAt: registeredAt,
      activeSubscription: null,
      lastExpiredSubscription: null,
      now,
    });

    assert.strictEqual(evalResult.isPaused, false);
    assert.strictEqual(evalResult.isEligible, true);
    assert.strictEqual(evalResult.accumulatedDeferredCredits, 0);
    assert.strictEqual(evalResult.currentCycleStart.toISOString(), registeredAt.toISOString());

    const expectedNext = new Date(registeredAt.getTime() + 30 * 24 * 60 * 60 * 1000);
    assert.strictEqual(evalResult.nextCycleDate.toISOString(), expectedNext.toISOString());
  });

  console.log("\n=======================================================");
  console.log(`TOTAL PASSED: ${passed}`);
  console.log(`TOTAL FAILED: ${failed}`);
  console.log("=======================================================\n");

  if (failed > 0) process.exit(1);
}

runTestSuite();
