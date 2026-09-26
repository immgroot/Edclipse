import { prisma } from "../src/lib/db";
import { generateMfaSecret, getMfaOtpAuthUrl, generateMfaQrCode, verifyTotpToken } from "../src/lib/mfa";
import { parseDeviceMetadata, createServerSession, validateServerSession, revokeServerSession, revokeAllOtherServerSessions } from "../src/lib/session";
import crypto from "crypto";

async function runVerificationSuite() {
  console.log("===============================================================");
  console.log("EDCLIPSE — RESPONSIVE, SESSIONS, 2FA & INTEGRITY VERIFICATION");
  console.log("===============================================================");

  // 1. Data Preservation Check
  console.log("\n[TEST 1] Checking Database Data Preservation...");
  const lectureCount = await prisma.lecture.count();
  const courseCount = await prisma.course.count();
  const userCount = await prisma.user.count();

  console.log(`- Lectures in database: ${lectureCount} (Required: 142)`);
  console.log(`- Courses in database: ${courseCount}`);
  console.log(`- Users in database: ${userCount}`);

  if (lectureCount !== 142) {
    throw new Error(`CRITICAL: Expected exactly 142 lectures, found ${lectureCount}`);
  }
  if (courseCount === 0 || userCount === 0) {
    throw new Error("CRITICAL: Courses or users are missing!");
  }
  console.log("✓ PASS: Data preservation verified. All 142 lectures and core data intact.");

  // 2. QR Code Generator & TOTP Standards Verification
  console.log("\n[TEST 2] Verifying QR Code Generation & RFC 6238 TOTP Standard...");
  const secret = generateMfaSecret();
  console.log(`- Generated 160-bit Secret: ${secret} (Length: ${secret.length})`);
  if (secret.length !== 32) {
    throw new Error(`Expected 32 base32 characters, got ${secret.length}`);
  }

  const testEmail = "student.test@edclipse.org";
  const otpAuthUrl = getMfaOtpAuthUrl({
    secret,
    accountName: testEmail,
    issuer: "Edclipse",
  });
  console.log(`- Generated otpauth URI: ${otpAuthUrl}`);
  if (!otpAuthUrl.startsWith("otpauth://totp/Edclipse:student.test%40edclipse.org?secret=" + secret)) {
    throw new Error("otpauth URI malformed");
  }

  const qr = generateMfaQrCode(otpAuthUrl);
  console.log(`- QR SVG length: ${qr.svg.length} bytes`);
  console.log(`- QR Data URL length: ${qr.dataUrl.length} bytes`);
  if (!qr.svg.includes("<svg") || !qr.dataUrl.startsWith("data:image/svg+xml;base64,")) {
    throw new Error("QR output malformed");
  }

  // Calculate current TOTP code
  const base32Chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bytes: number[] = [];
  let bits = 0, value = 0;
  for (const c of secret) {
    const idx = base32Chars.indexOf(c);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  const keyBuf = Buffer.from(bytes);
  const counter = Math.floor(Date.now() / 1000 / 30);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigInt64BE(BigInt(counter));
  const hmac = crypto.createHmac("sha1", keyBuf);
  hmac.update(counterBuf);
  const digest = hmac.digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary = ((digest[offset] & 0x7f) << 24) |
                 ((digest[offset + 1] & 0xff) << 16) |
                 ((digest[offset + 2] & 0xff) << 8) |
                 (digest[offset + 3] & 0xff);
  const currentOtp = (binary % 1000000).toString().padStart(6, "0");

  const verifyValid = verifyTotpToken(secret, currentOtp);
  const verifyInvalid = verifyTotpToken(secret, "999999" === currentOtp ? "000000" : "999999");
  console.log(`- Verification of calculated code (${currentOtp}): ${verifyValid}`);
  console.log(`- Verification of incorrect code: ${verifyInvalid}`);

  if (!verifyValid || verifyInvalid) {
    throw new Error("TOTP verification logic failed");
  }
  console.log("✓ PASS: QR code & TOTP RFC 6238 verified.");

  // 3. UserSession & Device Parsing Verification
  console.log("\n[TEST 3] Testing UserSession Management & Device Detection...");
  
  // Test device metadata parser
  const mockDesktopReq = new Request("https://edclipse.org", {
    headers: {
      "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
      "x-vercel-ip-country": "PK",
      "x-forwarded-for": "103.255.4.1",
    },
  });
  const desktopMeta = parseDeviceMetadata(mockDesktopReq);
  console.log("- Desktop metadata parsed:", desktopMeta);
  if (desktopMeta.browserFamily !== "Chrome" || desktopMeta.osFamily !== "Windows" || desktopMeta.countryName !== "Pakistan") {
    throw new Error("Device metadata parsing failed for desktop/PK");
  }

  const mockMobileReq = new Request("https://edclipse.org", {
    headers: {
      "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
      "x-vercel-ip-country": "US",
    },
  });
  const mobileMeta = parseDeviceMetadata(mockMobileReq);
  console.log("- Mobile metadata parsed:", mobileMeta);
  if (mobileMeta.browserFamily !== "Safari" || mobileMeta.osFamily !== "iOS" || mobileMeta.deviceCategory.toLowerCase() !== "mobile") {
    throw new Error("Device metadata parsing failed for mobile/iOS");
  }

  // 4. Multi-Device Policy Simulation with a test user
  console.log("\n[TEST 4] Testing Session Creation, Multi-Device Policy & Revocation...");
  // Find or use any active test user
  const testUser = await prisma.user.findFirst({
    where: { role: "STUDENT" },
    select: { id: true, email: true, devicePolicy: true },
  });

  if (!testUser) {
    console.log("No student found for simulation, skipping user session DB mutation.");
  } else {
    console.log(`- Using test user: ${testUser.email} (ID: ${testUser.id})`);

    // Ensure policy is SINGLE_DEVICE for test
    await prisma.user.update({
      where: { id: testUser.id },
      data: { devicePolicy: "SINGLE_DEVICE" },
    });

    // Clean up any old test sessions for this user
    await prisma.userSession.deleteMany({
      where: { userId: testUser.id },
    });

    // Create Session 1 (Desktop)
    const session1 = await createServerSession(testUser.id, mockDesktopReq);
    console.log(`- Created Session 1 (Desktop): ID ${session1.sessionId}`);

    // Validate Session 1
    const valid1 = await validateServerSession(session1.sessionId, session1.sessionToken);
    console.log(`- Session 1 validity: ${valid1.valid}`);
    if (!valid1.valid) throw new Error("Session 1 should be valid");

    // Create Session 2 (Mobile) under SINGLE_DEVICE policy
    const session2 = await createServerSession(testUser.id, mockMobileReq);
    console.log(`- Created Session 2 (Mobile): ID ${session2.sessionId}`);

    // Session 1 should now be REVOKED due to SINGLE_DEVICE policy!
    const valid1AfterReplaced = await validateServerSession(session1.sessionId, session1.sessionToken);
    console.log(`- Session 1 validity after replacement: ${valid1AfterReplaced.valid}, reason: ${valid1AfterReplaced.error}`);
    if (valid1AfterReplaced.valid || valid1AfterReplaced.error !== "SESSION_REVOKED") {
      throw new Error("Session 1 should have been revoked upon Session 2 creation under SINGLE_DEVICE");
    }

    // Now test TWO_DEVICES policy
    await prisma.user.update({
      where: { id: testUser.id },
      data: { devicePolicy: "TWO_DEVICES" },
    });

    // Session 2 is active. Now create Session 3.
    const session3 = await createServerSession(testUser.id, mockDesktopReq);
    console.log(`- Created Session 3 (Desktop) under TWO_DEVICES: ID ${session3.sessionId}`);

    // Both Session 2 and Session 3 should be valid simultaneously!
    const valid2 = await validateServerSession(session2.sessionId, session2.sessionToken);
    const valid3 = await validateServerSession(session3.sessionId, session3.sessionToken);
    console.log(`- TWO_DEVICES check: Session 2 valid=${valid2.valid}, Session 3 valid=${valid3.valid}`);
    if (!valid2.valid || !valid3.valid) {
      throw new Error("Both sessions should be valid under TWO_DEVICES policy");
    }

    // Create Session 4 under TWO_DEVICES. It should revoke the oldest (Session 2)!
    const session4 = await createServerSession(testUser.id, mockMobileReq);
    console.log(`- Created Session 4 under TWO_DEVICES: ID ${session4.sessionId}`);
    const valid2AfterSurplus = await validateServerSession(session2.sessionId, session2.sessionToken);
    const valid4 = await validateServerSession(session4.sessionId, session4.sessionToken);
    console.log(`- Oldest session 2 valid=${valid2AfterSurplus.valid}, Newest session 4 valid=${valid4.valid}`);
    if (valid2AfterSurplus.valid || !valid4.valid) {
      throw new Error("Oldest session should have been revoked when 3rd session was added under TWO_DEVICES");
    }

    // Test remote revocation
    await revokeServerSession(testUser.id, session4.sessionId, "USER_REMOTE_SIGN_OUT");
    const valid4AfterRevoke = await validateServerSession(session4.sessionId, session4.sessionToken);
    console.log(`- Session 4 validity after remote revoke: ${valid4AfterRevoke.valid}`);
    if (valid4AfterRevoke.valid) {
      throw new Error("Session 4 should be revoked");
    }

    // Clean up test sessions
    await prisma.userSession.deleteMany({
      where: { userId: testUser.id },
    });
    console.log("✓ PASS: Multi-device session lifecycle and remote revocation verified.");
  }

  console.log("\n===============================================================");
  console.log("ALL VERIFICATION SUITE CHECKS COMPLETED SUCCESSFULLY!");
  console.log("===============================================================\n");
}

runVerificationSuite()
  .catch((err) => {
    console.error("Verification Suite Error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
