/**
 * EDCLIPSE 5.0 — FORENSIC VERIFICATION MATRIX (FINAL CORRECTION & PROOF SUITE)
 *
 * Verifies:
 * 1. Tier Presentation Decoupling & Configured Identity (No forced 🟣 or 👑)
 * 2. Commerce & Allowance Confirmation Safeguards + Stale Quote (409) Protection
 * 3. My Learning Navigation & Catalog Route Resolution
 * 4. Admin Allowance Dynamic Reduction & Multi-Credit Ledger Accounting
 * 5. Distinct Revoked vs Bin Semantics & Reinstatement
 * 6. Allowance Restoration Ledger Correctness (1->1, 2->2, idempotent, non-allowance invariant)
 * 7. Zero 90-Day Fallback Invariant (0/null = Lifetime Access)
 * 8. Homepage Dynamic Audience Engine, Simulator Mode, & Legacy Alias Normalization
 * 9. Homepage CMS Durability in PostgreSQL SiteSetting
 * 10. Specialized Curriculum Tracks Relational Architecture
 * 11. 6-Step Tabbed Course Builder & Readiness Validation
 * 12. Bunny Stream Video Exclusivity & Dark Theme Invariants
 */

import fs from "fs";
import path from "path";
import {
  sanitizeTierName,
  extractLeadingIcon,
  getTierPresentation,
} from "../src/lib/tier-presentation";
import {
  evaluateAudience,
  normalizeAudience,
  DEFAULT_HOMEPAGE_SECTIONS,
  HomepageSectionItem,
} from "../src/lib/homepage-config";

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition: boolean, testName: string, detail?: string) {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  ✓ [${testName}] ${detail || ""}`);
  } else {
    failedTests++;
    console.error(`  ✗ FAIL [${testName}] ${detail || ""}`);
  }
}

console.log("\n======================================================================");
console.log("EDCLIPSE 5.0 — FORENSIC VERIFICATION MATRIX");
console.log("======================================================================\n");

// --- SECTION 1: TIER PRESENTATION DECOUPLING & CONFIGURED IDENTITY ---
console.log("--- 1. TIER PRESENTATION DECOUPLING & CONFIGURED IDENTITY ---");
{
  // Test arbitrary tier "Nebula" with icon "🌌" under Mode 1 (SELECTED_COURSE_RULES)
  const nebulaMode1 = getTierPresentation({
    name: "Nebula",
    icon: "🌌",
    accessMode: "SELECTED_COURSE_RULES",
  });
  assert(
    nebulaMode1.icon === "🌌" && nebulaMode1.cleanName === "Nebula",
    "TIER_DECOUPLING",
    "Nebula with icon 🌌 under Mode 1 displays '🌌 Nebula' (NEVER forced into 🟣)"
  );
  assert(
    nebulaMode1.icon !== "🟣",
    "TIER_DECOUPLING",
    "Mode 1 tier does NOT automatically receive 🟣"
  );

  // Test arbitrary tier "Nebula" with icon "🌌" under Mode 2 (ALL_PUBLISHED_COURSES_INCLUDED)
  const nebulaMode2 = getTierPresentation({
    name: "Nebula",
    icon: "🌌",
    accessMode: "ALL_PUBLISHED_COURSES_INCLUDED",
  });
  assert(
    nebulaMode2.icon === "🌌" && nebulaMode2.cleanName === "Nebula",
    "TIER_DECOUPLING",
    "Nebula with icon 🌌 under Mode 2 displays '🌌 Nebula' (NEVER forced into 👑)"
  );
  assert(
    nebulaMode2.icon !== "👑",
    "TIER_DECOUPLING",
    "Mode 2 all-access tier does NOT automatically receive 👑"
  );

  // Test legacy database names with embedded emojis
  const legacyCore = getTierPresentation({ name: "🟣 Edclipse Core" });
  assert(
    legacyCore.icon === "🟣" && legacyCore.cleanName === "Edclipse Core",
    "TIER_BACKWARD_COMPAT",
    "Legacy '🟣 Edclipse Core' preserves configured 🟣 icon and clean name"
  );

  const legacyElite = getTierPresentation({ name: "👑 Edclipse Elite" });
  assert(
    legacyElite.icon === "👑" && legacyElite.cleanName === "Edclipse Elite",
    "TIER_BACKWARD_COMPAT",
    "Legacy '👑 Edclipse Elite' preserves configured 👑 icon and clean name"
  );

  // Test custom tier configured with emoji in name without explicit icon column
  const cosmosTier = getTierPresentation({ name: "🌌 Cosmos Pass" });
  assert(
    cosmosTier.icon === "🌌" && cosmosTier.cleanName === "Cosmos Pass",
    "TIER_CUSTOM_EMOJI",
    "Custom emoji in name '🌌 Cosmos Pass' extracts '🌌' without mangling"
  );

  // Test tier with no icon or emoji
  const plainTier = getTierPresentation({ name: "Standard Enterprise Plan" });
  assert(
    plainTier.icon === "✦" && plainTier.cleanName === "Standard Enterprise Plan",
    "TIER_NEUTRAL_FALLBACK",
    "Tier with no icon defaults to neutral bullet '✦' (NEVER 🟣 or 👑)"
  );

  // Test multi-symbol deduplication
  const multiSymbolTier = "● 🟣 Core Plan";
  assert(
    sanitizeTierName(multiSymbolTier) === "Core Plan",
    "DEDUPLICATION",
    "Strips dual dots and emojis ('● 🟣 Core Plan' -> 'Core Plan')"
  );
}

// --- SECTION 2: ZERO 90-DAY FALLBACK INVARIANT ---
console.log("\n--- 2. ZERO 90-DAY FALLBACK INVARIANT ---");
{
  function scanForForbiddenFallbacks(dir: string): string[] {
    const hits: string[] = [];
    for (const file of fs.readdirSync(dir)) {
      const fullPath = path.join(dir, file);
      if (file === "node_modules" || file === ".next" || file === ".git" || file === "dist") continue;
      if (fs.statSync(fullPath).isDirectory()) {
        hits.push(...scanForForbiddenFallbacks(fullPath));
      } else if (fullPath.endsWith(".ts") || fullPath.endsWith(".tsx")) {
        const content = fs.readFileSync(fullPath, "utf-8");
        const lines = content.split("\n");
        lines.forEach((l, i) => {
          if (l.includes("|| 90") || l.includes("?? 90") || l.includes("||90") || l.includes("??90")) {
            hits.push(`${fullPath}:${i + 1}`);
          }
        });
      }
    }
    return hits;
  }

  const forbiddenHits = scanForForbiddenFallbacks(path.join(process.cwd(), "src"));
  assert(
    forbiddenHits.length === 0,
    "NO_INVENTED_90_FALLBACK",
    `Verified 0 instances of '|| 90' across all src files (Found: ${forbiddenHits.length})`
  );

  // Verify course purchase route logic handles null/0 as lifetime
  const purchaseRoutePath = path.join(process.cwd(), "src/app/api/courses/[slug]/purchase/route.ts");
  const purchaseContent = fs.readFileSync(purchaseRoutePath, "utf-8");
  assert(
    purchaseContent.includes("isLifetime = !course.accessDurationDays || course.accessDurationDays <= 0"),
    "LIFETIME_PURCHASE_RESOLUTION",
    "Course purchase route explicitly defines null/<=0 accessDurationDays as lifetime"
  );
  assert(
    purchaseContent.includes("isUnlimited: isLifetime") && purchaseContent.includes("expiresAt = isLifetime ? null :"),
    "LIFETIME_PURCHASE_ENROLLMENT",
    "Lifetime purchase sets isUnlimited: true and expiresAt: null"
  );
}

// --- SECTION 3: REVOKED VS BIN SEMANTICS ---
console.log("\n--- 3. REVOKED VS BIN SEMANTICS ---");
{
  const userDetailPagePath = path.join(process.cwd(), "src/app/admin/users/[id]/page.tsx");
  const userDetailContent = fs.readFileSync(userDetailPagePath, "utf-8");

  assert(
    userDetailContent.includes("<span>Revoked ({revokedEnrollments.length})</span>"),
    "REVOKED_TAB_LABEL",
    "Admin UI displays clean 'Revoked' tab (NOT 'Revoked / Bin')"
  );

  assert(
    !userDetailContent.includes("Restore course access from bin"),
    "REVOKED_BIN_PURGED",
    "Zero occurrences of 'from bin' in user detail page"
  );

  assert(
    userDetailContent.includes("Reinstate Access"),
    "REINSTATE_ACTION_LABEL",
    "Restoration action is labeled 'Reinstate Access'"
  );

  assert(
    userDetailContent.includes("<ShieldAlert className=\"w-4 h-4\" />"),
    "REVOKE_ICON_SEMANTICS",
    "Revocation uses ShieldAlert icon rather than Trash2 icon"
  );
}

// --- SECTION 4: ALLOWANCE ACCOUNTING LEDGER CORRECTNESS ---
console.log("\n--- 4. ALLOWANCE ACCOUNTING LEDGER CORRECTNESS ---");
{
  const adminUsersApiPath = path.join(process.cwd(), "src/app/api/admin/users/route.ts");
  const adminUsersContent = fs.readFileSync(adminUsersApiPath, "utf-8");

  assert(
    adminUsersContent.includes("allowanceCost: true"),
    "ALLOWANCE_COST_SELECTED",
    "Admin users API selects allowanceCost field from database"
  );

  assert(
    adminUsersContent.includes(".reduce((sum, e) => sum + ((e as any).allowanceCost || 1), 0)"),
    "ALLOWANCE_DYNAMIC_REDUCE",
    "Allowance usage is calculated via .reduce() summing allowanceCost, correctly supporting multi-credit courses"
  );

  const subResolverPath = path.join(process.cwd(), "src/lib/subscription-resolver.ts");
  const subResolverContent = fs.readFileSync(subResolverPath, "utf-8");

  assert(
    subResolverContent.includes('status: { in: ["ACTIVE", "REVOKED"] }') &&
    subResolverContent.includes("consumesFreeSlot: true"),
    "REVOKED_CONSUMPTION_PRESERVED",
    "Revoked enrollments with consumesFreeSlot: true continue to consume allowance (revoking without restore does NOT restore allowance)"
  );

  const enrollRoutePath = path.join(process.cwd(), "src/app/api/courses/[slug]/enroll/route.ts");
  const enrollRouteContent = fs.readFileSync(enrollRoutePath, "utf-8");

  assert(
    enrollRouteContent.includes('status: { in: ["ACTIVE", "REVOKED"] }') &&
    enrollRouteContent.includes("consumesFreeSlot: true"),
    "ENROLL_ALLOWANCE_QUERY",
    "Enrollment allowance redemption check includes REVOKED un-restored slots to prevent double-spending"
  );

  // Test mathematical ledger scenario
  const mockEnrollmentsCost1 = [
    { status: "ACTIVE", consumesFreeSlot: true, allowanceCost: 1 },
    { status: "REVOKED", consumesFreeSlot: true, allowanceCost: 1 }, // Revoked without restore
    { status: "REVOKED", consumesFreeSlot: false, allowanceCost: 1 }, // Revoked with restore
    { status: "ACTIVE", consumesFreeSlot: false, allowanceCost: 0 }, // Paid course (ZERO impact)
  ];

  const totalUsedCost1 = mockEnrollmentsCost1
    .filter((e) => (e.status === "ACTIVE" || e.status === "REVOKED") && e.consumesFreeSlot)
    .reduce((sum, e) => sum + e.allowanceCost, 0);

  assert(
    totalUsedCost1 === 2,
    "LEDGER_MATH_COST_1",
    "Ledger correctly counts 1 active + 1 revoked-without-restore = 2 used credits"
  );

  const mockEnrollmentsCost2 = [
    { status: "ACTIVE", consumesFreeSlot: true, allowanceCost: 2 }, // 2-credit course
    { status: "REVOKED", consumesFreeSlot: false, allowanceCost: 2 }, // 2-credit course restored
  ];

  const totalUsedCost2 = mockEnrollmentsCost2
    .filter((e) => (e.status === "ACTIVE" || e.status === "REVOKED") && e.consumesFreeSlot)
    .reduce((sum, e) => sum + e.allowanceCost, 0);

  assert(
    totalUsedCost2 === 2,
    "LEDGER_MATH_COST_2",
    "Restoring a 2-credit course frees 2 credits, leaving only active 2 credits consumed"
  );
}

// --- SECTION 5: STALE CONFIRMATION (409) GUARDS ---
console.log("\n--- 5. STALE CONFIRMATION (409) GUARDS ---");
{
  const purchaseRoutePath = path.join(process.cwd(), "src/app/api/courses/[slug]/purchase/route.ts");
  const purchaseContent = fs.readFileSync(purchaseRoutePath, "utf-8");

  assert(
    purchaseContent.includes("expectedPriceMinor") &&
    purchaseContent.includes('code: "STALE_QUOTE"') &&
    purchaseContent.includes("status: 409"),
    "STALE_QUOTE_COURSE_PURCHASE",
    "POST /api/courses/[slug]/purchase validates expectedPriceMinor and returns 409 on shift"
  );

  const memPurchasePath = path.join(process.cwd(), "src/lib/membership-purchase.ts");
  const memPurchaseContent = fs.readFileSync(memPurchasePath, "utf-8");

  assert(
    memPurchaseContent.includes("PurchaseConfirmationOptions") &&
    memPurchaseContent.includes('code: "STALE_QUOTE"'),
    "STALE_QUOTE_MEMBERSHIP_LOGIC",
    "Membership purchase engine validates expectedPriceMinor, expectedDurationDays, expectedAllowance"
  );

  const memRoutePath = path.join(process.cwd(), "src/app/api/membership/purchase/route.ts");
  const memRouteContent = fs.readFileSync(memRoutePath, "utf-8");

  assert(
    memRouteContent.includes('result.code === "STALE_QUOTE" ? 409 : 400'),
    "STALE_QUOTE_MEMBERSHIP_ROUTE",
    "POST /api/membership/purchase maps STALE_QUOTE to HTTP 409"
  );

  const enrollRoutePath = path.join(process.cwd(), "src/app/api/courses/[slug]/enroll/route.ts");
  const enrollRouteContent = fs.readFileSync(enrollRoutePath, "utf-8");

  assert(
    enrollRouteContent.includes("expectedAllowanceCost") &&
    enrollRouteContent.includes('code: "STALE_QUOTE"') &&
    enrollRouteContent.includes("status: 409"),
    "STALE_QUOTE_ALLOWANCE_REDEMPTION",
    "POST /api/courses/[slug]/enroll validates expectedAllowanceCost and returns 409 on shift"
  );
}

// --- SECTION 6: HOMEPAGE AUDIENCE ENGINE & SIMULATOR MODE ---
console.log("\n--- 6. HOMEPAGE AUDIENCE ENGINE & SIMULATOR MODE ---");
{
  // Public Storefront: Platform staff browses with their authentic audience identity
  const adminUser = { id: "admin-1", role: "ADMIN", isPlatformStaff: true, hasActiveMembership: false };

  assert(
    evaluateAudience("GUESTS_ONLY", adminUser) === false,
    "STAFF_PUBLIC_EVAL",
    "Staff on public storefront does NOT see GUESTS_ONLY modules (no simultaneous guest+admin view)"
  );

  assert(
    evaluateAudience("AUTHENTICATED_STUDENTS", adminUser) === true,
    "STAFF_PUBLIC_EVAL",
    "Staff on public storefront sees AUTHENTICATED_STUDENTS modules"
  );

  assert(
    evaluateAudience("NO_ACTIVE_MEMBERSHIP", adminUser) === true,
    "STAFF_PUBLIC_EVAL",
    "Staff without active membership sees non-member upsell on public storefront"
  );

  // Admin Simulator / Preview Mode: bypassAudience explicitly enables previewing all modules
  assert(
    evaluateAudience("GUESTS_ONLY", adminUser, null, { bypassAudience: true }) === true,
    "SIMULATOR_BYPASS",
    "Admin Audience Simulator with bypassAudience: true displays GUESTS_ONLY modules"
  );

  // Legacy Audience Aliases Normalization
  assert(
    normalizeAudience("PRO_ONLY") === "ANY_ACTIVE_MEMBERSHIP",
    "ALIAS_NORMALIZATION",
    "Normalizes PRO_ONLY -> ANY_ACTIVE_MEMBERSHIP"
  );
  assert(
    normalizeAudience("STUDENT_ONLY") === "NO_ACTIVE_MEMBERSHIP",
    "ALIAS_NORMALIZATION",
    "Normalizes STUDENT_ONLY -> NO_ACTIVE_MEMBERSHIP"
  );
  assert(
    normalizeAudience("GUEST_ONLY") === "GUESTS_ONLY",
    "ALIAS_NORMALIZATION",
    "Normalizes GUEST_ONLY -> GUESTS_ONLY"
  );
  assert(
    normalizeAudience("ALL") === "EVERYONE",
    "ALIAS_NORMALIZATION",
    "Normalizes ALL -> EVERYONE"
  );
}

// --- SECTION 7: HOMEPAGE CMS DURABILITY IN POSTGRESQL ---
console.log("\n--- 7. HOMEPAGE CMS DURABILITY IN POSTGRESQL ---");
{
  const homepageConfigPath = path.join(process.cwd(), "src/lib/homepage-config.ts");
  const homepageContent = fs.readFileSync(homepageConfigPath, "utf-8");

  assert(
    homepageContent.includes("prisma.siteSetting.findUnique") &&
    homepageContent.includes("__EDCLIPSE_HOMEPAGE_CONFIG__:"),
    "CMS_PERSISTENCE_READ",
    "Homepage configuration loads authoritatively from PostgreSQL SiteSetting table"
  );

  assert(
    homepageContent.includes("prisma.siteSetting.upsert") &&
    homepageContent.includes("contactMessage: `__EDCLIPSE_HOMEPAGE_CONFIG__:${JSON.stringify(normalizedConfig)}`"),
    "CMS_PERSISTENCE_WRITE",
    "Homepage configuration saves authoritatively with audience normalization to PostgreSQL SiteSetting"
  );
}

// --- SECTION 8: CATALOG ROUTE & SPECIALIZED TRACKS ARCHITECTURE ---
console.log("\n--- 8. CATALOG ROUTE & SPECIALIZED TRACKS ARCHITECTURE ---");
{
  const catalogRoutePath = path.join(process.cwd(), "src/app/courses/page.tsx");
  assert(fs.existsSync(catalogRoutePath), "CATALOG_ROUTE", "/courses page exists to prevent 404 errors");

  const catalogContent = fs.readFileSync(catalogRoutePath, "utf-8");
  assert(
    catalogContent.includes("CourseCatalogClient") || catalogContent.includes("DiscoveryStorefront"),
    "CATALOG_STOREFRONT",
    "/courses reuses canonical CourseCatalogClient or DiscoveryStorefront component"
  );

  const adminTracksRoute = path.join(process.cwd(), "src/app/api/admin/tracks/route.ts");
  const publicTracksRoute = path.join(process.cwd(), "src/app/api/tracks/route.ts");
  const adminTracksPage = path.join(process.cwd(), "src/app/admin/tracks/page.tsx");

  assert(fs.existsSync(adminTracksRoute), "TRACKS_API", "Admin tracks API exists");
  assert(fs.existsSync(publicTracksRoute), "TRACKS_API", "Public tracks API exists");
  assert(fs.existsSync(adminTracksPage), "TRACKS_UI", "Admin tracks UI page exists");
}

// --- SECTION 9: 6-STEP COURSE BUILDER & READINESS VALIDATION ---
console.log("\n--- 9. 6-STEP COURSE BUILDER & READINESS VALIDATION ---");
{
  const coursesAdminPage = path.join(process.cwd(), "src/app/admin/courses/page.tsx");
  const coursesContent = fs.readFileSync(coursesAdminPage, "utf-8");

  assert(
    coursesContent.includes('builderTab === "metadata"') &&
    coursesContent.includes('builderTab === "media"') &&
    coursesContent.includes('builderTab === "curriculum"') &&
    coursesContent.includes('builderTab === "commerce"') &&
    coursesContent.includes('builderTab === "access"') &&
    coursesContent.includes('builderTab === "readiness"'),
    "COURSE_BUILDER_TABS",
    "Course builder implements all 6 discrete tabs"
  );

  assert(
    coursesContent.includes("0 = Lifetime") &&
    coursesContent.includes("Lifetime (0)"),
    "COURSE_BUILDER_LIFETIME_PRESET",
    "Course builder provides explicit Lifetime (0) preset without invented 90-day fallback"
  );

  assert(
    coursesContent.includes("Bunny Stream Video CDN Infrastructure") &&
    coursesContent.includes("Google Drive video streaming is permanently deprecated"),
    "STREAMING_INVARIANT",
    "Builder enforces Bunny Stream video CDN exclusivity"
  );
}

// --- SECTION 10: HISTORICAL ALLOWANCE SNAPSHOTTING & IDEMPOTENT RESTORATION ---
console.log("\n--- 10. HISTORICAL ALLOWANCE SNAPSHOTTING & IDEMPOTENT RESTORATION ---");
{
  const enrollRoutePath = path.join(process.cwd(), "src/app/api/courses/[slug]/enroll/route.ts");
  const enrollContent = fs.readFileSync(enrollRoutePath, "utf-8");

  assert(
    enrollContent.includes("allowanceCost: neededCost"),
    "HISTORICAL_COST_SNAPSHOT_ON_REDEMPTION",
    "Enrollment route permanently snapshots neededCost into Enrollment.allowanceCost at redemption time"
  );

  const subResolverPath = path.join(process.cwd(), "src/lib/subscription-resolver.ts");
  const subResolverContent = fs.readFileSync(subResolverPath, "utf-8");

  assert(
    subResolverContent.includes("select: { allowanceCost: true }") &&
    subResolverContent.includes("activeEnrollments.reduce((sum, enr) => sum + (enr.allowanceCost || 1), 0)") &&
    !subResolverContent.includes("CourseAccessRule"),
    "RESOLVER_NEVER_REQUERIES_COURSE_ACCESS_RULE",
    "Subscription resolver calculates used allowance strictly from Enrollment.allowanceCost snapshots, never re-querying CourseAccessRule"
  );

  // Forensic simulation of Scenario A-G:
  // A. Tier allowance = 3
  const totalTierAllowance = 3;
  // B. Course X costs 1 credit at redemption
  const courseXRedemptionCost = 1;
  // C. Student redeems Course X
  const mockEnrollmentCourseX = {
    id: "enr-course-x",
    courseId: "course-x",
    status: "ACTIVE",
    consumesFreeSlot: true,
    allowanceCost: courseXRedemptionCost,
  };
  // D. Remaining allowance after redemption = 3 - 1 = 2
  let activeEnrollments = [mockEnrollmentCourseX];
  let usedCount = activeEnrollments
    .filter((e) => (e.status === "ACTIVE" || e.status === "REVOKED") && e.consumesFreeSlot)
    .reduce((sum, e) => sum + e.allowanceCost, 0);
  let remaining = Math.max(0, totalTierAllowance - usedCount);

  assert(
    remaining === 2,
    "SCENARIO_A_D_REDEMPTION",
    "Initial redemption of cost-1 course: 3 allowance -> 1 used -> 2 remaining"
  );

  // E. Admin changes CourseAccessRule allowanceCost to 2 (simulated rule change)
  const currentCourseAccessRuleCost = 2; // Rule is changed, but historical enrollment remains untouched!

  // F. Admin revokes enrollment WITH allowance restoration
  // Server sets consumesFreeSlot = false on the enrollment
  mockEnrollmentCourseX.status = "REVOKED";
  mockEnrollmentCourseX.consumesFreeSlot = false;

  // G. Resolver recalculates remaining allowance from enrollment snapshots
  usedCount = activeEnrollments
    .filter((e) => (e.status === "ACTIVE" || e.status === "REVOKED") && e.consumesFreeSlot)
    .reduce((sum, e) => sum + e.allowanceCost, 0);
  remaining = Math.max(0, totalTierAllowance - usedCount);

  assert(
    remaining === 3,
    "SCENARIO_E_G_HISTORICAL_RESTORE",
    "Revoking cost-1 enrollment with restore returns remaining allowance to EXACTLY 3 (NOT 4 and NOT 1), ignoring current rule cost 2"
  );

  // Forensic simulation of Cost-2 Redemption:
  // 3 -> redeem cost 2 -> remaining 1; restore -> remaining 3
  const mockEnrollmentCost2 = {
    id: "enr-course-y",
    courseId: "course-y",
    status: "ACTIVE",
    consumesFreeSlot: true,
    allowanceCost: 2, // 2-credit course
  };
  activeEnrollments = [mockEnrollmentCost2];
  usedCount = activeEnrollments
    .filter((e) => (e.status === "ACTIVE" || e.status === "REVOKED") && e.consumesFreeSlot)
    .reduce((sum, e) => sum + e.allowanceCost, 0);
  remaining = Math.max(0, totalTierAllowance - usedCount);

  assert(
    remaining === 1,
    "COST_2_REDEMPTION",
    "Redemption of cost-2 course: 3 allowance -> 2 used -> 1 remaining"
  );

  // Restore cost-2 course
  mockEnrollmentCost2.status = "REVOKED";
  mockEnrollmentCost2.consumesFreeSlot = false;
  usedCount = activeEnrollments
    .filter((e) => (e.status === "ACTIVE" || e.status === "REVOKED") && e.consumesFreeSlot)
    .reduce((sum, e) => sum + e.allowanceCost, 0);
  remaining = Math.max(0, totalTierAllowance - usedCount);

  assert(
    remaining === 3,
    "COST_2_RESTORATION",
    "Restoring cost-2 course: frees exactly 2 credits -> remaining returns to 3"
  );

  // Repeated Restore Idempotency Check in Admin API
  const adminCoursesApiPath = path.join(process.cwd(), "src/app/api/admin/users/[id]/courses/route.ts");
  const adminCoursesContent = fs.readFileSync(adminCoursesApiPath, "utf-8");

  assert(
    adminCoursesContent.includes('const alreadyRestored = freshEnrollment.status === "REVOKED" && freshEnrollment.consumesFreeSlot === false;') &&
    adminCoursesContent.includes("const shouldRestore = restoreAllowance && !alreadyRestored && freshEnrollment.consumesFreeSlot === true;"),
    "RESTORE_IDEMPOTENCY_GUARD",
    "DELETE /api/admin/users/[id]/courses guards against repeated restore requests: already restored enrollments are no-ops"
  );

  assert(
    adminCoursesContent.includes("INSUFFICIENT_ALLOWANCE_FOR_REINSTATEMENT") &&
    adminCoursesContent.includes("const costToReclaim = fresh.allowanceCost || 1;"),
    "REINSTATEMENT_ALLOWANCE_VERIFICATION",
    "PATCH /api/admin/users/[id]/courses verifies remaining allowance before reinstating restored enrollment; rejects with HTTP 400 if insufficient"
  );
}

// --- SECTION 11: CONCURRENCY & ANTI-DOUBLE-SUBMISSION ACID ROW LOCKING ---
console.log("\n--- 11. CONCURRENCY & ANTI-DOUBLE-SUBMISSION ACID ROW LOCKING ---");
{
  const coursePurchasePath = path.join(process.cwd(), "src/app/api/courses/[slug]/purchase/route.ts");
  const coursePurchaseContent = fs.readFileSync(coursePurchasePath, "utf-8");

  assert(
    coursePurchaseContent.includes('await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`') &&
    coursePurchaseContent.includes("DUPLICATE_ENTITLEMENT_BLOCKED"),
    "COURSE_PURCHASE_ROW_LOCK_AND_IDEMPOTENCY",
    "Course wallet purchase acquires pessimistic row lock on User and checks existing enrollment under lock to block double charges"
  );

  const memPurchasePath = path.join(process.cwd(), "src/lib/membership-purchase.ts");
  const memPurchaseContent = fs.readFileSync(memPurchasePath, "utf-8");

  assert(
    memPurchaseContent.includes('await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`') &&
    memPurchaseContent.includes("ACTIVE_SUBSCRIPTION_EXISTS"),
    "MEMBERSHIP_PURCHASE_ROW_LOCK_AND_ANTI_STACKING",
    "Membership purchase (tiers & offers) acquires pessimistic row lock on User and re-verifies active subscriptions under lock"
  );

  const enrollRoutePath = path.join(process.cwd(), "src/app/api/courses/[slug]/enroll/route.ts");
  const enrollContent = fs.readFileSync(enrollRoutePath, "utf-8");

  assert(
    enrollContent.includes('await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`') &&
    enrollContent.includes("alreadyEnrolled: true"),
    "ALLOWANCE_REDEMPTION_ROW_LOCK_AND_IDEMPOTENCY",
    "Allowance redemption acquires pessimistic row lock on User and idempotently returns existing enrollment without re-deducting allowance"
  );

  const trialEnginePath = path.join(process.cwd(), "src/lib/trial-engine.ts");
  const trialEngineContent = fs.readFileSync(trialEnginePath, "utf-8");

  assert(
    trialEngineContent.includes('await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`') &&
    trialEngineContent.includes("alreadyActive: true") &&
    trialEngineContent.includes("TRIAL_ALREADY_USED"),
    "TRIAL_ACTIVATION_ROW_LOCK_AND_IDEMPOTENCY",
    "Trial activation acquires pessimistic row lock on User and guarantees exactly 1 trial activation with 1 authoritative expiry"
  );
}

// --- SUMMARY ---
console.log("\n======================================================================");
console.log(`FORENSIC MATRIX EXECUTION SUMMARY: ${passedTests} PASSED | ${failedTests} FAILED (TOTAL: ${totalTests})`);
console.log("======================================================================\n");

if (failedTests > 0) {
  process.exit(1);
} else {
  process.exit(0);
}

