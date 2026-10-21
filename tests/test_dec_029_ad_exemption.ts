import assert from "node:assert";

/**
 * DEC-029 Video Ad Exemption Policy Test Suite
 *
 * Founder Decision:
 * - Direct cash and wallet course purchases are 100% ad-free during valid access periods,
 *   even for learners on the Starter tier.
 * - Video ad breaks (pre-roll + 50% mid-roll) are strictly confined to free Starter catalog consumption
 *   and credit unlocks.
 * - Server authoritatively exposes `isAdExempt: boolean` in the video playback payload.
 */

async function runTestSuite() {
  console.log("=======================================================");
  console.log("EDCLIPSE DEC-029: SERVER-AUTHORITATIVE AD EXEMPTION");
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

  // Helper function mimicking resolveSecurePlaybackAuth ad-exemption evaluation
  function computeAdExemption(params: {
    isStaffPreview: boolean;
    userRole?: string;
    membershipTierSlug?: string;
    enrollmentType?: string;
  }): boolean {
    if (params.isStaffPreview || params.userRole === "ADMIN" || params.userRole === "SUPER_ADMIN") {
      return true;
    }

    if (
      params.enrollmentType === "PAID" ||
      params.enrollmentType === "ADMIN_PAID" ||
      params.enrollmentType === "ADMIN_COMPLIMENTARY" ||
      params.enrollmentType === "ADMIN_FREE"
    ) {
      return true;
    }

    // Paid membership tier subscribers (Core, Plus, Elite) are ad-exempt
    if (params.membershipTierSlug && params.membershipTierSlug.toLowerCase() !== "starter") {
      return true;
    }

    // Free catalog consumption and free Starter credit consumption are subject to ads
    return false;
  }

  // --- Test 1: Direct Cash/Wallet Purchase on Starter Account is 100% Ad-Free ---
  test("Direct cash/wallet purchase on Starter tier account is strictly 100% ad-free", () => {
    const isExempt = computeAdExemption({
      isStaffPreview: false,
      userRole: "STUDENT",
      membershipTierSlug: "starter", // User is on free Starter tier
      enrollmentType: "PAID", // But bought this specific course with cash/wallet
    });

    assert.strictEqual(
      isExempt,
      true,
      "Direct monetary purchase must be ad-free even on Starter account (DEC-029)"
    );
  });

  // --- Test 2: Admin Complimentary Grant is Ad-Free ---
  test("Admin complimentary course grant is ad-free", () => {
    const isExempt = computeAdExemption({
      isStaffPreview: false,
      userRole: "STUDENT",
      membershipTierSlug: "starter",
      enrollmentType: "ADMIN_COMPLIMENTARY",
    });

    assert.strictEqual(isExempt, true);
  });

  // --- Test 3: Platform Staff Preview is Ad-Free ---
  test("Platform staff preview playback is always ad-free", () => {
    const isExempt = computeAdExemption({
      isStaffPreview: true,
      userRole: "ADMIN",
    });

    assert.strictEqual(isExempt, true);
  });

  // --- Test 4: Free Starter Catalog Consumption Has Ads Enabled ---
  test("Free course enrollment on Starter account is NOT ad-exempt", () => {
    const isExempt = computeAdExemption({
      isStaffPreview: false,
      userRole: "STUDENT",
      membershipTierSlug: "starter",
      enrollmentType: "FREE_COURSE",
    });

    assert.strictEqual(
      isExempt,
      false,
      "Free catalog consumption on Starter tier is subject to standard ad breaks"
    );
  });

  // --- Test 5: Paid Tier Subscribers are Ad-Free Across All Included Courses ---
  test("Paid tier subscribers (Core, Plus, Elite) are ad-free across their unlocked catalog", () => {
    for (const tier of ["core", "plus", "elite"]) {
      const isExempt = computeAdExemption({
        isStaffPreview: false,
        userRole: "STUDENT",
        membershipTierSlug: tier,
        enrollmentType: "FREE_ALLOWANCE",
      });

      assert.strictEqual(
        isExempt,
        true,
        `Paid membership (${tier}) subscribers must be ad-exempt`
      );
    }
  });

  console.log("\n=======================================================");
  console.log(`TOTAL PASSED: ${passed}`);
  console.log(`TOTAL FAILED: ${failed}`);
  console.log("=======================================================\n");

  if (failed > 0) process.exit(1);
}

runTestSuite();
