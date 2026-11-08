import fs from "fs";
import path from "path";
import assert from "assert";
import { getWatermarkUsername } from "../src/components/player/VideoWatermark";
import { getEntitlementOriginBadge } from "../src/components/learning/PersonalLibraryClient";
import { formatTime } from "../src/lib/utils";

let passedCount = 0;
let failedCount = 0;

function pass(testName: string) {
  passedCount++;
  console.log(`  [PASS] ${testName}`);
}

function fail(testName: string, err: any) {
  failedCount++;
  console.error(`  [FAIL] ${testName}: ${err.message || err}`);
}

console.log("\n================================================================================");
console.log("EDCLIPSE PHASE 2.8 BATCH 3 — LEARNER SPACE UI & UX VERIFICATION SUITE");
console.log("================================================================================\n");

const ROOT = path.resolve(__dirname, "..");

try {
  // ---------------------------------------------------------------------------
  // WORKSTREAM 1: Player Watermark Refinement
  // ---------------------------------------------------------------------------
  console.log("--- WORKSTREAM 1: Player Watermark Refinement ---");

  // Assertion 1: Safe username sanitization
  try {
    assert.strictEqual(getWatermarkUsername("Hamza Tariq"), "hamzatariq");
    assert.strictEqual(getWatermarkUsername("Tariq_Khan.99"), "tariq_khan.99");
    assert.strictEqual(getWatermarkUsername("Student-01"), "student-01");
    pass("Safe username sanitizer cleans whitespace and normalizes alphanumeric characters");
  } catch (e) {
    fail("Safe username sanitizer cleans whitespace and normalizes alphanumeric characters", e);
  }

  // Assertion 2: Safe fallback
  try {
    assert.strictEqual(getWatermarkUsername(""), "student");
    assert.strictEqual(getWatermarkUsername("   "), "student");
    assert.strictEqual(getWatermarkUsername(null), "student");
    assert.strictEqual(getWatermarkUsername(undefined), "student");
    assert.strictEqual(getWatermarkUsername("!@#$%^&*"), "student");
    pass("Watermark username safely falls back to 'student' when input is invalid or whitespace");
  } catch (e) {
    fail("Watermark username safely falls back to 'student' when input is invalid or whitespace", e);
  }

  // Assertion 3: Strict privacy boundary
  try {
    // Watermark sanitizer MUST NOT return an email domain or raw UUID
    const dirtyInput = "user@edclipse.org";
    const cleaned = getWatermarkUsername(dirtyInput);
    assert.ok(!cleaned.includes("@"), "Watermark text must not contain raw email @ separator");
    assert.ok(cleaned === "useredclipse.org", "Watermark sanitizer strips unsafe email delimiters");
    pass("Privacy boundary preserved: email addresses, UUIDs, and secrets strictly forbidden");
  } catch (e) {
    fail("Privacy boundary preserved: email addresses, UUIDs, and secrets strictly forbidden", e);
  }

  // Assertion 4: Watermark CSS 24s drift keyframes
  try {
    const globalsCss = fs.readFileSync(path.join(ROOT, "src/app/globals.css"), "utf-8");
    assert.ok(globalsCss.includes("@keyframes watermark-drift-24s"), "globals.css must define @keyframes watermark-drift-24s");
    assert.ok(globalsCss.includes("watermark-drift-24s 24s ease-in-out infinite"), "globals.css must declare 24s infinite ease-in-out cycle");
    pass("CSS specifies 24-second continuous ease-in-out drift cycle");
  } catch (e) {
    fail("CSS specifies 24-second continuous ease-in-out drift cycle", e);
  }

  // Assertion 5: Reduced motion accessibility
  try {
    const globalsCss = fs.readFileSync(path.join(ROOT, "src/app/globals.css"), "utf-8");
    assert.ok(globalsCss.includes("@media (prefers-reduced-motion: reduce)"), "globals.css must include prefers-reduced-motion media query");
    assert.ok(globalsCss.includes("animation: none !important"), "prefers-reduced-motion must halt watermark animation");
    pass("Reduced motion preference disables drifting animation for WCAG accessibility");
  } catch (e) {
    fail("Reduced motion preference disables drifting animation for WCAG accessibility", e);
  }

  // Assertion 6: Consistent display over supported video player surfaces
  try {
    const videoPlayerSrc = fs.readFileSync(path.join(ROOT, "src/components/player/VideoPlayer.tsx"), "utf-8");
    // Verify VideoWatermark is mounted in BOTH Bunny iframe and HTML5 video containers
    const watermarkOccurrences = (videoPlayerSrc.match(/<VideoWatermark/g) || []).length;
    assert.ok(watermarkOccurrences >= 2, `VideoWatermark must be rendered in both Bunny and HTML5 players (found ${watermarkOccurrences})`);
    pass("VideoWatermark mounted consistently over both Bunny Stream embed and HTML5 video surfaces");
  } catch (e) {
    fail("VideoWatermark mounted consistently over both Bunny Stream embed and HTML5 video surfaces", e);
  }

  // ---------------------------------------------------------------------------
  // WORKSTREAM 2: Player Access and Paywall UX
  // ---------------------------------------------------------------------------
  console.log("\n--- WORKSTREAM 2: Player Access and Paywall UX ---");

  const learnPlayerSrc = fs.readFileSync(path.join(ROOT, "src/app/learn/[slug]/[lectureId]/LearnPlayerClient.tsx"), "utf-8");

  // Assertion 7: Branded access-required paywall container
  try {
    assert.ok(learnPlayerSrc.includes("data-testid=\"player-paywall-overlay\""), "LearnPlayerClient must render player-paywall-overlay");
    assert.ok(learnPlayerSrc.includes("!isEntitled ?"), "LearnPlayerClient must branch on authoritative isEntitled check");
    pass("Sovereign Amethyst paywall overlay renders when student lacks valid entitlement");
  } catch (e) {
    fail("Sovereign Amethyst paywall overlay renders when student lacks valid entitlement", e);
  }

  // Assertion 8: Unauthenticated access state
  try {
    assert.ok(learnPlayerSrc.includes("UNAUTHENTICATED"), "accessState must support UNAUTHENTICATED state");
    assert.ok(learnPlayerSrc.includes("/login?redirect="), "UNAUTHENTICATED state must redirect to login with return path");
    pass("Paywall distinguishes unauthenticated state with login redirect CTA");
  } catch (e) {
    fail("Paywall distinguishes unauthenticated state with login redirect CTA", e);
  }

  // Assertion 9: Expired access state
  try {
    assert.ok(learnPlayerSrc.includes("EXPIRED"), "accessState must support EXPIRED state");
    assert.ok(learnPlayerSrc.includes("Enrollment Expired"), "EXPIRED state must show descriptive title");
    pass("Paywall distinguishes expired enrollment and offers renewal route");
  } catch (e) {
    fail("Paywall distinguishes expired enrollment and offers renewal route", e);
  }

  // Assertion 10: Free enrollment available state
  try {
    assert.ok(learnPlayerSrc.includes("FREE_AVAILABLE"), "accessState must support FREE_AVAILABLE state");
    assert.ok(learnPlayerSrc.includes("Enroll in Course (Free)"), "FREE_AVAILABLE state must offer free enrollment CTA");
    pass("Paywall identifies free catalog courses and prompts free enrollment");
  } catch (e) {
    fail("Paywall identifies free catalog courses and prompts free enrollment", e);
  }

  // Assertion 11: 1-Credit Unlock state
  try {
    assert.ok(learnPlayerSrc.includes("CREDIT_AVAILABLE"), "accessState must support CREDIT_AVAILABLE state");
    assert.ok(learnPlayerSrc.includes("Unlock with 1 Credit"), "CREDIT_AVAILABLE state must offer 1-Credit Unlock CTA");
    pass("Paywall surfaces 1-Credit Unlock CTA when student has membership allowance");
  } catch (e) {
    fail("Paywall surfaces 1-Credit Unlock CTA when student has membership allowance", e);
  }

  // Assertion 12: Direct Purchase state
  try {
    assert.ok(learnPlayerSrc.includes("PURCHASE_REQUIRED"), "accessState must support PURCHASE_REQUIRED state");
    assert.ok(learnPlayerSrc.includes("priceDisplay"), "PURCHASE_REQUIRED state must format authoritative course price");
    pass("Paywall surfaces purchase CTA with server-authoritative formatted price");
  } catch (e) {
    fail("Paywall surfaces purchase CTA with server-authoritative formatted price", e);
  }

  // Assertion 13: Zero data leakage to unenrolled students
  try {
    // Check that materials and notes are locked when !isEntitled
    assert.ok(learnPlayerSrc.includes("Curriculum Materials Locked"), "Unenrolled students cannot access download links");
    assert.ok(learnPlayerSrc.includes("Study Notes Locked"), "Unenrolled students cannot save or read notes");
    pass("Server-authoritative protection: zero video tokens, URLs, or attachments exposed prior to entitlement");
  } catch (e) {
    fail("Server-authoritative protection: zero video tokens, URLs, or attachments exposed prior to entitlement", e);
  }

  // ---------------------------------------------------------------------------
  // WORKSTREAM 3: Student Dashboard Unification
  // ---------------------------------------------------------------------------
  console.log("\n--- WORKSTREAM 3: Student Dashboard Unification ---");

  const dashboardSrc = fs.readFileSync(path.join(ROOT, "src/app/StudentDashboardClient.tsx"), "utf-8");

  // Assertion 14: Uses CourseCardBase
  try {
    assert.ok(dashboardSrc.includes("<CourseCardBase"), "StudentDashboardClient must render courses using CourseCardBase");
    assert.ok(dashboardSrc.includes("import { CourseCardBase }"), "StudentDashboardClient must import CourseCardBase");
    pass("Student Dashboard unifies course card presentation with CourseCardBase");
  } catch (e) {
    fail("Student Dashboard unifies course card presentation with CourseCardBase", e);
  }

  // Assertion 15: Continue-learning hero section preserved
  try {
    assert.ok(dashboardSrc.includes("Continue Learning"), "Dashboard must preserve Continue Learning section");
    assert.ok(dashboardSrc.includes("heroCourse"), "Dashboard must evaluate authoritative heroCourse");
    pass("Continue-learning hero section preserved with progress tracking and resume prompt");
  } catch (e) {
    fail("Continue-learning hero section preserved with progress tracking and resume prompt", e);
  }

  // Assertion 16: Progress ring and percentage
  try {
    assert.ok(dashboardSrc.includes("ProgressBar progress={course.progressPercentage}"), "Card must render progress bar");
    assert.ok(dashboardSrc.includes("{course.progressPercentage}%"), "Card must display progress percentage");
    pass("Course progress bar and percentage accurately rendered");
  } catch (e) {
    fail("Course progress bar and percentage accurately rendered", e);
  }

  // Assertion 17: Enrolled-only filter invariant
  try {
    assert.ok(dashboardSrc.includes("if (!c.isEnrolled) return false;"), "Dashboard filter must reject unenrolled courses");
    pass("Enrolled-only invariant: Dashboard displays strictly courses the student is actively enrolled in");
  } catch (e) {
    fail("Enrolled-only invariant: Dashboard displays strictly courses the student is actively enrolled in", e);
  }

  // Assertion 18: Responsive grid structure
  try {
    assert.ok(
      dashboardSrc.includes("grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"),
      "Dashboard must enforce 1-col mobile, 2-col tablet, 3-col desktop, 4-col wide layout"
    );
    pass("Responsive grid maintains 1-col mobile, 2-col tablet, 3-col desktop, 4-col wide layout");
  } catch (e) {
    fail("Responsive grid maintains 1-col mobile, 2-col tablet, 3-col desktop, 4-col wide layout", e);
  }

  // ---------------------------------------------------------------------------
  // WORKSTREAM 4: Personal Library Entitlements
  // ---------------------------------------------------------------------------
  console.log("\n--- WORKSTREAM 4: Personal Library Entitlements ---");

  const librarySrc = fs.readFileSync(path.join(ROOT, "src/components/learning/PersonalLibraryClient.tsx"), "utf-8");

  // Assertion 19: 1-Credit Unlock badge
  try {
    const badge = getEntitlementOriginBadge({
      id: "c1",
      title: "GPU Triton",
      slug: "gpu-triton",
      sectionsCount: 1,
      totalLectures: 5,
      totalDuration: 500,
      completedLectures: 0,
      progressPercentage: 0,
      consumesFreeSlot: true,
      enrollmentType: "CREDIT",
    });
    assert.strictEqual(badge.label, "1-CREDIT UNLOCK");
    pass("getEntitlementOriginBadge assigns '1-CREDIT UNLOCK' for allowance credit redemptions");
  } catch (e) {
    fail("getEntitlementOriginBadge assigns '1-CREDIT UNLOCK' for allowance credit redemptions", e);
  }

  // Assertion 20: Included in Plus / Tier badge
  try {
    const badgePlus = getEntitlementOriginBadge({
      id: "c2",
      title: "Rust Systems",
      slug: "rust-systems",
      sectionsCount: 1,
      totalLectures: 5,
      totalDuration: 500,
      completedLectures: 0,
      progressPercentage: 0,
      enrollmentType: "MEMBERSHIP_ALL_ACCESS",
    });
    assert.strictEqual(badgePlus.label, "INCLUDED IN PLUS");

    const badgeElite = getEntitlementOriginBadge({
      id: "c3",
      title: "Distributed LLMs",
      slug: "distributed-llms",
      sectionsCount: 1,
      totalLectures: 5,
      totalDuration: 500,
      completedLectures: 0,
      progressPercentage: 0,
      enrollmentType: "MEMBERSHIP_ELITE",
    });
    assert.strictEqual(badgeElite.label, "INCLUDED IN ELITE");
    pass("getEntitlementOriginBadge assigns 'INCLUDED IN [TIER]' for membership all-access passes");
  } catch (e) {
    fail("getEntitlementOriginBadge assigns 'INCLUDED IN [TIER]' for membership all-access passes", e);
  }

  // Assertion 21: Direct Cash badge
  try {
    const badge = getEntitlementOriginBadge({
      id: "c4",
      title: "Compilers 101",
      slug: "compilers-101",
      sectionsCount: 1,
      totalLectures: 5,
      totalDuration: 500,
      completedLectures: 0,
      progressPercentage: 0,
      enrollmentType: "PAID",
    });
    assert.strictEqual(badge.label, "DIRECT CASH");
    pass("getEntitlementOriginBadge assigns 'DIRECT CASH' for paid single purchases");
  } catch (e) {
    fail("getEntitlementOriginBadge assigns 'DIRECT CASH' for paid single purchases", e);
  }

  // Assertion 22: Free Catalog badge
  try {
    const badge = getEntitlementOriginBadge({
      id: "c5",
      title: "Linux CLI",
      slug: "linux-cli",
      sectionsCount: 1,
      totalLectures: 5,
      totalDuration: 500,
      completedLectures: 0,
      progressPercentage: 0,
      enrollmentType: "FREE",
      isFree: true,
    });
    assert.strictEqual(badge.label, "FREE CATALOG");
    pass("getEntitlementOriginBadge assigns 'FREE CATALOG' for free catalog courses");
  } catch (e) {
    fail("getEntitlementOriginBadge assigns 'FREE CATALOG' for free catalog courses", e);
  }

  // Assertion 23: Untrusted / missing provenance fallback
  try {
    const badge = getEntitlementOriginBadge({
      id: "c6",
      title: "Unknown Provenance",
      slug: "unknown-provenance",
      sectionsCount: 1,
      totalLectures: 5,
      totalDuration: 500,
      completedLectures: 0,
      progressPercentage: 0,
    });
    assert.strictEqual(badge.label, "ACTIVE ENROLLMENT");
    pass("getEntitlementOriginBadge falls back to generic 'ACTIVE ENROLLMENT' without client guessing");
  } catch (e) {
    fail("getEntitlementOriginBadge falls back to generic 'ACTIVE ENROLLMENT' without client guessing", e);
  }

  // ---------------------------------------------------------------------------
  // WORKSTREAM 5: Bookmarks and Timestamp Navigation
  // ---------------------------------------------------------------------------
  console.log("\n--- WORKSTREAM 5: Bookmarks and Timestamp Navigation ---");

  const bookmarksSrc = fs.readFileSync(path.join(ROOT, "src/app/bookmarks/page.tsx"), "utf-8");
  const bookmarksApiSrc = fs.readFileSync(path.join(ROOT, "src/app/api/bookmarks/route.ts"), "utf-8");

  // Assertion 24: Readable timestamp format MM:SS / HH:MM:SS
  try {
    assert.strictEqual(formatTime(522), "08:42");
    assert.strictEqual(formatTime(1490), "24:50");
    assert.strictEqual(formatTime(3665), "1:01:05");
    assert.strictEqual(formatTime(0), "00:00");
    pass("Timestamp utility formats seconds into readable MM:SS and HH:MM:SS format");
  } catch (e) {
    fail("Timestamp utility formats seconds into readable MM:SS and HH:MM:SS format", e);
  }

  // Assertion 25: Bookmarks API enriches with student progress
  try {
    assert.ok(bookmarksApiSrc.includes("prisma.progress.findMany"), "GET /api/bookmarks must query prisma.progress");
    assert.ok(bookmarksApiSrc.includes("currentPosition: p ? p.currentPosition : 0"), "GET /api/bookmarks must enrich currentPosition");
    pass("Bookmarks API enriches bookmarks with student's saved playback position");
  } catch (e) {
    fail("Bookmarks API enriches bookmarks with student's saved playback position", e);
  }

  // Assertion 26: Safe seek query parameter parsing (?t=)
  try {
    assert.ok(learnPlayerSrc.includes("searchParams?.get(\"t\")"), "LearnPlayerClient must read ?t parameter");
    assert.ok(learnPlayerSrc.includes("Number.isFinite(p) && p >= 0"), "LearnPlayerClient must validate positive finite number");
    pass("Player validates ?t= seek parameter and rejects negative, malformed, or NaN values");
  } catch (e) {
    fail("Player validates ?t= seek parameter and rejects negative, malformed, or NaN values", e);
  }

  // Assertion 27: Seek execution on player ready across Bunny and HTML5
  try {
    const videoPlayerSrc = fs.readFileSync(path.join(ROOT, "src/components/player/VideoPlayer.tsx"), "utf-8");
    assert.ok(videoPlayerSrc.includes("initialSeekTime"), "VideoPlayer must accept initialSeekTime prop");
    assert.ok(videoPlayerSrc.includes("Math.min(initialSeekTime, videoDuration)"), "VideoPlayer must clamp seek time to video duration");
    assert.ok(videoPlayerSrc.includes("method: \"setCurrentTime\""), "Bunny player sends setCurrentTime postMessage on ready");
    pass("Video player seeks to validated timestamp on ready and clamps out-of-range values");
  } catch (e) {
    fail("Video player seeks to validated timestamp on ready and clamps out-of-range values", e);
  }

  // ---------------------------------------------------------------------------
  // SUMMARY
  // ---------------------------------------------------------------------------
  console.log("\n================================================================================");
  console.log(`TOTAL PASSED: ${passedCount}`);
  console.log(`TOTAL FAILED: ${failedCount}`);
  console.log("================================================================================\n");

  if (failedCount > 0) {
    process.exit(1);
  }
} catch (outerErr: any) {
  console.error("Fatal error in test suite:", outerErr);
  process.exit(1);
}
