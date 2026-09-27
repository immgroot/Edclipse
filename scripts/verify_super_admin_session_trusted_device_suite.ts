import { prisma } from "../src/lib/db";
import { isPlatformStaffRole, isSuperAdmin } from "../src/lib/types";
import {
  hashTrustedToken,
  generateTrustedToken,
  createTrustedDevice,
  verifyTrustedDevice,
  revokeTrustedDevice,
  revokeAllTrustedDevices,
  listUserTrustedDevices,
} from "../src/lib/trusted-device";
import {
  revokeServerSession,
  revokeAllOtherServerSessions,
} from "../src/lib/session";
import { checkCourseEntitlement } from "../src/lib/auth-server";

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
  console.log("================================================================");
  console.log("EDCLIPSE SUPER ADMIN ACCESS, SESSIONS & TRUSTED DEVICE TEST SUITE");
  console.log("================================================================\n");

  // --------------------------------------------------------------------------
  // TEST 1: Super Admin Live Database State & Invariant
  // --------------------------------------------------------------------------
  console.log("--- TEST 1: Super Admin Live Database State & Invariant ---");
  const superAdmins = await prisma.user.findMany({
    where: { role: "SUPER_ADMIN" },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      status: true,
      superAdminClaimedAt: true,
      sessionVersion: true,
      mfaEnabled: true,
    },
  });

  assert(superAdmins.length === 1, "Exactly ONE SUPER_ADMIN exists in PostgreSQL");
  const owner = superAdmins[0];
  assert(owner && owner.superAdminClaimedAt !== null, "Owner account has superAdminClaimedAt timestamp recorded");
  assert(owner && owner.mfaEnabled === true, "Owner account has MFA enabled");
  assert(owner && owner.status === "ACTIVE", "Owner account is in ACTIVE status");

  const rawIdx: any = await prisma.$queryRawUnsafe(
    `SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'User' AND indexname = 'unique_super_admin_idx'`
  );
  assert(rawIdx && rawIdx.length > 0, "Partial unique index 'unique_super_admin_idx' is active in PostgreSQL");

  // --------------------------------------------------------------------------
  // TEST 2: Platform Staff Role Checks & Route Permissions
  // --------------------------------------------------------------------------
  console.log("\n--- TEST 2: Platform Staff Role Checks & Route Permissions ---");
  assert(isPlatformStaffRole("SUPER_ADMIN"), "isPlatformStaffRole recognizes SUPER_ADMIN");
  assert(isPlatformStaffRole("PLATFORM_ADMIN"), "isPlatformStaffRole recognizes PLATFORM_ADMIN");
  assert(isPlatformStaffRole("BILLING_ADMIN"), "isPlatformStaffRole recognizes BILLING_ADMIN");
  assert(isPlatformStaffRole("SUPPORT_AGENT"), "isPlatformStaffRole recognizes SUPPORT_AGENT");
  assert(isPlatformStaffRole("ADMIN"), "isPlatformStaffRole recognizes legacy ADMIN");
  assert(!isPlatformStaffRole("STUDENT"), "isPlatformStaffRole rejects STUDENT");
  assert(isSuperAdmin("SUPER_ADMIN"), "isSuperAdmin strictly accepts SUPER_ADMIN only");
  assert(!isSuperAdmin("PLATFORM_ADMIN"), "isSuperAdmin rejects PLATFORM_ADMIN");

  // Check course entitlement universal bypass
  const courseEnt = await checkCourseEntitlement(owner.id, "dummy-course-id", "SUPER_ADMIN");
  assert(courseEnt.hasAccess === true, "SUPER_ADMIN enjoys universal content preview bypass");

  const platEnt = await checkCourseEntitlement(owner.id, "dummy-course-id", "PLATFORM_ADMIN");
  assert(platEnt.hasAccess === true, "PLATFORM_ADMIN enjoys universal content preview bypass");

  // --------------------------------------------------------------------------
  // TEST 3: Session Revocation Engine & Idempotency
  // --------------------------------------------------------------------------
  console.log("\n--- TEST 3: Session Revocation Engine & Idempotency ---");
  // Find or create test sessions
  const dummySession1 = await prisma.userSession.create({
    data: {
      userId: owner.id,
      sessionToken: "test_token_revoke_1_" + Date.now(),
      browserFamily: "Chrome",
      osFamily: "Windows",
      deviceCategory: "Desktop",
      countryName: "Testland",
      expiresAt: new Date(Date.now() + 86400000),
      lastSeenAt: new Date(),
    },
  });

  const dummySession2 = await prisma.userSession.create({
    data: {
      userId: owner.id,
      sessionToken: "test_token_revoke_2_" + Date.now(),
      browserFamily: "Firefox",
      osFamily: "Linux",
      deviceCategory: "Desktop",
      countryName: "Testland",
      expiresAt: new Date(Date.now() + 86400000),
      lastSeenAt: new Date(),
    },
  });

  // Revoke session 1
  const rev1 = await revokeServerSession(owner.id, dummySession1.id, "USER_REVOKED_REMOTE");
  assert(rev1 === true, "Single remote session successfully revoked");

  const check1 = await prisma.userSession.findUnique({ where: { id: dummySession1.id } });
  assert(check1?.revokedAt !== null, "Revoked session has revokedAt timestamp populated");
  assert(check1?.revokeReason === "USER_REVOKED_REMOTE", "Revoke reason recorded correctly");

  // Revoke already-revoked session 1 again (Idempotency)
  const revAgain = await revokeServerSession(owner.id, dummySession1.id, "USER_REVOKED_REMOTE");
  assert(revAgain === false, "Revoking an already revoked session returns false safely without error");

  // IDOR protection test: Attempt to revoke with a different userId
  const idorRevoke = await revokeServerSession("different_user_id_xyz", dummySession2.id);
  assert(idorRevoke === false, "IDOR check: Cannot revoke another user's session");

  // Revoke all other sessions preserving dummySession2
  const countRevoked = await revokeAllOtherServerSessions(owner.id, dummySession2.id);
  assert(typeof countRevoked === "number", "revokeAllOtherServerSessions executed successfully");

  const check2 = await prisma.userSession.findUnique({ where: { id: dummySession2.id } });
  assert(check2?.revokedAt === null, "Current session is strictly preserved by revokeAllOtherServerSessions");

  // Clean up dummy sessions
  await prisma.userSession.deleteMany({
    where: { id: { in: [dummySession1.id, dummySession2.id] } },
  });

  // --------------------------------------------------------------------------
  // TEST 4: Trusted Device 30-Day MFA Architecture
  // --------------------------------------------------------------------------
  console.log("\n--- TEST 4: Trusted Device 30-Day MFA Architecture ---");
  const rawToken = generateTrustedToken();
  assert(rawToken.length === 64, "Raw trusted token has 64-char hex 256-bit entropy");
  const hashed = hashTrustedToken(rawToken);
  assert(hashed.length === 64, "Hashed trusted token is a deterministic 64-char SHA-256 string");

  // Mock request for createTrustedDevice
  const mockReq = new Request("http://localhost:3000/api/auth/login", {
    headers: {
      "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      "x-forwarded-for": "127.0.0.1",
    },
  });

  const td = await createTrustedDevice(owner.id, mockReq, "Test Chrome on Windows");
  assert(Boolean(td.id), "TrustedDevice record created with ID");
  assert(Boolean(td.rawToken), "Raw token returned to caller for cookie issuance");
  assert(td.expiresAt > new Date(Date.now() + 29 * 86400000), "Expiration is ~30 days in future");

  // Verify valid trusted device
  const verify1 = await verifyTrustedDevice(owner.id, td.rawToken);
  assert(verify1.isValid === true, "verifyTrustedDevice succeeds for valid token and matching user");

  // Verify tampered token fails
  const verifyTampered = await verifyTrustedDevice(owner.id, td.rawToken.slice(0, -4) + "abcd");
  assert(verifyTampered.isValid === false, "verifyTrustedDevice rejects tampered token");

  // Verify another user cannot use this token (IDOR guard)
  const verifyOtherUser = await verifyTrustedDevice("different_user_abc", td.rawToken);
  assert(verifyOtherUser.isValid === false, "verifyTrustedDevice strictly rejects token for different userId");

  // Listing trusted devices
  const userDevices = await listUserTrustedDevices(owner.id, td.rawToken);
  assert(userDevices.length >= 1, "listUserTrustedDevices lists registered devices");
  const currentDev = userDevices.find((d) => d.id === td.id);
  assert(currentDev?.isCurrent === true, "Current browser trusted device is flagged isCurrent: true");

  // Revoke single trusted device
  const revokedSingle = await revokeTrustedDevice(owner.id, td.id, "USER_REMOVED");
  assert(revokedSingle === true, "revokeTrustedDevice succeeds for user device");

  const verifyAfterRevoke = await verifyTrustedDevice(owner.id, td.rawToken);
  assert(verifyAfterRevoke.isValid === false, "verifyTrustedDevice rejects revoked device token");

  // Create two devices and test revokeAllTrustedDevices
  const tdA = await createTrustedDevice(owner.id, mockReq, "Device A");
  const tdB = await createTrustedDevice(owner.id, mockReq, "Device B");

  const revokedAllCount = await revokeAllTrustedDevices(owner.id, "USER_REMOVED_ALL");
  assert(revokedAllCount >= 2, "revokeAllTrustedDevices revokes all active trusted devices for user");

  const verifyA = await verifyTrustedDevice(owner.id, tdA.rawToken);
  const verifyB = await verifyTrustedDevice(owner.id, tdB.rawToken);
  assert(verifyA.isValid === false && verifyB.isValid === false, "Both trusted devices are invalid after revokeAll");

  // Clean up test devices
  await prisma.trustedDevice.deleteMany({
    where: { id: { in: [td.id, tdA.id, tdB.id] } },
  });

  // --------------------------------------------------------------------------
  // TEST 5: Database & Lecture Data Preservation
  // --------------------------------------------------------------------------
  console.log("\n--- TEST 5: Database & Lecture Data Preservation ---");
  const lectureCount = await prisma.lecture.count();
  assert(lectureCount === 143, `All 143 lectures remain 100% intact (142 Google + 1 Bunny, current: ${lectureCount})`);

  const publishedLectures = await prisma.lecture.count({ where: { status: "PUBLISHED" } });
  assert(publishedLectures === 143, `All 143 lectures remain PUBLISHED (current: ${publishedLectures})`);

  const userCount = await prisma.user.count();
  assert(userCount === 3, `All 3 user accounts remain intact (current: ${userCount})`);

  console.log("\n================================================================");
  console.log(`SUITE RESULTS: ${totalPassed} PASSED | ${totalFailed} FAILED`);
  console.log("================================================================\n");

  if (totalFailed > 0) {
    process.exit(1);
  }
}

runSuite()
  .catch((err) => {
    console.error("Fatal suite error:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
