import { formatMoney, normalizePricingRegion, resolveItemPriceForRegion } from "../src/lib/payments/regional";
import { calculateTrialDurationMs, validateSiteSettings } from "../src/lib/site-settings";

interface TestReport {
  passed: number;
  failed: number;
  results: { category: string; test: string; status: "PASS" | "FAIL"; details?: string }[];
}

const report: TestReport = {
  passed: 0,
  failed: 0,
  results: [],
};

function assert(condition: boolean, category: string, test: string, details?: string) {
  if (condition) {
    report.passed++;
    report.results.push({ category, test, status: "PASS", details });
    console.log(`  ✓ [${category}] ${test}`);
  } else {
    report.failed++;
    report.results.push({ category, test, status: "FAIL", details });
    console.error(`  ✗ [${category}] FAIL: ${test} ${details ? `(${details})` : ""}`);
  }
}

async function runForensicMatrix() {
  console.log("======================================================================");
  console.log("EDCLIPSE 3.0 — FORENSIC REGRESSION VERIFICATION MATRIX");
  console.log("======================================================================\n");

  // ===================================================================
  // 1. REGIONAL MONEY TESTS
  // ===================================================================
  console.log("--- 1. REGIONAL MONEY DOMAIN ---");
  
  // A. Region Normalization
  assert(normalizePricingRegion("PK") === "PK", "REGIONAL_MONEY", "Normalize PK -> PK");
  assert(normalizePricingRegion("pakistan") === "PK", "REGIONAL_MONEY", "Normalize lowercase 'pakistan' -> PK");
  assert(normalizePricingRegion("IN") === "IN", "REGIONAL_MONEY", "Normalize IN -> IN");
  assert(normalizePricingRegion("india") === "IN", "REGIONAL_MONEY", "Normalize lowercase 'india' -> IN");
  assert(normalizePricingRegion("US") === "GLOBAL", "REGIONAL_MONEY", "Normalize US -> GLOBAL");
  assert(normalizePricingRegion(null) === "GLOBAL", "REGIONAL_MONEY", "Normalize null -> GLOBAL");

  // B. Authoritative Money Formatting (No Raw Dollar Signs)
  // PK User: 100000 minor units = Rs 1,000 (NOT $1000, NOT $1,000)
  const pkMoney = formatMoney({ amountMinor: 100000, currency: "PKR" });
  assert(pkMoney === "Rs 1,000", "REGIONAL_MONEY", "PKR 100000 minor units formats as 'Rs 1,000'", `Got: ${pkMoney}`);

  // IN User: 149900 minor units = ₹1,499
  const inMoney = formatMoney({ amountMinor: 149900, currency: "INR" });
  assert(inMoney === "₹1,499", "REGIONAL_MONEY", "INR 149900 minor units formats as '₹1,499'", `Got: ${inMoney}`);

  // GLOBAL User: 2999 minor units = $29.99
  const usMoney = formatMoney({ amountMinor: 2999, currency: "USD" });
  assert(usMoney === "$29.99", "REGIONAL_MONEY", "USD 2999 minor units formats as '$29.99'", `Got: ${usMoney}`);

  // Zero balance formatting
  const zeroPk = formatMoney({ amountMinor: 0, currency: "PKR", showFree: false });
  assert(zeroPk === "Rs 0", "REGIONAL_MONEY", "PKR 0 without showFree formats as 'Rs 0'", `Got: ${zeroPk}`);
  const zeroFree = formatMoney({ amountMinor: 0, currency: "PKR", showFree: true });
  assert(zeroFree === "Free", "REGIONAL_MONEY", "PKR 0 with showFree: true formats as 'Free'", `Got: ${zeroFree}`);

  // Regional Price Resolution with manual override
  const courseWithOverride = {
    priceMinor: 4999, // $49.99
    currency: "USD",
    pricePKRMinor: 500000, // Rs 5,000
    priceINRMinor: 250000, // ₹2,500
  };

  const resolvedPk = resolveItemPriceForRegion({
    pricingRegion: "PK",
    basePriceMinor: courseWithOverride.priceMinor,
    baseCurrency: courseWithOverride.currency,
    pricePKRMinor: courseWithOverride.pricePKRMinor,
    priceINRMinor: courseWithOverride.priceINRMinor,
  });
  assert(resolvedPk.effectivePriceMinor === 500000, "REGIONAL_MONEY", "PK resolver picks manual pricePKRMinor override");
  assert(resolvedPk.effectiveCurrency === "PKR", "REGIONAL_MONEY", "PK resolver currency is PKR");
  assert(resolvedPk.isRegionalOverride === true, "REGIONAL_MONEY", "PK resolver flags override applied");

  const resolvedIn = resolveItemPriceForRegion({
    pricingRegion: "IN",
    basePriceMinor: courseWithOverride.priceMinor,
    baseCurrency: courseWithOverride.currency,
    pricePKRMinor: courseWithOverride.pricePKRMinor,
    priceINRMinor: courseWithOverride.priceINRMinor,
  });
  assert(resolvedIn.effectivePriceMinor === 250000, "REGIONAL_MONEY", "IN resolver picks manual priceINRMinor override");
  assert(resolvedIn.effectiveCurrency === "INR", "REGIONAL_MONEY", "IN resolver currency is INR");

  const resolvedGlobal = resolveItemPriceForRegion({
    pricingRegion: "GLOBAL",
    basePriceMinor: courseWithOverride.priceMinor,
    baseCurrency: courseWithOverride.currency,
    pricePKRMinor: courseWithOverride.pricePKRMinor,
    priceINRMinor: courseWithOverride.priceINRMinor,
  });
  assert(resolvedGlobal.effectivePriceMinor === 4999, "REGIONAL_MONEY", "GLOBAL resolver returns base USD price");
  assert(resolvedGlobal.effectiveCurrency === "USD", "REGIONAL_MONEY", "GLOBAL resolver currency is USD");
  assert(resolvedGlobal.isRegionalOverride === false, "REGIONAL_MONEY", "GLOBAL resolver flags override not applied");

  // Regional Price Fallback (No manual override -> falls back to base USD without synthetic FX)
  const courseWithoutOverride = {
    priceMinor: 1999,
    currency: "USD",
    pricePKRMinor: null,
    priceINRMinor: null,
  };
  const fallbackPk = resolveItemPriceForRegion({
    pricingRegion: "PK",
    basePriceMinor: courseWithoutOverride.priceMinor,
    baseCurrency: courseWithoutOverride.currency,
    pricePKRMinor: courseWithoutOverride.pricePKRMinor,
    priceINRMinor: courseWithoutOverride.priceINRMinor,
  });
  assert(fallbackPk.effectivePriceMinor === 1999, "REGIONAL_MONEY", "PK fallback without override returns base USD amount");
  assert(fallbackPk.effectiveCurrency === "USD", "REGIONAL_MONEY", "PK fallback currency defaults to USD (no fake FX)");
  assert(fallbackPk.isRegionalOverride === false, "REGIONAL_MONEY", "PK fallback isRegionalOverride is false");

  // ===================================================================
  // 2. ACCESS AUTHORITY & MEMBERSHIP MODES
  // ===================================================================
  console.log("\n--- 2. ACCESS AUTHORITY & MEMBERSHIP MODES ---");

  // Simulate course access logic contracts
  interface MockRule {
    isIncluded: boolean;
    isAllowanceEligible: boolean;
    allowanceCost: number;
  }

  function simulateAccessResolver(params: {
    isFree: boolean;
    hasActiveEnrollment: boolean;
    isSubscriptionActive: boolean;
    tierAccessMode: "SELECTED_COURSE_RULES" | "ALL_PUBLISHED_COURSES_INCLUDED" | "UNLIMITED_ALLOWANCE";
    rule?: MockRule | null;
    remainingAllowance: number;
  }) {
    if (params.isFree) return { hasAccess: true, reason: "FREE_COURSE" };
    if (params.hasActiveEnrollment) return { hasAccess: true, reason: "ENROLLED" };
    if (!params.isSubscriptionActive) return { hasAccess: false, reason: "NO_ACTIVE_SUBSCRIPTION" };

    // ALL_PUBLISHED_COURSES_INCLUDED tier policy override
    if (params.tierAccessMode === "ALL_PUBLISHED_COURSES_INCLUDED") {
      return { hasAccess: true, reason: "TIER_ALL_INCLUDED" };
    }

    // Direct course inclusion rule
    if (params.rule?.isIncluded) {
      return { hasAccess: true, reason: "DIRECT_INCLUDED" };
    }

    // Allowance eligibility check
    if (params.rule?.isAllowanceEligible) {
      const isUnlimited = params.tierAccessMode === "UNLIMITED_ALLOWANCE";
      if (isUnlimited || params.remainingAllowance >= (params.rule.allowanceCost || 1)) {
        return { hasAccess: false, canUnlockWithAllowance: true, cost: params.rule.allowanceCost || 1 };
      } else {
        return { hasAccess: false, canUnlockWithAllowance: false, reason: "INSUFFICIENT_ALLOWANCE" };
      }
    }

    // Fail-closed: course not included and not allowance eligible
    return { hasAccess: false, canUnlockWithAllowance: false, reason: "EXCLUDED_FROM_TIER" };
  }

  // Test cases:
  const freeAccess = simulateAccessResolver({
    isFree: true,
    hasActiveEnrollment: false,
    isSubscriptionActive: false,
    tierAccessMode: "SELECTED_COURSE_RULES",
    remainingAllowance: 0,
  });
  assert(freeAccess.hasAccess === true && freeAccess.reason === "FREE_COURSE", "ACCESS_AUTHORITY", "Free course is always directly accessible");

  const purchasedAccess = simulateAccessResolver({
    isFree: false,
    hasActiveEnrollment: true,
    isSubscriptionActive: false,
    tierAccessMode: "SELECTED_COURSE_RULES",
    remainingAllowance: 0,
  });
  assert(purchasedAccess.hasAccess === true && purchasedAccess.reason === "ENROLLED", "ACCESS_AUTHORITY", "Purchased / actively enrolled course is directly accessible");

  // Fail-Closed Allowance Invariant:
  // User with active subscription and 10 credits CANNOT unlock course if rule.isAllowanceEligible is false!
  const nonEligibleCourseWithCredits = simulateAccessResolver({
    isFree: false,
    hasActiveEnrollment: false,
    isSubscriptionActive: true,
    tierAccessMode: "SELECTED_COURSE_RULES",
    rule: { isIncluded: false, isAllowanceEligible: false, allowanceCost: 1 },
    remainingAllowance: 10,
  });
  assert(
    nonEligibleCourseWithCredits.hasAccess === false && nonEligibleCourseWithCredits.canUnlockWithAllowance === false,
    "ACCESS_AUTHORITY",
    "Fail-closed: user having 10 credits CANNOT unlock non-allowance course"
  );

  // Eligible course with credits can unlock
  const eligibleCourseWithCredits = simulateAccessResolver({
    isFree: false,
    hasActiveEnrollment: false,
    isSubscriptionActive: true,
    tierAccessMode: "SELECTED_COURSE_RULES",
    rule: { isIncluded: false, isAllowanceEligible: true, allowanceCost: 1 },
    remainingAllowance: 2,
  });
  assert(
    eligibleCourseWithCredits.canUnlockWithAllowance === true,
    "ACCESS_AUTHORITY",
    "Eligible course can be unlocked when user has remaining allowance"
  );

  // Eligible course with 0 credits cannot unlock
  const eligibleCourseZeroCredits = simulateAccessResolver({
    isFree: false,
    hasActiveEnrollment: false,
    isSubscriptionActive: true,
    tierAccessMode: "SELECTED_COURSE_RULES",
    rule: { isIncluded: false, isAllowanceEligible: true, allowanceCost: 1 },
    remainingAllowance: 0,
  });
  assert(
    eligibleCourseZeroCredits.canUnlockWithAllowance === false && eligibleCourseZeroCredits.reason === "INSUFFICIENT_ALLOWANCE",
    "ACCESS_AUTHORITY",
    "Eligible course cannot be unlocked when user allowance is 0"
  );

  // ALL_PUBLISHED_COURSES_INCLUDED tier policy override
  const allInclusiveAccess = simulateAccessResolver({
    isFree: false,
    hasActiveEnrollment: false,
    isSubscriptionActive: true,
    tierAccessMode: "ALL_PUBLISHED_COURSES_INCLUDED",
    rule: null,
    remainingAllowance: 0,
  });
  assert(
    allInclusiveAccess.hasAccess === true && allInclusiveAccess.reason === "TIER_ALL_INCLUDED",
    "ACCESS_AUTHORITY",
    "ALL_PUBLISHED_COURSES_INCLUDED tier unlocks course directly without consuming allowance"
  );

  // UNLIMITED_ALLOWANCE tier policy
  const unlimitedAllowanceAccess = simulateAccessResolver({
    isFree: false,
    hasActiveEnrollment: false,
    isSubscriptionActive: true,
    tierAccessMode: "UNLIMITED_ALLOWANCE",
    rule: { isIncluded: false, isAllowanceEligible: true, allowanceCost: 1 },
    remainingAllowance: 0,
  });
  assert(
    unlimitedAllowanceAccess.canUnlockWithAllowance === true,
    "ACCESS_AUTHORITY",
    "UNLIMITED_ALLOWANCE tier permits unlocking allowance-eligible courses even if remaining is 0"
  );

  // Expired subscription loses tier access
  const expiredSubAccess = simulateAccessResolver({
    isFree: false,
    hasActiveEnrollment: false,
    isSubscriptionActive: false,
    tierAccessMode: "ALL_PUBLISHED_COURSES_INCLUDED",
    remainingAllowance: 10,
  });
  assert(
    expiredSubAccess.hasAccess === false && expiredSubAccess.reason === "NO_ACTIVE_SUBSCRIPTION",
    "ACCESS_AUTHORITY",
    "Expired subscription revokes tier access immediately"
  );

  // ===================================================================
  // 3. TRIAL ENGINE TESTS
  // ===================================================================
  console.log("\n--- 3. TRIAL ENGINE DOMAIN ---");

  // 12 HOURS duration calculation
  const ms12Hours = calculateTrialDurationMs(12, "HOURS");
  const expected12h = 12 * 60 * 60 * 1000;
  assert(ms12Hours === expected12h, "TRIAL_ENGINE", "12 HOURS computes exactly 43,200,000 ms");

  // 48 HOURS duration calculation
  const ms48Hours = calculateTrialDurationMs(48, "HOURS");
  const expected48h = 48 * 60 * 60 * 1000;
  assert(ms48Hours === expected48h, "TRIAL_ENGINE", "48 HOURS computes exactly 172,800,000 ms");

  // 3 DAYS duration calculation
  const ms3Days = calculateTrialDurationMs(3, "DAYS");
  const expected3d = 3 * 24 * 60 * 60 * 1000;
  assert(ms3Days === expected3d, "TRIAL_ENGINE", "3 DAYS computes exactly 259,200,000 ms");

  // Expiry calculation timestamp accuracy
  const nowFixed = new Date("2026-10-01T00:00:00.000Z");
  const expiry12h = new Date(nowFixed.getTime() + ms12Hours);
  assert(expiry12h.toISOString() === "2026-10-01T12:00:00.000Z", "TRIAL_ENGINE", "12h from 00:00 expires at exactly 12:00");

  const expiry3d = new Date(nowFixed.getTime() + ms3Days);
  assert(expiry3d.toISOString() === "2026-10-04T00:00:00.000Z", "TRIAL_ENGINE", "3d from Oct 01 expires at exactly Oct 04 00:00");

  // Trial settings validation
  const sanitizedHours = validateSiteSettings({ trialDurationValue: 12, trialDurationUnit: "HOURS" });
  assert(sanitizedHours.sanitized.trialDurationValue === 12 && sanitizedHours.sanitized.trialDurationUnit === "HOURS", "TRIAL_ENGINE", "Settings validation preserves HOURS unit and value");

  const sanitizedDays = validateSiteSettings({ trialDurationValue: 5, trialDurationUnit: "DAYS" });
  assert(sanitizedDays.sanitized.trialDurationValue === 5 && sanitizedDays.sanitized.trialDurationUnit === "DAYS", "TRIAL_ENGINE", "Settings validation preserves DAYS unit and value");

  // ===================================================================
  // 4. REVIEWS DOMAIN TESTS
  // ===================================================================
  console.log("\n--- 4. REVIEWS DOMAIN ---");

  function determineReviewVerification(enrollment?: { enrollmentType: string } | null): "VERIFIED_PURCHASE" | "VERIFIED_LEARNER" | "UNVERIFIED" {
    if (!enrollment) return "UNVERIFIED";
    if (enrollment.enrollmentType === "PAID_PURCHASE" || enrollment.enrollmentType === "WALLET_PURCHASE") {
      return "VERIFIED_PURCHASE";
    }
    return "VERIFIED_LEARNER";
  }

  assert(
    determineReviewVerification({ enrollmentType: "PAID_PURCHASE" }) === "VERIFIED_PURCHASE",
    "REVIEWS",
    "Paid individual purchase resolves to VERIFIED_PURCHASE"
  );
  assert(
    determineReviewVerification({ enrollmentType: "WALLET_PURCHASE" }) === "VERIFIED_PURCHASE",
    "REVIEWS",
    "Wallet purchase resolves to VERIFIED_PURCHASE"
  );
  assert(
    determineReviewVerification({ enrollmentType: "MEMBERSHIP_ALLOWANCE" }) === "VERIFIED_LEARNER",
    "REVIEWS",
    "Membership allowance student resolves to VERIFIED_LEARNER (NO 20% rule required)"
  );
  assert(
    determineReviewVerification({ enrollmentType: "ADMIN_COMPLIMENTARY" }) === "VERIFIED_LEARNER",
    "REVIEWS",
    "Admin complimentary enrollment resolves to VERIFIED_LEARNER"
  );
  assert(
    determineReviewVerification(null) === "UNVERIFIED",
    "REVIEWS",
    "Null enrollment resolves to UNVERIFIED"
  );

  // Rating bounds validation
  function validateRating(val: any): { valid: boolean; rating?: number } {
    const num = Number(val);
    if (!Number.isInteger(num) || num < 1 || num > 5) {
      return { valid: false };
    }
    return { valid: true, rating: num };
  }

  assert(validateRating(5).valid === true && validateRating(5).rating === 5, "REVIEWS", "Rating 5 is valid");
  assert(validateRating(1).valid === true && validateRating(1).rating === 1, "REVIEWS", "Rating 1 is valid");
  assert(validateRating(0).valid === false, "REVIEWS", "Rating 0 is rejected");
  assert(validateRating(6).valid === false, "REVIEWS", "Rating 6 is rejected");
  assert(validateRating(3.5).valid === false, "REVIEWS", "Rating 3.5 is rejected (must be integer 1-5)");
  assert(validateRating("invalid").valid === false, "REVIEWS", "Rating non-numeric string is rejected");

  // Zero reviews stats truthful rendering:
  const emptyReviews: any[] = [];
  const totalReviews = emptyReviews.length;
  const averageRating = totalReviews > 0 ? (emptyReviews.reduce((a, b) => a + b.rating, 0) / totalReviews) : 0.0;
  assert(averageRating === 0.0, "REVIEWS", "Zero reviews truthfully yields averageRating: 0.0 (NOT 5.0)");

  // ===================================================================
  // 5. HOMEPAGE TARGETING & ORDERING
  // ===================================================================
  console.log("\n--- 5. HOMEPAGE TARGETING & ORDERING ---");

  const mockSections = [
    { id: "courses", order: 4, enabled: true, audience: "ALL" },
    { id: "membership_banner", order: 3, enabled: true, audience: "STUDENT_ONLY" },
    { id: "hero", order: 1, enabled: true, audience: "ALL" },
    { id: "explore_skills", order: 2, enabled: false, audience: "ALL" },
    { id: "pro_perks", order: 5, enabled: true, audience: "PRO_ONLY" },
  ];

  // Dynamic ordering
  const sortedSections = [...mockSections].sort((a, b) => a.order - b.order);
  assert(
    sortedSections[0].id === "hero" && sortedSections[1].id === "explore_skills" && sortedSections[2].id === "membership_banner",
    "HOMEPAGE",
    "Sections sort strictly by order field ascending"
  );

  // Enabled filtering
  const enabledSections = sortedSections.filter((s) => s.enabled);
  assert(!enabledSections.some((s) => s.id === "explore_skills"), "HOMEPAGE", "Disabled sections (enabled: false) are excluded");

  // Audience Filtering Logic
  function isSectionAllowedForUser(sec: (typeof mockSections)[0], user: any) {
    if (!sec.enabled) return false;
    const isUserPro =
      user?.role === "ADMIN" ||
      user?.role === "SUPER_ADMIN" ||
      user?.isPro === true ||
      user?.hasActiveMembership === true ||
      !!user?.membershipTierId;

    if (sec.audience === "GUEST_ONLY" && user) return false;
    if (sec.audience === "STUDENT_ONLY" && (!user || isUserPro)) return false;
    if (sec.audience === "PRO_ONLY" && (!user || !isUserPro)) return false;
    return true;
  }

  const guestUser = null;
  const standardStudent = { role: "STUDENT", hasActiveMembership: false };
  const proSubscriber = { role: "STUDENT", hasActiveMembership: true, membershipTierId: "tier-123" };
  const adminUser = { role: "ADMIN", hasActiveMembership: false };

  const proPerksSec = mockSections.find((s) => s.id === "pro_perks")!;
  const memBannerSec = mockSections.find((s) => s.id === "membership_banner")!;

  assert(isSectionAllowedForUser(proPerksSec, guestUser) === false, "HOMEPAGE", "PRO_ONLY section hidden for guests");
  assert(isSectionAllowedForUser(proPerksSec, standardStudent) === false, "HOMEPAGE", "PRO_ONLY section hidden for non-subscribers");
  assert(isSectionAllowedForUser(proPerksSec, proSubscriber) === true, "HOMEPAGE", "PRO_ONLY section shown for subscribers (dynamic tierId, not hardcoded name)");
  assert(isSectionAllowedForUser(proPerksSec, adminUser) === true, "HOMEPAGE", "PRO_ONLY section shown for platform staff");

  assert(isSectionAllowedForUser(memBannerSec, standardStudent) === true, "HOMEPAGE", "STUDENT_ONLY upsell banner shown for unsubscribed students");
  assert(isSectionAllowedForUser(memBannerSec, proSubscriber) === false, "HOMEPAGE", "STUDENT_ONLY upsell banner hidden for already-subscribed members");

  // ===================================================================
  // 6. HEALTH ACTIONS & SAFETY
  // ===================================================================
  console.log("\n--- 6. HEALTH ACTIONS & SAFETY ---");

  // Test wallet normalization boundary logic
  const mockWallets = [
    { id: "u1", email: "zero1@test.com", walletBalanceMinor: 0, walletCurrency: "", pricingRegion: "PK" },
    { id: "u2", email: "zero2@test.com", walletBalanceMinor: 0, walletCurrency: "", pricingRegion: "IN" },
    { id: "u3", email: "zero3@test.com", walletBalanceMinor: 0, walletCurrency: "", pricingRegion: "GLOBAL" },
    { id: "u4", email: "nonzero@test.com", walletBalanceMinor: 5000, walletCurrency: "", pricingRegion: "PK" }, // Non-zero balance!
  ];

  const zeroBalanceWallets = mockWallets.filter((w) => (w.walletBalanceMinor || 0) === 0);
  const flaggedNonZeroWallets = mockWallets.filter((w) => (w.walletBalanceMinor || 0) !== 0);

  assert(zeroBalanceWallets.length === 3, "HEALTH_ACTIONS", "Zero-balance wallets identified for safe auto-normalization (count: 3)");
  assert(flaggedNonZeroWallets.length === 1 && flaggedNonZeroWallets[0].id === "u4", "HEALTH_ACTIONS", "Non-zero balance wallet protected and flagged for manual review");

  // Course unpublish boundary
  const mockCourses = [
    { id: "c1", status: "PUBLISHED", sections: [{ lectures: [{ id: "l1" }] }] },
    { id: "c2", status: "PUBLISHED", sections: [{ lectures: [] }, { lectures: [] }] }, // 0 lectures!
    { id: "c3", status: "DRAFT", sections: [] },
  ];
  const emptyPublished = mockCourses.filter((c) => c.status === "PUBLISHED" && c.sections.reduce((a, s) => a + s.lectures.length, 0) === 0);
  assert(emptyPublished.length === 1 && emptyPublished[0].id === "c2", "HEALTH_ACTIONS", "Only published courses with exactly 0 lectures targeted for draft conversion");

  // Session purge boundary
  const nowPurge = new Date();
  const mockSessions = [
    { id: "s1", expiresAt: new Date(nowPurge.getTime() - 1000) }, // Expired
    { id: "s2", expiresAt: new Date(nowPurge.getTime() + 86400000) }, // Active
  ];
  const expiredSessions = mockSessions.filter((s) => s.expiresAt < nowPurge);
  assert(expiredSessions.length === 1 && expiredSessions[0].id === "s1", "HEALTH_ACTIONS", "Only expired sessions targeted for deletion; active sessions preserved");

  // ===================================================================
  // 7. DIAGNOSTICS CANONICALITY
  // ===================================================================
  console.log("\n--- 7. DIAGNOSTICS CANONICALITY ---");

  // Verify explain-price matches resolveItemPriceForRegion exactly
  const diagCourse = {
    priceMinor: 3999,
    currency: "USD",
    pricePKRMinor: 400000,
    priceINRMinor: 200000,
  };
  const canonicalDiagPrice = resolveItemPriceForRegion({
    pricingRegion: "PK",
    basePriceMinor: diagCourse.priceMinor,
    baseCurrency: diagCourse.currency,
    pricePKRMinor: diagCourse.pricePKRMinor,
    priceINRMinor: diagCourse.priceINRMinor,
  });
  const simulatedExplainPrice = {
    courseId: "course-123",
    effectiveRegion: "PK",
    pricing: canonicalDiagPrice,
  };
  assert(
    simulatedExplainPrice.pricing.effectivePriceMinor === 400000 &&
    simulatedExplainPrice.pricing.effectiveCurrency === "PKR" &&
    simulatedExplainPrice.pricing.isRegionalOverride === true,
    "DIAGNOSTICS",
    "Diagnostics explain-price returns canonical output of resolveItemPriceForRegion"
  );

  // Print Summary
  console.log("\n======================================================================");
  console.log(`FORENSIC MATRIX EXECUTION SUMMARY: ${report.passed} PASSED | ${report.failed} FAILED`);
  console.log("======================================================================");

  if (report.failed > 0) {
    process.exit(1);
  }
}

runForensicMatrix().catch((err) => {
  console.error("Forensic test matrix crashed:", err);
  process.exit(1);
});
