import assert from "node:assert";
import {
  BASELINE_TIER_ALLOWANCES,
  getTierAllowanceConfig,
  resolvePurchaseAllowance,
} from "../src/lib/membership-allowances";

/**
 * DEC-030 Membership Tier Initial & Renewal Allowances Test Suite
 *
 * Founder Decision:
 * - Starter: Free, 1 credit initial / 1 credit renewal
 * - Core: $2.49 / Rs 400, 2 credits initial / 1 credit renewal
 * - Plus: $3.99 / Rs 699, 5 credits initial / 3 credits renewal
 * - Elite: $7.49 / Rs 1,499, 8 credits initial / 5 credits renewal
 * - First-purchase allowance granted on first joining a tier.
 * - Renewal allowance granted on subsequent 30-day renewals.
 * - Anti-Exploit: Repeated initial bonus claims are strictly blocked on renewal/re-subscription.
 */

async function runTestSuite() {
  console.log("=======================================================");
  console.log("EDCLIPSE DEC-030: MEMBERSHIP ALLOWANCES & ANTI-EXPLOIT");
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

  // --- Test 1: Baseline catalog allowances match founder decision ---
  test("Baseline catalog defines exact DEC-030 initial and renewal quotas", () => {
    assert.deepStrictEqual(BASELINE_TIER_ALLOWANCES.starter, { initial: 1, renewal: 1 });
    assert.deepStrictEqual(BASELINE_TIER_ALLOWANCES.core, { initial: 2, renewal: 1 });
    assert.deepStrictEqual(BASELINE_TIER_ALLOWANCES.plus, { initial: 5, renewal: 3 });
    assert.deepStrictEqual(BASELINE_TIER_ALLOWANCES.elite, { initial: 8, renewal: 5 });
  });

  // --- Test 2: Core tier initial (2) vs renewal (1) ---
  test("Core tier grants 2 credits on first purchase and 1 credit on renewal", () => {
    const coreTier = { slug: "core" };

    const firstBuy = resolvePurchaseAllowance(coreTier, false);
    assert.strictEqual(firstBuy.allowance, 2);
    assert.strictEqual(firstBuy.allowanceType, "INITIAL");

    const renewal = resolvePurchaseAllowance(coreTier, true);
    assert.strictEqual(renewal.allowance, 1);
    assert.strictEqual(renewal.allowanceType, "RENEWAL");
  });

  // --- Test 3: Plus tier initial (5) vs renewal (3) ---
  test("Plus tier grants 5 credits on first purchase and 3 credits on renewal", () => {
    const plusTier = { slug: "plus" };

    const firstBuy = resolvePurchaseAllowance(plusTier, false);
    assert.strictEqual(firstBuy.allowance, 5);
    assert.strictEqual(firstBuy.allowanceType, "INITIAL");

    const renewal = resolvePurchaseAllowance(plusTier, true);
    assert.strictEqual(renewal.allowance, 3);
    assert.strictEqual(renewal.allowanceType, "RENEWAL");
  });

  // --- Test 4: Elite tier initial (8) vs renewal (5) ---
  test("Elite tier grants 8 credits on first purchase and 5 credits on renewal", () => {
    const eliteTier = { slug: "elite" };

    const firstBuy = resolvePurchaseAllowance(eliteTier, false);
    assert.strictEqual(firstBuy.allowance, 8);
    assert.strictEqual(firstBuy.allowanceType, "INITIAL");

    const renewal = resolvePurchaseAllowance(eliteTier, true);
    assert.strictEqual(renewal.allowance, 5);
    assert.strictEqual(renewal.allowanceType, "RENEWAL");
  });

  // --- Test 5: Anti-Exploit — Post-expiration re-subscription is treated as renewal ---
  test("Anti-Exploit: Re-subscribing after expiration blocks repeated initial bonus", () => {
    // If a user has a prior subscription record for this tier in DB:
    const priorTierSubscriptionsCount = 1; // Prior sub exists
    const isRenewal = priorTierSubscriptionsCount > 0;

    const eliteTier = { slug: "elite" };
    const result = resolvePurchaseAllowance(eliteTier, isRenewal);

    // Must receive renewal allowance (5), NOT initial bonus (8)
    assert.strictEqual(result.allowance, 5, "Must grant renewal quota of 5, not initial bonus 8");
    assert.strictEqual(result.allowanceType, "RENEWAL");
  });

  // --- Test 6: Admin custom overrides take precedence ---
  test("Admin-configured custom allowance overrides baseline defaults", () => {
    const customTier = {
      slug: "core",
      courseAllowance: 4, // Admin custom initial override
      renewalAllowance: 2, // Admin custom renewal override
    };

    const firstBuy = resolvePurchaseAllowance(customTier, false);
    assert.strictEqual(firstBuy.allowance, 4, "Admin initial override takes precedence");

    const renewal = resolvePurchaseAllowance(customTier, true);
    assert.strictEqual(renewal.allowance, 2, "Admin renewal override takes precedence");
  });

  // --- Test 7: Unlimited tier always grants 999 ---
  test("Unlimited tier always resolves to 999 for initial and renewal", () => {
    const unlimitedTier = { isUnlimited: true };

    const firstBuy = resolvePurchaseAllowance(unlimitedTier, false);
    assert.strictEqual(firstBuy.allowance, 999);
    assert.strictEqual(firstBuy.allowanceType, "UNLIMITED");

    const renewal = resolvePurchaseAllowance(unlimitedTier, true);
    assert.strictEqual(renewal.allowance, 999);
    assert.strictEqual(renewal.allowanceType, "UNLIMITED");
  });

  console.log("\n=======================================================");
  console.log(`TOTAL PASSED: ${passed}`);
  console.log(`TOTAL FAILED: ${failed}`);
  console.log("=======================================================\n");

  if (failed > 0) process.exit(1);
}

runTestSuite();
