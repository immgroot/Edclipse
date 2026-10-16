/**
 * ============================================================================
 * EDCLIPSE 7.0 — DESKTOP AUTHENTICATION SECURITY & RELIABILITY DEEP REVIEW SUITE
 * ============================================================================
 *
 * Comprehensive automated security verification covering:
 * 1. Loopback Redirect URI Validation & Tamper Protection
 * 2. RFC 7636 PKCE S256 Cryptographic Verification
 * 3. Single-Use Authorization Code & Replay Defense
 * 4. Authorization Code TTL & Expiration Enforcement
 * 5. Refresh Token Rotation & Single-Use Invalidation
 * 6. Scoped Device Revocation (Multi-Device Isolation)
 * 7. Simultaneous Website & Desktop Sessions (Zero Cross-Contamination)
 * 8. Multi-Worker & Persistent Store Resilience Simulation
 * 9. Staff RBAC & Fail-Closed Eligibility Boundaries
 */

import Module from "module";
import crypto from "crypto";
import { SignJWT, jwtVerify } from "jose";

// Hermetic test environment variables
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "edclipse_staging_development_session_secret_32_chars_long_minimum";

// Mock User Database
interface MockUser {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  staffStatus?: string;
  superAdminClaimedAt?: Date | null;
  staffBranchId?: string | null;
  staffRoleId?: string | null;
  sessionVersion: number;
}

const mockUsers: MockUser[] = [
  {
    id: "usr_founder_sec",
    name: "Alexander Vance",
    email: "founder@edclipse.com",
    role: "FOUNDER",
    status: "ACTIVE",
    staffStatus: "ACTIVE",
    superAdminClaimedAt: new Date(),
    sessionVersion: 1,
  },
  {
    id: "usr_instructor_sec",
    name: "Marcus Sterling",
    email: "marcus@edclipse.com",
    role: "ADMINISTRATOR",
    staffRoleId: "role_instructor_1",
    status: "ACTIVE",
    staffStatus: "ACTIVE",
    sessionVersion: 1,
  },
  {
    id: "usr_pure_instructor_sec",
    name: "External Instructor",
    email: "instructor_pure@edclipse.com",
    role: "INSTRUCTOR",
    status: "ACTIVE",
    staffStatus: "ACTIVE",
    sessionVersion: 1,
  },
  {
    id: "usr_student_sec",
    name: "Jane Student",
    email: "student@edclipse.com",
    role: "STUDENT",
    status: "ACTIVE",
    sessionVersion: 1,
  },
  {
    id: "usr_suspended_staff_sec",
    name: "Suspended Admin",
    email: "suspended@edclipse.com",
    role: "ADMINISTRATOR",
    staffRoleId: "role_admin_1",
    status: "SUSPENDED",
    staffStatus: "SUSPENDED",
    sessionVersion: 1,
  },
];

// Simulated PostgreSQL Tables
interface DbAuthCode {
  id: string;
  codeHash: string;
  codeChallenge: string;
  userId: string;
  clientDeviceId: string;
  deviceLabel: string;
  redirectUri: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

interface DbDevice {
  id: string;
  userId: string;
  clientDeviceId: string;
  deviceLabel: string;
  osVersion: string | null;
  appVersion: string | null;
  ipAddress: string | null;
  status: string;
  refreshTokenHash: string | null;
  refreshTokenExpiresAt: Date | null;
  lastSeenAt: Date;
  createdAt: Date;
  revokedAt: Date | null;
  revokedReason: string | null;
}

const dbAuthCodesTable = new Map<string, DbAuthCode>();
const dbDevicesTable = new Map<string, DbDevice>();

let simulatedDbOffline = false;

// Simulated Prisma Client with full DesktopAuthCode & DesktopDevice models
const mockPrisma = {
  user: {
    findUnique: async ({ where, select }: any) => {
      const u = mockUsers.find(
        (user) => (where.id && user.id === where.id) || (where.email && user.email === where.email)
      );
      if (!u) return null;
      if (select) {
        const res: any = {};
        for (const k of Object.keys(select)) {
          res[k] = (u as any)[k];
        }
        return res;
      }
      return u;
    },
    findFirst: async ({ where }: any) =>
      mockUsers.find((u) => u.id === where?.id || u.role === where?.role?.in?.[0]) || null,
  },
  desktopAuthCode: {
    create: async ({ data }: any) => {
      if (simulatedDbOffline) throw new Error("Database connection timeout");
      const record: DbAuthCode = {
        id: `db_ac_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        codeHash: data.codeHash,
        codeChallenge: data.codeChallenge,
        userId: data.userId,
        clientDeviceId: data.clientDeviceId,
        deviceLabel: data.deviceLabel,
        redirectUri: data.redirectUri,
        expiresAt: data.expiresAt,
        usedAt: null,
        createdAt: new Date(),
      };
      dbAuthCodesTable.set(data.codeHash, record);
      return record;
    },
    findUnique: async ({ where }: any) => {
      if (simulatedDbOffline) throw new Error("Database connection timeout");
      return dbAuthCodesTable.get(where.codeHash) || null;
    },
    delete: async ({ where }: any) => {
      if (simulatedDbOffline) throw new Error("Database connection timeout");
      for (const [k, v] of dbAuthCodesTable.entries()) {
        if (v.id === where.id || v.codeHash === where.codeHash) {
          dbAuthCodesTable.delete(k);
          return v;
        }
      }
      return null;
    },
    deleteMany: async ({ where }: any) => {
      if (simulatedDbOffline) throw new Error("Database connection timeout");
      let count = 0;
      const lt = where?.expiresAt?.lt;
      for (const [k, v] of dbAuthCodesTable.entries()) {
        if (lt && v.expiresAt < lt) {
          dbAuthCodesTable.delete(k);
          count++;
        }
      }
      return { count };
    },
  },
  desktopDevice: {
    findUnique: async ({ where }: any) => {
      if (simulatedDbOffline) throw new Error("Database connection timeout");
      if (where.userId_clientDeviceId) {
        const key = `${where.userId_clientDeviceId.userId}:${where.userId_clientDeviceId.clientDeviceId}`;
        return dbDevicesTable.get(key) || null;
      }
      if (where.id) {
        for (const dev of dbDevicesTable.values()) {
          if (dev.id === where.id) return dev;
        }
      }
      return null;
    },
    findFirst: async ({ where }: any) => {
      if (simulatedDbOffline) throw new Error("Database connection timeout");
      for (const dev of dbDevicesTable.values()) {
        let match = true;
        if (where.clientDeviceId && dev.clientDeviceId !== where.clientDeviceId) match = false;
        if (where.refreshTokenHash && dev.refreshTokenHash !== where.refreshTokenHash) match = false;
        if (where.userId && dev.userId !== where.userId) match = false;
        if (where.status && dev.status !== where.status) match = false;
        if (match) return dev;
      }
      return null;
    },
    upsert: async ({ where, update, create }: any) => {
      if (simulatedDbOffline) throw new Error("Database connection timeout");
      const key = `${where.userId_clientDeviceId.userId}:${where.userId_clientDeviceId.clientDeviceId}`;
      const existing = dbDevicesTable.get(key);
      if (existing) {
        Object.assign(existing, update);
        return existing;
      } else {
        const newDev: DbDevice = {
          id: `db_dev_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          userId: create.userId,
          clientDeviceId: create.clientDeviceId,
          deviceLabel: create.deviceLabel,
          osVersion: create.osVersion || null,
          appVersion: create.appVersion || null,
          ipAddress: create.ipAddress || null,
          status: create.status || "ACTIVE",
          refreshTokenHash: create.refreshTokenHash || null,
          refreshTokenExpiresAt: create.refreshTokenExpiresAt || null,
          lastSeenAt: create.lastSeenAt || new Date(),
          createdAt: new Date(),
          revokedAt: null,
          revokedReason: null,
        };
        dbDevicesTable.set(key, newDev);
        return newDev;
      }
    },
    update: async ({ where, data }: any) => {
      if (simulatedDbOffline) throw new Error("Database connection timeout");
      for (const dev of dbDevicesTable.values()) {
        if (dev.id === where.id) {
          Object.assign(dev, data);
          return dev;
        }
      }
      throw new Error(`Device not found: ${where.id}`);
    },
    updateMany: async ({ where, data }: any) => {
      if (simulatedDbOffline) throw new Error("Database connection timeout");
      let count = 0;
      for (const dev of dbDevicesTable.values()) {
        let match = false;
        if (dev.userId === where.userId) {
          if (where.OR) {
            for (const orCond of where.OR) {
              if (orCond.id && dev.id === orCond.id) match = true;
              if (orCond.clientDeviceId && dev.clientDeviceId === orCond.clientDeviceId) match = true;
            }
          } else {
            match = true;
          }
        }
        if (match) {
          Object.assign(dev, data);
          count++;
        }
      }
      return { count };
    },
  },
  rolePermission: { findMany: async () => [] },
  staffPermissionOverride: { findMany: async () => [] },
  temporaryPermissionGrant: { findMany: async () => [] },
  staffTeamMembership: { findMany: async () => [] },
  auditLog: { create: async ({ data }: any) => data },
};

// Intercept @/lib/db to return mockPrisma
const originalLoad = (Module as any)._load;
(Module as any)._load = function (request: string, parent: any, isMain: boolean) {
  if (request === "@/lib/db" || request.includes("/db") || request.endsWith("/db")) {
    return { prisma: mockPrisma };
  }
  return originalLoad.apply(this, [request, parent, isMain]);
};

// Import Desktop Auth functions
const {
  hashToken,
  generateRandomToken,
  deriveCodeChallenge,
  verifyPkce,
  isValidLoopbackRedirectUri,
  checkStaffEligibility,
  createDesktopAuthCode,
  exchangeDesktopAuthCode,
  refreshDesktopSession,
  revokeDesktopDevice,
  getDesktopDevice,
  cleanupExpiredDesktopAuth,
  signDesktopAccessToken,
  verifyDesktopAccessToken,
  requireDesktopStaff,
  isMemoryFallbackAllowed,
} = require("../src/lib/desktop-auth");

let passed = 0;
let failed = 0;

function assert(condition: boolean, message: string) {
  if (condition) {
    console.log(`  [PASS] ${message}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${message}`);
    failed++;
  }
}

async function runReviewTests() {
  console.log("================================================================================");
  console.log("EDCLIPSE 7.0 — DESKTOP AUTHENTICATION SECURITY & RELIABILITY DEEP REVIEW");
  console.log("================================================================================");

  // --------------------------------------------------------------------------
  // TEST GROUP 1: Loopback Redirect URI Validation & Tamper Protection
  // --------------------------------------------------------------------------
  console.log("\n--- TEST GROUP 1: Loopback Redirect URI Validation & Tamper Protection ---");

  assert(
    isValidLoopbackRedirectUri("http://127.0.0.1:48201/callback"),
    "Valid IPv4 loopback on port 48201 is accepted"
  );
  assert(
    isValidLoopbackRedirectUri("http://localhost:48201/callback"),
    "Valid localhost loopback on port 48201 is accepted"
  );
  assert(
    isValidLoopbackRedirectUri("http://127.0.0.1:3000/callback"),
    "Valid loopback on alternative port is accepted"
  );
  assert(
    isValidLoopbackRedirectUri("http://127.0.0.1:59123/callback"),
    "Dynamic ephemeral loopback port is accepted"
  );
  assert(
    !isValidLoopbackRedirectUri("https://evil.com/callback"),
    "External HTTPS domain is strictly rejected"
  );
  assert(
    !isValidLoopbackRedirectUri("http://attacker.com:48201/callback"),
    "External domain masquerading as loopback port is strictly rejected"
  );
  assert(
    !isValidLoopbackRedirectUri("http://127.0.0.1:48201/steal"),
    "Tampered path /steal instead of /callback is strictly rejected"
  );
  assert(
    !isValidLoopbackRedirectUri("http://127.0.0.1:48201/"),
    "Missing callback path is strictly rejected"
  );
  assert(
    !isValidLoopbackRedirectUri("http://127.0.0.1.evil.com:48201/callback"),
    "Subdomain spoofing (127.0.0.1.evil.com) is strictly rejected"
  );
  assert(
    !isValidLoopbackRedirectUri("http://192.168.1.100:48201/callback"),
    "LAN private IP address is strictly rejected"
  );
  assert(
    !isValidLoopbackRedirectUri("javascript:alert(1)"),
    "Javascript scheme is strictly rejected"
  );
  assert(
    !isValidLoopbackRedirectUri("data:text/html,<script>alert(1)</script>"),
    "Data URI scheme is strictly rejected"
  );
  assert(
    !isValidLoopbackRedirectUri("file:///C:/Windows/System32/calc.exe"),
    "File URI scheme is strictly rejected"
  );
  assert(
    !isValidLoopbackRedirectUri(""),
    "Empty redirect URI is rejected"
  );

  // --------------------------------------------------------------------------
  // TEST GROUP 2: RFC 7636 PKCE S256 Cryptographic Verification
  // --------------------------------------------------------------------------
  console.log("\n--- TEST GROUP 2: RFC 7636 PKCE S256 Cryptographic Verification ---");

  const testVerifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
  const expectedChallenge = crypto
    .createHash("sha256")
    .update(testVerifier)
    .digest("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

  const derived = deriveCodeChallenge(testVerifier);
  assert(derived === expectedChallenge, "deriveCodeChallenge generates exact RFC 7636 S256 base64url challenge");

  assert(
    verifyPkce(testVerifier, expectedChallenge),
    "Matching verifier and challenge verify successfully"
  );

  assert(
    !verifyPkce("wrong_verifier_1234567890123456789012345678901234567890", expectedChallenge),
    "Tampered verifier is strictly rejected"
  );

  assert(
    !verifyPkce("", expectedChallenge),
    "Empty verifier is strictly rejected"
  );

  assert(
    !verifyPkce(testVerifier, ""),
    "Empty stored challenge is strictly rejected"
  );

  // --------------------------------------------------------------------------
  // TEST GROUP 3: Single-Use Authorization Code & Replay Defense
  // --------------------------------------------------------------------------
  console.log("\n--- TEST GROUP 3: Single-Use Authorization Code & Replay Defense ---");

  const clientDeviceId1 = "test_device_alpha_1";
  const rawVerifier1 = generateRandomToken(32);
  const challenge1 = deriveCodeChallenge(rawVerifier1);

  const authCode1 = await createDesktopAuthCode({
    userId: "usr_founder_sec",
    codeChallenge: challenge1,
    redirectUri: "http://127.0.0.1:48201/callback",
    clientDeviceId: clientDeviceId1,
    deviceLabel: "Vance ThinkPad X1",
  });

  assert(authCode1.startsWith("edc_code_"), "Auth code begins with authoritative prefix edc_code_");

  const expectedCodeHash = hashToken(authCode1);
  const dbCodeRecord = dbAuthCodesTable.get(expectedCodeHash);
  assert(!!dbCodeRecord, "Auth code is securely persisted in shared database table");
  assert(dbCodeRecord?.codeHash === expectedCodeHash, "Token hash is stored; raw code is NEVER persisted in DB");

  // First exchange attempt (legitimate)
  const exchange1 = await exchangeDesktopAuthCode({
    code: authCode1,
    codeVerifier: rawVerifier1,
    clientDeviceId: clientDeviceId1,
    deviceLabel: "Vance ThinkPad X1",
  });

  assert(exchange1.success === true, "First token exchange succeeds with valid PKCE credentials");
  assert(!!exchange1.accessToken, "Exchange issues signed 15-minute Bearer access token");
  assert(!!exchange1.refreshToken, "Exchange issues high-entropy rotating refresh token");
  assert(exchange1.refreshToken?.startsWith("edc_rt_"), "Refresh token has authoritative prefix edc_rt_");

  // Verify single-use: Code MUST be deleted from DB and memory
  const postExchangeDbRecord = dbAuthCodesTable.get(expectedCodeHash);
  assert(postExchangeDbRecord === undefined, "Authorization code is atomically deleted from DB upon first exchange");

  // Second exchange attempt (replay attack)
  const replayExchange = await exchangeDesktopAuthCode({
    code: authCode1,
    codeVerifier: rawVerifier1,
    clientDeviceId: clientDeviceId1,
  });

  assert(replayExchange.success === false, "Replay exchange of used authorization code is strictly rejected");
  assert(
    replayExchange.error === "INVALID_OR_USED_AUTHORIZATION_CODE",
    "Replay returns INVALID_OR_USED_AUTHORIZATION_CODE"
  );

  // Exchange with wrong PKCE verifier
  const rawVerifier2 = generateRandomToken(32);
  const challenge2 = deriveCodeChallenge(rawVerifier2);
  const authCode2 = await createDesktopAuthCode({
    userId: "usr_founder_sec",
    codeChallenge: challenge2,
    redirectUri: "http://127.0.0.1:48201/callback",
    clientDeviceId: clientDeviceId1,
    deviceLabel: "Vance ThinkPad X1",
  });

  const wrongVerifierExchange = await exchangeDesktopAuthCode({
    code: authCode2,
    codeVerifier: "tampered_verifier_does_not_match_challenge_hash_xyz",
    clientDeviceId: clientDeviceId1,
  });

  assert(wrongVerifierExchange.success === false, "Exchange with wrong PKCE verifier is rejected");
  assert(
    wrongVerifierExchange.error === "INVALID_PKCE_VERIFIER",
    "Wrong PKCE verifier returns INVALID_PKCE_VERIFIER"
  );

  // --------------------------------------------------------------------------
  // TEST GROUP 4: Authorization Code TTL & Expiration Enforcement
  // --------------------------------------------------------------------------
  console.log("\n--- TEST GROUP 4: Authorization Code TTL & Expiration Enforcement ---");

  const rawVerifier3 = generateRandomToken(32);
  const challenge3 = deriveCodeChallenge(rawVerifier3);
  const authCode3 = await createDesktopAuthCode({
    userId: "usr_founder_sec",
    codeChallenge: challenge3,
    redirectUri: "http://127.0.0.1:48201/callback",
    clientDeviceId: clientDeviceId1,
    deviceLabel: "Vance ThinkPad X1",
  });

  // Artificially expire the code in DB and memory
  const hash3 = hashToken(authCode3);
  const record3 = dbAuthCodesTable.get(hash3);
  if (record3) {
    record3.expiresAt = new Date(Date.now() - 5000); // 5 seconds in the past
  }

  const expiredExchange = await exchangeDesktopAuthCode({
    code: authCode3,
    codeVerifier: rawVerifier3,
    clientDeviceId: clientDeviceId1,
  });

  assert(expiredExchange.success === false, "Expired authorization code exchange is rejected");
  assert(
    expiredExchange.error === "AUTHORIZATION_CODE_EXPIRED",
    "Expired code returns AUTHORIZATION_CODE_EXPIRED"
  );

  // Cleanup job verification
  const cleanupResult = await cleanupExpiredDesktopAuth();
  assert(typeof cleanupResult.expiredCodesPruned === "number", "Cleanup job successfully executes against DB and memory");

  // --------------------------------------------------------------------------
  // TEST GROUP 5: Refresh Token Rotation & Single-Use Enforcement
  // --------------------------------------------------------------------------
  console.log("\n--- TEST GROUP 5: Refresh Token Rotation & Single-Use Enforcement ---");

  const initialRefreshToken = exchange1.refreshToken!;
  const initialAccessToken = exchange1.accessToken!;

  // 1. First refresh with valid token
  const refresh1 = await refreshDesktopSession({
    refreshToken: initialRefreshToken,
    clientDeviceId: clientDeviceId1,
  });

  assert(refresh1.success === true, "Valid refresh token successfully rotates session");
  assert(!!refresh1.accessToken, "Refresh yields fresh 15-minute access token");
  assert(!!refresh1.refreshToken, "Refresh yields NEW rotating refresh token");
  assert(
    refresh1.refreshToken !== initialRefreshToken,
    "New refresh token is distinct from old refresh token (Single-Use Rotation)"
  );

  // Verify that the new access token verifies
  const verifyFreshToken = await verifyDesktopAccessToken(refresh1.accessToken!);
  assert(verifyFreshToken.valid === true, "Newly issued access token verifies against user & device registry");

  // 2. Replay attack with OLD refresh token
  const replayRefresh = await refreshDesktopSession({
    refreshToken: initialRefreshToken,
    clientDeviceId: clientDeviceId1,
  });

  assert(replayRefresh.success === false, "Replay of previous rotated refresh token is strictly rejected");
  assert(
    replayRefresh.error === "INVALID_OR_REVOKED_REFRESH_TOKEN",
    "Old refresh token returns INVALID_OR_REVOKED_REFRESH_TOKEN"
  );

  // 3. Refresh with second new token succeeds
  const refresh2 = await refreshDesktopSession({
    refreshToken: refresh1.refreshToken!,
    clientDeviceId: clientDeviceId1,
  });
  assert(refresh2.success === true, "Subsequent refresh with new token succeeds");

  // --------------------------------------------------------------------------
  // TEST GROUP 6: Scoped Device Revocation (Multi-Device Isolation)
  // --------------------------------------------------------------------------
  console.log("\n--- TEST GROUP 6: Scoped Device Revocation (Multi-Device Isolation) ---");

  // Register second device for same user (Device Beta: Laptop)
  const clientDeviceId2 = "test_device_beta_2";
  const rawVerifierBeta = generateRandomToken(32);
  const challengeBeta = deriveCodeChallenge(rawVerifierBeta);

  const authCodeBeta = await createDesktopAuthCode({
    userId: "usr_founder_sec",
    codeChallenge: challengeBeta,
    redirectUri: "http://127.0.0.1:48201/callback",
    clientDeviceId: clientDeviceId2,
    deviceLabel: "Vance Surface Book 3",
  });

  const exchangeBeta = await exchangeDesktopAuthCode({
    code: authCodeBeta,
    codeVerifier: rawVerifierBeta,
    clientDeviceId: clientDeviceId2,
    deviceLabel: "Vance Surface Book 3",
  });

  assert(exchangeBeta.success === true, "Device Beta registers successfully for same staff user");
  const deviceBetaAccessToken = exchangeBeta.accessToken!;
  const deviceBetaRefreshToken = exchangeBeta.refreshToken!;

  // Device Alpha access token from refresh2
  const deviceAlphaAccessToken = refresh2.accessToken!;
  const deviceAlphaRefreshToken = refresh2.refreshToken!;

  // Verify BOTH devices are initially active
  const checkAlphaBefore = await verifyDesktopAccessToken(deviceAlphaAccessToken);
  const checkBetaBefore = await verifyDesktopAccessToken(deviceBetaAccessToken);
  assert(checkAlphaBefore.valid === true, "Device Alpha access token is valid before revocation");
  assert(checkBetaBefore.valid === true, "Device Beta access token is valid before revocation");

  // Revoke ONLY Device Alpha
  const revokedAlpha = await revokeDesktopDevice("usr_founder_sec", clientDeviceId1, "USER_LOGOUT_ALPHA");
  assert(revokedAlpha === true, "Revoke Device Alpha executes successfully");

  // Verify Device Alpha is now void
  const checkAlphaAfter = await verifyDesktopAccessToken(deviceAlphaAccessToken);
  assert(checkAlphaAfter.valid === false, "Device Alpha access token is now invalid");
  assert(checkAlphaAfter.error === "DEVICE_REVOKED", "Device Alpha returns DEVICE_REVOKED");

  const refreshAlphaAfter = await refreshDesktopSession({
    refreshToken: deviceAlphaRefreshToken,
    clientDeviceId: clientDeviceId1,
  });
  assert(refreshAlphaAfter.success === false, "Device Alpha cannot use refresh token after revocation");
  assert(
    refreshAlphaAfter.error === "DEVICE_REVOKED" || refreshAlphaAfter.error === "INVALID_OR_REVOKED_REFRESH_TOKEN",
    "Device Alpha refresh returns DEVICE_REVOKED or INVALID_OR_REVOKED_REFRESH_TOKEN"
  );

  // CRITICAL CHECK: Verify Device Beta remains completely active and unimpacted!
  const checkBetaAfter = await verifyDesktopAccessToken(deviceBetaAccessToken);
  assert(checkBetaAfter.valid === true, "Device Beta access token remains completely ACTIVE and UNIMPACTED");

  const refreshBetaAfter = await refreshDesktopSession({
    refreshToken: deviceBetaRefreshToken,
    clientDeviceId: clientDeviceId2,
  });
  assert(refreshBetaAfter.success === true, "Device Beta refresh token remains completely functional");

  // --------------------------------------------------------------------------
  // TEST GROUP 7: Simultaneous Website & Desktop Sessions (Zero Cross-Contamination)
  // --------------------------------------------------------------------------
  console.log("\n--- TEST GROUP 7: Simultaneous Website & Desktop Sessions ---");

  // Simulate user possessing both a website JWT session and a desktop JWT token
  const founderUser = mockUsers[0];

  // 1. Create simulated web session token (30 days, iron-session / private_lms_session)
  const webSessionToken = await new SignJWT({
    userId: founderUser.id,
    email: founderUser.email,
    role: founderUser.role,
    name: founderUser.name,
    status: founderUser.status,
    sessionVersion: founderUser.sessionVersion,
    sessionId: "web_session_999",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(new TextEncoder().encode(process.env.SESSION_SECRET));

  // Verify web session
  const verifiedWeb = await jwtVerify(webSessionToken, new TextEncoder().encode(process.env.SESSION_SECRET));
  assert(verifiedWeb.payload.userId === founderUser.id, "Web session cookie token is valid for founder");

  // 2. Desktop session is active on Device Beta
  const currentBetaToken = refreshBetaAfter.accessToken!;
  const desktopReq = new Request("http://localhost:3000/api/desktop/me", {
    headers: { authorization: `Bearer ${currentBetaToken}` },
  });

  const desktopAuthResult = await requireDesktopStaff(desktopReq);
  assert(desktopAuthResult.authorized === true, "Desktop API request authorizes with desktop Bearer token");
  assert(desktopAuthResult.user?.id === founderUser.id, "Desktop request resolves correct staff user");

  // 3. User logs out on Desktop (Device Beta)
  await revokeDesktopDevice(founderUser.id, clientDeviceId2, "USER_EXPLICIT_LOGOUT");

  // Verify desktop token is now revoked
  const postLogoutDesktop = await requireDesktopStaff(desktopReq);
  assert(postLogoutDesktop.authorized === false, "Desktop token is rejected after desktop logout");
  assert(postLogoutDesktop.error === "DEVICE_REVOKED", "Desktop error is DEVICE_REVOKED");

  // CRITICAL CHECK: Web session remains valid!
  const verifiedWebAfterDesktopLogout = await jwtVerify(
    webSessionToken,
    new TextEncoder().encode(process.env.SESSION_SECRET)
  );
  assert(
    verifiedWebAfterDesktopLogout.payload.userId === founderUser.id,
    "Website web session remains completely ACTIVE after desktop logout (Zero Cross-Contamination)"
  );

  // 4. Global Killswitch Verification: Admin resets user sessionVersion (e.g. security breach / password reset)
  founderUser.sessionVersion = 2; // Incremented!

  // Re-issue a fresh desktop token with sessionVersion 1 (old)
  const staleDesktopToken = await signDesktopAccessToken({
    userId: founderUser.id,
    email: founderUser.email,
    role: founderUser.role,
    deviceId: "dev_stale",
    clientDeviceId: "dev_stale_client",
    sessionVersion: 1, // Stale!
  });

  const staleCheck = await verifyDesktopAccessToken(staleDesktopToken);
  assert(staleCheck.valid === false, "Desktop token with stale sessionVersion is immediately invalidated");
  assert(staleCheck.error === "TOKEN_EXPIRED", "Stale sessionVersion returns TOKEN_EXPIRED");

  // Reset back for subsequent tests
  founderUser.sessionVersion = 1;

  // --------------------------------------------------------------------------
  // TEST GROUP 8: Multi-Worker & Persistent Store Resilience Simulation
  // --------------------------------------------------------------------------
  console.log("\n--- TEST GROUP 8: Multi-Worker & Persistent Store Resilience Simulation ---");

  // Scenario: Worker 1 generates authorization code into database.
  // Worker 2 (having completely isolated / empty in-memory state) receives the exchange request.
  const clientDeviceIdWorker = "worker_sim_device_3";
  const rawVerifierWorker = generateRandomToken(32);
  const challengeWorker = deriveCodeChallenge(rawVerifierWorker);

  // Worker 1 creates code (persists to mockPrisma / DB)
  const workerCode = await createDesktopAuthCode({
    userId: "usr_instructor_sec",
    codeChallenge: challengeWorker,
    redirectUri: "http://127.0.0.1:48201/callback",
    clientDeviceId: clientDeviceIdWorker,
    deviceLabel: "Instructor Studio Rig",
  });

  // Verify Worker 2 can exchange code from DB
  const workerExchange = await exchangeDesktopAuthCode({
    code: workerCode,
    codeVerifier: rawVerifierWorker,
    clientDeviceId: clientDeviceIdWorker,
    deviceLabel: "Instructor Studio Rig",
  });

  assert(workerExchange.success === true, "Worker 2 successfully exchanges code stored in PostgreSQL by Worker 1");
  assert(!!workerExchange.accessToken, "Worker 2 issues valid access token from DB state");

  // Worker 3 attempts replay: must fail because Worker 2 deleted it from DB
  const worker3Replay = await exchangeDesktopAuthCode({
    code: workerCode,
    codeVerifier: rawVerifierWorker,
    clientDeviceId: clientDeviceIdWorker,
  });
  assert(worker3Replay.success === false, "Worker 3 cannot replay code exchanged by Worker 2 (Atomic DB Deletion)");

  // --------------------------------------------------------------------------
  // Production Fail-Closed Verification (Strict Invariant: No Silent Memory Fallback in Production)
  // --------------------------------------------------------------------------
  const originalNodeEnv = process.env.NODE_ENV;
  (process.env as any).NODE_ENV = "production";

  assert(isMemoryFallbackAllowed() === false, "isMemoryFallbackAllowed strictly returns FALSE in production");

  simulatedDbOffline = true;

  // In production, DB failure during code creation must throw fail-closed
  let prodCreateThrew = false;
  try {
    await createDesktopAuthCode({
      userId: "usr_instructor_sec",
      codeChallenge: challengeWorker,
      redirectUri: "http://127.0.0.1:48201/callback",
      clientDeviceId: "prod_fail_dev",
      deviceLabel: "Prod Laptop",
    });
  } catch (err: any) {
    prodCreateThrew = true;
  }
  assert(prodCreateThrew === true, "createDesktopAuthCode throws fail-closed error in production when DB is offline");

  // In production, DB failure during token exchange returns DATABASE_UNAVAILABLE, not memory fallback
  const prodExchange = await exchangeDesktopAuthCode({
    code: "edc_code_fake_offline",
    codeVerifier: rawVerifierWorker,
    clientDeviceId: "prod_fail_dev",
  });
  assert(prodExchange.success === false, "Token exchange fails closed in production when DB is offline");
  assert(prodExchange.error === "DATABASE_UNAVAILABLE", "Token exchange returns DATABASE_UNAVAILABLE in production");

  // In production, DB failure during session refresh returns DATABASE_UNAVAILABLE
  const prodRefresh = await refreshDesktopSession({
    refreshToken: "edc_rt_fake_offline",
    clientDeviceId: "prod_fail_dev",
  });
  assert(prodRefresh.success === false, "Session refresh fails closed in production when DB is offline");
  assert(prodRefresh.error === "DATABASE_UNAVAILABLE", "Session refresh returns DATABASE_UNAVAILABLE in production");

  // Restore non-production testing environment
  (process.env as any).NODE_ENV = "test";
  process.env.ALLOW_MEMORY_AUTH_FALLBACK = "true";

  assert(isMemoryFallbackAllowed() === true, "isMemoryFallbackAllowed returns TRUE when explicitly enabled in test mode");

  // In test mode with fallback explicitly enabled:
  const rawVerifierFallback = generateRandomToken(32);
  const challengeFallback = deriveCodeChallenge(rawVerifierFallback);
  const clientDeviceIdFallback = "fallback_device_4";

  const fallbackCode = await createDesktopAuthCode({
    userId: "usr_instructor_sec",
    codeChallenge: challengeFallback,
    redirectUri: "http://127.0.0.1:48201/callback",
    clientDeviceId: clientDeviceIdFallback,
    deviceLabel: "Fallback Laptop",
  });

  assert(!!fallbackCode, "createDesktopAuthCode operates via memory fallback in non-production test mode");

  const fallbackExchange = await exchangeDesktopAuthCode({
    code: fallbackCode,
    codeVerifier: rawVerifierFallback,
    clientDeviceId: clientDeviceIdFallback,
  });

  assert(fallbackExchange.success === true, "exchangeDesktopAuthCode operates via memory fallback in non-production test mode");

  simulatedDbOffline = false; // Restore DB
  (process.env as any).NODE_ENV = originalNodeEnv;

  // --------------------------------------------------------------------------
  // TEST GROUP 9: Staff RBAC & Fail-Closed Eligibility Boundaries
  // --------------------------------------------------------------------------
  console.log("\n--- TEST GROUP 9: Staff RBAC & Fail-Closed Eligibility Boundaries ---");

  // 1. Student account attempts to get auth code
  const studentEligibility = await checkStaffEligibility("usr_student_sec");
  assert(studentEligibility.eligible === false, "Student account fails staff eligibility check");
  assert(studentEligibility.error === "NOT_STAFF", "Student returns NOT_STAFF error");

  // 2. Suspended administrator attempts staff eligibility
  const suspendedEligibility = await checkStaffEligibility("usr_suspended_staff_sec");
  assert(suspendedEligibility.eligible === false, "Suspended administrator fails staff eligibility check");
  assert(
    suspendedEligibility.error === "ACCOUNT_SUSPENDED",
    "Suspended staff returns ACCOUNT_SUSPENDED error"
  );

  // 3. Pure external instructor without staff role is denied
  const pureInstructorEligibility = await checkStaffEligibility("usr_pure_instructor_sec");
  assert(pureInstructorEligibility.eligible === false, "Pure external instructor without staff role is denied desktop staff access");
  assert(pureInstructorEligibility.error === "NOT_STAFF", "Pure external instructor returns NOT_STAFF");

  // 4. Active Staff Administrator / Curriculum Lead is eligible
  const instructorEligibility = await checkStaffEligibility("usr_instructor_sec");
  assert(instructorEligibility.eligible === true, "Active staff administrator passes staff eligibility check");

  // 4. Active Founder is eligible
  const founderEligibility = await checkStaffEligibility("usr_founder_sec");
  assert(founderEligibility.eligible === true, "Active founder passes staff eligibility check");

  // 5. Non-existent account
  const nonExistentEligibility = await checkStaffEligibility("usr_does_not_exist_999");
  assert(nonExistentEligibility.eligible === false, "Non-existent account is denied");
  assert(nonExistentEligibility.error === "ACCOUNT_NOT_FOUND", "Non-existent account returns ACCOUNT_NOT_FOUND");

  // --------------------------------------------------------------------------
  // SUMMARY
  // --------------------------------------------------------------------------
  console.log("\n================================================================================");
  console.log(`DEEP REVIEW TEST SUMMARY: ${passed} PASSED, ${failed} FAILED (TOTAL: ${passed + failed})`);
  console.log("================================================================================");

  if (failed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runReviewTests().catch((err) => {
  console.error("FATAL ERROR IN TEST SUITE:", err);
  process.exit(1);
});
