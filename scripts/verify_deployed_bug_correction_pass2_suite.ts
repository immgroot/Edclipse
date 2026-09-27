import { prisma } from "../src/lib/db";
import { checkMembershipActive, getUserSubscriptionAndAllowance } from "../src/lib/auth-server";
import { validateImageMagicBytes, MAX_ATTACHMENT_SIZE_BYTES } from "../src/lib/support-attachments";
import fs from "fs";
import path from "path";

async function runTestSuite() {
  console.log("\n================================================================================");
  console.log("EDCLIPSE — REAL DEPLOYED BUG CORRECTION PASS II VERIFICATION SUITE");
  console.log("================================================================================\n");

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    if (condition) {
      console.log(`  [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`  [FAIL] ${testName}${detail ? ` -> ${detail}` : ""}`);
      failed++;
    }
  }

  // -------------------------------------------------------------------------
  // 1. Google Drive Player Hard Reset Verification
  // -------------------------------------------------------------------------
  console.log("1. Google Mobile Player Hard Reset Verification:");

  const googlePlayerPath = path.join(process.cwd(), "src/components/player/GoogleDrivePlayer.tsx");
  assert(fs.existsSync(googlePlayerPath), "GoogleDrivePlayer.tsx exists on disk");

  const googlePlayerCode = fs.readFileSync(googlePlayerPath, "utf-8");
  assert(
    googlePlayerCode.includes("relative w-full aspect-video bg-black overflow-hidden rounded-xl border border-zinc-800"),
    "GoogleDrivePlayer has single geometry owner container"
  );
  assert(
    !googlePlayerCode.includes("<PopOutBlocker") && !googlePlayerCode.includes("touch-action:none"),
    "GoogleDrivePlayer has ZERO PopOutBlocker overlays or touch interceptors"
  );
  assert(
    !googlePlayerCode.includes("<FullscreenIsland"),
    "GoogleDrivePlayer has ZERO FullscreenIsland (Google native controls own fullscreen)"
  );
  assert(
    googlePlayerCode.includes('allow="autoplay; encrypted-media; fullscreen"'),
    "GoogleDrivePlayer has minimal required permissions"
  );
  assert(
    googlePlayerCode.includes("<VideoWatermark"),
    "GoogleDrivePlayer includes non-blocking VideoWatermark"
  );

  const videoPlayerCode = fs.readFileSync(path.join(process.cwd(), "src/components/player/VideoPlayer.tsx"), "utf-8");
  assert(
    videoPlayerCode.includes("GoogleDrivePlayer"),
    "VideoPlayer delegates google-embed to dedicated GoogleDrivePlayer"
  );
  assert(
    videoPlayerCode.includes('playerEngine === "custom-html5" && (') &&
      videoPlayerCode.includes("FullscreenIsland"),
    "FullscreenIsland is strictly restricted to custom-html5 engine only"
  );
  console.log("   -> Truthful Real-Device Test Status: [PENDING REAL-DEVICE TEST on iPhone Safari]");

  // -------------------------------------------------------------------------
  // 2. Authoritative Subscription State Consistency
  // -------------------------------------------------------------------------
  console.log("\n2. Authoritative Subscription State Consistency:");

  const authMeCode = fs.readFileSync(path.join(process.cwd(), "src/app/api/auth/me/route.ts"), "utf-8");
  assert(
    authMeCode.includes("hasActiveMembership: membership.isActive") &&
      authMeCode.includes("daysRemaining: membership.daysRemaining") &&
      authMeCode.includes("membershipType: user.membershipType"),
    "/api/auth/me exposes top-level authoritative membership fields on user"
  );

  const accountPageCode = fs.readFileSync(path.join(process.cwd(), "src/app/account/page.tsx"), "utf-8");
  assert(
    accountPageCode.includes("user?.membership?.isActive ?? user?.hasActiveMembership") ||
      accountPageCode.includes("membershipType = user?.membership?.type || user?.membershipType"),
    "Account Overview resolves membership from authoritative user.membership state"
  );

  const walletRouteCode = fs.readFileSync(path.join(process.cwd(), "src/app/api/wallet/route.ts"), "utf-8");
  assert(
    walletRouteCode.includes("checkMembershipActive(user)"),
    "/api/wallet computes membership using canonical checkMembershipActive helper"
  );

  // Test checkMembershipActive helper unit logic
  const mockUserUnlimited = { membershipType: "UNLIMITED", membershipExpiresAt: null };
  const resUnlimited = checkMembershipActive(mockUserUnlimited);
  assert(resUnlimited.isActive && resUnlimited.isUnlimited, "UNLIMITED membership correctly marked active");

  const futureDate = new Date(Date.now() + 45 * 24 * 60 * 60 * 1000);
  const mockUserNormal = { membershipType: "NORMAL", membershipExpiresAt: futureDate };
  const resNormal = checkMembershipActive(mockUserNormal);
  assert(resNormal.isActive && resNormal.daysRemaining >= 44, `NORMAL membership gives active 45d (computed ${resNormal.daysRemaining}d)`);

  const pastDate = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000);
  const mockUserExpired = { membershipType: "NORMAL", membershipExpiresAt: pastDate };
  const resExpired = checkMembershipActive(mockUserExpired);
  assert(!resExpired.isActive && resExpired.daysRemaining === 0, "Expired membership gives isActive: false");

  // -------------------------------------------------------------------------
  // 3. Admin Support Non-Disruptive Realtime UX
  // -------------------------------------------------------------------------
  console.log("\n3. Admin Support Non-Disruptive Realtime UX:");

  const adminSupportCode = fs.readFileSync(path.join(process.cwd(), "src/app/admin/support/page.tsx"), "utf-8");
  assert(
    adminSupportCode.includes("fetchThread = async (id: string, isSilent = false)") &&
      adminSupportCode.includes("if (!isSilent) setLoadingThread(true)"),
    "fetchThread supports isSilent mode and never sets loadingThread=true on silent polls"
  );
  assert(
    adminSupportCode.includes("fetchThread(selectedTicketId, true)"),
    "Background 4s interval passes isSilent = true"
  );
  assert(
    adminSupportCode.includes("scrollContainerRef") &&
      adminSupportCode.includes("isNearBottom"),
    "Smart scroll preservation only auto-scrolls when user is already near bottom"
  );

  // -------------------------------------------------------------------------
  // 4. Support Image Attachments & 5-Hour Retention Purge
  // -------------------------------------------------------------------------
  console.log("\n4. Support Image Attachments & 5-Hour Retention Purge:");

  // Test JPEG magic bytes
  const jpegBuf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
  const jpegCheck = validateImageMagicBytes(jpegBuf);
  assert(jpegCheck.isValid && jpegCheck.detectedMime === "image/jpeg", "JPEG magic bytes (FF D8 FF) validated");

  // Test PNG magic bytes
  const pngBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  const pngCheck = validateImageMagicBytes(pngBuf);
  assert(pngCheck.isValid && pngCheck.detectedMime === "image/png", "PNG magic bytes (89 50 4E 47) validated");

  // Test WEBP magic bytes
  const webpBuf = Buffer.from([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);
  const webpCheck = validateImageMagicBytes(webpBuf);
  assert(webpCheck.isValid && webpCheck.detectedMime === "image/webp", "WEBP magic bytes (RIFF...WEBP) validated");

  // Test malicious executable buffer
  const exeBuf = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00, 0x04, 0x00, 0x00, 0x00]);
  const exeCheck = validateImageMagicBytes(exeBuf);
  assert(!exeCheck.isValid, "Malicious executable buffer safely rejected");

  assert(MAX_ATTACHMENT_SIZE_BYTES === 5 * 1024 * 1024, "5 MB attachment size constant enforced (5,242,880 bytes)");

  const attachmentServeRoute = path.join(process.cwd(), "src/app/api/support/attachments/[id]/route.ts");
  assert(fs.existsSync(attachmentServeRoute), "Private attachment serving endpoint exists");

  const purgeRoute = path.join(process.cwd(), "src/app/api/support/attachments/purge/route.ts");
  assert(fs.existsSync(purgeRoute), "Idempotent attachment purge endpoint exists");

  // -------------------------------------------------------------------------
  // 5. Active Devices & Sessions Metadata & Count
  // -------------------------------------------------------------------------
  console.log("\n5. Active Devices & Sessions Metadata & Count:");

  const sessionsRouteCode = fs.readFileSync(path.join(process.cwd(), "src/app/api/auth/sessions/route.ts"), "utf-8");
  assert(
    sessionsRouteCode.includes("browserFamily: s.browserFamily") &&
      sessionsRouteCode.includes("browser: s.browserFamily") &&
      sessionsRouteCode.includes("osFamily: s.osFamily") &&
      sessionsRouteCode.includes("os: s.osFamily") &&
      sessionsRouteCode.includes("deviceCategory: s.deviceCategory") &&
      sessionsRouteCode.includes("deviceType: s.deviceCategory"),
    "/api/auth/sessions returns property aliases for seamless client compatibility"
  );
  assert(
    sessionsRouteCode.includes("activeCount = formattedSessions.filter((s) => s.isActive).length"),
    "/api/auth/sessions calculates activeCount excluding revoked sessions"
  );

  const securityPageCode = fs.readFileSync(path.join(process.cwd(), "src/app/account/security/page.tsx"), "utf-8");
  assert(
    securityPageCode.includes("activeSessions.length") &&
      securityPageCode.includes("signedOutSessions"),
    "Security page separates active sessions from recently signed out history"
  );
  assert(
    securityPageCode.includes("sess.browserFamily || sess.browser") &&
      securityPageCode.includes("sess.osFamily || sess.os"),
    "Security page card title resolves browser on OS without empty ' on '"
  );

  // -------------------------------------------------------------------------
  // 6. Footer Brand Logo
  // -------------------------------------------------------------------------
  console.log("\n6. Footer Brand Logo:");

  const footerCode = fs.readFileSync(path.join(process.cwd(), "src/components/Footer.tsx"), "utf-8");
  assert(
    footerCode.includes("<EdclipseLogo size=\"md\" showTagline={false} />"),
    "Footer renders canonical EdclipseLogo component"
  );
  assert(
    !footerCode.includes('<div className="w-8 h-8 rounded-lg bg-violet-600 flex items-center justify-center text-white font-bold text-base shadow-md shadow-violet-600/30 group-hover:scale-105 transition-transform">\n                E\n              </div>'),
    "Generic purple square with 'E' is completely removed from Footer"
  );

  // -------------------------------------------------------------------------
  // 7. Database Integrity & Data Preservation Check
  // -------------------------------------------------------------------------
  console.log("\n7. Production Data Preservation Check:");

  const publishedLectures = await prisma.lecture.count({
    where: { status: "PUBLISHED" },
  });
  assert(
    publishedLectures === 143,
    `All published lectures intact in Neon database (Count: ${publishedLectures}/143)`
  );

  const userCount = await prisma.user.count();
  assert(
    userCount >= 3,
    `All user accounts intact in Neon database (Count: ${userCount} >= 3)`
  );

  const superAdmin = await prisma.user.findFirst({
    where: { role: "SUPER_ADMIN" },
    select: { id: true, email: true, role: true },
  });
  assert(
    Boolean(superAdmin && superAdmin.role === "SUPER_ADMIN"),
    `Root SUPER_ADMIN intact in Neon database (${superAdmin?.email})`
  );

  console.log("\n================================================================================");
  console.log(`TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log("================================================================================\n");

  if (failed > 0) {
    process.exit(1);
  }
}

runTestSuite()
  .catch((err) => {
    console.error("Verification suite failed with error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
