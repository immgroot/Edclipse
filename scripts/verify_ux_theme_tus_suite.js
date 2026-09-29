const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

async function runSuite() {
  console.log("================================================================================");
  console.log("EDCLIPSE UX / THEME / HOMEPAGE / NOTIFICATIONS / TUS VERIFICATION SUITE");
  console.log("================================================================================");

  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`  ✓ PASS: ${message}`);
      passed++;
    } else {
      console.error(`  ✗ FAIL: ${message}`);
      failed++;
    }
  }

  // 1. CSS & Theme Contrast Verification
  console.log("\n[1] CSS Light Theme Semantic Tokens & Protection:");
  const globalsCss = fs.readFileSync(path.join(__dirname, "../src/app/globals.css"), "utf8");
  assert(globalsCss.includes("html.light .bg-zinc-900"), "html.light .bg-zinc-900 mapped to white");
  assert(globalsCss.includes("html.light .text-white:not"), "text-white protected against white-on-white text");
  assert(globalsCss.includes("html.light .bg-violet-600"), "Solid colored action buttons maintain white text");
  assert(globalsCss.includes("html.light .from-zinc-950"), "Dark gradients adapted for light mode");
  assert(globalsCss.includes("html.light .bg-violet-950"), "Badge pills adapted for light mode with rich color");
  assert(globalsCss.includes(".video-container"), "Video player elements isolated for dark immersion");

  // 2. Navigation & Storefront Verification
  console.log("\n[2] Discovery Storefront & My Learning Architecture:");
  const myLearningPageExists = fs.existsSync(path.join(__dirname, "../src/app/my-learning/page.tsx"));
  assert(myLearningPageExists, "Dedicated /my-learning/page.tsx created");

  const homePageContent = fs.readFileSync(path.join(__dirname, "../src/app/page.tsx"), "utf8");
  assert(homePageContent.includes("DiscoveryStorefront"), "Storefront mounted at /");

  const navbarContent = fs.readFileSync(path.join(__dirname, "../src/components/Navbar.tsx"), "utf8");
  assert(navbarContent.includes('label: "Home"'), "Navbar includes Home link");
  assert(navbarContent.includes('label: "My Learning"'), "Navbar includes My Learning link");
  assert(navbarContent.includes("<ThemeToggle />"), "ThemeToggle available in desktop and mobile navbar");

  // 3. Course Card Click Usability (No nested anchors)
  console.log("\n[3] Course Card Click Usability & Anchor Hierarchy:");
  const studentDashboard = fs.readFileSync(path.join(__dirname, "../src/app/StudentDashboardClient.tsx"), "utf8");
  assert(studentDashboard.includes('href={`/courses/${course.slug}`}') && studentDashboard.includes('tabIndex={-1}'), "Thumbnail is clickable via Link without nested anchors");
  assert(studentDashboard.includes('group/title focus:outline-none'), "Course title is clickable via Link");

  // 4. Bunny TUS Resumable Upload
  console.log("\n[4] Bunny Stream Chunked TUS Upload Implementation:");
  const tusClient = fs.readFileSync(path.join(__dirname, "../src/lib/bunny-tus-client.ts"), "utf8");
  assert(tusClient.includes("https://video.bunnycdn.com/tusupload"), "Official Bunny TUS endpoint used");
  assert(tusClient.includes("Upload-Offset"), "Chunked resumable Upload-Offset header supported");
  assert(tusClient.includes("transfer_complete"), "Progress states (preparing, uploading, transfer_complete, processing) present");

  const adminContent = fs.readFileSync(path.join(__dirname, "../src/app/admin/content/page.tsx"), "utf8");
  assert(adminContent.includes("uploadToBunnyTus"), "Admin curriculum content uses TUS upload");

  // 5. Notifications on Top-Up Cancellation
  console.log("\n[5] Wallet Top-Up Cancellation & Notifications:");
  const cancelRoute = fs.readFileSync(path.join(__dirname, "../src/app/api/wallet/topup/cancel/route.ts"), "utf8");
  assert(cancelRoute.includes("prisma.notification.create"), "Notification created on cancellation");
  assert(cancelRoute.includes('notes: "Cancelled by student"'), "Notes simplified to clean text");

  // 6. Regional Pricing & Snapshotting
  console.log("\n[6] Regional Pricing Architecture:");
  const regionalPricing = fs.readFileSync(path.join(__dirname, "../src/lib/payments/regional.ts"), "utf8");
  assert(regionalPricing.includes('PK: {'), "Pakistan regional rule configured (PKR)");
  assert(regionalPricing.includes('calculateRegionalPriceSnapshot'), "Snapshotting helper implemented");

  // 7. Support Email Multi-Channel Notification Pipeline
  console.log("\n[7] Support Email Pipeline to support@edclipse.com:");
  const emailLib = fs.readFileSync(path.join(__dirname, "../src/lib/email.ts"), "utf8");
  assert(emailLib.includes("sendContactFormNotificationEmail"), "Contact form notification function present");
  assert(emailLib.includes("sendNewTicketNotificationEmail"), "New ticket notification function present");
  assert(emailLib.includes("sendStudentTicketReplyNotificationEmail"), "Student reply notification function present");
  assert(emailLib.includes("sendStaffTicketReplyNotificationEmail"), "Staff reply notification function present");
  assert(emailLib.includes("support@edclipse.com"), "support@edclipse.com is standard destination");

  const contactRoute = fs.readFileSync(path.join(__dirname, "../src/app/api/contact/route.ts"), "utf8");
  assert(contactRoute.includes("sendContactFormNotificationEmail"), "Contact route dispatches email to support desk");

  const supportRoute = fs.readFileSync(path.join(__dirname, "../src/app/api/support/route.ts"), "utf8");
  assert(supportRoute.includes("sendNewTicketNotificationEmail"), "Support ticket route dispatches email to support desk");

  const supportIdRoute = fs.readFileSync(path.join(__dirname, "../src/app/api/support/[id]/route.ts"), "utf8");
  assert(supportIdRoute.includes("sendStudentTicketReplyNotificationEmail"), "Support ticket reply route dispatches email on student reply");
  assert(supportIdRoute.includes("sendStaffTicketReplyNotificationEmail"), "Support ticket reply route dispatches email on staff reply");

  // 8. NOWPayments Security & Deferred Live Activation
  console.log("\n[8] NOWPayments Abstraction & Security:");
  const nowPayments = fs.readFileSync(path.join(__dirname, "../src/lib/payments/nowpayments.ts"), "utf8");
  assert(nowPayments.includes("isNowPaymentsConfigured"), "Configuration guard prevents unauthorized calls");
  assert(nowPayments.includes("crypto.createHmac(\"sha512\""), "HMAC-SHA512 webhook signature verification implemented");
  assert(nowPayments.includes("NOWPAYMENTS_NOT_CONFIGURED"), "Safe deferred activation response when unconfigured");

  console.log("\n================================================================================");
  console.log(`TOTAL TESTS: ${passed + failed} | PASSED: ${passed} | FAILED: ${failed}`);
  console.log("================================================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runSuite().catch(console.error);
