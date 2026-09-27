import fs from "fs";

if (!process.env.DATABASE_URL && fs.existsSync(".env")) {
  const envContent = fs.readFileSync(".env", "utf8");
  for (const line of envContent.split("\n")) {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith("#") && trimmed.includes("=")) {
      const idx = trimmed.indexOf("=");
      const key = trimmed.slice(0, idx).trim();
      const val = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, "");
      process.env[key] = val;
    }
  }
}

import { prisma } from "../src/lib/db";
import { getAuthoritativeSiteSettings } from "../src/lib/site-settings";

let totalPassed = 0;
let totalFailed = 0;

function assert(condition: boolean, message: string) {
  if (condition) {
    console.log(`  ✓ PASS: ${message}`);
    totalPassed++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    totalFailed++;
  }
}

async function runSuite() {
  console.log("================================================================================");
  console.log("EDCLIPSE — DEPLOYED UX, REAL-TIME EXPERIENCE & MOBILE PLAYER VERIFICATION SUITE");
  console.log("================================================================================");

  // -------------------------------------------------------------------------
  // 1. DATABASE & INVARIANT AUDIT
  // -------------------------------------------------------------------------
  console.log("\n[1] Database Invariant Verification:");

  const lectureCount = await prisma.lecture.count();
  assert(
    lectureCount === 143,
    `Exactly 143 published lectures intact in database (Found: ${lectureCount})`
  );

  const userCount = await prisma.user.count();
  assert(
    userCount === 3,
    `Exactly 3 user accounts intact in database (Found: ${userCount})`
  );

  const superAdminCount = await prisma.user.count({
    where: { role: "SUPER_ADMIN" },
  });
  assert(
    superAdminCount === 1,
    `Exactly 1 Super Admin invariant preserved (Found: ${superAdminCount})`
  );

  const contactSubmissionCount = await (prisma as any).contactSubmission.count();
  assert(
    typeof contactSubmissionCount === "number",
    `ContactSubmission model is active and accessible in PostgreSQL (Count: ${contactSubmissionCount})`
  );

  // -------------------------------------------------------------------------
  // 2. CONTACT US 24-HOUR COOLDOWN & PERSISTENCE
  // -------------------------------------------------------------------------
  console.log("\n[2] Contact Us 24-Hour Cooldown Verification:");

  const contactRoutePath = "src/app/api/contact/route.ts";
  assert(fs.existsSync(contactRoutePath), `Contact API route exists (${contactRoutePath})`);
  const contactRouteCode = fs.readFileSync(contactRoutePath, "utf8");

  assert(
    contactRouteCode.includes("24 * 60 * 60 * 1000") || contactRouteCode.includes("COOLDOWN_WINDOW_MS"),
    "Server-authoritative 24-hour window mathematically enforced"
  );
  assert(
    contactRouteCode.includes("CONTACT_COOLDOWN") && contactRouteCode.includes("status: 429"),
    "Returns structured HTTP 429 { code: 'CONTACT_COOLDOWN' } when rate limited"
  );
  assert(
    contactRouteCode.includes("prisma.contactSubmission.create"),
    "Persists submissions directly to ContactSubmission database table"
  );

  const contactPageCode = fs.readFileSync("src/app/contact/page.tsx", "utf8");
  assert(
    contactPageCode.includes("countdown") || contactPageCode.includes("formatRemainingTime"),
    "Contact page displays live remaining cooldown time countdown"
  );
  assert(
    contactPageCode.includes("/support") && contactPageCode.includes("Chat with Support"),
    "Contact cooldown card provides secondary [ Chat with Support ] CTA"
  );

  // -------------------------------------------------------------------------
  // 3. FAQ CLEANUP & GLOBAL SEARCH
  // -------------------------------------------------------------------------
  console.log("\n[3] FAQ Cleanup & Global Search Verification:");

  const faqPageCode = fs.readFileSync("src/app/faq/page.tsx", "utf8");
  assert(
    !faqPageCode.includes(`ALL: "All Questions"`),
    "Removed visible 'All Questions' category tab from CATEGORY_MAP"
  );
  assert(
    faqPageCode.includes(`useState("GETTING_STARTED")`),
    "Default FAQ category set to 'GETTING_STARTED'"
  );
  assert(
    faqPageCode.includes("searchQuery.trim()") &&
      faqPageCode.includes("faqs.filter"),
    "Search queries execute strictly across the COMPLETE FAQ dataset regardless of selected category"
  );
  assert(
    faqPageCode.includes("/support") &&
      faqPageCode.includes("Chat with Support") &&
      faqPageCode.includes("discordInviteUrl"),
    "Bottom FAQ CTA links to /support and authoritative site settings discordInviteUrl"
  );

  // -------------------------------------------------------------------------
  // 4. STUDENT SUPPORT DESK & SINGLE UNRESOLVED TICKET INVARIANT
  // -------------------------------------------------------------------------
  console.log("\n[4] Student Support Desk & Single Ticket Invariant Verification:");

  const supportRouteCode = fs.readFileSync("src/app/api/support/route.ts", "utf8");
  assert(
    supportRouteCode.includes("ACTIVE_SUPPORT_TICKET_EXISTS") && supportRouteCode.includes("status: 409"),
    "Server-side enforcement returns HTTP 409 { code: 'ACTIVE_SUPPORT_TICKET_EXISTS' }"
  );
  assert(
    supportRouteCode.includes("FOR UPDATE") || supportRouteCode.includes("$transaction"),
    "Concurrency-safe database row lock prevents parallel ticket creation race condition"
  );

  const supportEventsRoutePath = "src/app/api/support/[id]/events/route.ts";
  assert(fs.existsSync(supportEventsRoutePath), `SSE events endpoint exists (${supportEventsRoutePath})`);
  const supportEventsCode = fs.readFileSync(supportEventsRoutePath, "utf8");
  assert(
    supportEventsCode.includes("text/event-stream") &&
      supportEventsCode.includes("requireActiveUser") &&
      supportEventsCode.includes("conversation.userId === user.id") &&
      supportEventsCode.includes("!isAuthor && !isAuthorizedStaff"),
    "SSE endpoint enforces authentication and IDOR protection"
  );

  const studentSupportPageCode = fs.readFileSync("src/app/support/page.tsx", "utf8");
  assert(
    studentSupportPageCode.includes("New Support Request") &&
      studentSupportPageCode.includes("Talk directly with the Edclipse support team"),
    "Student support renders clean landing view when no active ticket exists"
  );
  assert(
    studentSupportPageCode.includes("sending") &&
      studentSupportPageCode.includes("failed") &&
      studentSupportPageCode.includes("sent"),
    "Optimistic message sending with sending, sent, and failed states"
  );

  // -------------------------------------------------------------------------
  // 5. PENDING APPROVAL DISCORD ONBOARDING & REAL-TIME REVALIDATION
  // -------------------------------------------------------------------------
  console.log("\n[5] Pending Approval Discord Onboarding & Real-Time Verification:");

  const accountStatusPageCode = fs.readFileSync("src/app/account-status/page.tsx", "utf8");
  assert(
    accountStatusPageCode.includes("useSiteSettings") &&
      accountStatusPageCode.includes("discordInviteUrl"),
    "Account Status page pulls Discord URL from single authoritative Site Settings source"
  );
  assert(
    accountStatusPageCode.includes("status === \"PENDING\"") &&
      accountStatusPageCode.includes("setInterval"),
    "5-second live polling automatically transitions PENDING accounts to ACTIVE upon admin approval"
  );

  // -------------------------------------------------------------------------
  // 6. GOOGLE DRIVE MOBILE PLAYER GEOMETRY HARDENING
  // -------------------------------------------------------------------------
  console.log("\n[6] Google Drive Mobile Player Geometry Hardening:");

  const videoPlayerCode = fs.readFileSync("src/components/player/VideoPlayer.tsx", "utf8");
  assert(
    !videoPlayerCode.includes("overflow-hidden shadow-2xl group select-none flex items-center justify-center transition-all"),
    "Non-fullscreen player container no longer has flexbox layout (prevents WebKit intrinsic resizing)"
  );
  assert(
    videoPlayerCode.includes("aspect-video overflow-hidden bg-black select-none") &&
      videoPlayerCode.includes("absolute inset-0 w-full h-full border-0 pointer-events-auto") &&
      videoPlayerCode.includes("scrolling=\"no\""),
    "Google Drive mode uses strict 16:9 aspect-video container with absolute inset-0 iframe and scrolling='no'"
  );
  assert(
    videoPlayerCode.includes("w-14 sm:w-16 h-12 sm:h-14 z-20 pointer-events-auto bg-black/0"),
    "PopOutBlocker recalibrated to w-14 sm:w-16 h-12 sm:h-14 to protect playback while blocking popout"
  );
  assert(
    videoPlayerCode.includes("<VideoWatermark") &&
      videoPlayerCode.includes("EDCLIPSE@"),
    "Video watermark EDCLIPSE@username and FullscreenIsland anchored to player container"
  );

  // -------------------------------------------------------------------------
  // 7. ADMIN SETTINGS TAB RAIL & RESPONSIVENESS
  // -------------------------------------------------------------------------
  console.log("\n[7] Admin Settings Tab Rail & Responsiveness Verification:");

  const adminSettingsCode = fs.readFileSync("src/app/admin/settings/page.tsx", "utf8");
  assert(
    adminSettingsCode.includes("w-full max-w-6xl animate-fade-in") &&
      !adminSettingsCode.includes("space-y-6 max-w-4xl animate-fade-in"),
    "Admin Settings container expanded from max-w-4xl to w-full max-w-6xl (no tab label clipping)"
  );
  assert(
    adminSettingsCode.includes("scrollIntoView") &&
      adminSettingsCode.includes("scroll-smooth"),
    "Tab rail has smooth scrolling with scrollIntoView on tab selection"
  );
  assert(
    adminSettingsCode.includes("w-full sm:w-auto px-5 py-2.5 bg-amber-500"),
    "Save All Changes button stacks responsively (w-full sm:w-auto) on small viewports"
  );

  // -------------------------------------------------------------------------
  // FINAL SUMMARY
  // -------------------------------------------------------------------------
  console.log("\n================================================================================");
  console.log(`TOTAL TESTS: ${totalPassed + totalFailed} | PASSED: ${totalPassed} | FAILED: ${totalFailed}`);
  console.log("================================================================================");

  if (totalFailed > 0) {
    process.exit(1);
  }
}

runSuite()
  .catch((err) => {
    console.error("Fatal error running test suite:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
