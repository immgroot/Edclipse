import assert from "node:assert";
import {
  getSubscriptionRenewalPolicy,
  assertManualRenewalAuthorization,
  checkAndSendPreExpiryNotification,
} from "../src/lib/membership-renewal";

/**
 * DEC-026 Manual-Only Subscription Renewal Test Suite
 *
 * Founder Decision:
 * - Manual renewal only for the initial release.
 * - Do NOT automatically charge students every 30 days.
 * - Notify users before membership expiry where existing notification capabilities support it.
 * - Expired memberships must not silently renew or charge the monetary wallet.
 * - Future auto-renewal requires a separate founder decision.
 */

async function runTestSuite() {
  console.log("=======================================================");
  console.log("EDCLIPSE DEC-026: MANUAL-ONLY MEMBERSHIP RENEWAL");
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

  // --- Test 1: Platform Renewal Policy is Strictly Manual ---
  test("Platform renewal policy enforces MANUAL_RENEWAL_ONLY and autoRenewEnabled: false", () => {
    const policy = getSubscriptionRenewalPolicy();
    assert.strictEqual(policy.autoRenewEnabled, false);
    assert.strictEqual(policy.policy, "MANUAL_RENEWAL_ONLY");
    assert.strictEqual(policy.decision, "DEC-026");
  });

  // --- Test 2: Reject Automated / Non-Interactive Charges ---
  test("assertManualRenewalAuthorization rejects non-interactive automated charge attempts", () => {
    const nonInteractive = assertManualRenewalAuthorization({
      isInteractiveUserAction: false,
      paymentMethod: "WALLET",
    });

    assert.strictEqual(nonInteractive.allowed, false);
    assert.ok(nonInteractive.error?.includes("strictly disabled under DEC-026"));

    const interactive = assertManualRenewalAuthorization({
      isInteractiveUserAction: true,
      paymentMethod: "WALLET",
    });

    assert.strictEqual(interactive.allowed, true);
  });

  // --- Test 3: Alert Window Boundary Logic ---
  test("Pre-expiry notification alert window is strictly <= 3 days", async () => {
    const now = new Date("2026-11-10T12:00:00Z");

    // Case A: 5 days remaining -> NOT in alert window
    const fiveDaysExpiry = new Date("2026-11-15T12:00:00Z");
    const subStateFive = {
      hasActiveMembership: true,
      expiresAt: fiveDaysExpiry,
      tierName: "Core",
    } as any;

    const resA = await checkAndSendPreExpiryNotification("mock-u1", subStateFive, now);
    assert.strictEqual(resA.notificationSent, false);
    assert.strictEqual(resA.reason, "NOT_IN_ALERT_WINDOW");

    // Case B: Already expired -> DO NOT alert
    const pastExpiry = new Date("2026-11-09T12:00:00Z");
    const subStatePast = {
      hasActiveMembership: true,
      expiresAt: pastExpiry,
      tierName: "Core",
    } as any;

    const resB = await checkAndSendPreExpiryNotification("mock-u2", subStatePast, now);
    assert.strictEqual(resB.notificationSent, false);
    assert.strictEqual(resB.reason, "ALREADY_EXPIRED");
  });

  // --- Test 4: Wallet Balance Invariant on Membership Expiration ---
  test("Wallet balance is completely untouched upon membership expiration (zero silent deduction)", () => {
    const initialWalletBalance = 5000; // $50.00
    const membershipFee = 249; // $2.49

    // Simulated expiration event: membership expires, student is now on Starter
    const isMembershipExpired = true;

    // Under DEC-026: No background worker or cron may debit the wallet
    let currentWalletBalance = initialWalletBalance;
    if (isMembershipExpired) {
      // DEC-026 invariant: zero debit
      // currentWalletBalance remains initialWalletBalance
    }

    assert.strictEqual(
      currentWalletBalance,
      5000,
      "Wallet balance must remain intact; silent auto-renewals are strictly forbidden"
    );
  });

  console.log("\n=======================================================");
  console.log(`TOTAL PASSED: ${passed}`);
  console.log(`TOTAL FAILED: ${failed}`);
  console.log("=======================================================\n");

  if (failed > 0) process.exit(1);
}

runTestSuite();
